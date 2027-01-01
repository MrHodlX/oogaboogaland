// Unofficial loopback preview. Only the operator's terminal selects plans.
// No request can read the review directory, change a selection or call a live service.
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, relative, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { check, digest } from "./land-package.mjs";
import { pageVersion, planDesk } from "./native-land-plan.mjs";
import { lands } from "../worker/src/native/gateway.js";
import { previewResponse } from "./preview-response.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
// Use the Worker site's normal asset split for the surrounding OBL page.
// Each selected scene still brings the media embedded in its reviewed plan.
export function buildPreviewSite(site) {
  execFileSync(process.execPath, ["scripts/site.mjs", site, "--audio-assets", "--image-assets",
    "--worker-page", "--page-assets", "--headers", "worker/_headers"], { cwd: root });
}

const groups = { valhodl: "keep-scene", dsb: "dsb" };
const types = new Map(Object.entries({
  ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".json": "application/json",
  ".webmanifest": "application/manifest+json", ".png": "image/png", ".jpg": "image/jpeg", ".ico": "image/x-icon",
  ".webp": "image/webp", ".svg": "image/svg+xml", ".mp3": "audio/mpeg", ".bin": "application/octet-stream",
  ".pack": "application/octet-stream", ".webm": "video/webm", ".mp4": "video/mp4", ".aac": "audio/aac",
  ".vtt": "text/vtt", ".txt": "text/plain; charset=utf-8"
}));

// Pin both requests before the director runs. Use the normal loader, including its HEAD
// probes and retries. Never use the site's baked geometry with a different Valhodl layout.
function entry(source, active) {
  const maps = new Set();
  const versions = {};
  for (const [land, release] of active) versions[lands[land].game] = release.version;
  const text = source.replace(/window\.BL\.deferred(Scripts|Styles)=(\{[^}]+\});/g, (_, kind, json) => {
    const paths = JSON.parse(json);
    const ext = kind === "Scripts" ? "js" : "css";
    for (const [land, release] of active) {
      const group = groups[land];
      check(paths[group]?.startsWith("/" + ext + "/" + group + "-"), "Missing site group " + group);
      paths[group] = release.prefix + "scene." + ext;
    }
    maps.add(kind);
    const labels = kind === "Scripts" ? "window.BL.nativeGameVersions=" + JSON.stringify(versions) + ";" : "";
    return labels + "window.BL.deferred" + kind + "=" + JSON.stringify(paths) + ";";
  });
  check(maps.size === 2, "Expected the site's script and style maps");
  if (!active.has("valhodl")) return Buffer.from(text);
  const dynamic = text.replace(/window\.BL\.keepGeometry=\{[^}]+\};/, "");
  check(dynamic !== text, "Expected the site's Valhodl geometry reference");
  return Buffer.from(dynamic);
}

// Index only the fresh site output. The browser sees no filesystem paths from
// the operator, and a later change on disk cannot replace a verified buffer.
export function previewSite(site, readClient) {
  const files = new Map(), active = new Map(), previous = new Map();
  for (const row of readdirSync(site, { recursive: true, withFileTypes: true })) {
    if (!row.isFile() || !types.has(extname(row.name))) continue;
    const file = join(row.parentPath, row.name);
    files.set("/" + relative(site, file).replaceAll("\\", "/"), readFileSync(file));
  }
  const [main] = files.get("/index.html").toString().match(/\/js\/main-[a-f0-9]{16}\.js/g) || [];
  check(main && files.has(main), "Build the preview with --page-assets");
  const source = files.get(main).toString();
  files.delete(main);
  const entries = new Map();
  let current;
  function use(land, id) {
    check(Object.hasOwn(groups, land) && /^[a-f0-9]{64}$/.test(id), "Expected <valhodl|dsb> <plan ID>");
    const { script, style } = readClient(land, id);
    const prefix = "/native-preview/" + land + "/" + digest(digest(script) + digest(style)) + "/";
    const old = active.get(land), version = pageVersion(land, id);
    if (old?.version === version) return;
    const release = { prefix, script, style, version };
    const body = entry(source, new Map(active).set(land, release));
    const name = "/js/main-" + digest(body).slice(0, 16) + ".js";
    // Publish only after verification and rewriting succeed. Evict per game, so
    // changing one game does not retire the other game's in-flight requests.
    const expired = previous.get(land);
    if (expired && expired.version !== version) {
      // Two versions can share the same scene files.
      if (expired.prefix !== prefix && expired.prefix !== old.prefix) {
        files.delete(expired.prefix + "scene.js");
        files.delete(expired.prefix + "scene.css");
      }
      for (const [path, versions] of entries) if (versions.includes(expired.version)) {
        files.delete(path);
        entries.delete(path);
      }
    }
    if (old) previous.set(land, old);
    active.set(land, release);
    files.set(prefix + "scene.js", script);
    files.set(prefix + "scene.css", style);
    entries.set(name, [...active.values()].map(value => value.version));
    current = name;
    files.set(name, body);
  }

  const server = createServer((req, res) => {
    const fail = code => res.writeHead(code, { "Cache-Control": "no-store" }).end();
    if (req.headers.host !== "127.0.0.1:" + server.address().port) return fail(403);
    if (req.method !== "GET" && req.method !== "HEAD") return fail(405);
    const path = req.url.split("?")[0];
    const file = path === "/" ? "/index.html" : extname(path) ? path : path + ".html";
    let body = files.get(file);
    if (!body) return fail(path.startsWith("/native-preview/") ? 410 : 404);
    const ext = extname(file);
    if (ext === ".html") {
      body = Buffer.from(body.toString().replaceAll(main, current)
        .replace(/<link rel="preconnect"[^>]*>/g, "").replace("<title>", "<title>Unofficial preview · "));
    }
    const response = previewResponse(body, types.get(ext), req, ext === ".mp4" || ext === ".webm");
    res.writeHead(response.status, { ...response.headers, "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "same-origin",
      "Content-Security-Policy": "connect-src 'self'; media-src 'self' blob:; frame-src 'none'; frame-ancestors 'none'" });
    res.end(response.body);
  });
  return {
    use,
    async listen() {
      check(current, "Select a reviewed plan first");
      server.listen(0, "127.0.0.1");
      await once(server, "listening");
      return "http://127.0.0.1:" + server.address().port;
    },
    close: () => server.close()
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [dir, land, id, ...extra] = process.argv.slice(2);
  check(dir && id && (!extra.length || extra.length === 2 && extra[0] !== land),
    "Use <private directory> <valhodl|dsb> <plan ID> [<other land> <plan ID>]");
  const tmp = mkdtempSync(join(tmpdir(), "obl-preview-"));
  let preview;
  try {
    const site = join(tmp, "site");
    buildPreviewSite(site);
    preview = previewSite(site, (game, plan) => planDesk(game, dir).browser(plan));
    preview.use(land, id);
    if (extra.length) preview.use(...extra);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  const origin = await preview.listen();
  console.log("Unofficial local preview", origin, "· Enter <land> <plan ID> to update, or quit.");
  const input = createInterface({ input: process.stdin });
  try {
    for await (const line of input) {
      if (line.trim() === "quit") break;
      try {
        const [game, plan, ...rest] = line.trim().split(/\s+/);
        check(!rest.length, "Expected <land> <plan ID>");
        preview.use(game, plan);
        console.log(game, "ready for new visits");
      } catch (error) { console.error(error.message); }
    }
  } finally { preview.close(); }
}
