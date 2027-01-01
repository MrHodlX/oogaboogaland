// Hosted pages only: each group of modules tagged `data-defer` in src/index.html leaves the page's one inline script
// for js/<group>-<hash>.js (audio/<group>-<hash>.mp3 for hunt tracks), named in `BL.deferredScripts` at the head of the script, where
// src/js/deferred.js finds it when the group is first needed (the Timechain Sphere's rooms, once a visitor commits to
// one). The page's script policy gains 'self' for that file, as src/index.html already allows; the portable page
// (oogaboogaland.html) keeps every module inline, so file:// and a single download still work. `transform(src, text)`
// may rewrite a module's text as it enters its bundle: `--image-assets` writes the DSB rooms' pictures out of the dsb
// bundle that way (`externalizePictures`), and `inline` names modules left in the page whose text it rewrites in place.
// `pack(text, kind)` rewrites each file's whole text as it is written, before it is hashed and named: scripts/site.mjs
// passes scripts/distribution-minify.mjs's `pack`, so each staged file is minified once.
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { gzipSync } from "node:zlib";
import "../src/js/character-baked.js";
import { sceneBundle } from "./distribution-scene.mjs";
import { stageHuntTrack } from "./distribution-audio.mjs";

const hash = (text, encoding) => createHash("sha256").update(text, "utf8").digest(encoding);
export function externalizeModules(html, out, deferred, block, terrainWorker = null, transform = (src, text) => text, inline = [], micFilter = null, keepGeometry = null, hiddenClock = null, pack = (text) => text, deferredStyles = null) {
  const script = html.match(/<script>([\s\S]*?)<\/script>/);
  if (!script) throw new Error("distribution: no inline script");
  const oldPolicy = `script-src 'sha256-${hash(script[1], "base64")}'`;
  if (html.split(oldPolicy).length !== 2) throw new Error("distribution: script hash not found");
  let body = script[1];
  // Index the exact module markers once. Searching the whole page for every
  // module used to scan the large embedded recordings hundreds of times.
  const offsets = new Map();
  for (const match of body.matchAll(/\/\/ ---- ([^\n]+?\.js) ----\n/g)) {
    if (offsets.has(match[1])) throw new Error(`distribution: duplicate marker for ${match[1]}`);
    offsets.set(match[1], match.index);
  }
  const named = {}, taken = [];
  mkdirSync(join(out, "js"), { recursive: true });
  for (const [group, sources] of deferred) {
    const parts = sources.map((src) => {
      const text = block(src);
      // Callers can also supply plain, unmarked blocks.
      const marked = text.startsWith(`// ---- ${src} ----\n`);
      const at = marked ? offsets.get(src) : body.indexOf(text);
      if (marked ? at === undefined || !body.startsWith(text, at) : at < 0 || body.indexOf(text, at + text.length) >= 0)
        throw new Error(`distribution: ${src} is not in the page exactly once`);
      taken.push([at, at + text.length, src]);
      return transform(src, text);
    });
    if (group.startsWith("halloween-track-")) {
      named[group] = stageHuntTrack(group, parts, out);
      continue;
    }
    const bundle = sceneBundle(group, parts, pack), name = `${group}-${hash(bundle, "hex").slice(0, 16)}.js`;
    writeFileSync(join(out, "js", name), bundle);
    named[group] = `/js/${name}`;
  }
  // The page is tens of megabytes: what the groups took is cut out of it once, not copied again for each module.
  let end = 0, kept = "";
  for (const [from, to, src] of taken.sort((a, b) => a[0] - b[0])) {
    if (from < end) throw new Error(`distribution: ${src} is not in the page exactly once`);
    kept += body.slice(end, from);
    end = to;
  }
  body = kept + body.slice(end);
  // A module that stays in the page's own script (`inline`) goes through `transform` where it stands.
  for (const src of inline) {
    const text = block(src);
    if (body.split(text).length !== 2) throw new Error(`distribution: ${src} is not in the page exactly once`);
    body = body.split(text).join(transform(src, text));
  }
  const namedStyles = {};
  if (deferredStyles && deferredStyles.size) {
    const style = html.match(/<style>([\s\S]*?)<\/style>/);
    if (!style) throw new Error("distribution: no inline style");
    const oldStylePolicy = `style-src 'sha256-${hash(style[1], "base64")}'`;
    if (html.split(oldStylePolicy).length !== 2) throw new Error("distribution: style hash not found");
    let cssBody = style[1];
    mkdirSync(join(out, "css"), { recursive: true });
    for (const [group, paths] of deferredStyles) {
      const chunks = [];
      for (const p of paths) {
        const startMark = `/* ---- ${p} ---- */\n`, endMark = `\n/* ---- /${p} ---- */`;
        const s = cssBody.indexOf(startMark), e = s >= 0 ? cssBody.indexOf(endMark, s + startMark.length) : -1;
        if (s < 0 || e < 0) throw new Error(`distribution: stylesheet ${p} not found in page`);
        chunks.push(cssBody.slice(s + startMark.length, e));
        cssBody = cssBody.slice(0, s) + cssBody.slice(e + endMark.length);
      }
      const packedCss = pack(chunks.join("\n\n"), "css"), cssName = `${group}-${hash(packedCss, "hex").slice(0, 16)}.css`;
      writeFileSync(join(out, "css", cssName), packedCss);
      namedStyles[group] = `/css/${cssName}`;
    }
    html = html.replace(style[0], () => `<style>${cssBody}</style>`)
      .replace(oldStylePolicy, `style-src 'self' 'sha256-${hash(cssBody, "base64")}'`);
  }
  const worker = terrainWorker ? `window.BL.terrainWorker = ${JSON.stringify(terrainWorker)};\n` : "";
  const filter = micFilter ? `window.BL.micFilter = ${JSON.stringify(micFilter)};\n` : "";
  // Valhodl's baked geometry (scripts/distribution-keep.mjs), which src/js/keep-snapshot.js fetches as the land is entered.
  const keep = keepGeometry ? `window.BL.keepGeometry = ${JSON.stringify(keepGeometry)};\n` : "";
  const clock = hiddenClock ? `window.BL.hiddenClock = ${JSON.stringify(hiddenClock)};\n` : "";
  const stylesVar = Object.keys(namedStyles).length ? `window.BL.deferredStyles = ${JSON.stringify(namedStyles)};\n` : "";
  const updated = `\nwindow.BL = window.BL || {};\nwindow.BL.deferredScripts = ${JSON.stringify(named)};\n${stylesVar}${worker}${filter}${keep}${clock}${body.replace(/^\n/, "")}`;
  return html.replace(script[0], () => `<script>${updated}</script>`)
    .replace(oldPolicy, `script-src 'self' 'sha256-${hash(updated, "base64")}'`);
}

// Hosted pages only, after the steps above: the inline game becomes js/main-<hash>.js and the stylesheet
// css/style-<hash>.css, so a browser keeps both across reloads, routes and tabs and V8
// can cache the script's compiled code; every route page names the same files. Each module in `data` (the jumbotron's
// snapshot, rebaked by every deploy) leaves the main script for js/<module>-<hash>.js, loaded just before it, so a
// deploy that changes only that data keeps the code's file. Such a module must read nothing at load but window.BL.
// The policies keep 'self' and the data-early hashes and drop the two blocks' hashes. Discover both scripts
// beside the stylesheet instead of waiting for the whole body to arrive. With `defer` they still execute
// in order after the DOM and the curtain's inline script are ready. `pack(text, kind)` rewrites
// each file before it is hashed, as in `externalizeModules`.
export function externalizePage(html, out, block, data = [], pack = (text) => text) {
  const script = html.match(/<script>([\s\S]*?)<\/script>/), style = html.match(/<style>([\s\S]*?)<\/style>/);
  if (!script || !style) throw new Error("distribution: expected one inline script and one inline style");
  const scriptHash = ` 'sha256-${hash(script[1], "base64")}'`, styleHash = ` 'sha256-${hash(style[1], "base64")}'`;
  const stylePolicy = html.includes(`style-src 'self'${styleHash}`) ? `style-src 'self'${styleHash}` : `style-src${styleHash}`;
  if (html.split(scriptHash).length !== 2 || !html.includes(`script-src 'self'${scriptHash}`) || html.split(stylePolicy).length !== 2) throw new Error("distribution: page hashes not found");
  // A deferred script runs after the whole page is parsed, so a script after this one would run before it.
  if (html.slice(script.index + script[0].length).includes("<script")) throw new Error("distribution: a script follows the page's own");
  const write = (dir, name, text) => {
    mkdirSync(join(out, dir), { recursive: true });
    const packed = pack(text, dir), file = `${name}-${hash(packed, "hex").slice(0, 16)}.${dir}`;
    writeFileSync(join(out, dir, file), packed);
    return `/${dir}/${file}`;
  };
  let body = script[1];
  const tags = data.map((src) => {
    const text = block(src);
    if (body.split(text).length !== 2) throw new Error(`distribution: ${src} is not in the page exactly once`);
    body = body.split(text).join("");
    let outText = `${text}\n`;
    if (src === "js/jumbotron-data.js") {
      const m = outText.match(/BL\.jumbotronData\s*=\s*(\{[\s\S]*\});/);
      if (m) {
        try {
          const parsed = JSON.parse(m[1]);
          if (Array.isArray(parsed.recent) && parsed.recent.length > 0) {
            const recentJson = JSON.stringify(parsed.recent);
            mkdirSync(join(out, "art"), { recursive: true });
            const recentFile = `jumbotron-recent-${hash(recentJson, "hex").slice(0, 16)}.json`;
            writeFileSync(join(out, "art", recentFile), recentJson);
            parsed.recent = [];
            outText = outText.replace(m[0], () => `BL.jumbotronData = ${JSON.stringify(parsed)};\n  BL.jumbotronRecentUrl = ${JSON.stringify(`/art/${recentFile}`)};`);
          }
        } catch { /* Keep inline if fixture is non-JSON. */ }
      }
    }
    return `<script defer src="${write("js", basename(src, ".js"), outText)}"></script>`;
  });
  tags.push(`<script defer src="${write("js", "main", body)}"></script>`);
  const sheet = write("css", "style", style[1]);
  return html.replace(script[0], "")
    .replace(style[0], () => `<link rel="stylesheet" href="${sheet}">\n${tags.join("\n")}`)
    .replace(scriptHash, "").replace(stylePolicy, "style-src 'self'");
}

// The DSB rooms' pictures (article thumbnails, product covers, profile previews), Cloud Hopper's title and result
// art and the Halloween herald's three views are data URIs in these modules; the DSB ones travel in the deferred dsb
// bundle, the herald's in arcade-scene, Cloud Hopper's in the page's own script. Each picture is set as an image's src either way,
// under `img-src 'self' data:`. Each becomes art/<module>-<sha256>.<ext> holding the same bytes, so a bundle or the
// page carries only the address, and the picture is fetched only when a menu or a title card shows it.
export const PICTURE_MODULES = ["js/without-rulers-data.js", "js/stackchain-art.js", "js/proof-of-ink-data.js", "js/meme-factory-data.js",
  "js/cloud-hopper-art.js", "js/hq21-art.js", "js/headquarters-33-art.js", "js/keep-icon-data.js", "js/keep-dice-pictures.js", "js/keep-stall-data.js", "js/keep-longship-data.js", "js/bifrost-valhodl-art.js", "js/bifrost-pictures.js",
  "js/poker-timeline-art.js", "js/poker-minneapolis-art.js", "js/poker-desert-throw-art.js", "js/poker-family-glass-art.js",
  "js/poker-railway-art.js", "js/poker-table-art.js", "js/poker-moon-map.js", "js/poker-ice-map.js", "js/poker-hearth-map.js",
  "js/poker-onyx-map.js", "js/poker-slot-art.js",
  "js/ghost-herald-data.js", "js/ghost-art-data.js", "js/whitepaper-pages.js", "js/dsb-studio-art.js",
];
export function externalizePictures(src, text, out) {
  mkdirSync(join(out, "art"), { recursive: true });
  let count = 0;
  const updated = text.replace(/data:image\/(jpeg|png|webp|avif);base64,([A-Za-z0-9+/=]+)/g, (_, type, encoded) => {
    const bytes = Buffer.from(encoded, "base64"), file = `${basename(src, ".js")}-${hash(bytes, "hex")}.${type === "jpeg" ? "jpg" : type}`;
    writeFileSync(join(out, "art", file), bytes);
    count++;
    return `/art/${file}`;
  });
  if (!count) throw new Error(`distribution: ${src} carries no pictures`);
  return updated;
}

export function externalizeBakedCharacters(text, out) {
  mkdirSync(join(out, "art"), { recursive: true });
  return text.replace(/window\.BL\.characters\.publish\(window\.BL\.characterBaked\.entry\((\{[\s\S]*?\}), "([a-f0-9]{64})"\)\);/g, (whole, json, digest) => {
    let parsed;
    try { parsed = JSON.parse(json); } catch { return whole; }
    const handle = parsed?.character?.handle;
    if (!handle || !/^[A-Za-z0-9-]+$/.test(handle)) return whole;
    const file = `baked-${handle}-${digest.slice(0, 16)}.json`;
    writeFileSync(join(out, "art", file), json);
    // Its packed copy beside it, which the page asks for first (character-baked.js `read`).
    const packed = globalThis.BL.characterBaked.pack(parsed);
    if (packed) writeFileSync(join(out, "art", file.replace(/json$/, "pack")), gzipSync(packed, { level: 9 }));
    return `window.BL.characterBaked.publishDeferred(${JSON.stringify(handle)}, ${JSON.stringify(`/art/${file}`)}, ${JSON.stringify(digest)});`;
  });
}
