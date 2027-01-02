// ShipWars' own pieces at its dock in Valhodl (scene-keep.js `buildShipWars`): the leaderboard's stand, built of the same baked
// timber, knotwork cloth and burning letters as Old Gunnar's and Aras-Son's halls (keep-stall.js), and its board, which is
// painted here for the stand and for the window a tap opens (keep-shipwars-hud.js `openBoard`).
//
// The stand is in its own frame, its foot's middle at the origin and its face to +z. `parts()` is a list of how each piece
// stands, as keep-stall.js's `parts` is; `far()` is all of it but the board as one plain geometry for a view from off;
// `LAMPS` where its lanterns' light comes from. `board()` is the board: `face`, its geometry standing on its foot at the origin
// (`BOARD`: its size, and `y` and `z` where it hangs), and `paint(b)`, which paints it anew for the leaderboard `b`
// (worker/src/shipwars.js `board`; null for none) and says it in words, a side to each (`says`). `half(f)` is
// side `f`'s half of its picture, a canvas painted for whoever asks. `ship(f)` is side `f`'s match ship as one geometry of light in its own colour, for
// the hologram over the ring it is joined from. And the islands of its arena: `rock(i)`, `held()`, `tower()`, `pole()`, `flag(f)`,
// `block()` (the Genesis Block), `mine()` (a FUD mine), `band(tone)` (a length of
// the light that fills round one as it is taken) and the currents' light, `lane(part)`.
(() => {
  "use strict";
  const BL = window.BL, SW = BL.keepShipWars, STALL = BL.keepStall, KIT = BL.keepLongship.kit, KM = BL.keepModels, L = BL.keepLayout, { picture, pictured } = BL.keepSculpt;
  const { geometry, pushVert, face, box, merge, moved, noShadow, cached } = BL.models;
  const { canvasOf, rgba, line, plait, stamp, skull, specks, ORANGE } = KIT, { mulberry32 } = BL.math, { PI, round } = Math;
  const OAK = "#3a281b", OAK_D = "#241811", GAP = "rgb(20,16,15)", WHITE = [255, 255, 255];
  // Its posts' half spacing, their height and half breadth; and the leaderboard's width and height, m, and px to the metre.
  const POST = { u: 4.3, h: 4.85, half: 0.32 }, BOARD = { w: 7.6, h: 3.3, y: 0.82, z: 0.17, px: 200 };
  const LAMPS = [[-POST.u, 2.7, 0.9], [POST.u, 2.7, 0.9]];

  const parts = cached(() => {
    const P = [], put = (geometry, x, y, z, o) => P.push({ geometry: noShadow(geometry), x, y, z, yaw: 0, ...o }), K = STALL.pieces;
    const post = K.standing("post"), wall = K.standing("wall"), carved = K.standing("beam");
    // Planked before and behind, between two carved posts.
    for (const s of [1, -1]) put(wall, 0, 0.1, s * 0.13, { yaw: s > 0 ? 0 : PI, kx: 2 * POST.u / 7.6, ky: 4.5 / 4.8 });
    for (const e of [-1, 1]) for (let q = 0; q < 4; q++) { const a = q * PI / 2; put(post, e * POST.u + Math.sin(a) * POST.half, 0, Math.cos(a) * POST.half, { yaw: a, kx: POST.half / 0.42, ky: POST.h / 5.6 }); }
    // Carved boards over and under the leaderboard, and behind.
    for (const s of [1, -1]) for (const y of [0.24, 4.12]) put(carved, 0, y, s * 0.24, { yaw: s > 0 ? 0 : PI, kx: 2 * POST.u / 7.6, ky: 0.92 });
    // The awning over its front, and the name over that, to be read from either side, under two dragons.
    put(K.awning(), 0, 1.72, 0.1, { kx: 9.3 / 7.4, ky: 0.52 });
    const name = K.nameboard(), k = 0.58; for (const s of [1, -1]) put(name, 0, 5.86, s * 0.1, { yaw: s > 0 ? 0 : PI, k });
    for (const e of [-1, 1]) put(K.dragon(), e * 3.1, 6.42, 0, { yaw: e * 0.62, k: 0.5 });
    for (const [u] of LAMPS) { put(K.lantern(), u, 4.1, 0.9, { k: 0.8 }); put(K.pane(), u, 4.1, 0.9, { k: 0.8 }); }
    const T = [box({ w: 2 * POST.u, h: 5, d: 0.24, color: OAK_D, offset: { x: 0, y: 2.5, z: 0 } }), box({ w: 5.84, h: 1.1, d: 0.17, color: OAK_D, offset: { x: 0, y: 5.86, z: 0 } }), box({ w: 2 * POST.u + 0.9, h: 0.16, d: 0.9, color: OAK, offset: { x: 0, y: 0.08, z: 0 } })];
    for (const y of [5.24, 6.44]) T.push(box({ w: 6.4, h: 0.2, d: 0.28, color: OAK, offset: { x: 0, y, z: 0 } }));
    for (const e of [-1, 1]) T.push(box({ w: 0.26, h: 2.3, d: 0.26, color: OAK, offset: { x: e * 3.1, y: 5.45, z: -0.02 } }), box({ w: 0.14, h: 0.14, d: 0.85, color: OAK, offset: { x: e * POST.u, y: 4.14, z: 0.55 } }));
    P.push({ geometry: merge(...T), x: 0, y: 0, z: 0, yaw: 0 });
    return P;
  });
  const far = cached(() => {
    const g = geometry(), sheet = (pts, hex) => { const i = pts.map((p) => pushVert(g, ...p)), color = BL.math.hexToRgb(hex); face(g, i, color, { emissive: 0.05 }); face(g, [...i].reverse(), color, { emissive: 0.05 }); };
    sheet([[-4.6, 4.42, 1.2], [4.6, 4.42, 1.2], [4.6, 5.3, -0.3], [-4.6, 5.3, -0.3]], "#5a2a16");
    const list = [g, box({ w: 8.6, h: 4.7, d: 0.24, color: "#3b2a1c", offset: { x: 0, y: 2.35, z: 0 } }), box({ w: 6.2, h: 1.2, d: 0.2, color: "#2b1d13", offset: { x: 0, y: 5.86, z: 0 } }), moved(KM.wordSign("SHIPWARS", 0.8), 0, 5.86, 0)];
    for (const e of [-1, 1]) list.push(box({ w: 0.64, h: POST.h, d: 0.64, color: "#4d3220", offset: { x: e * POST.u, y: POST.h / 2, z: 0 } }), moved(BL.models.box({ w: 0.3, h: 0.45, d: 0.3, color: "#ff9a33" }), e * POST.u, 2.7, 0.9));
    return noShadow(merge(...list));
  });

  // ---------- the leaderboard ----------
  // Each side's colours: its name's, its seal's cloth and what is cut on it.
  const LOOK = [{ ink: "#9fd9a8", seal: [46, 92, 62], cut: [222, 232, 208] }, { ink: "#ffa63d", seal: [216, 114, 14], cut: [255, 248, 236] }];
  const plainly = (b) => SW.FACTIONS.map((id) => { const F = b && b.factions && b.factions[id]; return { wins: F ? F.wins : 0, losses: F ? F.losses : 0, top: F && Array.isArray(F.top) ? F.top.slice(0, 5).map((r) => ({ name: String(r.name), wins: r.wins })) : [] }; });
  const wins = (n) => `${n} ${n === 1 ? "win" : "wins"}`, record = (F) => `${F.wins} won · ${F.losses} lost`;
  // Side `f`'s half on `g`, `W` by `H` px.
  const paintHalf = (g, f, F, none, W, H) => {
    const C = LOOK[f], rand = mulberry32(61 + f), title = (n) => `400 ${n}px "${BL.keepFont.family}", serif`, text = (n) => `400 ${n}px "${BL.keepTextFont.family}", Georgia, serif`;
    // Aged planks, laid level, darker to their edges.
    for (let i = 0; i < 6; i++) { const y = i * H / 6, v = 30 + rand() * 9; g.fillStyle = rgba([v * 1.25, v * 0.86, v * 0.6]); g.fillRect(0, y, W, H / 6 + 1); for (let q = 0; q < 26; q++) { const yy = y + rand() * H / 6, x = rand() * W; line(g, [[x, yy], [x + 40 + rand() * 260, yy + rand() * 3 - 1.5]], 0.8 + rand() * 1.4, rand() < 0.6 ? `rgba(8,5,3,${0.5 * rand()})` : `rgba(150,108,70,${0.16 * rand()})`); } line(g, [[0, y], [W, y]], 4, "rgba(6,4,3,.85)"); line(g, [[0, y + 4], [W, y + 4]], 1.4, "rgba(160,118,80,.2)"); }
    specks(g, W, H, rand, 260, 1.8, "rgba(10,6,4,.8)");
    const e = 21, INK = rgba(ORANGE);
    for (const s of [0, 1]) { plait(g, (t, k) => [Math.abs(s * W - e) + k * 12, H * t], 15, 4.6, INK, GAP); plait(g, (t, k) => [W * t, Math.abs(s * H - e) + k * 12], 17, 4.6, INK, GAP); }
    line(g, [[40, 40], [W - 40, 40], [W - 40, H - 40], [40, H - 40]], 4, INK, true);
    // Its seal, its name and how it stands.
    const sx = 122, sy = 128, r = 62; g.textBaseline = "alphabetic";
    g.fillStyle = "rgba(8,5,3,.8)"; g.beginPath(); g.arc(sx + 3, sy + 5, r + 6, 0, 2 * PI); g.fill(); g.fillStyle = rgba(C.seal); g.beginPath(); g.arc(sx, sy, r, 0, 2 * PI); g.fill();
    for (const [q, w] of [[r, 5], [r - 9, 2]]) { g.lineWidth = w; g.strokeStyle = rgba(C.cut, 0.85); g.beginPath(); g.arc(sx, sy, q, 0, 2 * PI); g.stroke(); }
    if (f) stamp(g, KM.shipKit.BITCOIN_MARK, sx, sy, r * 0.98, C.cut); else skull(g, sx, sy - 2, r * 0.68, rgba(C.cut), rgba(C.seal));
    g.textAlign = "left"; g.font = title(82); const wide = g.measureText(SW.NAMES[f]).width; if (wide > W - 280) g.font = title(82 * (W - 280) / wide);
    g.shadowColor = "rgba(0,0,0,.85)"; g.shadowBlur = 8; g.shadowOffsetY = 4; g.fillStyle = C.ink; g.fillText(SW.NAMES[f], 210, 136); g.font = text(33); g.fillStyle = "#e9d9b8"; g.fillText(record(F), 212, 184);
    // Its five best, each on a board of its own.
    if (none) { g.textAlign = "center"; g.font = text(40); g.fillStyle = "#f2e4c4"; g.fillText(f ? "Be the first." : "No matches yet.", W / 2, 420); }
    else for (let i = 0; i < 5; i++) {
      const R = F.top[i], y = 216 + i * 78, h = 66;
      g.shadowColor = "transparent"; g.fillStyle = R ? "rgba(8,5,3,.62)" : "rgba(8,5,3,.34)"; g.fillRect(62, y, W - 124, h); line(g, [[62, y + h], [62, y], [W - 62, y]], 3, "rgba(4,2,1,.9)"); line(g, [[62, y + h], [W - 62, y + h], [W - 62, y]], 2, "rgba(170,124,80,.4)");
      if (!R) continue;
      g.shadowColor = "rgba(0,0,0,.85)"; g.textAlign = "left"; g.font = title(44); g.fillStyle = C.ink; g.fillText(String(i + 1), 82, y + 49);
      g.textAlign = "right"; g.font = text(32); g.fillStyle = "#ffcf5a"; g.fillText(wins(R.wins), W - 82, y + 45); const room = W - 164 - g.measureText(wins(R.wins)).width - 70;
      g.textAlign = "left"; g.font = text(39); g.fillStyle = "#f6ead0"; let name = R.name; if (g.measureText(name).width > room) { while (name && g.measureText(name + "…").width > room) name = name.slice(0, -1); name += "…"; } g.fillText(name, 134, y + 47);
    }
    g.shadowColor = "transparent"; g.shadowBlur = 0; g.shadowOffsetY = 0;
  };
  const board = () => {
    const { w, h, px } = BOARD, g = geometry(); let sides = null, none = true;
    face(g, [[-w / 2, 0], [w / 2, 0], [w / 2, h], [-w / 2, h]].map(([x, y]) => pushVert(g, x, y, 0)), WHITE, { emissive: 0.6 });
    // Painted when it is seen (keep-sculpt.js `picture`), and a half of it when the leaderboard's window asks.
    const half = (f) => { const c = canvasOf(w * px / 2, h * px); paintHalf(c.getContext("2d"), f, sides[f], none, c.width, c.height); return c; };
    const P = picture([-w / 2, 0, w, h], () => { const canvas = canvasOf(w * px, h * px), at = canvas.getContext("2d"); for (const f of [0, 1]) { const c = half(f); at.drawImage(c, f * round(canvas.width / 2), 0); c.width = c.height = 0; } return canvas; });
    g.imageSurface = pictured(P, P.rect, [38, 26, 18]);
    const B = { face: noShadow(g), half, says: ["", ""], paint(b) {
      sides = plainly(b); none = sides.every((F) => !F.wins && !F.losses && !F.top.length);
      sides.forEach((F, f) => { B.says[f] = `${SW.NAMES[f]}: ${none ? "no matches yet" : record(F)}${F.top.length ? `. ${F.top.map((r, i) => `${i + 1}, ${r.name}, ${wins(r.wins)}`).join("; ")}` : ""}.`; });
      P.version++;
    } };
    return B;
  };
  // The Fiat ship in green light and the galleon in orange, dark to bright as she is painted.
  const LIGHT = [[[34, 120, 66], [150, 135, 140]], [[176, 84, 14], [79, 141, 126]]];
  const ship = BL.models.variants((f) => {
    const [low, up] = LIGHT[f], C = BL.keepCursed, g = geometry(), S = f ? null : C.ship(), P = f ? null : C.plain();
    for (const p of f ? BL.keepGalleon.flat("bitcoin") : [{ geometry: S.hull }, { geometry: S.rig }, ...P.papers, ...P.sails]) {
      const c = Math.cos(p.yaw || 0), s = Math.sin(p.yaw || 0), k = p.k || 1, v = p.geometry.verts, at = g.verts.length / 3;
      for (let i = 0; i < v.length; i += 3) pushVert(g, (p.x || 0) + (v[i] * c + v[i + 2] * s) * k, (p.y || 0) + v[i + 1] * k, (p.z || 0) + (v[i + 2] * c - v[i] * s) * k);
      for (const q of BL.keepPack.facesOf(p.geometry)) { const l = Math.min(1, (q.color[0] * 0.3 + q.color[1] * 0.59 + q.color[2] * 0.11) / 255 * 2.1); g.faces.push({ i: q.i.map((n) => n + at), color: low.map((n, j) => round(n + up[j] * l)), emissive: 1 }); }
    }
    g.glass = 0.4;
    return noShadow(g);
  });

  // ---------- the islands ----------
  // Bare rock out of the sea, a unit across its middle and a unit tall (keep-layout.js `isleTop`'s shape, broken up), wet and black at the
  // water and frosted on its ledges; four of them, `i`, for sixteen rocks. An island that is taken (`held`) is one of its own, low
  // and ringed with crags, in metres up and in its own radius across.
  const crag = (rand, seg, rows, at, tint) => {
    const g = geometry(), ring = [];
    for (let j = 0; j <= rows; j++) { ring.push([]); for (let i = 0; i < seg; i++) { const a = (i + (j & 1) * 0.5) / seg * 2 * PI, p = at(j / rows, a, rand); ring[j].push(pushVert(g, Math.cos(a) * p[0], p[1], -Math.sin(a) * p[0])); } }
    const tri = (i) => { const y = (g.verts[i[0] * 3 + 1] + g.verts[i[1] * 3 + 1] + g.verts[i[2] * 3 + 1]) / 3, V = (n, k) => g.verts[i[n] * 3 + k], ux = V(1, 0) - V(0, 0), uz = V(1, 2) - V(0, 2), vx = V(2, 0) - V(0, 0), vz = V(2, 2) - V(0, 2), uy = V(1, 1) - V(0, 1), vy = V(2, 1) - V(0, 1), nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; face(g, i, tint(y, ny / (Math.hypot(nx, ny, nz) || 1), rand)); };
    for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const n = (i + 1) % seg, A = ring[j], B = ring[j + 1]; if (j & 1) { tri([A[i], A[n], B[n]]); tri([A[i], B[n], B[i]]); } else { tri([A[i], A[n], B[i]]); tri([A[n], B[n], B[i]]); } }
    return g;
  };
  const stone = (y, up, rand, wet, snow) => { const v = 0.8 + rand() * 0.4, c = y < wet ? [24, 27, 33] : up > 0.72 && y > snow ? [196, 210, 224] : up > 0.45 ? [92, 97, 104] : [62, 66, 74]; return c.map((n) => Math.min(255, round(n * v))); };
  const rock = BL.models.variants((i) => {
    const rand = mulberry32(900 + i * 37), lean = rand() * 6, seg = 15 + i;
    return crag(rand, seg, 9, (t, a) => { const d = 1.08 - t * 1.08, y = t < 0.12 ? -0.35 + t * 3 : 1 - Math.pow(Math.max(0, d), 3), ledge = 1 + 0.09 * Math.sin(a * 3 + lean + t * 5) + (rand() - 0.5) * 0.12; return [d * ledge, y * (0.9 + 0.12 * Math.sin(a * 2 + lean)) + (t > 0.12 && t < 1 ? (rand() - 0.5) * 0.1 : 0)]; }, (y, up) => stone(y, up, rand, 0.06, 0.5));
  });
  const held = cached(() => {
    const rand = mulberry32(2100), W = L.SW_TOWER.low;
    return crag(rand, 30, 9, (t, a) => { const d = 1.06 - t * 1.06, rim = Math.max(0, 1 - Math.abs(d - 0.8) / 0.16), y = t < 0.1 ? -2 + t * 24 : W * Math.min(1, (1 - d) / 0.3); return [d * (1 + (d > 0.5 ? (rand() - 0.5) * 0.09 : 0)), y + rim * (1.2 + 2.6 * Math.max(0, Math.sin(a * 5 + 1)) + rand())]; }, (y, up) => stone(y, up, rand, 0.7, 5.2));
  });
  // `geo` turned `a` about its foot and set down at (x, y, z).
  const stood = (geo, x, y, z, a) => { const v = geo.verts, c = Math.cos(a), n = Math.sin(a); for (let i = 0; i < v.length; i += 3) { const u = v[i]; v[i] = u * c + v[i + 2] * n; v[i + 2] = v[i + 2] * c - u * n; } return moved(geo, x, y, z); };
  // Its tower, its foot on the island's top: courses of stone, a gallery of timber and merlons round the gun's floor.
  const tower = cached(() => {
    const H = L.SW_TOWER.rise, R = L.SW_TOWER.r, rand = mulberry32(77), list = [BL.models.lathe({ profile: [[0, -2], [R, -2], [R * 0.96, 0], [R * 0.86, 1.2], [R * 0.8, H - 2.2], [R, H - 1], [R, H], [0, H]], segments: 14, color: "#4b5058" })];
    for (let k = 0; k < 34; k++) { const a = rand() * 2 * PI, y = 0.6 + rand() * (H - 3.4), w = 0.7 + rand() * 0.6; list.push(stood(box({ w, h: 0.42, d: 0.2, color: rand() < 0.5 ? "#5d636c" : "#3c4048" }), Math.sin(a) * R * 0.82, y, Math.cos(a) * R * 0.82, a)); }
    for (let k = 0; k < 10; k++) { const a = k / 10 * 2 * PI; list.push(stood(box({ w: 1.3, h: 0.7, d: 0.45, color: "#555b64", offset: { y: 0.35 } }), Math.sin(a) * (R - 0.25), H, Math.cos(a) * (R - 0.25), a)); }
    for (let k = 0; k < 7; k++) { const a = (k + 0.5) / 7 * 2 * PI; list.push(stood(box({ w: 0.3, h: 1.5, d: 0.3, color: OAK }), Math.sin(a) * R * 0.92, H - 1.7, Math.cos(a) * R * 0.92, a)); }
    list.push(stood(box({ w: 1.5, h: 2.6, d: 0.3, color: OAK_D, offset: { y: 1.3 } }), 0, 0, R * 0.86, 0));
    return merge(...list);
  });
  const pole = cached(() => merge(box({ w: 0.22, h: 9.4, d: 0.22, color: OAK, offset: { y: 4.7 } }), box({ w: 0.5, h: 0.5, d: 0.5, color: "#d69e4a", offset: { y: 9.6 } })));
  // The flag on it, from the pole's side: nobody's white, FIAT's green with its skull or BITCOIN's orange (`f` -1, 0, 1).
  const FLAG = { w: 5.4, h: 3.4 };
  const flag = BL.models.variants((f) => {
    const C = f < 0 ? { seal: [214, 220, 228], cut: [120, 130, 146] } : LOOK[f], g = geometry();
    const P = picture([0, 0, FLAG.w, FLAG.h], () => {
      const c = canvasOf(432, 272), q = c.getContext("2d");
      q.fillStyle = rgba(C.seal); q.fillRect(0, 0, 432, 272); q.lineWidth = 12; q.strokeStyle = rgba(C.cut, 0.85); q.strokeRect(14, 14, 404, 244);
      if (f === 1) stamp(q, KM.shipKit.BITCOIN_MARK, 216, 136, 104, C.cut); else if (f === 0) skull(q, 216, 132, 74, rgba(C.cut), rgba(C.seal));
      return c;
    });
    const v = [[0, 0], [FLAG.w, 0], [FLAG.w, FLAG.h], [0, FLAG.h]].map(([x, y]) => pushVert(g, x, y, 0));
    face(g, v, WHITE, { emissive: 0.45 }); face(g, [...v].reverse(), WHITE, { emissive: 0.45 });
    g.imageSurface = pictured(P, P.rect, C.seal);
    return noShadow(g);
  });
  // The Genesis Block that hangs over the middle island, 5 m a side: gold light in a dark frame.
  const block = cached(() => { const list = [box({ w: 4.6, h: 4.6, d: 4.6, color: "#ffb02e", emissive: 0.9 })], e = 2.4; for (const a of [-e, e]) for (const b of [-e, e]) list.push(box({ w: 5.2, h: 0.4, d: 0.4, color: "#2a1a08", offset: { x: 0, y: a, z: b } }), box({ w: 0.4, h: 5.2, d: 0.4, color: "#2a1a08", offset: { x: a, y: 0, z: b } }), box({ w: 0.4, h: 0.4, d: 5.2, color: "#2a1a08", offset: { x: a, y: b, z: 0 } })); for (const s of [-1, 1]) for (const y of [-1.1, 1.1]) list.push(box({ w: 2.6, h: 0.5, d: 0.1, color: "#5a3408", offset: { x: 0, y, z: s * 2.33 } }), box({ w: 0.1, h: 0.5, d: 2.6, color: "#5a3408", offset: { x: s * 2.33, y, z: 0 } })); return noShadow(merge(...list)); });
  // A FUD mine, afloat about its own middle: a black iron ball, spikes all over it, a red light on its crown.
  const mine = cached(() => {
    const list = [box({ w: 2.2, h: 2.2, d: 2.2, color: "#15161a" }), box({ w: 2.7, h: 1.3, d: 1.3, color: "#1d1f25" }), box({ w: 1.3, h: 2.7, d: 1.3, color: "#1d1f25" }), box({ w: 1.3, h: 1.3, d: 2.7, color: "#1d1f25" }), box({ w: 0.8, h: 0.6, d: 0.8, color: "#ff4a3d", emissive: 1, offset: { x: 0, y: 1.6, z: 0 } })];
    for (const e of [-1, 1]) { list.push(box({ w: 0.9, h: 0.28, d: 0.28, color: "#5a5f6b", offset: { x: e * 1.7, y: 0, z: 0 } }), box({ w: 0.28, h: 0.28, d: 0.9, color: "#5a5f6b", offset: { x: 0, y: 0, z: e * 1.7 } })); for (const f of [-1, 1]) list.push(box({ w: 0.3, h: 0.9, d: 0.3, color: "#5a5f6b", offset: { x: e * 0.95, y: 1.3, z: f * 0.95 } })); }
    return noShadow(merge(...list));
  });
  // One of the `BAND.n` lengths of the wall of light that fills round an island's ring as it is taken, a unit from the middle it
  // stands about (+z) and a unit tall, seen from both sides: FIAT's green, BITCOIN's orange, and red with both sides there.
  const BAND = { n: 64, gap: 0.12, tones: ["#46ff8c", "#ff9a2e", "#ff4a3d"] };
  const band = BL.models.variants((tone = 0) => {
    const g = geometry(), a = PI / BAND.n * (1 - BAND.gap), x = Math.sin(a), z = Math.cos(a), color = BL.math.hexToRgb(BAND.tones[tone]), put = (y0, y1, c) => {
      const q = [[-x, y0], [x, y0], [x, y1], [-x, y1]].map(([u, y]) => pushVert(g, u, y, z));
      face(g, q, c, { emissive: 1 }); face(g, q.slice().reverse(), c, { emissive: 1 });
    };
    put(0, 0.8, color); put(0.8, 1, color.map((v) => round(v + (255 - v) * 0.6)));
    return noShadow(g);
  });
  // The lightning currents in the arena's own frame, lying flat: every third arrow of every lane (`part` 0 to 2, so that lit in turn
  // they run along it), or the water between them (3).
  const lane = BL.models.variants((part) => {
    const g = geometry(), A = L.SHIPWARS.arena, color = part < 3 ? [150, 226, 255] : [44, 128, 210], flat = (pts) => face(g, pts.map((p) => pushVert(g, p[0], 0, p[1])), color, { emissive: 1 });
    for (const c of L.SHIPWARS.currents) {
      let gone = 0, next = 0, n = 0;
      for (let i = 1; i < c.pts.length; i++) {
        const [px, pz] = c.pts[i - 1], [qx, qz] = c.pts[i], len = Math.hypot(qx - px, qz - pz), ux = (qx - px) / len, uz = (qz - pz) / len;
        if (part === 3) { const side = (k, s) => { const a = c.pts[c.loop ? (k - 1 + c.pts.length - 1) % (c.pts.length - 1) : Math.max(0, k - 1)], b = c.pts[c.loop ? (k + 1) % (c.pts.length - 1) : Math.min(c.pts.length - 1, k + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [c.pts[k][0] - A.x + (b[1] - a[1]) / l * s * c.half, c.pts[k][1] - A.z - (b[0] - a[0]) / l * s * c.half]; }; flat([side(i - 1, 1), side(i - 1, -1), side(i, -1), side(i, 1)]); continue; }
        for (; next < gone + len; next += 16, n++) {
          if (n % 3 !== part) continue;
          const d = next - gone, x = px + ux * d - A.x, z = pz + uz * d - A.z, at = (a, s) => [x + ux * a + uz * s, z + uz * a - ux * s];
          for (const s of [1, -1]) { const P = [at(5, 0), at(0.7, 0), at(-6, s * 10.6), at(-1.7, s * 10.6)]; flat(s > 0 ? P.reverse() : P); }
        }
        gone += len;
      }
    }
    return noShadow(g);
  });
  BL.keepShipWarsModels = { ship, parts, far, board, BOARD, LAMPS, rock, held, tower, pole, flag, FLAG, block, mine, BAND, band, lane };
})();
