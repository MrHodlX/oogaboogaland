// Builds the page and stages the site as GitHub Pages serves it: `node scripts/site.mjs [dir]`, default
// untracked/site. Search engines and link crawlers judge a page by the HTML at its exact address, so every
// route in src/js/routes.js gets a real page of its own: oogarally.html answers /oogarally with a 200, its own
// title, description, canonical address and preview card, and the router opens the rally from the path.
// Each has its own head and shares the game files. 404.html sends a miscased or slash-ended route
// (/OogaRally/) to its address and anything else home; map.html is the World Map, a page of its own
// (scripts/distribution-map.mjs); sitemap.xml and robots.txt list the routes and the map, llms.txt
// points to a plain-text copy of docs/make-your-ooga.md, and cards/ holds the card images from
// `npm run cards`; a route without an `image` uses home's. Modules tagged
// `data-defer` move out of the pages into js/<group>-<hash>.js (scripts/distribution-modules.mjs), fetched when needed.
// The keyboard noise filter's worklet goes out as js/mic-filter-<hash>.js (scripts/distribution-mic.mjs), and the hidden
// page's clock as js/hidden-clock-<hash>.js (scripts/distribution-clock.mjs).
// The Genesis Museum shows' read-aloud clips (src/media/genesis-voice/) are staged as they stand under media/genesis-voice/.
// `--audio-assets` and `--image-assets` write the DSB entrance recordings and the pictures in PICTURE_MODULES (the DSB
// rooms', Cloud Hopper's art, the herald's views) as same-origin files under audio/ and art/; the portable page stays whole.
// `--page-assets`, last, moves the page's own script and stylesheet out of every route page into js/main-<hash>.js and
// css/style-<hash>.css, with the jumbotron's snapshot, which every deploy rebakes, in its own
// js/jumbotron-data-<hash>.js before the code (`externalizePage`, both `defer`), so all routes share one cached copy.
// Every staged js/<group>-<hash>.js, main, the snapshot and the two stylesheets (the game's and the map's) go out
// minified (scripts/distribution-minify.mjs: comments and whitespace only), and every route page preconnects to the
// live feeds' origins. The favicons go out as files too (favicon-32.png,
// favicon-64.png, favicon.ico, apple-touch-icon.png and its -precomposed twin), so none of those addresses answers 404. `--headers
// <file>` writes that file as _headers plus one immutable rule per file under js/, css/ and audio/ (all named by their
// content hash): exact paths, so a 404 there
// (a page from one deploy asking another) is never cached for a year. `npm run build:site` passes both.
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { externalizeAudio, externalizeClipBundle, externalizePokerFoley, stageQuartet, stageJazz } from "./distribution-audio.mjs";
import { stageIcons } from "./distribution-icons.mjs";
import { MAP_ENTRY, stageMap } from "./distribution-map.mjs";
import { PICTURE_MODULES, externalizeBakedCharacters, externalizeModules, externalizePage, externalizePictures } from "./distribution-modules.mjs";
import { writeTerrainStart, writeTerrainWorker } from "./distribution-terrain.mjs";
import { writeMicFilter } from "./distribution-mic.mjs";
import { bakeKeepGeometry, writeKeepGeometry } from "./distribution-keep.mjs";
import { writeHiddenClock } from "./distribution-clock.mjs";
import { pack } from "./distribution-minify.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = resolve(root, process.argv[2] || "untracked/site");
const keepGeometry = bakeKeepGeometry(root);
const { deferred, deferredStyles, block } = await import("./build.mjs");

const context = { window: {} };
vm.runInNewContext(readFileSync(join(root, "src", "js", "routes.js"), "utf8"), context);
const routes = context.window.BL.routes;
const { site, name, list } = routes;
const guide = "make-your-ooga.txt";

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "cards"), { recursive: true });
mkdirSync(join(out, "media"), { recursive: true });
copyFileSync(join(root, "src/apple-touch-icon.png"), join(out, "apple-touch-icon.png"));
copyFileSync(join(root, "src/manifest.webmanifest"), join(out, "manifest.webmanifest"));
copyFileSync(join(root, "docs/make-your-ooga.md"), join(out, guide));
// Stage only catalogue-reviewed assets; never proxy or fetch a supplied media URL.
const mediaContext = {};
vm.runInNewContext(readFileSync(join(root, "src/js/studio-catalogue.js"), "utf8"), mediaContext);
const mediaFiles = new Set();
for (const source of mediaContext.BL.studioMedia.sources) for (const path of [source.url, source.captions, source.transcript]) {
  if (!/^\/media\/[a-z0-9][a-z0-9._-]*\.(mp4|webm|vtt|txt)$/.test(path)) throw new Error("Invalid reviewed Studio asset path");
  mediaFiles.add(path.slice(7));
}
for (const file of mediaFiles) copyFileSync(join(root, "src/media", file), join(out, "media", file));
// The Genesis Museum shows' read-aloud clips (src/media/genesis-voice/README.md): each voice's folder, its clips alone.
for (const voice of readdirSync(join(root, "src/media/genesis-voice"), { withFileTypes: true })) {
  if (!voice.isDirectory() || !/^[a-z]+$/.test(voice.name)) continue;
  mkdirSync(join(out, "media/genesis-voice", voice.name), { recursive: true });
  for (const clip of readdirSync(join(root, "src/media/genesis-voice", voice.name))) if (/^[a-z0-9]+-[0-9a-f]{8}\.mp3$/.test(clip)) copyFileSync(join(root, "src/media/genesis-voice", voice.name, clip), join(out, "media/genesis-voice", voice.name, clip));
}
// Lecture recordings are never staged: the Worker serves /media/lectures/* from R2 (worker/src/lecture-audio.js), and
// `npm run serve` answers them itself (scripts/serve.mjs).

let shell = readFileSync(join(root, "oogaboogaland.html"), "utf8");
// Worker pages need the same-origin screen share worklet. Only the
// explicit local preview permits a third-party frame.
const previewLaptop = /^[1-9]\d*$/.test(process.env.BEDROOM_LAPTOP_OWNER || "");
if (previewLaptop)
  shell = shell.replace("worker-src 'self';", "worker-src 'self'; frame-src https://www.youtube-nocookie.com;");
if (previewLaptop || process.argv.includes("--worker-page"))
  copyFileSync(join(root, "src/js/screen-share-pcm.js"), join(out, "screen-share-pcm.js"));
// Search crawlers and browsers need fetchable favicon URLs: the portable page's exact PNG bytes at stable paths, with
// /favicon.ico made from them and the existing Apple touch icon kept with its legacy alias (scripts/distribution-icons.mjs).
shell = stageIcons(shell, out);
if (process.argv.includes("--worker-page")) {
  // Only a reviewed land route loads the chamber. Voice loads on opt-in.
  const visit = readFileSync(join(root, "worker/src/land/land-visit.js"), "utf8");
  const wire = readFileSync(join(root, "worker/src/land/wire.js"), "utf8").replace(/^export /gm, "");
  writeFileSync(join(out, "land-visit.js"), visit.replace("/* LAND_WIRE */", () => wire + "\n" +
    readFileSync(join(root, "worker/src/land/peer.js"), "utf8") + "\n" +
    readFileSync(join(root, "worker/src/land/voice-panel.js"), "utf8")));
  copyFileSync(join(root, "worker/src/land/land-voice.js"), join(out, "land-voice.js"));
  copyFileSync(join(root, "worker/src/land/land-visit.css"), join(out, "land-visit.css"));
  const tag = '<html lang="en">';
  if (!shell.includes(tag)) throw new Error("oogaboogaland.html: expected <html lang=\"en\">");
  shell = shell.replace(tag, `<html lang="en" data-worker-page="1">`);
}
// Default site and preview builds share assets across routes just like the Worker.
// Keep explicit combinations available for tools that exercise individual transforms.
const shared = !process.argv.slice(3).some(arg => ["--audio-assets", "--image-assets", "--page-assets"].includes(arg));
const audio = shared || process.argv.includes("--audio-assets");
if (audio) shell = externalizeAudio(shell, root, out);
const pictures = shared || process.argv.includes("--image-assets");
// A picture module outside every data-defer group stays in the page's own script and is rewritten there.
const inlinePictures = pictures ? [...PICTURE_MODULES.filter((src) => ![...deferred.values()].some((sources) => sources.includes(src))), "js/characters.gen.js"] : [];
const hostedModule = (src, text) => {
  if (audio && src === "js/poker-foley-data.js") return externalizePokerFoley(text, out);
  if (audio && src === "js/keep-audio-data.js") return externalizeClipBundle(text, out, "keepAudioData", "keep");
  if (audio && src === "js/ghost-audio-data.js") return externalizeClipBundle(text, out, "ghostAudioData", "ghost");
  if (audio && src === "js/poker-music-space.js") return text + stageQuartet(root, out);
  if (src === "js/lounge-portable.js") return stageJazz(text, out);
  if (pictures && src === "js/characters.gen.js") return externalizeBakedCharacters(text, out);
  return pictures && PICTURE_MODULES.includes(src) ? externalizePictures(src, text, out) : text;
};
const terrainWorker = writeTerrainWorker(root, out), terrainStart = writeTerrainStart(root, out, terrainWorker, pack);
shell = externalizeModules(shell, out, deferred, block, terrainWorker, hostedModule, inlinePictures, writeMicFilter(root, out), writeKeepGeometry(await keepGeometry, out), writeHiddenClock(root, out), pack, deferredStyles);
if (shared || process.argv.includes("--page-assets")) shell = externalizePage(shell, out, block, ["js/jumbotron-data.js"], pack);
if (shell.split("</title>").length !== 2 || shell.split("</head>").length !== 2) throw new Error("oogaboogaland.html: expected one <title> and one </head>");

const esc = (text) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const urlOf = (entry) => `${site}/${entry.path}`;
const imageOf = (entry) => entry.image || list[0].image;
const head = (entry) => {
  const title = esc(routes.title(entry));
  return [
    `<meta name="description" content="${esc(entry.description)}">`,
    `<link rel="canonical" href="${urlOf(entry)}">`,
    `<link rel="help" type="text/plain" href="/${guide}" title="Make your Ooga Booga Land character">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="${esc(name)}">`,
    `<meta property="og:title" content="${title}">`,
    `<meta property="og:description" content="${esc(entry.description)}">`,
    `<meta property="og:url" content="${urlOf(entry)}">`,
    `<meta property="og:image" content="${site}/cards/${imageOf(entry)}.jpg">`,
    `<meta property="og:image:width" content="1200">`,
    `<meta property="og:image:height" content="630">`,
    `<meta property="og:image:alt" content="${title}">`,
    `<meta name="twitter:card" content="summary_large_image">`
  ].join("\n  ");
};
// The live feeds' origins, warmed while the page loads: the oogatron stats (oogatron-live.js), the price sources and
// mempool.space's REST (chain.js). Each is a credential-less CORS fetch, so its preconnect is `crossorigin`.
const FEEDS = ["https://oogatron.wickedsmartbitcoin.workers.dev", "https://api.exchange.coinbase.com", "https://api.kraken.com", "https://mempool.space"];
const preconnect = FEEDS.map((origin) => `<link rel="preconnect" href="${origin}" crossorigin>`).join("\n  ");
for (const entry of list) {
  const page = shell
    .replace(/<title>[^<]*<\/title>/, () => `<title>${esc(routes.title(entry))}</title>${entry.scene === "hub" ? `\n  <script async src="${terrainStart}"></script>` : ""}`)
    .replace("</head>", `  <link rel="manifest" href="manifest.webmanifest">\n  ${preconnect}\n  ${head(entry)}\n</head>`);
  writeFileSync(join(out, entry.path ? `${entry.path}.html` : "index.html"), page);
  if (!entry.image) continue;
  const image = join(root, "cards", `${entry.image}.jpg`);
  if (!existsSync(image)) throw new Error(`cards/${entry.image}.jpg is missing; run npm run cards`);
  copyFileSync(image, join(out, "cards", `${entry.image}.jpg`));
}
// The World Map (scripts/distribution-map.mjs): a page of its own, not the game's, at /map.
// Its stylesheet goes out minified like the game's, under the name of its minified bytes.
const { css: mapCss } = stageMap(root, out, head(MAP_ENTRY));
const mapSheet = pack(readFileSync(join(out, mapCss), "utf8"), "css");
const mapCssPacked = `/css/map-${createHash("sha256").update(mapSheet, "utf8").digest("hex").slice(0, 16)}.css`, mapPage = readFileSync(join(out, "map.html"), "utf8");
if (mapPage.split(`"${mapCss}"`).length !== 2) throw new Error("map.html: expected its stylesheet once");
rmSync(join(out, mapCss));
writeFileSync(join(out, mapCssPacked), mapSheet);
writeFileSync(join(out, "map.html"), mapPage.replace(`"${mapCss}"`, () => `"${mapCssPacked}"`));
writeFileSync(join(out, "404.html"), `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${esc(name)}</title>
  <meta name="robots" content="noindex">
  <script>const p = location.pathname, to = p.toLowerCase().replace(/[/]+$/, ""); location.replace((to && to !== p ? to : "/") + location.search);</script>
</head>
<body><a href="/">${esc(name)}</a></body>
</html>
`);
writeFileSync(join(out, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[...list, MAP_ENTRY].map((entry) => `  <url><loc>${urlOf(entry)}</loc></url>`).join("\n")}
  <url><loc>${site}/${guide}</loc></url>
</urlset>
`);
writeFileSync(join(out, "robots.txt"), `User-agent: *\nAllow: /\nSitemap: ${site}/sitemap.xml\n`);
const repo = "https://github.com/OogaBoogaX/oogaboogaland";
writeFileSync(join(out, "llms.txt"), `# ${name}

> A floating island in the browser where cavemen, the Oogas, stand for the contributors of OogaBoogaX, with caves of projects and an arcade of games. Its source is ${repo}.

## Getting started

Before setup, check the [current agent instructions](${repo}/blob/rock/AGENTS.md) and the relevant guides on rock. For character requests use the current [GitHub guide](${repo}/blob/rock/docs/make-your-ooga.md) if the site copy is older. Handle the checks yourself.

For a first conversation about making an Ooga or contributing to the game, match the player's experience. If unclear, ask once whether they've coded or built anything with an AI helper before. Default to everyday language, one short question at a time. Handle the technical work yourself. For a first contribution, follow [Helping someone get started](${repo}/blob/rock/AGENTS.md#helping-someone-get-started).

## Make a character

For "make me a character in ooga booga land" or a similar request, read the [official character guide](${site}/${guide}) and follow it from section 1. If you cannot verify the current guide on rock, say so and help plan the look in chat only. Ask one short question at a time, offer an optional pet and show actual studio previews when available. Wait for approval before creating, committing, publishing or submitting.

Keep design rounds local. With permission, publish the finished design to the player's own ooga repository. For a new or empty repository, push the first commit to rock and verify that rock is the default branch. If it already has commits, follow its default branch. Then they sign in at ${site} with GitHub: any GitHub account has an Ooga at once, named by its login in lower case, and the island wears the one in their repository within about a minute. The guide's section 1 checks first whether joining is open.

- [Guide on GitHub](${repo}/blob/rock/docs/make-your-ooga.md)
- [Raw Markdown](https://raw.githubusercontent.com/OogaBoogaX/oogaboogaland/rock/docs/make-your-ooga.md)

## More

- [The World Map](${site}/map): every place in the world, how each is reached, and its address
- [The repository](${repo})
- [Rules for agents changing the game](${repo}/blob/rock/AGENTS.md)
`);
const headers = process.argv.indexOf("--headers");
if (headers > 0) {
  const files = ["js", "css", "audio"].flatMap((dir) => existsSync(join(out, dir)) ? readdirSync(join(out, dir)).sort().map((file) => `/${dir}/${file}${dir === "audio" && /^(?:quartet|jazz|keep|ghost|poker)-/.test(file) ? "/*" : ""}`) : []);
  // Cloudflare reads at most 100 rules from _headers.
  const rules = readFileSync(resolve(root, process.argv[headers + 1]), "utf8").trimEnd();
  if (files.length + rules.split("\n").filter((line) => line.startsWith("/")).length > 100) throw new Error("_headers: more than 100 rules");
  writeFileSync(join(out, "_headers"), `${rules}\n${files.map((path) => `\n${path}\n  Cache-Control: public, max-age=31536000, immutable`).join("")}\n`);
}
const kb = (n) => `${(n / 1024).toFixed(0)} KB`;
console.log(`staged ${out}: ${list.length} pages of ${kb(shell.length)}, ${list.filter((entry) => entry.image).length} cards, map.html, sitemap.xml, robots.txt, llms.txt, ${guide}`);
