// Timechain Sphere: the painted ball off the southwest rim, its bridge, and the one doorway into its rooms. The
// island keeps only the outside: the shell, the doors whose outer faces carry the ball's turning bands and ₿ across
// their seam, the keypad beside them, and a short dim passage behind them ending in a hanging curtain, which hides a
// traveler before their room loads. The rooms themselves are a scene of their own (scene-timechain.js). A solid plug
// across the doorway keeps every walker, jumper and jetpack out whether the doors stand open or not; only a guided
// crossing (timechain-gate.js) lifts it, for its own traveler.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const { cached, packed, box, bevelBox, lathe, merge, makeVox, voxelGeometry } = BL.models;
  const { limb, padNormals, flatInto, quoteGlyph } = BL.hubModels;
  const { createNode, addChild } = BL.scene;
  // The bridge deck meets the portal at its full outer width, so the approach does not pinch down before the doors.
  const PORTAL_WIDTH = 6;
  const SITE = { bearing: BL.terrain.TIMECHAIN.bearing, radius: 13, depth: 12, span: 18, width: PORTAL_WIDTH, bridgeFloor: 0.07, shellY: 3 };
  const DIR = { x: Math.sin(SITE.bearing), z: -Math.cos(SITE.bearing) };
  const UNIT = 0.5, WOOD = "#795335", PLANK = "#8b6340", POST = "#5e3f27", ORANGE = "#f7931a";
  // The ball: its radius and centre height are SITE's, which the hub's outdoor scope reads as the Sphere's inside.
  const SHELL_R = SITE.radius, SHELL_SKIN = 0.16, SHELL_CY = SITE.shellY;
  // Where the shell's inner skin meets a height: the floor must stay inside it, underside included.
  const innerReach = (y) => Math.sqrt((SHELL_R - SHELL_SKIN) ** 2 - (SHELL_CY - y) ** 2);
  const ground = () => {
    const v = makeVox(), limit = innerReach(-UNIT) - 0.01;
    for (let x = -26; x < 26; x++) for (let z = -26; z < 26; z++) {
      // A block stays only if its farthest corner is inside the wall, so no square edge pokes through the shell.
      if (Math.hypot(Math.max(-x, x + 1), Math.max(-z, z + 1)) * UNIT > limit) continue;
      v.set(x, -1, z, Math.abs(x + 0.5) < 1.5 ? 2 : (x + z) % 4 === 0 ? 1 : 0);
    }
    // A low trim closes the notches the square blocks leave against the curve; it walks as floor.
    const trimIn = limit - UNIT * Math.SQRT2, trimOut = innerReach(0.04) - 0.03;
    return merge(
      voxelGeometry(v, { unit: UNIT, palette: ["#263843", "#304650", "#a3874f"], origin: { x: 0, y: 0, z: 0 } }),
      lathe({ profile: [[trimIn, 0], [trimOut, 0], [trimOut, 0.04], [trimIn, 0.04], [trimIn, 0]], segments: 96, color: "#1d2b33" })
    );
  };
  // The collision shell stays fixed while the painted exterior turns round the doorway and its doors.
  const SEGMENTS = 96, STEP = 2 * Math.PI / SEGMENTS, LUNES = 16, DOOR_TOP = 4.8, INSIDE = [19, 32, 45];
  const TAU = Math.PI * 2, DOOR_HALF_ANGLE = Math.PI / 16, SYMBOL_CELL = 0.075, SYMBOL_SLICES = 4, SYMBOL_RADIUS = SHELL_R + 0.05;
  const SYMBOL_BEARINGS = [Math.PI / 6, Math.PI / 6 + TAU / 3, Math.PI / 6 - TAU / 3];
  const DOOR_BOTTOM_LAT = Math.asin(-SHELL_CY / SYMBOL_RADIUS), DOOR_TOP_LAT = Math.asin((DOOR_TOP - SHELL_CY) / SYMBOL_RADIUS);
  const BITCOIN = ["00011011000", "00011011000", "01111111100", "00110000110", "00110000110", "00111111100", "00110000110", "00110000011", "00110000011", "01111111110", "00011011000", "00011011000"];
  const levels = Array.from({ length: 49 }, (_, i) => -Math.PI / 2 + i * Math.PI / 48);
  levels.push(Math.asin(-SHELL_CY / SHELL_R), Math.asin((DOOR_TOP - SHELL_CY) / SHELL_R)); levels.sort((a, b) => a - b);
  const quad = (geo, r, lo, hi, bottom, top, inward, color, emissive) => {
    const base = geo.verts.length / 3, sign = inward ? -1 : 1;
    for (const [a, b] of [[lo, bottom], [hi, bottom], [hi, top], [lo, top]]) {
      const nx = Math.cos(b) * Math.sin(a), ny = Math.sin(b), nz = Math.cos(b) * Math.cos(a);
      geo.verts.push(r * nx, SHELL_CY + r * ny, r * nz);
      if (geo.normals) geo.normals.push(sign * nx, sign * ny, sign * nz);
    }
    geo.faces.push({ i: inward ? [base + 3, base + 2, base + 1, base] : [base, base + 1, base + 2, base + 3], color, emissive });
  };
  // The ball's two skins as walked on: only ever a part of the passage's collision shell, so nothing keeps it.
  const hull = () => {
    const solid = { verts: [], faces: [], lines: [] };
    for (let row = 0; row < levels.length - 1; row++) for (let col = 0; col < SEGMENTS; col++) {
      const lo = -Math.PI + col * STEP, hi = lo + STEP, bottom = levels[row], top = levels[row + 1];
      const y = SHELL_CY + SHELL_R * Math.sin((bottom + top) / 2);
      if (Math.abs((lo + hi) / 2) < DOOR_HALF_ANGLE && y > 0 && y < DOOR_TOP) continue;
      quad(solid, SHELL_R, lo, hi, bottom, top, false, INSIDE, 0);
      quad(solid, SHELL_R - SHELL_SKIN, lo, hi, bottom, top, true, INSIDE, 0);
    }
    // Close the doorway's cut between the skins (sill, lintel, jambs; the frame hides them), so the collision shell
    // is one closed solid: open, a point on the threshold saw only the outer skin above it and counted as inside.
    const sill = Math.asin(-SHELL_CY / SHELL_R), lintel = Math.asin((DOOR_TOP - SHELL_CY) / SHELL_R), edge = 3 * STEP;
    const at = (r, a, b) => [r * Math.cos(b) * Math.sin(a), SHELL_CY + r * Math.sin(b), r * Math.cos(b) * Math.cos(a)];
    const reveal = (corners, out) => {
      const base = solid.verts.length / 3;
      let nx = 0, ny = 0, nz = 0;
      for (let k = 0; k < 4; k++) {
        const p = corners[k], q = corners[(k + 1) % 4];
        solid.verts.push(...p);
        nx += (p[1] - q[1]) * (p[2] + q[2]); ny += (p[2] - q[2]) * (p[0] + q[0]); nz += (p[0] - q[0]) * (p[1] + q[1]);
      }
      const i = [base, base + 1, base + 2, base + 3];
      solid.faces.push({ i: nx * out[0] + ny * out[1] + nz * out[2] < 0 ? i.reverse() : i, color: INSIDE, emissive: 0 });
    };
    const outer = SHELL_R, innerR = SHELL_R - SHELL_SKIN;
    for (let col = -3; col < 3; col++) {
      const lo = col * STEP, hi = lo + STEP;
      reveal([at(outer, lo, lintel), at(outer, hi, lintel), at(innerR, hi, lintel), at(innerR, lo, lintel)], [0, -1, 0]);
      reveal([at(outer, lo, sill), at(outer, hi, sill), at(innerR, hi, sill), at(innerR, lo, sill)], [0, 1, 0]);
    }
    for (let row = levels.indexOf(sill); row < levels.indexOf(lintel); row++) for (const side of [-1, 1]) {
      const a = side * edge, bottom = levels[row], top = levels[row + 1];
      reveal([at(outer, a, bottom), at(outer, a, top), at(innerR, a, top), at(innerR, a, bottom)], [-side * Math.cos(a), 0, side * Math.sin(a)]);
    }
    return solid;
  };
  const shell = cached(() => {
    const tones = ["#d9700b", "#e8810d", "#f7931a", "#ef8910"].map(BL.math.hexToRgb), ribbon = [255, 188, 83], logo = [255, 249, 230];
    const layer = () => ({ verts: [], faces: [], lines: [], normals: [] });
    const caps = Array.from({ length: LUNES }, layer);
    // The free camera can enter the ball. Paint its reverse too, with the raised bands and logos nearer the eye
    // on the inside, so the base tiles cannot hide them. Both skins share the same turning nodes and batches.
    const paint = (geo, r, lo, hi, bottom, top, color, emissive) => {
      quad(geo, r, lo, hi, bottom, top, false, color, emissive);
      quad(geo, 2 * SHELL_R - SHELL_SKIN - r, lo, hi, bottom, top, true, color, emissive);
    };
    for (let row = 0; row < levels.length - 1; row++) for (let col = 0; col < SEGMENTS; col++) {
      const lo = -Math.PI + col * STEP, hi = lo + STEP, bottom = levels[row], top = levels[row + 1];
      const latitude = (bottom + top) / 2, longitude = (lo + hi) / 2;
      const y = SHELL_CY + SHELL_R * Math.sin(latitude);
      if (Math.abs(longitude) < DOOR_HALF_ANGLE && y > 0 && y < DOOR_TOP) continue;
      const band = Math.abs(latitude - 0.5 - 0.12 * Math.sin(longitude * 3)) < 0.06 || Math.abs(latitude + 0.5 + 0.12 * Math.sin(longitude * 3)) < 0.06;
      const lune = Math.floor(col * LUNES / SEGMENTS), plain = band ? ribbon : tones[(row + col % 3) % tones.length];
      if (y <= 0 || y >= DOOR_TOP) paint(caps[lune], SHELL_R + 0.02, lo, hi, bottom, top, plain, band ? 0.8 : 0.5);
    }
    // Split the door-height band into angular strips, then mask only strips crossing the fixed opening.
    const bandRows = [], bandGroups = new Map(), doorRows = [], sliceWidth = STEP / SYMBOL_SLICES;
    for (let row = 0; row < levels.length - 1; row++) {
      const bottom = levels[row], top = levels[row + 1], y = SHELL_CY + SHELL_R * Math.sin((bottom + top) / 2);
      if (y > 0 && y < DOOR_TOP) doorRows.push({ row, bottom, top });
    }
    for (let col = 0; col < SEGMENTS; col++) {
      const longitude = -Math.PI + (col + 0.5) * STEP, lune = Math.floor(col * LUNES / SEGMENTS);
      const paints = doorRows.map(({ row, bottom, top }) => {
        const latitude = (bottom + top) / 2;
        const band = Math.abs(latitude - 0.5 - 0.12 * Math.sin(longitude * 3)) < 0.06 || Math.abs(latitude + 0.5 + 0.12 * Math.sin(longitude * 3)) < 0.06;
        return band ? 4 : (row + col % 3) % tones.length;
      });
      for (let slice = 0; slice < SYMBOL_SLICES; slice++) {
        const key = `${lune}:${paints.join("")}`;
        let group = bandGroups.get(key);
        if (!group) {
          const geometry = layer();
          for (let i = 0; i < doorRows.length; i++) paint(geometry, SHELL_R + 0.02, -sliceWidth / 2, sliceWidth / 2,
            doorRows[i].bottom, doorRows[i].top, paints[i] === 4 ? ribbon : tones[paints[i]], paints[i] === 4 ? 0.8 : 0.5);
          group = { geometry, angles: [], lune, halfWidth: sliceWidth / 2 };
          bandGroups.set(key, group); bandRows.push(group);
        }
        group.angles.push(longitude + (slice - (SYMBOL_SLICES - 1) / 2) * sliceWidth);
      }
    }
    const symbolRows = [];
    for (let row = 0; row < BITCOIN.length; row++) {
      const top = (BITCOIN.length / 2 - row) * SYMBOL_CELL, bottom = top - SYMBOL_CELL, cuts = [bottom];
      if (bottom < DOOR_BOTTOM_LAT && DOOR_BOTTOM_LAT < top) cuts.push(DOOR_BOTTOM_LAT);
      if (bottom < DOOR_TOP_LAT && DOOR_TOP_LAT < top) cuts.push(DOOR_TOP_LAT);
      cuts.push(top);
      for (let part = 0; part < cuts.length - 1; part++) {
        const low = cuts[part], high = cuts[part + 1], geometry = layer(), half = SYMBOL_CELL / (SYMBOL_SLICES * 2);
        paint(geometry, SYMBOL_RADIUS, -half, half, low, high, logo, 0.85);
        symbolRows.push({ row, geometry, mask: low >= DOOR_BOTTOM_LAT && high <= DOOR_TOP_LAT, halfWidth: half });
      }
    }
    for (const geo of [...caps, ...bandRows.map(row => row.geometry), ...symbolRows.map(row => row.geometry)]) {
      geo.normals = Float32Array.from(geo.normals);
      packed(geo);
    }
    return { caps, bandRows, symbolRows };
  });
  const rotatingBatch = (geometry, angles, place, owner, mask, halfWidth) => {
    const node = createNode({ geometry, sightHidden: true, instanceData: new Float32Array(angles.length * 20), instanceCount: 0, instanceVersion: 0, fixedInstanceCapacity: true });
    const baseCos = new Float32Array(angles.length), baseSin = new Float32Array(angles.length);
    for (let i = 0; i < angles.length; i++) {
      baseCos[i] = Math.cos(place.ry + angles[i]); baseSin[i] = Math.sin(place.ry + angles[i]);
    }
    return { node, angles: new Float32Array(angles), baseCos, baseSin, place, owner, mask, halfWidth };
  };
  // Writes a batch's strips for the ball turned by `spin`. A strip over the doorway belongs to the door leaf it lies
  // on: with the doors parted by `slide` it moves out with its leaf (`slideCos`, `slideSin`) and is gone once it passes
  // the jamb, under the fixed shell; closed, the doors carry the pattern unbroken across their seam.
  const turnBatch = (batch, spin, spinCos, spinSin, slide, slideCos, slideSin) => {
    const { node, angles, baseCos, baseSin, place, owner, mask } = batch, data = node.instanceData;
    let count = 0;
    for (let i = 0; i < angles.length; i++) {
      let local = angles[i] + spin;
      if (local > Math.PI) local -= TAU;
      if (local > Math.PI) local -= TAU;
      if (local < -Math.PI) local += TAU;
      let c = baseCos[i] * spinCos - baseSin[i] * spinSin, s = baseSin[i] * spinCos + baseCos[i] * spinSin;
      if (mask && slide > 0 && Math.abs(local) < DOOR_HALF_ANGLE) {
        const side = local < 0 ? -1 : 1;
        if (Math.abs(local + side * slide) >= DOOR_HALF_ANGLE) continue;
        const sn = side * slideSin, turned = c * slideCos - s * sn;
        s = s * slideCos + c * sn; c = turned;
      }
      const o = count++ * 20;
      data[o] = c; data[o + 1] = 0; data[o + 2] = -s; data[o + 3] = 0;
      data[o + 4] = 0; data[o + 5] = 1; data[o + 6] = 0; data[o + 7] = 0;
      data[o + 8] = s; data[o + 9] = 0; data[o + 10] = c; data[o + 11] = 0;
      data[o + 12] = place.x; data[o + 13] = place.y; data[o + 14] = place.z; data[o + 15] = 1;
      data[o + 16] = owner.glow; data[o + 17] = owner.highlight; data[o + 18] = 0; data[o + 19] = 0;
    }
    node.instanceCount = count;
    node.instanceVersion++;
  };
  // A chunky timber frame over the cut edges of both skins, lit gold along its inner faces.
  const portal = cached(() => merge(
    bevelBox({ w: PORTAL_WIDTH, h: 0.5, d: 0.9, color: WOOD, offset: { y: 5.05 } }),
    box({ w: 4.82, h: 0.06, d: 0.5, color: "#ffbd53", emissive: 0.9, offset: { y: 4.765 } }),
    ...[-1, 1].flatMap(side => [
      bevelBox({ w: 0.5, h: 5.1, d: 0.9, color: WOOD, offset: { x: side * 2.72, y: 2.45 } }),
      box({ w: 0.06, h: 4.7, d: 0.5, color: "#ffbd53", emissive: 0.9, offset: { x: side * 2.435, y: 2.4 } })
    ])
  ));
  // The raised deck overlaps the floor trim and the home shore, keeping a continuous walk through the doorway.
  // Coordinates are in the bridge's frame (z = 0 at BRIDGE_Z).
  const BRIDGE_Z = SITE.radius - 2, DECK = innerReach(0.04) - 0.55 - BRIDGE_Z, DECK_END = SITE.span + 0.5, GATE = SITE.span - 1;
  const POSTS = Array.from({ length: 5 }, (_, i) => DECK + 0.9 + i * (GATE - DECK - 0.9) / 5);
  // The optional high dive is built into the west rail; dry crossings use the original mesh unchanged.
  const DIVE = { z: (DECK + DECK_END) / 2 + 2.75, half: 1.22, length: 4.15, railLength: 2.82 };
  const diveSpans = [DIVE.z - DIVE.half, DIVE.z + DIVE.half];
  const divePosts = POSTS.filter(z => z < diveSpans[0] - 0.28 || z > diveSpans[1] + 0.28).concat(diveSpans).sort((a, b) => a - b);
  const railGap = (open, side, from, to) => open && side < 0 && from === diveSpans[0] && to === diveSpans[1];
  // Plain boxes as the walking shell: one deck slab, the rail and the posts, so the cartoon pieces never change it.
  const bridgeShell = (open) => {
    const length = DECK_END - DECK, middle = (DECK + DECK_END) / 2, geos = [box({ w: SITE.width, h: 0.16, d: length, color: WOOD, offset: { y: -0.01, z: middle } })];
    for (const side of [-1, 1]) {
      const x = side * (SITE.width / 2 + 0.1);
      const sideOpen = open && side < 0, posts = sideOpen ? divePosts : POSTS;
      if (!sideOpen) geos.push(box({ w: 0.12, h: 0.12, d: GATE - POSTS[0], color: WOOD, offset: { x, y: 0.95, z: (POSTS[0] + GATE) / 2 } }));
      for (const z of posts) geos.push(box({ w: 0.26, h: 1.3, d: 0.26, color: WOOD, offset: { x, y: 0.5, z } }));
      if (sideOpen) {
        for (const [from, to] of [[posts[0], diveSpans[0]], [diveSpans[1], GATE]]) {
          geos.push(box({ w: 0.12, h: 0.12, d: to - from, color: WOOD, offset: { x, y: 0.95, z: (from + to) / 2 } }));
        }
        geos.push(box({ w: DIVE.length + 0.12, h: 0.18, d: DIVE.half * 2, color: WOOD,
          offset: { x: -SITE.width / 2 - DIVE.length / 2, y: -0.02, z: DIVE.z } }));
        for (const z of diveSpans) geos.push(
          box({ w: DIVE.railLength, h: 0.12, d: 0.12, color: WOOD, offset: { x: x - DIVE.railLength / 2, y: 0.95, z } }),
          box({ w: 0.26, h: 1.3, d: 0.26, color: WOOD, offset: { x: x - DIVE.railLength, y: 0.5, z } }));
      }
      geos.push(box({ w: 0.36, h: 3.95, d: 0.36, color: WOOD, offset: { x: side * (SITE.width / 2 + 0.18), y: 1.7, z: GATE } }));
    }
    geos.push(box({ w: SITE.width + 0.9, h: 0.3, d: 0.3, color: WOOD, offset: { y: 3.8, z: GATE } }));
    return merge(...geos);
  };
  // Drawn as the island's cartoon crossings are: bevelled planks on two stringers, chunky posts with Bitcoin-orange
  // caps, thick sagging rope rails and a lantern gateway on the shore, as tall as the Mempool bridge's gateway.
  const bridgeMesh = (open) => {
    const geo = { verts: [], faces: [], lines: [], smooth: true, normals: [] }, w = SITE.width, length = DECK_END - DECK;
    const count = Math.round(length / 0.46), pitch = length / count, rope = BL.math.hexToRgb("#d2ab62");
    for (let i = 0; i < count; i++) flatInto(geo, bevelBox({ w, h: 0.18, d: pitch + 0.02, color: i % 3 === 0 ? PLANK : WOOD, bevel: 0.04, offset: { y: -0.02, z: DECK + (i + 0.5) * pitch } }));
    const yAt = (t) => 1.02 - 0.12 * 4 * t * (1 - t);
    const ropeSpan = (ax, az, bx, bz) => {
      for (let k = 1; k <= 6; k++) {
        const a = (k - 1) / 6, b = k / 6;
        limb(geo, ax + (bx - ax) * a, yAt(a), az + (bz - az) * a, ax + (bx - ax) * b, yAt(b), az + (bz - az) * b, 0.055, 0.055, 6, rope);
      }
    };
    const postAt = (x, z) => flatInto(geo,
      bevelBox({ w: 0.26, h: 1.3, d: 0.26, color: POST, offset: { x, y: 0.5, z } }),
      bevelBox({ w: 0.34, h: 0.14, d: 0.34, color: ORANGE, offset: { x, y: 1.2, z } }));
    for (const side of [-1, 1]) {
      const x = side * (w / 2 + 0.1), posts = open && side < 0 ? divePosts : POSTS, stops = [...posts, GATE];
      flatInto(geo, bevelBox({ w: 0.22, h: 0.22, d: length, color: POST, offset: { x: side * (w / 2 - 0.2), y: -0.25, z: DECK + length / 2 } }));
      for (const z of posts) postAt(x, z);
      for (let i = 0; i + 1 < stops.length; i++) {
        if (!railGap(open, side, stops[i], stops[i + 1])) ropeSpan(x, stops[i], x, stops[i + 1]);
      }
      if (open && side < 0) {
        const lip = -w / 2 - DIVE.length, railEnd = x - DIVE.railLength;
        // Fixed non-slip deck and a contrasting takeoff edge, not a springboard. Nothing crosses the mouth.
        flatInto(geo,
          bevelBox({ w: DIVE.length, h: 0.18, d: DIVE.half * 2, bevel: 0.04, color: "#617e83", offset: { x: lip + DIVE.length / 2, y: -0.02, z: DIVE.z } }),
          bevelBox({ w: 0.15, h: 0.04, d: DIVE.half * 2 - 0.08, bevel: 0.012, color: "#e7f3ed", offset: { x: lip + 0.1, y: 0.068, z: DIVE.z } }));
        for (let i = 1; i <= 8; i++) flatInto(geo, bevelBox({ w: 0.033, h: 0.02, d: DIVE.half * 2 - 0.16, bevel: 0.006,
          color: i % 2 ? "#759294" : "#859fa0", offset: { x: lip + i * 0.44, y: 0.068, z: DIVE.z } }));
        for (const z of diveSpans) {
          postAt(railEnd, z); ropeSpan(x, z, railEnd, z);
          flatInto(geo, bevelBox({ w: DIVE.length - 0.16, h: 0.25, d: 0.16, bevel: 0.032, color: POST, offset: { x: lip + DIVE.length / 2, y: -0.21, z: z + Math.sign(DIVE.z - z) * 0.14 } }));
          limb(geo, -w / 2 + 0.12, -1.62, z, railEnd - 0.56, -0.24, z, 0.10, 0.12, 4, BL.math.hexToRgb(POST));
        }
      }
      padNormals(geo);
      flatInto(geo,
        bevelBox({ w: 0.36, h: 3.95, d: 0.36, color: POST, offset: { x: side * (w / 2 + 0.18), y: 1.7, z: GATE } }),
        bevelBox({ w: 0.46, h: 0.2, d: 0.46, color: ORANGE, offset: { x: side * (w / 2 + 0.18), y: 3.68, z: GATE } }));
    }
    flatInto(geo,
      bevelBox({ w: w + 0.9, h: 0.3, d: 0.3, color: PLANK, offset: { y: 3.8, z: GATE } }),
      bevelBox({ w: 0.3, h: 0.08, d: 0.3, color: "#3b2a1c", offset: { y: 3.61, z: GATE } }),
      bevelBox({ w: 0.26, h: 0.3, d: 0.26, color: "#ffb347", emissive: 1, bevel: 0.05, offset: { y: 3.41, z: GATE } }),
      bevelBox({ w: 0.3, h: 0.06, d: 0.3, color: "#3b2a1c", offset: { y: 3.24, z: GATE } }));
    geo.normals = Float32Array.from(geo.normals);
    geo.collisionGeometry = bridgeShell(open);
    return geo;
  };
  const bridge = cached(() => bridgeMesh(false)), diveBridge = cached(() => bridgeMesh(true));
  // Behind the doors, in the ball's frame: a short dim passage from the doorway (MOUTH) to a curtain of hanging strips
  // (CURTAIN), and past it a closed pocket where a traveler stands hidden (PARK) while their room loads, and where one
  // coming back out appears. WAIT is where a traveler stands on the bridge before the doors part, square to them.
  const PASSAGE = { halfW: 2.5, top: 4.78, mouth: 12.3, curtain: 9.4, back: 7.6, floor: 0.04 };
  const SPOTS = { WAIT: { x: 0, z: 14.4 }, PARK: { x: 0, z: 8.4 }, THRESHOLD: 12.65, KEYPAD: { x: 2.72, y: 1.42, z: 13.13 }, KEYPAD_REACH: 2.4 };
  const DARK = "#141416", DARKER = "#0b0b0c";
  const facing = (geo, pts, color, emissive, normal) => {
    const base = geo.verts.length / 3;
    let nx = 0, ny = 0, nz = 0;
    for (let k = 0; k < 4; k++) {
      const p = pts[k], q = pts[(k + 1) % 4];
      geo.verts.push(p[0], p[1], p[2]);
      nx += (p[1] - q[1]) * (p[2] + q[2]); ny += (p[2] - q[2]) * (p[0] + q[0]); nz += (p[0] - q[0]) * (p[1] + q[1]);
    }
    const i = [base, base + 1, base + 2, base + 3];
    geo.faces.push({ i: nx * normal[0] + ny * normal[1] + nz * normal[2] < 0 ? i.reverse() : i, color: BL.math.hexToRgb(color), emissive });
  };
  // The passage as drawn; its collision is the whole closed ball, the old floor inside it and the passage's own
  // closed slabs, so nothing walks into the ball's hollow and the guided traveler has a floor and walls.
  const passage = cached(() => {
    const geo = { verts: [], faces: [], lines: [] }, { halfW: W, top: T, mouth: M, curtain: C, back: B, floor: F } = PASSAGE;
    facing(geo, [[-W, F, B], [W, F, B], [W, F, M], [-W, F, M]], DARK, 0, [0, 1, 0]);
    facing(geo, [[-W, T, B], [W, T, B], [W, T, M], [-W, T, M]], DARKER, 0, [0, -1, 0]);
    for (const side of [-1, 1]) facing(geo, [[side * W, F, B], [side * W, F, M], [side * W, T, M], [side * W, T, B]], DARK, 0, [-side, 0, 0]);
    facing(geo, [[-W, F, B], [W, F, B], [W, T, B], [-W, T, B]], DARKER, 0, [0, 0, 1]);
    const strips = 14;
    for (let i = 0; i < strips; i++) {
      const x0 = -W + 2 * W * i / strips, x1 = x0 + 2 * W / strips;
      facing(geo, [[x0, F, C], [x1, F, C], [x1, T, C], [x0, T, C]], i & 1 ? DARKER : "#19191c", 0, [0, 0, 1]);
    }
    const slab = (w, h, d, x, y, z) => box({ w, h, d, color: DARK, offset: { x, y, z } });
    const length = M + 0.3 - B, middle = (M + 0.3 + B) / 2;
    geo.collisionGeometry = packed(merge(hull(), ground(),
      slab(2 * W, 0.34, length, 0, F - 0.17, middle), slab(2 * W, 0.22, length, 0, T + 0.11, middle),
      ...[-1, 1].map((side) => slab(0.2, T, length, side * (W + 0.1), T / 2, middle)), slab(2 * W + 0.4, T, 0.2, 0, T / 2, B - 0.1)));
    return geo;
  });
  // A dim amber line along each foot of the passage, so it reads as a way in and not a hole.
  const passageGlow = cached(() => {
    const geo = { verts: [], faces: [], lines: [], castShadow: false }, { halfW: W, mouth: M, curtain: C, floor: F } = PASSAGE;
    for (const side of [-1, 1]) facing(geo, [[side * (W - 0.12) - 0.025, F + 0.004, C], [side * (W - 0.12) + 0.025, F + 0.004, C], [side * (W - 0.12) + 0.025, F + 0.004, M], [side * (W - 0.12) - 0.025, F + 0.004, M]], "#9c5a12", 0.55, [0, 1, 0]);
    return geo;
  });
  // A door leaf on the ball's surface, `side` -1 (to the left of the seam, seen from the bridge) or 1: dark orange
  // under the pattern its strips paint on it, charcoal toward the passage, and a dark line on its leading edge, the
  // seam. It slides by turning about the ball's vertical axis, into the gap between the skins.
  const LEAF_R = SHELL_R - 0.07;
  const leaf = (side) => {
    const geo = { verts: [], faces: [], lines: [] }, cols = 6, rows = 10;
    const at = (lon, y, r = LEAF_R) => { const ring = Math.sqrt(r * r - (y - SHELL_CY) ** 2); return [ring * Math.sin(lon), y, ring * Math.cos(lon)]; };
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const a0 = side * DOOR_HALF_ANGLE * i / cols, a1 = side * DOOR_HALF_ANGLE * (i + 1) / cols, y0 = DOOR_TOP * j / rows, y1 = DOOR_TOP * (j + 1) / rows;
      const m = (a0 + a1) / 2, out = [Math.sin(m), 0, Math.cos(m)];
      facing(geo, [at(a0, y0), at(a1, y0), at(a1, y1), at(a0, y1)], "#c7680d", 0.3, out);
      facing(geo, [at(a0, y0, LEAF_R - 0.03), at(a1, y0, LEAF_R - 0.03), at(a1, y1, LEAF_R - 0.03), at(a0, y1, LEAF_R - 0.03)], "#1b1b1e", 0, [-out[0], 0, -out[2]]);
    }
    // The seam stands over everything painted on the doors, the ₿ included, so the crack shows through it as it passes.
    const e = 0.003 * side, r = SYMBOL_RADIUS + 0.02;
    for (let j = 0; j < rows; j++) {
      const y0 = DOOR_TOP * j / rows, y1 = DOOR_TOP * (j + 1) / rows;
      facing(geo, [at(0, y0, r), at(e, y0, r), at(e, y1, r), at(0, y1, r)], "#2a1606", 0, [0, 0, 1]);
    }
    return geo;
  };
  const leaves = [leaf(-1), leaf(1)];
  // The doorway's plug: a closed box across it that no walker crosses; drawn only as a sill sunk into the deck.
  const plug = cached(() => {
    const geo = box({ w: 4.9, h: 0.04, d: 0.5, color: "#3b2a1c", offset: { y: -0.04, z: SPOTS.THRESHOLD } });
    geo.collisionGeometry = box({ w: 5.2, h: DOOR_TOP, d: 0.55, color: "#3b2a1c", offset: { y: DOOR_TOP / 2, z: SPOTS.THRESHOLD } });
    return geo;
  });
  // The keypad flat against the right-hand post: an iron plate, a dim display, 1–9 in a 3 by 3 grid with each number
  // picked out in the signs' pixels, and Back, 0 and Enter under them. Each button stays a separate node so the island
  // can pick the real control. `KEYS` is where each number sits on it.
  const KEY_PITCH = 0.105, KEYS = Array.from({ length: 9 }, (_, i) => ({ x: (i % 3 - 1) * KEY_PITCH, y: 0.1 - Math.floor(i / 3) * KEY_PITCH }));
  const keypad = cached(() => {
    const parts = [
      box({ w: 0.44, h: 0.7, d: 0.05, color: "#2a2420" }),
      box({ w: 0.39, h: 0.09, d: 0.012, color: "#1a120a", emissive: 0.35, offset: { y: 0.25, z: 0.03 } }),
      ...[[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([x, y]) => box({ w: 0.03, h: 0.03, d: 0.012, color: "#8a7a6a", offset: { x: x * 0.19, y: y * 0.32, z: 0.03 } }))
    ];
    return merge(...parts);
  });
  const keyLabel = (text, pixel, color, emissive, front = 0.0115) => {
    const geo = { verts: [], faces: [], lines: [], castShadow: false }, glyphs = BL.hubModels.SIGN_GLYPHS;
    const cells = text.length * 3 + Math.max(0, text.length - 1), left = -cells * pixel / 2;
    for (let i = 0; i < text.length; i++) {
      const glyph = glyphs[text[i]];
      if (!glyph) continue;
      const sx = 3 / glyph[0].length;
      for (let r = 0; r < glyph.length; r++) for (let c = 0; c < glyph[r].length; c++) {
        if (glyph[r][c] !== "1") continue;
        const x = left + (i * 4 + c * sx) * pixel, y = (2 - r - 0.5) * pixel, z = front;
        facing(geo, [[x, y, z], [x + pixel * sx, y, z], [x + pixel * sx, y + pixel, z], [x, y + pixel, z]], color, emissive, [0, 0, 1]);
      }
    }
    return geo;
  };
  // Canvas sorts the cap and its print together. Otherwise the tilt down to the keypad hides rows of pixels.
  const printedKey = (cap, print) => {
    for (const f of cap.faces) f.layer = 0;
    for (const f of print.faces) f.layer = 1;
    return merge(cap, print);
  };
  const keyFace = (w, h, text, pixel, color, ink, emissive = 0) => printedKey(
    box({ w, h, d: 0.02, color, emissive }), keyLabel(text, pixel, ink, emissive ? 0.75 : 0.45)
  );
  const DIGIT_KEYS = Array.from({ length: 9 }, (_, i) => keyFace(0.085, 0.085, String(i + 1), 0.011, "#3a3430", "#f2d39a"));
  const LIT_DIGIT_KEYS = Array.from({ length: 9 }, (_, i) => keyFace(0.09, 0.09, String(i + 1), 0.011, "#f7931a", "#17110a", 1));
  // A number with no room behind it, greyed out: a key that does nothing.
  const DIM_DIGIT_KEYS = Array.from({ length: 9 }, (_, i) => keyFace(0.085, 0.085, String(i + 1), 0.011, "#221e1b", "#4e463e"));
  const BACK_KEY = keyFace(0.12, 0.07, "BACK", 0.0066, "#4a3a30", "#f2d39a");
  const ENTER_KEY = keyFace(0.12, 0.07, "ENTER", 0.0055, "#5a4022", "#f2d39a");
  const READY_ENTER_KEY = keyFace(0.125, 0.075, "ENTER", 0.0055, "#ffbd53", "#17110a", 1);
  // The same key on the lock inside a room: plain, then ready.
  const ACT_KEYS = { LOCK: [keyFace(0.12, 0.07, "LOCK", 0.0066, "#5a4022", "#f2d39a"), keyFace(0.125, 0.075, "LOCK", 0.0066, "#ffbd53", "#17110a", 1)],
    UNLOCK: [keyFace(0.12, 0.07, "UNLOCK", 0.0046, "#5a4022", "#f2d39a"), keyFace(0.125, 0.075, "UNLOCK", 0.0046, "#ffbd53", "#17110a", 1)] };
  const ZERO_KEY = keyFace(0.085, 0.07, "0", 0.0105, "#3a3430", "#f2d39a");
  const LIT_ZERO_KEY = keyFace(0.09, 0.075, "0", 0.0105, "#f7931a", "#17110a", 1);
  const DIM_ZERO_KEY = keyFace(0.085, 0.07, "0", 0.0105, "#221e1b", "#4e463e");
  // A number over which a locked room's padlock hangs.
  const PADLOCK = [".###.", "#...#", "#...#", "#####", "##.##", "#####"];
  const LOCKED_KEY = printedKey(box({ w: 0.085, h: 0.085, d: 0.02, color: "#5a1c14", emissive: 0.35 }), (() => {
    const geo = { verts: [], faces: [], lines: [], castShadow: false }, pixel = 0.011, z = 0.0115;
    PADLOCK.forEach((row, r) => { for (let c = 0; c < row.length; c++) if (row[c] === "#") {
      const x = (c - 2.5) * pixel, y = (2 - r) * pixel;
      facing(geo, [[x, y, z], [x + pixel, y, z], [x + pixel, y + pixel, z], [x, y + pixel, z]], "#ffbd53", 0.9, [0, 0, 1]);
    } });
    return geo;
  })());
  // The keypad's small window: one canvas in the signs' five-row pixels. Words that fit stand centred; longer ones run
  // across it and round again a canvas pixel at a time (a quarter of a cell), repainted only when they have moved one,
  // so they glide rather than step; each time round they start `lead` cells in from the left edge, so the first letter
  // stays in view a moment before it runs off.
  const WINDOW = { w: 0.39, h: 0.09, width: 140, height: 32, dot: 4, top: 6, speed: 14, gap: 10, lead: 6 };
  // One hidden digit of a PIN.
  const WINDOW_DOT = ["000", "111", "111", "111", "000"];
  const windowRig = () => {
    const canvas = document.createElement("canvas");
    canvas.width = WINDOW.width; canvas.height = WINDOW.height;
    const ctx = canvas.getContext("2d"), glyphs = BL.hubModels.SIGN_GLYPHS, cells = WINDOW.width / WINDOW.dot, W = WINDOW.w / 2, H = WINDOW.h / 2;
    const geometry = { verts: [-W, -H, 0, W, -H, 0, W, H, 0, -W, H, 0], faces: [{ i: [0, 1, 2, 3], color: [255, 255, 255], emissive: 0.9 }], lines: [], castShadow: false };
    geometry.imageSurface = { canvas, version: 0, rect: [-W, -H, WINDOW.w, WINDOW.h], background: [26, 18, 10] };
    let words = "", ink = "#f7931a", wide = 0, clock = 0, drawn = -1;
    const draw = (x) => {
      let cursor = x;
      for (let i = 0; i < words.length; i++) {
        const glyph = words[i] === "*" ? WINDOW_DOT : glyphs[words[i]];
        if (!glyph) { cursor += 4; continue; }
        for (let r = 0; r < glyph.length; r++) for (let c = 0; c < glyph[r].length; c++) if (glyph[r][c] === "1") ctx.fillRect(Math.round((cursor + c) * WINDOW.dot), WINDOW.top + r * WINDOW.dot, WINDOW.dot, WINDOW.dot);
        cursor += glyph[0].length + 1;
      }
    };
    const paint = (offset) => {
      drawn = offset;
      ctx.fillStyle = "#1a120a"; ctx.fillRect(0, 0, WINDOW.width, WINDOW.height);
      ctx.fillStyle = ink;
      if (wide <= cells) draw(Math.floor((cells - wide) / 2));
      else { draw(1 + WINDOW.lead - offset); draw(1 + WINDOW.lead - offset + wide + WINDOW.gap); }
      geometry.imageSurface.version++;
    };
    const say = (text, color = "#f7931a") => {
      if (text === words && color === ink) return;
      words = text; ink = color; clock = 0;
      wide = text.length ? -1 : 0;
      for (const ch of text) {
        const glyph = ch === "*" ? WINDOW_DOT : glyphs[ch];
        wide += glyph ? glyph[0].length + 1 : 4;
      }
      paint(0);
    };
    const tick = (dt) => {
      if (wide <= cells) return;
      clock += dt;
      const offset = Math.floor(clock * WINDOW.speed * WINDOW.dot) % ((wide + WINDOW.gap) * WINDOW.dot) / WINDOW.dot;
      if (offset !== drawn) paint(offset);
    };
    paint(0);
    return { geometry, say, tick };
  };
  // A keypad as a set of nodes, unplaced: the doorway's outside and the lock inside the Conference Room. 1–9, Back, 0 and Enter
  // are each a node the scene can pick; `choose` lights a number, `lock` hangs a padlock over one, `say` writes the window.
  // The numbers in `dim` (the doorway's empty rooms) are greyed out, a dim key's `dim` saying so to the scene, except
  // while the keypad takes a PIN (`pinMode`), whose digits are any of 0–9.
  const padRig = (dim = []) => {
    const pad = createNode({ geometry: keypad(), sightHidden: true });
    const keys = KEYS.map((key, i) => ({ key: String(i + 1), dim: dim.includes(i + 1), node: createNode({ geometry: dim.includes(i + 1) ? DIM_DIGIT_KEYS[i] : DIGIT_KEYS[i], position: { x: key.x, y: key.y, z: 0.033 }, sightHidden: true }) }));
    const back = { key: "back", node: createNode({ geometry: BACK_KEY, position: { x: -0.1125, y: -0.235, z: 0.033 }, sightHidden: true }) };
    const zero = { key: "0", dim: dim.includes(0), node: createNode({ geometry: dim.includes(0) ? DIM_ZERO_KEY : ZERO_KEY, position: { x: 0, y: -0.235, z: 0.033 }, sightHidden: true }) };
    const enter = { key: "enter", node: createNode({ geometry: ENTER_KEY, position: { x: 0.1125, y: -0.235, z: 0.033 }, sightHidden: true }) };
    const display = windowRig();
    const readout = createNode({ geometry: display.geometry, position: { x: 0, y: 0.25, z: 0.0365 }, visible: false, sightHidden: true });
    readout.room = -1;
    addChild(pad, readout, ...keys.map(key => key.node), back.node, zero.node, enter.node);
    const say = (text, ink) => { display.say(text, ink); readout.visible = !!text; };
    const locked = new Uint8Array(10);
    // A key lit (0–9), or none (-1); the selected number and ready Enter label turn black against amber.
    let selected = -1, pin = false;
    const keyOf = (digit) => digit === 0 ? zero : keys[digit - 1];
    const cap = (digit) => keyOf(digit).dim && !pin ? (digit ? DIM_DIGIT_KEYS[digit - 1] : DIM_ZERO_KEY) : digit === selected ? (digit ? LIT_DIGIT_KEYS[digit - 1] : LIT_ZERO_KEY) : locked[digit] ? LOCKED_KEY : digit ? DIGIT_KEYS[digit - 1] : ZERO_KEY;
    const choose = (digit) => {
      const was = selected;
      selected = Number.isInteger(digit) && digit >= 0 && digit <= 9 && !keyOf(digit).dim ? digit : -1;
      if (was >= 0) keyOf(was).node.geometry = cap(was);
      if (selected >= 0) keyOf(selected).node.geometry = cap(selected);
      enter.node.geometry = selected >= 0 ? READY_ENTER_KEY : ENTER_KEY;
      readout.room = selected;
    };
    const lock = (digit, on) => {
      locked[digit] = on ? 1 : 0;
      keyOf(digit).node.geometry = cap(digit);
    };
    // What the Enter key reads on the room's lock, and whether it is ready to press.
    const actAs = (word, ready) => { enter.node.geometry = ACT_KEYS[word][ready ? 1 : 0]; };
    const pinMode = (on) => {
      if (pin === !!on) return;
      pin = !!on;
      for (let digit = 0; digit <= 9; digit++) if (keyOf(digit).dim) keyOf(digit).node.geometry = cap(digit);
    };
    return { pad, keys: [...keys, zero, back, enter], readout, say, tick: display.tick, choose, lock, actAs, pinMode };
  };
  // Under the doorway's keypad, on a plate of its own, the DIRECTORY button, which opens the room directory.
  const DIRECTORY_KEY = keyFace(0.3, 0.07, "DIRECTORY", 0.0066, "#5a4022", "#f2d39a");
  const DIRECTORY_PLATE = { h: 0.11, gap: 0.015 };
  const directoryPlate = cached(() => merge(
    box({ w: 0.44, h: DIRECTORY_PLATE.h, d: 0.05, color: "#2a2420" }),
    ...[-1, 1].map((x) => box({ w: 0.03, h: 0.03, d: 0.012, color: "#8a7a6a", offset: { x: x * 0.19, y: -0.025, z: 0.03 } }))
  ));
  // The room directory the button opens, in the shared board dialog: every number on the keypad and the room it
  // opens, in the keypad window's pixels on the same dark glass, the chosen room's row lit like its key,
  // a locked room's padlocked and an empty number's greyed out. One canvas, repainted only when the choice or a lock changes.
  // A tap on a row or a number key chooses that room as the keypad's number does, and on the room already chosen
  // clears the choice, through `onChoose`, which the doorway sets ("close" when the directory should go, as for a
  // PIN); `canChoose` says whether it would take one now (wherever a click on the keypad would, and never while the
  // keypad asks for a PIN, which `asking` says).
  const DIRECTORY = { dot: 4, margin: 3, gap: 2, pitch: 7, title: "ROOM DIRECTORY" };
  const DIRECTORY_LOCK = ["010", "101", "111", "111", "111"];
  const directoryBoard = () => {
    const D = DIRECTORY, glyphs = BL.hubModels.SIGN_GLYPHS, rooms = BL.timechainRooms.ROOMS;
    const names = rooms.map((room) => room.name.replace(/^The /, "").toUpperCase());
    const wide = (text) => {
      let cells = -1;
      for (const ch of text) cells += glyphs[ch] ? glyphs[ch][0].length + 1 : 4;
      return cells;
    };
    const nameAt = D.margin + 3 + D.gap, lockAt = nameAt + Math.max(...names.map(wide)) + D.gap;
    const cols = lockAt + 3 + D.margin, top = D.margin + 5 + D.gap + 1 + D.gap + 1;
    const rows = top + rooms.length * D.pitch - 2 + D.margin;
    const canvas = document.createElement("canvas");
    canvas.width = cols * D.dot; canvas.height = rows * D.dot;
    const ctx = canvas.getContext("2d");
    const text = (words, x, y, ink) => {
      ctx.fillStyle = ink;
      let cursor = x;
      for (let i = 0; i < words.length; i++) {
        const glyph = words[i] === "#" ? DIRECTORY_LOCK : glyphs[words[i]];
        if (!glyph) { cursor += 4; continue; }
        for (let r = 0; r < 5; r++) for (let c = 0; c < glyph[r].length; c++) if (glyph[r][c] === "1") ctx.fillRect((cursor + c) * D.dot, (y + r) * D.dot, D.dot, D.dot);
        cursor += glyph[0].length + 1;
      }
    };
    let chosen = -1;
    const locked = new Uint8Array(rooms.length);
    const board = {
      title: "Room Directory", help: "Choose a room here. Press Enter on the keypad for 0–8 or solve the supply clue for 9.", canvas, count: 1, index: 0, version: 0,
      onChoose: null, canChoose: null, asking: null,
      get pickable() { return !!(board.canChoose && board.canChoose()); },
      get caption() {
        if (chosen === 9 && board.asking && board.asking()) return "Room 9 · Enter the first four digits of 21,000,000 BTC";
        if (board.asking && board.asking()) return `Room ${chosen} is locked · enter its PIN on the keypad`;
        return chosen >= 0 ? `Room ${chosen} selected · press Enter on the keypad` : board.pickable ? "Tap a room or press its number" : "Walk onto the bridge up to the doors to choose";
      },
      get note() { return chosen >= 0 ? rooms[chosen].tag : ""; },
      go() {},
      // A point on the canvas, in its pixels: the row under it, each row's band running to the next's.
      pick(x, y) {
        const id = Math.floor((Math.floor(y / D.dot) - top + 1) / D.pitch);
        return id >= 0 && id < rooms.length && !rooms[id].empty && board.pickable ? board.onChoose(id) : null;
      },
      key(k) {
        if (!/^[0-9]$/.test(k)) return false;
        return !rooms[Number(k)].empty && board.pickable && board.onChoose(Number(k)) || true;
      }
    };
    const paint = () => {
      ctx.fillStyle = "#151917"; ctx.fillRect(0, 0, canvas.width, canvas.height);
      text(D.title, Math.floor((cols - wide(D.title)) / 2), D.margin, "#f7931a");
      ctx.fillStyle = "#46504c"; ctx.fillRect(D.margin * D.dot, (D.margin + 5 + D.gap) * D.dot, (cols - 2 * D.margin) * D.dot, D.dot);
      for (let id = 0; id < rooms.length; id++) {
        const y = top + id * D.pitch, lit = id === chosen, dim = rooms[id].empty;
        if (lit || id % 2 === 0) {
          ctx.fillStyle = lit ? "#ffba61" : "#202522";
          ctx.fillRect((D.margin - 1) * D.dot, (y - 1) * D.dot, (cols - 2 * D.margin + 2) * D.dot, D.pitch * D.dot);
        }
        text(String(id), D.margin, y, lit ? "#17110a" : dim ? "#858d87" : "#ffba61");
        text(names[id], nameAt, y, lit ? "#17110a" : dim ? "#858d87" : "#f3efe4");
        if (locked[id]) text("#", lockAt, y, lit ? "#17110a" : "#ffbd53");
      }
      board.version++;
    };
    paint();
    board.choose = (room) => { const next = room >= 0 && room < rooms.length && !rooms[room].empty ? room : -1; if (next !== chosen) { chosen = next; paint(); } };
    board.lock = (room, on) => { if (locked[room] !== (on ? 1 : 0)) { locked[room] = on ? 1 : 0; paint(); } };
    return board;
  };
  const build = (island, highDive = false) => {
    const start = BL.terrain.TIMECHAIN.to, bridgeZ = BRIDGE_Z, radius = start + SITE.span + bridgeZ;
    const place = { x: DIR.x * radius, y: island.surfaceAt(DIR.x * start, DIR.z * start) + 0.02, z: DIR.z * radius, ry: -SITE.bearing, rim: start, bridgeZ, bridgeMidZ: bridgeZ + (DECK + DECK_END) / 2, diveZ: bridgeZ + DIVE.z, approachFrom: BL.terrain.TIMECHAIN.from };
    const node = createNode({ position: { x: place.x, y: place.y, z: place.z }, rotation: { x: 0, y: place.ry, z: 0 } });
    const { caps, bandRows, symbolRows } = shell();
    const shellNode = createNode({ geometry: passage() });
    const outer = createNode({ sightHidden: true });
    const screen = caps.map(geometry => createNode({ geometry }));
    const logo = createNode();
    screen.push(logo);
    addChild(outer, ...screen.slice(0, LUNES));
    const batches = [], logoBatches = [];
    for (const band of bandRows) {
      const batch = rotatingBatch(band.geometry, band.angles, place, screen[band.lune], true, band.halfWidth);
      batches.push(batch); addChild(outer, batch.node);
    }
    for (const part of symbolRows) {
      const angles = [];
      for (const bearing of SYMBOL_BEARINGS) for (let col = 0; col < BITCOIN[part.row].length; col++) {
        if (BITCOIN[part.row][col] !== "1") continue;
        for (let slice = 0; slice < SYMBOL_SLICES; slice++) angles.push(bearing + (col - 5 + (slice - (SYMBOL_SLICES - 1) / 2) / SYMBOL_SLICES) * SYMBOL_CELL);
      }
      const batch = rotatingBatch(part.geometry, angles, place, logo, part.mask, part.halfWidth);
      batches.push(batch); logoBatches.push(batch); addChild(outer, batch.node);
    }
    // The doors and the keypad move or light up, so they stay out of the outline registry, as the turning screen does.
    const doors = leaves.map((geometry) => createNode({ geometry, sightHidden: true }));
    let spin = 0, slide = 0;
    const turn = (angle) => {
      spin = angle;
      outer.rotation.y = angle;
      const c = Math.cos(angle), s = Math.sin(angle), sc = Math.cos(slide), ss = Math.sin(slide);
      for (let i = 0; i < batches.length; i++) turnBatch(batches[i], angle, c, s, slide, sc, ss);
    };
    // How far the doors stand open, 0 to 1; they and the pattern on them move together.
    const setDoors = (open) => {
      const next = Math.max(0, Math.min(1, open)) * DOOR_HALF_ANGLE;
      if (next === slide) return;
      slide = next;
      doors[0].rotation.y = -slide;
      doors[1].rotation.y = slide;
      turn(spin);
    };
    turn(0);
    const entrance = createNode({ geometry: portal(), position: { x: 0, y: 0, z: 12.65 } });
    addChild(entrance, createNode({ position: { x: 0, y: 5.6, z: 0 }, geometry: BL.hubModels.caveSign("TIMECHAIN SPHERE") }));
    const bridgeNode = createNode({ position: { x: 0, y: 0, z: bridgeZ }, geometry: highDive ? diveBridge() : bridge() });
    const plugNode = createNode({ geometry: plug(), sightHidden: true });
    const K = SPOTS.KEYPAD, rig = padRig(BL.timechainRooms.ROOMS.filter((room) => room.empty).map((room) => room.id)), pad = rig.pad;
    pad.position.x = K.x; pad.position.y = K.y; pad.position.z = K.z;
    const directory = directoryBoard(), plateY = -0.35 - DIRECTORY_PLATE.gap - DIRECTORY_PLATE.h / 2;
    const directoryKey = createNode({ geometry: DIRECTORY_KEY, position: { x: 0, y: plateY, z: 0.033 }, sightHidden: true });
    addChild(pad, createNode({ geometry: directoryPlate(), position: { x: 0, y: plateY, z: 0 }, sightHidden: true }), directoryKey);
    // The traveler's look into their room hangs here, just in front of the curtain, on their page alone.
    const picture = createNode({ position: { x: 0, y: PASSAGE.floor, z: PASSAGE.curtain + 0.03 }, sightHidden: true });
    const glow = createNode({ geometry: passageGlow(), sightHidden: true });
    addChild(node, shellNode, glow, outer, entrance, bridgeNode, ...doors, plugNode, pad, picture);
    // From the hollow, show just the reverse of the painted ball. The entrance belongs to a view outside or in
    // its passage. Camera-only hiding leaves the closed collision shell and the crossing's floor in place.
    const entryNodes = [shellNode, glow, entrance, bridgeNode, ...doors, plugNode, pad, picture];
    const cos = Math.cos(place.ry), sin = Math.sin(place.ry);
    const view = (eye) => {
      const dx = eye.x - place.x, y = eye.y - place.y, dz = eye.z - place.z;
      const x = dx * cos - dz * sin, z = dx * sin + dz * cos;
      const inside = dx * dx + (y - SHELL_CY) ** 2 + dz * dz < SHELL_R * SHELL_R;
      const passage = Math.abs(x) <= PASSAGE.halfW && y >= PASSAGE.floor && y <= PASSAGE.top && z >= PASSAGE.back;
      for (const part of entryNodes) part.cameraHidden = inside && !passage;
      // Canvas 2D sorts whole faces: pull the inner marks ahead of the larger tiles beneath them.
      for (const batch of logoBatches) batch.node.depthBias = inside ? -1.2 : 0;
    };
    return { node, shell: shellNode, outer, turn, setDoors, view, screen, logoBatches, entrance, bridge: bridgeNode, doors, plug: plugNode, keypad: pad, keys: rig.keys, readout: rig.readout, say: rig.say, tick: rig.tick,
      choose: (room) => { rig.choose(room); directory.choose(room); }, lock: (room, on) => { rig.lock(room, on); directory.lock(room, on); }, pinMode: rig.pinMode, directory, directoryKey, picture, place };
  };
  // A centred line for the countdown and the landing. Move copies, since the bull shares the originals.
  const goldLine = (text, size, y, outline = false) => {
    const parts = [];
    for (let i = 0; i < text.length; i++) if (text[i] !== " ") {
      parts.push(BL.models.moved(merge(quoteGlyph("flat", text[i], outline)), i - (text.length - 1) / 2, 0, 0));
    }
    return createNode({ geometry: BL.models.noShadow(merge(...parts)), position: { x: size / 12, y, z: 0 },
      scale: { x: size, y: size, z: size }, sightHidden: true });
  };
  // The doorway's +z points at the pile. Hang the letters on that fixed frame until the block takes over.
  const countdown = (site, midnight) => {
    const size = 1.9, head = size * 0.6, spacing = 3.4 * size, y = SHELL_CY + SHELL_R + 1.4, z = 7;
    const board = createNode({ position: { x: 0, y, z }, visible: false, sightHidden: true });
    addChild(site.node, board);
    // The price font advances six cells, with the first five occupied and one left for tracking.
    const letter = (parent, geometry, x, y, scale) => {
      const n = createNode({ geometry, position: { x: x + scale / 12, y, z: 0 }, scale: { x: scale, y: scale, z: scale } });
      addChild(parent, n);
      return n;
    };
    addChild(board, goldLine("NEW YEAR IN", head, size * 1.4));
    const gold = ch => quoteGlyph("flat", ch);
    const digits = Array.from("0123456789", gold), cells = [];
    const fields = Array.from("DHMS", unit => {
      const field = createNode();
      addChild(board, field);
      cells.push(letter(field, null, -0.85 * size, 0, size), letter(field, null, 0.15 * size, 0, size));
      letter(field, gold(unit), size, (head - size) / 6, head);
      return field;
    });
    const day = fields[0], hundreds = letter(day, null, -1.85 * size, 0, size);
    const pair = (i, value) => {
      cells[i].geometry = digits[Math.floor(value / 10) % 10];
      cells[i + 1].geometry = digits[value % 10];
    };
    // Use the drop's clock during rehearsals too. Remove the board at midnight even if the show failed to load.
    let shown = -1, lift = 0;
    return (drop) => {
      const left = drop ? drop.left : (midnight - Date.now()) / 1000;
      if (left <= 0) {
        BL.scene.removeChild(site.node, board);
        return false;
      }
      // On the last beat before the descent, gather the entire clock up to the block's lower edge.
      const next = drop ? drop.handoff : 0;
      if (next !== lift) {
        lift = next;
        board.scale.x = board.scale.y = board.scale.z = 1 - lift;
        board.position.y = lift ? BL.math.lerp(y, drop.node.position.y - site.place.y, lift) : y;
        board.visible = lift < 1;
      }
      if (lift === 1) return true;
      const seconds = Math.ceil(left);
      if (seconds === shown) return true;
      shown = seconds;
      board.visible = true;
      const days = Math.floor(seconds / 86400);
      day.visible = days > 0;
      hundreds.visible = days >= 100;
      hundreds.geometry = digits[Math.floor(days / 100)];
      const center = day.visible ? 1.5 : 2, shift = hundreds.visible ? size / 2 : 0;
      for (let i = 0; i < fields.length; i++) fields[i].position.x = (i - center) * spacing + shift;
      pair(0, days);
      pair(2, Math.floor(seconds / 3600) % 24);
      pair(4, Math.floor(seconds / 60) % 60);
      pair(6, seconds % 60);
      return true;
    };
  };
  // Most of the time the screen holds its picture; every minute or so it runs a seven-second show on the lunes'
  // `glow` and `highlight`, never the same one twice running, then settles back exactly. Some shows take the logos
  // away (the plain tiles under them light in their place) and bring them back. Every node and geometry is built
  // once with the site, so a show only writes floats and flips visibility. `show(site)` returns the per-frame step;
  // the first step after the wait only picks the show. `step.cue(kind)` starts that show next, as soon as none is
  // running (the doorway's heartbeat, `HEARTBEAT`, while a room takes longer than usual to ready).
  const SHOW_SECONDS = 7, SHOWS = 7, HEARTBEAT = 6;
  // A small integer hash for the sparkle, so a lune's flicker needs no allocation.
  const flicker = (a, b) => {
    let h = Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 7, 0x85ebca6b);
    h = Math.imul(h ^ h >>> 15, 0x2c1b3c6d);
    return ((h ^ h >>> 12) >>> 0) / 4294967296;
  };
  const wrap = (angle) => (angle + 5 * Math.PI) % (2 * Math.PI) - Math.PI;
  const show = (site) => {
    let wait = 20 + Math.random() * 40, t = -1, kind = -1, next = -1;
    const logo = site.screen[LUNES];
    const showLogo = (on) => {
      if (logo.visible === on) return;
      logo.visible = on;
      for (const batch of site.logoBatches) batch.node.visible = on;
    };
    const step = (dt) => {
      if (t < 0) {
        if ((wait -= dt) > 0) return;
        t = 0; kind = next >= 0 ? next : (kind + 1 + Math.floor(Math.random() * (SHOWS - 1))) % SHOWS; next = -1;
        return;
      }
      t = Math.min(SHOW_SECONDS, t + dt);
      const fade = Math.min(1, t * 2, (SHOW_SECONDS - t) * 2), screen = site.screen;
      let logoGlow = Math.floor(t * 3) % 2 ? 2.2 : 0.5, logoOn = true;
      for (let i = 0; i < LUNES; i++) {
        const at = (i + 0.5) / LUNES * 2 * Math.PI - Math.PI;
        let glow, highlight;
        if (kind === 0) {
          // A beam sweeps round twice.
          const off = wrap(at - t * 1.9), beam = Math.exp(-off * off * 3);
          glow = 0.3 + 2.2 * beam; highlight = beam * 0.9;
        } else if (kind === 1) {
          // A marquee chase.
          const on = (i + Math.floor(t * 8)) % 4 === 0;
          glow = on ? 2.4 : 0.35; highlight = on ? 0.7 : 0;
        } else if (kind === 2) {
          // The ball breathes, and the logos fade out at the bottom of each breath.
          const breath = 0.5 - 0.5 * Math.cos(t * 4.5);
          glow = 0.35 + 2 * breath; highlight = breath * 0.6;
          logoOn = breath > 0.25; logoGlow = 0.6 + 1.6 * breath;
        } else if (kind === 3) {
          // Sparkle: lunes flash at random ten times a second, the logos blink out.
          const spark = flicker(i, Math.floor(t * 10)) > 0.7;
          glow = spark ? 2.6 : 0.4; highlight = spark ? 0.8 : 0;
          logoOn = Math.floor(t * 2.5) % 2 === 0;
        } else if (kind === 4) {
          // Twin beams leave the door, meet at the back and come home.
          const reach = Math.PI * (0.5 - 0.5 * Math.cos(t * 1.8)), off = Math.abs(Math.abs(at) - reach), beam = Math.exp(-off * off * 4);
          glow = 0.3 + 2.3 * beam; highlight = beam * 0.8;
        } else if (kind === 5) {
          // Blackout and reveal: the ball goes dark without its logos, lights lune by lune round from the door, and
          // the logos pop back with a flash.
          const lit = Math.max(0, Math.min(1, (t - 1.2 - (at + Math.PI) / (2 * Math.PI) * 3.2) * 3));
          glow = 0.12 + 1.3 * lit; highlight = lit * (1 - Math.min(1, Math.max(0, t - 4.4))) * 0.9;
          logoOn = t > 4.4; logoGlow = t > 4.4 ? 1 + 1.8 * Math.max(0, 5.4 - t) : 1;
        } else {
          // Heartbeat: a double pulse a second, the logos beating with it.
          const beat = t % 1.1, pulse = Math.exp(-((beat - 0.1) ** 2) * 200) + 0.7 * Math.exp(-((beat - 0.35) ** 2) * 200);
          glow = 0.4 + 2.2 * pulse; highlight = pulse * 0.7; logoGlow = 0.8 + 1.8 * pulse;
        }
        screen[i].glow = 1 + (glow - 1) * fade;
        screen[i].highlight = highlight * fade;
      }
      logo.glow = 1 + (logoGlow - 1) * fade;
      showLogo(logoOn || fade < 1);
      if (t >= SHOW_SECONDS) { t = -1; wait = 45 + Math.random() * 60; showLogo(true); }
    };
    step.cue = (want) => {
      if (t >= 0) return;
      next = want;
      wait = 0;
    };
    return step;
  };
  BL.timechainModels = { SITE, BITCOIN, DIR, DIVE, PASSAGE, SPOTS, HEARTBEAT, DIRECTORY_PLATE, build, goldLine, countdown, show, padRig };
})();
