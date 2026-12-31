// The ice shootout's end of the rink on the aquarium's own ice: the paint in it, the net, the boards and glass, the
// scoreboard, the lamp truss and goal beacon, and the puck, with the ice spray, skate marks and breath the play stirs up.
// Geometry and pooled effects only; ice-shootout-play.js says what happens. Places are the rink's: the goal line is z 0.
(() => {
  "use strict";

  const BL = window.BL, M = BL.models, S = BL.scene, K = BL.iceShootoutKit;
  const { merge, moved, turnedX, turnedY, turnedZ, cached, lathe, tube, beam } = M;
  const { clamp, ease, mix } = K, rgb = BL.math.hexToRgb;
  const PI = Math.PI, TAU = 2 * PI, HALF = PI / 2;
  const PLACE = Object.freeze({ x: -6, z: -14.6 });
  const RED = "#C5232F", WHITE = "#E2E6E5", GOLD = "#E6AA26";
  const INK = "#101B25", STEEL = "#A9BAC5", CORD = "#EEEDE1";
  const FLOOD_Y = .003, ICE_Y = .007, MARK_Y = ICE_Y + .006, SHADE_Y = ICE_Y + .011, POLISH_Y = ICE_Y + .016, SHADES = 11;
  const END = { width: 13, far: -3.5, near: 17.5 };
  const NET = { half: 1.2, high: 1.55, deep: 1.1, radius: .05 };
  const BACK = { half: 1.08, bottom: .135, top: 1.575, lowZ: -1.045, highZ: -.675 };
  const BOARD_Y = 3.62, BOARD_Z = -2.52, LAMP_Z = -2.81, LAMP_Y = 1.91;

  // Lamps over the stands: x, y, z, reach, strength.
  const HOUSE = [[0, 4.7, -6.4, 7.5, .55], [6.6, 4.5, -4.2, 7.5, .6], [-6.6, 4.5, -4.2, 7.5, .6], [9.2, 4.6, 2.6, 7.5, .55], [-9.2, 4.6, 2.6, 7.5, .55], [9.2, 4.4, 10.4, 8, .6], [-9.2, 4.4, 10.4, 8, .6]];

  const box = (w, h, d, x, y, z, color, emissive = 0) =>
    M.box({ w, h, d, color, emissive, offset: { x, y, z } });

  const bevel = (w, h, d, x, y, z, color, b, emissive = 0) =>
    M.bevelBox({ w, h, d, color, emissive, bevel: b, offset: { x, y, z } });

  const smooth = g => { g.smooth = true; return g; };
  const metal = (g, amount) => { g.tintedMetal = amount; return g; };
  const shadowless = g => { g.castShadow = false; return g; };

  const quad = (g, a, b, c, d, color, emissive = 0, both = false) => {
    const i = g.verts.length / 3, ink = rgb(color);
    g.verts.push(...a, ...b, ...c, ...d);
    M.face(g, [i, i + 1, i + 2, i + 3], ink, { emissive });
    if (both) M.face(g, [i + 3, i + 2, i + 1, i], ink, { emissive });
  };

  const picture = (w, h, width, height, emissive, extra) => {
    const canvas = document.createElement("canvas"), g = M.geometry();
    canvas.width = width;
    canvas.height = height;
    g.verts.push(-w / 2, -h / 2, 0, w / 2, -h / 2, 0, w / 2, h / 2, 0, -w / 2, h / 2, 0);
    M.face(g, [0, 1, 2, 3], [255, 255, 255], { emissive });
    g.imageSurface = {
      canvas, version: 1, rect: [-w / 2, -h / 2, w, h],
      smooth: true, mips: true, ...extra
    };
    return shadowless(g);
  };

  const paint = cached(() => {
    const W = 1536, H = 2481, depth = END.near - END.far;
    const g = picture(END.width, depth, W, H, 0, {
      cutout: true, soft: true, blend: "alpha", bright: .9
    });
    const c = g.imageSurface.canvas.getContext("2d");
    const r = BL.math.mulberry32(0x51ced), red = "#C73740", blue = "#397BB7";
    const sx = W / END.width, sz = H / depth;
    c.setTransform(sx, 0, 0, sz, W / 2, -END.far * sz);

    const line = (x0, z0, x1, z1, width, color) => {
      c.beginPath();
      c.moveTo(x0, z0);
      c.lineTo(x1, z1);
      c.lineWidth = width;
      c.strokeStyle = color;
      c.stroke();
    };
    const circle = (x, z, radius) => {
      c.beginPath();
      c.arc(x, z, radius, 0, TAU);
    };

    // A faint flooded surface leaves the glacier's fissures visible.
    const sheen = c.createLinearGradient(-6, 0, 6, 0);
    sheen.addColorStop(0, "rgba(127,205,233,0)");
    sheen.addColorStop(.22, "rgba(176,226,246,.075)");
    sheen.addColorStop(.49, "rgba(205,238,250,.11)");
    sheen.addColorStop(.76, "rgba(176,226,246,.075)");
    sheen.addColorStop(1, "rgba(127,205,233,0)");
    c.fillStyle = sheen;
    c.fillRect(-6.5, END.far, 13, depth);

    c.save();
    c.lineJoin = "round";
    c.lineCap = "butt";

    const crease = () => {
      c.beginPath();
      c.moveTo(-1.75, 0);
      c.lineTo(-1.75, .42);
      c.arc(0, .42, 1.75, PI, 0, true);
      c.lineTo(1.75, 0);
      c.closePath();
    };

    crease();
    c.fillStyle = "#63C8DC";
    c.globalAlpha = .3;
    c.fill();

    c.globalAlpha = .92;
    c.strokeStyle = red;
    c.lineWidth = .05;
    c.beginPath();
    c.moveTo(-1.75, 0);
    c.lineTo(-1.75, .42);
    c.arc(0, .42, 1.75, PI, 0, true);
    c.lineTo(1.75, 0);
    c.stroke();

    line(-6.5, 0, 6.5, 0, .05, red);
    line(-6.5, 13.6, 6.5, 13.6, .22, blue);

    for (const sign of [-1, 1]) {
      line(sign * 1.75, .71, sign * 1.56, .71, .05, red);
      const x = sign * 3.68, z = 6.18, radius = 2.04;
      circle(x, z, radius);
      c.strokeStyle = red;
      c.lineWidth = .05;
      c.stroke();

      circle(x, z, .285);
      c.fillStyle = red;
      c.fill();

      for (const a of [-1, 1]) {
        for (const b of [-1, 1]) {
          const u = x + a * .375, v = z + b * .27;
          line(u, v, x + a * .97, v, .05, red);
          line(u, v, u, z + b * .74, .05, red);
          const hashX = x + a * .31;
          const hashZ = z + b * Math.sqrt(radius * radius - .31 * .31);
          line(hashX, hashZ, hashX, hashZ + b * .42, .05, red);
        }
      }
    }
    c.restore();

    // Cuts take pigment out of the lines before frost settles in them.
    c.save();
    c.lineCap = "round";
    c.globalCompositeOperation = "destination-out";
    c.strokeStyle = "#000000";
    for (let i = 0; i < 650; i++) {
      const x = r() * 13 - 6.5, z = END.far + r() * depth;
      const a = r() * TAU, length = .2 + r() * 2.3;
      const dx = Math.cos(a) * length, dz = Math.sin(a) * length;
      const bow = (r() - .5) * .38;
      c.globalAlpha = .06 + .28 * r();
      c.lineWidth = .004 + .012 * r();
      c.beginPath();
      c.moveTo(x, z);
      c.quadraticCurveTo(x + dx * .5 - dz * bow, z + dz * .5 + dx * bow, x + dx, z + dz);
      c.stroke();
    }
    c.restore();

    // Old paired runner cuts and the finer snow around the crease.
    c.save();
    c.lineCap = "round";
    c.strokeStyle = "#D9F2F5";
    for (let i = 0; i < 590; i++) {
      const close = i < 225;
      const x = (r() - .5) * (close ? 5.6 : 12.9);
      const z = close ? -.45 + r() * 3.7 : -2.4 + r() * 19.5;
      const a = r() * TAU, length = .12 + r() * (close ? .9 : 1.9);
      const dx = Math.cos(a) * length, dz = Math.sin(a) * length;
      const bend = (r() - .5) * .36;
      const lanes = r() < .38 ? 2 : 1;
      c.globalAlpha = .014 + r() * .044;
      c.lineWidth = .0035 + r() * .0065;
      for (let j = 0; j < lanes; j++) {
        const ox = j * .014 * Math.sin(a), oz = -j * .014 * Math.cos(a);
        c.beginPath();
        c.moveTo(x + ox, z + oz);
        c.quadraticCurveTo(x + dx * .5 - dz * bend + ox, z + dz * .5 + dx * bend + oz, x + dx + ox, z + dz + oz);
        c.stroke();
      }
    }

    c.fillStyle = "#C6E9F0";
    for (let i = 0; i < 135; i++) {
      const x = (r() - .5) * 12.5, z = -2.5 + r() * 19.4;
      const rx = .035 + .23 * r(), rz = .035 + .32 * r();
      const n = 4 + (r() * 13 | 0);
      for (let j = 0; j < n; j++) {
        const a = r() * TAU, d = Math.sqrt(r());
        c.globalAlpha = .035 + r() * .09;
        circle(x + Math.cos(a) * rx * d, z + Math.sin(a) * rz * d, .003 + r() * .012);
        c.fill();
      }
    }
    c.restore();
    return g;
  });

  // A continuous horseshoe centreline joins the rounded corners to the posts.
  const railPoint = (s, y, back, radius = .17) => {
    const sign = s < 0 ? -1 : 1, u = Math.abs(s);
    const x = BACK.half, arc = radius * HALF;
    if (u <= x) return [s, y, back];
    if (u < x + arc) {
      const a = (u - x) / radius;
      return [sign * (x + radius * Math.sin(a)), y, back + radius * (1 - Math.cos(a))];
    }
    return [sign * (x + radius), y, back + radius + u - x - arc];
  };

  const railLength = back => BACK.half + .17 * HALF - back - .17;

  const rail = (y, back, radius, color, rings, segments) => {
    const l = railLength(back);
    return tube({
      path: t => {
        const p = railPoint((2 * t - 1) * l, y, back);
        return { x: p[0], y: p[1], z: p[2] };
      },
      radius: () => radius, rings, segments, colorFn: () => color
    });
  };

  const netFrame = cached(() => {
    const x = NET.half + NET.radius, y = NET.high + NET.radius;
    const radius = NET.radius, bend = .075, upright = y - bend;
    const run = 2 * (x - bend), elbow = bend * HALF;
    const total = 2 * upright + 2 * elbow + run;
    const post = M.geometry(), sides = 16;
    const rings = [];

    // Close-spaced rings keep the inside edges of the opening exact.
    for (let i = 0; i <= 4; i++) rings.push(upright * i / 4);
    for (let i = 1; i <= 5; i++) rings.push(upright + elbow * i / 5);
    for (let i = 1; i <= 6; i++) rings.push(upright + elbow + run * i / 6);
    for (let i = 1; i <= 5; i++) rings.push(upright + elbow + run + elbow * i / 5);
    for (let i = 1; i <= 4; i++) rings.push(total - upright + upright * i / 4);

    for (let j = 0; j < rings.length; j++) {
      const t = rings[j];
      let cx, cy, nx, ny;
      if (t <= upright) {
        cx = -x; cy = t; nx = -1; ny = 0;
      } else if (t <= upright + elbow) {
        const a = (t - upright) / bend;
        nx = -Math.cos(a); ny = Math.sin(a);
        cx = -x + bend + nx * bend; cy = upright + ny * bend;
      } else if (t <= upright + elbow + run) {
        cx = -x + bend + t - upright - elbow; cy = y; nx = 0; ny = 1;
      } else if (t <= total - upright) {
        const a = (t - upright - elbow - run) / bend;
        nx = Math.sin(a); ny = Math.cos(a);
        cx = x - bend + nx * bend; cy = upright + ny * bend;
      } else {
        cx = x; cy = total - t; nx = 1; ny = 0;
      }
      for (let i = 0; i < sides; i++) {
        const a = i * TAU / sides, k = radius * Math.cos(a);
        post.verts.push(cx + nx * k, cy + ny * k, radius * Math.sin(a));
      }
      if (j) {
        for (let i = 0; i < sides; i++) {
          const a = (j - 1) * sides + i, b = (j - 1) * sides + (i + 1) % sides;
          M.face(post, [a, b, b + sides, a + sides], rgb(RED), { emissive: .025 });
        }
      }
    }
    smooth(post);
    post.tintedMetal = .48;

    const frame = [
      rail(.042, -1.058, .041, "#DCE4E5", 36, 8),
      rail(1.582, BACK.highZ, .024, "#E5E8E6", 32, 8)
    ];

    for (const s of [-1, 1]) {
      frame.push(
        box(.085, .072, .16, s * x, .053, -.075, "#B8C7CA"),
        box(.065, .058, .1, s * x, 1.585, -.065, "#DCE2E2")
      );
    }

    // Sewn skirt with a proud welt and a softer toe against the ice.
    const l = railLength(-1.04);
    const at = (u, v) => {
      const s = (2 * u - 1) * l, p = railPoint(s, .012 + .146 * v, -1.04);
      const a = clamp((Math.abs(s) - BACK.half) / .17, 0, HALF);
      const bulge = .043 + .013 * Math.sin(PI * v) + .006 * Math.cos(4 * PI * v);
      p[0] -= Math.sign(s) * Math.sin(a) * bulge;
      p[2] += Math.cos(a) * bulge;
      return p;
    };
    const skirt = K.shell({
      at, around: 42, along: 4, from: 0, to: .99999,
      cuts: [.12, .83, .94],
      color: (u, v) => v < .12 ? "#AABDC3" : v > .94 ? "#D0DCDD" : v > .83 ? "#F5F3E8" : "#E3E7E4",
      lining: "#CDD8D9"
    });
    const binding = M.geometry();
    for (let i = 0; i < 46; i++) {
      const u = (i + .28) / 46, v = (i + .72) / 46;
      const a = at(u, .75), b = at(v, .75), c = at(v, .79), d = at(u, .79);
      for (const p of [a, b, c, d]) p[2] += .002;
      quad(binding, a, b, c, d, "#A0B3B9", .04, true);
    }

    const strings = M.geometry();
    // Clip diagonal ribbons to each straight or curved section of the side net.
    const mesh = (width, height, breaks, surface) => {
      const pitch = .09, half = .005;
      for (const sign of [-1, 1]) {
        const first = sign > 0 ? -height : 0;
        const last = sign > 0 ? width : width + height;
        for (let i = Math.floor(first / pitch) - 1; i <= Math.ceil(last / pitch) + 1; i++) {
          const b = (i + .5) * pitch;
          for (let j = 1; j < breaks.length; j++) {
            const lo = Math.max(breaks[j - 1], Math.min(b, b + sign * height));
            const hi = Math.min(breaks[j], Math.max(b, b + sign * height));
            if (hi - lo < .0005) continue;
            const a = (lo - b) * sign, d = (hi - b) * sign;
            quad(strings,
              surface(lo, clamp(a - half, 0, height)),
              surface(hi, clamp(d - half, 0, height)),
              surface(hi, clamp(d + half, 0, height)),
              surface(lo, clamp(a + half, 0, height)),
              CORD, .115, true);
          }
        }
      }
    };

    for (const side of [-1, 1]) {
      mesh(.9, 1.44, [0, .09, .18, .27, .9], (u, v) => {
        const h = v / 1.44, back = mix(BACK.lowZ, BACK.highZ, h);
        const length = .17 * HALF - back - .17;
        const s = u <= .27 ? u * .17 * HALF / .27 : .17 * HALF + (u - .27) / .63 * (length - .17 * HALF);
        return railPoint(side * (BACK.half + s), BACK.bottom + v, back);
      });
    }

    // The roof follows the rounded shelf and draws slightly down under tension.
    mesh(.72, 2.52, [0, .09, .18, .72], (u, v) => {
      const z = BACK.highZ * (1 - u / .72);
      const distance = z - BACK.highZ;
      const half = distance < .17 ? BACK.half + Math.sqrt(Math.max(0, .17 ** 2 - (.17 - distance) ** 2)) : 1.25;
      const x = (v / 1.26 - 1) * half;
      return [x, 1.587 - .022 * Math.sin(PI * u / .72) * (1 - (x / half) ** 2), z];
    });

    const white = smooth(merge(...frame));
    white.tintedMetal = .12;
    return {
      post, white,
      skirt: smooth(merge(skirt, binding)),
      strings: shadowless(strings)
    };
  });

  // Each square of rear mesh has four affine sections sharing its corners.
  // The same eight ribbons rotate into all four sections without a visible seam.
  const cordSection = cached(() => {
    const g = M.geometry(), h = .18;
    for (const sign of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const x = -.135 + i * .09, a = x - .0053, b = x + .0053;
        const p = (a + h) * .5, q = (b + h) * .5;
        quad(g, [sign * a, -h, 0], [sign * b, -h, 0],
          [sign * q, -q, 0], [sign * p, -p, 0], CORD, .115, true);
      }
    }
    return shadowless(g);
  });

  const boards = cached(() => {
    const R = 9.2, middle = -2.88, angle = Math.asin(3 / R);
    const centre = angle * R, cornerR = (6.4 - 3) / (1 - Math.sin(angle));
    const turn = centre + cornerR * (HALF - angle);
    const startZ = middle + R * (1 - Math.cos(angle));
    const sideZ = startZ + cornerR * Math.cos(angle);
    const end = turn + 6 - sideZ;
    const H = 1.05, T = 2.65;
    const solid = [], hardware = [], glass = M.geometry(), seams = M.geometry();
    const baffles = [], words = [];

    // Arc length keeps panel spacing and painted lettering true through the bend.
    const at = (s, y, inset = 0) => {
      const sign = s < 0 ? -1 : 1, d = Math.abs(s);
      let a, x, z;
      if (d < centre) {
        a = d / R;
        x = R * Math.sin(a);
        z = middle + R * (1 - Math.cos(a));
      } else if (d < turn) {
        a = angle + (d - centre) / cornerR;
        x = 3 + cornerR * (Math.sin(a) - Math.sin(angle));
        z = startZ + cornerR * (Math.cos(angle) - Math.cos(a));
      } else {
        a = HALF;
        x = 6.4;
        z = sideZ + d - turn;
      }
      return [sign * (x - inset * Math.sin(a)), y, z + inset * Math.cos(a)];
    };
    const yaw = s => {
      const d = Math.abs(s);
      return -Math.sign(s) * (d < centre ? d / R : d < turn ? angle + (d - centre) / cornerR : HALF);
    };
    const mount = (g, s, y, offset) => {
      const p = at(s, y, offset);
      return moved(turnedY(g, yaw(s)), p[0], p[1], p[2]);
    };

    const stops = [0];
    for (let i = 1; i <= 2; i++) stops.push(centre * i / 2);
    for (let i = 1; i <= 4; i++) stops.push(centre + (turn - centre) * i / 4);
    for (let i = 1; i <= 3; i++) stops.push(turn + (end - turn) * i / 3);
    const divisions = stops.slice(1).reverse().map(v => -v).concat(stops);
    const doorA = -stops[8], doorB = -stops[7];

    const band = (g, a, b, low, high, offset, color, emissive = 0, reverse = false) => {
      const p = at(a, low, offset), q = at(b, low, offset);
      const r = at(b, high, offset), s = at(a, high, offset);
      if (reverse) quad(g, q, p, s, r, color, emissive);
      else quad(g, p, q, r, s, color, emissive);
    };

    const cap = (g, a, b, y, front, rear, color) =>
      quad(g, at(a, y, front), at(b, y, front), at(b, y, rear), at(a, y, rear), color);

    const shell = M.geometry();
    for (let i = 1; i < divisions.length; i++) {
      const a = divisions[i - 1], b = divisions[i];
      const door = a === doorA && b === doorB;
      const offset = door ? -.042 : 0;
      const count = Math.abs(a) >= turn && Math.abs(b) >= turn ? 1 : 3;
      for (let j = 0; j < count; j++) {
        const p = mix(a, b, j / count), q = mix(a, b, (j + 1) / count);
        band(shell, p, q, .004, .18, offset + .012, GOLD);
        band(shell, p, q, .18, .207, offset + .008, "#BBC3BE");
        band(shell, p, q, .207, .982, offset, door ? "#CFD9DA" : WHITE);
        band(shell, p, q, .982, H, offset + .014, "#152936");
        band(shell, p, q, .004, H, -.155, "#243541", 0, true);
        cap(shell, p, q, H, offset + .019, -.155, "#29404D");

        const glassOffset = door ? -.093 : -.053;
        const x0 = at(p, H, glassOffset), x1 = at(q, H, glassOffset);
        const x2 = at(q, T, glassOffset), x3 = at(p, T, glassOffset);
        quad(glass, x0, x1, x2, x3, "#BADDEB", .012, true);
        band(seams, p, q, T - .016, T, glassOffset + .004, "#B8D5DC", .09);
      }
    }

    for (const s of divisions) {
      const doorEdge = s === doorA || s === doorB;
      const width = doorEdge ? .023 : .008;
      band(seams, s - width, s + width, .007, H, .019, doorEdge ? "#243A45" : "#768D96");
      band(seams, s - .007, s + .007, H, T, -.032, "#6B929E", .055);

      hardware.push(
        mount(box(.045, 1.615, .061, 0, .8075, 0, "#8197A3"), s, H, -.066),
        mount(box(.071, .09, .085, 0, 0, 0, "#425D6D"), s, H + .068, -.065),
        mount(box(.06, .046, .076, 0, 0, 0, "#C0CED1"), s, T - .045, -.065)
      );
    }

    for (const s of [-end, end]) {
      const p = at(s, 0, .018), q = at(s, 0, -.155);
      quad(shell, p, q, at(s, H, -.155), at(s, H, .018), "#314854", 0, true);
    }

    // Rubber gasket, recessed threshold, two hinges and a lifted latch.
    for (const s of [doorA, doorB]) {
      quad(shell, at(s, .01, .018), at(s, .01, -.045),
        at(s, H, -.045), at(s, H, .018), "#344852", 0, true);
    }
    for (const y of [.32, .85]) {
      hardware.push(
        mount(box(.135, .059, .024, 0, 0, 0, STEEL), doorA + .04, y, .022),
        mount(box(.034, .09, .032, 0, 0, 0, "#607D87"), doorA, y, .035)
      );
    }
    hardware.push(
      mount(box(.19, .115, .024, 0, 0, 0, "#304651"), doorB - .145, .81, -.017),
      mount(box(.135, .026, .045, 0, 0, 0, "#C0CBCC"), doorB - .15, .835, .012)
    );

    // The central panels absorb the moving colour behind the goal.
    const acoustic = M.geometry();
    for (let i = 0; i < 12; i++) {
      const a = mix(-centre, centre, i / 12), b = mix(-centre, centre, (i + 1) / 12);
      band(acoustic, a, b, H, 3, -.22, i % 2 ? "#172C38" : "#1B303B", .025);
      band(acoustic, a, b, H, H + .09, -.198, "#253E4A", .045);
      band(acoustic, a, b, 2.91, 3, -.198, "#2B424E", .045);
      cap(acoustic, a, b, 3, -.185, -.26, "#374C55");
      if (i % 2 === 0) {
        baffles.push(mount(box(.058, 1.95, .064, 0, .975, 0, "#263C47"), a, H, -.201));
      }
    }
    baffles.push(mount(box(.066, 1.95, .064, 0, .975, 0, "#263C47"), centre, H, -.201));

    // The house name is cut directly to the board's changing tangent.
    for (const sign of [-1, 1]) {
      const mid = sign * (centre + (turn - centre) * .52);
      const surface = (u, v) => at(mid + (u - .5) * 5, v, .009);
      const letters = K.letters("OOGA BOOGA LAND", { weight: .18, space: .18 });
      const size = Math.min(.253, 3.68 / (letters.w + .2));
      words.push(K.twill(surface, "OOGA BOOGA LAND", {
        u: .5, v: .577, size, face: "#315566", weight: .18, space: .18, lift: .004, fine: .115
      }));
      for (const side of [-1, 1]) {
        const x = side * (letters.w * size * .5 + .16);
        const shapes = K.stroke([[x - .065, -.049], [x, .049], [x + .065, -.049]], .029);
        words.push(K.lay(surface, shapes, { u: .5, v: .577, color: "#B4832C", lift: .005, fine: .1 }));
      }
    }

    solid.push(shell, acoustic, ...baffles);
    glass.glass = .13;
    glass.glassOpacity = .075;
    glass.castShadow = false;
    const trim = merge(...hardware);
    trim.polishedMetal = .48;
    return {
      solid: merge(...solid),
      trim, glass,
      detail: shadowless(merge(seams, ...words))
    };
  });

  const scoreboardShell = cached(() => {
    const parts = [
      bevel(3.8, 1.225, .22, 0, 0, -.125, "#101820", .038),
      box(3.7, .032, .035, 0, .557, -.002, "#415360"),
      box(3.7, .032, .035, 0, -.557, -.002, "#293A45"),
      box(3.58, .045, .25, 0, .618, -.134, "#243641")
    ];
    for (const s of [-1, 1]) {
      parts.push(
        box(.033, 1.098, .035, s * 1.834, 0, -.002, "#354A58"),
        box(.084, 1.12, .12, s * 1.876, 0, -.11, "#1D2B36"),
        box(.074, 1.53, .068, s * 1.42, 1.382, -.135, "#314652"),
        box(.15, .13, .18, s * 1.42, .65, -.135, "#576D77"),
        box(.146, .085, .18, s * 1.42, 2.095, -.135, "#435864")
      );
      for (let i = 0; i < 5; i++) {
        parts.push(box(.045, .012, .018, s * 1.87, -.29 + .145 * i, -.041, "#657783"));
      }
    }
    return metal(merge(...parts), .38);
  });

  const DIGITS = [63, 6, 91, 79, 102, 109, 125, 7, 127, 111];
  const makeScoreboard = () => {
    const screen = picture(3.625, 1.063, 1216, 356, 1, {});
    const c = screen.imageSurface.canvas.getContext("2d");
    const background = c.createLinearGradient(0, 0, 0, 356);
    background.addColorStop(0, "#101C28");
    background.addColorStop(.55, "#080E16");
    background.addColorStop(1, "#060B11");
    const ivory = "#E7EDE8", amber = "#FFCA4B", red = "#FF453B";
    const off = "#19232D";
    const segments = new Float32Array([
      .1, 0, .9, 0, 1, .1, 1, .9, 1, 1.1, 1, 1.9, .9, 2, .1, 2,
      0, 1.9, 0, 1.1, 0, .9, 0, .1, .1, 1, .9, 1
    ]);

    const digit = (n, x, y, size, color) => {
      const mask = DIGITS[n] || 0, h = size * .105, tip = h * .77;
      for (let i = 0; i < 7; i++) {
        const j = i * 4;
        const x0 = x + size * segments[j], y0 = y + size * segments[j + 1];
        const x1 = x + size * segments[j + 2], y1 = y + size * segments[j + 3];
        const dx = Math.sign(x1 - x0), dy = Math.sign(y1 - y0);
        const nx = -dy * h, ny = dx * h;
        c.fillStyle = mask & (1 << i) ? color : off;
        c.beginPath();
        c.moveTo(x0, y0);
        c.lineTo(x0 + dx * tip + nx, y0 + dy * tip + ny);
        c.lineTo(x1 - dx * tip + nx, y1 - dy * tip + ny);
        c.lineTo(x1, y1);
        c.lineTo(x1 - dx * tip - nx, y1 - dy * tip - ny);
        c.lineTo(x0 + dx * tip - nx, y0 + dy * tip - ny);
        c.closePath();
        c.fill();
      }
    };

    const pair = (n, mid, y, size, color) => {
      n = clamp(Math.floor(n), 0, 99);
      digit(n / 10 | 0, mid - size * 1.19, y, size, color);
      digit(n % 10, mid + size * .19, y, size, color);
    };

    const score = (value, x, color) => {
      const n = clamp(Math.floor(value), 0, 999);
      if (n < 100) pair(n, x, 105, 88, color);
      else {
        digit(n / 100 | 0, x - 1.88 * 64, 126, 64, color);
        digit(n / 10 % 10 | 0, x - .5 * 64, 126, 64, color);
        digit(n % 10, x + .88 * 64, 126, 64, color);
      }
    };
    const label = (word, x, y) => {
      c.fillStyle = ivory;
      c.fillText(word, x, y);
    };
    const show = ({ goals = 0, shots = 0, streak = 0, best = 0, clock = 14, say = "" } = {}) => {
      c.fillStyle = background;
      c.fillRect(0, 0, 1216, 356);
      c.lineWidth = 4;
      c.strokeStyle = "#324651";
      c.strokeRect(4, 4, 1208, 348);
      c.textAlign = "center";
      c.textBaseline = "middle";

      if (say) {
        const goal = say === "GOAL";
        c.fillStyle = goal ? "#4A151B" : "#122634";
        c.fillRect(17, 17, 1182, 322);
        c.fillStyle = goal ? red : amber;
        c.fillRect(31, 31, 1154, 7);
        c.fillRect(31, 318, 1154, 7);
        c.font = "900 244px Arial, sans-serif";
        c.shadowColor = goal ? "#EB271C" : "#E89924";
        c.shadowBlur = 22;
        c.fillText(say, 608, 189, 1090);
        c.shadowBlur = 0;
      } else {
        c.fillStyle = "#30404C";
        c.fillRect(324, 27, 3, 302);
        c.fillRect(889, 27, 3, 302);
        c.fillRect(355, 226, 506, 3);
        c.font = "800 43px Arial, sans-serif";
        label("GOALS", 164, 53);
        label("SHOTS", 1052, 53);
        score(goals, 164, red);
        score(shots, 1052, ivory);

        const seconds = clamp(Math.ceil(clock), 0, 599);
        const color = seconds < 5 ? "#FFA52A" : amber;
        digit(seconds / 60 | 0, 427, 40, 76, color);
        c.fillStyle = color;
        c.fillRect(536, 80, 17, 17);
        c.fillRect(536, 137, 17, 17);
        pair(seconds % 60, 687, 40, 76, color);

        c.font = "800 28px Arial, sans-serif";
        label("STREAK", 425, 284);
        label("BEST", 699, 284);
        pair(streak, 548, 254, 29, ivory);
        pair(best, 803, 254, 29, ivory);
      }

      c.fillStyle = "rgba(0,0,0,.13)";
      for (let x = 0; x < 1216; x += 5) c.fillRect(x, 0, 1, 356);
      for (let y = 0; y < 356; y += 5) c.fillRect(0, y, 1216, 1);
      screen.imageSurface.version++;
    };
    show();
    return { screen, board: { show } };
  };

  const beaconParts = cached(() => {
    const stand = [
      box(.23, .075, .19, 0, 1.092, LAMP_Z, "#354854"),
      box(.067, .71, .073, 0, 1.455, LAMP_Z, "#536B76"),
      box(.135, .07, .14, 0, 1.71, LAMP_Z, "#273B48")
    ];
    const base = lathe({
      profile: [[0, -.178], [.147, -.178], [.158, -.159], [.158, -.123], [.136, -.105], [0, -.105]],
      segments: 20, color: "#26343C"
    });
    stand.push(moved(base, 0, LAMP_Y, LAMP_Z));

    const lens = smooth(lathe({
      profile: [[.134, -.11], [.135, .057], [.127, .095], [.104, .127], [.065, .147], [.002, .155]],
      segments: 20, color: "#F13527"
    }));
    lens.glass = .32;
    lens.glassOpacity = .43;
    lens.castShadow = false;

    const rotor = [];
    for (const s of [-1, 1]) {
      rotor.push(
        box(.126, .15, .033, 0, -.002, s * .04, "#FF2918", .93),
        box(.077, .106, .02, 0, .002, s * .066, "#FFB19A", 1)
      );
    }
    const cone = M.geometry();
    for (const s of [-1, 1]) {
      const z = s * 1.06;
      quad(cone, [-.052, -.049, .08 * s], [.052, -.049, .08 * s],
        [.28, -.105, z], [-.28, -.105, z], "#FF2918", .72, true);
      quad(cone, [0, -.052, .08 * s], [0, .052, .08 * s],
        [0, .15, z], [0, -.15, z], "#FF4026", .75, true);
    }
    cone.glass = .12;
    cone.glassOpacity = .095;
    cone.castShadow = false;

    return {
      stand: metal(merge(...stand), .4), lens, cone,
      rotor: shadowless(merge(...rotor)),
      idle: shadowless(box(.106, .165, .092, 0, 0, 0, "#771E1A", .13))
    };
  });

  const rig = cached(() => {
    const steel = [], lamps = [], bulbs = [], housings = [];
    const pipe = (x0, y0, z0, x1, y1, z1, w) =>
      beam(x0, y0, z0, x1, y1, z1, w, "#405361");

    const fixture = (x, y, z, tilt, yaw, scale, color, power) => {
      const place = g => {
        const v = g.verts;
        for (let i = 0; i < v.length; i += 3) {
          v[i] *= scale;
          v[i + 1] *= scale;
          v[i + 2] *= scale;
        }
        return moved(turnedY(turnedX(g, tilt), yaw), x, y, z);
      };
      const casing = [
        box(1.19, .145, .65, 0, .075, 0, "#243744"),
        box(1.25, .066, .72, 0, -.018, 0, "#516674"),
        box(1.15, .026, .622, 0, -.06, 0, "#172A34")
      ];
      for (const s of [-1, 1]) {
        casing.push(
          box(.04, .2, .7, s * .615, .048, 0, "#344956"),
          box(.06, .24, .06, s * .51, .188, 0, "#415967")
        );
      }
      housings.push(place(merge(...casing)));

      const reflector = M.geometry();
      for (let row = 0; row < 2; row++) {
        for (let col = 0; col < 4; col++) {
          const cx = (col - 1.5) * .274, cz = (row - .5) * .281;
          const x0 = cx - .12, x1 = cx + .12, z0 = cz - .115, z1 = cz + .115;
          quad(reflector, [x0, -.074, z0], [x1, -.074, z0],
            [x1, -.074, z1], [x0, -.074, z1], color, power);
        }
      }
      bulbs.push(place(reflector));
      lamps.push(place(box(1.128, .013, .59, 0, -.065, 0, "#8DA1A8", .21)));
    };

    for (const s of [-1, 1]) {
      const x = 2.8 * s;
      steel.push(
        box(.075, .075, 19.1, x - .17, 5.86, 7.15, "#354B5A"),
        box(.075, .075, 19.1, x + .17, 5.86, 7.15, "#354B5A"),
        box(.077, .077, 19.1, x, 5.62, 7.15, "#263D4A")
      );
      for (let i = 0; i < 16; i++) {
        const z = -2.4 + i * 1.19;
        const side = i % 2 ? 1 : -1;
        steel.push(
          pipe(x + side * .17, 5.86, z, x, 5.62, z + 1.19, .037),
          pipe(x - side * .17, 5.86, z, x, 5.62, z + 1.19, .037)
        );
      }
      for (let i = 0; i < 4; i++) {
        const z = .5 + i * 5;
        fixture(x, 5.43, z, -.105, -s * .38, 1, "#FFF3DF", .98);
        steel.push(box(.18, .105, .18, x, 5.69, z, "#506777"));
      }
      for (let i = 0; i < 2; i++) {
        const z = 2.9 + i * 9.8;
        steel.push(pipe(x, 5.81, z, s * 5.28, 5.46, z, .065));
        fixture(s * 5.25, 5.22, z, -.61, s * HALF, .65, "#B7DEFF", .64);
      }
      fixture(s * 2.35, 5.32, -1.82, -.5, 0, .78, "#CBF5FF", .84);
      steel.push(pipe(x, 5.66, -1.82, s * 2.35, 5.56, -1.82, .07));
    }

    for (const z of [-2.655, .5, 5.5, 10.5, 15.5]) {
      steel.push(box(5.95, .095, .092, 0, 5.84, z, "#3C5362"));
    }

    const structure = merge(...steel, ...housings);
    structure.tintedMetal = .46;
    const lightFaces = shadowless(merge(...lamps, ...bulbs));
    return { structure, lightFaces };
  });

  // Fresh white ice for a game night, laid over the glacier only while someone plays: its cracks still show through.
  const floodModel = cached(() => {
    const W = 416, H = 672, depth = END.near - END.far + 6, g = picture(END.width, depth, W, H, 0, { soft: true, blend: "alpha", bright: .94 });
    const c = g.imageSurface.canvas.getContext("2d"), r = BL.math.mulberry32(0x1ce);
    c.setTransform(W / END.width, 0, 0, H / depth, W / 2, -END.far * H / depth);
    c.fillStyle = "rgba(226,240,247,.4)"; c.fillRect(-6.5, END.far, 13, depth);
    // Where the resurfacer's passes overlap, and softer cloudy patches between them.
    for (let i = 0; i < 9; i++) { c.fillStyle = "rgba(240,248,252," + (.03 + .04 * r()).toFixed(3) + ")"; c.fillRect(-6.5 + i * 1.45, END.far, 1.05 + .5 * r(), depth); }
    for (let i = 0; i < 60; i++) {
      const x = (r() - .5) * 13, z = END.far + r() * depth, s = .8 + 2.4 * r(), light = r() < .5, a = .05 + .07 * r(), glow = c.createRadialGradient(x, z, 0, x, z, s);
      glow.addColorStop(0, light ? "rgba(246,251,253," + a + ")" : "rgba(120,170,196," + a + ")"); glow.addColorStop(1, light ? "rgba(246,251,253,0)" : "rgba(120,170,196,0)");
      c.fillStyle = glow; c.fillRect(x - s, z - s, 2 * s, 2 * s);
    }
    // It ends in the boards behind the net and fades out toward the open lounge.
    c.globalCompositeOperation = "destination-out";
    const fade = c.createLinearGradient(0, END.near - 1.5, 0, END.near + 6);
    fade.addColorStop(0, "rgba(0,0,0,0)"); fade.addColorStop(1, "rgba(0,0,0,1)"); c.fillStyle = fade; c.fillRect(-6.5, END.near - 1.5, 13, 7.5);
    return g;
  });

  const puckModel = cached(() => {
    const g = M.geometry(), n = 48;
    const profile = [
      [.001, -.022], [.058, -.022], [.07, -.022], [.074, -.0205],
      [.075, -.017], [.075, -.014], [.075, .014], [.075, .017],
      [.074, .0205], [.07, .022], [.061, .022], [.059, .0212],
      [.056, .0212], [.054, .022], [.001, .022]
    ];
    const colors = [
      "#17191D", "#1D2126", "#282C31", "#24282D", "#1B1E22", "#17191D", "#25292D",
      "#30343A", "#30363A", "#262A2F", "#191C20", "#212529", "#303439", "#202328"
    ];
    for (let j = 0; j < profile.length; j++) {
      const p = profile[j];
      for (let i = 0; i < n; i++) {
        const a = i * TAU / n;
        g.verts.push(p[0] * Math.sin(a), p[1], p[0] * Math.cos(a));
      }
      if (j) {
        for (let i = 0; i < n; i++) {
          const a = (j - 1) * n + i, b = (j - 1) * n + (i + 1) % n;
          M.face(g, [a, b, b + n, a + n], rgb(colors[j - 1]));
        }
      }
    }
    const top = (profile.length - 1) * n;
    M.face(g, Array.from({ length: n }, (_, i) => top + i), rgb("#202328"));
    M.face(g, Array.from({ length: n }, (_, i) => n - 1 - i), rgb("#17191D"));

    // Raised diamonds catch the light at the edge of the rubber.
    const point = (a, y, radius) => [Math.sin(a) * radius, y, Math.cos(a) * radius];
    for (let i = 0; i < n; i++) {
      const a = i * TAU / n, d = PI / n;
      const left = point(a - d, 0, .0751), right = point(a + d, 0, .0751);
      const low = point(a, -.0138, .0751), high = point(a, .0138, .0751);
      const centre = point(a, 0, .0761), k = g.verts.length / 3;
      g.verts.push(...left, ...low, ...right, ...high, ...centre);
      M.face(g, [k, k + 1, k + 4], rgb("#252A2E"));
      M.face(g, [k + 1, k + 2, k + 4], rgb("#191D21"));
      M.face(g, [k + 2, k + 3, k + 4], rgb("#303439"));
      M.face(g, [k + 3, k, k + 4], rgb("#202428"));
    }
    g.smooth = true;
    g.tintedMetal = .13;
    return g;
  });

  const chipModel = cached(() => {
    const g = M.geometry();
    g.verts.push(-.54, -.37, -.35, .52, -.31, -.26, .07, -.28, .59, -.09, .69, -.04);
    M.face(g, [0, 1, 2], rgb("#8FBED3"), { emissive: .22 });
    M.face(g, [0, 3, 1], rgb("#EEF9F8"), { emissive: .43 });
    M.face(g, [1, 3, 2], rgb("#C5E8EF"), { emissive: .34 });
    M.face(g, [2, 3, 0], rgb("#BDDCE9"), { emissive: .29 });
    return shadowless(g);
  });

  const grooveModel = cached(() => {
    const g = M.geometry();
    const strip = (a, b, color, emissive) =>
      quad(g, [a, 0, -.5], [a, 0, .5], [b, 0, .5], [b, 0, -.5], color, emissive);
    strip(-.5, -.23, "#A7DCEA", .46);
    strip(-.23, .17, "#49859E", .24);
    strip(.17, .5, "#E0F5F5", .52);
    return shadowless(g);
  });

  const breathModel = cached(() => {
    const g = M.geometry(), n = 6;
    g.verts.push(0, -.52, 0);
    for (let j = 0; j < 2; j++) {
      for (let i = 0; i < n; i++) {
        const a = TAU * (i + j * .5) / n;
        g.verts.push(.47 * Math.sin(a), j ? .21 : -.2, .47 * Math.cos(a));
      }
    }
    g.verts.push(0, .51, 0);
    for (let i = 0; i < n; i++) {
      const a = 1 + i, b = 1 + (i + 1) % n;
      M.face(g, [0, b, a], rgb("#B7D6DF"), { emissive: .18 });
      M.face(g, [a, b, a + n], rgb("#D1E6ED"), { emissive: .22 });
      M.face(g, [b, b + n, a + n], rgb("#C8E1E9"), { emissive: .2 });
      M.face(g, [a + n, b + n, 13], rgb("#E1EFF1"), { emissive: .24 });
    }
    return shadowless(smooth(g));
  });

  // What stands on the ice darkens it, softest at its edge.
  const shadeModel = cached(() => {
    const g = picture(1, 1, 128, 128, 1, { cutout: true, soft: true, blend: "alpha" });
    const c = g.imageSurface.canvas.getContext("2d"), fade = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (let i = 0; i <= 10; i++) {
      const t = i / 10, a = (1 - t * t) ** 2;
      fade.addColorStop(t, "rgba(3,13,24," + a.toFixed(3) + ")");
    }
    c.fillStyle = fade;
    c.fillRect(0, 0, 128, 128);
    return g;
  });

  // The polish: the lights, the boards and both players, soft in the ice.
  const polishModel = cached(() => ({
    verts: [-6.4, -10.3, 0, 6.4, -10.3, 0, 6.4, 10.3, 0, -6.4, 10.3, 0],
    faces: [{ i: [0, 1, 2, 3], color: [0, 0, 0], emissive: 0, glossScale: 1 }],
    lines: [], castShadow: false, reflector: true, gloss: .74, restGloss: true, trimReflectionInstances: true
  }));

  const batch = (parent, geometry, capacity) => {
    const instanceData = new Float32Array(20 * capacity);
    for (let i = 0; i < capacity; i++) {
      const j = 20 * i;
      instanceData[j] = instanceData[j + 5] = instanceData[j + 10] = 1;
      instanceData[j + 15] = instanceData[j + 16] = 1;
      instanceData[j + 18] = -2;
    }
    const node = S.createNode({
      geometry, instanceData, instanceCount: 0, instanceVersion: 0,
      fixedInstanceCapacity: true, visible: false, sightHidden: true
    });
    S.addChild(parent, node);
    return node;
  };

  const publish = (node, count) => {
    node.instanceCount = count;
    node.visible = count > 0;
    node.instanceVersion++;
  };

  const makeNet = (parent, floor) => {
    const node = batch(parent, cordSection(), 96), data = node.instanceData;
    const base = new Float32Array(59), force = new Float32Array(59);
    const depth = new Float32Array(59), px = new Float32Array(59), py = new Float32Array(59);
    const corners = new Uint8Array(96);
    const cos = new Int8Array([1, 0, -1, 0]), sin = new Int8Array([0, 1, 0, -1]);
    const h = .18, size = .36;
    let age = 1, amplitude = 0, duration = .7, postHit = false;

    for (let j = 0; j <= 4; j++) {
      for (let i = 0; i <= 6; i++) {
        const k = j * 7 + i;
        px[k] = -BACK.half + i * size;
        py[k] = BACK.bottom + j * size;
        base[k] = mix(BACK.lowZ, BACK.highZ, j / 4);
      }
    }
    for (let j = 0; j < 4; j++) {
      for (let i = 0; i < 6; i++) {
        const cell = j * 6 + i, k = cell + 35, a = j * 7 + i;
        px[k] = -BACK.half + i * size + h;
        py[k] = BACK.bottom + j * size + h;
        base[k] = mix(BACK.lowZ, BACK.highZ, (j + .5) / 4);
        corners[cell * 4] = a;
        corners[cell * 4 + 1] = a + 1;
        corners[cell * 4 + 2] = a + 8;
        corners[cell * 4 + 3] = a + 7;
      }
    }

    const deform = (amount, phase) => {
      for (let i = 0; i < 59; i++) {
        depth[i] = base[i] - amount * force[i] * (1 + phase * (1 - force[i]));
      }
      for (let cell = 0; cell < 24; cell++) {
        const mid = cell + 35, first = cell * 4;
        for (let side = 0; side < 4; side++) {
          const a = depth[corners[first + side]], b = depth[corners[first + ((side + 1) & 3)]];
          const du = (b - a) / size, dv = (depth[mid] - (a + b) * .5) / h;
          const c = cos[side], s = sin[side], o = (first + side) * 20;
          const inv = 1 / Math.sqrt(1 + du * du + dv * dv);
          data[o] = c; data[o + 1] = s; data[o + 2] = du;
          data[o + 4] = -s; data[o + 5] = c; data[o + 6] = dv;
          data[o + 8] = (s * dv - c * du) * inv;
          data[o + 9] = (-s * du - c * dv) * inv;
          data[o + 10] = inv;
          data[o + 12] = PLACE.x + px[mid];
          data[o + 13] = floor + py[mid];
          data[o + 14] = PLACE.z + depth[mid];
        }
      }
      publish(node, 96);
    };

    const impact = (x, y, speed) => {
      const cx = clamp(x, -.94, .94), cy = clamp(y, .275, 1.445);
      const spread = .115 + clamp(speed / 45, 0, 1) * .065;
      let strongest = .001;
      for (let i = 0; i < 59; i++) {
        const dx = px[i] - cx, dy = py[i] - cy;
        const pinned = i < 35 && (i < 7 || i >= 28 || i % 7 === 0 || i % 7 === 6);
        const w = pinned ? 0 : Math.exp(-(dx * dx + dy * dy) / spread);
        force[i] = w;
        if (w > strongest) strongest = w;
      }
      for (let i = 0; i < 59; i++) force[i] /= strongest;
      amplitude = .21 + .27 * clamp(speed / 40, 0, 1);
      age = 0;
      duration = .7;
      postHit = false;
      deform(amplitude * .16, 0);
    };

    const post = () => {
      for (let i = 0; i < 59; i++) {
        force[i] = Math.max(0, 1 - Math.abs(px[i]) / BACK.half) *
          Math.sin(PI * clamp((py[i] - BACK.bottom) / 1.44, 0, 1));
      }
      age = 0;
      duration = .31;
      amplitude = .029;
      postHit = true;
    };

    const step = (dt, calm) => {
      if (age >= duration) return;
      age = Math.min(duration, age + dt);
      if (age >= duration) {
        deform(0, 0);
        return;
      }
      const t = age / duration;
      const envelope = Math.exp(-4.35 * t) * (1 - ease((t - .78) / .22));
      const wave = Math.sin((postHit ? 7 : 5.45) * PI * t + .1);
      const strength = postHit ? 1 : 1.43;
      deform(amplitude * strength * wave * envelope * (calm ? .52 : 1), .37 * Math.sin(t * TAU * 1.6));
    };
    const reset = () => {
      age = 1;
      deform(0, 0);
    };
    reset();
    return { node, impact, post, step, reset };
  };

  const makeEffects = (parent, floor) => {
    const chips = batch(parent, chipModel(), 260);
    const grooves = batch(parent, grooveModel(), 420);
    const mist = batch(parent, breathModel(), 24);
    const snow = new Float32Array(260 * 10), vapor = new Float32Array(24 * 9);
    const tracks = new Float32Array(420 * 7), born = new Float64Array(420);
    const rand = BL.math.mulberry32(0x48b91);
    const feet = [];
    for (let i = 0; i < 8; i++) {
      feet.push({ who: null, foot: null, x: 0, z: 0, yaw: 0, down: false, used: false, stamp: 0 });
    }
    let snowNext = 0, mistNext = 0, first = 0, length = 0;
    let clock = 0, calm = false, serial = 0, sprayActive = false, breathActive = false;

    const spray = (x, z, dx, dz, amount) => {
      if (!(amount > 0)) return;
      const mag = Math.hypot(dx, dz);
      const fx = mag > .0001 ? dx / mag : 0, fz = mag > .0001 ? dz / mag : 1;
      const power = amount <= 1 ? amount : clamp(amount / 45, .2, 1);
      let count = amount <= 1 ? Math.round(20 + 25 * amount) : clamp(Math.round(amount), 1, 45);
      if (calm) count = Math.max(1, Math.round(count * .24));
      for (let i = 0; i < count; i++) {
        const j = snowNext * 10;
        snowNext = (snowNext + 1) % 260;
        const fine = rand() < .55;
        const push = (.65 + 2.65 * rand()) * (.6 + .55 * power);
        const side = (rand() - .5) * (1.25 + 2.45 * power);
        const spread = (rand() - .5) * .18;
        snow[j] = PLACE.x + x + fz * spread;
        snow[j + 1] = PLACE.z + z - fx * spread;
        snow[j + 2] = fx * push + fz * side;
        snow[j + 3] = fz * push - fx * side;
        snow[j + 4] = (.7 + 1.47 * rand()) * (.73 + .31 * power);
        snow[j + 5] = 0;
        snow[j + 6] = fine ? .009 + rand() * .013 : .018 + rand() * .025;
        snow[j + 7] = .24 + .11 * rand();
        snow[j + 8] = rand() * TAU;
        snow[j + 9] = fine ? .49 + .25 * rand() : .79 + .2 * rand();
      }
      sprayActive = true;
    };

    const breath = (x, y, z, dx, dz) => {
      if (calm && rand() < .69) return;
      const mag = Math.hypot(dx, dz) || 1;
      const fx = dx / mag, fz = dz / mag;
      const count = calm ? 1 : 2;
      for (let i = 0; i < count; i++) {
        const j = mistNext * 9;
        mistNext = (mistNext + 1) % 24;
        const lateral = (rand() - .5) * .11, speed = .27 + rand() * .23;
        vapor[j] = PLACE.x + x + fz * lateral * .24;
        vapor[j + 1] = floor + y + (rand() - .5) * .043;
        vapor[j + 2] = PLACE.z + z - fx * lateral * .24;
        vapor[j + 3] = fx * speed + fz * lateral;
        vapor[j + 4] = fz * speed - fx * lateral;
        vapor[j + 5] = 0;
        vapor[j + 6] = .57 + rand() * .37;
        vapor[j + 7] = .14 + rand() * .11;
        vapor[j + 8] = .11 + rand() * .08;
      }
      breathActive = true;
    };

    const mark = (who, foot, x, z, yaw, slip, down) => {
      let contact = null, oldest = feet[0];
      for (let i = 0; i < feet.length; i++) {
        const p = feet[i];
        if (p.used && p.who === who && p.foot === foot) {
          contact = p;
          break;
        }
        if (!p.used || p.stamp < oldest.stamp) oldest = p;
      }
      if (!contact) {
        contact = oldest;
        contact.who = who;
        contact.foot = foot;
        contact.used = true;
        contact.down = false;
      }
      contact.stamp = ++serial;
      if (!down) {
        contact.down = false;
        return;
      }

      const ax = x - .026 * Math.sin(yaw), az = z - .026 * Math.cos(yaw);
      if (contact.down) {
        const dx = ax - contact.x, dz = az - contact.z, len = Math.hypot(dx, dz);
        if (len < .074) return;
        if (len < .78) {
          const lateral = Math.abs(dx * Math.cos(contact.yaw) - dz * Math.sin(contact.yaw)) / len;
          const skid = clamp(Math.abs(slip), 0, 1);
          const width = .018 + .015 * lateral + .072 * skid;
          if (length === 420) {
            first = (first + 1) % 420;
            length--;
          }
          const index = (first + length) % 420, j = index * 7;
          const k = 1 + Math.min(.026, width * .61) / len;
          tracks[j] = dz * width / len;
          tracks[j + 1] = -dx * width / len;
          tracks[j + 2] = dx * k;
          tracks[j + 3] = dz * k;
          tracks[j + 4] = PLACE.x + ax - dx * .5;
          tracks[j + 5] = PLACE.z + az - dz * .5;
          tracks[j + 6] = .39 + .27 * skid;
          born[index] = clock;
          length++;
        }
      }
      contact.x = ax;
      contact.z = az;
      contact.yaw = yaw;
      contact.down = true;
    };

    const stepSnow = dt => {
      if (!sprayActive) return;
      let n = 0;
      const data = chips.instanceData;
      for (let i = 0; i < 260; i++) {
        const j = i * 10, life = snow[j + 7];
        if (life <= 0) continue;
        const t = snow[j + 5] + dt, vy = snow[j + 4];
        const y = .023 + t * (vy - 4.905 * t);
        if (t >= life || y <= .003) {
          snow[j + 7] = 0;
          continue;
        }
        snow[j + 5] = t;
        const o = n++ * 20, size = snow[j + 6], angle = snow[j + 8] + t * 17;
        const c = Math.cos(angle), s = Math.sin(angle);
        const travel = t * (1 - .56 * t);
        data[o] = c * size; data[o + 1] = 0; data[o + 2] = -s * size;
        data[o + 4] = snow[j + 2] * .004;
        data[o + 5] = size * 1.24;
        data[o + 6] = snow[j + 3] * .004;
        data[o + 8] = s * size * .73;
        data[o + 9] = 0;
        data[o + 10] = c * size * .73;
        data[o + 12] = snow[j] + snow[j + 2] * travel;
        data[o + 13] = floor + y;
        data[o + 14] = snow[j + 1] + snow[j + 3] * travel;
        data[o + 18] = -1 - snow[j + 9] * ease((life - t) / .15) * (calm ? .69 : 1);
      }
      publish(chips, n);
      sprayActive = n > 0;
    };

    const stepMist = dt => {
      if (!breathActive) return;
      let n = 0;
      const data = mist.instanceData;
      for (let i = 0; i < 24; i++) {
        const j = i * 9, life = vapor[j + 6];
        if (life <= 0) continue;
        const t = vapor[j + 5] + dt;
        if (t >= life) {
          vapor[j + 6] = 0;
          continue;
        }
        vapor[j + 5] = t;
        const u = t / life, o = n++ * 20;
        const size = .044 + vapor[j + 7] * ease(u);
        const travel = t * (1 - .47 * u);
        data[o] = size * 1.16;
        data[o + 5] = size * .86;
        data[o + 10] = size;
        data[o + 12] = vapor[j] + vapor[j + 3] * travel;
        data[o + 13] = vapor[j + 1] + .075 * t + .14 * t * t;
        data[o + 14] = vapor[j + 2] + vapor[j + 4] * travel;
        data[o + 18] = -1 - vapor[j + 8] * ease(u * 6) * ease((1 - u) * 1.45) * (calm ? .62 : 1);
      }
      publish(mist, n);
      breathActive = n > 0;
    };

    const stepMarks = () => {
      if (!length && !grooves.instanceCount) return;
      while (length && clock - born[first] >= 8) {
        first = (first + 1) % 420;
        length--;
      }
      const data = grooves.instanceData;
      for (let i = 0; i < length; i++) {
        const index = (first + i) % 420, j = index * 7, o = i * 20;
        data[o] = tracks[j];
        data[o + 2] = tracks[j + 1];
        data[o + 5] = 1;
        data[o + 8] = tracks[j + 2];
        data[o + 10] = tracks[j + 3];
        data[o + 12] = tracks[j + 4];
        data[o + 13] = floor + MARK_Y;
        data[o + 14] = tracks[j + 5];
        data[o + 18] = -1 - tracks[j + 6] * ease((8 - clock + born[index]) / 5.8);
      }
      publish(grooves, length);
    };

    const step = (dt, reduced) => {
      calm = reduced;
      clock += dt;
      stepSnow(dt);
      stepMist(dt);
      stepMarks();
    };
    const clear = () => {
      snow.fill(0);
      vapor.fill(0);
      first = length = snowNext = mistNext = 0;
      sprayActive = breathActive = false;
      for (let i = 0; i < feet.length; i++) {
        feet[i].down = false;
        feet[i].used = false;
        feet[i].who = feet[i].foot = null;
      }
      publish(chips, 0);
      publish(grooves, 0);
      publish(mist, 0);
    };
    const dispose = () => {
      S.removeChild(parent, chips);
      S.removeChild(parent, grooves);
      S.removeChild(parent, mist);
    };
    return { spray, breath, mark, step, clear, dispose };
  };

  const create = (parent, floor) => {
    const root = S.createNode({ position: { x: PLACE.x, y: floor, z: PLACE.z } });
    S.addChild(parent, root);
    const add = (geometry, x = 0, y = 0, z = 0) => {
      const node = S.createNode({ geometry, position: { x, y, z } });
      S.addChild(root, node);
      return node;
    };

    const flood = add(floodModel(), 0, FLOOD_Y, (END.far + END.near + 6) * .5);
    flood.rotation.x = -HALF;
    flood.visible = false; flood.sightHidden = true;
    const ice = add(paint(), 0, ICE_Y, (END.far + END.near) * .5);
    ice.rotation.x = -HALF;

    const frame = netFrame();
    add(frame.post);
    add(frame.white);
    add(frame.skirt);
    add(frame.strings);
    const net = makeNet(parent, floor);

    const end = boards();
    add(end.solid);
    add(end.trim);
    add(end.detail);
    add(end.glass);

    const score = makeScoreboard();
    add(scoreboardShell(), 0, BOARD_Y, BOARD_Z);
    add(score.screen, 0, BOARD_Y, BOARD_Z + .009);

    const overhead = rig();
    add(overhead.structure);
    add(overhead.lightFaces);

    const lamp = beaconParts();
    add(lamp.stand);
    add(lamp.lens, 0, LAMP_Y, LAMP_Z);
    const rotor = add(lamp.rotor, 0, LAMP_Y, LAMP_Z);
    const beamNode = add(lamp.cone, 0, LAMP_Y, LAMP_Z);
    const idle = add(lamp.idle, 0, LAMP_Y, LAMP_Z);
    rotor.visible = beamNode.visible = false;

    const puck = add(puckModel(), 0, .022, 21);
    const polish = add(polishModel(), 0, POLISH_Y, 7);
    polish.rotation.x = -HALF;
    polish.sightHidden = true;
    polish.visible = false;
    const shades = batch(parent, shadeModel(), SHADES), dark = shades.instanceData;
    for (let i = 0; i < SHADES; i++) { dark[i * 20 + 9] = 1; dark[i * 20 + 10] = 0; }
    // One soft patch on the ice: where, how it is turned, how wide and long, and how dark (0 to 1).
    const shade = (i, x, z, yaw, wide, long, amount) => {
      const o = i * 20, c = Math.cos(yaw), s = Math.sin(yaw);
      dark[o] = c * wide; dark[o + 2] = -s * wide;
      dark[o + 4] = -s * long; dark[o + 5] = 0; dark[o + 6] = -c * long;
      dark[o + 12] = PLACE.x + x; dark[o + 13] = floor + SHADE_Y; dark[o + 14] = PLACE.z + z;
      dark[o + 18] = -1 - clamp(amount, 0, 1);
    };
    const shine = on => { polish.visible = flood.visible = !!on; publish(shades, on ? SHADES : 0); };
    const settle = () => { shades.instanceVersion++; };
    const effects = makeEffects(parent, floor);
    let playerX = 0, playerZ = 21, level = 1;
    let lit = false, calm = false, angle = 0, flash = 0, disposed = false;

    const updateLamp = () => {
      rotor.visible = lit;
      idle.visible = !lit;
      beamNode.visible = lit && !calm;
      rotor.rotation.y = beamNode.rotation.y = angle;
      flash = lit ? (calm ? .68 : .58 + .42 * Math.cos(angle * 2) ** 4) : 0;
      if (lit) {
        const size = calm ? 1 : .94 + .075 * flash;
        rotor.scale.x = rotor.scale.z = size;
        beamNode.scale.z = .76 + flash * .24;
      }
    };
    const beacon = on => {
      const next = !!on;
      if (next && !lit) angle = 0;
      lit = next;
      updateLamp();
    };
    const follow = (x, z) => {
      playerX = x;
      playerZ = z;
    };
    const glow = value => { level = clamp(value, 0, 1); };

    // The first six lamps cover both figures even on the shortest light list.
    const put = (out, i, x, y, z, radius, r, g, b) => {
      const j = i * 8;
      out[j] = PLACE.x + x;
      out[j + 1] = floor + y;
      out[j + 2] = PLACE.z + z;
      out[j + 3] = radius;
      out[j + 4] = r * level;
      out[j + 5] = g * level;
      out[j + 6] = b * level;
      out[j + 7] = 0;
    };

    const light = (out, count) => {
      const capacity = out.length >> 3;
      count = Math.min(count, capacity);
      if (disposed || level <= 0 || !capacity) return count;
      const n = Math.min(capacity, (lit ? 12 : 10) + HOUSE.length);
      const retained = Math.min(count, capacity - n);
      if (retained) out.copyWithin(n * 8, 0, retained * 8);

      if (n > 0) put(out, 0, -.82, 3.74, 2.4, 7.6, 1.86, 1.8, 1.7);
      if (n > 1) put(out, 1, playerX + .95, 3.54, playerZ + 1.78, 7.4, 1.74, 1.69, 1.6);
      if (n > 2) put(out, 2, 2.22, 3.53, -1.65, 6.5, .84, 1.02, 1.1);
      if (n > 3) put(out, 3, -2.25, 3.67, -1.42, 6.5, .8, .97, 1.07);
      if (n > 4) put(out, 4, 3.86, 2.94, 2.15, 6.8, .33, .414, .49);
      if (n > 5) put(out, 5, -3.73, 3.04, 3.28, 6.8, .31, .398, .47);

      let next = 6;
      if (lit) {
        const s = Math.sin(angle), c = Math.cos(angle);
        const reach = calm ? .48 : .9;
        if (n > next) put(out, next, s * reach, LAMP_Y + .05, LAMP_Z + c * reach,
          3.75, 1.58 * flash, .151 * flash, .089 * flash);
        next++;
        if (n > next) put(out, next, -s * reach, LAMP_Y - .07, LAMP_Z - c * reach,
          3.45, 1.38 * flash, .104 * flash, .065 * flash);
        next++;
      }

      if (n > next) put(out, next, -2.8, 5.12, 5.5, 7.6, 1.3, 1.27, 1.2);
      next++;
      if (n > next) put(out, next, 2.8, 5.04, 10.5, 7.6, 1.3, 1.27, 1.2);
      next++;
      if (n > next) put(out, next, -4.32, 3.65, 12.7, 7, .286, .36, .425);
      next++;
      if (n > next) put(out, next, 4.32, 3.65, 15.5, 7, .298, .374, .44);
      next++;
      // The house lights are low and cool; after a goal they swing between red and white.
      const party = lit && !calm ? .5 + .5 * Math.sin(angle * 1.5) : 0;
      for (let i = 0; i < HOUSE.length; i++, next++) {
        const h = HOUSE[i], up = 1 + .75 * party;
        if (n > next) put(out, next, h[0], h[1], h[2], h[3], h[4] * up, h[4] * (1.06 - .66 * party), h[4] * (1.16 - .82 * party));
      }
      return retained + n;
    };

    const step = (dt, reduced) => {
      if (disposed) return;
      dt = Number.isFinite(dt) ? Math.max(0, dt) : 0;
      calm = !!reduced;
      if (lit) {
        angle = calm ? 0 : (angle + dt * 9.35) % TAU;
        updateLamp();
      }
      net.step(dt, calm);
      effects.step(dt, calm);
    };

    const goal = (x, y, speed) => net.impact(x, y, speed);
    const post = () => net.post();
    const clear = () => {
      effects.clear();
      net.reset();
    };
    const dispose = () => {
      if (disposed) return;
      disposed = true;
      effects.dispose();
      S.removeChild(parent, net.node);
      S.removeChild(parent, shades);
      S.removeChild(parent, root);
    };

    return {
      root, puck, shade, shine, settle, board: score.board, step, light, goal, post, beacon, glow, follow,
      spray: effects.spray, mark: effects.mark, breath: effects.breath, clear, dispose
    };
  };

  BL.iceShootoutRink = { PLACE, create };
})();