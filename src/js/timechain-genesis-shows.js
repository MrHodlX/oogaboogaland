// The Genesis Museum's shows (timechain-room-genesis.js): a plinth whose pop-up carries WATCH plays a short show of
// its idea as a hologram standing in the air in front of the sphere's wall behind that plinth, the room's lights
// dimmed round it, a caption under the banner and hashes and names written beside its parts. Personal: only the
// visitor who pressed WATCH sees it, nothing is sent. A show is a script (`SHOWS`): its length, its captions on a
// timeline, `build(S)` making its parts once on the stage `S`, and `pose(state, t, S)` setting every part from the
// script's clock alone, so a frame never depends on the one before. The engine (`play`) owns the stage: the hologram's
// group, sized to fill the visitor's view from where they stand, its power-on and power-off, the flicker and the
// scan sheet, the dimmed lights (given back exactly as they were), the caption strip, the labels on the overlay, and
// the ways out (Esc, the strip's STOP button, walking away). It ends by taking its group out of the room and every
// geometry it built with it; the next housekeeping pass frees them on the GPU. Another plinth gets a show by adding
// a script under its exhibit's key (`add`): the Merkle tree's is here, the others' in timechain-genesis-shows-*.js,
// written with the stage's kit (`kit`): parts that come and go by the clock, move, change their look and carry
// words, laid out in scenes, so most scripts are a `build` alone.
(() => {
  "use strict";
  const BL = window.BL;
  const { createNode, addChild, removeChild } = BL.scene;
  const { box, beam, lathe, merge, moved, noShadow, ring, turnedX } = BL.models;
  const { hexToRgb } = BL.math;
  const TAU = Math.PI * 2, DEG = Math.PI / 180;
  const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';
  // The room's colours: the pieces' cool blue and teal, warm amber and orange for what is built from them, the
  // museum's gold for a path picked out, the aurora's green for a proof's hashes, red for what was changed.
  const HUE = { blu: "#3fa8ff", teal: "#62cfe0", pale: "#b5eef5", amb: "#ffb347", org: "#ff8a1e", hot: "#ffd9a3", gold: "#ffd66b", green: "#8dffb6", red: "#ff5a48", ink: "#0b0c16", violet: "#b99cff", grey: "#7c8496", btc: "#f7931a" };
  // The stage. `R` how far from the room's middle the hologram stands (in front of the wall behind the plinth, clear
  // of it at the hologram's widest, over the heads of visitors in the outer loop). Seen from where the visitor stands,
  // it fills the window of the wall between `low` and `high` degrees over their eye: over the plinth's piece (seen from
  // in front of it, its first version standing there) and under the dome's timeline, whose lowest chip, the Merkle
  // tree's own, starts about 37° up from there; the window's foot never under `floor` metres. It fills the window's height, or `wide` of the view's width
  // on a narrow screen. `away` how far the visitor walks from where they pressed WATCH before it stops by itself.
  // `under`: the lowest chips' feet, `y` metres up on the wall `r` out: from further back than the plinth's front they
  // stand lower over the eye than `high`, and the hologram's top stays `gap` metres under the line of sight to them.
  // `dim` how far the lights go down, `on`/`off` the seconds it takes to power on and off. `sway` how far it turns either way to show
  // its depth (degrees), and the seconds of one sway. `near` the least distance a show stood over a point (`at`) is
  // sized for: the visitor may stand closer to it than to a wall.
  const STAGE = { near: 1.5, R: 18.6, low: 6, high: 33, under: { y: 7, r: 21, gap: 0.1 }, floor: 2.1, wide: 0.94, away: 6, dim: 0.72, on: 1.2, off: 0.7, sway: 9, swayPeriod: 26 };
  // A soft light on a quad, added to what is behind it (the renderer blends image pictures after the glass): the
  // glow round a hash and the scan sheet. WebGL alone: Canvas 2D draws the parts without them.
  const lightPicture = (cv, w, h, bright) => {
    const image = new Image(); image.src = cv.toDataURL("image/png");
    const geo = { verts: [-w / 2, -h / 2, 0, w / 2, -h / 2, 0, w / 2, h / 2, 0, -w / 2, h / 2, 0], faces: [{ i: [0, 1, 2, 3], color: [0, 0, 0], emissive: 0 }], lines: [], castShadow: false };
    geo.imageSurface = { asset: { width: cv.width, height: cv.height, load: () => image }, rect: [-w / 2, -h / 2, w, h], cutout: true, soft: true, blend: "add", bright };
    return geo;
  };
  const rgba = (hex, a) => { const c = hexToRgb(hex); return `rgba(${c[0]},${c[1]},${c[2]},${a})`; };
  const canvas = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
  const softDot = (hex, size) => {
    const N = 64, cv = canvas(N, N), cx = cv.getContext("2d"), g = cx.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N / 2);
    g.addColorStop(0, rgba(hex, 0.55)); g.addColorStop(0.35, rgba(hex, 0.22)); g.addColorStop(1, rgba(hex, 0));
    cx.fillStyle = g; cx.fillRect(0, 0, N, N);
    return lightPicture(cv, size, size, 1);
  };
  // A band of light across the hologram, brightest along its middle line, its faint scanlines in it.
  const scanSheet = (hex, w, h) => {
    const W = 256, H = 32, cv = canvas(W, H), cx = cv.getContext("2d"), g = cx.createLinearGradient(0, 0, 0, H), e = cx.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, rgba(hex, 0)); g.addColorStop(0.5, rgba(hex, 0.32)); g.addColorStop(1, rgba(hex, 0));
    cx.fillStyle = g; cx.fillRect(0, 0, W, H);
    for (let y = 1; y < H; y += 4) { cx.fillStyle = rgba(hex, 0.12); cx.fillRect(0, y, W, 1); }
    e.addColorStop(0, "rgba(0,0,0,1)"); e.addColorStop(0.12, "rgba(0,0,0,0)"); e.addColorStop(0.88, "rgba(0,0,0,0)"); e.addColorStop(1, "rgba(0,0,0,1)");
    cx.globalCompositeOperation = "destination-out"; cx.fillStyle = e; cx.fillRect(0, 0, W, H);
    return lightPicture(cv, w, h, 1);
  };
  // An eight-faced gem `r` across its middle, taller than wide: the shape of a hash in every show.
  const gem = (r, color, emissive) => {
    const geo = { verts: [r, 0, 0, -r, 0, 0, 0, r * 1.35, 0, 0, -r * 1.35, 0, 0, 0, r, 0, 0, -r], faces: [], lines: [] }, rgb = hexToRgb(color);
    // +x 0, -x 1, +y 2, -y 3, +z 4, -z 5; each face counter-clockwise from outside.
    for (const i of [[0, 2, 4], [4, 2, 1], [1, 2, 5], [5, 2, 0], [4, 3, 0], [1, 3, 4], [5, 3, 1], [0, 3, 5]]) geo.faces.push({ i, color: rgb, emissive });
    return noShadow(geo);
  };

  // ---------- the scripts ----------
  // Merkle trees (Ralph Merkle, 1979–80; the whitepaper's reference 7): eight transactions hashed, the hashes joined
  // in pairs up to one root, one digit changed and the change running up to the root, then the three hashes that
  // prove one transaction is in the tree. The hashes are real SHA-256 (`BL.lifehash.hash`, the first eight hex digits
  // shown): a leaf's of its transaction's words, a parent's of its two children's hex joined. Bitcoin hashes twice
  // over the bytes (the caption says so); the show keeps it to once, over the words.
  const TXS = ["Alice → Bob 0.50", "Carol → Dan 1.20", "Erin → Frank 0.07", "Gus → Hana 2.00", "Ivan → Jo 0.33", "Kai → Lea 0.90", "Mo → Ned 4.10", "Ola → Pia 0.25"];
  const TAMPER = { leaf: 2, text: "Erin → Frank 0.08" }, PROVE = 5;
  // The tree in the stage's own units (the engine scales it to the view): the leaves `PITCH` apart across, each row's
  // height and how far it stands out toward the visitor, so the tree leans back as it rises; wide and low, to fit the
  // wall's window under the timeline. At the end the block header comes in round the root.
  const PITCH = 1.5, ROW = [0, 0.9, 1.75, 2.6, 3.45], OUT = [0.7, 0.45, 0.2, 0, -0.2];
  // Whether hash `i` of row `l` shows the change at `t`: on the changed transaction's path, a row every two seconds.
  const tampered = (s, t, l, i) => t >= 44 && t < 56.5 && s.tamper[l].i === i && t >= 46 + 2 * l;
  const merkle = {
    title: "MERKLE TREES · 1979–80",
    length: 88,
    // Inside the stage's units: the tree's width and height with room for its labels and the show's name over it.
    size: { w: 12, h: 5.7, foot: -0.65 },
    captions: [
      [0, "Merkle trees · Ralph Merkle, 1979–80"],
      [3, "A block holds transactions. Here are eight."],
      [11.5, "Each one is hashed (Bitcoin uses SHA-256, twice): a short fingerprint of exactly what it says."],
      [21.5, "Pairs of hashes are joined and hashed again, level by level…"],
      [35, "…until one hash is left: the Merkle root. It stands for all eight."],
      [43.5, "Now change one digit of one transaction: 0.07 becomes 0.08."],
      [46, "Its hash changes, and every hash above it, up to the root. Tampering shows."],
      [56.5, "Put it back, and the old root returns."],
      [58.5, "To prove Kai → Lea is in the block, you need only three hashes: its path's partners."],
      [68, "Hash up the path and you reach the same root. Eight leaves, three hashes; a million leaves, about twenty."],
      [74, "Each block header carries the root, so the block's proof of work seals every transaction."],
      [79.5, "Light wallets check a payment with just such a path: the whitepaper's reference [7]."]
    ],
    build(S) {
      const H = BL.lifehash.hash, short = (h) => h.slice(0, 8);
      // Hashes: rows of the tree, leaves up (`hex[l][i]`), and the same with the one digit changed (`bad`).
      const hex = [TXS.map((t) => H(t))], bad = [TXS.map((t, i) => H(i === TAMPER.leaf ? TAMPER.text : t))];
      for (let l = 1; l < 4; l++) { hex.push([]); bad.push([]); for (let i = 0; i < 8 >> l; i++) { hex[l].push(H(hex[l - 1][2 * i] + hex[l - 1][2 * i + 1])); bad[l].push(H(bad[l - 1][2 * i] + bad[l - 1][2 * i + 1])); } }
      // Where each hash stands: (u, v, d) across, up and out.
      const at = (l, i) => { const n = 8 >> l, w = (1 << l) * PITCH; return [(i - (n - 1) / 2) * w, ROW[l + 1], OUT[l + 1]]; };
      const glassy = (g, a) => { if (S.holo) { g.glass = a; g.twoSided = true; } return g; };
      // The parts' geometries, one per look, shared by every part in that look.
      const shell = {}, core = {}, gems = {}, glows = {};
      for (const [k, c] of [["blu", HUE.blu], ["red", HUE.red], ["gold", HUE.gold]]) {
        shell[k] = S.geo(glassy(noShadow(box({ w: 0.8, h: 0.46, d: 0.3, color: c, emissive: 0.85 })), 0.32));
        core[k] = S.geo(noShadow(merge(box({ w: 0.56, h: 0.07, d: 0.06, color: HUE.pale, emissive: 1, offset: { y: 0.09 } }), box({ w: 0.42, h: 0.07, d: 0.06, color: HUE.pale, emissive: 1, offset: { x: -0.07, y: -0.04 } }))));
      }
      for (const [k, c] of [["teal", HUE.teal], ["amb", HUE.amb], ["org", HUE.org], ["red", HUE.red], ["gold", HUE.gold], ["green", HUE.green]]) {
        gems[k] = { shell: S.geo(glassy(gem(0.22, c, 0.9), 0.35)), core: S.geo(gem(0.1, HUE.hot, 1)) };
        if (S.holo) glows[k] = S.geo(softDot(c, 1.3));
      }
      const pulseGeo = S.geo(gem(0.08, "#ffffff", 1)), haloGeo = S.geo(noShadow(turnedX(ring({ r: 0.38, thickness: 0.025, segments: 28, color: HUE.green, emissive: 1 }), Math.PI / 2)));
      const headerGeo = S.geo(glassy(noShadow(box({ w: 5.2, h: 0.5, d: 0.16, color: HUE.org, emissive: 0.9 })), 0.4));
      // A link from a child up to its parent in each look, built from the child (its node stands there and grows).
      const link = (a, b) => { const g = {}; for (const [k, c] of [["base", HUE.teal], ["red", HUE.red], ["gold", HUE.gold]]) g[k] = S.geo(noShadow(moved(beam(a[0], a[1], a[2], b[0], b[1], b[2], 0.05, c, 0.9), -a[0], -a[1], -a[2]))); return g; };
      const txs = TXS.map((text, i) => {
        const p = [(i - 3.5) * PITCH, ROW[0], OUT[0]];
        return { p, shell: S.node(shell.blu, p), core: S.node(core.blu, p), label: S.label(p, i % 2 ? -0.62 : -0.38, text, HUE.pale, 0.92), up: link(p, at(0, i)) };
      });
      const rows = [];
      for (let l = 0; l < 4; l++) rows.push(Array.from({ length: 8 >> l }, (_, i) => {
        const p = at(l, i), look = l === 3 ? "org" : l === 2 ? "amb" : "teal";
        const n = { p, l, i, look, shell: S.node(gems[look].shell, p), core: S.node(gems[look].core, p), glow: S.holo ? S.node(glows[look], p) : null, label: S.label(p, l === 3 ? 0.62 : 0.44, short(hex[l][i]), l === 3 ? HUE.hot : HUE.pale, l === 3 ? 1.15 : 1) };
        n.ln = l ? [link(rows[l - 1][2 * i].p, p), link(rows[l - 1][2 * i + 1].p, p)] : [txs[i].up];
        n.lnNode = l ? [S.node(n.ln[0].base, rows[l - 1][2 * i].p), S.node(n.ln[1].base, rows[l - 1][2 * i + 1].p)] : [S.node(n.ln[0].base, txs[i].p)];
        return n;
      }));
      const root = rows[3][0];
      root.title = S.label(root.p, 0.95, "MERKLE ROOT", HUE.org, 1.15);
      const headerP = [0, ROW[4], -0.4], header = { node: S.node(headerGeo, headerP), label: S.label(headerP, 0.62, `BLOCK HEADER · version · prev block · MERKLE ROOT ${short(hex[3][0])} · time · bits · nonce`, HUE.ink, 0.95, true) };
      const pulses = Array.from({ length: 4 }, () => S.node(pulseGeo, root.p));
      // The proof: the leaf proved, the path up from it, the partners beside the path (numbered as they are used).
      const path = [rows[0][PROVE]], partners = [];
      for (let l = 0, i = PROVE; l < 3; l++, i >>= 1) { partners.push(rows[l][i ^ 1]); path.push(rows[l + 1][i >> 1]); }
      const halos = partners.map((n, k) => ({ n, node: S.node(haloGeo, n.p), label: S.label(n.p, -0.5, `${k + 1}`, HUE.green, 1.1) }));
      const tamper = [rows[0][TAMPER.leaf]];
      for (let l = 1, i = TAMPER.leaf >> 1; l < 4; l++, i >>= 1) tamper.push(rows[l][i]);
      // What a frame reads, made here so `pose` allocates nothing: each hash as it is written (its first eight
      // digits), true and changed, and `send`, which puts the next free pulse `k` of the way along a link.
      const state = { said: hex.map((row) => row.map(short)), saidBad: bad.map((row) => row.map(short)), txs, rows, root, header, pulses, path, partners, halos, tamper, shell, core, gems, glows, sent: 0, send: null };
      state.send = (a, b, k) => { if (k <= 0 || k >= 1 || state.sent >= pulses.length) return; S.ray(pulses[state.sent++], a, b, k); };
      return state;
    },
    pose(s, t, S) {
      const { span, pop, put } = S, send = s.send;
      for (let i = 0; i < s.pulses.length; i++) s.pulses[i].visible = false;
      s.sent = 0;
      // The two passes that change the tree's look: the tamper and the proof.
      const tampering = t >= 44 && t < 56.5, proving = t >= 58.5 && t < 74, ending = t >= 74;
      // The transactions, one after another; the changed one red, the proved one gold.
      for (let i = 0; i < 8; i++) {
        const x = s.txs[i], k = pop(span(t, 3 + 0.9 * i, 0.5)), red = tampering && i === TAMPER.leaf, gold = proving && i === PROVE, dim = proving && i !== PROVE ? 0.55 : 1;
        const look = red ? "red" : gold ? "gold" : "blu";
        x.shell.geometry = s.shell[look]; x.core.geometry = s.core[look];
        put(x.shell, k * (dim < 1 ? 0.8 : 1)); put(x.core, k * (dim < 1 ? 0.8 : 1));
        x.label.alpha = k * dim * (ending ? 0.4 : 1); x.label.text = red ? TAMPER.text : TXS[i];
        x.label.color = red ? HUE.red : gold ? HUE.gold : HUE.pale;
      }
      // The rows of hashes: each appears as its links reach it, a pulse running up each link.
      for (let l = 0; l < 4; l++) for (let i = 0; i < 8 >> l; i++) {
        const n = s.rows[l][i], t0 = l === 0 ? 12 + i : l === 1 ? 22 + 1.5 * i : l === 2 ? 30 + 2 * i : 35, grow = span(t, t0, 0.8), k = pop(span(t, t0 + 0.8, 0.45));
        const bad = tampered(s, t, l, i), onPath = proving && s.path.includes(n), partner = proving && s.partners.includes(n);
        const pathLit = onPath && (n.l === 0 ? t >= 58.5 : t >= 66 + n.l);
        const look = bad ? "red" : pathLit ? "gold" : partner && t >= 60.5 + 2 * s.partners.indexOf(n) ? "green" : n.look, dim = proving && !onPath && !partner ? 0.5 : 1;
        n.shell.geometry = s.gems[look].shell;
        let size = k * (dim < 1 ? 0.75 : 1);
        // The root rises into place and swells once it is whole.
        if (n === s.root) size *= 1.25 + 0.35 * Math.sin(Math.PI * span(t, 37, 4));
        put(n.shell, size); put(n.core, size);
        if (n.glow) { n.glow.geometry = s.glows[look]; put(n.glow, size * (bad || pathLit ? 1.25 : 1)); n.glow.glow = 0.75 + 0.25 * Math.sin(t * 3 + i); }
        n.label.text = bad ? s.saidBad[l][i] : s.said[l][i];
        n.label.alpha = k * dim * (ending && n !== s.root ? 0.35 : 1);
        n.label.color = bad ? HUE.red : pathLit ? HUE.gold : partner && look === "green" ? HUE.green : n === s.root ? HUE.hot : HUE.pale;
        for (let j = 0; j < n.lnNode.length; j++) {
          const ln = n.lnNode[j], from = l ? s.rows[l - 1][2 * i + j] : s.txs[i];
          const redLink = bad && (l === 0 || tampered(s, t, l - 1, 2 * i + j)), goldLink = pathLit && (l === 0 || s.path.includes(from));
          ln.geometry = n.ln[j][redLink ? "red" : goldLink ? "gold" : "base"];
          put(ln, grow * (proving && !redLink && !goldLink && !(partner || s.partners.includes(from)) ? 0.6 : 1));
          ln.visible = grow > 0;
          send(from.p, n.p, span(t, t0, 0.8));
        }
      }
      if (s.root.title) s.root.title.alpha = span(t, 37, 1) * (tampering ? 0.5 : 1);
      // The tamper: a red pulse from the changed transaction up its path, a link at a time.
      if (tampering) { send(s.txs[TAMPER.leaf].p, s.tamper[0].p, span(t, 44.6, 1.4)); for (let l = 0; l < 3; l++) send(s.tamper[l].p, s.tamper[l + 1].p, span(t, 46.6 + 2 * l, 1.4)); }
      // The proof: each partner ringed and numbered in turn, then a gold pulse up the path.
      for (let k = 0; k < s.halos.length; k++) {
        const h = s.halos[k], on = proving ? pop(span(t, 60.5 + 2 * k, 0.5)) : 0;
        put(h.node, on * (1 + 0.06 * Math.sin(t * 5 + k))); h.node.visible = on > 0; h.label.alpha = on;
      }
      if (proving) for (let l = 0; l < 3; l++) send(s.path[l].p, s.path[l + 1].p, span(t, 66 + l, 1));
      // The block header coming in round the root, the root's hash written in it.
      const hk = pop(span(t, 75, 0.6));
      put(s.header.node, hk); s.header.label.alpha = hk;
      if (hk > 0 && s.root.title) { s.root.title.alpha *= 1 - Math.min(1, hk); s.root.label.alpha *= 1 - Math.min(1, hk); }
    }
  };
  const SHOWS = { merkle };
  // The kit's words: their height in pixels for each pixel a unit of the stage takes on the screen (13 px where the
  // hologram stands 71 px a unit, as behind a plinth on a desktop), and the least and most they go.
  const LABEL = { perUnit: 0.185, min: 9, max: 24 };
  // The caption strip's place under the hologram: pixels between the hologram's foot and it, and the least it stands
  // off the screen's foot. `top` the pixels the room's bar takes at the screen's top, which the hologram stays under.
  // `least` the share of the window's height the room between the bar and the strip must have for the hologram to
  // keep to it: on a screen shorter than that (a phone on its side under its browser's bars) it takes the whole window
  // as it did before the strip was measured, the strip over its foot.
  const STRIP = { gap: 8, margin: 6, top: 68, least: 1 / 3 };
  // The strip's height holding a script's longest caption (and its name over it) beside every button it may show,
  // measured in place and put back as it was, within one task, so nothing of it is ever drawn.
  const stripHeight = (ui, script, kicker) => {
    const was = ui.caption.textContent, hidden = [ui.box.hidden, ui.voice && ui.voice.hidden, ui.who && ui.who.hidden];
    ui.kicker.textContent = kicker; ui.caption.textContent = script.captions.reduce((m, c) => (c[1].length > m.length ? c[1] : m), ""); ui.box.hidden = false;
    if (ui.voice) ui.voice.hidden = false;
    if (ui.who) ui.who.hidden = false;
    const h = ui.box.offsetHeight;
    ui.caption.textContent = was; ui.box.hidden = hidden[0];
    if (ui.voice) ui.voice.hidden = hidden[1];
    if (ui.who) ui.who.hidden = hidden[2];
    return h;
  };
  // Reading aloud: the strip's toggle has each caption spoken as it appears, off until asked for and remembered on
  // the device under `key`. Every caption is recorded in each of `voices` (Kokoro's, CREDITS.md: George the first
  // and the one a visitor starts with, the choice kept under `who` and changed by the button beside the toggle), one
  // MP3 a line under `at`, named by its show and its caption's hash (`clipOf`), so a caption changed since it was
  // recorded names a clip that is not there (src/media/genesis-voice/README.md says how they are made). Only the
  // line being said and the one after it are fetched, and only while reading aloud is on, each whole into memory and
  // played from there (`fetched`), since the site will not answer a clip's byte ranges and iPhone's Safari plays no
  // media from a server that will not. A show plays every line through one `<audio>` element, its `src` changed a
  // line, which the press that turned reading aloud on (or, with it on already, the press that started the show)
  // has played once, muted, on a moment of silence made in the page: a phone's browser lets an element sound by
  // itself only after that, and the line's own clip may still be on its way. The voice has
  // its own row in the sound panel (`channel`, BL.sound's), held while a show plays. A clip that will not load or
  // play gives its line to the browser's own speech where the device has an English voice of its own
  // (speechSynthesis, `localService`: nothing fetched); where it has none the line is shown and not said. `found`
  // is whether this page has the clips at all: unknown (null) until one has sounded or, only on a page opened from
  // disk, the first has failed; false (the single file opened from disk carries none) takes the voice's button away
  // and asks for no more. A served page never concludes it has none, even one served without the clips: it keeps the
  // voice's button, and a clip that fails there loses its own line alone, the next line asking for its own clip. A
  // fetch the network failed is asked for once more after `retry` seconds. A line still being spoken when the next
  // is due holds the show's clock `lead` seconds short of it until the line ends, so no line is cut off and the
  // voice never falls behind the show; `hold` is the longest a line may hold it (a clip that never arrives, a
  // browser that never says a line has ended). Silent while the game's sound is muted.
  const VOICE = {
    key: "oogaboogaland.genesis-read-aloud", who: "oogaboogaland.genesis-voice", voices: ["george", "heart"], channel: "genesis", lead: 0.05, hold: 12, retry: 0.4, found: null,
    // Beside the page: the sources' own folder opened as src/index.html, the repository's from the single file, the site's /media/.
    at: `${location.pathname.endsWith("/src/index.html") ? "" : location.protocol === "file:" ? "src/" : "/"}media/genesis-voice/`,
    // Whether a clip is fetched and played from memory (`play`'s `fetched`): everywhere but a page opened from disk.
    fetched: location.protocol !== "file:"
  };
  // A tenth of a second of silence (an 8 kHz, 8-bit WAV), made in the page so a press can play it at once (`unlock`).
  // Made once a page and kept on purpose, never revoked: every show's press plays it, and it is under a kilobyte.
  let still = "";
  const silence = () => {
    if (still) return still;
    const n = 800, b = new Uint8Array(44 + n).fill(128), v = new DataView(b.buffer), tag = (at, s) => { for (let i = 0; i < 4; i++) b[at + i] = s.charCodeAt(i); };
    tag(0, "RIFF"); v.setUint32(4, 36 + n, true); tag(8, "WAVE"); tag(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); tag(36, "data"); v.setUint32(40, n, true);
    return (still = URL.createObjectURL(new Blob([b], { type: "audio/wav" })));
  };
  // A caption's clip in a voice: FNV-1a (32 bits) of the caption as it is written, in hex.
  const clipOf = (voice, key, text) => { let h = 0x811c9dc5; for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); } return `${VOICE.at}${voice}/${key}-${(h >>> 0).toString(16).padStart(8, "0")}.mp3`; };
  // A caption as it is said: its signs in words, what cannot be said left out.
  const SAID = [[/\[(\d+)\]/g, "$1"], [/§\s*/g, "section "], [/→/g, " to "], [/[·…]/g, ", "], [/²/g, " squared"], [/³/g, " cubed"], [/ = /g, " equals "], [/ \+ /g, " plus "], [/ × /g, " times "], [/≥/g, " at least "], [/[✓✗"]/g, ""]];
  const said = (text) => SAID.reduce((out, [from, to]) => out.replace(from, to), text);
  // The browser's voice: an English one that speaks on the device, its default English first; null where it has none.
  const voiceOf = (synth) => { const here = synth.getVoices().filter((v) => v.localService && /^en\b/i.test(v.lang)); return here.find((v) => v.default) || here.find((v) => /^en[-_]US/i.test(v.lang)) || here[0] || null; };
  // The size of a show that names none, in the stage's units: 12 across, its floor at 0, its parts up to 4.45 and
  // the show's name over them (`NAME`: how far under the stage's top it is written, and its size).
  const SIZE = { w: 12, h: 5.4, foot: -0.65 }, NAME = { down: 0.22, size: 1.4 };

  // ---------- the kit ----------
  // What the scripts build with, on the stage `S`. Geometry by its look, made once a show (`S.slab`, `S.solid`,
  // `S.gem`, `S.orb`, `S.coin`, `S.hoop`, `S.glow`, `S.figure`; null where the look is not drawn, and a part of it is then words and timing alone). A part (`S.act(geo, p, o)`) comes at `o.at` and goes
  // at `o.out` (the scene's, inside `S.scene(from, to, fn)`), `o.s` its size; `.to(t, dur, p, arc)` moves it there
  // from where it stood (`.via` through several points), `.look(from, to, geo)` gives it another look for a while, `.beat(t)` swells it once. A line
  // (`S.line`) grows from its first end; a courier (`S.courier`) runs from one point to another again and again.
  // Words (`S.text(where, dy, text, color, o)`) stand over a point or go with a part; `.say(t, text, color)` changes
  // them from then on. `step(t)` sets all of it from the clock alone, before the script's own `pose`.
  const ease = (k) => k * k * (3 - 2 * k);
  const ACT = {
    to(t, d, p, arc = 0) { (this.segs || (this.segs = [])).push({ t, d: Math.max(0.01, d), x: p[0], y: p[1], z: p[2], arc }); return this; },
    // Through each of `pts` in turn from `t`, `d` seconds a leg.
    via(t, d, pts) { pts.forEach((p, i) => this.to(t + i * d, d, p)); return this; },
    look(from, to, geo) { (this.looks || (this.looks = [])).push({ from, to, geo }); return this; },
    beat(t) { (this.beats || (this.beats = [])).push(t); return this; }
  };
  const kit = (S) => {
    const acts = [], words = [], cache = new Map(), { span, pop, put } = S;
    let from0 = 0, to0 = Infinity;
    const G = (key, make) => { let g = cache.get(key); if (!g) { g = S.geo(make()); cache.set(key, g); } return g; };
    const glassy = (g, a) => { if (S.holo && a < 1) { g.glass = a; g.twoSided = true; } return noShadow(g); };
    const ball = (r, color, emissive) => lathe({ profile: [[0.001, -r], [r * 0.71, -r * 0.71], [r, 0], [r * 0.71, r * 0.71], [0.001, r]], segments: 10, color, emissive });
    // A part this clear holds others inside it: without the hologram's glass (Canvas 2D) it would hide them, and is left out.
    const shown = (a) => S.holo || a > 0.3;
    S.slab = (w, h, color, d = 0.14, a = 0.36) => (shown(a) ? G(`slab ${w} ${h} ${d} ${color} ${a}`, () => glassy(box({ w, h, d, color, emissive: 0.85 }), a)) : null);
    S.solid = (w, h, color, d = 0.08) => G(`solid ${w} ${h} ${d} ${color}`, () => noShadow(box({ w, h, d, color, emissive: 1 })));
    S.gem = (r, color, a = 0.55) => G(`gem ${r} ${color} ${a}`, () => glassy(gem(r, color, 0.95), a));
    S.orb = (r, color, a = 0.5) => (shown(a) ? G(`orb ${r} ${color} ${a}`, () => glassy(ball(r, color, 0.9), a)) : null);
    // A coin, its face to the visitor.
    S.coin = (r, color, a = 0.7) => G(`coin ${r} ${color} ${a}`, () => glassy(turnedX(lathe({ profile: [[0.001, -0.04], [r, -0.04], [r, 0.04], [0.001, 0.04]], segments: 14, color, emissive: 0.95 }), Math.PI / 2), a));
    S.hoop = (r, color, thickness = 0.025) => G(`hoop ${r} ${color} ${thickness}`, () => noShadow(turnedX(ring({ r, thickness, segments: 28, color, emissive: 1 }), Math.PI / 2)));
    S.glow = (color, size = 1.3) => (S.holo ? G(`glow ${color} ${size}`, () => softDot(color, size)) : null);
    // A person: a head over a body, nobody's likeness.
    S.figure = (color) => G(`figure ${color}`, () => glassy(merge(moved(ball(0.17, color, 0.95), 0, 0.42, 0), lathe({ profile: [[0.3, -0.3], [0.12, 0.2], [0.001, 0.22]], segments: 10, color, emissive: 0.85 })), 0.5));
    S.lineGeo = (p, q, color, w = 0.05) => S.geo(noShadow(moved(beam(p[0], p[1], p[2], q[0], q[1], q[2], w, color, 0.9), -p[0], -p[1], -p[2])));
    const make = (geo, p, o, kind) => {
      const a = Object.create(ACT);
      a.node = geo ? S.node(geo, p) : null; a.base = geo; a.x = p[0]; a.y = p[1]; a.z = p[2]; a.p = p;
      a.at = o.at ?? from0; a.out = o.out ?? to0; a.s = o.s ?? 1; a.kind = kind; a.grow = o.grow ?? 0.6; a.k = 0;
      a.segs = a.looks = a.beats = a.twin = a.loop = null;
      acts.push(a);
      return a;
    };
    S.act = (geo, p, o = {}) => make(geo, p, o, 0);
    S.line = (p, q, color, o = {}) => make(S.lineGeo(p, q, color, o.w), p, o, 1);
    S.courier = (geo, p, q, o = {}) => { const a = make(geo, p, o, 2); a.loop = { every: o.every ?? 2, d: o.dur ?? 1.2, x: q[0], y: q[1], z: q[2], arc: o.arc ?? 0 }; return a; };
    // A gem with its glow about it.
    S.lit = (p, color, o = {}) => { const a = S.act(S.gem(o.r ?? 0.22, color), p, o), g = S.glow(color, (o.r ?? 0.22) * 6); if (g) { a.twin = S.node(g, p); } return a; };
    S.text = (where, dy, text, color, o = {}) => {
      const follow = Array.isArray(where) ? null : where, l = S.label(follow ? follow.p : where, dy, text, color, o.size ?? 1.1, !!o.plate);
      l.fit = true; l.at = o.at ?? (follow ? follow.at : from0); l.out = o.out ?? (follow ? follow.out : to0); l.follow = follow; l.dy = dy; l.says = null;
      l.say = (t, words2, color2) => { (l.says || (l.says = [{ t: -1, text, color }])).push({ t, text: words2, color: color2 || null }); return l; };
      words.push(l);
      return l;
    };
    S.scene = (from, to, fn) => { const a = from0, b = to0; from0 = from; to0 = to; fn(); from0 = a; to0 = b; };
    // ---- things many shows stand up ----
    // A plate with words on it, the words going with it.
    S.card = (p, w, h, color, text, o = {}) => { const a = S.act(S.slab(w, h, color, o.d), p, o); a.label = S.text(a, o.dy ?? 0, text, "#ffffff", { size: o.size }); return a; };
    S.person = (p, name, color, o = {}) => { const a = S.act(S.figure(color), p, o); a.label = S.text(a, -0.55, name, color, { size: o.size }); return a; };
    S.mark = (p, ok, o = {}) => S.text(p, 0, ok ? "✓" : "✗", ok ? HUE.green : HUE.red, { size: 2, ...o });
    // Bitcoin's chain: `n` blocks in a row from `p`, one every `o.step` seconds, each tied to the one before.
    S.blocks = (p, n, o = {}) => {
      const pitch = o.pitch ?? 1.15, at = o.at ?? from0, step = o.step ?? 0.7, out = [];
      for (let i = 0; i < n; i++) {
        const q = [p[0] + i * pitch, p[1], p[2]], t = at + i * step;
        if (i) S.line([q[0] - pitch + 0.36, q[1], q[2]], [q[0] - 0.36, q[1], q[2]], HUE.hot, { at: t - 0.3, grow: 0.3, out: o.out });
        const b = S.act(S.slab(0.72, 0.72, o.color || HUE.btc, 0.3, 0.5), q, { at: t, out: o.out });
        if (o.names) b.label = S.text(b, -0.58, o.names[i] || "", HUE.hot, { size: 0.9 });
        out.push(b);
      }
      return out;
    };
    // A network: `n` nodes on a ring `r` about `c`, each tied to its neighbours and to one across.
    S.net = (c, r, n, color, o = {}) => {
      const at = o.at ?? from0, pts = Array.from({ length: n }, (_, i) => { const a = TAU * i / n + (o.turn ?? 0.3); return [c[0] + r * 1.5 * Math.cos(a), c[1] + r * Math.sin(a), c[2] + 0.5 * Math.sin(a * 2)]; });
      const lines = [];
      for (let i = 0; i < n; i++) { lines.push(S.line(pts[i], pts[(i + 1) % n], color, { at: at + 0.4, w: 0.025, out: o.out })); if (i % 2 === 0 && n > 4) lines.push(S.line(pts[i], pts[(i + (n >> 1)) % n], color, { at: at + 0.6, w: 0.02, out: o.out })); }
      return { pts, lines, nodes: pts.map((q, i) => S.act(S.orb(o.size ?? 0.2, color), q, { at: at + 0.08 * i, out: o.out })) };
    };
    // Bitcoin's answer to an issuer or a middleman: a payer and a payee, a net of nodes between them, a coin crossing
    // and each node checking it, and a line of words under it.
    S.peers = (at, words) => {
      S.person([-4.9, 1.6, 0], "payer", HUE.pale, { at }); S.person([4.9, 1.6, 0], "payee", HUE.pale, { at });
      const net = S.net([0, 2.05, 0], 1.25, 8, HUE.btc, { at: at + 0.6 });
      S.act(S.coin(0.28, HUE.btc), [-4.9, 2.7, 0.4], { at: at + 2 }).to(at + 3, 3.2, [4.9, 2.7, 0.4], 1);
      net.nodes.forEach((n, i) => n.beat(at + 4 + 0.35 * i));
      S.text([0, 0.2, 0], 0, words, HUE.hot, { at: at + 3 });
      return net;
    };
    // The closing part's banner, over the stage.
    S.bitcoin = (at, out) => S.text([0, 4.1, 0], 0, "IN BITCOIN", HUE.ink, { at, out, plate: true, size: 1.15 });
    return (t) => {
      for (let i = 0; i < acts.length; i++) {
        const a = acts[i];
        let k = (a.kind === 1 ? span(t, a.at, a.grow) : a.kind === 2 ? (t >= a.at ? 1 : 0) : pop(span(t, a.at, 0.5))) * (1 - span(t, a.out, 0.4)), x = a.x, y = a.y, z = a.z;
        if (a.segs) for (let j = 0; j < a.segs.length; j++) { const g = a.segs[j]; if (t <= g.t) break; const u = ease(Math.min(1, (t - g.t) / g.d)); x += (g.x - x) * u; y += (g.y - y) * u + g.arc * Math.sin(Math.PI * u); z += (g.z - z) * u; }
        if (a.loop) { const u = ((t - a.at) % a.loop.every) / a.loop.d; if (u < 0 || u >= 1) k = 0; else { const e = ease(u); x += (a.loop.x - x) * e; y += (a.loop.y - y) * e + a.loop.arc * Math.sin(Math.PI * u); z += (a.loop.z - z) * e; k *= Math.min(1, 6 * u, 6 * (1 - u)); } }
        if (a.beats) for (let j = 0; j < a.beats.length; j++) k *= 1 + 0.4 * Math.sin(Math.PI * Math.max(0, Math.min(1, (t - a.beats[j]) / 0.7)));
        a.k = k; a.px = x; a.py = y; a.pz = z;
        if (!a.node) continue;
        if (a.looks) { let g = a.base; for (let j = 0; j < a.looks.length; j++) if (t >= a.looks[j].from && t < a.looks[j].to) g = a.looks[j].geo; a.node.geometry = g; }
        a.node.position.x = x; a.node.position.y = y; a.node.position.z = z;
        put(a.node, k * a.s);
        if (a.twin) { a.twin.position.x = x; a.twin.position.y = y; a.twin.position.z = z; put(a.twin, k * a.s); }
      }
      for (let i = 0; i < words.length; i++) {
        const l = words[i], f = l.follow;
        l.alpha = span(t, l.at, 0.4) * (1 - span(t, l.out, 0.3)) * (f ? Math.min(1, f.k) : 1);
        if (f) { l.x = f.px; l.y = f.py + l.dy; l.z = f.pz; }
        if (l.says) for (let j = 0; j < l.says.length; j++) if (t >= l.says[j].t) { l.text = l.says[j].text; if (l.says[j].color) l.color = l.says[j].color; }
      }
    };
  };

  // ---------- the engine ----------
  // `play(key, o)`: o.root the room's root node, o.az the plinth's azimuth (degrees, the room's: from the front toward
  // +x), or o.at the point ({ x, z }) it stands over in place of the wall, turned to face where the visitor stands as
  // it starts; o.eye where the visitor's eye stands, o.aspect the view's width over its height and o.fov its vertical field
  // (degrees), o.window the window where it is not the stage's own ({ low, high } in degrees over the eye, top the
  // height in metres it stays under, floor the height its foot never goes under: the window then rises to start
  // there, as tall in degrees), o.from where the visitor stands, o.turn(x, y, z) turning their view to a point (the pilot's, once:
  // pressing WATCH asked for it), o.holo whether the hologram's glass and
  // light are drawn (WebGL), o.lights the scene's render options (dimmed in place, given back), o.ui the caption
  // strip's elements (`voice` its read-aloud toggle, `who` the button that changes the voice), o.sound the game's sound (`muted`, `subscribe`, `channel`), o.done
  // called once it has ended. Returns its controller.
  const play = (key, o) => {
    const script = SHOWS[key], W = o.window || STAGE;
    if (!script) throw new Error(`No Genesis show "${key}"`);
    const at = o.at || null, a = at ? Math.atan2(at.x - o.eye.x, o.eye.z - at.z) : o.az * DEG, holo = !!o.holo, geos = [], labels = [];
    const group = createNode({ rotation: { x: 0, y: -a, z: 0 } }), parts = createNode();
    addChild(group, parts);
    // The stage's size: from where the visitor stands, the window of the wall between STAGE.low and STAGE.high over
    // their eye, the hologram filling its height (or STAGE.wide of the view's width on a narrow screen).
    const cx = at ? at.x : STAGE.R * Math.sin(a), cz = at ? at.z : -STAGE.R * Math.cos(a), dist = Math.max(at ? STAGE.near : 4, Math.hypot(cx - o.eye.x, cz - o.eye.z));
    const hHalf = Math.atan(Math.tan(o.fov / 2 * DEG) * o.aspect), Z = script.size || SIZE;
    const low = W.floor ? Math.max(W.low * DEG, Math.atan2(W.floor - o.eye.y, dist)) : W.low * DEG, high = low + (W.high - W.low) * DEG;
    // The screen's room for it, as angles from the view's middle: from under the bar at the top (`STRIP.top`) to over
    // the caption strip at the foot, the strip measured once holding the script's longest caption.
    const kicker = o.aspect < 1 ? `${script.title} · turn the screen sideways to see it larger` : script.title;
    const strip = o.ui ? stripHeight(o.ui, script, kicker) + STRIP.gap + STRIP.margin : 0;
    // With no screen (the unit tier plays it in Node, with no `ui`) there is no room to keep to.
    const half = o.ui ? innerHeight / 2 : 0, k = half / Math.tan(o.fov / 2 * DEG), roomTop = o.ui ? Math.atan((half - STRIP.top) / k) : 0, roomFoot = o.ui ? Math.atan((strip - half) / k) : 0;
    const y0 = Math.max(STAGE.floor, o.eye.y + dist * Math.tan(low)), a0 = Math.atan2(y0 - o.eye.y, dist);
    // A screen too short for the window and the strip under it: the window as tall as the room it has; one with
    // next to no room (or none: the strip taller than the screen leaves under the bar) the whole window.
    const room = roomTop - roomFoot, roomy = !!o.ui && room >= (high - low) * STRIP.least;
    const y1 = Math.min(W.top || Infinity, W.under ? o.eye.y + (W.under.y - o.eye.y) * dist / (dist + W.under.r - STAGE.R) - W.under.gap : Infinity, o.eye.y + dist * Math.tan(roomy ? Math.min(high, a0 + room) : high));
    const scale = Math.min((y1 - y0) / Z.h, 2 * dist * Math.tan(hHalf) * STAGE.wide / Z.w);
    const foot = y0 - Z.foot * scale;
    group.position.x = cx; group.position.y = foot; group.position.z = cz;
    // The view turns to a little under the hologram's middle, so it stands clear of the caption at the screen's foot;
    // or, where that would put its top under the bar or its foot behind the strip, as near to that as keeps it clear.
    const a1 = Math.atan2(y0 + Z.h * scale - o.eye.y, dist), mid = Math.atan2(foot + (Z.foot + Z.h * 0.4) * scale - o.eye.y, dist), look = roomy ? Math.max(a1 - roomTop, Math.min(a0 - roomFoot, mid)) : mid;
    const aim = { x: cx, y: o.eye.y + dist * Math.tan(look), z: cz };
    let turned = !o.turn;
    const sway = STAGE.sway * DEG;
    // The stage the script builds on.
    const S = {
      holo,
      geo(g) { geos.push(g); return g; },
      node(geometry, p) { const n = createNode({ geometry, position: { x: p[0], y: p[1], z: p[2] }, scale: { x: 0.001, y: 0.001, z: 0.001 }, sightHidden: true }); addChild(parts, n); return n; },
      // A label beside a point of the stage: `dy` units over it, its words, colour and size; `plate` puts the words on
      // a lit plate of their own colour's opposite.
      label(p, dy, text, color, size = 1, plate = false) { const l = { x: p[0], y: p[1] + dy, z: p[2], text, color, size, plate, alpha: 0, w: -1, measured: "", shown: text, small: false, hex: /^[0-9a-f]{8}$/.test(text), px: 0, font: "" }; labels.push(l); return l; },
      // 0 before `a`, 1 after `a + d`, smooth between.
      span: (t, a0, d) => { if (d <= 0) return t >= a0 ? 1 : 0; const k = Math.max(0, Math.min(1, (t - a0) / d)); return k * k * (3 - 2 * k); },
      // A part coming into being: past full size a little, then settling.
      pop: (k) => (k <= 0 ? 0 : k >= 1 ? 1 : 1 + 1.6 * (k - 1) * (k - 1) * (k - 1) + 0.6 * (k - 1) * (k - 1)),
      put(n, k) { const v = Math.max(0.001, k); n.scale.x = n.scale.y = n.scale.z = v; n.visible = k > 0.002; },
      // A pulse `k` of the way from `p` to `q`.
      ray(n, p, q, k) {
        const qx = Array.isArray(q) ? q[0] : q.x, qy = Array.isArray(q) ? q[1] : q.y, qz = Array.isArray(q) ? q[2] : q.z;
        n.position.x = p[0] + (qx - p[0]) * k; n.position.y = p[1] + (qy - p[1]) * k; n.position.z = p[2] + (qz - p[2]) * k;
        const s = Math.sin(Math.PI * k) * 1.4 + 0.3; n.scale.x = n.scale.y = n.scale.z = s; n.visible = true;
      }
    };
    const step = kit(S), state = script.build(S);
    // The show's name along the top of the hologram, all the while it plays: the dome's chip over a plinth with
    // more than one entry may name another of them.
    const name = S.label([0, Z.foot + Z.h - NAME.down, 0], 0, script.title, HUE.gold, NAME.size);
    name.fit = true; name.alpha = 1;
    // The scan sheet: a band of light that climbs the hologram every few seconds (WebGL alone).
    const sheet = holo ? S.node(S.geo(scanSheet(HUE.teal, Z.w * 1.05, 0.5)), [0, 0, 0.3]) : null;
    addChild(o.root, group);
    // The lights: what they were, given back exactly at the end. The sky and the ground are the kind's own arrays,
    // which the show swaps for its own rather than writing into them.
    const L = o.lights, saved = L ? { lights: L.lights.slice(0, L.lightCount * 8), sky: L.sky, ground: L.ground, ambientFloor: L.ambientFloor, directStrength: L.directStrength, bloomStrength: L.bloomStrength } : null;
    const sky = saved ? Float32Array.from(saved.sky) : null, ground = saved ? Float32Array.from(saved.ground) : null;
    if (saved) { L.sky = sky; L.ground = ground; }
    const light = (d) => {
      if (!saved) return;
      const k = 1 - STAGE.dim * d;
      for (let n = 0; n < L.lightCount; n++) for (let c = 4; c < 7; c++) L.lights[n * 8 + c] = saved.lights[n * 8 + c] * k;
      for (let c = 0; c < 3; c++) { sky[c] = saved.sky[c] * (1 - 0.6 * d); ground[c] = saved.ground[c] * (1 - 0.6 * d); }
      L.ambientFloor = saved.ambientFloor * (1 - 0.55 * d); L.directStrength = saved.directStrength * k; L.bloomStrength = saved.bloomStrength + 0.25 * d;
    };
    const restore = () => { if (!saved) return; L.lights.set(saved.lights, 0); Object.assign(L, { sky: saved.sky, ground: saved.ground, ambientFloor: saved.ambientFloor, directStrength: saved.directStrength, bloomStrength: saved.bloomStrength }); };
    // The caption strip: the show's name, its current line and the STOP button.
    const ui = o.ui, gone = new AbortController();
    let line = -1, t = 0, stopping = -1, ended = false;
    // Reading aloud (`VOICE`). `voice` the element every line plays through (made when first wanted), `speaking` the
    // line being said (`voice`, its clip on its way or playing, or the browser's utterance) and `saying` its clip's
    // address, `shown` the clip `voice` holds ("" while it holds the silence that unlocks it), `held` how long it has
    // held the clock, `who` the voice, `bad` the clips that failed, `level` the voice's row in the sound panel.
    // Each clip is fetched whole and played from memory (`got`: a clip's address to its object address, empty while
    // its fetch is on its way; `pull` gives those fetches up): the site answers a clip's byte ranges with the whole
    // file, and iPhone's Safari refuses media from a server that will not answer a range, but serves a blob's itself.
    const synth = ui && ui.voice && window.speechSynthesis && typeof window.SpeechSynthesisUtterance === "function" ? window.speechSynthesis : null;
    const recorded = !!(ui && ui.voice && typeof window.Audio === "function"), bad = new Set(), got = new Map();
    const level = o.sound && o.sound.channel && (synth || recorded) ? o.sound.channel(VOICE.channel) : null;
    let aloud = false, speaking = null, saying = "", shown = "", held = 0, who = VOICE.voices[0], voice = null, unlocked = false, pull = new AbortController();
    // Only this show's own voice is stopped: its clip, or the utterance it gave the browser.
    const hush = () => {
      if (speaking && speaking === voice) voice.pause();
      else if (speaking && synth) synth.cancel();
      speaking = null; saying = ""; held = 0;
    };
    // The browser's own speech: the line whose clip failed, and every line where this page has no clips.
    const speak = (text) => {
      const by = synth ? voiceOf(synth) : null;
      if (!by) return;
      const u = new window.SpeechSynthesisUtterance(said(text)), over = () => { if (speaking === u) speaking = null; };
      u.voice = by; u.lang = by.lang; u.volume = level ? level.gain : 1; u.onend = u.onerror = over;
      speaking = u;
      synth.speak(u);
    };
    // The voice's button: its voice's name, there while reading aloud and this page has the clips (the strip, a
    // button wider or narrower, placed again).
    const named = () => { ui.who.textContent = `VOICE: ${who.toUpperCase()}`; ui.who.hidden = !aloud || VOICE.found === false; place(); };
    const clips = () => recorded && VOICE.found !== false;
    // A clip failed (its fetch, or the element playing it): that line is the browser's. Only on a page opened from
    // disk, before any clip has sounded, does the page have none (the voice's button goes, the browser's speech reads
    // from here on); a served page never concludes that and keeps the button, and one clip that failed to come takes
    // nothing from the next line.
    const failed = (url) => {
      if (!url) return;
      bad.add(url);
      if (VOICE.found === null && !VOICE.fetched) { VOICE.found = false; if (ui.who) named(); }
      if (speaking === voice && saying === url) { speaking = null; saying = ""; if (line >= 0) speak(script.captions[line][1]); }
    };
    // The silence's events are not a line's.
    const element = () => {
      const a = new window.Audio();
      a.preload = "auto";
      a.addEventListener("error", () => failed(shown), { signal: gone.signal });
      a.addEventListener("playing", () => { if (shown) VOICE.found = true; }, { signal: gone.signal });
      a.addEventListener("ended", () => { if (!shown) return; VOICE.found = true; if (speaking === a && saying === shown) { speaking = null; saying = ""; } }, { signal: gone.signal });
      return a;
    };
    // A line's clip in hand: it plays, if that line is still the one being said (a clip that comes late for a line
    // passed, hushed or stopped never sounds). Refused (not for being hushed before it began): the browser's speech
    // takes the line.
    const start = (url, src) => {
      if (!voice || speaking !== voice || saying !== url) return;
      if (shown !== url || voice.getAttribute("src") !== src) { shown = url; voice.setAttribute("src", src); voice.load(); }
      else if (voice.currentTime) voice.currentTime = 0;
      voice.muted = false; voice.volume = level ? level.gain : 1;
      const played = voice.play();
      if (played) played.catch((error) => { if (error && error.name === "AbortError" || speaking !== voice || saying !== url) return; speaking = null; saying = ""; if (line >= 0) speak(script.captions[line][1]); });
    };
    // A clip's object address, if it is in hand; else "" and its fetch begun (once), its line started when it comes.
    // A fetch the network failed (the answer or its body) is asked for once more after `retry` seconds; one that fails again, or answers
    // anything but OK, is a failed clip. The blob is typed as the MP3 it is, whatever type the server named (Safari
    // refuses a blob whose type it cannot play). The page opened from disk cannot fetch its own files, so there the
    // element is given the clip's address.
    const fetched = (url) => {
      let k = got.get(url);
      if (k) return k.src;
      k = { src: VOICE.fetched ? "" : url };
      got.set(url, k);
      if (k.src) return k.src;
      const signal = pull.signal;
      // The network failing the answer or its body (a 200 whose connection drops mid-read) is tried again; an answer
      // other than OK, carrying its status, and a fetch given up are not.
      const pulled = (again) => fetch(url, { signal }).then((r) => { if (!r.ok) throw Object.assign(new Error(`clip ${r.status}`), { status: r.status }); return r.arrayBuffer(); }).catch((error) => { if (again || signal.aborted || error.status) throw error; return new Promise((done) => setTimeout(done, VOICE.retry * 1000)).then(() => pulled(true)); });
      pulled(false).then((bytes) => {
        if (signal.aborted) return;
        k.src = URL.createObjectURL(new Blob([bytes], { type: "audio/mpeg" }));
        start(url, k.src);
      }, () => { if (signal.aborted) return; got.delete(url); failed(url); });
      return "";
    };
    // Every fetch on its way given up (reading aloud turned off), its clip to be asked for again if wanted.
    const cancel = () => { pull.abort(); pull = new AbortController(); for (const [url, k] of got) if (!k.src) got.delete(url); };
    // Every clip let go and every fetch on its way given up: the show over, or the voice changed.
    const drop = () => {
      cancel();
      for (const k of got.values()) if (k.src.startsWith("blob:")) URL.revokeObjectURL(k.src);
      got.clear(); shown = "";
    };
    const say = (text) => {
      if (!aloud) return;
      hush();
      if (!text || o.sound && o.sound.muted) return;
      const url = clipOf(who, key, text);
      if (!clips() || bad.has(url)) { speak(text); return; }
      if (!voice) voice = element();
      speaking = voice; saying = url;
      const src = fetched(url);
      if (src) start(url, src);
      // The next line's clip, fetched ahead.
      const next = line + 1 < script.captions.length ? clipOf(who, key, script.captions[line + 1][1]) : "";
      if (next && !bad.has(next)) fetched(next);
    };
    // Inside the press that turns reading aloud on, or that starts a show with it on: unless that press has just
    // played its line's clip, the element plays the silence once, muted, and the browser's speech says nothing once,
    // so both may sound later without a press of their own (a phone's browser asks for that, and the clip may still
    // be on its way). The line that is showing, or the first, is fetched now.
    const unlock = () => {
      if (unlocked || !aloud) return;
      unlocked = true;
      const by = synth ? voiceOf(synth) : null;
      if (by && !synth.speaking && !synth.pending) { const u = new window.SpeechSynthesisUtterance(""); u.voice = by; u.lang = by.lang; u.volume = 0; synth.speak(u); }
      if (!clips()) return;
      const url = clipOf(who, key, script.captions[Math.max(0, line)][1]);
      if (!bad.has(url)) fetched(url);
      if (voice && speaking === voice && shown === saying) return;
      if (!voice) voice = element();
      shown = ""; voice.setAttribute("src", silence()); voice.load(); voice.muted = true;
      const played = voice.play();
      if (played) played.catch(() => {});
    };
    const quiet = o.sound && (synth || recorded) ? o.sound.subscribe((muted) => { if (muted) hush(); }) : null;
    // The voice's level moved in the sound panel: the line being said takes it at once.
    if (level) level.subscribe((gain) => { if (speaking) speaking.volume = gain; });
    // The strip stands just under the hologram's foot, as the view turned to the show sees it (`STRIP`): its top
    // `gap` pixels under the foot when it holds the script's longest caption, a shorter one leaving its top lower;
    // never lower than the foot of the screen leaves it.
    const place = () => {
      const half = innerHeight / 2, footAt = half + half / Math.tan(o.fov / 2 * DEG) * Math.tan(Math.atan2(aim.y - o.eye.y, dist) - Math.atan2(y0 - o.eye.y, dist));
      ui.box.style.setProperty("--gs-bottom", `${Math.max(STRIP.margin, Math.round(innerHeight - footAt - STRIP.gap - stripHeight(ui, script, kicker)))}px`);
    };
    if (ui) {
      ui.kicker.textContent = kicker; ui.caption.textContent = ""; ui.box.hidden = false;
      ui.close.addEventListener("click", () => { ui.close.blur(); stop(); }, { signal: gone.signal });
      if (ui.voice) {
        ui.voice.hidden = !synth && !recorded;
        if (synth || recorded) {
          try { aloud = localStorage.getItem(VOICE.key) === "on"; } catch {}
          ui.voice.setAttribute("aria-pressed", String(aloud));
          const again = () => { if (aloud && line >= 0 && stopping < 0) say(script.captions[line][1]); else hush(); };
          ui.voice.addEventListener("click", () => {
            aloud = !aloud; ui.voice.blur(); ui.voice.setAttribute("aria-pressed", String(aloud));
            try { localStorage.setItem(VOICE.key, aloud ? "on" : "off"); } catch {}
            if (ui.who && recorded) named();
            again();
            if (!aloud) cancel();
            unlock();
          }, { signal: gone.signal });
          // The voice's button, while reading aloud: the next voice, the line being said begun again in it.
          if (ui.who && recorded) {
            try { const kept = localStorage.getItem(VOICE.who); if (VOICE.voices.includes(kept)) who = kept; } catch {}
            named();
            ui.who.addEventListener("click", () => {
              who = VOICE.voices[(VOICE.voices.indexOf(who) + 1) % VOICE.voices.length]; ui.who.blur();
              try { localStorage.setItem(VOICE.who, who); } catch {}
              named();
              // The other voice's clips are fetched afresh; this one's let go.
              hush(); drop();
              again();
            }, { signal: gone.signal });
          }
        }
      }
      place();
      addEventListener("resize", place, { signal: gone.signal });
      // Reading aloud on already: the press that started this show is the one that lets its voice sound.
      unlock();
    }
    const caption = () => {
      let at = -1;
      for (let i = 0; i < script.captions.length; i++) if (t >= script.captions[i][0]) at = i;
      if (t >= script.length - 2.5) at = -2;
      // Stopped: the caption up stays through the fold, and no new line is shown or said.
      if (at === line || !ui || stopping >= 0) return;
      line = at;
      ui.caption.textContent = at >= 0 ? script.captions[at][1] : "";
      say(at >= 0 ? script.captions[at][1] : "");
    };
    const end = () => {
      if (ended) return;
      ended = true;
      restore();
      removeChild(o.root, group);
      geos.length = 0; labels.length = 0;
      hush();
      gone.abort();
      // The element let go, then every clip it was given and every fetch still on its way; the voice's row leaves the
      // sound panel.
      if (voice) { voice.removeAttribute("src"); voice.load(); }
      voice = null; drop();
      if (quiet) quiet();
      if (level) level.release();
      if (ui && ui.who) ui.who.hidden = true;
      if (ui) { ui.box.hidden = true; ui.caption.textContent = ""; ui.box.style.removeProperty("--gs-bottom"); }
      if (o.done) o.done();
    };
    // Stopped: the voice at once, the hologram as it powers off.
    const stop = () => { if (!ended && stopping < 0) { stopping = 0; hush(); } };
    let power = 0;
    const self = {
      key,
      get running() { return !ended; },
      get t() { return t; },
      update(dt, px, pz) {
        if (ended) return;
        // A line still being said holds the clock just short of the next one (or of the last one's going).
        let pass = dt;
        if (speaking && stopping < 0) {
          const next = line + 1 < script.captions.length ? script.captions[line + 1][0] : script.length - 2.5;
          if (t + dt >= next - VOICE.lead) { held += dt; if (held < VOICE.hold) pass = Math.max(0, next - VOICE.lead - t); else hush(); }
        }
        t += pass;
        if (stopping >= 0) stopping += dt;
        else if (t >= script.length || Math.hypot(px - o.from.x, pz - o.from.z) > STAGE.away) stop();
        // Power: on over STAGE.on, off over STAGE.off (or by the script's end); the hologram opens and folds on its
        // middle line, as a projection switching on and off.
        power = stopping >= 0 ? Math.max(0, Math.min(power, 1 - stopping / STAGE.off)) : Math.min(1, t / STAGE.on);
        if (stopping >= STAGE.off) { end(); return; }
        light(power);
        // The pilot takes the turn once the pop-up has let the view go.
        if (!turned && t < 1.5) turned = o.turn(aim.x, aim.y, aim.z);
        group.rotation.y = -a + sway * Math.sin(TAU * t / STAGE.swayPeriod);
        // The flicker: a slow shimmer and, now and then, a brief drop, as a projection does.
        const tick = t % 4.7, flick = (tick < 0.05 || (tick > 0.11 && tick < 0.14) ? 0.55 : 1) * (0.93 + 0.07 * Math.sin(t * 31));
        group.scale.x = group.scale.z = scale; group.scale.y = scale * Math.max(0.002, power);
        group.position.y = foot + (1 - power) * (Z.h / 2 + Z.foot) * scale;
        step(t);
        if (script.pose) script.pose(state, t, S);
        for (let i = 0; i < parts.children.length; i++) { const n = parts.children[i]; if (n !== sheet) n.glow = flick; }
        if (sheet) { const u = (t / 3.2) % 1; sheet.position.y = Z.foot + u * (Z.h + 0.3); S.put(sheet, power * Math.sin(Math.PI * u)); }
        caption();
      },
      // The labels, written on the overlay where their points stand on screen this frame (allocation-free: each
      // label's width is measured once a text).
      draw(ctx, project) {
        if (ended || power < 0.6) return;
        const ry = group.rotation.y, c = Math.cos(ry), s = Math.sin(ry), sx = group.scale.x, sy = group.scale.y, small = ctx.canvas.parentElement.clientWidth < 560 || ctx.canvas.parentElement.clientHeight < 500;
        // The kit's words keep their size against the hologram's on the screen (`LABEL`), so a smaller hologram's words
        // stay as far apart as a larger one's.
        const mid = project(group.position.x, group.position.y + 2 * sy, group.position.z), mx = mid ? mid.x : 0, my = mid ? mid.y : 0, side = mid ? project(group.position.x + c * sx, group.position.y + 2 * sy, group.position.z - s * sx) : null;
        const fit = side ? Math.max(LABEL.min, Math.min(LABEL.max, Math.hypot(side.x - mx, side.y - my) * LABEL.perUnit)) : 13;
        ctx.save();
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        for (let i = 0; i < labels.length; i++) {
          const l = labels[i];
          if (l.alpha <= 0.01) continue;
          const wx = group.position.x + (l.x * c + l.z * s) * sx, wy = group.position.y + l.y * sy, wz = group.position.z + (-l.x * s + l.z * c) * sx;
          const p = project(wx, wy, wz);
          if (!p) continue;
          const px = p.x, py = p.y, size = Math.round((l.fit ? fit : small ? 10 : 13) * l.size);
          if (l.px !== size) { l.px = size; l.font = `600 ${size}px ${MONO}`; l.w = -1; }
          ctx.font = l.font;
          // On a small screen a hash shows its first five digits, so neighbours' labels keep apart.
          if (l.measured !== l.text || l.w < 0 || l.small !== small) { l.shown = small && l.hex ? l.text.slice(0, 5) : l.text; l.w = ctx.measureText(l.shown).width; l.measured = l.text; l.small = small; }
          ctx.globalAlpha = Math.min(1, l.alpha) * (0.88 + 0.12 * Math.sin(t * 23 + i));
          ctx.fillStyle = l.plate ? "rgba(255,179,71,0.92)" : "rgba(8,9,22,0.62)";
          ctx.fillRect(px - l.w / 2 - 5, py - size * 0.7, l.w + 10, size * 1.4);
          ctx.fillStyle = l.color;
          ctx.fillText(l.shown, px, py);
        }
        ctx.restore();
      },
      stop,
      // Gone at once, the lights back (the room left mid-show).
      end,
      get stats() { return { key, t, running: !ended, power, nodes: parts.children.length, scale, foot, wide: Z.w, aim: { ...aim }, labels: labels.filter((l) => l.alpha > 0.01).length, aloud, voice: who, saying: !speaking ? "" : speaking === voice ? saying : "speech", elements: voice ? 1 : 0, clips: got.size }; }
    };
    return self;
  };
  BL.timechainGenesisShows = { SHOWS, STAGE, HUE, VOICE, clipOf, said, play, has: (key) => Object.hasOwn(SHOWS, key), add: (key, script) => { SHOWS[key] = script; } };
})();
