(() => {
  "use strict";

  const BL = window.BL, S = BL.scene, M = BL.models, K = BL.iceShootoutKit, Q = BL.math.quat;
  const { createNode, addChild, removeChild, boundsOf } = S;
  const { clamp, mix, ease, shell, lay, stroke, stitches, turn, times, inverse, aim } = K;
  const { sin, cos, abs, sqrt, hypot, min, max, PI, atan2, exp } = Math, TAU = PI * 2;
  const rgb = BL.math.hexToRgb;
  const IVORY = "#F3EEE0", WHITE = "#FFF8E9", RED = "#C83227", WINE = "#501E26";
  const PANTS = "#401E28", LEATHER = "#A82925", PALM = "#C59C70", RUBBER = "#17191D";
  const TAPE = "#DED9CA", STEEL = "#A9BAC5", SEAM = "#BCB5A7", DARK = "#301923";
  const FIRE = "#E14A32", OX = "#762429", SOLE = "#292B31", LACE = "#E9E2D1";
  const ivory = rgb(IVORY), red = rgb(RED), wine = rgb(WINE), pants = rgb(PANTS);
  const leather = rgb(LEATHER), rubber = rgb(RUBBER), sole = rgb(SOLE);

  const KIT = {
    rules: {
      leg: t => t < .055 ? rubber : t < .29 ? sole : t < .39 ? ivory : t < .46 ? wine : t < .5 ? ivory : t < .57 ? red : t < .65 ? ivory : pants,
      torso: t => t < .12 ? pants : t < .17 ? wine : t < .2 ? ivory : t < .25 ? red : t < .78 ? ivory : red,
      arm: t => t > .67 ? red : ivory,
      fore: t => t < .13 ? wine : t < .19 ? red : t < .29 ? ivory : t < .42 ? wine : ivory,
      hand: () => leather
    },
    cuts: {
      leg: [.055, .29, .39, .46, .5, .57, .65],
      torso: [.12, .17, .2, .25, .78],
      arm: [.67], fore: [.13, .19, .29,.42], hand: []
    }
  };

  const AT = Object.freeze({
    skates: .075, breezers: .225, sweater: .39, helmet: .555, gloves: .705, stick: .825
  });

  const FRONT = [0, 0, 1];
  const span = (b, i) => max(.001, b.max[i] - b.min[i]);
  const middle = (b, i) => (b.min[i] + b.max[i]) * .5;
  const merge = (parts, smooth = true) => {
    const g = M.merge(...parts);
    g.smooth = smooth;
    return g;
  };
  const overlay = parts => {
    const g = merge(parts);
    g.castShadow = false;
    return g;
  };
  const box = (w, h, d, x, y, z, color, bevel = .005) =>
    M.bevelBox({ w, h, d, offset: { x, y, z }, color, bevel });
  const band = (t, a, b, c, d, base = IVORY) =>
    t < a || t >= d ? base : t < b ? WINE : t < c ? WHITE : RED;

  const finish = (g, material = 5) => {
    for (const f of g.faces) f.roomMaterial = material;
    return g;
  };

  // Keep the dye in the shadows. The undyed yarn picks up a little blue from the ice.
  const dyes = new Map();
  const shade = (hex, light) => {
    const step = Math.round(clamp(light, -.22, .05) * 100);
    if (!step) return hex;
    let ramp = dyes.get(hex);
    if (!ramp) {
      const c = rgb(hex), pale = c[2] > 110 && c[1] > 120;
      ramp = [];
      for (let i = -22; i <= 5; i++) {
        const t = i * .01;
        const r = min(255, Math.round(c[0] * (1 + t)));
        const g = min(255, Math.round(c[1] * (1 + t * (i < 0 && pale ? .81 : 1))));
        const b = min(255, Math.round(c[2] * (1 + t * (i < 0 ? pale ? .48 : .28 : 1))));
        ramp.push("#" + (0x1000000 + r * 65536 + g * 256 + b).toString(16).slice(1));
      }
      dyes.set(hex, ramp);
    }
    return ramp[step + 22];
  };

  const bell = t => exp(-t * t);
  // A soft high side and a narrower hollow make a fold catch light from either end of the rink.
  const pleat = t => bell(t) - .86 * bell((t - 1.31) * 1.29);

  const foldLight = f => f < 0 ? 8.6 * f : 2.35 * f;

  // Broad panels turn into rounded side seams without flattening the back lettering.
  const CX = [0, .205, .407, .603, .783, .918, .979, .998, 1];
  const CZ = [1, .998, .991, .976, .942, .85, .651, .343, 0];
  const section = (u, out) => {
    const t = (u - Math.floor(u)) * 4, q = Math.floor(t);
    const f = (q & 1 ? 1 - (t - q) : t - q) * 8;
    const i = min(7, Math.floor(f)), a = f - i;
    out[0] = mix(CX[i], CX[i + 1], a) * (q >= 2 ? -1 : 1);
    out[1] = mix(CZ[i], CZ[i + 1], a) * (q === 1 || q === 2 ? -1 : 1);
  };

  const surface = (rows, bottom, top, round = 0, shape = null) => {
    const p = [0, 0];
    return (u, v) => {
      let i = 1;
      while (i < rows.length - 1 && v > rows[i][0]) i++;
      const a = rows[i - 1], b = rows[i], t = clamp((v - a[0]) / (b[0] - a[0]), 0, 1);
      section(u, p);
      const X = mix(p[0], sin(TAU * u), round), Z = mix(p[1], cos(TAU * u), round);
      const x = X * mix(a[1], b[1], t) + mix(a[4] || 0, b[4] || 0, t);
      const z = Z * mix(a[2], b[2], t) + mix(a[3] || 0, b[3] || 0, t);
      const y = mix(bottom, top, v);
      return shape ? shape(x, y, z, u, v, X, Z) : [x, y, z];
    };
  };

  const cloth = (at, rows, around, color, extra = null) =>
    shell({ at, around, along: 1, cuts: rows.slice(1, -1).map(r => r[0]), color, ...extra });

  // Close even a nonplanar rim. Separate cap vertices keep the roll of the edge intact.
  const caps = (g, n, bottom, top, both = false) => {
    const last = g.verts.length / 3 - n;
    const close = (start, up, color) => {
      const c = rgb(color), first = g.verts.length / 3;
      let x = 0, y = 0, z = 0;
      for (let i = 0; i < n; i++) {
        const k = 3 * (start + i);
        const a = g.verts[k], b = g.verts[k + 1], d = g.verts[k + 2];
        g.verts.push(a, b, d);
        x += a; y += b; z += d;
      }
      const center = first + n;
      g.verts.push(x / n, y / n, z / n);
      for (let i = 0; i < n; i++) {
        const a = first + i, b = first + (i + 1) % n;
        M.face(g, up ? [center, a, b] : [center, b, a], c, { emissive: 0 });
      }
      if (both) {
        const offset = n + 1;
        for (let i = first * 3; i < (center + 1) * 3; i++) g.verts.push(g.verts[i]);
        for (let i = 0; i < n; i++) {
          const a = first + offset + i, b = first + offset + (i + 1) % n;
          M.face(g, up ? [center + offset, b, a] : [center + offset, a, b], c, { emissive: 0 });
        }
      }
    };
    if (bottom) close(0, false, bottom);
    if (top) close(last, true, top);
    return g;
  };

  const closed = (at, rows, n, color, bottom, top, both = false) =>
    caps(cloth(at, rows, n, color), n, bottom, top, both);

  const cushion = (w, h, d, x, y, z, color, n = 8, round = .25) => {
    const rows = [[0, w * .36, d * .36], [.18, w * .49, d * .49], [.79, w * .5, d * .5], [1, w * .37, d * .37]];
    return M.moved(closed(surface(rows, -h / 2, h / 2, round), rows, n, color, color, color), x, y, z);
  };

  const ball = (rx, ry, rz, x, y, z, color, n = 12, round = .87) => {
    const rows = [
      [0, .08 * rx, .08 * rz], [.067, .5 * rx, .5 * rz],
      [.25, .866 * rx, .866 * rz], [.5, rx, rz],
      [.75, .866 * rx, .866 * rz], [.933, .5 * rx, .5 * rz],
      [1, .08 * rx, .08 * rz]
    ];
    return M.moved(closed(surface(rows, -ry, ry, round), rows, n, color, color, color), x, y, z);
  };

  const patch = (at, pieces, u, v, color, lift = .003, fine = .045) =>
    lay(at, pieces, { u, v, color, lift, fine });
  const rectangle = (w, h) => [[[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]];
  const line = (at, points, thickness, u, v, color, lift = .003) =>
    patch(at, stroke(points, thickness), u, v, color, lift);
  const thread = (at, points, u, v, color, lift = .004, long = .014, gap = .01) =>
    patch(at, stitches(points, { long, gap, thick: .0027 }), u, v, color, lift);

  const number = (at, text, u, v, height, width, face, edge, lift = .0025) => {
    const inner = K.letters(text, { weight: .18, space: .175 });
    const outer = K.letters(text, { weight: .18, space: .175, grow: .05 });
    const sx = width / (inner.w + .28), sy = height / 1.28;
    const cut = q => q.map(poly => poly.map(p => [p[0] * sx, p[1] * sy]));
    const a = cut(outer.pieces), b = cut(inner.pieces);
    const g = [patch(at, a, u, v, edge, lift, .039), patch(at, b, u, v, face, lift + .0022, .037)];
    const rim = M.geometry(), e = .002, o = at(u, v), rx = at(u + e, v), ry = at(u, v + e);
    const ku = e / (hypot(rx[0] - o[0], rx[1] - o[1], rx[2] - o[2]) || 1);
    const kv = e / (hypot(ry[0] - o[0], ry[1] - o[1], ry[2] - o[2]) || 1);
    const n = [0, 0, 0], ink = rgb(edge);
    const put = (p, h, k) => {
      const U = u + p[0] * ku * k, V = clamp(v + p[1] * kv * k, 0, 1);
      const c = at(U, V);
      K.normal(at, U, V, n);
      rim.verts.push(c[0] + n[0] * h, c[1] + n[1] * h, c[2] + n[2] * h);
      return rim.verts.length / 3 - 1;
    };
    for (const poly of a) {
      for (let i = 0; i < poly.length; i++) {
        const p = poly[i], q = poly[(i + 1) % poly.length];
        M.face(rim, [put(p, .0006, 1.008), put(q, .0006, 1.008), put(q, lift, 1), put(p, lift, 1)], ink, { emissive: 0 });
      }
    }
    g.push(rim);
    return overlay(g);
  };

  const facet = (at, a, b, c, color, lift, divisions = 3) => {
    const pieces = [];
    if ((b[0] - a[0]) * (c[1] - a[1]) < (b[1] - a[1]) * (c[0] - a[0])) {
      const p = b; b = c; c = p;
    }
    const point = (i, j) => [
      a[0] + ((b[0] - a[0]) * i + (c[0] - a[0]) * j) / divisions,
      a[1] + ((b[1] - a[1]) * i + (c[1] - a[1]) * j) / divisions
    ];
    for (let j = 0; j < divisions; j++) {
      for (let i = 0; i < divisions - j; i++) {
        const p = point(i, j), q = point(i + 1, j), r = point(i, j + 1);
        pieces.push([p, q, r]);
        if (i + j + 1 < divisions) pieces.push([q, point(i + 1, j + 1), r]);
      }
    }
    return patch(at, pieces, 0, .454, color, lift);
  };

  const crest = (at, sewn) => {
    const v = .454;
    for (const s of [-1, 1]) {
      const shaft = [[-.184 * s, -.143], [.171 * s, .142]];
      const blade = [[-.184 * s, -.143], [-.211 * s, -.127], [-.231 * s, -.087]];
      sewn.push(line(at, shaft, .031, 0, v, WINE, .005));
      sewn.push(line(at, shaft, .014, 0, v, RED, .007));
      sewn.push(line(at, blade, .041, 0, v, WINE, .0055));
      sewn.push(line(at, blade, .019, 0, v, WHITE, .008));
      sewn.push(line(at, [[.151 * s, .126], [.174 * s, .145]], .036, 0, v, WINE, .0085));
    }

    const outline = [
      [-.165, -.012], [-.138, -.103], [-.058, -.167], [.066, -.144],
      [.145, -.061], [.139, -.023], [.175, .045], [.077, .127],
      [.029, .17], [-.066, .132], [-.093, .084], [-.138, .073]
    ];
    const scaled = k => outline.map(p => [p[0] * k, p[1] * k]);
    const key = scaled(.908), stone = scaled(.836);
    const pad = [0, 0];
    for (let i = 0; i < outline.length; i++) {
      const j = (i + 1) % outline.length;
      sewn.push(patch(at, [[outline[i], outline[j], key[j], key[i]]], 0, v, WINE, .0105, .033));
      sewn.push(patch(at, [[key[i], key[j], stone[j], stone[i]]], 0, v, WHITE, .012, .033));
    }

    const colors = [
      "#95252A", "#95252A", "#B62B25", "#B62B25",
      RED, RED, "#E34C31", "#E34C31",
      "#F26840", "#F26840", "#D53728", "#D53728"
    ];
    for (let i = 0; i < stone.length; i++) {
      const j = (i + 1) % stone.length;
      sewn.push(facet(at, pad, stone[i], stone[j], colors[i], .0135));
    }
    sewn.push(facet(at, [-.115, .063], [-.055, .108], [-.018, .034], "#F48354", .015, 2));
    sewn.push(facet(at, [.025, .142], [.064, .106], [.012, .044], "#F7A072", .015, 2));
    sewn.push(facet(at, [.117, -.049], [.055, -.118], [.017, -.038], "#8C2227", .015, 2));

    const crack = [
      [[-.011, .119], [.046, .128], [-.015, .021], [-.067, -.009]],
      [[-.067, -.009], [-.015, .021], [.065, .036], [.023, -.013]],
      [[.023, -.013], [.065, .036], [-.045, -.123], [-.012, -.036]]
    ];
    for (const q of crack) {
      sewn.push(facet(at, q[0], q[1], q[2], WHITE, .0175));
      sewn.push(facet(at, q[0], q[2], q[3], WHITE, .0175));
    }
    sewn.push(thread(at, [...outline, outline[0]], 0, v, "#9B4742", .013, .012, .009));

    const sparks = [
      [[.031, .174], [.028, .219], [.041, .193], [.063, .212], [.052, .181], [.079, .171], [.05, .166], [.042, .149]],
      [[.088, .156], [.116, .175], [.108, .151]],
      [[-.003, .168], [-.034, .194], [-.021, .163]]
    ];
    for (let j = 0; j < sparks.length; j++) {
      const p = sparks[j];
      if (j) sewn.push(facet(at, p[0], p[1], p[2], RED, .014, 1));
      else {
        for (let i = 0; i < p.length; i++) sewn.push(facet(at, [.042, .179], p[i], p[(i + 1) % p.length], i < 4 ? FIRE : WINE, .014, 1));
      }
    }
  };

  const sweater = M.cached(() => {
    const rows = [
      [0, .389, .258, .012], [.022, .395, .264, .012],
      [.05, .391, .259, .012], [.1, .386, .256, .012],
      [.13, .384, .253, .012], [.18, .382, .253, .012],
      [.19, .381, .252, .012], [.21, .379, .25, .013],
      [.232, .375, .247, .013], [.258, .374, .248, .014],
      [.285, .368, .247, .016], [.316, .367, .248, .017],
      [.36, .37, .251, .019], [.413, .376, .255, .02],
      [.465, .383, .259, .02], [.518, .387, .26, .018],
      [.57, .389, .258, .016], [.62, .386, .254, .014],
      [.665, .383, .25, .012], [.701, .394, .254, .01],
      [.73, .422, .262, .008], [.759, .476, .269, .006],
      [.78, .522, .274, .005], [.82, .574, .28, .003],
      [.865, .597, .279, .001], [.93, .589, .259, -.002],
      [.963, .551, .241, 0], [.978, .462, .226, .002],
      [1, .305, .201, .004]
    ];
    const around = 48, sides = [.5, .495, .505, .25, .75];
    const fold = (u, v) => {
      const a = TAU * u, x = sin(a), z = cos(a), side = abs(x);
      const back = z < 0, s = x < 0 ? -1 : 1;
      const d = back ? abs(u - .5) : min(abs(u), abs(1 - u));
      const fall = 1 - ease((v - .72) / .23);
      const free = ease((d - .096) / .043);
      const print = back ? ease((v - .175) / .032) * (1 - ease((v - .707) / .038))
        : ease((v - .235) / .055) * (1 - ease((v - .635) / .055));
      const stiff = print * (1 - free);
      const pipe = d + .008 * sin(5.3 * v + s * .8) + .011 * (.5 - v) * s;
      const flutes = .019 * pleat((pipe - .131) / .020)
        + .014 * pleat((.194 - pipe + .009 * sin(8 * v)) / .019)
        + .012 * pleat((pipe - .062 - .011 * s) / .021);
      const pull = v - .704 + .83 * (.225 - d) + .016 * s;
      const tension = (.021 * pleat(pull / .044)
        + .013 * pleat((pull + .099 + .021 * side) / .037)) * ease((d - .043) / .13);
      const waist = v - .263 - .032 * sin(3 * a + .61) - .012 * cos(7 * a);
      const roll = .021 * pleat(waist / .034) + .009 * pleat((waist - .066) / .029);
      const gather = (.007 * sin(9 * a + 2.1 * v) + .005 * cos(13 * a - 4 * v))
        * bell((v - .177) / .16);
      const raw = flutes * fall + tension + roll + gather;
      const quiet = .0021 * cos(3 * a + v) + .0016 * sin(7 * a - 1.3 * v);
      const cap = .005 * sin(6 * a + 8 * v) * side * bell((v - .826) / .092);
      return mix(clamp(raw, -.024, .025), quiet, stiff) + cap;
    };
    const at = surface(rows, -.205, .857, .045, (x, y, z, u, v, X, Z) => {
      const a = TAU * u, rear = max(0, -Z), front = max(0, Z), side = abs(X);
      const waist = bell((v - .25) / .102);
      const f = fold(u, v);
      const split = max(0, 1 - v / .085) * max(0, 1 - abs(Z) * 3.8);
      const belly = .027 * front * sin(PI * clamp((v - .09) / .68, 0, 1));
      const yoke = .085 * front ** 3 * max(0, 1 - abs(v - .78) / .19);
      const cap = ease((v - .696) / .147) * (1 - ease((v - .93) / .07));
      const wing = ease((side - .57) / .42) * cap;
      const edge = .004 * bell((v - .782) / .015);
      return [
        x + X * (f + edge),
        y - .04 * rear * (1 - v) ** 2 + .007 * sin(3 * a) * waist + .027 * split
          - .035 * side * ease((v - .86) / .14) - yoke + .021 * front * (1 - v) ** 5
          - .029 * wing + .008 * sin(4 * a + .3) * (1 - ease(v / .19)),
        z + Z * (f + edge - .018 * wing) + belly
      ];
    });
    const dye = (u, v) => {
      const a = TAU * u, side = abs(sin(a));
      const underarm = .164 * ease((side - .765) / .207) * bell((v - .651) / .134);
      const saddle = .104 * bell((v - .763) / .017);
      const neck = .092 * ease((v - .932) / .063) * (1 - ease((side - .31) / .47));
      const hem = .13 * bell(v / .027) + .054 * bell((v - .185) / .014);
      const seam = .045 * bell((side - 1) / .009) * (1 - ease((v - .67) / .13));
      const light = foldLight(fold(u, v)) - underarm - saddle - neck - hem - seam;
      return shade(v > .78 ? RED : band(v, .05, .1, .13, .18), light);
    };

    // The waist joint is at the origin. The inner tail reaches above the joint on the far side of a nine-degree swing.
    const split = .19, top = .31;
    const upperAt = (u, v) => at(u, mix(split, 1, v));
    const upperCuts = rows.filter(r => r[0] > split && r[0] < 1).map(r => (r[0] - split) / (1 - split));
    const pieces = [shell({
      at: upperAt, around, sides, along: 1, cuts: upperCuts,
      color: (u, v) => dye(u, mix(split, 1, v))
    })];
    const facing = (u, v) => {
      const p = at(u, split), k = 1 - v;
      return [p[0] * (1 - .165 * k), p[1] + .003 * k, p[2] * (1 - .216 * k)];
    };
    pieces.push(shell({ at: facing, around, sides, along: 1, color: "#D6D7CD", lining: "#B7BFC1" }));
    const tailAt = (u, v) => {
      const p = at(u, v);
      const tuck = ease((v - .164) / .124);
      return [p[0] * (1 - .162 * tuck), p[1], p[2] * (1 - .205 * tuck)];
    };
    const tail = [shell({
      at: (u, v) => tailAt(u, v * top), around, sides, along: 1,
      cuts: [.022, .05, .1, .13, .18, .198, .245].map(v => v / top),
      color: (u, v) => {
        const h = v * top;
        return h > .198 ? shade(IVORY, -.15) : dye(u, h);
      }
    })];
    const hem = (u, v) => {
      const p = tailAt(u, 0);
      return [p[0] * (.955 + .045 * v), p[1] + .007 * (1 - v), p[2] * (.944 + .056 * v)];
    };
    tail.push(shell({ at: hem, around, sides, along: 1, color: SEAM, lining: WINE }));
    const lining = (u, v) => {
      const p = tailAt(u, v * .18);
      return [p[0] * (.955 - .064 * v), p[1] + .007, p[2] * (.944 - .083 * v)];
    };
    tail.push(shell({ at: lining, around: 24, along: 2, color: DARK, lining: WINE }));
    const sewn = [];

    for (const s of [-1, 1]) {
      const u = s < 0 ? .75 : .25;
      tail.push(line(tailAt, [[0, -.038], [0, .035]], .008, u, .052, WINE, .004));
      tail.push(thread(tailAt, [[0, -.024], [0, .059]], u, .115, SEAM, .003, .012, .009));
      sewn.push(thread(at, [[0, -.21], [0, .2]], u, .43, SEAM, .003, .021, .014));
    }

    const neckRows = [
      [0, .304, .206], [.14, .323, .224], [.29, .319, .221],
      [.76, .314, .216], [.9, .316, .218], [1, .299, .202]
    ];
    const collar = surface(neckRows, .77, .885, .4, (x, y, z, u, v, X, Z) =>
      [x, y - .074 * max(0, Z) ** 5 * (1 - .22 * v), z + .008]);
    pieces.push(cloth(collar, neckRows, 28, (u, v) =>
      shade(v > .9 ? OX : v < .14 ? DARK : WINE, -.145 * (1 - v) - .035 * cos(14 * TAU * u)),
    { lining: shade(DARK, -.22) }));

    const inset = .807;
    sewn.push(patch(at, [
      [[-.134, .074], [0, -.14], [0, .085], [-.077, .096]],
      [[0, -.14], [.134, .074], [.077, .096], [0, .085]]
    ], 0, inset, WINE, .006, .025));
    sewn.push(patch(at, [
      [[-.03, .076], [-.03, -.056], [0, -.098], [0, .078]],
      [[0, .078], [0, -.098], [.03, -.056], [.03, .076]]
    ], 0, inset, IVORY, .009, .024));

    for (const s of [-1, 1]) {
      for (let j = 0; j < 3; j++) {
        const y = -.042 + .046 * j, hole = [];
        for (let k = 0; k < 8; k++) hole.push([s * .041 + .0075 * cos(k * PI / 4), y + .0075 * sin(k * PI / 4)]);
        sewn.push(patch(at, K.blob(hole, [s * .041, y]), 0, inset, STEEL, .012));
        if (j < 2) sewn.push(line(at, [[s * .041, y], [-s * .041, y + .046]], .01, 0, inset, LACE, .015 + s * .001));
      }
      sewn.push(line(at, [[s * .041, .05], [s * .012, .058], [s * .02, .012], [s * .03, -.012]], .008, 0, inset, LACE, .019));
    }

    sewn.push(patch(at, rectangle(.465, .119), .5, .65, WHITE, .0035, .031));
    sewn.push(thread(at, [[-.218, -.049], [.218, -.049]], .5, .65, SEAM, .005));
    sewn.push(thread(at, [[-.218, .049], [.218, .049]], .5, .65, SEAM, .005));
    sewn.push(K.twill(at, "OOGA", { u: .5, v: .65, size: .081, weight: .18, space: .17, face: WINE, lift: .007, fine: .029 }));
    sewn.push(number(at, "27", .5, .383, .389, .457, WINE, RED, .0045));
    crest(at, sewn);

    return { cloth: finish(merge(pieces)), hem: finish(merge(tail)), marks: overlay(sewn) };
  });

  // On a big belly the sweater is let out at the waist only: the shoulders are as wide as the arms are apart.
  const tailored = (shirt, wide, deep, arms) => {
    if (wide < 1.25) return shirt;
    const cut = source => {
      const g = M.merge(source), v = g.verts;
      for (let i = 0; i < v.length; i += 3) {
        const k = ease((v[i + 1] - .2) / .42);
        v[i] *= mix(1, min(1, .95 * arms / wide), k);
        v[i + 2] *= mix(1, min(1, 1.12 / deep), k);
      }
      g.smooth = source.smooth;
      if (source.castShadow === false) g.castShadow = false;
      return g;
    };
    return { cloth: cut(shirt.cloth), hem: cut(shirt.hem), marks: cut(shirt.marks) };
  };

  // Both halves are cut to a common elbow. The narrow knit end sits inside the gauntlet.
  const makeSleeve = (s, fore) => {
    const rows = fore ? [
      [0, .052, .056], [.032, .069, .073], [.075, .075, .079],
      [.117, .084, .088], [.17, .093, .098], [.226, .103, .109],
      [.295, .112, .117], [.37, .12, .125], [.425, .125, .131],
      [.53, .135, .141], [.612, .142, .15], [.683, .151, .159],
      [.759, .155, .161], [.84, .147, .154], [.912, .123, .13],
      [.975, .074, .079], [1, .023, .027]
    ] : [
      [0, .035, .042], [.037, .095, .104], [.089, .137, .148],
      [.145, .154, .166], [.207, .16, .171], [.265, .156, .166],
      [.35, .155, .166], [.46, .164, .176], [.565, .178, .19],
      [.62, .187, .2], [.65, .195, .207], [.704, .202, .215],
      [.774, .207, .219], [.855, .205, .213], [.918, .187, .193],
      [.967, .147, .154], [1, .105, .112]
    ];
    const bottom = fore ? -.355 : -.535;
    const top = fore ? .141 : .153;
    const fold = (u, v) => {
      const a = TAU * u, x = s * sin(a), z = cos(a);
      const fade = ease(v * 11) * ease((1 - v) * 11);
      const inside = .38 + .62 * ease((z + .72) / 1.54);
      const twist = .016 * sin(3 * a + .7 * s);
      if (fore) {
        const elbow = v - .683 + .069 * x + .037 * z + twist;
        const cuff = v - .151 - .035 * z + .025 * x;
        const bunch = .014 * pleat(cuff / .042)
          + .009 * pleat((cuff - .107 + .018 * z) / .052);
        const pull = .018 * pleat(elbow / .061)
          + .011 * pleat((elbow + .139 - .036 * x) / .065);
        const lengthwise = .006 * sin(4 * a + 3 * v) * bell((v - .415) / .27);
        // Round the elbow the folds only rise, so the upper sleeve's end stays inside.
        return clamp(bunch + pull * inside + lengthwise, mix(-.018, .002, ease((v - .5) / .12)), .019) * fade;
      }
      const elbow = v - .169 - .059 * x + .031 * z + twist;
      const pull = .018 * pleat(elbow / .051)
        + .012 * pleat((elbow - .103 + .031 * z) / .046);
      const armhole = .015 * pleat((v - .594 + .085 * z - .041 * x) / .053);
      const pipe = .007 * sin(4 * a + 4.2 * v + .7 * s) * bell((v - .51) / .27);
      const print = ease((x - .52) / .21) * ease((v - .25) / .063)
        * (1 - ease((v - .543) / .053));
      return clamp(pull * inside + armhole + pipe, -.019, mix(-.012, .021, ease((v - .1) / .2))) * fade * (1 - .87 * print);
    };
    const at = surface(rows, bottom, top, fore ? .68 : .37, (x, y, z, u, v, X, Z) => {
      const elbow = fore ? ease((v - .48) * 2) : 1 - ease(v * 3);
      const shoulder = fore ? 0 : ease((v - .59) / .28);
      const f = fold(u, v);
      const welt = fore ? 0 : .0035 * bell((v - .65) / .018);
      const corner = shoulder * ease((abs(X) - .5) / .5);
      return [
        x + (f + welt) * X - s * .021 * shoulder,
        y - .017 * corner + .004 * Z * elbow * sin(TAU * u * 3),
        z + (f + welt) * Z - (fore ? .002 : .012) - (fore ? .006 : .022) * elbow
          - .009 * shoulder * Z
      ];
    });
    const dye = (u, v) => {
      const a = TAU * u, x = s * sin(a), z = cos(a);
      const base = fore ? v < .075 ? WINE : band(v, .17, .295, .37, .53) : v >= .65 ? RED : IVORY;
      const hinge = bell((v - (fore ? .75 : .175)) / .151) * (.5 + .5 * z);
      const pit = fore ? .105 * bell((v - .084) / .065)
        : .16 * ease((-x - .12) / .76) * bell((v - .677) / .228);
      const seam = fore ? 0 : .106 * bell((v - .633) / .022);
      return shade(base, foldLight(fold(u, v)) - .095 * hinge - pit - seam);
    };
    const pieces = [finish(closed(at, rows, 24, dye, fore ? DARK : IVORY, fore ? IVORY : RED))];

    if (!fore) {
      const u = s > 0 ? .25 : .75;
      pieces.push(number(at, "27", u, .422, .17, .202, WINE, RED, .004));
      pieces.push(thread(at, [[-.122, 0], [.122, 0]], u, .659, OX, .005, .013, .009));
    } else {
      pieces.push(thread(at, [[-.068, 0], [.068, 0]], s > 0 ? .25 : .75, .124, SEAM, .003, .011, .007));
      pieces.push(thread(at, [[-.071, 0], [.071, 0]], s > 0 ? .25 : .75, .545, "#D7CDBA", .003, .014, .01));
    }
    return merge(pieces);
  };

  const upperR = M.cached(() => makeSleeve(-1, false));
  const upperL = M.cached(() => makeSleeve(1, false));
  const foreR = M.cached(() => makeSleeve(-1, true));
  const foreL = M.cached(() => makeSleeve(1, true));

  // The seat and waistband share the sweater's frame. Only the short padded legs articulate.
  const breezers = M.cached(() => {
    const rows = [
      [0, .213, .131, .014], [.045, .302, .176, .011],
      [.14, .34, .199, .009], [.27, .351, .211, .009],
      [.43, .354, .211, .01], [.57, .347, .202, .012],
      [.68, .342, .197, .012], [.84, .339, .194, .012],
      [.93, .329, .185, .012], [1, .294, .162, .012]
    ];
    const at = surface(rows, -.328, .105, .29, (x, y, z, u, v, X, Z) => [
      x + .003 * X * sin(TAU * u * 6), y + .015 * max(0, -Z) * v, z
    ]);
    const parts = [finish(closed(at, rows, 24, (u, v) => v > .57 && v < .84 ? RUBBER : PANTS, DARK, PANTS))];
    const kidney = [
      [0, .271, .121], [.18, .316, .165], [.55, .328, .184],
      [.85, .304, .17], [1, .257, .133]
    ];
    parts.push(finish(closed(surface(kidney, -.058, .145, .35), kidney, 16, DARK, PANTS, DARK)));
    parts.push(box(.083, .052, .019, 0, -.025, .21, STEEL, .006));
    parts.push(box(.053, .027, .021, 0, -.025, .212, RUBBER, .004));
    for (const s of [-1, 1]) {
      const u = s < 0 ? .75 : .25;
      parts.push(finish(patch(at, [[[-.052, -.076], [.052, -.076], [.029, .073], [-.029, .073]]], u, .285, OX, .003)));
    }
    return merge(parts);
  });

  const makeThigh = s => {
    const rows = [
      [0, .039, .041], [.035, .077, .079], [.105, .111, .113],
      [.17, .131, .134], [.255, .149, .152], [.37, .163, .166],
      [.51, .17, .172], [.65, .16, .162], [.8, .127, .131],
      [.93, .078, .081], [1, .022, .025]
    ];
    const at = surface(rows, -.179, .16, .97);
    const u = s > 0 ? .25 : .75;
    return merge([
      closed(at, rows, 16, (u, v) => v < .17 ? DARK : PANTS, DARK, PANTS, true),
      patch(at, [[[-.042, -.067], [.042, -.067], [.03, .074], [-.03, .074]]], u, .353, RED, .0025, .028),
      line(at, [[0, -.065], [0, .07]], .01, u, .353, OX, .004),
      thread(at, [[-.038, -.057], [-.029, .062]], u, .353, "#9A5956", .004, .012, .009)
    ]);
  };
  const thighR = M.cached(() => finish(makeThigh(-1))), thighL = M.cached(() => finish(makeThigh(1)));

  const socks = M.cached(() => {
    const rows = [
      // Narrow at the ankle: the end inside the boot must stay in it however far the leg bends.
      [0, .026, .03], [.045, .052, .058], [.09, .07, .077],
      [.135, .085, .093], [.19, .104, .113], [.23, .114, .124],
      [.29, .125, .135], [.36, .13, .142], [.4, .134, .146],
      [.47, .142, .153], [.56, .152, .164], [.64, .16, .174],
      [.715, .165, .18], [.79, .155, .169], [.87, .132, .146],
      [.945, .092, .105], [1, .028, .034]
    ];
    const at = surface(rows, -.294, .153, .76, (x, y, z, u, v, X, Z) => {
      const knee = max(0, 1 - abs(v - .683) * 3.25);
      const f = .0035 * sin(7 * TAU * u + v * 4) * (1 - v) * ease(v * 12);
      return [
        x + X * f,
        y + .003 * sin(3 * TAU * u) * (1 - v) * ease(v * 12),
        z + Z * f + .032 * knee * max(0, Z) ** 2
      ];
    });
    const sock = finish(closed(at, rows, 16, (u, v) => band(v, .29, .36, .4, .47), IVORY, IVORY, true));
    const tapes = [];
    for (const h of [.202, .509]) {
      const wrap = (u, v) => {
        const p = at(u, h + .042 * v + .006 * sin(TAU * u));
        return [p[0] * 1.016, p[1], p[2] * 1.016];
      };
      tapes.push(shell({ at: wrap, around: 16, along: 1, color: h < .3 ? "#E1DED4" : "#E5E1D5" }));
    }
    const tape = overlay(tapes);
    tape.tintedMetal = .24;
    return { sock, tape };
  });

  const kneeCup = M.cached(() => {
    const g = ball(.164, .158, .177, 0, -.008, .022, IVORY, 14, .86);
    g.smooth = true;
    return finish(g);
  });

  const profileStrip = (points, width, color) => {
    const g = M.geometry(), c = rgb(color);
    for (const p of points) {
      g.verts.push(-width / 2, p[1], p[0], width / 2, p[1], p[0], width / 2, p[2], p[0], -width / 2, p[2], p[0]);
    }
    const quad = (a, b, c0, d) => M.face(g, [a, b, c0, d], c, { emissive: 0 });
    for (let i = 1; i < points.length; i++) {
      const a = (i - 1) * 4, b = i * 4;
      quad(a, a + 1, b + 1, b);
      quad(a + 1, a + 2, b + 2, b + 1);
      quad(a + 2, a + 3, b + 3, b + 2);
      quad(a + 3, a, b, b + 3);
    }
    const a = (points.length - 1) * 4;
    quad(3, 2, 1, 0);
    quad(a, a + 1, a + 2, a + 3);
    return g;
  };

  const skate = M.cached(() => {
    const rows = [
      [0, .122, .225, .063], [.045, .14, .246, .066], [.145, .145, .251, .067],
      [.24, .143, .246, .067], [.39, .144, .232, .055], [.52, .143, .197, .024],
      [.67, .139, .163, -.006], [.8, .135, .15, -.018], [.94, .13, .14, -.024], [1, .119, .132, -.029]
    ];
    const at = surface(rows, .092, .342, .33, (x, y, z, u, v, X, Z) => [
      x, y + .035 * max(0, -Z) * ease((v - .63) / .37) - .032 * max(0, Z) * v, z
    ]);
    const parts = [closed(at, rows, 16, (u, v) => v < .145 ? SOLE : v > .94 ? "#383138" : RUBBER, SOLE, RUBBER)];
    const tongue = [[0, .068, .019, .222], [.33, .078, .023, .181], [.75, .083, .025, .132], [1, .071, .024, .119]];
    parts.push(closed(surface(tongue, .167, .341, .1), tongue, 8, PALM, PALM, PALM));
    for (const s of [-1, 1]) {
      const u = s < 0 ? .75 : .25;
      parts.push(patch(at, [[[-.083, -.035], [.062, -.061], [.077, .035], [-.049, .067]]], u, .55, "#3D3D43", .003));
      parts.push(line(at, [[-.066, -.021], [.048, -.042]], .009, u, .55, OX, .004));
      parts.push(cushion(.033, .088, .097, s * .129, .258, -.061, SOLE));
    }
    for (let i = 0; i < 5; i++) {
      const y = .183 + .026 * i, z = .236 - .022 * i, w = .061 + .003 * i;
      parts.push(M.beam(-w, y, z, w, y + .021, z - .016, .008, LACE));
      parts.push(M.beam(w, y, z + .001, -w, y + .021, z - .015, .008, LACE));
    }
    parts.push(profileStrip([[-.166, .068, .084], [-.127, .071, .102], [.221, .071, .102], [.285, .076, .092]], .072, TAPE));
    parts.push(profileStrip([[-.152, .026, .047], [-.118, .021, .046], [.208, .021, .046], [.269, .033, .05]], .046, WHITE));
    parts.push(profileStrip([[-.15, .035, .082], [-.112, .031, .085], [-.064, .073, .087]], .056, WHITE));
    parts.push(profileStrip([[-.007, .036, .045], [.031, .032, .082], [.064, .037, .085], [.104, .075, .086]], .048, WHITE));
    parts.push(profileStrip([[.161, .075, .088], [.205, .034, .09], [.248, .035, .081], [.27, .048, .079]], .053, WHITE));
    const runner = profileStrip([
      [-.167, .035, .048], [-.154, .017, .042], [-.13, .006, .035], [-.095, .001, .033],
      [-.045, 0, .031], [.113, 0, .031], [.181, .002, .032], [.227, .009, .037],
      [.258, .021, .044], [.277, .041, .052]
    ], .0085, STEEL);
    runner.polishedMetal = .85;
    runner.chrome = .38;
    return { boot: merge(parts), runner };
  });

  // A rounded leather section swept around the grip. The bore is the local z axis.
  const gripRoll = (a, b, inner, outer, z0, z1, width, color, steps = 5, n = 8) => {
    const p = [0, 0];
    const at = (u, v) => {
      section(u, p);
      const angle = mix(a, b, v);
      const edge = .79 + .21 * ease(min(v, 1 - v) * 6);
      const r = (inner + outer) * .5 + (outer - inner) * .5 * p[1] * edge;
      return [r * cos(angle), r * sin(angle), mix(z0, z1, v) - width * .5 * p[0] * edge];
    };
    const g = shell({ at, around: n, along: steps, color });
    const end = typeof color === "function" ? OX : color;
    return caps(g, n, end, end);
  };

  // Knuckles at +x, fingers along +y. The thumb side is +z on a right hand and -z on a left one.
  const makeGlove = (s, pointing = false) => {
    const parts = [];
    const cuffRows = [
      [0, .047, .056], [.1, .057, .064], [.2, .06, .067],
      [.36, .063, .07], [.72, .072, .076], [.81, .074, .078],
      [.9, .075, .079], [.97, .074, .078], [1, .068, .074]
    ];
    const cuff = surface(cuffRows, .046, .123, .48, (x, y, z, u, v, X, Z) => [
      x + .003 * v, y + .007 * X * v - .006 * abs(Z) * (1 - v), z
    ]);
    parts.push(cloth(cuff, cuffRows, 16, (u, v) =>
      v < .1 ? DARK : v < .2 ? RED : v < .72 ? WINE : v < .81 ? OX : v < .9 ? WHITE : WINE,
    { lining: DARK }));
    const cuffLip = (u, v) => {
      const p = cuff(u, 1);
      return [p[0] * (.83 + .17 * v), p[1] - .006 * (1 - v), p[2] * (.83 + .17 * v)];
    };
    parts.push(shell({ at: cuffLip, around: 16, along: 1, color: OX, lining: DARK }));
    parts.push(thread(cuff, [[-.055, 0], [.055, 0]], .25, .652, "#D78E78", .0016, .006, .004));
    parts.push(line(cuff, [[-.027, -.004], [-.008, .003], [.026, .003]], .0045, .25, .43, WHITE, .002));

    // A continuous suede palm leaves the shaft visible at both ends.
    const palmAt = (u, v) => {
      const a = TAU * u;
      const r = .0345 + .0125 * cos(TAU * v);
      return [r * cos(a), r * sin(a), .061 * sin(TAU * v)];
    };
    const palm = shell({
      at: palmAt, around: 16, along: 8,
      color: (u, v) => v > .25 && v < .75 ? "#A47850" : u > .25 && u < .77 ? PALM : OX
    });
    parts.push(palm);
    parts.push(gripRoll(.53, 2.63, .023, .052, 0, 0, .125, (u, v) => u > .27 && u < .73 ? "#A77951" : PALM, 6));
    parts.push(gripRoll(2.14, 3.36, .037, .056, -.012 * s, -.015 * s, .083, "#D3AC7D", 4));

    // Four back rolls stop at the hinge line of the fingers.
    for (let i = 0; i < 4; i++) {
      const y = -.019 + .0225 * i;
      const x = .053 - .0045 * abs(i - 1.4);
      const pad = cushion(.042, .024, .128 - .006 * abs(i - 1.5), 0, 0, 0, i === 3 ? RED : LEATHER);
      M.turnedZ(pad, .15 - .095 * i);
      parts.push(M.moved(pad, x, y, 0));
      const seam = thread(K.flat(.13, .025), [[-.052, 0], [.052, 0]], .5, .5,
        i === 3 ? "#E9B3A0" : "#D76B53", .0008, .006, .0045);
      M.turnedY(seam, PI * .5);
      parts.push(M.moved(seam, x + .0205, y + .006, 0));
    }

    for (let i = 0; i < 4; i++) {
      const z = s * (-.04725 + .0315 * i);
      const tip = i === 3 ? .006 * s : 0;
      if (pointing && i === 3) {
        parts.push(cushion(.039, .079, .034, .038, -.054, z, RED));
        parts.push(cushion(.034, .067, .032, .035, -.124, z, LEATHER));
        parts.push(cushion(.025, .059, .026, .023, -.125, z, PALM));
        parts.push(cushion(.035, .006, .033, .036, -.092, z, OX));
        continue;
      }
      const short = i === 0 ? .11 : 0;
      parts.push(gripRoll(-1.31 + short, .18, .031, .067 - .003 * abs(i - 1.5),
        z, z, .0305, (u, v) => u > .32 && u < .68 ? OX : v < .19 ? RED : LEATHER, 5));
      parts.push(gripRoll(-2.65 + short, -1.36 + short, .0225, .055,
        z + tip, z, .029, (u, v) => u > .25 && u < .76 ? PALM : v < .3 ? "#B78B60" : LEATHER, 5));
      parts.push(gripRoll(-1.375 + short, -1.295 + short, .032, .055, z, z, .0275, DARK, 1, 6));
      parts.push(gripRoll(-.98, -.89, .064, .066, z, z, .019, "#D98166", 1, 6));
    }

    // The thumb lock crosses the palm diagonally and closes over the index.
    parts.push(gripRoll(1.95, 3.17, .041, .071, .052 * s, .048 * s, .044, LEATHER, 5));
    parts.push(gripRoll(3.1, 4.05, .049, .075, .048 * s, .012 * s, .044, RED, 5));
    parts.push(gripRoll(3.29, 3.4, .071, .076, .04 * s, .036 * s, .039, WHITE, 1, 6));
    parts.push(gripRoll(3.84, 4.13, .043, .063, .017 * s, .008 * s, .035, PALM, 2, 6));
    parts.push(gripRoll(1.1, 1.98, .035, .061, -.044 * s, -.04 * s, .034, WINE, 3));

    const g = merge(parts);
    g.tintedMetal = .085;
    return g;
  };
  const gloveR = M.cached(() => finish(makeGlove(1), 6)), gloveL = M.cached(() => finish(makeGlove(-1), 6));
  const pointR = M.cached(() => finish(makeGlove(1, true), 6)), pointL = M.cached(() => finish(makeGlove(-1, true), 6));

  const DOME = { bottom: .139, top: .966, rows: [
    [0, .463, .422], [.035, .476, .435], [.078, .481, .44],
    [.18, .485, .444], [.306, .486, .445], [.333, .478, .437],
    [.357, .484, .443], [.49, .483, .443], [.61, .477, .438],
    [.69, .464, .426], [.755, .443, .408], [.82, .405, .378],
    [.887, .335, .318], [.946, .239, .232], [.982, .135, .136],
    [1, .032, .035]
  ] };
  // How far the helmet's edge lifts over the face and the ears, by which way it looks.
  const lift = (X, Z) => .414 * max(0, Z) ** 3.4 + .07 * abs(X) ** 4 - .015 * max(0, -Z);

  // Hair goes under a helmet: a copy of what is on the head, with everything above the helmet's edge pressed inside it.
  // The face and any hair hanging out below keep their shape. `fit` is the helmet's place and size on the head.
  const pressed = (source, fit, px = 0, py = 0, pz = 0, sx = 1, sy = 1, sz = 1) => {
    const g = M.merge(source), v = g.verts, rows = DOME.rows;
    for (let k = 0; k < v.length; k += 3) {
      const x = (px + v[k] * sx - fit.x) / fit.hx, z = (pz + v[k + 2] * sz - fit.z) / fit.hz;
      let y = (py + v[k + 1] * sy - fit.y) / fit.hy;
      const far = hypot(x, z) || 1;
      if (y < DOME.bottom + lift(x / far, z / far)) continue;
      if (y > .68) y = .68 + .19 * (1 - Math.exp((.68 - y) / .19));
      const t = clamp((y - DOME.bottom) / (DOME.top - DOME.bottom), 0, 1);
      let i = 1;
      while (i < rows.length - 1 && t > rows[i][0]) i++;
      const a = rows[i - 1], b = rows[i], w = (t - a[0]) / (b[0] - a[0]);
      const over = max(1, hypot(x / mix(a[1], b[1], w), z / mix(a[2], b[2], w)) / .94);
      v[k] = (fit.x + x / over * fit.hx - px) / sx;
      v[k + 1] = (fit.y + y * fit.hy - py) / sy;
      v[k + 2] = (fit.z + z / over * fit.hz - pz) / sz;
    }
    g.smooth = source.smooth;
    if (source.normals) g.normals = source.normals;
    return g;
  };
  // How high the eyes reach, if that is over `least`: what a blink changes on the front of the head. A big head keeps
  // its faces packed and unpacks each one it is asked for, so there the points alone are compared.
  const browOf = (open, closed, least) => {
    const spot = (v, k) => 1.37 * v[k] + 7.91 * v[k + 1] + 31.7 * v[k + 2];
    const high = (v, k) => v[k + 1] > least && v[k + 2] > 0;
    const p = open.verts, q = closed.verts, still = new Set();
    let top = least;
    if (open.faces.length > 4000) {
      for (let k = 0; k < q.length; k += 3) if (high(q, k)) still.add(spot(q, k));
      for (let k = 0; k < p.length; k += 3) if (high(p, k) && !still.has(spot(p, k))) top = max(top, p[k + 1]);
      return top;
    }
    const key = (v, f) => f.i.reduce((sum, j, i) => sum + (i + 1) * spot(v, 3 * j), f.color[0] * 113 + f.color[1] * 59 + f.color[2] * 17);
    for (const f of closed.faces) still.add(key(q, f));
    for (const f of open.faces) if (!still.has(key(p, f))) for (const j of f.i) if (high(p, 3 * j)) top = max(top, p[3 * j + 1]);
    return top;
  };

  const helmet = M.cached(() => {
    // The fitting envelope stays unchanged. The moulding comes in a few millimetres around it.
    const rows = DOME.rows.filter(r => r[0] !== .69);
    const n = 64, sides = [.3125, .3185, .6815, .6875];
    const at = surface(rows, DOME.bottom, DOME.top, .115, (x, y, z, u, v, X, Z) => {
      const opening = lift(X, Z), high = ease((v - .48) / .26);
      const crown = 1 - ease((v - .849) / .151);
      const ridge = .012 * max(0, 1 - abs(x) / .084) * high;
      const flute = .007 * bell((abs(x) - .091) / .031) * high * crown;
      const seam = .005 * max(0, 1 - abs(v - .333) * 38);
      const rear = max(0, -Z);
      const lap = .005 * ease((min(u, 1 - u) - .3125) / .006)
        * ease((v - .281) / .076) * (1 - ease((v - .897) / .103));
      const tuck = .013 * rear * (1 - ease(v / .48));
      const inset = .006 * (1 - ease((v - .755) / .245));
      return [
        x - (inset + seam + lap) * X,
        y + opening * (1 - ease(v / .72)) * (1 - .35 * v) + ridge - flute,
        z + .004 - (.003 + seam + lap) * Z + tuck
      ];
    });

    // Leave actual openings in the shell. Each opening gets a bevel, a deep return and a dark floor.
    const vents = [];
    const skin = cloth(at, rows, n, (u, v) => {
      const d = min(u, 1 - u), column = Math.floor(d * n);
      const side = abs(sin(TAU * u));
      if (v > .61 && v < .755 && (column === 12 || column === 14 || column === 16 || column === 24)) {
        vents.push(Math.floor(u * n));
        return null;
      }
      if (v < .035) return "#25171E";
      if (v < .078) return RED;
      if (v > .306 && v < .333) return "#411720";
      if (v >= .333 && v < .357) return "#29151C";
      if (d > .3125 && d < .3185 && v > .306 && v < .946) return "#32141E";
      if (side > .74 && v > .18 && v < .61) return d > .3185 ? "#B82B25" : RED;
      if (v > .61 && side < .145) return "#722432";
      if (v > .755 && side < .25) return "#451923";
      return d > .3185 ? "#581F2A" : WINE;
    }, { sides });
    const parts = [caps(skin, n + 2, null, WINE)], trim = [];
    const well = (column, depth) => {
      const g = M.geometry(), start = column / n;
      const outer = [[0, 0], [.5, 0], [1, 0], [1, .5], [1, 1], [.5, 1], [0, 1], [0, .5]];
      const mouth = [[.17, .205], [.3, .092], [.635, .092], [.786, .205],
        [.843, .797], [.708, .91], [.369, .91], [.216, .797]];
      const a = at(start, .61), b = at(start + 1 / n, .61);
      const c = at(start + 1 / n, .755), d = at(start, .755);
      const normal = K.normal(at, start + .5 / n, .683);
      const ring = (outline, k, recess) => {
        const ids = [];
        for (const p of outline) {
          const x = .5 + (p[0] - .5) * k, y = .5 + (p[1] - .5) * k;
          const i = g.verts.length / 3;
          for (let j = 0; j < 3; j++) {
            g.verts.push(mix(mix(a[j], b[j], x), mix(d[j], c[j], x), y) - recess * normal[j]);
          }
          ids.push(i);
        }
        return ids;
      };
      const join = (p, q, color) => {
        for (let i = 0; i < 8; i++) {
          const j = (i + 1) % 8;
          M.face(g, [p[i], p[j], q[j], q[i]], rgb(color), { emissive: 0 });
        }
      };
      const rim = ring(outer, 1, 0), lip = ring(mouth, 1, 0);
      const bevel = ring(mouth, .84, .0045), floor = ring(mouth, .75, depth);
      join(rim, lip, WINE);
      join(lip, bevel, "#792738");
      join(bevel, floor, "#291720");
      M.face(g, floor, rgb("#15171C"), { emissive: 0 });
      return g;
    };
    for (const column of vents) parts.push(well(column, .017));

    const rolled = (u, v) => {
      const p = at(u, 0);
      const k = .954 + .046 * v;
      return [p[0] * k, p[1] + .009 * (1 - v), p[2] * k];
    };
    const liner = (u, v) => {
      const p = at(u, .078 * v);
      const k = .954 - .009 * v;
      return [p[0] * k, p[1] + .009, p[2] * k];
    };
    parts.push(shell({ at: rolled, around: 40, along: 1, color: SOLE, lining: DARK }));
    parts.push(shell({ at: liner, around: 40, along: 2, color: "#242328", lining: "#211E24" }));

    const screw = (list, on, u, v, r, lift) => {
      const disc = (size, color, height) => {
        const edge = [];
        for (let i = 0; i < 10; i++) {
          const a = TAU * i / 10;
          edge.push([size * cos(a), size * sin(a)]);
        }
        list.push(patch(on, K.blob(edge), u, v, color, height));
      };
      disc(r, "#332A30", lift);
      disc(r * .79, STEEL, lift + .0016);
      disc(r * .58, "#D1D8D8", lift + .0023);
      list.push(line(on, [[-.43 * r, -.17 * r], [.43 * r, .17 * r]], .0032, u, v, SOLE, lift + .0031));
    };

    for (const s of [-1, 1]) {
      const u = s < 0 ? .75 : .25;
      const earRows = [
        [0, .117, .115], [.19, .135, .136], [.48, .136, .134],
        [.72, .122, .121], [.82, .098, .1], [.9, .077, .079],
        [.97, .063, .065], [1, .051, .053]
      ];
      const ear = closed(surface(earRows, -.035, .044, .74), earRows, 16,
        (q, v) => v < .72 ? WINE : v < .82 ? OX : v < .97 ? DARK : RUBBER, DARK, RUBBER);
      M.turnedZ(ear, -s * PI * .5);
      parts.push(M.moved(ear, s * .456, .245, .013));
      trim.push(line(at, [[-.169, -.032], [-.051, .01], [.137, .037]], .019, u, .457, FIRE, .004));
      trim.push(line(at, [[-.147, -.061], [.02, -.041], [.16, .01]], .008, u, .446, WHITE, .005));

      const latch = s > 0 ? .331 : .669;
      screw(trim, at, latch, .401, .017, .002);
      screw(trim, at, latch, .548, .016, .002);

      // The bail sits outside the ear padding and takes the pull of the chin strap.
      parts.push(M.tube({
        path: t => ({
          x: s * (.452 + .015 * sin(PI * t)),
          y: .254 - .142 * sin(PI * t) - .021 * t,
          z: -.055 + .176 * (.5 - .5 * cos(PI * t))
        }),
        radius: t => .0135 + .0025 * sin(PI * t),
        rings: 12, segments: 6, colorFn: () => DARK
      }));
      parts.push(box(.031, .033, .035, s * .442, .112, .091, STEEL, .004));
    }

    // A flat webbing strap follows the jaw, with a wider padded centre.
    const strapShape = [0, 0];
    const strap = (u, v) => {
      section(u, strapShape);
      const a = PI * (v - .5), x = sin(a), z = cos(a);
      const pad = 1 - ease((abs(x) - .22) / .19);
      const r = (.0065 + .006 * pad) * strapShape[1];
      return [
        (.449 + r) * x,
        .013 + .099 * (1 - z) ** 1.26 - (.014 + .008 * pad) * strapShape[0],
        .074 + (.243 + r) * z
      ];
    };
    parts.push(caps(shell({
      at: strap, around: 8, along: 20,
      color: (u, v) => abs(v - .5) < .111 ? WINE : u > .32 && u < .68 ? RUBBER : "#30232A"
    }), 8, DARK, DARK));

    trim.push(number(at, "27", .5, .232, .131, .161, WHITE, RED, .005));
    trim.push(line(at, [[-.081, 0], [.081, 0]], .007, .5, .083, WHITE, .006));
    trim.push(line(at, [[-.121, 0], [.121, 0]], .01, .5, .115, RED, .005));

    const lid = merge([...parts, ...trim]);
    lid.tintedMetal = .55;

    const visorAt = (u, v) => {
      const a = (u - .5) * 2.84, x = sin(a), z = cos(a);
      const k = .99 / (abs(x) ** 4 + abs(z) ** 4) ** .25;
      return [.49 * x * k, .265 + .305 * v + .063 * (1 - v) * x * x, .46 * z * k + .024];
    };
    const visor = shell({ at: visorAt, from: .001, to: .999, around: 40, along: 3, color: "#D1E5EB" });
    visor.glass = .9;
    visor.glassOpacity = .083;
    visor.castShadow = false;

    const rimAt = (u, v) => {
      const p = visorAt(u, v * .028);
      return [p[0] * 1.002, p[1], p[2] * 1.002];
    };
    const clearTrim = [shell({
      at: rimAt, from: .001, to: .999, around: 40, along: 1,
      color: "#607A8C", lining: "#536D7E"
    })];
    for (const u of [.026, .974]) {
      screw(clearTrim, visorAt, u, .56, .016, .001);
      screw(clearTrim, visorAt, u, .811, .015, .001);
    }

    // Fine reflections run across the curved shield and leave the middle of the sightline clear.
    const glint = (from, to, lo, hi, width, color) => {
      const streak = (u, v) => {
        const t = (u - from) / (to - from);
        const w = width * (.13 + .87 * sin(PI * t));
        const p = visorAt(u, mix(lo, hi, t) + (v - .5) * w);
        return [p[0] * 1.0018, p[1], p[2] * 1.0018];
      };
      clearTrim.push(shell({ at: streak, from, to, around: 13, along: 1, color, emissive: .25 }));
    };
    glint(.109, .398, .353, .729, .012, "#AACBD8");
    glint(.168, .361, .328, .582, .0057, "#D1E5E9");
    glint(.61, .873, .261, .594, .008, "#A1C3D2");

    const bareLid = merge([lid, ...clearTrim]);
    bareLid.tintedMetal = .55;
    return { lid, bareLid, visor };
  });

  // The toe runs along +z. Positive x is the hollow side of the right-shot blade.
  const curveAt = t => .043 * t * t - .011 * t;
  const rockerAt = t => .002 + .014 * max(0, (.15 - t) / .15) ** 2 + .031 * max(0, (t - .78) / .22) ** 2;
  const bladeLength = .337;
  const bladeStart = -.019;

  const makeBlade = hand => {
    const g = M.geometry(), n = 24;
    for (let i = 0; i <= n; i++) {
      const t = i / n, z = bladeStart + bladeLength * t;
      const x = hand * curveAt(t), bottom = rockerAt(t);
      const top = .079 + .009 * sin(PI * t) - .022 * max(0, (t - .885) / .115) ** 2;
      const half = .0084 + .0026 * (1 - ease(t * 5)) + (i % 2) * .0006;
      const skew = .008 * sin(PI * t);
      const open = hand * (.003 + .004 * t);
      g.verts.push(
        x - half, bottom, z,
        x + half, bottom, z,
        x + half - open, top, z + skew,
        x - half - open, top, z + skew
      );
    }
    for (let i = 0; i < n; i++) {
      const a = i * 4, b = a + 4;
      const c = rgb(i % 2 ? "#25282E" : RUBBER);
      const edge = rgb(i % 2 ? "#34383E" : "#292C32");
      M.face(g, [a, a + 1, b + 1, b], c, { emissive: 0 });
      M.face(g, [a + 1, a + 2, b + 2, b + 1], c, { emissive: 0 });
      M.face(g, [a + 2, a + 3, b + 3, b + 2], edge, { emissive: 0 });
      M.face(g, [a + 3, a, b, b + 3], c, { emissive: 0 });
    }
    const end = 4 * n;
    M.face(g, [3, 2, 1, 0], rgb(RUBBER), { emissive: 0 });
    M.face(g, [end, end + 1, end + 2, end + 3], rgb(RUBBER), { emissive: 0 });
    const socket = cushion(.036, .074, .044, 0, .059, .002, RUBBER, 8, .18);
    const heelWrap = cushion(.0375, .009, .0445, 0, .082, .002, "#36393E", 8, .18);
    const result = merge([g, socket, heelWrap], false);
    result.tintedMetal = .065;
    return result;
  };

  const stick = M.cached(() => {
    const upperRows = [
      [0, .0154, .0116], [.029, .0154, .0116], [.05, .0154, .0116],
      [.064, .0154, .0116], [.68, .0154, .0116], [.718, .0154, .0116],
      [.732, .0158, .012], [.76, .016, .0123], [.81, .016, .0123],
      [.86, .016, .0123], [.91, .016, .0123], [.957, .016, .0123],
      [.964, .019, .014], [.988, .0195, .0145], [1, .018, .013]
    ];
    const upperAt = surface(upperRows, 0, 1, .055);
    const upper = [closed(upperAt, upperRows, 12, (u, v) => {
      if (v > .964) return v > .988 ? WHITE : TAPE;
      if (v > .732) return (v > .81 && v < .86) || (v > .91 && v < .957) ? "#D1CBBE" : TAPE;
      if (v > .718) return WINE;
      if (v > .68) return OX;
      if (v < .029) return "#333A44";
      if (v < .05) return RED;
      if (v < .064) return WHITE;
      return u > .25 && u < .5 ? "#39414C" : "#262D37";
    }, "#303641", TAPE)];
    for (let i = 0; i < 4; i++) {
      const y = .78 + .047 * i;
      upper.push(M.box({ w: .0327, h: .0034, d: .0252, offset: { x: 0, y, z: 0 }, color: "#BEB8AC" }));
    }
    const lowerRows = [
      [0, .015, .011], [.035, .015, .011], [.085, .015, .011],
      [.58, .0154, .0116], [.63, .0154, .0116], [.671, .0154, .0116],
      [.696, .0154, .0116], [.72, .0154, .0116], [.75, .0154, .0116],
      [1, .0154, .0116]
    ];
    const lowerAt = surface(lowerRows, 0, 1, .055);
    const lower = closed(lowerAt, lowerRows, 12, (u, v) => {
      if (v < .035) return RUBBER;
      if (v < .085) return "#3A353A";
      if (v < .58) return u > .25 && u < .5 ? FIRE : RED;
      if (v < .63) return LEATHER;
      if (v < .671) return WINE;
      if (v < .696) return WHITE;
      if (v < .72) return RED;
      if (v < .75) return OX;
      return "#303742";
    }, RUBBER, "#303742");
    const handle = merge(upper, false);
    handle.tintedMetal = .28;
    lower.smooth = false;
    lower.tintedMetal = .28;
    return { handle, lower, right: makeBlade(1), left: makeBlade(-1) };
  });

  const set3 = (v, x, y, z) => { v[0] = x; v[1] = y; v[2] = z; return v; };
  const xyz = (v, x, y, z) => { v.x = x; v.y = y; v.z = z; };
  const zero = v => { v.x = v.y = v.z = 0; };
  const copyPosition = (n, p) => xyz(n.position, p[0], p[1], p[2]);
  const vec = () => new Float64Array(3);
  const copy3 = (o, p) => set3(o, p[0], p[1], p[2]);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const length3 = a => hypot(a[0], a[1], a[2]);
  const normalize = (v, x = 0, y = -1, z = 0) => {
    const d = length3(v);
    if (d < .000001) return set3(v, x, y, z);
    return set3(v, v[0] / d, v[1] / d, v[2] / d);
  };
  const along3 = (o, p, d, t) => set3(o, p[0] + d[0] * t, p[1] + d[1] * t, p[2] + d[2] * t);
  const between = (o, a, b) => set3(o, b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const blend3 = (o, a, b, t) => set3(o, mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t));
  const finite = (x, fallback = 0) => Number.isFinite(x) ? x : fallback;
  const deltaAngle = (a, b) => atan2(sin(b - a), cos(b - a));
  const angleMix = (a, b, t) => a + deltaAngle(a, b) * t;

  // A closed-form critically damped spring remains stable on long replay frames.
  const spring = (state, index, goal, rate, dt, reset) => {
    // Reserve floats 40–47 for the hem. The wrist and free hand used those slots in this build.
    const k = index * 2 + (index >= 20 ? 8 : 0);
    if (reset) {
      state[k] = goal;
      state[k + 1] = 0;
      return goal;
    }
    const x = state[k] - goal, v = state[k + 1];
    const a = v + rate * x, e = exp(-rate * dt);
    state[k] = goal + (x + a * dt) * e;
    state[k + 1] = (v - rate * a * dt) * e;
    return state[k];
  };

  // For a body that is all head, as shares of its round part: where the helmet's edge sits and how snug it is, where
  // the arms come out, and how high the sweater reaches in front (under the mouth), at the sides and behind.
  const BALL = Object.freeze({ brim: .34, snug: .8, arms: .4, front: .17, back: .66, face: .13, hem: .035 });

  // A sweater cut from the body itself: its outline, a finger wider, up to a line that dips under the face.
  const roundSweater = (geometry, cx, cz, bottom, dome) => {
    const AROUND = 32, UP = 12, v = geometry.verts, tall = dome - bottom, far = new Float64Array(AROUND * (UP + 1));
    const top = u => bottom + tall * mix(BALL.front, BALL.back, ease((min(u, 1 - u) - BALL.face) / .14));
    const reach = (i, j) => bottom + tall * mix(BALL.hem, BALL.back, j / UP);
    for (const { i: f } of geometry.faces) {
      for (let k = 2; k < f.length; k++) {
        const a = 3 * f[0], b = 3 * f[k - 1], c = 3 * f[k];
        const low = min(v[a + 1], v[b + 1], v[c + 1]), high = max(v[a + 1], v[b + 1], v[c + 1]);
        for (let j = 0; j <= UP; j++) {
          const y = reach(0, j);
          if (y < low || y > high) continue;
          // Where the level cuts this triangle: one short segment, seen from the middle.
          const cut = [];
          for (const [p, q] of [[a, b], [b, c], [c, a]]) {
            const d = v[q + 1] - v[p + 1], t = d ? (y - v[p + 1]) / d : -1;
            if (t >= 0 && t <= 1) cut.push([v[p] + t * (v[q] - v[p]) - cx, v[p + 2] + t * (v[q + 2] - v[p + 2]) - cz]);
          }
          if (cut.length < 2) continue;
          const [p, q] = cut, ex = q[0] - p[0], ez = q[1] - p[1];
          for (let i = 0; i < AROUND; i++) {
            const dx = sin(TAU * i / AROUND), dz = cos(TAU * i / AROUND), d = dx * ez - dz * ex;
            if (abs(d) < 1e-9) continue;
            const along = (p[0] * ez - p[1] * ex) / d, t = (p[0] * dz - p[1] * dx) / d;
            if (t >= -.001 && t <= 1.001 && along > far[j * AROUND + i]) far[j * AROUND + i] = along;
          }
        }
      }
    }
    // Cloth hangs: under the widest part it falls nearly straight instead of following the body in.
    for (let j = UP - 1; j >= 0; j--) for (let i = 0; i < AROUND; i++) far[j * AROUND + i] = max(far[j * AROUND + i], .93 * far[(j + 1) * AROUND + i]);
    const at = (u, w) => {
      const line = top(u - Math.floor(u)), y = mix(bottom + BALL.hem * tall, line, w), a = (u - Math.floor(u)) * AROUND, i = Math.floor(a) % AROUND, n = (i + 1) % AROUND, s = a - Math.floor(a);
      const h = clamp((y - reach(0, 0)) / (reach(0, UP) - reach(0, 0)), 0, 1) * UP, j = min(UP - 1, Math.floor(h)), t = h - j;
      const r = mix(mix(far[j * AROUND + i], far[j * AROUND + n], s), mix(far[(j + 1) * AROUND + i], far[(j + 1) * AROUND + n], s), t);
      const loose = tall * (.034 + .006 * sin(9 * TAU * u) * (1 - w)) * (1 - .55 * ease((w - .9) / .1));
      return [cx + sin(TAU * u) * (r + loose), y, cz + cos(TAU * u) * (r + loose)];
    };
    const rows = [0, .06, .12, .17, .23, .4, .58, .76, .88, .94, 1].map(w => [w]);
    const body = cloth(at, rows, 40, (u, w) => w > .88 ? WINE : w > .76 ? RED : band(w, .06, .12, .17, .23), { lining: WINE });
    return merge([finish(body), number(at, "27", .5, .47, .235 * tall, .3 * tall, WINE, RED, .0045)]);
  };
  const create = ({ cave, renderer }) => {
    const P = cave.parts, root = cave.root, h = cave.traits.height, unit = h / 1.3;
    const mine = new Set(), owned = [], pieces = [], body = [], gear = [], hoods = [];
    const node = (parent, spec) => {
      const n = createNode(spec);
      mine.add(n);
      owned.push(n);
      addChild(parent, n);
      return n;
    };
    const piece = (parent, geometry, threshold, sx = 1, sy = 1, sz = 1, x = 0, y = 0, z = 0) => {
      const n = node(parent, { geometry, visible: false, position: { x, y, z }, scale: { x: sx, y: sy, z: sz } });
      pieces.push({ n, threshold, sx, sy, sz, x, y, z, k: 1, on: false });
      return n;
    };
    const joint = parent => {
      const n = node(parent, { visible: true });
      n.quaternion = Q.create();
      return n;
    };
    const suit = BL.cleanroomSuit.create({ renderer, kit: { ...KIT, keep: n => mine.has(n) } });
    const remember = (n, accessory = false) => {
      if (!n) return;
      for (let i = 0; i < body.length; i++) if (body[i].n === n) return;
      body.push({ n, accessory, v: new Float64Array(9), q: null, yaw: 0, lean: 0, visible: true, geometry: null });
    };
    remember(root);
    for (const key of ["torso", "head", "legR", "legL", "armR", "armL", "forearmR", "forearmL", "fingersR", "fingersL"]) remember(P[key]);
    for (const key of ["gun", "club", "snack", "jetpack", "jetFlame", "lion", "board"]) {
      if (P[key]) gear.push({ n: P[key], on: false });
    }
    for (const n of P.nativeHat || []) remember(n, true);
    for (const n of P.nativeHeadgear || []) remember(n, true);

    const torso = P.torso, head = P.head, tb = boundsOf(torso.geometry);
    const hb = boundsOf(cave.headOpen || head.geometry), fullHead = boundsOf(head.geometry);
    // Some chests carry the neck with them; the sweater stops at the shoulders.
    const shoulders = min(tb.max[1], (head.position.y + .05 * unit - torso.position.y) / torso.scale.y);
    // Wings and packs on the back are no part of the chest's width.
    let girth = 0;
    for (let i = 0, v = torso.geometry.verts; i < v.length; i += 3) if (v[i + 2] >= 0) girth = max(girth, abs(v[i] - middle(tb, 0)));
    const tx = min(span(tb, 0), 2 * girth || span(tb, 0)) / .698, ty = max(.001, shoulders - tb.min[1]) / .938, tz = span(tb, 2) / .406;
    const tcx = middle(tb, 0), tcy = tb.min[1] + .154 * ty, tcz = middle(tb, 2) - .016 * tz;
    piece(torso, breezers(), AT.breezers, tx, ty, tz, tcx, tcy, tcz);

    const headMinX = min(hb.min[0], fullHead.min[0]), headMaxX = max(hb.max[0], fullHead.max[0]);
    const headMinZ = min(hb.min[2], fullHead.min[2]), headMaxZ = max(hb.max[2], fullHead.max[2]);
    const headX = (headMinX + headMaxX) * .5, headZ = (headMinZ + headMaxZ) * .5;
    const headBottom = min(hb.min[1], fullHead.min[1]);
    const headWidth = headMaxX - headMinX, headDepth = headMaxZ - headMinZ;
    const headHeight = max(hb.max[1], fullHead.max[1]) - headBottom;
    // Some bodies are all head, with arms and legs on it. The helmet sits on the round of it, whatever sticks up from
    // there comes out through the top, and the sweater is cut to the body.
    const ball = headWidth > 1.6 * span(tb, 0) && headHeight > 1.6 * span(tb, 1);
    let dome = headBottom + headHeight;
    if (ball) {
      const v = head.geometry.verts;
      let left = headBottom, right = headBottom;
      for (let i = 0; i < v.length; i += 3) {
        const side = (v[i] - headX) / headWidth;
        if (side < -.2) left = max(left, v[i + 1]); else if (side > .2) right = max(right, v[i + 1]);
      }
      dome = min(left, right);
    }
    const brim = headBottom + (ball ? BALL.brim * (dome - headBottom) : 0);
    const drape = joint(torso);
    let tail = null;
    if (ball) piece(head, roundSweater(head.geometry, headX, headZ, headBottom, dome), AT.sweater);
    else {
      const shirt = tailored(sweater(), tx / unit, tz / unit, abs(P.armL.position.x) / (.43 * unit));
      const chestCloth = piece(drape, shirt.cloth, AT.sweater, tx, ty, tz, tcx, tcy, tcz);
      piece(drape, shirt.marks, AT.sweater, tx, ty, tz, tcx, tcy, tcz);
      // Rotate inside the fitted scale so wide and short bodies keep the same overlap.
      tail = node(chestCloth, { geometry: shirt.hem, visible: true });
      tail.quaternion = Q.create();
    }
    let crown = dome, crownLeft = headMinX, crownRight = headMaxX;
    let crownBack = headMinZ, crownFront = headMaxZ;
    let masked = false, mouthZ = hb.max[2] + .014 * unit, mouthY = hb.min[1] + .31 * headHeight;
    for (const n of P.nativeHeadgear || []) {
      if (!n.geometry) continue;
      const b = boundsOf(n.geometry), sx = n.scale.x, sy = n.scale.y, sz = n.scale.z;
      const w = span(b, 0) * abs(sx), d = span(b, 2) * abs(sz);
      const bottom = n.position.y + min(b.min[1] * sy, b.max[1] * sy);
      const top = n.position.y + max(b.min[1] * sy, b.max[1] * sy);
      const front = n.position.z + max(b.min[2] * sz, b.max[2] * sz);
      const back = n.position.z + min(b.min[2] * sz, b.max[2] * sz);
      if (w > 1.3 * headWidth && bottom < -.08 * h) {
        const fx = min(1, .865 * headWidth / w), fz = min(1, .79 * headDepth / d);
        const fy = min(1, max(headHeight * 1.48, top - .091 * unit) / max(.001, top - bottom));
        const x = headX - middle(b, 0) * sx * fx;
        const y = headBottom + .079 * unit - min(b.min[1] * sy * fy, b.max[1] * sy * fy);
        const z = headZ - .012 * unit - middle(b, 2) * sz * fz;
        hoods.push({ n, x, y, z, sx: sx * fx, sy: sy * fy, sz: sz * fz });
        crown = max(crown, y + max(b.min[1] * sy * fy, b.max[1] * sy * fy));
        crownLeft = min(crownLeft, x + min(b.min[0] * sx * fx, b.max[0] * sx * fx));
        crownRight = max(crownRight, x + max(b.min[0] * sx * fx, b.max[0] * sx * fx));
        crownBack = min(crownBack, z + min(b.min[2] * sz * fz, b.max[2] * sz * fz));
        crownFront = max(crownFront, z + max(b.min[2] * sz * fz, b.max[2] * sz * fz));
        masked = true;
      } else {
        crown = max(crown, top);
        crownLeft = min(crownLeft, n.position.x + min(b.min[0] * sx, b.max[0] * sx));
        crownRight = max(crownRight, n.position.x + max(b.min[0] * sx, b.max[0] * sx));
        crownBack = min(crownBack, back);
        if (front > mouthZ + .045 * unit) {
          mouthZ = front + .013 * unit;
          mouthY = bottom + .38 * (top - bottom);
          masked = true;
          crownFront = max(crownFront, min(front, headZ + headDepth * .65));
        } else crownFront = max(crownFront, front);
      }
    }

    // The helmet fits the skull, which is much the same on everyone, however big the hair on it.
    const skull = !ball && !hoods.length;
    let edge = brim;
    if (skull) {
      edge = max(headBottom, 0);
      crown = min(crown, .16 * unit + (cave.headOpen && cave.headClosed ? browOf(cave.headOpen, cave.headClosed, .34 * unit) : .34 * unit));
      crownLeft = max(crownLeft, -.39 * unit); crownRight = min(crownRight, .39 * unit);
      crownBack = max(crownBack, -.3 * unit); crownFront = min(crownFront, .36 * unit);
    }
    const crownX = (crownLeft + crownRight) * .5, crownZ = (crownBack + crownFront) * .5;
    const snug = ball ? BALL.snug : masked ? .87 : .97;
    const hx = snug * ((crownRight - crownLeft) * .5 + .016 * unit) / .365;
    const hy = snug * (crown - edge + .024 * unit) / .682;
    const hz = snug * ((crownFront - crownBack) * .5 + .018 * unit) / .333;
    const helmetGeo = helmet();
    piece(head, masked ? helmetGeo.lid : helmetGeo.bareLid, AT.helmet, hx, hy, hz, crownX, edge, crownZ);
    if (!masked) piece(head, helmetGeo.visor, AT.helmet, hx, hy, hz, crownX, edge, crownZ);
    const under = new Map(), unpressed = [];
    if (skull) {
      const fit = { x: crownX, y: edge, z: crownZ, hx, hy, hz };
      for (const g of [head.geometry, cave.headOpen, cave.headClosed]) if (g) under.set(g, () => pressed(g, fit));
      for (const n of P.nativeHeadgear || []) {
        const p = n.position, k = n.scale;
        if (n.geometry && !n.quaternion && !n.rotation.x && !n.rotation.y && !n.rotation.z) {
          const g = n.geometry, at = [p.x, p.y, p.z, k.x, k.y, k.z];
          under.set(g, () => pressed(g, fit, ...at));
        }
      }
    }

    const arms = [], legs = [], blades = [], mouth = { x: 0, y: 0, z: 0 };
    const sk = skate(), sockGeo = socks();
    let standing = 0;
    for (let index = 0; index < 2; index++) {
      const side = index ? "L" : "R", s = index ? 1 : -1;
      const leg = P["leg" + side], lb = boundsOf(leg.geometry);
      const lx = span(lb, 0) / .284 * abs(leg.scale.x);
      const ly = span(lb, 1) / .642 * abs(leg.scale.y);
      const lz = span(lb, 2) / .456 * abs(leg.scale.z);
      const thigh = joint(torso), shin = joint(root), foot = joint(root), kneePad = joint(root);
      const hipScale = min(tx, tz, ly, lx * 1.08, lz * 1.08);
      piece(thigh, s > 0 ? thighL() : thighR(), AT.breezers, hipScale, hipScale, hipScale);
      piece(shin, sockGeo.sock, AT.skates, lx, ly, lz);
      piece(shin, sockGeo.tape, AT.skates, lx, ly, lz);
      piece(kneePad, kneeCup(), AT.skates, lx, min(ly, lx * 1.08), lz);
      piece(foot, sk.boot, AT.skates, lx, ly, lz);
      piece(foot, sk.runner, AT.skates, lx, ly, lz);
      const soleY = max(.1, -lb.min[1] * leg.scale.y);
      standing += (soleY + .091 * ly - leg.position.y) * .5;
      const blade = { x: 0, z: 0, yaw: 0, down: true, slip: 0 };
      blades.push(blade);
      legs.push({
        s, leg, thigh, shin, foot, kneePad, blade, lx, ly, lz, hipScale, lb, soleY,
        baseX: leg.position.x, baseY: leg.position.y, baseZ: leg.position.z,
        hip: vec(), anchor: vec(), ankle: vec(), knee: vec(), pole: vec(), front: vec(),
        upper: { quaternion: Q.create() }, lower: { quaternion: Q.create() },
        bootQ: Q.create(), down: vec(), offset: vec(), pitchQ: Q.create(),
        solvedQ: Q.create(), localQ: Q.create()
      });

      const arm = P["arm" + side], fore = P["forearm" + side], fingers = P["fingers" + side];
      const ab = boundsOf(arm.geometry), fb = fore?.geometry ? boundsOf(fore.geometry) : null;
      const measuredUpper = fore ? hypot(fore.position.x, fore.position.y, fore.position.z) * abs(arm.scale.y) : span(ab, 1) * abs(arm.scale.y) * .5;
      const measuredLower = fore ? abs(fingers?.position.y || fb?.min[1] || -.41 * unit) * abs(fore.scale.y * arm.scale.y) : measuredUpper;
      const upperLength = clamp(measuredUpper, .355 * unit, .435 * unit);
      const lowerLength = clamp(measuredLower, .365 * unit, .451 * unit);
      const width = clamp(span(ab, 0) * abs(arm.scale.x) / .284, .88 * unit, 1.09 * unit);
      const depth = clamp(span(ab, 2) * abs(arm.scale.z) / .333, .88 * unit, 1.09 * unit);
      const upper = piece(root, s > 0 ? upperL() : upperR(), AT.sweater, width, unit, depth);
      const lower = piece(root, s > 0 ? foreL() : foreR(), AT.sweater, width, unit, depth);
      upper.quaternion = Q.create();
      lower.quaternion = Q.create();
      const hand = joint(root);
      const closedGlove = s > 0 ? gloveL() : gloveR();
      const pointingGlove = s > 0 ? pointL() : pointR();
      const glove = piece(hand, closedGlove, AT.gloves, unit, unit, unit);
      arms.push({
        s, arm, fore, fingers, hand, glove, closedGlove, pointingGlove, upper, lower,
        ab, upperLength, lowerLength, reach: upperLength + lowerLength,
        handY: abs(fingers?.position.y || fb?.min[1] || -.41 * unit),
        baseX: ball ? s * .47 * headWidth * abs(head.scale.x) : arm.position.x,
        baseY: ball ? head.position.y + (headBottom + BALL.arms * (dome - headBottom)) * head.scale.y : arm.position.y, baseZ: arm.position.z,
        target: vec(), shoulder: vec(), elbow: vec(), direction: vec(), handFront: vec(),
        pole: vec(), axis: vec(), projected: vec(), across: vec(), wrist: vec(),
        qa: Q.create(), qf: Q.create(), inv: Q.create(), twist: Q.create(), freeQ: Q.create()
      });
    }

    const sticks = stick();
    const shaft = piece(root, sticks.handle, AT.stick, unit, 1, unit);
    const lowerShaft = piece(root, sticks.lower, AT.stick, unit, 1, unit);
    const blade = piece(root, sticks.right, AT.stick, unit, unit, unit);
    shaft.quaternion = Q.create();
    lowerShaft.quaternion = Q.create();
    blade.quaternion = Q.create();

    const stickLength = clamp(standing + head.position.y + headBottom * abs(head.scale.y) + .082 * unit, 1.18 * unit, 1.39 * unit);
    // How high the top of his helmet stands off the ice.
    const tall = standing + head.position.y + (edge + .7 * hy) * abs(head.scale.y);
    // How far his eyes are above his mouth.
    const eye = (edge + .36 * hy - mouthY) * abs(head.scale.y);
    const headRestX = head.position.x, headRestY = head.position.y, headRestZ = head.position.z;
    const tq = Q.create(), itq = Q.create(), hq = Q.create(), rootQ = Q.create(), tempQ = Q.create();
    const hipsQ = Q.create(), bladeQ = Q.create(), shaftQ = Q.create();
    const local = vec(), heel = vec(), top = vec(), low = vec(), direction = vec(), down = vec();
    const scratch = vec(), shaftFront = vec(), crestEdge = vec(), chest = vec(), headLocal = vec(), mouthLocal = vec();
    const flexPoint = vec(), butt = vec(), bendDir = vec(), longAxis = vec(), lowerAxis = vec();
    const freeHand = vec(), freeAxis = vec(), gripAxis = vec(), stickSide = vec(), stickUp = vec();
    const bladePos = vec(), bladeContact = vec(), bladeGoal = vec(), topGoal = vec(), socket = vec();
    const releaseBlade = vec(), releaseTop = vec(), releaseError = vec(), returnError = vec();
    const lastBlade = vec(), lastTop = vec(), lastPuck = vec(), fitTop = vec(), fitLow = vec();
    const armFront = vec(), armSide = vec(), bodyPoint = vec(), hipPoint = vec(), ahead = vec();
    const state = new Float64Array(64);
    const hemState = state.subarray(40, 48);
    const nativeHats = P.nativeHat || [];
    const invUnit = 1 / max(.001, unit);
    let posed = false, level = 0, stride = 0, breathing = 0;
    let yaw = PI, lean = 0, roll = 0, wind = 0, skateWeight = 0, stop = 0;
    let lastSpeed = 0, lastVX = 0, lastVZ = 0, stopSign = 1, wasHeld = false;
    let release = 10, shotPower = 0, shotSide = 0, initial = true, previousMood = "";
    let shift = 0, torsoTurn = 0, active = true, hand = 1;
    let shotKind = "wrist", lastKind = "wrist", lastPower = 0;
    let lastYaw = 0, lastPitch = 0, lastCup = 0, lastRoll = 0, lastGap = .38;
    let releaseYaw = 0, releasePitch = 0, releaseCup = 0, releaseRoll = 0, releaseGap = .38;
    let handling = 1, fromFace = 1, toFace = 1, hopClock = 1;
    let recoverClock = 1, recoverYaw = 0, recoverPitch = 0, recoverCup = 0;
    let previousStrike = 0, previousLevel = 0, previousSince = 0;
    let backLift = 0, kneeDown = 0, weightTransfer = 0, celebration = 0;
    let bladeReady = false, motionReady = false, resetSprings = true;

    const restore = () => {
      suit.restore();
      if (!posed) return;
      posed = false;
      for (let i = 0; i < body.length; i++) {
        const b = body[i], n = b.n, v = b.v;
        xyz(n.position, v[0], v[1], v[2]);
        xyz(n.rotation, v[3], v[4], v[5]);
        xyz(n.scale, v[6], v[7], v[8]);
        n.poseYaw = b.yaw;
        n.poseLean = b.lean;
        n.quaternion = b.q;
        n.visible = b.visible;
        n.geometry = b.geometry;
      }
      for (let i = 0; i < gear.length; i++) gear[i].n.visible = gear[i].on;
      for (let i = 0; i < pieces.length; i++) pieces[i].n.visible = false;
    };

    const keep = () => {
      posed = true;
      for (let i = 0; i < body.length; i++) {
        const b = body[i], n = b.n, v = b.v;
        v[0] = n.position.x; v[1] = n.position.y; v[2] = n.position.z;
        v[3] = n.rotation.x; v[4] = n.rotation.y; v[5] = n.rotation.z;
        v[6] = n.scale.x; v[7] = n.scale.y; v[8] = n.scale.z;
        b.yaw = n.poseYaw; b.lean = n.poseLean; b.q = n.quaternion;
        b.visible = n.visible; b.geometry = n.geometry;
        if (!b.accessory) {
          n.quaternion = null;
          n.poseYaw = n.poseLean = 0;
        }
      }
      for (let i = 0; i < gear.length; i++) {
        const g = gear[i];
        g.on = g.n.visible;
        g.n.visible = false;
      }
      for (let i = 0; i < pieces.length; i++) pieces[i].n.visible = pieces[i].on;
    };

    const wear = to => {
      level = clamp(to, 0, 1);
      suit.wear(cave, level);
      for (let i = 0; i < pieces.length; i++) {
        const p = pieces[i], n = p.n;
        const t = clamp((level - p.threshold) / .048, 0, 1);
        const settle = 1 - ease(t);
        const k = 1 - (p.threshold === AT.helmet ? .025 : .075) * settle + .024 * sin(PI * t) * (1 - t);
        p.k = k;
        p.on = level >= p.threshold;
        n.visible = p.on;
        xyz(n.scale, p.sx * k, p.sy * k, p.sz * k);
        xyz(n.position, p.x, p.y + (p.threshold === AT.helmet ? .102 : .024) * unit * settle, p.z);
      }
    };

    const rotateYXZ = (out, y, x, z) => {
      Q.fromAxisAngle(out, 0, 1, 0, y);
      Q.fromAxisAngle(tempQ, 1, 0, 0, x);
      times(out, out, tempQ);
      Q.fromAxisAngle(tempQ, 0, 0, 1, z);
      times(out, out, tempQ);
    };

    const swingHem = (dt, speed, sideways, slowing, gait, dressing, reset) => {
      const moving = dressing ? 0 : clamp(speed / 8.5, 0, 1);
      const lateral = dressing ? 0 : sideways;
      const lag = spring(hemState, 0, lateral, 12, dt, reset);
      const turnLoad = clamp((lag - lateral) / 2.6, -1, 1);
      const acceleration = reset || dressing ? 0 : clamp(-slowing / 15, -1, 1);
      const brake = dressing ? 0 : stop;
      const flutter = sin(4 * PI * stride + .46) * skateWeight;
      const trail = .139626 * moving * (1 - brake) + .046 * max(0, acceleration)
        - .151 * brake + .034 * min(0, acceleration) + .012 * flutter;
      const flare = .092 * turnLoad - .0085 * lateral + .027 * gait;
      const twist = .026 * turnLoad - .013 * gait + .006 * flutter;
      let pitch = spring(hemState, 1, clamp(trail, -.156, .139626), brake > .14 ? 33 : 16, dt, reset);
      let bank = spring(hemState, 2, clamp(flare, -.125, .125), 15, dt, reset);
      const yawHem = spring(hemState, 3, twist, 21, dt, reset);
      const limit = min(1, .1570796 / max(.0001, hypot(pitch, bank)));
      pitch *= limit;
      bank *= limit;
      rotateYXZ(tail.quaternion, yawHem, pitch, bank);
      turn(scratch, tail.quaternion, 0, 0, .012);
      xyz(tail.position, -scratch[0], -scratch[1], .012 - scratch[2]);
    };

    const poseLeg = (l, phase, weight, cross, hipY, me, suitPose, pump, speed, stopAmount, sway) => {
      const s = l.s, ly = l.ly;
      const drive = ease(phase / .56) - ease((phase - .56) / .44);
      const recovering = clamp((phase - .56) / .44, 0, 1);
      const recover = sin(PI * recovering);
      const travel = sin(TAU * phase);
      const outside = max(0, -s * cross);
      const crossing = outside * recover * weight;
      const push = drive * weight;
      const trailing = s === -hand ? backLift : 0;
      const kneel = s === -hand ? kneeDown : 0;
      const plant = s === hand ? kneeDown : 0;
      const lift = (.107 * recover * weight + .078 * crossing + (s < 0 ? .187 * pump : 0) + .151 * trailing) * ly;
      const spread = .084 + .244 * push + .085 * stopAmount;
      const x = l.baseX + s * spread * l.lx + .032 * sway * l.lx - s * .349 * crossing * l.lx + s * (.032 * trailing + .045 * kneel) * l.lx;
      const z = l.baseZ + (.038 + .095 * travel * weight - .245 * push + .177 * crossing + s * .10 * stopAmount
        + (s < 0 ? .141 * pump : 0) - .31 * trailing - .408 * kneel + .18 * plant
        + s * hand * .085 * weightTransfer) * l.lz;
      const skateYaw = s * (.095 + .46 * push - .19 * recover * weight) + .38 * cross * weight
        + stopSign * 1.1 * stopAmount + s * (.22 * trailing + .15 * kneel);
      const pitch = .24 * recover * weight + (s < 0 ? .35 * pump : 0) + .48 * trailing + .76 * kneel;
      const y = -hipY + lift + .218 * l.lz * sin(pitch);
      const hip = l.hip, ankle = l.ankle, knee = l.knee, anchor = l.anchor;
      turn(hip, hipsQ, l.baseX, l.baseY, l.baseZ);
      set3(ankle, x, y + .219 * ly, z - .008 * l.lz);
      const dx = ankle[0] - hip[0], dy = ankle[1] - hip[1], dz = ankle[2] - hip[2];
      const distance = hypot(dx, dy, dz);
      const extend = max(1, (distance + .005 * ly) / (.574 * ly));
      const a = .318 * ly * extend, b = .256 * ly * extend;
      set3(l.pole, s * (.17 + .26 * stopAmount) + .4 * cross, .08, 1);
      set3(l.front, sin(skateYaw), 0, cos(skateYaw));
      K.limb(l.upper, l.lower, hip, ankle, a, b, l.pole, FRONT, l.front, l.solvedQ);
      turn(knee, l.upper.quaternion, 0, -a, 0);
      knee[0] += hip[0]; knee[1] += hip[1]; knee[2] += hip[2];

      const ax = tcx + s * .15 * tx, ay = tcy - .196 * ty, az = tcz + .012 * tz;
      xyz(l.thigh.position, ax, ay, az);
      turn(anchor, tq, ax * torso.scale.x, ay * torso.scale.y, az * torso.scale.z);
      anchor[0] += torso.position.x;
      anchor[1] += torso.position.y;
      anchor[2] += torso.position.z;

      let kx = knee[0] - anchor[0], ky = knee[1] - anchor[1], kz = knee[2] - anchor[2];
      const gap = hypot(kx, ky, kz) || 1;
      const overlap = min(1, (.148 * l.hipScale + .113 * min(l.lx, l.lz)) / gap);
      kx *= overlap; ky *= overlap; kz *= overlap;
      set3(knee, anchor[0] + kx, anchor[1] + ky, anchor[2] + kz);
      if (kneel > 0) {
        knee[0] = mix(knee[0], x, kneel);
        knee[1] = mix(knee[1], -.0 - hipY + .162 * ly, kneel);
        knee[2] = mix(knee[2], .063 * l.lz, kneel);
        kx = knee[0] - anchor[0]; ky = knee[1] - anchor[1]; kz = knee[2] - anchor[2];
      }

      turn(l.offset, itq, kx, ky, kz);
      l.offset[0] /= torso.scale.x;
      l.offset[1] /= torso.scale.y;
      l.offset[2] /= torso.scale.z;
      if (hypot(l.offset[0], l.offset[1], l.offset[2]) < .001) set3(l.offset, 0, -1, 0);
      const along = abs(l.offset[2]) / max(.001, hypot(l.offset[0], l.offset[1], l.offset[2]));
      if (along > .975) {
        set3(l.down, 0, -1, .28);
        aim(l.thigh.quaternion, l.offset, l.down);
      } else aim(l.thigh.quaternion, l.offset, FRONT);

      set3(l.down, ankle[0] - knee[0], ankle[1] - knee[1], ankle[2] - knee[2]);
      const shinLength = max(.001, hypot(l.down[0], l.down[1], l.down[2]));
      if (abs(l.down[0] * l.front[0] + l.down[2] * l.front[2]) > shinLength * .97) l.front[1] = .45;
      aim(l.shin.quaternion, l.down, l.front);
      copyPosition(l.shin, knee);
      l.shin.scale.y = max(.73, shinLength / (.256 * ly));
      copyPosition(l.kneePad, knee);
      Q.copy(l.kneePad.quaternion, l.shin.quaternion);

      xyz(l.foot.position, x, y, z);
      Q.fromAxisAngle(l.bootQ, 0, 1, 0, skateYaw);
      Q.fromAxisAngle(l.pitchQ, 1, 0, 0, pitch);
      times(l.foot.quaternion, l.bootQ, l.pitchQ);

      if (level >= AT.breezers) {
        turn(l.offset, tq, 0, .058 * l.hipScale, -.012 * l.hipScale);
        xyz(l.leg.position, anchor[0] + l.offset[0], anchor[1] + l.offset[1], anchor[2] + l.offset[2]);
        Q.copy(l.localQ, tq);
        l.leg.quaternion = l.localQ;
        l.leg.scale.x *= .52 * l.hipScale / max(.001, l.lx);
        l.leg.scale.y *= .14 * l.hipScale / l.soleY;
        l.leg.scale.z *= .25 * l.hipScale / max(.001, l.lz);
      } else if (level >= AT.skates) {
        copyPosition(l.leg, hip);
        l.leg.quaternion = l.upper.quaternion;
        l.leg.scale.y *= a / l.soleY;
        l.leg.scale.x *= .87;
        l.leg.scale.z *= .46;
      } else {
        l.leg.rotation.x = 0;
        l.leg.rotation.z = s * .035;
        l.leg.rotation.y = s * .06;
      }

      const cy = cos(yaw), sy = sin(yaw), B = l.blade;
      const bx = x + sin(skateYaw) * .047 * l.lz, bz = z + cos(skateYaw) * .047 * l.lz;
      B.x = me.x + cy * (bx + shift) + sy * bz;
      B.z = me.z - sy * (bx + shift) + cy * bz;
      B.yaw = yaw + skateYaw;
      B.down = level >= AT.skates && lift < .018 * ly && pitch < .069;
      const scrape = abs(me.vx * cos(B.yaw) - me.vz * sin(B.yaw)) / max(1.25, speed);
      B.slip = B.down && !suitPose ? clamp(scrape * min(1, speed / 2.1) + stopAmount * .55 + push * .105, 0, 1) : 0;
    };

    const setShoulder = a => {
      turn(a.shoulder, tq, a.baseX - tcx, a.baseY - tcy, a.baseZ - tcz);
      a.shoulder[0] += tcx + torso.position.x;
      a.shoulder[1] += tcy + torso.position.y;
      a.shoulder[2] += tcz + torso.position.z;
      copyPosition(a.arm, a.shoulder);
    };

    const safeAim = (q, d, f) => {
      const length = length3(d);
      if (length < .000001) {
        Q.fromAxisAngle(q, 0, 1, 0, 0);
        return;
      }
      const k = dot(d, f);
      if (k * k > .992 * length * length * max(.000001, dot(f, f))) {
        if (abs(d[1]) < .8 * length) set3(scratch, 0, 1, 0);
        else set3(scratch, 0, 0, 1);
        aim(q, d, scratch);
      } else aim(q, d, f);
    };

    // Keep the native arm posed until the articulated sleeve and glove have covered it.
    const nativeArm = a => {
      const arm = a.arm, fore = a.fore;
      if (level >= AT.gloves) {
        arm.visible = false;
        if (fore) fore.visible = false;
        if (a.fingers) a.fingers.visible = false;
        return;
      }
      if (fore) {
        arm.quaternion = a.qa;
        Q.copy(a.qa, a.upper.quaternion);
        inverse(a.inv, a.qa);
        times(a.qf, a.inv, a.lower.quaternion);
        fore.quaternion = a.qf;
        arm.scale.y *= length3(between(a.direction, a.shoulder, a.elbow)) / max(.001, a.upperLength);
        const length = length3(between(a.direction, a.elbow, a.target));
        fore.scale.y = length / max(.001, a.handY * abs(arm.scale.y));
        if (level >= AT.sweater) {
          arm.scale.x *= .84; arm.scale.z *= .84;
          fore.scale.x *= .71; fore.scale.z *= .71;
        }
      } else {
        between(a.direction, a.shoulder, a.target);
        safeAim(a.qa, a.direction, FRONT);
        arm.quaternion = a.qa;
        arm.scale.y = length3(a.direction) / max(.001, -a.ab.min[1]);
        if (level >= AT.sweater) {
          arm.scale.x *= .72; arm.scale.z *= .72;
        }
      }
      if (a.fingers) zero(a.fingers.rotation);
    };

    // The elbow walks around the shoulder-to-palm line. Axial wrist bend is taken
    // out at the elbow before the glove is rolled about the shaft.
    const reach = (a, target, axis, topHand, twist, loose, point) => {
      const p = a.shoulder, e = a.elbow, d = a.direction, pole = a.pole;
      const s = a.s;
      copy3(a.target, target);
      between(d, p, target);
      const distance = max(.001, length3(d));
      normalize(d);
      const extension = max(1, (distance + .004 * unit) / max(.001, a.reach));
      const up = a.upperLength * extension, lowLength = a.lowerLength * extension;
      const reachD = clamp(distance, abs(up - lowLength) + .002 * unit, up + lowLength - .001 * unit);
      const along = (up * up - lowLength * lowLength + reachD * reachD) / max(.001, 2 * reachD);
      const out = sqrt(max(0, up * up - along * along));
      const high = ease((target[1] - .42 * unit) / (.52 * unit));
      const across = ease((-.05 * unit - s * target[0]) / (.52 * unit));
      turn(pole, tq, s * (topHand ? 1.14 : .97), -.33 + .22 * high, -.44 + .74 * across);
      pole[0] += s * (.15 + .4 * high);
      pole[1] -= .13 * across;
      pole[2] += .17 * high;
      const k = dot(pole, d);
      along3(pole, pole, d, -k);
      if (length3(pole) < .001) {
        set3(pole, s, -.3, -.5);
        along3(pole, pole, d, -dot(pole, d));
      }
      normalize(pole, s, 0, 0);
      along3(e, p, d, along);
      along3(e, e, pole, out);

      // Keep an elbow on the outside of the sweater even on a cross-body reach.
      between(bodyPoint, chest, e);
      turn(local, itq, bodyPoint[0], bodyPoint[1], bodyPoint[2]);
      const guard = 1 - ease((local[2] - .22 * unit) / (.22 * unit));
      const clearance = (.392 + .037 * (topHand ? 1 : 0)) * unit;
      const correction = max(0, clearance - s * local[0]) * guard;
      if (correction > 0) {
        turn(bodyPoint, tq, s * correction, 0, 0);
        e[0] += bodyPoint[0]; e[1] += bodyPoint[1]; e[2] += bodyPoint[2];
      }

      const ga = a.axis, projected = a.projected;
      // Both thumbs lie down the shaft, towards the blade.
      const sign = -s;
      set3(ga, axis[0] * sign, axis[1] * sign, axis[2] * sign);
      normalize(ga, 0, 0, 1);
      between(d, e, target);
      if (loose < .999) {
        const ab = dot(d, ga);
        along3(projected, d, ga, -ab);
        const sideLength = length3(projected);
        const limit = max(.035 * unit, sideLength * 1.05);
        const adjust = (ab - clamp(ab, -limit, limit)) * (1 - loose);
        along3(e, e, ga, adjust);
        between(d, e, target);
      }

      between(a.across, p, e);
      const upperExtent = max(.001, length3(a.across));
      turn(armFront, tq, 0, 0, 1);
      if (abs(dot(a.across, armFront)) > upperExtent * .94) {
        turn(armFront, tq, 0, 1, .3);
      }
      safeAim(a.upper.quaternion, a.across, armFront);
      copyPosition(a.upper, p);
      a.upper.scale.y = upperExtent / .404;
      const lowerExtent = max(.001, length3(d));
      safeAim(a.lower.quaternion, d, armFront);
      copyPosition(a.lower, e);
      a.lower.scale.y = max(.22 * unit, lowerExtent - .062 * unit) / .355;
      const dress = 1 - ease((level - AT.sweater) / .048);
      if (dress > 0) {
        a.upper.scale.y *= 1 - .055 * dress;
        a.lower.scale.y *= 1 - .055 * dress;
      }

      copyPosition(a.hand, target);
      const axial = dot(d, ga);
      along3(projected, d, ga, -axial);
      if (length3(projected) < .0001) {
        set3(projected, 0, -.4, 1);
        along3(projected, projected, ga, -dot(projected, ga));
        if (length3(projected) < .0001) {
          set3(projected, s, 0, 0);
          along3(projected, projected, ga, -dot(projected, ga));
        }
      }
      normalize(projected);
      const c = clamp(length3(between(a.wrist, e, target)) > .0001 ? dot(projected, d) / lowerExtent : 1, .001, 1);
      const budget = Math.acos(clamp(.576 / c, 0, 1));
      const spin = clamp(topHand ? sign * twist : -sign * twist, -budget, budget);
      Q.fromAxisAngle(a.twist, ga[0], ga[1], ga[2], spin);
      turn(a.wrist, a.twist, projected[0], projected[1], projected[2]);
      safeAim(a.hand.quaternion, a.wrist, ga);

      if (loose > 0) {
        normalize(d);
        if (point > 0) {
          set3(armSide, -.08 * s, .045, 1);
          blend3(d, d, armSide, point);
          normalize(d);
        }
        set3(a.handFront, s, .08, .12);
        safeAim(a.freeQ, d, a.handFront);
        const q = a.hand.quaternion, b = a.freeQ;
        const flip = q[0] * b[0] + q[1] * b[1] + q[2] * b[2] + q[3] * b[3] < 0 ? -1 : 1;
        const x = mix(q[0], b[0] * flip, loose), y = mix(q[1], b[1] * flip, loose);
        const z = mix(q[2], b[2] * flip, loose), w = mix(q[3], b[3] * flip, loose);
        const n = 1 / max(.000001, hypot(x, y, z, w));
        q[0] = x * n; q[1] = y * n; q[2] = z * n; q[3] = w * n;
      }
      a.glove.geometry = point > .57 ? a.pointingGlove : a.closedGlove;
      nativeArm(a);
    };

    // Clearance is measured in the sweater frame so the constraint turns with the chest.
    const clearGrip = (p, margin) => {
      between(bodyPoint, hipPoint, p);
      turn(local, itq, bodyPoint[0], bodyPoint[1], bodyPoint[2]);
      const x = abs(local[0]) / max(.001, .395 * tx + margin);
      const y = local[1];
      const along = clamp((y + .14 * unit) / (.6 * unit), 0, 1);
      const depth = (.273 + .047 * along) * tz + margin;
      const front = depth * sqrt(max(0, 1 - min(1, x ** 4)));
      const overlap = (1 - ease((x - .93) / .12)) * ease((y + .39 * unit) / (.14 * unit));
      const move = max(0, front - local[2]) * overlap;
      if (move > 0) {
        turn(bodyPoint, tq, 0, 0, move);
        p[0] += bodyPoint[0]; p[1] += bodyPoint[1]; p[2] += bodyPoint[2];
      }
    };

    // Locate the actual lowest taped edge after cup and pitch are applied.
    const groundBlade = q => {
      const x = q[0], y = q[1], z = q[2], w = q[3];
      const xx = 2 * (x * y + z * w), yy = 1 - 2 * (x * x + z * z), zz = 2 * (y * z - x * w);
      let bottom = 1e6;
      for (let i = 0; i <= 24; i++) {
        const t = i / 24, r = .0084 + .0026 * (1 - ease(t * 5)) + (i % 2) * .0006;
        const cx = hand * curveAt(t), cz = bladeStart + bladeLength * t;
        const h = .079 + .009 * sin(PI * t) - .022 * max(0, (t - .885) / .115) ** 2;
        bottom = min(bottom, xx * cx + yy * rockerAt(t) + zz * cz - abs(xx) * r);
        bottom = min(bottom, xx * (cx - hand * (.003 + .004 * t)) + yy * h
          + zz * (cz + .008 * sin(PI * t)) - abs(xx) * r);
      }
      return (.0012 - bottom) * unit;
    };

    const shaftPart = (n, a, b, front) => {
      between(down, b, a);
      const d = max(.0001, length3(down));
      safeAim(n.quaternion, down, front);
      copyPosition(n, a);
      n.scale.y = d;
    };

    // The two palms share the upper chord. Flex occurs below the driving hand.
    const buildStick = (gap, bow, wristRoll) => {
      turn(socket, blade.quaternion, 0, .061 * unit, .002 * unit);
      set3(heel, bladePos[0] + socket[0], bladePos[1] + socket[1], bladePos[2] + socket[2]);
      between(longAxis, top, heel);
      const length = max(.001, length3(longAxis));
      normalize(longAxis);
      const split = clamp(max(.54 * length, gap + .068 * unit), .33 * length, .87 * length);
      along3(flexPoint, top, longAxis, split);
      set3(bendDir, -.12 * hand, .035, 1);
      along3(bendDir, bendDir, longAxis, -dot(bendDir, longAxis));
      normalize(bendDir, 0, 0, 1);
      along3(flexPoint, flexPoint, bendDir, bow);
      normalize(between(direction, top, flexPoint));
      const upperLength = max(.001, length3(between(scratch, top, flexPoint)));
      const actualGap = clamp(gap, min(.278 * unit, upperLength * .8), max(.001, upperLength - .024 * unit));
      along3(low, top, direction, actualGap);
      along3(butt, top, direction, -.096 * unit);

      turn(stickSide, blade.quaternion, 1, 0, 0);
      turn(stickUp, blade.quaternion, 0, 0, 1);
      along3(shaftFront, stickSide, direction, -dot(direction, stickSide));
      if (length3(shaftFront) < .12) {
        along3(shaftFront, stickUp, direction, -dot(direction, stickUp));
      }
      normalize(shaftFront, 0, 0, 1);
      Q.fromAxisAngle(shaftQ, direction[0], direction[1], direction[2], wristRoll * .18);
      turn(shaftFront, shaftQ, shaftFront[0], shaftFront[1], shaftFront[2]);
      shaftPart(shaft, flexPoint, butt, shaftFront);
      normalize(between(lowerAxis, heel, flexPoint));
      along3(local, flexPoint, lowerAxis, .0035 * unit);
      shaftPart(lowerShaft, heel, local, shaftFront);
      copy3(gripAxis, direction);
    };

    const pose = (dt, me, puck, origin, floor, mood = "play", since = 0, upright = 0) => {
      if (!active) return;
      if (posed) restore();
      keep();
      dt = clamp(finite(dt), 0, .1);
      since = max(0, finite(since));
      const dressing = mood === "suit", cheer = mood === "cheer", slump = mood === "slump";
      const held = !!puck.held;
      const newHand = me.hand === -1 ? -1 : 1;
      const switchHand = newHand !== hand;
      if (switchHand) {
        hand = newHand;
        blade.geometry = hand === 1 ? sticks.right : sticks.left;
      }
      const topArm = arms[hand > 0 ? 1 : 0], lowerArm = arms[hand > 0 ? 0 : 1];
      const vx = finite(me.vx), vz = finite(me.vz), speed = hypot(vx, vz);
      const side = finite(me.side, finite(puck.x - me.x));
      const sideV = clamp(finite(me.sideV), -8, 8);
      const fwd = finite(me.fwd, .95);
      // His edges: the lean of a turn, how hard he strides and a hockey stop, and his speed across the way he faces.
      const face = finite(me.face), carve = clamp(finite(me.carve), -26, 26), effort = clamp(finite(me.drive, 1), 0, 1);
      const lateral = vx * cos(face) + vz * sin(face);
      const kind = me.kind === "slap" || me.kind === "snap" || me.kind === "backhand" ? me.kind : "wrist";
      const load = clamp(finite(me.load, finite(me.charge) / .6), 0, 1);
      const strike = clamp(finite(me.strike), 0, 1);
      const power = clamp(finite(me.power, load), 0, 1);
      const snapped = kind === "snap", slapped = kind === "slap", backhand = kind === "backhand";
      const previousHeld = wasHeld;
      const enteringPlay = previousMood !== mood && !dressing && !cheer && !slump;
      const restarted = held && !previousHeld && !initial;
      const seek = !initial && ((held && previousHeld && previousStrike - strike > .32 && load > .08)
        || (dressing && level + .025 < previousLevel)
        || (mood === previousMood && (cheer || slump) && since + .08 < previousSince));
      const first = initial || switchHand || seek;
      resetSprings = first || !motionReady;
      const k = 1 - exp(-10 * dt);
      if (first || (dressing && previousMood !== mood)) {
        lastSpeed = speed; lastVX = vx; lastVZ = vz;
        yaw = PI; wind = load;
        release = 10; stop = 0; stride = 0; shift = 0;
        handling = abs(sideV) > .06 ? (hand * sideV < 0 ? 1 : -1) : hand * side >= 0 ? 1 : -1;
        fromFace = toFace = handling;
        hopClock = recoverClock = 1;
        bladeReady = false;
        resetSprings = true;
        initial = false;
      }
      if (cheer && (previousMood !== mood || seek)) celebration = me.cheer === 1 ? 1 : me.cheer === 2 ? 2 : 0;
      if (held) {
        lastPuck[0] = finite(puck.x - me.x, side);
        lastPuck[1] = finite(puck.y);
        lastPuck[2] = finite(puck.z - me.z, -fwd);
        shotSide = side;
        lastKind = kind;
        lastPower = max(power, load * .85);
        release = 10;
        if ((restarted || enteringPlay) && bladeReady && !switchHand) {
          recoverClock = 0;
          copy3(returnError, lastBlade);
          copy3(releaseError, lastTop);
          recoverYaw = lastYaw; recoverPitch = lastPitch; recoverCup = lastCup;
          fromFace = toFace = handling = abs(sideV) > .05 ? (hand * sideV < 0 ? 1 : -1) : hand * side >= 0 ? 1 : -1;
          hopClock = 1;
        }
      } else if (previousHeld && !dressing && !first) {
        release = 0;
        shotPower = max(lastPower, power, wind * .86);
        shotKind = lastKind;
        copy3(releaseBlade, lastBlade);
        copy3(releaseTop, lastTop);
        releaseYaw = lastYaw; releasePitch = lastPitch; releaseCup = lastCup;
        releaseRoll = lastRoll; releaseGap = lastGap;
      } else release = min(10, release + dt);
      wasHeld = held;
      previousMood = mood;
      previousLevel = level;
      previousSince = since;
      previousStrike = strike;
      breathing = (breathing + dt * 2.36) % TAU;
      const slowing = dt > .0001 ? (lastSpeed - speed) / dt : 0;
      if (!dressing && !restarted && lastSpeed > 1.8 && slowing > 5.2) {
        stop = max(stop, clamp((slowing - 4) / 10, 0, 1));
        stopSign = abs(lastVX) > .65 ? (lastVX > 0 ? 1 : -1) : lastVZ <= 0 ? 1 : -1;
      } else stop *= exp(-5.7 * dt);
      if (!dressing && !cheer) stop = max(stop, .9 * clamp(finite(me.brake), 0, 1));
      lastSpeed = speed; lastVX = vx; lastVZ = vz;

      const shotSlap = shotKind === "slap", shotSnap = shotKind === "snap", shotBack = shotKind === "backhand";
      const riseTime = shotSlap ? .205 : shotSnap ? .105 : shotBack ? .174 : .153;
      const holdTime = shotSlap ? .285 : shotSnap ? .145 : .245;
      const followRise = ease(release / riseTime);
      const followReset = ease((release - riseTime - holdTime) / (shotSlap ? .44 : .33));
      const follow = release < 1.1 ? followRise * (1 - followReset) : 0;
      const firing = held && !dressing && !cheer && !slump;
      const drive = firing ? ease(strike) : 0;
      const windGoal = firing ? load * (1 - drive) : 0;
      const currentWind = spring(state, 0, windGoal, strike > 0 ? 78 : 29, dt, resetSprings);
      wind = clamp(currentWind, 0, 1);
      const shot = follow * (.5 + .5 * shotPower);
      const loaded = firing ? clamp(max(load, strike > 0 ? 1 - drive : 0), 0, 1) : 0;
      const draw = loaded * (1 - drive);
      const little = snapped ? .4 : 1;
      const motion = dressing ? 0 : clamp((speed - .22) / 2.8, 0, 1);
      // Between strides he glides on both feet.
      const skating = motion * (cheer || slump ? .24 : .2 + .8 * effort) * (1 - .86 * stop)
        * (1 - .66 * draw * little) * (1 - .72 * shot);
      skateWeight += (skating - skateWeight) * k;
      stride = (stride + dt * (.74 + min(speed, 11) * .123) * min(1, speed / .6) * (cheer ? 1 : .25 + .85 * effort)) % 1;
      const gait = sin(TAU * stride) * skateWeight, sway = sin(breathing) * (1 - skateWeight);
      const cross = dressing ? 0 : cheer ? clamp(-vx / 4.6, -1, 1) : clamp(-lateral / 5.5 - carve / 17, -1, 1);
      const glide = cheer ? ease(since / .35) : 0;
      const pump = cheer && celebration === 0 ? sin(PI * clamp((since - .25) / .63, 0, 1)) : 0;
      const pumpTwice = cheer && celebration === 1 ?
        sin(PI * clamp((since - .23) / .29, 0, 1)) + sin(PI * clamp((since - .64) / .29, 0, 1)) : 0;
      const dropHead = slump ? ease(since / .22) * (1 - ease((since - .49) / .6)) : 0;
      const kneeling = cheer && celebration === 1 ? ease((since - .035) / .34) : 0;
      kneeDown = clamp(spring(state, 1, kneeling, 29, dt, resetSprings), 0, 1);
      const transfer = (drive * little + shot * (shotSnap ? .55 : 1)) * (1 - glide);
      weightTransfer = spring(state, 2, transfer - .65 * draw * little, 33, dt, resetSprings);
      backLift = clamp(spring(state, 3, (drive * .72 + shot * (shotSnap ? .36 : .95)) * (1 - glide), 28, dt, resetSprings), 0, 1);

      const desiredYaw = dressing ? PI : PI - face;
      const facing = cheer && vz > .2 ? atan2(vx, vz) : desiredYaw;
      yaw += deltaAngle(yaw, facing) * (cheer ? k : 1 - exp(-34 * dt));
      const cy = cos(yaw), sy = sin(yaw);
      const puckX = held ? lastPuck[0] : side;
      const puckZ = held ? lastPuck[2] : -fwd;
      const canonicalX = hand * (cy * puckX - sy * puckZ - shift) * invUnit;
      const forward = (sy * puckX + cy * puckZ) * invUnit;
      const foreReach = ease((-canonicalX - .28) / .77);
      const backReach = ease((canonicalX - .08) / .94);
      const drag = ease((.69 - forward) / .62);
      const reachTurn = -.32 * foreReach + .64 * backReach;
      const windTurn = backhand ? .68 : slapped ? -.86 : -.77 * little;
      const driveTurn = backhand ? .48 : snapped ? .25 : .48;
      const shotTurn = shotBack ? .65 : shotSlap ? .79 : shotSnap ? .29 : .55;
      const bodyIntent = firing ? mix(reachTurn, windTurn, draw) + driveTurn * drive :
        shotTurn * shot - .075 * (1 - follow);
      const bodyLag = spring(state, 4, bodyIntent, restarted ? 67 : strike > 0 ? 42 : 18.5, dt, resetSprings);
      const forwardLean = dressing ? .035 : .22 + .161 * skateWeight + .111 * wind + .096 * stop
        + .065 * dropHead - .177 * glide + .065 * kneeDown + .042 * shot;
      // Seen through his own eyes he stands up straighter, so his arms come up into the view from below.
      lean = spring(state, 5, mix(forwardLean, .12 + .25 * (forwardLean - .22), clamp(upright, 0, 1)), 18, dt, resetSprings);
      roll = spring(state, 6, dressing ? 0 : (cheer ? clamp(vx * .033, -.235, .235) : clamp(lateral * .018 + carve * .0165, -.37, .37)) + .055 * gait
        + stopSign * .13 * stop + hand * (.076 * draw - .098 * transfer), 19, dt, resetSprings);
      shift = unit * (.076 * gait + .016 * sway + .065 * cross * skateWeight + .07 * hand * weightTransfer);
      const shoe = ease((level - AT.skates) / .05);
      const base = mix(cave.baseY || standing - .09 * unit, standing, shoe);
      const hipY = base - unit * shoe * (dressing ? .012 : .085 + .038 * skateWeight + .024 * abs(gait)
        + .064 * stop + .054 * wind - .034 * glide + .223 * kneeDown);
      xyz(root.position, origin.x + me.x + cy * shift, floor + hipY, origin.z + me.z - sy * shift);
      zero(root.rotation);
      Q.fromAxisAngle(rootQ, 0, 1, 0, yaw);
      root.quaternion = rootQ;

      const hipTurn = -.115 * gait + .09 * cross + hand * (.28 * bodyLag + .06 * shot);
      Q.fromAxisAngle(hipsQ, 0, 1, 0, hipTurn);
      const shoulderRoll = dressing ? sin(PI * clamp((level - .82) / .15, 0, 1)) : 0;
      torsoTurn = .143 * gait + .094 * cross + hand * (bodyLag * (1 - glide) + .106 * shoulderRoll);
      rotateYXZ(tq, torsoTurn, lean + .035 * shot - .052 * shoulderRoll, roll + .035 * gait);
      inverse(itq, tq);
      torso.quaternion = tq;
      zero(torso.rotation);
      torso.position.y += .007 * unit * sin(breathing) + .019 * unit * shoulderRoll;

      const hemRoll = .015 * gait + .004 * sway, tieY = tcy + .612 * ty;
      rotateYXZ(drape.quaternion, -.012 * gait, .004 * abs(gait), hemRoll);
      turn(scratch, drape.quaternion, tcx, tieY, tcz);
      xyz(drape.position, tcx - scratch[0], tieY - scratch[1], tcz - scratch[2]);
      if (tail) swingHem(dt, speed, cy * vx - sy * vz, slowing, gait, dressing, resetSprings || restarted);

      setShoulder(arms[0]);
      setShoulder(arms[1]);
      turn(hipPoint, tq, tcx * torso.scale.x, tcy * torso.scale.y, tcz * torso.scale.z);
      hipPoint[0] += torso.position.x;
      hipPoint[1] += torso.position.y;
      hipPoint[2] += torso.position.z;
      turn(chest, tq, 0, .31 * ty, 0);
      chest[0] += hipPoint[0]; chest[1] += hipPoint[1]; chest[2] += hipPoint[2];
      turn(crestEdge, tq, 0, .23 * ty, .314 * tz);
      crestEdge[0] += hipPoint[0]; crestEdge[1] += hipPoint[1]; crestEdge[2] += hipPoint[2];
      poseLeg(legs[0], stride, skateWeight, cross, hipY, me, dressing, pump, speed, stop, sway);
      poseLeg(legs[1], (stride + .5) % 1, skateWeight, cross, hipY, me, dressing, pump, speed, stop, sway);

      const tuck = ease((level - AT.sweater) / .058);
      turn(headLocal, tq, headRestX - tcx, headRestY - tcy, headRestZ - tcz);
      xyz(head.position,
        tcx + headLocal[0],
        tcy + headLocal[1] + .009 * unit * sin(breathing) + (.018 + (masked ? .018 : 0)) * unit * tuck,
        tcz + headLocal[2] + .012 * unit * tuck);
      const eyeGoal = dressing ? .09 * sin(breathing) : cheer ? 0 :
        clamp((held ? -side : 0) * .15, -.3, .3) - clamp(.62 * deltaAngle(PI, yaw), -.85, .85)
          + .15 * torsoTurn + (slapped ? .064 * hand * draw : 0);
      const look = spring(state, 7, eyeGoal, 16, dt, resetSprings);
      rotateYXZ(hq, look, .042 + .115 * wind + .42 * dropHead - .206 * glide
        + .022 * sin(breathing) + .046 * drag * (held ? 1 : 0), .23 * roll);
      head.quaternion = hq;
      zero(head.rotation);
      for (let i = 0; i < nativeHats.length; i++) if (level >= AT.helmet) nativeHats[i].visible = false;
      for (let i = 0; i < hoods.length; i++) {
        const a = hoods[i], n = a.n;
        xyz(n.position, mix(n.position.x, a.x, tuck), mix(n.position.y, a.y, tuck), mix(n.position.z, a.z, tuck));
        xyz(n.scale, mix(n.scale.x, a.sx, tuck), mix(n.scale.y, a.sy, tuck), mix(n.scale.z, a.sz, tuck));
      }
      turn(mouthLocal, hq, headX * head.scale.x, mouthY * head.scale.y, mouthZ * head.scale.z);
      turn(scratch, rootQ, head.position.x + mouthLocal[0], head.position.y + mouthLocal[1], head.position.z + mouthLocal[2]);
      mouth.x = root.position.x + scratch[0];
      mouth.y = root.position.y + scratch[1];
      mouth.z = root.position.z + scratch[2];

      const headFloor = head.position.y + headBottom * abs(head.scale.y);
      const capY = max(.13 * unit, min(.349 * unit, headFloor - .119 * unit));
      const beltY = min(capY, .269 * unit);
      const fitting = ease((level - AT.gloves) / .105);
      const take = ease((level - .764) / .061);
      set3(fitTop, .245 * hand * unit, min(capY, .235 * unit), .528 * unit);
      set3(fitLow, -.045 * hand * unit, -.004 * unit, .58 * unit);

      if (level < AT.stick) {
        for (let i = 0; i < arms.length; i++) {
          const a = arms[i], p = a.shoulder, r = a.reach;
          const upperHand = a === topArm;
          set3(a.target, p[0] + a.s * (.094 + .072 * fitting) * unit,
            p[1] - .85 * r + .083 * fitting * unit, p[2] + (.19 + .135 * fitting) * r);
          blend3(a.target, a.target, upperHand ? fitTop : fitLow, take);
          set3(freeAxis, -.72 * hand, -.63, .22);
          normalize(freeAxis);
          reach(a, a.target, freeAxis, upperHand, 0, 1 - take, 0);
        }
        bladeReady = false;
        motionReady = false;
        return;
      }

      let bladeYaw = 0, bladePitch = 0, cup = 0, wristRoll = 0;
      let gap = .38 * unit, flex = 0, lift = 0, free = 0, point = 0;
      let tx0 = .24, ty0 = beltY * invUnit, tz0 = .55;
      let bladeX = -.63, bladeY = 0, bladeZ = .73;
      let ground = true, pinned = false;
      const shotAim = clamp(atan2(me.x, max(1.1, me.z)), -.5, .5) - deltaAngle(PI, yaw);
      const contactX = cy * puckX - sy * puckZ - shift;
      const contactZ = sy * puckX + cy * puckZ;
      const speedRoll = clamp(abs(sideV) / 4.7, 0, 1);
      const velocityFace = -hand * sideV;
      const handleShot = firing ? clamp(max(load * 1.55, strike > 0 ? 1 : 0), 0, 1) : 0;

      if (dressing) {
        const settle = ease((level - AT.stick) / .061);
        const tap1 = sin(PI * clamp((level - .87) / .051, 0, 1));
        const tap2 = sin(PI * clamp((level - .928) / .052, 0, 1));
        bladeX = -.625;
        bladeZ = .735;
        lift = (.158 * (1 - settle) + .063 * tap1 + .054 * tap2) * unit;
        bladeYaw = -.27 * hand;
        cup = -.073 * hand;
        tx0 = .245 - .055 * shoulderRoll;
        ty0 = min(capY * invUnit, .235 + .047 * (1 - settle) + .027 * (tap1 + tap2));
        tz0 = .528 + .038 * shoulderRoll;
        gap = .379 * unit;
        wristRoll = -.12 * hand;
      } else if (held && !slump && !cheer) {
        const intended = velocityFace > .105 ? 1 : velocityFace < -.105 ? -1 : toFace;
        if (intended !== toFace && handleShot < .43) {
          fromFace = handling;
          toFace = intended;
          hopClock = 0;
        }
        hopClock = min(1, hopClock + dt / .072);
        const change = ease(hopClock);
        handling = mix(fromFace, toFace, change);
        const hop = sin(PI * hopClock) * (1 - handleShot);
        const push = mix(handling, backhand ? -1 : 1, handleShot);
        const handleYaw = .255 * handling * (.4 + .6 * speedRoll) - .24 * foreReach
          + .27 * backReach + .09 * canonicalX;
        const drawway = backhand ? 1 : -1;
        const dragYaw = mix(handleYaw, drawway * 1.13, drag * .77);
        const shotYaw = backhand ? 1.15 + .18 * drive :
          snapped ? -1.14 - .16 * drive : slapped ? -1.29 : -1.04 - .34 * drive;
        const rawYaw = mix(dragYaw, shotYaw, handleShot) * hand + shotAim * handleShot * .57;
        const rawCup = mix(-handling * (.145 + .269 * speedRoll) * (1 - .46 * hop),
          backhand ? -.105 - .19 * drive : .11 - .51 * ease((drive - .46) / .54), handleShot);
        const fastGrip = strike > 0 ? 105 : 69;
        const trackingYaw = spring(state, 8, rawYaw, fastGrip, dt, resetSprings || restarted);
        const trackingCup = spring(state, 9, rawCup, fastGrip, dt, resetSprings || restarted);
        bladeYaw = trackingYaw;
        cup = hand * clamp(trackingCup, -.436, .436);
        lift = (.062 * hop + .002 * speedRoll) * unit;
        const bladeTravel = mix(.49 + .13 * foreReach + .075 * backReach, .88, drag);
        let contactT = mix(bladeTravel, mix(.205, .872, drive), handleShot);
        if (slapped) contactT = mix(contactT, .54 + .14 * drive, handleShot);
        contactT = clamp(contactT, .12, .91);
        const slapLoad = slapped ? draw : 0;
        const slapArc = ease(slapLoad);
        const slapSweep = sin(PI * slapArc);
        if (slapArc > 0) {
          bladeYaw = angleMix(bladeYaw, -2.09 * hand, slapArc);
          bladePitch = -.49 * slapArc;
          cup = mix(cup, .27 * hand, slapArc);
        }
        rotateYXZ(bladeQ, bladeYaw, bladePitch, cup);
        const contactY = .026;
        const contactNormal = hand * push;
        const localCup = sin(cup);
        const faceX = hand * (curveAt(contactT) - (.003 + .004 * contactT) * .31);
        const localX = faceX + .0088 * contactNormal;
        const localZ = bladeStart + bladeLength * contactT + .002 * sin(PI * contactT);
        turn(bladeContact, bladeQ, localX * unit, contactY * unit, localZ * unit);
        turn(ahead, bladeQ, contactNormal, 0, 0);
        const horizontal = max(.001, hypot(ahead[0], ahead[2]));
        const puckRadius = .044;
        bladeX = (contactX - bladeContact[0] - ahead[0] * puckRadius / max(.64, horizontal)) * invUnit;
        bladeZ = (contactZ - bladeContact[2] - ahead[2] * puckRadius / max(.64, horizontal)) * invUnit;
        bladeY = groundBlade(bladeQ) * invUnit + lift * invUnit;
        if (slapArc > 0) {
          bladeX = mix(bladeX, -1.27 * hand, slapArc) - .421 * hand * slapSweep;
          bladeZ = mix(bladeZ, -.55, slapArc) - .255 * slapSweep;
          bladeY = mix(bladeY, 1.78, slapArc * slapArc) + .133 * slapSweep;
        }
        pinned = true;
        ground = false;

        // The upper hand takes the puck across the body. The lower hand slides independently.
        const wide = max(foreReach, backReach);
        const excessFront = ease((forward - .94) / .48);
        const center = 1 - ease(abs(canonicalX) / .58);
        tx0 = .274 + .112 * center - .457 * foreReach + .041 * backReach;
        ty0 = beltY * invUnit + .023 * wide + .025 * excessFront - .014 * abs(gait);
        tz0 = .523 + .093 * backReach + .054 * foreReach + .09 * excessFront + .014 * center;
        const dragSide = canonicalX > .04 ? 1 : -1;
        const dragOut = ease((abs(canonicalX) - .15) / .38);
        tx0 = mix(tx0, dragSide * (.51 + .09 * dragOut), drag * .94);
        ty0 += .094 * drag;
        tz0 = mix(tz0, .36 - .152 * dragOut, drag);
        if (handleShot > 0) {
          const loadX = backhand ? .438 : slapped ? -.388 : snapped ? -.036 : -.241;
          const loadY = backhand ? .268 : slapped ? .43 : .271;
          const loadZ = backhand ? .598 : slapped ? .574 : snapped ? .56 : .66;
          const endX = backhand ? .13 : slapped ? .272 : .298;
          const endZ = backhand ? .64 : snapped ? .535 : .498;
          tx0 = mix(tx0, mix(loadX, endX, drive), handleShot);
          ty0 = mix(ty0, mix(loadY, .238, drive), handleShot);
          tz0 = mix(tz0, mix(loadZ, endZ, drive), handleShot);
        }
        const handlingGap = .397 + .025 * drag - .058 * backReach - .04 * excessFront - .016 * foreReach;
        const shotGap = slapped ? .623 : snapped ? .444 : backhand ? .482 : .551;
        gap = mix(handlingGap, shotGap - .062 * drive, handleShot) * unit;
        const rawRoll = -handling * (.255 + .495 * speedRoll) * (1 - .32 * hop);
        const firedRoll = backhand ? .22 + .52 * drive : .25 - .99 * ease((drive - .42) / .58);
        wristRoll = hand * mix(rawRoll, firedRoll, handleShot);
        if (slapped) wristRoll = mix(wristRoll, .55 * hand, slapArc);
        const compression = sin(PI * clamp((strike - (slapped ? .59 : .1)) / (slapped ? .51 : 1.08), 0, 1));
        flex = unit * (.019 + .031 * power) * max(0, compression) * (snapped ? .68 : 1);
        if (slapped && strike > .9) flex = max(flex, .036 * power * unit);
        if (localCup * localCup > 1) cup = 0;
      } else {
        const readyX = -.592 * hand, readyZ = .731;
        const releaseActive = release < 1.1 && bladeReady;
        const turnOut = releaseActive ? followRise : 1;
        const settle = releaseActive ? followReset : 1;
        const arc = sin(PI * turnOut);
        const targetX = (shotBack ? .785 : shotSlap ? .655 : shotSnap ? .035 : .294) * hand
          + sin(shotAim) * .44;
        const targetY = shotBack ? .85 + .44 * shotPower : shotSlap ? .81 + .66 * shotPower :
          shotSnap ? .28 + .42 * shotPower : .38 + .713 * shotPower;
        const targetZ = shotBack ? 1.333 : shotSlap ? 1.505 : shotSnap ? 1.314 : 1.482;
        const startX = releaseBlade[0] * invUnit;
        const startY = releaseBlade[1] * invUnit;
        const startZ = releaseBlade[2] * invUnit;
        bladeX = mix(mix(startX, targetX, turnOut), readyX, settle);
        bladeZ = mix(mix(startZ, targetZ, turnOut) + .161 * arc, readyZ, settle);
        bladeY = mix(mix(startY, targetY, turnOut * (.73 + .27 * turnOut)), .005, settle);
        bladeYaw = angleMix(angleMix(releaseYaw, shotAim + (shotBack ? .16 : -.13) * hand, turnOut), -.24 * hand, settle);
        bladePitch = mix(mix(releasePitch, shotBack ? -.31 : .18, turnOut), 0, settle);
        cup = mix(mix(releaseCup, (shotBack ? .33 : -.41) * hand, turnOut), -.085 * hand, settle);
        wristRoll = mix(mix(releaseRoll, (shotBack ? .65 : -.785) * hand, turnOut), -.16 * hand, settle);
        gap = mix(mix(releaseGap, shotSlap ? .531 : .412, turnOut), .385, settle) * unit;
        const targetTopX = shotBack ? .177 : shotSlap ? .39 : .324;
        tx0 = mix(mix(releaseTop[0] * hand * invUnit, targetTopX, turnOut), .241, settle);
        ty0 = mix(mix(releaseTop[1] * invUnit, shotSlap ? .307 : .252, turnOut), beltY * invUnit, settle);
        tz0 = mix(mix(releaseTop[2] * invUnit, shotBack ? .607 : .55, turnOut), .528, settle);
        flex = .035 * unit * shotPower * (1 - ease(release / .073));
        ground = false;
        if (slump) {
          const sag = ease(since / .28);
          bladeX = mix(bladeX, -.65 * hand, sag);
          bladeZ = mix(bladeZ, .874, sag);
          bladeY = mix(bladeY, .004, sag);
          bladeYaw = angleMix(bladeYaw, -.37 * hand, sag);
          bladePitch *= 1 - sag;
          cup = mix(cup, -.112 * hand, sag);
          tx0 = mix(tx0, .215, sag);
          ty0 = mix(ty0, .154 - .042 * dropHead, sag);
          tz0 = mix(tz0, .563, sag);
          gap = mix(gap, .405 * unit, sag);
        }
        if (cheer) {
          const swing = ease((since - .035) / .41);
          const high = ease((since - .144) / .31);
          const sweep = sin(PI * swing);
          free = ease(since / .16);
          if (celebration === 0) {
            const handX = .848 + .047 * pump;
            const handY = .995 + .092 * pump;
            const handZ = .283;
            tx0 = mix(tx0, handX, swing);
            ty0 = mix(ty0, handY, high);
            tz0 = mix(tz0, handZ, swing) + .178 * sweep;
            bladeX = mix(bladeX, 1.527 * hand, swing) + .157 * hand * sweep;
            bladeY = mix(bladeY, hipY * invUnit + handY + .877, high);
            bladeZ = mix(bladeZ, .42, swing) + .733 * sweep;
            bladeYaw = angleMix(bladeYaw, .52 * hand, swing);
            bladePitch = mix(bladePitch, -.33, swing);
            cup = mix(cup, .2 * hand, swing);
            set3(freeHand, -hand * (.851 + .062 * pump) * unit, (1.004 + .111 * pump) * unit, .257 * unit);
          } else if (celebration === 1) {
            tx0 = mix(tx0, .592, swing);
            ty0 = mix(ty0, .262, swing);
            tz0 = mix(tz0, .435, swing);
            bladeX = mix(bladeX, 1.176 * hand, swing);
            bladeY = mix(bladeY, .145, swing);
            bladeZ = mix(bladeZ, 1.296, swing) + .243 * sweep;
            bladeYaw = angleMix(bladeYaw, .64 * hand, swing);
            bladePitch = mix(bladePitch, .12, swing);
            cup = mix(cup, .15 * hand, swing);
            set3(freeHand, -hand * (.698 + .106 * pumpTwice) * unit,
              (.35 + .402 * pumpTwice) * unit, (.553 - .166 * pumpTwice) * unit);
          } else {
            const around = ease((since - .08) / .61);
            const sheath = ease((since - .49) / .32);
            const angle = -.48 + 2.987 * around;
            point = ease((since - .65) / .29);
            tx0 = mix(tx0, .653 - .051 * sheath, swing);
            ty0 = mix(ty0, .219 - .077 * sheath, swing);
            tz0 = mix(tz0, .407 - .325 * sheath, swing);
            const radius = (stickLength * invUnit - .096) * .98;
            bladeX = mix(bladeX, hand * (tx0 + sin(angle) * radius), swing);
            bladeY = mix(bladeY, hipY * invUnit + ty0 - .147 + .225 * sin(PI * around), swing);
            bladeZ = mix(bladeZ, tz0 + cos(angle) * radius, swing);
            bladeYaw = angleMix(bladeYaw, hand * angle, swing);
            bladePitch = mix(bladePitch, .116, swing);
            cup = mix(cup, -.205 * hand, swing);
            set3(freeHand, -hand * mix(.61, .328, point) * unit,
              mix(.277, .403, point) * unit, mix(.372, .908, point) * unit);
          }
          wristRoll = mix(wristRoll, .145 * hand, swing);
          flex *= 1 - swing;
        }
      }

      rotateYXZ(bladeQ, bladeYaw, bladePitch, cup);
      if (ground) bladeY = (groundBlade(bladeQ) + lift) * invUnit;
      set3(bladeGoal, bladeX * unit, bladeY * unit, bladeZ * unit);
      const moveRate = dressing ? 68 : cheer ? 34 : strike > 0 ? 92 : 43;
      const gripRate = restarted || recoverClock < .105 ? 77 : moveRate;
      const wristRate = strike > 0 ? 96 : 58;
      const controlling = resetSprings || !bladeReady;
      if (pinned) {
        // Contact follows the rules' puck exactly. Only the recovery offset decays.
        if (recoverClock === 0 && bladeReady) {
          between(returnError, bladeGoal, returnError);
          recoverYaw = deltaAngle(bladeYaw, recoverYaw);
          recoverPitch -= bladePitch;
          recoverCup -= cup;
        }
        const blend = 1 - ease(recoverClock / .096);
        set3(bladePos,
          bladeGoal[0] + returnError[0] * blend,
          bladeGoal[1] + returnError[1] * blend,
          bladeGoal[2] + returnError[2] * blend);
        bladeYaw += recoverYaw * blend;
        bladePitch += recoverPitch * blend;
        cup += recoverCup * blend;
        spring(state, 10, bladePos[0], 1, 0, true);
        spring(state, 11, bladePos[1], 1, 0, true);
        spring(state, 12, bladePos[2], 1, 0, true);
        spring(state, 13, bladeYaw, 1, 0, true);
        spring(state, 14, bladePitch, 1, 0, true);
        spring(state, 15, cup, 1, 0, true);
      } else {
        const bladeRate = dressing ? 115 : cheer ? 39 : release < .24 ? 85 : 42;
        set3(bladePos,
          spring(state, 10, bladeGoal[0], bladeRate, dt, controlling),
          spring(state, 11, bladeGoal[1], bladeRate, dt, controlling),
          spring(state, 12, bladeGoal[2], bladeRate, dt, controlling));
        const last = state[26];
        bladeYaw = spring(state, 13, controlling ? bladeYaw : last + deltaAngle(last, bladeYaw), bladeRate, dt, controlling);
        bladePitch = spring(state, 14, bladePitch, bladeRate, dt, controlling);
        cup = spring(state, 15, cup, bladeRate, dt, controlling);
      }
      rotateYXZ(blade.quaternion, bladeYaw, bladePitch, cup);
      bladePos[1] = max(bladePos[1], groundBlade(blade.quaternion));
      copy3(lastBlade, bladePos);
      bladePos[1] -= hipY;
      copyPosition(blade, bladePos);

      set3(topGoal, tx0 * hand * unit, ty0 * unit, tz0 * unit);
      const capBlend = cheer && celebration === 0 ? ease((since - .123) / .215) : 0;
      topGoal[1] = mix(min(topGoal[1], capY), topGoal[1], capBlend);
      if (!cheer || glide < .98) clearGrip(topGoal, .128 * unit);

      // Set the lie with a small lateral adjustment. Preserve a straight line through both palms.
      turn(socket, blade.quaternion, 0, .061 * unit, .002 * unit);
      set3(heel, bladePos[0] + socket[0], bladePos[1] + socket[1], bladePos[2] + socket[2]);
      if (pinned && !cheer) {
        const lieWeight = (1 - drag * .89) * (1 - handleShot * .91);
        const dx = topGoal[0] - heel[0], dz = topGoal[2] - heel[2];
        const dy = max(.05 * unit, topGoal[1] - heel[1]);
        const horizontal = hypot(dx, dz);
        const desired = clamp(horizontal, dy * .704, dy * 1.035);
        const correction = clamp(desired - horizontal, -.145 * unit, .168 * unit) * lieWeight;
        if (horizontal > .025 * unit) {
          topGoal[0] += correction * dx / horizontal;
          topGoal[2] += correction * dz / horizontal;
        } else topGoal[0] += hand * correction;
        const dl = hypot(topGoal[0] - heel[0], topGoal[1] - heel[1], topGoal[2] - heel[2]);
        const err = clamp(stickLength - .096 * unit - dl, -.105 * unit, .105 * unit) * .63 * lieWeight;
        if (dl > .01 * unit) {
          topGoal[0] += (topGoal[0] - heel[0]) * err / dl;
          topGoal[1] = min(capY, topGoal[1] + (topGoal[1] - heel[1]) * err / dl);
          topGoal[2] += (topGoal[2] - heel[2]) * err / dl;
        }
      }
      clearGrip(topGoal, .117 * unit);

      // An outstretched lower arm can trade some grip width for reach.
      if (!cheer) {
        for (let pass = 0; pass < 3; pass++) {
          between(longAxis, topGoal, heel);
          const length = max(.001, length3(longAxis));
          normalize(longAxis);
          const f = clamp(gap / length, .16, .78);
          along3(local, topGoal, longAxis, gap);
          between(scratch, lowerArm.shoulder, local);
          const lowerDistance = max(.001, length3(scratch));
          const extra = max(0, lowerDistance - lowerArm.reach * 1.045);
          const slide = min(max(0, gap - .329 * unit), max(0, dot(scratch, longAxis) / lowerDistance) * extra * .65);
          gap -= slide;
          const move = min(.06 * unit, max(0, extra - slide) * .39) / lowerDistance;
          topGoal[0] -= scratch[0] * move;
          topGoal[2] -= scratch[2] * move;
          topGoal[1] = min(capY, topGoal[1] - scratch[1] * move * .38);
          copy3(bodyPoint, local);
          clearGrip(local, .092 * unit);
          const px = local[0] - bodyPoint[0], py = local[1] - bodyPoint[1], pz = local[2] - bodyPoint[2];
          const maxPush = .077 * unit;
          const gain = min(1 / max(.22, 1 - f), maxPush / max(.0001, hypot(px, py, pz)));
          topGoal[0] += px * gain;
          topGoal[1] = min(capY, topGoal[1] + py * gain);
          topGoal[2] += pz * gain;
          clearGrip(topGoal, .113 * unit);
        }
      }

      if (recoverClock === 0 && pinned && bladeReady) between(releaseError, topGoal, releaseError);
      if (pinned && recoverClock < .096) {
        const decay = 1 - ease(recoverClock / .096);
        topGoal[0] += releaseError[0] * decay;
        topGoal[1] += releaseError[1] * decay;
        topGoal[2] += releaseError[2] * decay;
      }
      set3(top,
        spring(state, 16, topGoal[0], gripRate, dt, controlling),
        spring(state, 17, topGoal[1], gripRate, dt, controlling),
        spring(state, 18, topGoal[2], gripRate, dt, controlling));
      if (!cheer || glide < .95) {
        top[1] = min(top[1], capY + capBlend * unit);
        clearGrip(top, .1 * unit);
      }
      if (cheer && celebration === 0 && top[1] > capY) {
        const headGuard = ease((top[1] - capY) / (.15 * unit));
        const width = max(.755 * unit, .5 * headWidth * abs(head.scale.x) + .116 * unit);
        const limit = head.position.x * hand + width;
        top[0] = hand * mix(top[0] * hand, max(top[0] * hand, limit), headGuard);
      }
      gap = clamp(spring(state, 19, gap, strike > 0 ? 85 : 43, dt, controlling), .312 * unit, .653 * unit);
      wristRoll = clamp(spring(state, 20, wristRoll, wristRate, dt, controlling), -.866, .866);
      flex = clamp(spring(state, 21, flex, 110, dt, controlling), 0, .051 * unit);

      buildStick(gap, flex, wristRoll);
      if (!cheer) {
        // A final clearance pass moves the entire upper chord, never one glove alone.
        for (let i = 0; i < 2; i++) {
          copy3(ahead, low);
          clearGrip(ahead, .088 * unit);
          const x = ahead[0] - low[0], y = ahead[1] - low[1], z = ahead[2] - low[2];
          if (x * x + y * y + z * z < .000001) break;
          const k0 = min(1.65, .069 * unit / max(.0001, hypot(x, y, z)));
          top[0] += k0 * x;
          top[1] = min(capY, top[1] + k0 * y);
          top[2] += k0 * z;
          buildStick(gap, flex, wristRoll);
        }
      }

      if (cheer) {
        const loose = clamp(spring(state, 22, free, 48, dt, controlling), 0, 1);
        const f = lowerArm.target;
        set3(f,
          spring(state, 23, freeHand[0], 42, dt, controlling || loose < .01),
          spring(state, 24, freeHand[1], 42, dt, controlling || loose < .01),
          spring(state, 25, freeHand[2], 42, dt, controlling || loose < .01));
        blend3(f, low, f, loose);
        if (f[1] > capY && f[2] < head.position.z + .64 * unit) {
          const guard = ease((f[1] - capY) / (.15 * unit));
          const width = max(.741 * unit, .5 * headWidth * abs(head.scale.x) + .11 * unit);
          const edge = width - hand * head.position.x;
          f[0] = -hand * mix(-hand * f[0], max(-hand * f[0], edge), guard);
        }
        reach(topArm, top, gripAxis, true, wristRoll, 0, 0);
        reach(lowerArm, f, gripAxis, false, -.18 * wristRoll, loose, point);
      } else {
        spring(state, 22, 0, 1, 0, true);
        spring(state, 23, low[0], 1, 0, true);
        spring(state, 24, low[1], 1, 0, true);
        spring(state, 25, low[2], 1, 0, true);
        reach(topArm, top, gripAxis, true, wristRoll - .075 * hand, 0, 0);
        reach(lowerArm, low, gripAxis, false, -.22 * wristRoll + .085 * hand, 0, 0);
      }

      copy3(lastTop, top);
      lastYaw = bladeYaw; lastPitch = bladePitch; lastCup = cup;
      lastRoll = wristRoll; lastGap = gap * invUnit;
      recoverClock = min(1, recoverClock + dt);
      bladeReady = true;
      motionReady = true;
    };

    // Each shape is pressed when it is first needed, and the rest (the shut eyes) one a frame while he dresses.
    const press = n => {
      const own = n.geometry;
      let g = under.get(own);
      if (!g) return;
      if (typeof g === "function") under.set(own, g = g());
      n.geometry = g;
    };
    for (const g of under.keys()) unpressed.push(g);
    const paint = () => {
      suit.paint();
      if (!posed || level < AT.helmet || !under.size) return;
      if (unpressed.length) {
        const own = unpressed.pop(), g = under.get(own);
        if (typeof g === "function") under.set(own, g());
      }
      press(head);
      const worn = P.nativeHeadgear;
      if (worn) for (let i = 0; i < worn.length; i++) press(worn[i]);
    };
    const liveGeometry = out => {
      suit.liveGeometry(out);
      for (const g of under.values()) if (typeof g !== "function") out.add(g);
    };
    const dispose = () => {
      if (!active) return;
      restore();
      wear(0);
      suit.dispose();
      for (let i = owned.length - 1; i >= 0; i--) {
        const n = owned[i];
        if (n.parent) removeChild(n.parent, n);
      }
      for (const g of under.values()) if (typeof g !== "function") renderer.releaseGeometry(g);
      under.clear();
      mine.clear();
      active = false;
    };

    wear(0);
    return { wear, pose, restore, paint, AT, get level() { return level; }, tall, eye, trunk: [head, torso, ...arms.flatMap(a => [a.upper, a.lower]), ...legs.flatMap(l => [l.leg, l.thigh, l.shin, l.kneePad, l.foot])], blades, mouth, liveGeometry, dispose };
  };

  BL.iceShootoutSkater = { create };
})();