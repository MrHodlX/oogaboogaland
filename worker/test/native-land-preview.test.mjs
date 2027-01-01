// Hold a page open across switches, including between requests for the two scene files.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { previewSite } from "../../scripts/native-land-preview.mjs";

test("contract: a local page pins browser files across independent updates and rollback", async t => {
  const site = mkdtempSync(join(tmpdir(), "obl-preview-test-"));
  t.after(() => rmSync(site, { recursive: true, force: true }));
  const main = "/js/main-0123456789abcdef.js";
  mkdirSync(join(site, "js"));
  mkdirSync(join(site, "media"));
  mkdirSync(join(site, "audio/program"), { recursive: true });
  writeFileSync(join(site, "audio/program/0.aac"), "fixture");
  const captions = "WEBVTT\n\n00:00.000 --> 00:01.000\nStudio";
  writeFileSync(join(site, "media/studio.vtt"), captions);
  writeFileSync(join(site, "media/studio.txt"), "Studio · Transcript");
  for (const page of ["index", "valhodl", "dsb"])
    writeFileSync(join(site, page + ".html"), '<title>OBL</title><script src="' + main + '"></script>');
  writeFileSync(join(site, main), [
    'window.BL.deferredScripts={"keep-scene":"/js/keep-scene-a.js","dsb":"/js/dsb-a.js"};',
    'window.BL.deferredStyles={"keep-scene":"/css/keep-scene-a.css","dsb":"/css/dsb-a.css"};',
    'window.BL.keepGeometry={"url":"/js/keep-geometry-a.bin"};'
  ].join(""));
  const preview = previewSite(site, (land, id) => {
    if (id.startsWith("f")) throw Error("Rejected plan");
    const label = id.startsWith("d") ? "c" : id[0];
    return { script: Buffer.from(land + label + ".js"), style: Buffer.from(land + label + ".css") };
  });
  const a = "a".repeat(64), b = "b".repeat(64);
  preview.use("dsb", a);
  const origin = await preview.listen();
  t.after(() => preview.close());
  const get = (path, method) => fetch(origin + path, { method });
  async function read(path, type) {
    const response = await get(path);
    assert.equal(response.status, 200, path);
    assert.equal(response.headers.get("cache-control"), "no-store");
    if (type) assert.equal(response.headers.get("content-type"), type);
    return response.text();
  }
  async function page(route) {
    const html = await read(route);
    const path = html.match(/src="([^"]+)"/)[1];
    const body = await read(path);
    const scripts = JSON.parse(body.match(/deferredScripts=(\{[^}]+\})/)[1]);
    const styles = JSON.parse(body.match(/deferredStyles=(\{[^}]+\})/)[1]);
    const versions = JSON.parse(body.match(/nativeGameVersions=(\{[^}]+\})/)[1]);
    return { path, body, versions, keep: [scripts["keep-scene"], styles["keep-scene"]], dsb: [scripts.dsb, styles.dsb] };
  }
  const single = await page("/dsb");
  assert.deepEqual(Object.keys(single.versions), ["dsb-rescue"]);
  assert.equal(single.body.includes(a), false);
  assert.match((await get("/dsb", "HEAD")).headers.get("content-security-policy"), /frame-src 'none'/);
  assert.equal(await read("/media/studio.vtt", "text/vtt"), captions);
  assert.equal(await read("/media/studio.txt", "text/plain; charset=utf-8"), "Studio · Transcript");
  assert.equal(await read("/audio/program/0.aac", "audio/aac"), "fixture");
  assert.deepEqual(single.keep, ["/js/keep-scene-a.js", "/css/keep-scene-a.css"]);
  assert.match(single.body, /keepGeometry/);
  preview.use("valhodl", a);
  const old = await page("/valhodl");
  assert.doesNotMatch(old.body, /keepGeometry/);
  assert.equal(await read(old.keep[0]), "valhodla.js");
  assert.equal(await read(old.dsb[1]), "dsba.css");
  preview.use("valhodl", b);
  const one = await page("/dsb");
  assert.deepEqual(one.dsb, old.dsb);
  assert.notEqual(one.keep[0], old.keep[0]);
  assert.equal(await read(one.keep[1]), "valhodlb.css");
  preview.use("dsb", b);
  const both = await page("/");
  assert.deepEqual(both.keep, one.keep);
  assert.equal(await read(both.dsb[0]), "dsbb.js");
  assert.equal(await read(old.path), old.body);
  assert.equal((await get(old.keep[1], "HEAD")).status, 200);
  assert.equal(await read(old.keep[1] + "?retry=1"), "valhodla.css");
  assert.equal(await read(old.dsb[0]), "dsba.js");
  assert.throws(() => preview.use("dsb", "f".repeat(64)), /Rejected plan/);
  assert.deepEqual(await page("/dsb"), both);
  preview.use("valhodl", a);
  const restored = await page("/valhodl");
  assert.equal(restored.versions.keep, old.versions.keep);
  assert.deepEqual(restored.keep, old.keep);
  assert.deepEqual(restored.dsb, both.dsb);
  assert.equal(await read(old.path), old.body);
  preview.use("dsb", "c".repeat(64));
  for (const path of old.dsb) assert.equal((await get(path)).status, 410);
  assert.equal((await get(old.path)).status, 404);
  assert.equal(await read(both.dsb[1]), "dsbb.css");
  assert.equal(await read(one.keep[0]), "valhodlb.js");
  const before = await page("/dsb");
  preview.use("dsb", "d".repeat(64));
  const after = await page("/dsb");
  assert.deepEqual(after.dsb, before.dsb);
  assert.notEqual(after.versions["dsb-rescue"], before.versions["dsb-rescue"]);
  assert.equal(after.versions.keep, before.versions.keep);
  assert.equal(await read(before.path), before.body);
  preview.use("dsb", "e".repeat(64));
  assert.equal((await get(before.path)).status, 404);
  assert.equal(await read(after.path), after.body);
  assert.equal(await read(after.dsb[0]), "dsbc.js");
  assert.equal((await get("/", "POST")).status, 405);
  for (const path of ["/receipt.json", "/bundle/service.js", "/core.json", "/wrangler.json", "/api/me"])
    assert.equal((await get(path)).status, 404);
});
