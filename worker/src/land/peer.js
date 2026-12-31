// Access checks and appearance reads share a visit, but each request has
// its own deadline. Older browsers lack AbortSignal.any.
function landRequestSignal(signal, ms) {
  if (signal.aborted) return signal;
  if (AbortSignal.any && AbortSignal.timeout) return AbortSignal.any([signal, AbortSignal.timeout(ms)]);
  const request = new AbortController();
  const abort = () => request.abort();
  const timer = setTimeout(abort, ms);
  signal.addEventListener("abort", abort, { once: true });
  request.signal.addEventListener("abort", () => {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
  }, { once: true });
  return request.signal;
}

// The chamber fetches one remote body at a time per seat and revision.
// Never fetch a URL supplied by the game.
function landPeerProfile(BL, port, peer, msg, path) {
  if (BL.characters.visibility?.blocked(peer.handle)) return;
  const { digest, id } = msg;
  if (digest != null && (typeof digest !== "string" || !/^[0-9a-f]{64}$/.test(digest))) return;
  peer.appearance = msg.appearance;
  if (peer.body && peer.body.digest === digest) {
    if (!peer.body.pending) publish(undefined);
    return;
  }
  peer.body?.controller.abort();
  const controller = new AbortController(), { signal } = controller;
  const state = peer.body = { controller, digest, pending: !!digest };
  if (!digest) return publish(null);
  let attempts = 0, timer;
  signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
  load();

  function publish(bytes) {
    port.postMessage({ op: "peer", id, appearance: peer.appearance, digest, bytes }, bytes ? [bytes.buffer] : []);
  }
  async function load() {
    if (signal.aborted || BL.characters.visibility?.blocked(peer.handle)) return;
    let bytes;
    try {
      const reader = BL.characterBaked, baked = BL.characters.get(peer.handle)?.baked;
      let text = baked && JSON.stringify(baked);
      if (!text || BL.lifehash.hash(text) !== digest) {
        const response = await fetch(path + digest, { signal: landRequestSignal(signal, 15000),
          credentials: "same-origin", redirect: "error", headers: { accept: "application/json" } });
        if (!response.ok) throw Error("Body unavailable");
        text = await reader.readText(response, reader.LIMITS.bytes);
      }
      const body = JSON.parse(text);
      if (body.character?.handle !== peer.handle || reader.validate(body) || BL.lifehash.hash(JSON.stringify(body)) !== digest)
        throw Error("Body changed");
      bytes = new TextEncoder().encode(text);
      if (bytes.length > reader.LIMITS.bytes) bytes = null;
    } catch { bytes = null; }
    if (signal.aborted || BL.characters.visibility?.blocked(peer.handle)) return;
    // The fallback is temporary. Keep the newest gear while retrying, even
    // if the remote player never sends another profile.
    if (bytes || attempts === 0) publish(bytes || null);
    if (!bytes && attempts < 3) timer = setTimeout(load, (750 + Math.random() * 500) * 2 ** attempts++);
    else {
      state.pending = false;
      if (!bytes) publish(undefined);
    }
  }
}
