// Icons shared by the island menu and Ooga Chat (src/ooga-chat/), so
// neither redraws them. `svg(name)` returns a fresh element; an element carrying `data-native-icon="<name>"` gets one
// prepended by `fill(root)` (hud.js fills the island's menu at load). `offbeat` is Ooga Chat's mark, which its build also
// draws as the app's favicons and icons (scripts/ooga-chat.mjs), and `dsb` DSB Land's destination mark; `voice()` is the roster's voice mark (the microphone, `mic`, and `drawMic` on a canvas), which hud.js and Ooga Chat both draw, and `link()` with `LINK_WORDS` the voice link's.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const NS = "http://www.w3.org/2000/svg";
  // The dropdown triangle on the island, World Map and Ooga Chat. The views own images in Chat.
  // native.css uses the same SVG for the select arrow and the button mask.
  const mask = (name, svg) => window.document?.documentElement?.style?.setProperty?.(name, `url("data:image/svg+xml,${encodeURIComponent(svg)}")`);
  const caret = d => `<svg xmlns="${NS}" viewBox="0 0 10 5"><path fill="#f3efe4" d="${d}"/></svg>`;
  mask("--dropdown-caret", caret("M0 0h10L5 5Z"));
  mask("--dropdown-caret-up", caret("M0 5h10L5 0Z"));
  const action = (name, d) => mask(`--voice-${name}`, `<svg xmlns="${NS}" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`);
  // Sliders open the device picker. The microphone stays on actions that start or mute speech.
  const SLIDERS = "M3 5h3M10 5h11M6 5a2 2 0 1 1 4 0 2 2 0 1 1-4 0zM3 12h11M18 12h3M14 12a2 2 0 1 1 4 0 2 2 0 1 1-4 0zM3 19h3M10 19h11M6 19a2 2 0 1 1 4 0 2 2 0 1 1-4 0z";
  action("picker", SLIDERS);
  action("input", "M9 5.5a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0zM5 11a7 7 0 0 0 14 0M12 18v4m-3 0h6");
  action("join", "M13 3h7v18h-7M3 12h12m-5-5 5 5-5 5");
  action("listen", "M3 15v-3a9 9 0 0 1 18 0v3M3 14h4v7H5q-2 0-2-2zM21 14h-4v7h2q2 0 2-2z");
  action("ask", "M7 13V6a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-6a1.5 1.5 0 0 1 3 0v7-4a1.5 1.5 0 0 1 3 0v7a7 7 0 0 1-12 5l-4-6q-1-3 2-2l2 2");
  action("leave", "M10 3H4v18h6M9 12h12l-5-5m5 5-5 5");
  action("end", "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M9 9h6v6H9z");
  // name: [class, viewBox, crisp, [[fill, d, class?], ...]] or a circle list for the round online mark.
  const ICONS = {
    bananas: ["banana-icon", "-0.5 0 9 10", true, [
      ["#2b1b10", "M0 0h3v1H0zM0 1h1v1H0zM2 1h1v1H2zM0 2h1v1H0zM2 2h2v1H2zM0 3h1v1H0zM3 3h1v1H3zM0 4h1v1H0zM3 4h2v1H3zM0 5h1v1H0zM4 5h2v1H4zM0 6h2v1H0zM5 6h2v1H5zM1 7h1v1H1zM6 7h2v1H6zM1 8h3v1H1zM7 8h1v1H7zM3 9h5v1H3z"],
      ["#ffd84a", "M1 3h2v2H1zM1 5h3v1H1zM2 6h3v1H2zM2 7h4v1H2zM4 8h3v1H4z"],
      ["#789a3b", "M1 1h1v2H1z"]]],
    roster: ["caveman-icon", "0 0 9 10", true, [
      ["#2b1b10", "M0 0h9v1H0zM0 1h1v6H0zM8 1h1v6H8zM0 7h2v1H0zM7 7h2v1H7zM1 8h1v1H1zM7 8h1v1H7zM1 9h7v1H1z"],
      ["#d9a06b", "M1 1h7v1H1z"],
      ["#151312", "M1 2h7v1H1zM1 5h7v1H1zM1 6h1v1H1zM3 6h3v1H3zM7 6h1v1H7zM2 7h5v2H2z"],
      ["#ffbd7e", "M3 3h3v2H3z"],
      ["#f2efe4", "M1 3h2v1H1zM6 3h2v1H6zM1 4h1v1H1zM7 4h1v1H7zM2 6h1v1H2zM6 6h1v1H6z"],
      ["#141414", "M2 4h1v1H2zM6 4h1v1H6z"]]],
    players: [null, "0 0 9 9", false, [["#2b1b10", 3.5], ["#22c55e", 2.5]]],
    chat: [null, "0 0 9 9", true, [
      ["#2b1b10", "M0 0h9v7H5v1H4v1H1V7H0z"],
      ["#f3efe4", "M1 1h7v5H4v1H3v1H2V6H1z"],
      ["#5c4425", "M2 3h1v1H2zM4 3h1v1H4zM6 3h1v1H6z"]]],
    // Offbeat, Ooga Chat's five purple bars. The 16px grid includes the favicon's padding.
    offbeat: ["offbeat-icon", "0 0 16 16", true, [
      ["#b18aff", "M1 6h2v4H1zM4 2h2v12H4zM7 5h2v6H7zM10 3h2v10H10zM13 6h2v4H13z"]]],
    // The Ember Den's seat: a playing card with a black spade.
    poker: ["poker-icon", "0 0 9 10", true, [
      ["#2b1b10", "M1 0h7v1H1zM0 1h1v8H0zM8 1h1v8H8zM1 9h7v1H1z"],
      ["#f3efe4", "M1 1h7v8H1z"],
      ["#151312", "M4 2h1v1H4zM3 3h3v1H3zM2 4h5v2H2zM4 6h1v1H4zM3 7h3v1H3z"]]],
    // Open the island in Ooga Chat. The 16px favicon blocks from hub-models.js, with the background left clear.
    obl: ["obl-icon", "0 0 16 16", true, [
      ["#47563b", "M2 4h1v1H2zM13 4h1v1H13zM12 7h1v1H12zM6 8h1v1H6zM9 8h1v1H9zM1 9h1v1H1zM14 9h1v1H14zM2 12h1v1H2zM7 12h2v1H7zM13 12h1v1H13z"],
      ["#657a56", "M5 2h2v1H5zM9 2h2v1H9zM3 3h1v1H3zM7 3h2v1H7zM12 3h1v1H12zM10 5h1v1H10zM3 7h1v2H3zM12 8h1v1H12zM2 10h1v2H2zM5 10h1v1H5zM10 10h1v1H10zM13 10h1v2H13zM3 12h1v1H3zM12 12h1v1H12zM6 13h1v1H6zM9 13h1v1H9z"],
      ["#7aa872", "M7 1h2v2H7zM4 3h1v1H4zM6 3h1v1H6zM11 3h1v1H11zM3 4h1v1H3zM5 4h1v2H5zM10 4h1v1H10zM12 4h1v1H12zM4 5h1v1H4zM11 5h1v1H11zM1 7h2v2H1zM13 7h2v2H13zM2 9h2v1H2zM12 9h2v1H12zM4 10h1v1H4zM11 10h1v1H11zM5 11h1v1H5zM10 11h1v1H10zM4 12h1v1H4zM6 12h1v1H6zM9 12h1v1H9zM11 12h1v1H11zM5 13h1v1H5zM7 13h2v2H7zM10 13h1v1H10z"],
      ["#a6c889", "M5 3h1v1H5zM9 3h2v1H9zM4 4h1v1H4zM11 4h1v1H11zM3 10h1v2H3zM12 10h1v2H12zM4 11h1v1H4zM11 11h1v1H11zM5 12h1v1H5zM10 12h1v1H10z"],
      ["#736429", "M7 6h2v1H7zM6 7h1v1H6zM9 7h1v1H9zM7 9h2v1H7z"],
      ["#f6d758", "M7 7h2v2H7z"]]],
    // DSB Land's destination mark.
    dsb: ["dsb-island-icon", "0 0 64 48", false, [
      ["#195c78", "m3 30 9-8 30-6 18 12-5 11-23 7-24-6z"],
      ["#d8bd7b", "m7 28 12-10 7-12 13 4 7 11 11 7-6 8-21 7-20-7z"],
      ["#7c8b54", "m11 27 11-8 6-11 10 4 6 11 9 5-5 6-18 6-17-6z"],
      ["#b1b38b", "m18 22 10-14 10 4 3 8-11-3z"],
      ["#f4eed6", "M20 8h13v3H20zM21 11h3v10h-3zM29 11h3v10h-3zM35 23h8v8h-8zM44 27h7v7h-7zM29 29h7v7h-7z"],
      ["#4388b7", "M35 21h8v3h-8zM44 25h7v3h-7zM29 27h7v3h-7zM38 27h2v4h-2zM46 30h2v4h-2zM31 32h2v4h-2z"],
      ["#526b3c", "m15 23-3 8h6zm6 4-3 8h6z"],
      ["#69b6c5", "m8 39 22 6 22-7v2l-22 7-22-6z"]]]
  };
  // The roster's voice mark, the microphone (`mic`, below) in currentColor; a stylesheet shows the parts each state needs:
  // hollow in voice, filling with the voice's level while speaking, crossed out when muted or silenced here.
  const voice = () => mic();
  // The same microphone on a canvas (the nameplates over Oogas, remote-players.js): `size` pixels square
  // at `x`, `y` in `color`, its capsule filled from the bottom by `level` (0 to 1), and crossed out when `muted`, its slash
  // edged in `edge` as the names are. Its paths are made once; nothing is allocated a draw.
  let micPaths = null;
  const drawMic = (ctx, x, y, size, color, muted, level, edge) => {
    if (!micPaths) micPaths = { head: new Path2D("M9 5.5a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0z"), stand: new Path2D("M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5v3M8.5 21.2h7"), slash: new Path2D("M4 3l16 18") };
    const k = size / 24;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(k, k);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = 2;
    ctx.fillStyle = ctx.strokeStyle = color;
    if (level > 0 && !muted) {
      ctx.save();
      ctx.clip(micPaths.head);
      ctx.fillRect(9, 2.5 + 11 * (1 - level), 6, 11 * level);
      ctx.restore();
    }
    ctx.stroke(micPaths.head);
    ctx.stroke(micPaths.stand);
    if (muted) {
      ctx.strokeStyle = edge;
      ctx.lineWidth = 5;
      ctx.stroke(micPaths.slash);
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.stroke(micPaths.slash);
    }
    ctx.restore();
  };
  const part = (tag, attrs) => { const el = document.createElementNS(NS, tag); for (const k in attrs) el.setAttribute(k, attrs[k]); return el; };
  // Line icons shared by the island and Ooga Chat.
  const LINES = {
    sliders: [SLIDERS],
    wave: ["M2 10v4M7 6v12M12 2v20M17 7v10M22 10v4"],
    eye: ["M1.5 12S5 5 12 5s10.5 7 10.5 7S19 19 12 19 1.5 12 1.5 12Z", "M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z"],
    drone: ["M9 5.5a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0Zm13 0a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0Z",
      "M9 18.5a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0Zm13 0a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0Z",
      "M8 8l8 8m0-8-8 8"],
    stream: ["M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM10 8l5 3-5 3zM8 21h8"]
  };
  const line = (paths) => {
    const el = part("svg", { viewBox: "0 0 24 24", "aria-hidden": "true", fill: "none", stroke: "currentColor",
      "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round" });
    for (const d of paths) el.append(part("path", { d }));
    return el;
  };
  const svg = (name) => {
    if (LINES[name]) return line(LINES[name]);
    const icon = ICONS[name];
    if (!icon) throw new Error(`No native icon "${name}"`);
    const [cls, viewBox, crisp, parts] = icon, el = document.createElementNS(NS, "svg");
    if (cls) el.setAttribute("class", cls);
    el.setAttribute("viewBox", viewBox);
    if (crisp) el.setAttribute("shape-rendering", "crispEdges");
    el.setAttribute("aria-hidden", "true");
    for (const [fill, shape] of parts) {
      const part = document.createElementNS(NS, typeof shape === "number" ? "circle" : "path");
      if (typeof shape === "number") {
        part.setAttribute("cx", "4.5"); part.setAttribute("cy", "4.5"); part.setAttribute("r", String(shape));
      } else part.setAttribute("d", shape);
      part.setAttribute("fill", fill);
      el.append(part);
    }
    return el;
  };
  const fill = (root) => {
    for (const el of root.querySelectorAll("[data-native-icon]")) if (!el.querySelector(":scope > svg")) el.prepend(svg(el.dataset.nativeIcon));
  };
  // A voice link's mark, an 11x11 pixel chain of two links in currentColor, and what it says in each state; the
  // island's Online Oogas and Ooga Chat's both draw it.
  const LINK_PATH = "M7 0h3v1H7zM6 1h1v1H6zM9 1h2v1H9zM5 2h1v1H5zM10 2h1v1h-1zM4 3h1v1H4zM10 3h1v1h-1zM4 4h1v1H4zM9 4h1v1H9zM2 5h1v1H2zM4 5h1v1H4zM8 5h1v1H8zM1 6h1v1H1zM4 6h4v1H4zM0 7h1v1H0zM0 8h1v1H0zM5 8h1v1H5zM0 9h2v1H0zM4 9h1v1H4zM1 10h3v1H1z";
  const link = () => {
    const el = document.createElementNS(NS, "svg");
    el.setAttribute("viewBox", "0 0 11 11");
    el.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(NS, "path");
    path.setAttribute("fill", "currentColor");
    path.setAttribute("d", LINK_PATH);
    el.append(path);
    return el;
  };
  const LINK_WORDS = Object.freeze({
    none: (name) => `Ask ${name} to link voices`,
    asked: (name) => `Waiting for ${name} to link back. Click to cancel`,
    incoming: (name) => `${name} wants to link voices. Click to accept`,
    linked: (name) => `Voices linked with ${name}: click to unlink`,
  });
  // The microphone, drawn smooth in currentColor on a 24-unit grid: a capsule, its yoke and stand. `mic-level` fills the
  // capsule from the bottom by the CSS variable `--lv` (0 to 1, a voice's level); `mic-gap` (a cut in the microphone,
  // through a mask of its own, so it is clean on any background) and `mic-slash` cross it out. A stylesheet shows the
  // parts each state needs. Every icon names its own mask and clip, so any number stand on a page.
  let micIds = 0;
  const MIC_HEAD = { x: "9", y: "2.5", width: "6", height: "11", rx: "3" };
  const mic = () => {
    const n = ++micIds, el = part("svg", { class: "mic-icon", viewBox: "0 0 24 24", "aria-hidden": "true" });
    const cut = part("mask", { id: `mic-cut-${n}`, maskUnits: "userSpaceOnUse", x: "0", y: "0", width: "24", height: "24" });
    cut.append(part("rect", { width: "24", height: "24", fill: "#fff" }), part("path", { class: "mic-gap", d: "M4 3l16 18", stroke: "#000", "stroke-width": "5", "stroke-linecap": "round" }));
    const head = part("clipPath", { id: `mic-head-${n}` });
    head.append(part("rect", MIC_HEAD));
    const body = part("g", { class: "mic-body", mask: `url(#mic-cut-${n})` });
    body.append(part("rect", { class: "mic-level", ...MIC_HEAD, rx: "0", height: "11", fill: "currentColor", "clip-path": `url(#mic-head-${n})` }),
      part("rect", { class: "mic-capsule", ...MIC_HEAD, fill: "none", stroke: "currentColor", "stroke-width": "2" }),
      part("path", { class: "mic-stand", d: "M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5v3M8.5 21.2h7", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round" }));
    const defs = part("defs", {});
    defs.append(cut, head);
    el.append(defs, body, part("path", { class: "mic-slash", d: "M4 3l16 18", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round" }));
    return el;
  };
  // A microphone button's words beside its microphone (style.css `.foot-button > .mic-icon`, shown by `data-mic`): the
  // first call puts the icon in, then only the words change, so the panels set a label as they set text.
  const label = (button, text) => {
    let words = button.querySelector(":scope > .mic-label");
    if (!words) {
      words = document.createElement("span");
      words.className = "mic-label";
      button.replaceChildren(mic(), words);
    }
    if (words.textContent !== text) words.textContent = text;
  };
  // Only speaking to idle fades: new speech and either mute change take their colour at once.
  const setVoiceLook = (el, look) => {
    if (el.dataset.voice === look) return;
    el.dataset.voiceFade = String(el.dataset.voice === "speaking" && look === "on");
    el.dataset.voice = look;
  };
  // A voice's shown level from one meter reading (its RMS): the raw level against a loud voice's (LEVEL_FULL), so a soft
  // microphone shows soft, rising at once and falling LEVEL_FALL of the way down each reading, so words never step.
  const LEVEL_FULL = 0.2, LEVEL_FALL = 0.7;
  const shapeLevel = (shown, rms) => {
    const raw = Math.min(1, rms / LEVEL_FULL), next = raw >= shown ? raw : shown + (raw - shown) * LEVEL_FALL;
    return next < 0.01 ? 0 : next;
  };
  BL.nativeIcons = { svg, line, fill, voice, link, mic, label, drawMic, setVoiceLook, shapeLevel, LINK_WORDS, names: Object.keys(ICONS).concat(Object.keys(LINES)), ICONS };
})();
