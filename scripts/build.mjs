// Builds one self-contained page; module order comes from src/index.html. A module tagged `data-defer="<group>"` is
// inlined here like any other, so the portable page and file:// keep working; `deferred` names each group's modules,
// which scripts/site.mjs moves out of the hosted pages into one same-origin file that loads only when needed.
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { runInNewContext } from "node:vm";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { writeCharacters } from "./characters.mjs";
import { scriptBlock, styleText } from "./distribution-scene.mjs";
import { pack } from "./distribution-minify.mjs";
import { writeEquipmentHats } from "./equipment-hats.mjs";
import { writeWardrobe } from "./equipment-wardrobe.mjs";

// Staging needs the original module text to extract the assets. It packs each final file itself.
const standalone = process.argv[1] === fileURLToPath(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(root, "src", path), "utf8");
const sha256 = (text) => `'sha256-${createHash("sha256").update(text, "utf8").digest("base64")}'`;

// Refuse an invalid destination registry before it can be staged or published. No page or network is needed.
runInNewContext(read("js/cave-directory.js"), { window: {}, URL });

writeCharacters();
writeEquipmentHats();
writeWardrobe();
// Drop whole-line developer comments before inlining. Keep notices, directives and literal blocks intact.
let html = read("index.html").replace(/<(pre|textarea|script|style)\b[^>]*>[\s\S]*?<\/\1>|^[ \t]*<!-- (?:[^-]|-(?!->))*-->[ \t]*\r?\n/gim,
  (part, tag) => tag || /licen[cs]e|copyright|©|\(c\)|spdx|creative commons|cc by|@preserve|<!-- \[if/i.test(part) ? part : "");
// Keep the separating newline and literal text, including the offline instructions.
html = html.replace(/<(pre|textarea|script|style)\b[^>]*>[\s\S]*?<\/\1>|>\r?\n[ \t]+(?=<)/gi,
  (part, tag) => tag ? part : ">\n");

// The source links its touch icon beside index.html; the single-file page has no file beside it (opened from disk it
// asked for a missing apple-touch-icon.png), so it carries the icon's bytes, as it carries its favicons. Site staging
// links the staged file again (scripts/distribution-icons.mjs).
const touchTag = /<link rel="apple-touch-icon" sizes="180x180" href="apple-touch-icon\.png">/;
if (!touchTag.test(html)) throw new Error("index.html: apple-touch-icon link not found");
html = html.replace(touchTag, () => `<link rel="apple-touch-icon" sizes="180x180" href="data:image/png;base64,${readFileSync(join(root, "src", "apple-touch-icon.png")).toString("base64")}">`);

// The stylesheets join in link order (native.css, the look the Ooga Chat app shares, then style.css) into one block.
const cssTag = /^[ \t]*<link rel="stylesheet" href="([^"]+)"(?: data-defer="([a-z-]+)")?>\r?\n/gm;
const sheetTags = [...html.matchAll(cssTag)];
if (!sheetTags.length) throw new Error("index.html: stylesheet link not found");
export const deferredStyles = new Map();
for (const [, href, group] of sheetTags) if (group) deferredStyles.set(group, [...(deferredStyles.get(group) || []), href]);
const styles = sheetTags.map(([, path, group]) => {
  const text = styleText(read(path));
  return group ? `/* ---- ${path} ---- */\n${text}\n/* ---- /${path} ---- */` : text;
}).join("\n\n");
const css = standalone ? pack(styles, "css") : styles;
let firstSheet = true;
html = html.replace(cssTag, (tag) => {
  if (!firstSheet) return "";
  firstSheet = false;
  return `${tag.match(/^[ \t]*/)[0]}<style>\n${css}\n</style>\n`;
});

const scriptTag = /^[ \t]*<script src="([^"]+)"(?: data-defer="([a-z-]+)")?><\/script>\r?\n/gm;
const tags = [...html.matchAll(scriptTag)];
const sources = tags.map((m) => m[1]);
export const deferred = new Map();
for (const [, src, group] of tags) if (group) deferred.set(group, [...(deferred.get(group) || []), src]);
if (!sources.length) throw new Error("index.html: no script tags found");
// Keep the module boundaries used by the offline pack and the hosted-page checks.
// Pack one module at a time so the tokenizer never holds the entire game in memory.
const lengths = new Map();
export const block = (src) => {
  const source = read(src).trim();
  lengths.set(src, source.length);
  return scriptBlock(src, source, standalone ? pack : null);
};
const js = sources.map(block).join("\n\n");
// A module tagged `data-early` runs where it stands, before the page's one script arrives (the loading curtain's
// line). Its block opens as `<script data-early>`, so the distribution steps still find the page's script as the
// first `<script>`, and its hash follows that script's in the policy, which they rewrite.
const early = [];
html = html.replace(/^([ \t]*)<script src="([^"]+)" data-early><\/script>\r?\n/gm, (_, indent, src) => {
  const code = `\n${block(src)}\n`;
  if (code.includes("<!--")) throw new Error(`${src}: a literal <!-- would open script-data-escaped state`);
  early.push(sha256(code));
  return `${indent}<script data-early>${code}</script>\n`;
});
let first = true;
html = html.replace(scriptTag, () => {
  if (!first) return "";
  first = false;
  return `<script>\n${js}\n</script>\n`;
});

// CSP allows inline blocks only by sha256 hash; new inline code must have its hash added here.
const csp = /content="(default-src 'none'; script-src [^"]*)"/;
if (!csp.test(html)) throw new Error("index.html: CSP meta not found");
html = html.replace(csp, (_, policy) => {
  const updated = policy
    .replace(/script-src [^;]+/, `script-src ${[sha256(`\n${js}\n`), ...early].join(" ")}`)
    .replace(/style-src [^;]+/, `style-src ${sha256(`\n${css}\n`)}`);
  return `content="${updated}"`;
});

// Throw rather than deploy a page that silently lost a module or its styles.
if (/<script\s+src=/i.test(html)) throw new Error("index.html: a script tag was not inlined");
if (!/script-src 'sha256-/.test(html)) throw new Error("index.html: the script hash was not applied");
if (!/style-src 'sha256-/.test(html)) throw new Error("index.html: the style hash was not applied");
if (js.includes("<!--")) throw new Error("a literal <!-- in a source would open script-data-escaped state");
if (/<\/style/i.test(css)) throw new Error("style.css: a literal </style would end the inline block");

const out = join(root, "oogaboogaland.html");
writeFileSync(out, html);
const kb = (n) => `${(n / 1024).toFixed(0)} KB`;
// Per-module sizes make a payload regression visible instead of one 4-digit total.
const sizes = sources.map((src) => [src, lengths.get(src)]).sort((a, b) => b[1] - a[1]);
for (const [src, bytes] of sizes.slice(0, 8)) console.log(`  ${kb(bytes).padStart(9)}  ${src}`);
// Compressing the page only says how big it is, so the site's build, which imports this one, leaves it out.
const gzipped = standalone ? `gzip ${kb(gzipSync(html).length)}, ` : "";
console.log(`built ${out} (${kb(html.length)}, ${gzipped}${sources.length} scripts, js ${kb(js.length)}, css ${kb(css.length)})`);

if (process.argv.includes("--offline-core")) {
  const { writeOfflineCore } = await import("./offline-lounge.mjs");
  writeOfflineCore(root, html, js, block);
}
