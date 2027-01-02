// What the new clanker body wears (docs/clanker-port.md, Outfits), fitted to it: the outfits a gorilla's body is painted
// in (the lab's clean-room suit, B.C.A.'s three suits, the Arcade staff's coat, the hangar's hi-vis, the Ember Den's
// jackets), the pieces worn over them (hats seated on the head, vests modelled on the old box torso shrink-wrapped onto
// the new one, a suit's lapels and tie, the lab's zipper, badge and visor) and what the fists hold. Everything is fitted
// when it is first asked for and cached by geometry and form; nothing here allocates as a gorilla poses.
// clanker-body.js shows a gorilla's look as one rig of its own a look (`rig(key)`): the plain form, or the form painted
// in an outfit; at the lab's mouth and B.C.A.'s veil, two at once, the plain one clipped to the island's side and the
// outfit's to the cave's (`clipPlane`, as agent.js's labCoatClip does the old rig), both in the one pose. `attach` is a
// body's dresser: which look it shows (`key`), and after each pose (`after`) the second rig's copy of it, the elbows a
// held thing bends, and where each worn piece and held thing goes.
(() => {
  "use strict";
  const BL = window.BL;
  const { createNode, addChild, removeChild, boundsOf, updateWorld } = BL.scene;
  const hex = (h) => [1, 3, 5].map((n) => parseInt(h.slice(n, n + 2), 16));
  const C = (h, e = 0) => ({ c: hex(h), e });
  const M = () => BL.models, CM = () => BL.clankerModel;

  // ---- Painted outfits ----
  // B.C.A.'s suits: [jacket, its shade, shirt, tie, trousers, shoe, belt, brass, knot], as agent.js's SUITS.
  const SUITS = [
    ["#2f3136", "#1f2024", "#efe9d6", "#7a1f2b", "#26282c", "#1a1512", "#1f1a17", "#b8913a", "#55141d"],
    ["#1f2a44", "#141c30", "#efe9d6", "#c79a3e", "#1a2238", "#1a1512", "#1f1a17", "#b8913a", "#9a7428"],
    ["#4a5058", "#363b42", "#efe9d6", "#2f6b46", "#3d434a", "#1a1512", "#1f1a17", "#b8913a", "#1f4a30"]];
  // Each outfit: a rule per region, given a face's centre in its part's own frame; null keeps the fur. Regions: chest
  // (waist 0 up to the shoulders ~0.55, z forward), belly (hips -0.11 up to the waist; standing, the belly piece is
  // stretched 1.35 times and lowered 0.175 in the belly's frame, so its 0.15 is the belly's 0.03), arm (the upper arm),
  // fore (forearm and fist, the thumb leaving the wrist at y -0.49, the fist below), leg, shin, foot, head.
  // The sleeve's end and the cuff's are on the forearm's rings (every ~0.04 along it): the cuff the last ring before the
  // thumb leaves the wrist.
  const WRIST = -0.44, CUFF = -0.485, WAIST = -0.15, WAIST_BACK = 0.05, HEM = -0.24, SUIT_BELT = -0.08, SUIT_WRIST = -0.455;
  const OUTFITS = {
    // the clean-room suit: the coat closed all the way down the front, white trousers, and a hood over the head, open
    // at the face (its front third, under the brow)
    lab: (part, x, y, z) => {
      const coat = C("#f3f1df"), cuff = C("#c5ccd0"), trousers = C("#e4e1cc"), hood = C("#f6f5ee");
      if (part === "chest" || part === "belly" || part === "arm") return coat;
      if (part === "leg" || part === "shin") return trousers;
      if (part === "fore") return y > WRIST ? coat : y > CUFF ? cuff : null;
      if (part === "head") return z > 0.28 && y < 0.5 ? null : hood;
      return null;
    },
    hivis: (part, x, y, z) => { const navy = C("#24346b"), band = C("#f2c230", 0.25);
      if (part === "chest") return Math.abs(y - 0.2) < 0.035 ? band : navy;
      if (part === "belly") return y < 0.04 ? null : Math.abs(y - 0.3) < 0.035 ? band : navy;
      return null; }
  };
  const tailored = (P) => { const [jacket, , shirt, , trousers, shoe] = P.map((h) => h && C(h));
    return (part, x, y, z) => {
      if (part === "chest" || part === "arm") return jacket;
      if (part === "belly") return 1.3475 * y - 0.175 < SUIT_BELT - 0.01 ? trousers : jacket;
      if (part === "fore") return y > SUIT_WRIST ? jacket : y > CUFF ? shirt : null;
      if (part === "leg" || part === "shin") return trousers;
      if (part === "foot") return shoe;
      return null; }; };
  SUITS.forEach((P, k) => { OUTFITS["suit" + k] = tailored(P); });
  // The Ember Den's jackets (poker-models.js, poker-crowd-models.js), tailored as B.C.A.'s suits are: the dealers' with a
  // gold tie; the pit boss's and security's (which the High Rollers guards wear
  // too) black, with a black tie, as every one in sunglasses is. The waiter wears a black waistcoat over
  // white shirt sleeves, with the suits' trousers and shoes but no jacket skirt or sleeve ends (his apron goes over it).
  // (JACKETS, in SUITS' order: jacket, its shade, shirt, tie, trousers, shoe, belt, brass, knot)
  const waistcoat = (P) => { const [jacket, , shirt, , trousers, shoe] = P.map((h) => h && C(h)), cuff = C("#dcd6c4");
    return (part, x, y, z) => {
      if (part === "chest") return jacket;
      if (part === "belly") return 1.3475 * y - 0.175 < SUIT_BELT - 0.01 ? trousers : jacket;
      if (part === "arm") return shirt;
      if (part === "fore") return y > WRIST ? shirt : y > CUFF ? cuff : null;
      if (part === "leg" || part === "shin") return trousers;
      if (part === "foot") return shoe;
      return null; }; };
  const JACKETS = {
    poker: ["#292f33", "#1c2023", "#e6e1ce", "#c9a24a", "#292f33", "#1a1512", "#1f1a17", "#b8913a", "#9a7a32"],
    quartet: ["#22242b", "#14151b", "#ece9de", null, "#22242b", "#131316", "#23232b", "#35343a", null],
    jazz: ["#292f33", "#1c2023", "#dcd9c9", null, "#292f33", "#1a1512", "#1f1a17", "#b8913a", null],
    pitBoss: ["#0d0d10", "#060608", "#e6e1ce", "#0b0b0c", "#0d0d10", "#1a1512", "#1f1a17", "#b8913a", "#050506"],
    security: ["#0d0d10", "#060608", "#e6e1ce", "#0b0b0c", "#0d0d10", "#1a1512", "#1f1a17", "#b8913a", "#050506"],
    waiter: ["#1d1a1c", "#141213", "#e6e1ce", null, "#1d1a1c", "#1a1512", "#1f1a17", "#b8913a", null] };
  for (const k of Object.keys(JACKETS)) OUTFITS[k] = k === "waiter" ? waistcoat(JACKETS[k]) : tailored(JACKETS[k]);
  // The Arcade staff's short sleeves: the uniform's red down the upper arm to one of its rings (square to its length
  // every 0.025, so the cut runs cleanly across it), finished with gold piping; and the coat itself, one piece all
  // round the upper body down to the vest's hem, with trousers to match.
  const SLEEVE = { piping: -0.12, cut: -0.145 };
  OUTFITS.staff = (part, x, y, z) => part === "arm" ? (y > SLEEVE.piping ? C("#b3322b") : y > SLEEVE.cut ? C("#f2b63e") : null)
    : part === "chest" || part === "belly" || part === "leg" || part === "shin" ? C("#b3322b") : null;
  // What an outfit is made of goes with the scenes that wore it (BL.models.scopedMap).
  const scopedMap = () => BL.models?.scopedMap ? BL.models.scopedMap() : new Map();
  // The same for what worn pieces are fitted, painted or welded from. A kept hub drops what none of its meshes use
  // (models.js `release`), and a body wears the copies, never these, so each is stored behind a function, which that
  // look does not open: they stay as long as their scene does.
  const sources = () => { const map = scopedMap();
    return { has: (k) => map.has(k), get: (k) => { const read = map.get(k); return read && read(); }, set: (k, v) => { map.set(k, () => v); return v; } }; };
  // A copy of a geometry with its faces recoloured by a rule; cached by geometry and outfit.
  const paints = new WeakMap();
  // What a mesh already wears (region and outfit), so it is not painted the same again; and the lists of faces an outfit
  // has made of one bare list: a form's torso steps share theirs (clanker-model.js), and a face or a whole list painted
  // as before is the one made before.
  const wears = new WeakMap(), coats = new WeakMap();
  const alike = (face, color, emissive) => face.emissive === emissive && face.color.length === color.length && face.color.every((v, k) => v === color[k]);
  // (`through`: the code rain's frames under the cloth, the cloth tinted a little toward each drop and glowing faintly
  // with it, so the glyphs show through muted)
  const THROUGH = 0.4;
  // The rain's 60 stills share their dashes (clanker-model.js rainFrame), so a dash under one cloth is one face in them
  // all. By cloth, each held as the painted stills are, so a cloth's dashes go with the scenes that showed it.
  const mutes = sources();
  const muted = (f, r, scale) => { const cloth = r.c.join() + "/" + (r.e || 0) + "/" + scale, per = mutes.get(cloth) || mutes.set(cloth, new WeakMap()); let face = per.get(f);
    if (!face) per.set(f, face = { ...f, color: r.c.map((v, i) => (v * (1 - THROUGH) + f.color[i] / scale * THROUGH) * scale), emissive: (r.e || 0) * (1 - THROUGH) + (f.emissive || 0) * THROUGH });
    return face; };
  const painted = (geo, region, outfit, through = false, form = null) => {
    if (!geo || !geo.faces) return geo; let per = paints.get(geo); if (!per) paints.set(geo, per = sources()); const key = region + "/" + outfit + (through ? "/through" : ""); if (per.has(key)) return per.get(key);
    if (wears.get(geo) === key) return geo;
    const V = geo.verts, rule = OUTFITS[outfit], scale = geo.faces.some((f) => f.color.some((v) => v > 1)) ? 1 : 1 / 255;
    const under = through && form && jacketed(outfit) && (region === "chest" || region === "belly");
    let changed = false, lists = null;
    if (!through) { let made = coats.get(geo.faces); if (!made) coats.set(geo.faces, made = sources()); lists = made.get(key) || made.set(key, []); }
    let faces = geo.faces.map((f, at) => { let x = 0, y = 0, z = 0; for (const i of f.i) { x += V[i * 3]; y += V[i * 3 + 1]; z += V[i * 3 + 2]; } const n = f.i.length;
      const r = rule(region, x / n, y / n, z / n); if (!r) return f; changed = true;
      if (through) return under ? f : muted(f, r, scale);
      const color = r.c.map((v) => v * scale);
      for (const list of lists) if (list[at] !== f && alike(list[at], color, r.e)) return list[at];
      return { ...f, color, emissive: r.e }; });
    if (changed && lists) { const same = lists.find((list) => list.every((f, at) => f === faces[at])); if (same) faces = same; else lists.push(faces); }
    // (a mesh the outfit leaves as it is stays the same mesh; a painted one names the mesh it restyles, and paints each
    // frame of the glyph form's code rain over it the same way (clanker-model.js r.rain), so the rain still runs where
    // the cloth leaves the glyphs bare, and faintly through the cloth; a body mesh swapped in by the body's `swap` is
    // painted as cloth, only a rain frame (`cycles`) through it)
    let out = changed ? { ...geo, faces, restyled: geo.restyled || geo, restyle: (frame) => painted(frame, region, outfit, !!frame.cycles, form) } : geo;
    // (under a jacket, which stands off the chest and the belly, each of the rain's dashes there set just outside it,
    // moved straight out from the body to the jacket as it hangs on the body standing (jacketFit), so the glyphs show
    // through the jacket muted as they do through painted cloth)
    const fit = under && changed ? jacketFit(form, outfit, region) : null;
    if (fit) { const W = V.slice(), D = [0, 0, 0];
      for (const f of geo.faces) { let x = 0, y = 0, z = 0; for (const i of f.i) { x += V[i * 3]; y += V[i * 3 + 1]; z += V[i * 3 + 2]; } const n = f.i.length;
        if (!fit(x / n, y / n, z / n, D)) continue; for (const i of f.i) { W[i * 3] += D[0]; W[i * 3 + 1] += D[1]; W[i * 3 + 2] += D[2]; } }
      // (and all muted toward the jacket's own colour, as they show through it, not the belt's or shirt's under it)
      const J = rule("chest", 0, 0.3, -1); out = { ...out, verts: W, faces: geo.faces.map((f) => muted(f, J, scale)) }; }
    if (changed) wears.set(out, key);
    per.set(key, out); return out; };
  const jacketed = (outfit) => !!LEAN_PIECES[outfit] && outfit !== "waiter";
  const REGION = { chest: "chest", armR: "arm", armL: "arm", foreR: "fore", foreL: "fore", legR: "leg", legL: "leg", shinR: "shin", shinL: "shin", shinRFoot: "foot", shinLFoot: "foot", head: "head" };
  // A geometry clipped to one side of a plane (`clipPlane`, [nx, ny, nz, d]: the renderer drops what lies where
  // n·p + d > 0); cached by geometry and plane, both weakly: a hub rebuilt makes new veil planes, and the clipped copies
  // of the old ones go with them.
  const clips = new WeakMap();
  const clipped = (geo, plane) => { if (!geo || !geo.faces) return geo; let per = clips.get(geo); if (!per) clips.set(geo, per = new WeakMap());
    let out = per.get(plane); if (!out) { per.set(plane, out = { ...geo, clipPlane: plane }); if (wears.has(geo)) wears.set(out, wears.get(geo)); } return out; };
  // Every mesh of a rig through `fn(geometry, region)`: its parts, the chest's two meshes, the belly's pieces and the
  // torso welds, those made already and those made later (the rig's onWeld, chained after the body's own).
  const regionOf = (r, n) => n === r.weldNode || n === r.abdomenMesh || n === r.abdomenFour ? "belly" : REGION[Object.keys(r).find((k) => r[k] === n)] || null;
  const recolour = (r, fn) => {
    const walk = (n) => { if (n.geometry && n !== r.sleeveNode) n.geometry = fn(n.geometry, regionOf(r, n)); for (const c of n.children) walk(c); };
    walk(r.root);
    if (r.chestGeo) r.chestGeo = fn(r.chestGeo, "chest"); if (r.chestWeld) r.chestWeld = fn(r.chestWeld, "chest");
    if (r.weldGeos) { for (let k = 0; k < r.weldGeos.length; k++) if (r.weldGeos[k]) r.weldGeos[k] = fn(r.weldGeos[k], "belly");
      const prior = r.onWeld; r.onWeld = (g, k) => fn(prior ? prior(g, k) : g, "belly"); } };
  // (in the code form the feet stay glyphs: an outfit's shoes are only its colour on the bare feet)
  const paint = (r, outfit, form) => {
    recolour(r, (g, region) => region && !(form === "code" && region === "foot") ? painted(g, region, outfit, false, form) : g);
    // (the live sleeve between the belly and the chest is this rig's own: recoloured in place, as the waist)
    if (r.sleeveNode && r.sleeveNode.geometry) { const g = r.sleeveNode.geometry, c = OUTFITS[outfit]("belly", 0, 0.3, -1), scale = g.faces.some((f) => f.color.some((v) => v > 1)) ? 1 : 1 / 255;
      if (c) for (const f of g.faces) { f.color = c.c.map((v) => v * scale); f.emissive = c.e; } }
    // (and the glyph form's rain laid on it, muted through the cloth as the chest's and the belly's is, and under a jacket
    // set just outside it with theirs, as it is posed (clanker-model.js place))
    const S = r.sleeveLive, L = S && S.rainNode && S.rainNode.geometry;
    if (L) { const c = OUTFITS[outfit](jacketed(outfit) ? "chest" : "belly", 0, 0.3, -1), scale = L.faces.some((f) => f.color.some((v) => v > 1)) ? 1 : 1 / 255;
      S.rainPush = jacketed(outfit) ? jacketFit(form, outfit, "abdomen") : null;
      // (from the layer's own colours, kept the first time, as a repaint would otherwise mute them again each time over)
      const base = L.baseFaces || (L.baseFaces = L.faces.map((f) => ({ color: f.color.slice(), emissive: f.emissive || 0 })));
      if (c) L.faces.forEach((f, n) => { const b = base[n]; f.color = b.color.map((v, i) => c.c[i] * scale * (1 - THROUGH) + v * THROUGH); f.emissive = (c.e || 0) * (1 - THROUGH) + b.emissive * THROUGH; }); } };
  const clip = (r, plane) => { recolour(r, (g) => clipped(g, plane)); if (r.sleeveNode && r.sleeveNode.geometry) r.sleeveNode.geometry.clipPlane = plane; };

  // ---- The new body standing, for fitting ----
  // A rig of each form standing, off the scene, made once: everything is fitted to it in its parts' own frames. `t`, the
  // stance (1 standing, toward 0 on all fours), stands it leaning instead, for the cloth over the chest (LEANS).
  const refs = {};
  const ref = (form, t = 1) => { const key = t === 1 ? form : form + "@" + t; let r = refs[key]; if (r) return r; r = refs[key] = CM().rig(CM().sets.B, form); CM().pose(r, t, null, {}); updateWorld(r.root); return r; };
  // Where a jacket hangs round the body standing: for an outfit with one (`jacketed`), its pieces as fitted standing,
  // in the belly's frame, as their furthest reach from the body's middle by height and angle round it; `jacketFit(form,
  // outfit, region)` answers for a point in that region's frame (the chest's, the belly piece's, or the belly's own,
  // "abdomen") how far to move it, in that frame, to stand JACKET_OUT outside the jacket straight out from the middle,
  // writing it into `out`, or false where it already does or no jacket is there. Made once each.
  const JACKET_OUT = 0.004, jacketFits = scopedMap();
  const jacketFit = (form, outfit, region) => { const key = form + "/" + outfit + "/" + region; if (jacketFits.has(key)) return jacketFits.get(key);
    const r = ref(form), A = r.abdomen.world, sc = [0, 1, 2].map((m) => A[m * 4] ** 2 + A[m * 4 + 1] ** 2 + A[m * 4 + 2] ** 2);
    const inv = (x, y, z) => { const d = [x - A[12], y - A[13], z - A[14]]; return [0, 1, 2].map((m) => (A[m * 4] * d[0] + A[m * 4 + 1] * d[1] + A[m * 4 + 2] * d[2]) / sc[m]); };
    const node = region === "chest" ? r.chest : region === "belly" ? r.weldNode : null, Wn = node && node.world;
    const toA = (x, y, z) => node ? inv(Wn[0] * x + Wn[4] * y + Wn[8] * z + Wn[12], Wn[1] * x + Wn[5] * y + Wn[9] * z + Wn[13], Wn[2] * x + Wn[6] * y + Wn[10] * z + Wn[14]) : [x, y, z];
    const o = toA(0, 0, 0), M = [toA(1, 0, 0), toA(0, 1, 0), toA(0, 0, 1)].map((p) => [p[0] - o[0], p[1] - o[1], p[2] - o[2]]);
    const det = M[0][0] * (M[1][1] * M[2][2] - M[2][1] * M[1][2]) - M[1][0] * (M[0][1] * M[2][2] - M[2][1] * M[0][2]) + M[2][0] * (M[0][1] * M[1][2] - M[1][1] * M[0][2]);
    // (the inverse of the columns M[0..2], to take a move in the belly's frame back into the region's)
    const I = [[M[1][1] * M[2][2] - M[2][1] * M[1][2], M[2][1] * M[0][2] - M[0][1] * M[2][2], M[0][1] * M[1][2] - M[1][1] * M[0][2]],
      [M[2][0] * M[1][2] - M[1][0] * M[2][2], M[0][0] * M[2][2] - M[2][0] * M[0][2], M[1][0] * M[0][2] - M[0][0] * M[1][2]],
      [M[1][0] * M[2][1] - M[2][0] * M[1][1], M[2][0] * M[0][1] - M[0][0] * M[2][1], M[0][0] * M[1][1] - M[1][0] * M[0][1]]].map((row) => row.map((v) => v / det));
    const pieces = LEAN_PIECES[outfit](form).map((make) => make(1)), BY = 0.02, ANG = 72, reach = new Map();
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const g of pieces) for (let i = 0; i < g.verts.length; i += 3) { x0 = Math.min(x0, g.verts[i]); x1 = Math.max(x1, g.verts[i]); z0 = Math.min(z0, g.verts[i + 2]); z1 = Math.max(z1, g.verts[i + 2]); }
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, angOf = (x, z) => ((Math.floor((Math.atan2(z - mz, x - mx) / (Math.PI * 2)) * ANG) % ANG) + ANG) % ANG;
    for (const g of pieces) { const V = g.verts; for (const f of facesOf(g)) for (let k = 1; k + 1 < f.i.length; k++) { const a = f.i[0] * 3, b = f.i[k] * 3, c = f.i[k + 1] * 3;
      // (sampled a centimetre apart however big the triangle, so a broad panel is mapped as closely as a small one)
      const S = Math.max(1, Math.ceil(Math.max(Math.hypot(V[a] - V[b], V[a + 1] - V[b + 1], V[a + 2] - V[b + 2]), Math.hypot(V[b] - V[c], V[b + 1] - V[c + 1], V[b + 2] - V[c + 2]), Math.hypot(V[c] - V[a], V[c + 1] - V[a + 1], V[c + 2] - V[a + 2])) / 0.01));
      for (let u = 0; u <= S; u++) for (let v = 0; u + v <= S; v++) { const w = S - u - v, x = (V[a] * u + V[b] * v + V[c] * w) / S, y = (V[a + 1] * u + V[b + 1] * v + V[c + 1] * w) / S, z = (V[a + 2] * u + V[b + 2] * v + V[c + 2] * w) / S;
        const q = Math.floor(y / BY) * 1000 + angOf(x, z), d = Math.hypot(x - mx, z - mz); if (!(reach.get(q) >= d)) reach.set(q, d); } } }
    // (asked every frame for the live sleeve's rain, so into a scratch point: nothing allocated)
    const p = [0, 0, 0], N = node ? [...M[0], ...M[1], ...M[2], ...o] : null;
    const fit = (x, y, z, out) => { if (N) { p[0] = N[0] * x + N[3] * y + N[6] * z + N[9]; p[1] = N[1] * x + N[4] * y + N[7] * z + N[10]; p[2] = N[2] * x + N[5] * y + N[8] * z + N[11]; } else { p[0] = x; p[1] = y; p[2] = z; }
      const d = Math.hypot(p[0] - mx, p[2] - mz); if (!d) return false; const yb = Math.floor(p[1] / BY) * 1000, a = angOf(p[0], p[2]);
      const R = Math.max(reach.get(yb + a) || 0, reach.get(yb + (a + ANG - 1) % ANG) || 0, reach.get(yb + (a + 1) % ANG) || 0); if (!R || R + JACKET_OUT <= d) return false;
      const k = (R + JACKET_OUT) / d - 1, dx = (p[0] - mx) * k, dz = (p[2] - mz) * k;
      for (let m = 0; m < 3; m++) out[m] = I[m][0] * dx + I[m][2] * dz; return true; };
    jacketFits.set(key, fit); return fit; };
  // The new torso's surface, standing, in the belly's frame: its triangles (chest, the belly piece shown, the live
  // sleeve; the upper arms too, for what lies over the shoulders), binned by height for a horizontal ray and in a grid
  // across for a downward one.
  const surfaces = scopedMap();
  const surface = (form, t = 1) => { const key = t === 1 ? form : form + "@" + t; if (surfaces.has(key)) return surfaces.get(key); const r = ref(form, t), A = r.abdomen.world, sc = [0, 1, 2].map((m) => A[m * 4] ** 2 + A[m * 4 + 1] ** 2 + A[m * 4 + 2] ** 2);
    // Each stance keeps a spatial index for future outfits. Bin offsets into
    // one double-precision buffer instead of retaining an array per point
    // and triangle. Keep the face order for equal-distance hits at seams.
    const body = [r.chest, ...(r.torsoWeld || []), r.sleeveNode], arms = [r.armR, r.armL], legs = [r.legR, r.legL];
    let count = 0;
    for (const n of [...body, ...arms, ...legs]) if (n?.geometry && n.visible !== false) {
      for (const f of n.geometry.faces) count += Math.max(0, f.i.length - 2);
    }
    const v = new Float64Array(count * 9);
    let at = 0;
    const tris = nodes => {
      for (const n of nodes) {
        if (!n?.geometry || n.visible === false) continue;
        const V = n.geometry.verts, W = n.world, P = new Float64Array(V.length);
        for (let i = 0; i < V.length; i += 3) {
          const x = W[0] * V[i] + W[4] * V[i + 1] + W[8] * V[i + 2] + W[12] - A[12];
          const y = W[1] * V[i] + W[5] * V[i + 1] + W[9] * V[i + 2] + W[13] - A[13];
          const z = W[2] * V[i] + W[6] * V[i + 1] + W[10] * V[i + 2] + W[14] - A[14];
          for (let m = 0; m < 3; m++) P[i + m] = (A[m * 4] * x + A[m * 4 + 1] * y + A[m * 4 + 2] * z) / sc[m];
        }
        const point = i => { v[at++] = P[i * 3]; v[at++] = P[i * 3 + 1]; v[at++] = P[i * 3 + 2]; };
        for (const f of n.geometry.faces) for (let k = 1; k + 1 < f.i.length; k++) {
          point(f.i[0]); point(f.i[k]); point(f.i[k + 1]);
        }
      }
      return at;
    };
    const armStart = tris(body), legStart = tris(arms);
    tris(legs);
    const BIN = 0.02, bins = new Map(), legBins = new Map(), negative = new Map(), negativeLegs = new Map();
    const GRID = 0.05, grid = new Map(), cell = (x, z) => Math.floor(x / GRID) * 4096 + Math.floor(z / GRID);
    const add = (map, key, i) => { if (!map.has(key)) map.set(key, []); map.get(key).push(i); };
    let y0 = 1e9, y1 = -1e9;
    for (let i = 0; i < v.length; i += 9) {
      const left = Math.min(v[i], v[i + 3], v[i + 6]), right = Math.max(v[i], v[i + 3], v[i + 6]);
      if (i < armStart || i >= legStart) {
        const lo = Math.min(v[i + 1], v[i + 4], v[i + 7]), hi = Math.max(v[i + 1], v[i + 4], v[i + 7]);
        if (i < armStart) { y0 = Math.min(y0, lo); y1 = Math.max(y1, hi); }
        for (let b = Math.floor(lo / BIN); b <= Math.floor(hi / BIN); b++) {
          if (left <= 0) add(i < armStart ? negative : negativeLegs, b, i);
          if (right >= 0) add(i < armStart ? bins : legBins, b, i);
        }
      }
      if (i >= legStart) continue;
      const z0 = Math.floor(Math.min(v[i + 2], v[i + 5], v[i + 8]) / GRID), z1 = Math.floor(Math.max(v[i + 2], v[i + 5], v[i + 8]) / GRID);
      for (let x = Math.floor(left / GRID); x <= Math.floor(right / GRID); x++) {
        for (let z = z0; z <= z1; z++) add(grid, x * 4096 + z, i);
      }
    }
    const normal = i => {
      const ax = v[i + 3] - v[i], ay = v[i + 4] - v[i + 1], az = v[i + 5] - v[i + 2];
      const bx = v[i + 6] - v[i], by = v[i + 7] - v[i + 1], bz = v[i + 8] - v[i + 2];
      const n = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx], l = Math.hypot(...n) || 1;
      return n.map(x => x / l);
    };
    const hit = (o, d, i) => intersect(o, d, v[i], v[i + 1], v[i + 2], v[i + 3], v[i + 4], v[i + 5], v[i + 6], v[i + 7], v[i + 8]);
    // the outermost crossing of a horizontal ray from (0, y, cz) toward (dx, dz), with the outward normal flattened
    const side = (y, cz, dx, dz, withLegs = false) => { y = Math.max(y0 + 0.005, Math.min(y1 - 0.005, y)); const l = Math.hypot(dx, dz) || 1, d = [dx / l, 0, dz / l], o = [0, y, cz]; let best = null;
      // A horizontal fitting ray cannot meet a triangle entirely to one side of its vertical plane.
      // Leave seam and grazing hits to the original intersection test, in the original order.
      const scan = (list) => {
        if (!list) return;
        for (const t of list) {
          const a = v[t] * d[2] - (v[t + 2] - cz) * d[0];
          const b = v[t + 3] * d[2] - (v[t + 5] - cz) * d[0];
          const c = v[t + 6] * d[2] - (v[t + 8] - cz) * d[0];
          if (Math.min(a, b, c) > 1e-9 || Math.max(a, b, c) < -1e-9) continue;
          const k = hit(o, d, t);
          if (k > 0 && (!best || k > best.t)) best = { t: k, tri: t };
        }
      };
      const row = Math.floor(y / BIN); scan((dx < 0 ? negative : bins).get(row)); if (withLegs) scan((dx < 0 ? negativeLegs : legBins).get(row));
      if (!best) return null; let n = normal(best.tri); n = [n[0], 0, n[2]]; const nl = Math.hypot(n[0], n[2]) || 1; n = [n[0] / nl, 0, n[2] / nl]; if (n[0] * d[0] + n[2] * d[2] < 0) n = [-n[0], 0, -n[2]];
      return { y, p: [d[0] * best.t, y, cz + d[2] * best.t], n }; };
    // the topmost crossing straight down at (x, z), the upper arms included
    const top = (x, z) => { let best = -1e9, arm = false; for (const t of grid.get(cell(x, z)) || []) { const k = hit([x, 5, z], [0, -1, 0], t); if (k > 0 && 5 - k > best) { best = 5 - k; arm = t >= armStart; } } return best > -1e8 ? { h: best, arm } : null; };
    // the middle front to back and the half-width at a height (by the centimetre)
    const slices = new Map();
    const slice = (y) => { const key = Math.round(y * 200); let s = slices.get(key); if (s) return s; const yy = key / 200, f = side(yy, 0.1, 0, 1), b = side(yy, 0.1, 0, -1), x = side(yy, 0.1, 1, 0);
      s = f && b && x ? { hx: x.p[0], hz: (f.p[2] - b.p[2]) / 2, cz: (f.p[2] + b.p[2]) / 2 } : { hx: 0.3, hz: 0.3, cz: 0.1 }; slices.set(key, s); return s; };
    const made = { side, top, slice, y0, y1 }; surfaces.set(key, made); return made; };
  // a ray (o, d) against a triangle: its distance, or -1
  const rayHit = (o, d, t) => {
    const a = t[0], b = t[1], c = t[2];
    return intersect(o, d, a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  };
  const intersect = (o, d, x, y, z, bx, by, bz, cx, cy, cz) => {
    const e1x = bx - x, e1y = by - y, e1z = bz - z, e2x = cx - x, e2y = cy - y, e2z = cz - z;
    const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x, det = e1x * px + e1y * py + e1z * pz; if (Math.abs(det) < 1e-12) return -1;
    const sx = o[0] - x, sy = o[1] - y, sz = o[2] - z, u = (sx * px + sy * py + sz * pz) / det; if (u < 0 || u > 1) return -1;
    const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = (d[0] * qx + d[1] * qy + d[2] * qz) / det; if (v < 0 || u + v > 1) return -1;
    return (e2x * qx + e2y * qy + e2z * qz) / det; };

  // ---- Vests and pieces wrapped onto the torso ----
  // A geometry's faces split until no edge is longer than `edge` (shared vertices kept shared), so a flat piece bends.
  const subdivide = (geo, edge, mark = null) => { const V = [...geo.verts], mids = new Map(), at = (i) => [V[i * 3], V[i * 3 + 1], V[i * 3 + 2]];
    const mid = (a, b) => { const k = a < b ? a + "," + b : b + "," + a; if (mids.has(k)) return mids.get(k); const p = at(a), q = at(b), n = V.length / 3; V.push((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2); mids.set(k, n); if (mark) mark[n] = mark[a] && mark[a] === mark[b] ? mark[a] : 0; return n; };
    const len = (a, b) => { const p = at(a), q = at(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
    const faces = []; const split = (f, a, b, c, depth) => { const ab = len(a, b), bc = len(b, c), ca = len(c, a), m = Math.max(ab, bc, ca);
      if (m <= edge || depth > 8) { faces.push({ ...f, i: [a, b, c] }); return; }
      if (m === ab) { const d = mid(a, b); split(f, a, d, c, depth + 1); split(f, d, b, c, depth + 1); } else if (m === bc) { const d = mid(b, c); split(f, a, b, d, depth + 1); split(f, a, d, c, depth + 1); } else { const d = mid(c, a); split(f, a, b, d, depth + 1); split(f, d, b, c, depth + 1); } };
    for (const f of geo.faces) for (let k = 1; k + 1 < f.i.length; k++) split(f, f.i[0], f.i[k], f.i[k + 1], 0);
    return { ...geo, verts: V, faces, mark }; };
  // Normals again after the verts moved: each vertex the mean of the faces using it.
  const renormal = (geo) => { const V = geo.verts, N = new Float64Array(V.length);
    for (const f of geo.faces) {
      const a = f.i[0] * 3, b = f.i[1] * 3, c = f.i[2] * 3;
      const ux = V[b] - V[a], uy = V[b + 1] - V[a + 1], uz = V[b + 2] - V[a + 2];
      const vx = V[c] - V[a], vy = V[c + 1] - V[a + 1], vz = V[c + 2] - V[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const i of f.i) { N[i * 3] += nx; N[i * 3 + 1] += ny; N[i * 3 + 2] += nz; }
    }
    for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; } geo.normals = N; return geo; };
  // The old gorilla's torso as the vests were modelled on it: its box half-width by height, its depth, its top and where
  // its arms hang from (its legs hang from y 0).
  const OLD = { hx: (y) => y < 0.15 ? 0.34 : y < 0.55 ? 0.43 : 0.6, hz: 0.3, top: 1.118, arm: 0.946 };
  const NO_OUTLINE = { verts: [], faces: [], lines: [] };
  // Every fitted piece is kept packed (models.js `packed`). What cuts one again reads its faces as fresh records, which
  // are not kept on the piece.
  const facesOf = (geo) => BL.compactGeometry?.storageOf(geo) ? Array.from({ length: geo.faces.length }, (_, n) => BL.compactGeometry.copyFace(geo, n)) : geo.faces;
  // A piece modelled on the old box torso, shrink-wrapped onto the new one, in the belly's frame: each vertex keeps how
  // far it stood off the old surface (`hug` of it), over the matching point of the new surface: down onto the shoulders
  // for what lay over the old torso's top, in toward the middle for what lay round its sides; heights map hips to hips
  // and arms to arms. Cloth below the old vest's hem (aprons, tails) hangs straight down off the widest of the body above
  // it (unless `drape` is false). `rigid(x, y, z)` marks pieces kept whole (placed by their middle, scaled the same every
  // way, so a circle stays a circle), `drop(x, y, z, colour)` pieces left off (the painted body stands for them),
  // `panels` the old surface as the dropped panels' outsides, `oldHx` one width of the old box at every height, `under(x, y, z)` a piece worn under the rest (an apron's
  // skirt), lying on the body with only its own layers' depths. Its faces are split until no edge is longer than `edge`
  // (0.1 m: a vest's broad panels then follow the body in about a fifth of the faces the catalog's 3.5 cm made; the
  // lab's and the suits' small pieces take 3.5 cm). Cached by geometry and form.
  // The suit and tie patterns have the same cut at every stance. Keep
  // their subdivision once. Each fit still places and shades its own verts.
  const patterns = new WeakMap(), wraps = new WeakMap();
  const pattern = (geometry, opts, mark) => {
    if (opts !== SUIT_WRAP && opts !== TIE_WRAP) return subdivide(geometry, opts.edge || 0.1, mark);
    let cut = patterns.get(geometry);
    if (!cut) { cut = M().packed(subdivide(geometry, opts.edge)); patterns.set(geometry, cut); }
    return cut;
  };
  const wrap = (form, geometry, opts = {}, t = 1) => { const key = t === 1 ? form : form + "@" + t; let per = wraps.get(geometry); if (!per) wraps.set(geometry, per = new Map()); if (per.has(key)) return per.get(key);
    const W = surface(form, t), hip = -0.207, armY = 0.711, ky = (armY - hip) / OLD.arm, hug = opts.hug == null ? 0.55 : opts.hug, gap = opts.gap == null ? 0.008 : opts.gap;
    if (opts.drop) { const G = geometry.verts, all = (f, fn) => f.i.every((k) => fn(G[k * 3], G[k * 3 + 1], G[k * 3 + 2], f.color));
      geometry = { ...geometry, faces: geometry.faces.filter((f) => !all(f, opts.drop) || (opts.rigid && all(f, opts.rigid))) }; }
    const mark0 = []; if (opts.rigid) for (const f of geometry.faces) { const G = geometry.verts, g0 = opts.rigid(G[f.i[0] * 3], G[f.i[0] * 3 + 1], G[f.i[0] * 3 + 2]);
      if (g0 && f.i.every((k) => opts.rigid(G[k * 3], G[k * 3 + 1], G[k * 3 + 2]) === g0)) for (const k of f.i) mark0[k] = g0; }
    const g = pattern(geometry, opts, opts.rigid ? mark0 : null), V = g.verts, out = new Float64Array(V.length), onArm = new Set(), rigid = [];
    const under = opts.under; let z0 = 0; if (under) { z0 = Infinity; const G = geometry.verts; for (let n = 0; n < G.length; n += 3) if (under(G[n], G[n + 1], G[n + 2])) z0 = Math.min(z0, G[n + 2]); }
    const P = opts.panels, oldX = (y) => P && y > P.y0 && y < P.y1 ? P.side : opts.oldHx || OLD.hx(y), oldZ = (y, z) => P && z < 0 && y > P.y0 && y < P.y1 ? P.back : OLD.hz;
    const place = (x, y, z) => { const hx = oldX(y), hz = oldZ(y, z), sideOut = Math.max(Math.abs(x) - hx, Math.abs(z) - hz), topOut = y - OLD.top;
      if (topOut > sideOut && Math.abs(x) < 0.75) { const s0 = W.slice(armY), nx = x * (0.51 / 0.516), nz = s0.cz + z * (s0.hz / OLD.hz), h = W.top(nx, nz);
        if (h != null) return { p: [nx, h.h + gap + Math.max(0, topOut) * hug, nz], n: [0, 1, 0], arm: h.arm }; }
      const ny = hip + y * ky, s = W.slice(ny), ux = x / hx, uz = z / hz, dx = ux * s.hx, dz = uz * s.hz; let hit = W.side(ny, s.cz, dx, dz);
      if (ny < 0.3 && opts.drape !== false && (y < 0.22 || z < -0.38 || (under && under(x, y, z)))) for (let h = ny + 0.03; h < Math.min(0.3, ny + 0.45); h += 0.03) { const up = W.side(h, s.cz, dx, dz); if (up && (!hit || Math.hypot(up.p[0], up.p[2] - s.cz) > Math.hypot(hit.p[0], hit.p[2] - s.cz))) hit = { ...up, p: [up.p[0], ny, up.p[2]] }; }
      if (!hit) return { p: [x, ny, z], n: [0, 0, z < 0 ? -1 : 1] };
      const d = under && under(x, y, z) ? 0.004 + (z - z0) * hug : gap + Math.max(0, sideOut) * hug; return { p: [hit.p[0] + hit.n[0] * d, ny, hit.p[2] + hit.n[2] * d], n: hit.n }; };
    const along = opts.surfaceNormals ? new Float64Array(V.length) : null;
    for (let i = 0; i < V.length; i += 3) { if (g.mark && g.mark[i / 3]) { rigid.push(i); continue; } const q = place(V[i], V[i + 1], V[i + 2]);
      if (q.arm) onArm.add(i / 3); out[i] = q.p[0]; out[i + 1] = q.p[1]; out[i + 2] = q.p[2]; if (along) { along[i] = q.n[0]; along[i + 1] = q.n[1]; along[i + 2] = q.n[2]; } }
    const groups = new Map(); for (const i of rigid) { const k = g.mark[i / 3]; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(i); }
    for (const list of groups.values()) { const c = [0, 0, 0]; for (const i of list) for (let m = 0; m < 3; m++) c[m] += V[i + m] / list.length;
      const q = place(c[0], c[1], c[2]), th = c[2] < 0 ? Math.atan2(-q.n[0], -q.n[2]) : Math.atan2(q.n[0], q.n[2]), cs = Math.cos(th), sn = Math.sin(th), k = opts.rigidScale || 0.85, lift = opts.rigidLift || 0;
      for (const i of list) { const d = [V[i] - c[0], V[i + 1] - c[1], V[i + 2] - c[2]]; out[i] = q.p[0] + q.n[0] * lift + k * (cs * d[0] + sn * d[2]); out[i + 1] = q.p[1] + q.n[1] * lift + k * d[1]; out[i + 2] = q.p[2] + q.n[2] * lift + k * (-sn * d[0] + cs * d[2]); } }
    // what came down on the upper arm is left off (the sleeve is painted there, and the arm swings apart from the
    // belly), all but gold (the gamemaster's epaulettes)
    const gold = (c) => { const m = Math.max(...c) || 1; return c[0] / m > 0.9 && c[1] / m > 0.6 && c[1] / m < 0.85 && c[2] / m < 0.4; };
    const faces = facesOf(g).filter((f) => !f.i.every((k) => onArm.has(k)) || gold(f.color));
    // (worn over the body, so its outline is the body's: no stand-in of its own)
    // (`surfaceNormals`: a thin piece lit as the body under it is, its face's own normals torn between its caps and walls)
    const base = { ...g, verts: out, faces, mark: undefined, outline: NO_OUTLINE, characterPart: true }, made = M().packed(along ? { ...base, normals: along } : renormal(base)); per.set(key, made); return made; };
  // A belt of one height round the hips (in the belly's frame), from `y` under the belly in front to `back` over the top
  // of the seat behind, standing `off` out from the body and the tops of the thighs, `h` tall, with a buckle in front
  // unless `buckle` is false. Cached by form and options.
  const belts = scopedMap();
  const belt = (form, opts = {}) => { const key = form + JSON.stringify(opts); if (belts.has(key)) return belts.get(key);
    const W = surface(form), yf = opts.y == null ? WAIST : opts.y, yb = opts.back == null ? WAIST_BACK : opts.back, h = opts.h || 0.045, off = opts.off || 0.012, n = 64, s = W.slice(yf), col = hex(opts.color || "#1f1a17");
    const yAt = (a) => yf + (yb - yf) * (1 - Math.cos(a)) / 2, verts = [], faces = [], push = (p) => { verts.push(...p); return verts.length / 3 - 1; };
    const R = Array.from({ length: n }, (_, k) => { const a = k / n * Math.PI * 2, d = [Math.sin(a), Math.cos(a)], y = yAt(a), rays = [y - h / 2, y, y + h / 2].map((yy) => W.side(yy, s.cz, d[0], d[1], true)), t = Math.max(...rays.map((q) => q ? Math.hypot(q.p[0], q.p[2] - s.cz) : 0)) + off;
      return { y, out: [d[0] * t, s.cz + d[1] * t], in: [d[0] * (t - off - 0.004), s.cz + d[1] * (t - off - 0.004)] }; });
    for (let k = 0; k < n; k++) { const A = R[k], B = R[(k + 1) % n];
      faces.push({ i: [push([A.out[0], A.y - h / 2, A.out[1]]), push([B.out[0], B.y - h / 2, B.out[1]]), push([B.out[0], B.y + h / 2, B.out[1]]), push([A.out[0], A.y + h / 2, A.out[1]])], color: col });
      faces.push({ i: [push([A.in[0], A.y + h / 2, A.in[1]]), push([A.out[0], A.y + h / 2, A.out[1]]), push([B.out[0], B.y + h / 2, B.out[1]]), push([B.in[0], B.y + h / 2, B.in[1]])], color: col });
      faces.push({ i: [push([A.in[0], A.y - h / 2, A.in[1]]), push([B.in[0], B.y - h / 2, B.in[1]]), push([B.out[0], B.y - h / 2, B.out[1]]), push([A.out[0], A.y - h / 2, A.out[1]])], color: col }); }
    let made = { verts, faces, lines: [] };
    if (opts.buckle !== false) { const front = R[0].out, bw = opts.buckle || 0.075, bh = h + 0.014, bd = 0.012, bz = front[1] + 0.004;
      made = M().merge(made, M().box({ w: bw, h: bh, d: bd, color: opts.brass || "#b8913a", offset: { x: 0, y: yf, z: bz + bd / 2 } }), M().box({ w: bw * 0.55, h: bh * 0.5, d: 0.004, color: opts.color || "#1f1a17", offset: { x: 0, y: yf, z: bz + bd + 0.002 } })); }
    made.outline = NO_OUTLINE; made.characterPart = true; belts.set(key, M().packed(made)); return made; };
  // A suit jacket's skirt, in the belly's frame: the cloth below the button, hanging straight down off the widest of the
  // body above it (the belly, then the thighs' tops) to its hem under the seat, a little proud of the body and flaring
  // toward the hem. Two buttons (`buttons`), the top one where the lapels cross: its fronts lap over each other (the
  // wearer's left over the right, its edge standing a little proud) down to the second, then curve away below it so the
  // belt shows between them. Lined inside, its hem and front edges a shade darker. Cached by form and suit.
  const TUCK = 1, TUCK_FADE = 0.6, SKIRT = { top: 0.15, hem: -0.37, buttons: [0.075, -0.035], lap: 0.06, rows: [4, 9], cols: 48, open: 0.3, off: [0.004, 0.03] };
  // The band wears the dealers' cut and cloth with a different shirt and
  // ties. Reuse the fitted skirt, trousers and sleeve ends down to each lean.
  const suitCloth = k => k === "jazz" ? "poker" : k;
  const skirts = scopedMap();
  // (`lean`, a leaning stance: fitted to the body leant so, and turned about its top TUCK of the lean's own angle back
  // toward the legs, as the rail a dealer leans on presses its front in. Hanging plumb would swing the front out into the
  // rail: the turn is the lean's, the other way, so the skirt hangs about twice the lean back from plumb, held off the
  // body below. Past a dealer's lean the turn eases off (`TUCK_FADE`), so on all fours the skirt lies along the back
  // and hips as it was fitted, rather than swung up off them.)
  const plumb = (form, t) => { const A = ref(form, t).abdomen.world, sy = Math.hypot(A[4], A[5], A[6]), sz = Math.hypot(A[8], A[9], A[10]); return Math.atan2(-A[9] / sz, A[5] / sy); };
  const skirt = (form, k, lean = 1) => { const key = form + "/" + suitCloth(k) + (lean === 1 ? "" : "@" + lean); if (skirts.has(key)) return skirts.get(key);
    // The three office suits differ only in dye. Reuse the fitted
    // pattern, including its hems and normals, across their palettes.
    if (typeof k === "number" && k > 0) {
      const pattern = skirt(form, 0, lean), cloth = hex(SUITS[k][0]), trim = hex(SUITS[k][1]);
      const faces = facesOf(pattern), shell = faces[0].color;
      const made = M().packed({ ...pattern, faces: faces.map(f => ({ ...f, color: f.color.every((v, i) => v === shell[i]) ? cloth : trim })) });
      skirts.set(key, made);
      return made;
    }
    // (bent toward all fours, past a dealer's lean (`TUCK_FADE`) and fully by 0.3, the skirt is cut shorter and lies closer, so it follows the back down
    // over the seat as a jacket rides up on a crouch, rather than standing off the rump in a bell: each row lies on the
    // body at its own height, not hung straight off the widest of the body above it)
    const fours = Math.max(0, Math.min(1, (TUCK_FADE - lean) / 0.3));
    const W = surface(form, lean), P = palette(k), S = fours > 0 ? { ...SKIRT, hem: SKIRT.hem + (-SKIRT.hem - 0.2) * fours, off: [SKIRT.off[0], SKIRT.off[1] - (SKIRT.off[1] - SKIRT.off[0] - 0.004) * fours] } : SKIRT, cz = W.slice(S.top).cz, shell = hex(P[0]), edge = hex(P[1]);
    // (leaning, the buttoned front's rows hug the body near their own height, as a buttoned jacket does at the waist,
    // rather than standing off the belly the lean raises over them)
    const out = (a, from, y) => { const d = [Math.sin(a), Math.cos(a)]; let t = 0; for (let h = from; h >= y - 1e-6; h -= 0.02) { const q = W.side(h, cz, d[0], d[1], true); if (q) t = Math.max(t, Math.hypot(q.p[0], q.p[2] - cz)); } return t; };
    const reach = (a, y) => { if (fours > 0) { const near = out(a, Math.min(S.top, y + 0.03), y - 0.01); return near + (out(a, S.top, y) - near) * (1 - fours); } const t = out(a, S.top, y); return lean !== 1 && y >= S.buttons[1] && Math.cos(a) > 0.5 ? Math.min(t, out(a, Math.min(S.top, y + 0.02), y)) : t; };
    const verts = [], faces = [], push = (p) => { verts.push(...p); return verts.length / 3 - 1; }, grid = [];
    // the half-angle each front stops short of the middle at a height: negative where they lap, opening below the button
    const gap = (y) => { if (y >= S.buttons[1]) return -S.lap; const f = (S.buttons[1] - y) / (S.buttons[1] - S.hem); return -S.lap + (S.open + S.lap) * f * f; };
    const heights = [...Array.from({ length: S.rows[0] }, (_, j) => S.top + (S.buttons[1] - S.top) * j / S.rows[0]), ...Array.from({ length: S.rows[1] + 1 }, (_, j) => S.buttons[1] + (S.hem - S.buttons[1]) * j / S.rows[1])];
    for (const y of heights) { const f = (S.top - y) / (S.top - S.hem), g = gap(y), off = S.off[0] + (S.off[1] - S.off[0]) * f, row = [];
      for (let c = 0; c <= S.cols; c++) { const a = g + (Math.PI * 2 - 2 * g) * c / S.cols, lift = g < 0 ? 0.006 * Math.max(0, 1 - (a - g) / (3 * S.lap)) : 0, t = reach(a, y) + off + lift;
        row.push({ o: [Math.sin(a) * t, y, cz + Math.cos(a) * t], i: [Math.sin(a) * (t - 0.008), y, cz + Math.cos(a) * (t - 0.008)] }); }
      grid.push(row); }
    let tuck = null;
    if (lean !== 1) { const fade = Math.min(1, lean / TUCK_FADE), a = TUCK * fade * (plumb(form, lean) - plumb(form, 1)), c = Math.cos(a), sn = Math.sin(a);
      tuck = (verts, i) => { const y = verts[i + 1] - S.top, z = verts[i + 2] - cz; verts[i + 1] = S.top + y * c - z * sn; verts[i + 2] = cz + y * sn + z * c;
        // (and never into the body it swung toward: pushed back out to stand just off it)
        const x = verts[i], dz = verts[i + 2] - cz, r = Math.hypot(x, dz), least = out(Math.atan2(x, dz), verts[i + 1] + 0.01, verts[i + 1] - 0.01) + S.off[0];
        if (r > 1e-6 && r < least) { verts[i] = x / r * least; verts[i + 2] = cz + dz / r * least; } };
      // Fit each shared corner once before splitting it for the separate face normals.
      for (const row of grid) for (const point of row) { tuck(point.o, 0); tuck(point.i, 0); }
    }
    const rows = grid.length - 1;
    for (let j = 0; j < rows; j++) for (let c = 0; c < S.cols; c++) { const A = grid[j][c], B = grid[j][c + 1], C2 = grid[j + 1][c + 1], D = grid[j + 1][c];
      faces.push({ i: [push(A.o), push(D.o), push(C2.o), push(B.o)], color: shell }, { i: [push(A.i), push(B.i), push(C2.i), push(D.i)], color: edge }); }
    const detailStart = verts.length;
    // the centre back seam, from under the collar down the back to the skirt, then on down the skirt to the vent: a
    // flap lapped over from the right, its edge proud, from the hem up a third of the way
    const seam = (y0, y1, out, w, col, dx = 0) => { const n = Math.max(2, Math.round((y0 - y1) / 0.03)); let prev = null;
      for (let j = 0; j <= n; j++) { const y = y0 + (y1 - y0) * j / n, t = out(y), row = [push([dx - w, y, cz - t]), push([dx + w, y, cz - t])]; if (prev) faces.push({ i: [prev[0], prev[1], row[1], row[0]], color: col }); prev = row; } };
    const backAt = (y) => { const q = W.side(y, cz, 0, -1); return (q ? cz - q.p[2] : 0.3) + 0.006; };
    const skirtOut = (a, y) => { const f = (S.top - y) / (S.top - S.hem), g = gap(y), lift = g < 0 ? 0.006 * Math.max(0, 1 - (a - g) / (3 * S.lap)) : 0; return reach(a, y) + S.off[0] + (S.off[1] - S.off[0]) * f + lift + 0.003; }, skirtAt = (y) => skirtOut(Math.PI, y);
    const vent = S.hem + (S.top - S.hem) / 3;
    seam(0.94, S.top, backAt, 0.005, edge); seam(S.top, vent, skirtAt, 0.005, edge);
    seam(vent, S.hem, (y) => skirtAt(y) + 0.004, 0.035, shell, 0.03); seam(vent, S.hem, (y) => skirtAt(y) + 0.0045, 0.004, edge, -0.004);
    // a flap pocket over each hip: the flap proud of the skirt, its top edge a shade darker
    for (const s of [1, -1]) { const a0 = s * 0.95, a1 = s * 1.4, y0 = -0.02, y1 = k === "quartet" ? -0.035 : -0.075, at = (a, y, d) => { const t = skirtOut(a, y) - 0.003 + d; return push([Math.sin(a) * t, y, cz + Math.cos(a) * t]); };
      for (let c = 0; c < 4; c++) { const b0 = a0 + (a1 - a0) * c / 4, b1 = a0 + (a1 - a0) * (c + 1) / 4, q = [at(b0, y0, 0.006), at(b0, y1, 0.006), at(b1, y1, 0.006), at(b1, y0, 0.006)], e = [at(b0, y0 + 0.006, 0.006), at(b0, y0, 0.006), at(b1, y0, 0.006), at(b1, y0 + 0.006, 0.006)];
        faces.push({ i: s < 0 ? q.slice().reverse() : q, color: shell }, { i: s < 0 ? e.slice().reverse() : e, color: edge }); } }
    // the two buttons, the same disc each, on the lapping front's edge
    for (const by of k === "quartet" ? S.buttons.slice(0, 1) : S.buttons) { const B = M().prism(Array.from({ length: 10 }, (_, a) => [Math.cos(a / 10 * Math.PI * 2) * 0.02, by + Math.sin(a / 10 * Math.PI * 2) * 0.02]), 0.01, P[1]), bz = cz + skirtOut(0, by) + 0.004, base = verts.length / 3;
      for (let i = 0; i < B.verts.length; i += 3) verts.push(B.verts[i], B.verts[i + 1], B.verts[i + 2] + bz);
      for (const f of B.faces) faces.push({ ...f, i: f.i.map((n) => n + base) }); }
    if (tuck) for (let i = detailStart; i < verts.length; i += 3) tuck(verts, i);
    // the hem and the two front edges, closing the cloth's thickness
    for (let c = 0; c < S.cols; c++) { const A = grid[rows][c], B = grid[rows][c + 1]; faces.push({ i: [push(A.o), push(A.i), push(B.i), push(B.o)], color: edge }); }
    for (let j = 0; j < rows; j++) for (const c of [0, S.cols]) { const A = grid[j][c], D = grid[j + 1][c], q = [push(A.o), push(D.o), push(D.i), push(A.i)]; faces.push({ i: c === 0 ? q : q.reverse(), color: edge }); }
    const made = renormal({ verts, faces, lines: [] }); made.outline = NO_OUTLINE; made.characterPart = true; skirts.set(key, M().packed(made)); return made; };
  // A suit's trouser legs, each in its bone's own frame: the thigh's from above the knee tapering to the shin's width, and
  // the shin's one straight tube from the knee to a hem just over the foot, so the cloth falls straight past the knee's
  // pinch and the calf rather than following them. Their sections are the leg's own, read from its mesh. Cached by
  // form, bone and suit.
  const TROUSER = { top: -0.2, knee: -0.47, shin: [0.06, -0.315], ease: 0.014, n: 20 };
  const trousers = scopedMap();
  const trouser = (form, bone, k) => { const key = form + "/" + bone + "/" + suitCloth(k); if (trousers.has(key)) return trousers.get(key);
    const R = ref(form), col = hex(palette(k)[4]), T = TROUSER, verts = [], faces = [], push = (p) => { verts.push(...p); return verts.length / 3 - 1; };
    const section = (geo, y, d = 0.03) => { const V = geo.verts; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < V.length; i += 3) if (Math.abs(V[i + 1] - y) < d) { x0 = Math.min(x0, V[i]); x1 = Math.max(x1, V[i]); z0 = Math.min(z0, V[i + 2]); z1 = Math.max(z1, V[i + 2]); }
      return { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, rx: (x1 - x0) / 2 + T.ease, rz: (z1 - z0) / 2 + T.ease }; };
    const shinGeo = R[bone === "legR" || bone === "shinR" ? "shinR" : "shinL"].geometry; let calf = { cx: 0, cz: 0, rx: 0, rz: 0 };
    for (let y = T.shin[0]; y >= T.shin[1]; y -= 0.02) { const s = section(shinGeo, y); calf = { cx: 0, cz: 0, rx: Math.max(calf.rx, Math.abs(s.cx) + s.rx), rz: Math.max(calf.rz, Math.abs(s.cz) + s.rz) }; }
    // A single satin braid down the outer seam of each dinner trouser.
    const braid = k === "quartet" ? hex("#393940") : null;
    const outside = bone.endsWith("R") ? T.n * 0.75 : T.n * 0.25;
    const tube = (rows) => { for (let j = 0; j + 1 < rows.length; j++) for (let c = 0; c < T.n; c++) { const at = (row, c) => { const a = c / T.n * Math.PI * 2, s = row.s; return push([s.cx + Math.sin(a) * s.rx, row.y, s.cz + Math.cos(a) * s.rz]); };
      const panel = (from, to, color) => faces.push({ i: [at(rows[j], from), at(rows[j + 1], from), at(rows[j + 1], to), at(rows[j], to)], color });
      if (braid && c === outside) { panel(c, c + 0.35, braid); panel(c + 0.35, c + 1, col); }
      else panel(c, c + 1, col); } };
    if (bone === "legR" || bone === "legL") { const thigh = R[bone].geometry, a = section(thigh, T.top), rows = [];
      for (let j = 0; j <= 6; j++) { const t = j / 6, y = T.top + (T.knee - T.top) * t, e = t * t * (3 - 2 * t); rows.push({ y, s: { cx: a.cx + (0 - a.cx) * e, cz: a.cz + (0 - a.cz) * e, rx: a.rx + (calf.rx + 0.006 - a.rx) * e, rz: a.rz + (calf.rz + 0.006 - a.rz) * e } }); }
      // (rounded over the knee, so a bent knee shows cloth rather than the tube's open end)
      const k = rows[rows.length - 1].s; for (const [dy, f] of [[0.04, 0.86], [0.07, 0.55], [0.085, 0.2]]) rows.push({ y: T.knee - dy, s: { ...k, rx: k.rx * f, rz: k.rz * f } });
      tube(rows); }
    else tube([[0.085, 0.2], [0.07, 0.55], [0.04, 0.86]].map(([dy, f]) => ({ y: T.shin[0] + dy, s: { ...calf, rx: calf.rx * f, rz: calf.rz * f } }))
      .concat([{ y: T.shin[0], s: calf }, { y: T.shin[1] + 0.03, s: calf }, { y: T.shin[1], s: { ...calf, rx: calf.rx + 0.008, rz: calf.rz + 0.008 } }]));
    const made = renormal({ verts, faces, lines: [] }); made.outline = NO_OUTLINE; made.characterPart = true; trousers.set(key, M().packed(made)); return made; };
  // A suit's sleeve end, in the forearm's frame: standing a little proud of the arm over the shirt's cuff, its edge a
  // shade darker. Cached by form, bone and suit.
  const SLEEVE_END = { top: -0.4, end: -0.452, out: 0.01 };
  const sleeves = scopedMap();
  const sleeve = (form, bone, k) => { const key = form + "/" + bone + "/" + suitCloth(k); if (sleeves.has(key)) return sleeves.get(key);
    const R = ref(form), P = palette(k), geo = R[bone].geometry, V = geo.verts, verts = [], faces = [], push = (p) => { verts.push(...p); return verts.length / 3 - 1; };
    // the mesh's reach from (cx, cz) toward angle a, among points near one height
    const near = (y) => { const out = []; for (let i = 0; i < V.length; i += 3) if (Math.abs(V[i + 1] - y) < 0.03) out.push([V[i], V[i + 2]]); return out; };
    const reachOf = (pts, cx, cz, a) => { let best = 0; for (const [x, z] of pts) { const dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz); let da = Math.abs(Math.atan2(dx, dz) - a); if (da > Math.PI) da = Math.PI * 2 - da; if (da < 0.25 && d * Math.cos(da) > best) best = d * Math.cos(da); } return best; };
    const band = (y0, y1, rOf, col, n) => { for (let c = 0; c < n; c++) { const a0 = c / n * Math.PI * 2, a1 = (c + 1) / n * Math.PI * 2, p = (a, y) => { const [x, z] = rOf(a, y); return push([x, y, z]); };
      faces.push({ i: [p(a0, y0), p(a0, y1), p(a1, y1), p(a1, y0)], color: col }); } };
    const E = SLEEVE_END, r0 = reachOf(near(E.top), 0, 0, 0) + E.out, r1 = reachOf(near(E.end), 0, 0, 0) + E.out;
    band(E.top, E.end, (a, y) => { const r = y === E.top ? r0 : r1; return [Math.sin(a) * r, Math.cos(a) * r]; }, hex(P[0]), 24);
    band(E.end, E.end - 0.001, (a, y) => { const r = y === E.end ? r1 : r1 - E.out - 0.004; return [Math.sin(a) * r, Math.cos(a) * r]; }, hex(P[1]), 24);
    const made = renormal({ verts, faces, lines: [] }); made.outline = NO_OUTLINE; made.characterPart = true; sleeves.set(key, M().packed(made)); return made; };
  // A suit's tie, modelled on the old box torso's front (its knot at the collar, its blade ending in a point at the
  // bottom of the chest) and wrapped on like a vest. Cached by suit.
  // (`k` a B.C.A. suit's number, or the name of one of the Ember Den's JACKETS)
  const ties = sources(), palette = (k) => typeof k === "number" ? SUITS[k] : JACKETS[k];
  const tie = (k) => ties.get(k) || ties.set(k, (() => { const P = palette(k), z = 0.312, d = 0.012, at = (g) => { const V = g.verts; for (let i = 2; i < V.length; i += 3) V[i] += z; return g; };
    return M().merge(at(M().prism([[-0.04, 1.0], [0.04, 1.0], [0.06, 1.065], [-0.06, 1.065]], d * 1.4, P[8])), at(M().prism([[0, 0.37], [0.07, 0.43], [0.04, 1.0], [-0.04, 1.0], [-0.07, 0.43]], 0.004, P[3])),
      // (a lining a little behind the blade, its faces split another way, so a hairline crack where the wrap splits the
      // blade's faces unevenly shows the tie again, never the shirt)
      (() => { const g = M().prism([[0.04, 1.0], [-0.04, 1.0], [-0.07, 0.43], [0, 0.37], [0.07, 0.43]], 0.004, P[3]), V = g.verts; for (let i = 2; i < V.length; i += 3) V[i] += z - 0.006; return g; })()); })());
  // A suit's front, as a sports jacket's: the shirt in a deep V from the collar down to the button at the waist, a notched lapel each
  // side faced a shade lighter than the jacket, rolling from its notch down to a point at the top button (the skirt's) where the two
  // cross; modelled on the old box torso's front and wrapped on. Cached by suit.
  // Build the formal shirt, peaked facings and bow on the same pattern as the
  // jacket. The dresser fits them to the chest at each stance.
  const tuxedoFacings = () => {
    const m = M(), shirt = JACKETS.quartet[2], satin = "#393a43", silk = "#803349", pieces = [];
    const panel = (points, z, color, depth = 0.006) => pieces.push(m.moved(m.prism(points, depth, color, 0.16), 0, 0, z));
    panel([[0, 0.32], [0.244, 1.105], [-0.244, 1.105]], 0.304, shirt);
    for (const sign of [-1, 1]) {
      const fold = (points, z, color) => {
        const half = points.map(([x, y]) => [sign * x, y]);
        panel(sign < 0 ? half.reverse() : half, z, color);
      };
      fold([[0.002, 0.314], [0.068, 0.373], [0.376, 0.934], [0.422, 1.031],
        [0.285, 0.982], [0.189, 1.075]], 0.34, satin);
      fold([[0.189, 1.075], [0.285, 0.982], [0.35, 1.084], [0.247, 1.105]], 0.34, satin);
      fold([[0.023, 0.952], [0.124, 0.811], [0.225, 1.022], [0.098, 1.049]], 0.326, "#f6f1e6");
      fold([[0.018, 0.815], [0.159, 0.781], [0.169, 0.881], [0.144, 0.907], [0.018, 0.863]], 0.377, silk);
    }
    panel([[-0.033, 0.806], [0.033, 0.806], [0.038, 0.875], [-0.038, 0.875]], 0.399, "#4c1b2b", 0.019);
    for (const y of [0.466, 0.593, 0.725])
      panel([[0, y - 0.015], [0.014, y], [0, y + 0.015], [-0.014, y]], 0.333, "#36343a");
    panel([[0.326, 0.731], [0.516, 0.751], [0.516, 0.778], [0.326, 0.758]], 0.319, satin);
    panel([[0.351, 0.759], [0.497, 0.776], [0.485, 0.805], [0.351, 0.786]], 0.316, shirt);
    return m.merge(...pieces);
  };
  const fronts = sources();
  const front = (k) => fronts.get(k) || fronts.set(k, (() => {
    if (k === "quartet") return tuxedoFacings();
    const P = palette(k), at = (g, z) => { const V = g.verts; for (let i = 2; i < V.length; i += 3) V[i] += z; return g; };
    const side = (pts, s) => s > 0 ? pts : pts.map(([x, y]) => [-x, y]).reverse(), parts = [at(M().prism([[0, 0.37], [0.22, 1.1], [-0.22, 1.1]], 0.006, P[2]), 0.303)];
    const facing = "#" + [1, 3, 5].map((n) => Math.round(parseInt(P[0].slice(n, n + 2), 16) * 0.93 + 255 * 0.07).toString(16).padStart(2, "0")).join("");
    // (each lapel lined a little behind with its faces split another way, so a hairline crack where the wrap splits a
    // face unevenly shows the lapel again, never the shirt; the wearer's left lapel over the right, both over the tie)
    const lined = (pts, z) => { const turned = pts.slice(2).concat(pts.slice(0, 2)); return [at(M().prism(pts, 0.012, facing), z), at(M().prism(turned, 0.004, facing), z - 0.005)]; };
    for (const s of [1, -1]) parts.push(...lined(side([[-0.015, 0.295], [0.045, 0.33], [0.37, 0.89], [0.29, 0.935], [0.185, 0.995]], s), s > 0 ? 0.34 : 0.336),
      ...lined(side([[0.185, 0.995], [0.29, 0.935], [0.33, 1.1], [0.22, 1.1]], s), 0.336));
    // the breast pocket's welt on the wearer's left, a white pocket square peeking over it
    parts.push(at(M().prism([[0.34, 0.75], [0.58, 0.78], [0.58, 0.82], [0.34, 0.79]], 0.008, P[1]), 0.318), at(M().prism([[0.38, 0.79], [0.42, 0.87], [0.47, 0.81], [0.52, 0.885], [0.555, 0.815]], 0.006, P[2]), 0.312));
    return M().merge(...parts); })());
  // The lab coat's ID badge on the right of the chest (a card on a clip, with its photo, a teal band and name lines) and
  // its zipper down the middle of the front from the collar to the hem (a tape each side, metal teeth between and the
  // slider near the top with its pull), each modelled on the old box torso's front and wrapped on. Built once.
  let labKitGeo = null, zipperGeo = null;
  const labKit = () => labKitGeo || (labKitGeo = (() => { const b = (w, h, d, color, x, y, z) => M().box({ w, h, d, color, offset: { x, y, z } }), F = 0.302, bx = -0.32, by = 0.66, K = 1.8;
    const g = M().merge(b(0.15, 0.19, 0.008, "#f7f6ee", bx, by, F + 0.004), b(0.15, 0.04, 0.003, "#3fae8a", bx, by + 0.075, F + 0.009), b(0.06, 0.066, 0.003, "#7d8a90", bx - 0.034, by + 0.012, F + 0.009),
      b(0.05, 0.012, 0.003, "#2b3236", bx + 0.033, by + 0.03, F + 0.009), b(0.05, 0.012, 0.003, "#2b3236", bx + 0.033, by + 0.004, F + 0.009), b(0.12, 0.012, 0.003, "#2b3236", bx, by - 0.055, F + 0.009),
      b(0.045, 0.045, 0.014, "#a9b2b6", bx, by + 0.11, F + 0.007)), V = g.verts;
    for (let i = 0; i < V.length; i += 3) { V[i] = bx + (V[i] - bx) * K; V[i + 1] = by + (V[i + 1] - by) * K; V[i + 2] = F + (V[i + 2] - F) * 1.4; }
    return g; })());
  const zipper = () => zipperGeo || (zipperGeo = (() => { const b = (w, h, d, color, x, y, z) => M().box({ w, h, d, color, offset: { x, y, z } }), F = 0.302, top = 1.08, end = 0.0, parts = [];
    // (made about twice as wide as it is to show: the wrap narrows what lies across the chest)
    for (const s of [-1, 1]) parts.push(b(0.05, top - end, 0.005, "#cfcab4", s * 0.035, (top + end) / 2, F + 0.002));
    for (let y = end + 0.012, k = 0; y < top - 0.012; y += 0.022, k++) parts.push(b(0.03, 0.014, 0.008, "#8e959a", (k % 2 ? 1 : -1) * 0.008, y, F + 0.006));
    parts.push(b(0.07, 0.075, 0.018, "#7c8388", 0, top - 0.24, F + 0.012), b(0.04, 0.1, 0.008, "#b7bdc0", 0, top - 0.32, F + 0.024));
    return M().merge(...parts); })());
  const FINE = 0.035, LABKIT = { edge: FINE, rigid: (x, y, z) => z > 0.3 && Math.abs(y - 0.66) < 0.4 ? 1 : 0, rigidScale: 1, rigidLift: 0.004 };
  // The clean-room hood's visor, in the head's frame: a clear shield curving round the face, in the game's glass, framed
  // in white along its top and bottom. Built once; the glass is two-sided.
  let visorGeo = null;
  const visor = () => visorGeo || (visorGeo = (() => { const cz = 0.15, rx = 0.34, rz = 0.52, y0 = -0.03, y1 = 0.56, A = 1.3, n = 18, rows = 6;
    const at = (a, r = 0) => [Math.sin(a) * (rx + r), cz + Math.cos(a) * (rz + r)];
    const glass = { verts: [], faces: [], lines: [] }, push = (g, p) => { g.verts.push(...p); return g.verts.length / 3 - 1; };
    const grid = []; for (let j = 0; j <= rows; j++) { grid.push([]); for (let k = 0; k <= n; k++) { const [x, z] = at(-A + 2 * A * k / n); grid[j].push(push(glass, [x, y0 + (y1 - y0) * j / rows, z])); } }
    const tint = hex("#d5ece8");
    for (let j = 0; j < rows; j++) for (let k = 0; k < n; k++) { const q = [grid[j][k], grid[j][k + 1], grid[j + 1][k + 1], grid[j + 1][k]]; glass.faces.push({ i: q, color: tint }, { i: q.slice().reverse(), color: tint }); }
    glass.glassOpacity = 0.18; glass.castShadow = false; glass.smooth = true; glass.outline = NO_OUTLINE; glass.characterPart = true;
    const frame = { verts: [], faces: [], lines: [] }, white = hex("#f6f5ee");
    for (const [ya, yb] of [[y1 - 0.004, y1 + 0.03], [y0 - 0.03, y0 + 0.004]]) for (let k = 0; k < n; k++) { const a0 = -A + 2 * A * k / n, a1 = -A + 2 * A * (k + 1) / n, [x0, z0] = at(a0, 0.012), [x1, z1] = at(a1, 0.012), [u0, w0] = at(a0, -0.03), [u1, w1] = at(a1, -0.03);
      frame.faces.push({ i: [push(frame, [x0, ya, z0]), push(frame, [x1, ya, z1]), push(frame, [x1, yb, z1]), push(frame, [x0, yb, z0])], color: white },
        { i: [push(frame, [u0, yb, w0]), push(frame, [x0, yb, z0]), push(frame, [x1, yb, z1]), push(frame, [u1, yb, w1])], color: white },
        { i: [push(frame, [u1, ya, w1]), push(frame, [x1, ya, z1]), push(frame, [x0, ya, z0]), push(frame, [u0, ya, w0])], color: white }); }
    frame.outline = NO_OUTLINE; frame.characterPart = true;
    return { glass, frame }; })());

  // ---- Hats ----
  // Does a hat enclose the head? Every point of the head from the hat's lowest edge up, carried into the hat's frame:
  // where the hat has a wall at the point's height in its direction from the hat's axis, the point must be inside it by
  // `margin`; where it has none (below its rim that way), the hat must still be over it.
  const hatTris = new WeakMap();
  const encloses = (hatGeo, headGeo, pos, s, margin = 0.01) => { let T = hatTris.get(hatGeo); if (!T) { T = []; const G = hatGeo.verts; for (const f of hatGeo.faces) for (let k = 1; k + 1 < f.i.length; k++) T.push([f.i[0], f.i[k], f.i[k + 1]].map((n) => [G[n * 3], G[n * 3 + 1], G[n * 3 + 2]])); hatTris.set(hatGeo, T); }
    const hb = boundsOf(hatGeo), G = hatGeo.verts, mid = (hb.min[1] + hb.max[1]) / 2; let cz0 = 1e9, cz1 = -1e9; for (let i = 0; i < G.length; i += 3) if (G[i + 1] > mid) { cz0 = Math.min(cz0, G[i + 2]); cz1 = Math.max(cz1, G[i + 2]); }
    const ax = [0, (cz0 + cz1) / 2], V = headGeo.verts; let bad = 0;
    for (let i = 0; i < V.length; i += 3) { const q = [(V[i] - pos[0]) / s, (V[i + 1] - pos[1]) / s, (V[i + 2] - pos[2]) / s]; if (q[1] < hb.min[1] + 0.01) continue;
      let up = false, out = 0; const d = [q[0] - ax[0], 0, q[2] - ax[1]], l = Math.hypot(d[0], d[2]) || 1, dir = [d[0] / l, 0, d[2] / l], o = [ax[0], q[1], ax[1]];
      for (const t of T) { if (t[0][1] < q[1] && t[1][1] < q[1] && t[2][1] < q[1]) continue; if (!up && rayHit(q, [0, 1, 0], t) > 0) up = true; const k = rayHit(o, dir, t); if (k > out) out = k; }
      const miss = out > 0 ? Math.max(0, l + margin / s - out) : up ? 0 : 1; if (miss > 0) bad++; }
    return bad; };
  // A hat on the new head: its lowest edge just above the brow (BROW, the top of the eyes being 0.45 in the head's frame),
  // its crown (the hat's upper half, so a cap's peak is left out) centred over the head there front to back, and the
  // smallest size from SNUG up, 3% at a time, that encloses the head. Cached by hat and head.
  // The fits of every hat the game puts on a gorilla, baked by scripts/clanker/hats.mjs (run it again when a hat or the
  // head changes): each keyed by the hat's and head's geometry `print`, [scale, x, y, z]. A hat not in it (a new or
  // changed one) is fitted as before.
  // HATS-BEGIN
  const HATS = {
    "1572:1892.2708:386.2677|9624:9759.9776:336.2238": [0.9689637095071122,0,-0.08975066119018194,0.0960921774295733],
    "2424:3434.2404:349.0868|9624:9759.9776:336.2238": [0.9133412286804714,0,0.005851671496948874,0.06559727912248557],
    "2820:3966.5643:428.6844|9624:9759.9776:336.2238": [0.9407414655408856,0,-0.016751575215354253,0.05952003972867406],
    "768:706.1088:132.4177|9624:9759.9776:336.2238": [0.8114918520100001,0,0.03367948139449989,0.10554048887940004],
    "348:61.1200:3.6874|9624:9759.9776:336.2238": [0.9407414655408856,0,0.49881482931081766,0.10484107305910355],
    "792:93.3400:29.8982|9624:9759.9776:336.2238|0.05": [0.8867390569713315,0,0.4566021717091399,0.1985669528485666]
  };
  // HATS-END
  const print = (geo) => { const V = geo.verts; let a = 0, b = 0; for (let i = 0; i < V.length; i += 3) { a += V[i] + V[i + 1] * 3 + V[i + 2] * 7; b += V[i + 1] * V[i + 1]; } return V.length + ":" + a.toFixed(4) + ":" + b.toFixed(4); };
  const BROW = 0.48, SNUG = 0.7, hatFits = new WeakMap();
  const hatFit = (headGeo, geometry, drop = 0) => { let per = hatFits.get(geometry); if (!per) hatFits.set(geometry, per = new WeakMap()); let fits = per.get(headGeo); if (!fits) per.set(headGeo, fits = {}); let fit = fits[drop]; if (fit) return fit;
    const baked = HATS[print(geometry) + "|" + print(headGeo) + (drop ? "|" + drop : "")]; if (baked) { fit = fits[drop] = { s: baked[0], pos: [baked[1], baked[2], baked[3]] }; return fit; }
    const hb = boundsOf(geometry), V = geometry.verts, mid = (hb.min[1] + hb.max[1]) / 2; let cz0 = 1e9, cz1 = -1e9;
    for (let i = 0; i < V.length; i += 3) if (V[i + 1] > mid) { cz0 = Math.min(cz0, V[i + 2]); cz1 = Math.max(cz1, V[i + 2]); }
    const crownZ = (cz0 + cz1) / 2, H = headGeo.verts; let z0 = 1e9, z1 = -1e9; for (let i = 0; i < H.length; i += 3) if (H[i + 1] >= BROW) { z0 = Math.min(z0, H[i + 2]); z1 = Math.max(z1, H[i + 2]); }
    const headZ = (z0 + z1) / 2, posOf = (s) => [0, BROW - drop - hb.min[1] * s, headZ - crownZ * s];
    let s = SNUG, k = 0; while (encloses(geometry, headGeo, posOf(s), s) && k++ < 30) s *= 1.03;
    fit = fits[drop] = { s, pos: posOf(s) }; return fit; };

  // What sat on the old head's face (the Ember Den's sunglasses and earpiece), on the new one's: the old eye line
  // (y 0.39) at the new one (0.33, under the brow), the old brow's front (z 0.395) at the new face's (0.53), narrowed to the new head's
  // depth and height but kept wide enough that what reached round its sides still does.
  const FACE = { position: { x: 0, y: 0.05, z: 0.246 }, scale: { x: 0.9, y: 0.72, z: 0.72 } };

  // ---- Held things ----
  // The new fist, in the forearm's frame: its middle, its bottom and top; its hole runs along x, which hanging points
  // ahead on the right forearm and behind on the left.
  const FIST = { y: -0.66, z: -0.03, bottom: -0.761, top: -0.55 };
  // Each form's sideways axis (the belly's x) in each upper arm's frame, standing: the axis an elbow bends about.
  const elbows = {};
  const elbowAxes = (form) => { if (elbows[form]) return elbows[form]; const r = ref(form), out = {}, B = r.abdomen.world, bl = Math.hypot(B[0], B[1], B[2]), ax = [B[0] / bl, B[1] / bl, B[2] / bl];
    for (const fore of ["foreR", "foreL"]) { const P = r[fore].parent.world, k = [0, 1, 2].map((c) => { const l = Math.hypot(P[c * 4], P[c * 4 + 1], P[c * 4 + 2]); return (P[c * 4] * ax[0] + P[c * 4 + 1] * ax[1] + P[c * 4 + 2] * ax[2]) / l; }); out[fore] = k; }
    return elbows[form] = out; };

  // ---- Looks: one rig each ----
  // A look's key: its form, an outfit painted over it (":lab"), and a side of a veil it is clipped to ("~coat-out").
  // The outfit's own pieces go on with it: the lab's visor, zipper and badge, a suit's front and tie.
  const PIECES = {
    lab: (r, form, add) => { const v = visor(); add(r.head, v.glass); add(r.head, v.frame); add(r.abdomen, wrap(form, zipper(), { drape: false, edge: FINE })); add(r.abdomen, wrap(form, labKit(), LABKIT)); }
  };
  // (the old box's chest width all the way down, so the V runs straight to the button rather than widening where the
  // old box narrowed to its waist)
  const SUIT_WRAP = { edge: FINE, gap: 0.006, hug: 0.3, surfaceNormals: true, oldHx: 0.6 };
  // (the tie a little off the shirt and thin, so it lies between the shirt and the lapels: under the jacket where they
  // cross it)
  const TIE_WRAP = { ...SUIT_WRAP, gap: 0.0095 };
  // A suit's front and tie lie over the chest, which a leaning body (a dealer over its rail: its stance a share of the way
  // to all fours) raises its belly into: they are fitted again for each of LEANS (`leans`), and the dresser shows the one
  // nearest the body's stance (`after`), as the body shows the torso weld nearest it. The belt (`leans` null) is hidden
  // while the body leans: the jacket hangs over it then.
  // (down to all fours, so a gorilla walking on its knuckles wears a skirt fitted to that, never a dealer's half-lean one
  // standing out behind its hips)
  // A jacket's skirt is left off once the body bends further over than a dealer leans over its table (poker-deal.js's
  // LEAN, the 0.8 fit), at or below BENT, so it is gone well before the gorilla is on all fours.
  const LEANS = [1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.1, 0], LEAN_SLACK = 0.07, BENT = 0.75;
  const leanOf = (t) => { let best = LEANS[0]; for (const l of LEANS) if (Math.abs(l - t) < Math.abs(best - t)) best = l; return best; };
  // Keep the same fitted positions and normals. Only the shirt and pocket
  // square change colour. The tie is a separate piece on both looks.
  const jazzFronts = new WeakMap();
  const fittedFront = (form, k, t = 1) => {
    const fit = wrap(form, front(suitCloth(k)), SUIT_WRAP, t);
    if (k !== "jazz") return fit;
    if (jazzFronts.has(fit)) return jazzFronts.get(fit);
    const [r, g, b] = hex(JACKETS.poker[2]), shirt = hex(JACKETS.jazz[2]);
    const faces = facesOf(fit).map(f => f.color[0] === r && f.color[1] === g && f.color[2] === b ? { ...f, color: shirt } : f);
    const jazz = M().packed({ ...fit, faces });
    jazzFronts.set(fit, jazz);
    return jazz;
  };
  // An outfit's chest cloth as fitted at a lean `t`: its front, its tie and a jacket's skirt, each a maker (LEAN_PIECES).
  const LEAN_PIECES = {};
  // The dresser hides the skirt at BENT and below. Those poses never need its fitting rays.
  const leanPieces = (k, jacket) => (form) => [(t) => fittedFront(form, k, t), ...(palette(k)[3] ? [(t) => wrap(form, tie(k), TIE_WRAP, t)] : []), ...(jacket ? [(t) => t > BENT && skirt(form, k, t)] : [])];
  const suitBelt = (form, k, P) => belt(form, k === "quartet"
    ? { y: SUIT_BELT, color: P[6], h: 0.078, buckle: false }
    : { y: SUIT_BELT, color: P[6], brass: P[7], h: 0.04 });
  const suitPieces = (k, jacket = true) => (r, form, add) => { const P = palette(k);
    add(r.abdomen, fittedFront(form, k), (t) => fittedFront(form, k, t)); if (P[3]) add(r.abdomen, wrap(form, tie(k), TIE_WRAP), (t) => wrap(form, tie(k), TIE_WRAP, t));
    for (const bone of ["legR", "legL", "shinR", "shinL"]) add(r[bone], trouser(form, bone, k));
    if (!jacket) return;
    add(r.abdomen, suitBelt(form, k, P), null); add(r.abdomen, skirt(form, k), (t) => skirt(form, k, t), BENT);
    for (const bone of ["foreR", "foreL"]) add(r[bone], sleeve(form, bone, k)); };
  SUITS.forEach((P, k) => { PIECES["suit" + k] = suitPieces(k); LEAN_PIECES["suit" + k] = leanPieces(k, true); });
  for (const k of Object.keys(JACKETS)) { PIECES[k] = suitPieces(k, k !== "waiter"); LEAN_PIECES[k] = leanPieces(k, k !== "waiter"); }
  PIECES.staff = (r, form, add) => add(r.abdomen, belt(form, { y: 0.03, back: 0.03, h: 0.035, off: 0.006, color: "#f2b63e", buckle: false }));
  const parse = (key) => { const t = key.indexOf("~"), base = t < 0 ? key : key.slice(0, t), c = base.indexOf(":");
    return { form: c < 0 ? base : base.slice(0, c), outfit: c < 0 ? "" : base.slice(c + 1), side: t < 0 ? "" : key.slice(t + 1) }; };
  // a look's form, kept by key so the pose path reads it without making a string (the looks are a few fixed keys)
  const FORMS = new Map();
  const formOf = (key) => { let f = FORMS.get(key); if (f === undefined) FORMS.set(key, f = parse(key).form); return f; };
  const outfitWelds = sources();
  // A rig of a look, made off the scene: `outlines(r)` (the body's stand-ins) before it is painted, so its painted and
  // clipped copies keep them; `plane(side)` the clip plane a side names.
  const rig = (key, outlines, plane) => { const { form, outfit, side } = parse(key), r = CM().rig(CM().sets.B, form); outlines(r);
    if (outfit) paint(r, outfit, form);
    if (side) clip(r, plane(side));
    else if (outfit && r.weldGeos) {
      // Unclipped copies of a look use the same painted bellies and seam
      // edges. Share their fixed slots, never the rig or its moving sleeve.
      // A later rig can start with more of the base form already prepared.
      let pool = outfitWelds.get(key);
      if (!pool) outfitWelds.set(key, pool = { meshes: r.weldGeos, edges: r.weldEdges });
      else {
        for (let i = 0; i < r.weldGeos.length; i++) if (r.weldGeos[i] && !pool.meshes[i]) {
          pool.meshes[i] = r.weldGeos[i]; pool.edges[i] = r.weldEdges[i];
        }
        r.weldGeos = pool.meshes; r.weldEdges = pool.edges;
      }
      r.sharedWelds = true;
    }
    r.look = key; return r; };
  // The outfit's pieces, put on a rig once the body has listed its nodes (they are not posed with it).
  const dressUp = (r, plane) => { const { form, outfit, side } = parse(r.look); if (!outfit || !PIECES[outfit]) return;
    const p = side ? plane(side) : null;
    PIECES[outfit](r, form, (bone, geometry, leans, below) => { const node = createNode({ geometry: p ? clipped(geometry, p) : geometry }); addChild(bone, node);
      if (leans !== undefined) { if (!r.leanWear) { r.leanWear = []; r.leanT = 1; } r.leanWear.push({ node, leans, plane: p, below, piece: leans ? r.leanWear.filter((w) => w.leans).length : -1 }); } }); };
  // The looks' lean fits (`form:outfit@t`; the standing ones are made as a rig is dressed): the pieces themselves, in
  // LEAN_PIECES' order, so a fit is never called ready once they are gone, or null while they are being made. A scene that
  // knows its gorilla's lean fits it while it builds (`prepareLean`, the dealers'); any other is fitted a piece a task
  // (BL.buildTasks), never inside a frame, the fit shown meanwhile kept, and no further once its scene is left.
  const leanFits = scopedMap();
  const leanKey = (form, outfit, t) => form + ":" + outfit + "@" + t;
  const fitLean = function* (form, outfit, t, slice, asked = false) { const key = leanKey(form, outfit, t), fit = [], pause = BL.buildTasks ? BL.buildTasks.pause : function* () {};
    // (sliced, it yields before its first piece: BL.buildTasks.run takes its first step at once, inside the frame asking)
    if (slice) yield* pause(slice);
    for (const make of LEAN_PIECES[outfit](form)) { if (asked && !leanFits.has(key)) return; fit.push(make(t)); yield* pause(slice); }
    if (!asked || leanFits.has(key)) leanFits.set(key, fit); };
  const prepareLean = (outfit, pitch, form = "ape") => { for (const _ of leanSteps(outfit, pitch, null, form)); };
  const leanSteps = function* (outfit, pitch, slice, form = "ape") { if (!LEAN_PIECES[outfit] || !BL.clankerBody) return; const t = leanOf(BL.clankerBody.stance(pitch));
    if (t !== 1) yield* fitLean(form, outfit, t, slice); };
  // On a continuous move the dresser can ask for every fit from standing to the deepest lean.
  const leanRangeSteps = function* (outfit, pitch, slice, form = "ape") {
    if (!LEAN_PIECES[outfit] || !BL.clankerBody) return;
    const limit = leanOf(BL.clankerBody.stance(pitch));
    for (const t of LEANS) {
      if (t < limit) break;
      if (t !== 1) yield* fitLean(form, outfit, t, slice);
    }
  };
  const fitted = (r, t) => { const { form, outfit } = parse(r.look), key = leanKey(form, outfit, t), fit = leanFits.get(key); if (fit !== undefined) return fit;
    if (!BL.buildTasks || typeof setTimeout === "undefined") { for (const _ of fitLean(form, outfit, t, null)); return leanFits.get(key); }
    leanFits.set(key, null); BL.buildTasks.run(fitLean(form, outfit, t, { until: 0, budget: 8, work: 0 }, true), BL.models.scope()).catch(() => leanFits.delete(key));
    return null; };
  // The chest's cloth fitted to the stance a rig shows (its torso weld `weld`), changed only once the stance has moved
  // LEAN_SLACK past the fit shown, so a body swaying about a step between two never flickers between them; swapped
  // through the body's `swap`, which keeps a ghost's look over it.
  const lean = (r, weld, swap) => { if (!r || !r.leanWear || weld < 0 || !r.weldGeos) return; const t = weld / (r.weldGeos.length - 1);
    if (Math.abs(t - r.leanT) < LEAN_SLACK) return; const to = leanOf(t); if (to === r.leanT) return; const fit = to === 1 ? null : fitted(r, to); if (to !== 1 && !fit) return; r.leanT = to;
    for (const w of r.leanWear) { if (!w.leans) { w.node.visible = to === 1; continue; } if (w.below !== undefined) { w.node.visible = to > w.below; if (!w.node.visible) continue; }
      const g = fit ? fit[w.piece] : w.leans(1); swap(w.node, w.plane ? clipped(g, w.plane) : g); } };

  // ---- A body's dresser ----
  const qmul = (o, a, b) => { const ax = a[0], ay = a[1], az = a[2], aw = a[3], bx = b[0], by = b[1], bz = b[2], bw = b[3];
    o[0] = aw * bx + ax * bw + ay * bz - az * by; o[1] = aw * by - ax * bz + ay * bw + az * bx; o[2] = aw * bz + ax * by - ay * bx + az * bw; o[3] = aw * bw - ax * bx - ay * by - az * bz; return o; };
  const qrot = (o, q, x, y, z) => { const qx = q[0], qy = q[1], qz = q[2], qw = q[3], tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
    o[0] = x + qw * tx + qy * tz - qz * ty; o[1] = y + qw * ty + qz * tx - qx * tz; o[2] = z + qw * tz + qx * ty - qy * tx; return o; };
  const ID = [0, 0, 0, 1], FORES = ["foreR", "foreL"], ARMS = ["armR", "armL"], SHINS = ["shinR", "shinL"];
  // A bone's turn in its rig's frame (below the rig's root), into `out`.
  const turnOf = (bone, r, out, chain) => { out[0] = out[1] = out[2] = 0; out[3] = 1; chain.length = 0;
    for (let n = bone; n && n !== r.root; n = n.parent) chain.push(n);
    for (let i = chain.length - 1; i >= 0; i--) { const q = chain[i].quaternion; if (q) qmul(out, out, q); }
    return out; };
  // A point in a bone's frame, carried into its rig's frame (below the rig's root), into `out`.
  const pointOf = (bone, r, x, y, z, out) => { out[0] = x; out[1] = y; out[2] = z;
    for (let n = bone; n && n !== r.root; n = n.parent) { const s = n.scale, q = n.quaternion || ID, p = n.position; qrot(out, q, out[0] * s.x, out[1] * s.y, out[2] * s.z); out[0] += p.x; out[1] += p.y; out[2] += p.z; }
    return out; };
  // `host`: the body's state, its clips ({ coat, suit }: agent.js's labCoatClip and suitClip) and suit colour, its scale,
  // and the lab item it holds (`item()`, the node; `grip()`, how far up it is gripped; null without one).
  // The veils' outfits made ready a few seconds after the first gorilla that crosses one is dressed, a piece a slice
  // (BL.buildTasks), so the first to walk into the lab or the office does not stall a frame fitting them.
  let warmed = false;
  const warmSteps = function* (slice) { const pause = BL.buildTasks ? BL.buildTasks.pause : function* () {};
      for (const make of [() => surface("ape"), visor, () => wrap("ape", zipper(), { drape: false, edge: FINE }), () => wrap("ape", labKit(), LABKIT),
        ...SUITS.flatMap((P, k) => [() => wrap("ape", front(k), SUIT_WRAP), () => wrap("ape", tie(k), TIE_WRAP), () => belt("ape", { y: SUIT_BELT, color: P[6], brass: P[7], h: 0.04 }), () => skirt("ape", k), ...["legR", "legL", "shinR", "shinL"].map((b) => () => trouser("ape", b, k)), ...["foreR", "foreL"].map((b) => () => sleeve("ape", b, k))])]) { make(); yield* pause(slice); } };
  const warm = () => { if (warmed || !BL.buildTasks || typeof setTimeout === "undefined") return; warmed = true;
    setTimeout(() => BL.buildTasks.run(warmSteps({ until: 0, budget: 8, work: 0 }), null).catch(() => {}), 6000); };
  // The same, at once (the body's prepareNow, for the suite's warm-ups), and as a build's steps a piece a slice (the
  // hub's, behind its curtain: each piece runs longer than a frame, so it is never fitted between frames).
  const prepareNow = () => { warmed = true; for (const _ of warmSteps(null)); };
  const prepareSteps = function* (slice) { warmed = true; yield* warmSteps(slice); };
  // An outfit worn for good (`outfit`) made ready a piece a slice (BL.buildTasks), ahead of the first body put in it: the
  // form's meshes painted in it, as the standing fitting rig shows them, and its pieces, so the step that dresses the
  // body (its rig painted, then `dressUp`) only finds them cached. The Ember Den's crowd readies its staff's so.
  const outfitSteps = function* (name, slice, form = "ape") { const pause = BL.buildTasks ? BL.buildTasks.pause : function* () {};
    if (!OUTFITS[name]) throw new Error(`clanker-dress: no outfit ${name}`);
    const r = ref(form), stack = [r.root]; yield* pause(slice);
    while (stack.length) { const n = stack.pop(); for (const c of n.children) stack.push(c); const region = n.geometry && n !== r.sleeveNode ? regionOf(r, n) : null;
      if (region) { painted(n.geometry, region, name, false, form); yield* pause(slice); } }
    for (const g of [r.chestGeo, r.chestWeld]) if (g) painted(g, "chest", name, false, form);
    if (r.weldGeos) for (const g of r.weldGeos) if (g) painted(g, "belly", name, false, form);
    yield* pause(slice);
    // the pieces: a suit's or jacket's one at a time (as `suitPieces` puts them on), any other outfit's together
    if (LEAN_PIECES[name]) { const k = name.startsWith("suit") ? Number(name.slice(4)) : name, P = palette(k), jacket = name !== "waiter";
      for (const make of LEAN_PIECES[name](form)) { make(1); yield* pause(slice); }
      for (const bone of ["legR", "legL", "shinR", "shinL"]) { trouser(form, bone, k); yield* pause(slice); }
      if (jacket) { suitBelt(form, k, P); yield* pause(slice); for (const bone of FORES) { sleeve(form, bone, k); yield* pause(slice); } } }
    else if (PIECES[name]) PIECES[name](ref(form), form, () => {}); };
  // How far either side of a veil's plane a body reaches (m): at a run its arms 1.64 ahead of its root, its legs 0.44
  // behind, with a margin.
  const STRADDLE = 1.8;
  const attach = (host) => {
    const { state, clips: veils, suitColor = 0 } = host;
    if (veils.coat || veils.suit) warm();
    const suitKey = "ape:suit" + (suitColor % SUITS.length), KEYS = { coatOut: "ape~coat-out", coatIn: "ape:lab~coat-in", suitOut: "ape~suit-out", suitIn: suitKey + "~suit-in" };
    let outfit = "", outfitKey = "ape", second = null;
    const plane = (side) => { const v = side.startsWith("coat") ? veils.coat : veils.suit; return side.endsWith("-in") ? v.inside : v.outside; };
    // The look on show, and the second one with it at a veil: the pair cut at the veil's plane only while the body
    // straddles it (within STRADDLE of it), so the body is drawn twice only crossing; nearer than the old rig's split
    // reach but clear of the plane, the whole look of the side it is on (the pair's side alone, so nothing changes as
    // the pair comes or goes).
    // (a gorilla in its code form keeps the outfit it wears for good: its suit stays cloth over the glyphs)
    const key = () => { const form = state.form || "ape"; second = null; if (form !== "ape") return outfit ? form + ":" + outfit : form;
      if (state.coatSplit && veils.coat) { if (Math.abs(state.coatAlong) < STRADDLE) { second = KEYS.coatIn; return KEYS.coatOut; } return state.coatAlong < 0 ? "ape:lab" : "ape"; }
      if (state.suitSplit && veils.suit) { if (Math.abs(state.suitAlong) < STRADDLE) { second = KEYS.suitIn; return KEYS.suitOut; } return state.suitAlong < 0 ? suitKey : "ape"; }
      return state.lab ? "ape:lab" : state.suit ? suitKey : outfitKey; };
    // What it wears and holds: { bone, node, kind, hand }, put on whichever rig shows (moved across as the look changes).
    const worn = [];
    let on = null;
    const shoulders = { armR: 0, armL: 0 };
    const twists = { foreR: 0, foreL: 0 }, bends = { foreR: 0, foreL: 0 }, bent = { foreR: 0, foreL: 0 };
    // the lab item's holder on the left fist (its transform makes the item, as the driver poses it, land in the fist)
    const holder = createNode(); holder.quaternion = [0, 0, 0, 1];
    worn.push({ bone: "foreL", node: holder, kind: "item" });
    const qa = [0, 0, 0, 1], qb = [0, 0, 0, 1], qc = [0, 0, 0, 1], pa = [0, 0, 0], pb = [0, 0, 0], chain = [];
    let itemK = 0;
    // After each pose of the rig on show (`e`, the body's entry: { r, nodes }), with the body's rigs by key, the frame's
    // step, whether the chest shows its weld and which torso weld shows: the elbows bent, the second rig in the same pose
    // (its meshes swapped through the body's `swap`, which keeps a look painted over them), and each worn piece.
    const after = (e, rigs, dt, welded, weld) => { const r = e.r, form = formOf(r.look || "ape");
      // a held lab item bends the left elbow so the fist's hole stands upright (a die hangs from the straight arm; at the
      // bench the body's own lab move has the arm)
      const item = host.item(), geo = item && item.geometry, die = geo && (geo.labKind === "die" || state.labDie), carrying = item && !die && !state.labWork ? 1 : 0;
      itemK += (carrying - itemK) * Math.min(1, dt * 6);
      bent.foreL = bends.foreL - 1.15 * itemK; bent.foreR = bends.foreR;
      if (r.armL && (bent.foreL || bent.foreR)) { const axes = elbowAxes(form);
        for (let i = 0; i < 2; i++) { const fore = FORES[i], a = bent[fore]; if (!a) continue; const k = axes[fore], s = Math.sin(a / 2); qa[0] = k[0] * s; qa[1] = k[1] * s; qa[2] = k[2] * s; qa[3] = Math.cos(a / 2); const q = r[fore].quaternion; qmul(q, qa, q); } }
      if (shoulders.armL || shoulders.armR) for (const arm of ARMS) {
        const a=shoulders[arm]/2;
        if (!a) continue;
        qa[0]=Math.sin(a);qa[1]=qa[2]=0;qa[3]=Math.cos(a);
        const q=r[arm].quaternion;qmul(q,qa,q);
      }
      // Roll around the forearm's own length after flexion so the cuff and the hand turn together.
      if (twists.foreR || twists.foreL) for (const fore of FORES) {
        const a = twists[fore] / 2;
        if (!a) continue;
        qa[0] = qa[2] = 0; qa[1] = Math.sin(a); qa[3] = Math.cos(a);
        const q = r[fore].quaternion; qmul(q, q, qa);
      }
      // On a stool the thighs keep the seated pose, while the calves and shoes hang as they do standing.
      if (state.stool) {
        const standing = ref(form);
        for (const shin of SHINS) {
          turnOf(r[shin].parent, r, qa, chain);
          qa[0] = -qa[0]; qa[1] = -qa[1]; qa[2] = -qa[2];
          turnOf(standing[shin], standing, qb, chain);
          qmul(r[shin].quaternion, qa, qb);
        }
      }
      // the second rig (the outfit's side of a veil) in the same pose
      const r2 = second && rigs[second] ? rigs[second].r : null;
      lean(r, weld, host.swap);
      if (r2) { const A = e.nodes, B = rigs[second].nodes;
        for (let i = 0; i < A.length; i++) { const a = A[i], b = B[i], qa2 = a.quaternion, qb2 = b.quaternion || (b.quaternion = [0, 0, 0, 1]);
          if (qa2) { qb2[0] = qa2[0]; qb2[1] = qa2[1]; qb2[2] = qa2[2]; qb2[3] = qa2[3]; }
          b.position.x = a.position.x; b.position.y = a.position.y; b.position.z = a.position.z; b.scale.x = a.scale.x; b.scale.y = a.scale.y; b.scale.z = a.scale.z; b.visible = a.visible; }
        r2.root.visible = true;
        if (r2.chestWeld) host.swap(r2.chest, welded ? r2.chestWeld : r2.chestGeo);
        if (r2.weldGeos) host.swap(r2.weldNode, CM().weld(r2, weld));
        lean(r2, weld, host.swap);
        if (r.sleeveLive && r2.sleeveLive) { const V = r.sleeveLive.g.verts, U = r2.sleeveLive.g.verts; for (let i = 0; i < V.length; i++) U[i] = V[i]; r2.sleeveLive.g.revision = (r2.sleeveLive.g.revision || 0) + 1; } }
      // worn pieces onto the rig on show
      if (on !== r) { on = r; for (const w of worn) { if (w.node.parent) removeChild(w.node.parent, w.node); addChild(w.bone === "root" ? r.root : r[w.bone], w.node); } }
      for (const w of worn) {
        if (w.kind === "item") { if (!item || !item.visible) continue; placeItem(r, item, geo, die); }
        else if (w.kind === "tray" && w.node.visible) { pointOf(r.foreR, r, 0, FIST.y, FIST.z, pa); pointOf(r.foreL, r, 0, FIST.y, FIST.z, pb);
          w.node.position.x = (pa[0] + pb[0]) / 2; w.node.position.y = (pa[1] + pb[1]) / 2 - 0.03; w.node.position.z = (pa[2] + pb[2]) / 2; }
        else if (w.kind === "level" && w.node.visible) { turnOf(r[w.hand], r, qb, chain); w.node.quaternion[0] = -qb[0]; w.node.quaternion[1] = -qb[1]; w.node.quaternion[2] = -qb[2]; w.node.quaternion[3] = qb[3]; } } };
    // The lab item in the left fist: kept upright in the body's frame (shaking a little as it is inspected, as the old
    // rig's), the flask by its neck through the fist's hole, the beaker by its rim (its wall through the hole, the glass
    // ahead of the fist), the die clasped under the hanging fist. The item's own transform is the driver's (its
    // collision envelope reads it), so its holder takes the difference: holder × item = where it is drawn.
    const placeItem = (r, item, geo, die) => { const K = host.K, s = 1 / (host.scale() * K), grip = Number.isFinite(geo.labGripY) ? geo.labGripY : boundsOf(geo).max[1] * 0.85;
      // The drawn turn in the fist's frame (qc) and the vector from the item's base to the grip (pb).
      turnOf(r.foreL, r, qb, chain); qc[0] = -qb[0]; qc[1] = -qb[1]; qc[2] = -qb[2]; qc[3] = qb[3];
      const inspect = state.labWork === "carry" ? 1 - Math.max(state.labReach || 0, state.labRoll || 0) : 0;
      if (inspect > 0) { const a = Math.sin(state.labPhase * (die ? 7.5 : 2.1)) * (die ? 0.32 : 0.055) * inspect, b = Math.sin(state.labPhase * 1.7) * 0.16 * inspect;
        qa[0] = Math.sin(a / 2); qa[1] = 0; qa[2] = 0; qa[3] = Math.cos(a / 2); qmul(qc, qc, qa); qa[0] = 0; qa[1] = Math.sin(b / 2); qa[3] = Math.cos(b / 2); qmul(qc, qc, qa); }
      // Grip the near rim of the beaker. Keep the die under the palm even with the arm extended.
      if (die) {
        // The bench die rolls about its centre, while the node's origin is on its original base.
        // Preserve its landed face when the glove closes on top, whichever face that was.
        const half = grip * 0.5 * s;
        qrot(pb, qc, 0, half + 0.1 * s, 0);
        qmul(qc, qc, item.labRestTurn);
        qrot(pa, qc, 0, half, 0);
        pb[0] += pa[0]; pb[1] += pa[1]; pb[2] += pa[2];
      } else qrot(pb, qc, 0, grip * s, (geo.labGripZ || 0) * s);
      pb[0] = -pb[0]; pb[1] = FIST.y - pb[1]; pb[2] = FIST.z - pb[2];
      // holder = drawn × item⁻¹, its scale 1 / K so the item keeps its own (world) size
      const iq = item.quaternion || ID, ip = item.position, k = 1 / K, hq = holder.quaternion; qa[0] = -iq[0]; qa[1] = -iq[1]; qa[2] = -iq[2]; qa[3] = iq[3]; qmul(hq, qc, qa);
      qrot(pa, hq, ip.x * k, ip.y * k, ip.z * k); holder.position.x = pb[0] - pa[0]; holder.position.y = pb[1] - pa[1]; holder.position.z = pb[2] - pa[2];
      holder.scale.x = holder.scale.y = holder.scale.z = k; };
    const wear = (bone, geometry, kind = "", place = null, hand = null) => { const node = createNode({ geometry, ...place }); if (kind === "level" || kind === "tray") node.quaternion = [0, 0, 0, 1];
      worn.push({ bone, node, kind, hand }); if (on) addChild(bone === "root" ? on.root : on[bone], node); return node; };
    const form = () => formOf(on && on.look || "ape");
    return { key, after, holder, rig: (k, outlines) => rig(k, outlines, plane), dressUp: (r) => dressUp(r, plane), formOf, get second() { return second; },
      // a painted outfit for good (the Arcade staff's, the hangar's hi-vis, the Ember Den's jackets)
      outfit: (name) => { if (!OUTFITS[name]) throw new Error(`clanker-dress: no outfit ${name}`); outfit = name; outfitKey = "ape:" + name; },
      get wearing() { return outfit; },
      // a hat seated on the head
      hat: (geometry, drop) => { const fit = hatFit(ref(form()).head.geometry, geometry, drop); return wear("head", geometry, "", { position: { x: fit.pos[0], y: fit.pos[1], z: fit.pos[2] }, scale: { x: fit.s, y: fit.s, z: fit.s } }); },
      // a vest modelled on the old box torso, wrapped onto the new one
      vest: (geometry, opts) => wear("abdomen", wrap(form(), geometry, opts)),
      // a belt round the hips
      belt: (opts) => wear("abdomen", belt(form(), opts)),
      // something held in a fist ("R" or "L"): a tool's handle (built along +z, gripped at its origin) through the hole,
      // the tool pointing ahead; the ticket roll in the grip; "level" kept level at the fist, gripped at `at` (its
      // point that sits in the fist); "tray" level between both fists
      hold: (hand, geometry, kind, at) => { const right = hand === "R", fore = right ? "foreR" : "foreL";
        if (kind === "tool") return wear(fore, geometry, "", { position: { x: 0, y: FIST.y, z: FIST.z }, rotation: { x: 0, y: right ? Math.PI / 2 : -Math.PI / 2, z: 0 } });
        if (kind === "roll") return wear(fore, geometry, "", { position: { x: (right ? 1 : -1) * 0.17, y: FIST.y - 0.03, z: FIST.z - 0.1 } });
        if (kind === "tray") return wear("root", geometry, "tray");
        if (kind === "level") { const holderNode = wear(fore, null, "level", { position: { x: 0, y: FIST.y, z: FIST.z } }, fore), n = createNode({ geometry, position: { x: -(at ? at.x : 0), y: -(at ? at.y : 0), z: -(at ? at.z : 0) } }); addChild(holderNode, n); return n; }
        throw new Error(`clanker-dress: no hold ${kind}`); },
      // a rigid piece on a bone, at its place there (or `place(box)`, from the bone's box in its own frame)
      piece: (bone, geometry, place) => wear(bone, geometry, "", typeof place === "function" ? place(box(form(), bone)) : place),
      // an elbow bent by `angle` (radians, negative bringing the forearm up ahead) over whatever the body's pose has
      bend: (hand, angle, twist = 0, shoulder = 0) => {
        const i = hand === "R" ? 0 : 1;
        bends[FORES[i]] = angle; twists[FORES[i]] = twist; shoulders[ARMS[i]] = shoulder;
      },
      liveGeometry: (set) => { for (const w of worn) { if (w.node.geometry) set.add(w.node.geometry); for (const c of w.node.children) if (c.geometry) set.add(c.geometry); } } };
  };
  // The new head's and forearm's boxes, for pieces placed against them by hand.
  const box = (form, bone) => boundsOf(ref(form)[bone].geometry);
  // An unclipped look's rig with its pieces on, off any body (the suite's reflection check).
  const look = (key, outlines) => { const r = rig(key, outlines, () => null); dressUp(r, () => null); return r; };
  BL.clankerDress = { attach, look, lean, print, prepareNow, prepareSteps, prepareLean, leanSteps, leanRangeSteps, outfitSteps, FACE, OUTFITS, SUITS, jacketColor: (name) => JACKETS[name][0], FIST, painted, clipped, wrap, belt, tie, front, labKit, zipper, visor, hatFit, surface, ref, box, formOf };
})();
