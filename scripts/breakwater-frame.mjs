// Offline conversion of the exact reviewed staging archive. Keep the original
// game, styles and launch hashes intact. The sandbox still has no network.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { archive, bytes, release, parent, policy, production } from "../worker/src/land/release.js";

export const hash = data => createHash("sha256").update(data).digest("hex");
export function reviewedFrame(packed) {
  assert.equal(hash(packed), archive);
  const frame = gunzipSync(packed, { maxOutputLength: bytes });
  assert.equal(frame.length, bytes);
  assert.equal(hash(frame), release);
  assert(frame.toString("utf8", 0, 2048).includes('<meta http-equiv="Content-Security-Policy" content="' + policy + '">'));
  return frame;
}

// Runs only inside the opaque sandbox. A private port receives a single,
// ordered stream. Only a complete, verified set of scenery starts the game.
function loadScenery(files, start) {
  if (window.parent === window || window.origin !== "null") return;
  const channel = new MessageChannel(), port = channel.port1;
  const parent = document.getElementById("ooga-parent").content;
  let index = 0, offset = 0, buffer;
  function asset(name, bytes) {
    const node = document.createElement("script");
    node.type = "application/octet-stream";
    node.id = name;
    // The pinned builder reads and removes each element once. Produce its
    // legacy base64 string only at that read, never a document full of them.
    Object.defineProperty(node, "textContent", { get() {
      if (bytes.toBase64) return bytes.toBase64();
      const parts = [];
      for (let i = 0; i < bytes.length; i += 24576)
        parts.push(btoa(String.fromCharCode(...bytes.subarray(i, i + 24576))));
      return parts.join("");
    } });
    document.body.append(node);
  }
  port.onmessage = async ({ data }) => {
    try {
      if (data === null) {
        if (index !== files.length || offset) throw Error();
        port.close();
        return start();
      }
      let pos = 0;
      while (pos < data.length) {
        const [name, size, expected] = files[index];
        if (!buffer) buffer = new Uint8Array(size);
        const count = Math.min(size - offset, data.length - pos);
        buffer.set(data.subarray(pos, pos + count), offset);
        pos += count;
        offset += count;
        if (offset === size) {
          const sum = new Uint8Array(await crypto.subtle.digest("SHA-256", buffer));
          if (btoa(String.fromCharCode(...sum)) !== expected) throw Error();
          asset(name, buffer);
          offset = 0;
          buffer = null;
          index++;
        }
      }
      port.postMessage("next");
    } catch { port.postMessage("failed"); port.close(); }
  };
  window.parent.postMessage("ooga.scenery.1", parent, [channel.port2]);
}

export function productionFrame(frame) {
  assert.equal(hash(frame), release);
  const files = [], chunks = [];
  const html = frame.toString().replace('content="' + parent + '"', 'content="' + production.parent + '"')
    .replace(/<script type="application\/octet-stream" id="([\w.-]+\.[a-z0-9]+)">([\w+/=]+)<\/script>\n/g,
      (_, name, encoded) => {
        const data = Buffer.from(encoded, "base64");
        files.push([name, data.length, createHash("sha256").update(data).digest("base64")]);
        chunks.push(data);
        return "";
      });
  assert.equal(files.length, 32);
  const launch = html.slice(html.lastIndexOf("<script>") + 8, html.lastIndexOf("</script>"));
  const bootstrap = "(" + loadScenery.toString().replaceAll("\r\n", "\n") + ")(" + JSON.stringify(files) + ",()=>{\n" + launch + "\n});";
  const pin = code => "'sha256-" + createHash("sha256").update(code).digest("base64") + "'";
  assert(policy.includes(pin(launch)));
  const csp = policy.replace(pin(launch), pin(bootstrap));
  const document = Buffer.from(html.replace(policy, csp).replace(launch, () => bootstrap));
  const scenery = Buffer.concat(chunks);
  return { document, scenery, csp };
}
