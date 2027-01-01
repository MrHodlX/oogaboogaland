// OBL owns all media. The game reports movement, never voice requests or audio.
// No microphone or listening choice survives a socket replacement.
function landVoicePanel(BL, dialog, frame, peers, send) {
  const box = element(dialog, "div", "land-voice");
  const button = (name, id, text) => element(name, "button", id, text, "menu-button");
  const listen = button(box, "land-listen", "Join voice");
  const mic = button(box, "land-mic", "Turn mic on");
  const more = button(box, "land-people", "Voice controls");
  const panel = element(box, "div", "land-audio", "", "slab");
  const summary = element(panel, "p", "land-audio-summary", "Nearby voice · 12 m");
  element(panel, "p", "land-mute-note", "Muting stops voice in both directions.");
  const list = element(panel, "div", "land-listeners");
  const leave = button(panel, "land-hang-up", "Leave voice");
  const notice = element(box, "div", "land-audio-notice");
  notice.setAttribute("role", "status");
  more.setAttribute("aria-controls", panel.id);
  const local = {}, slots = Array(landSeats).fill(null);
  // Keep per-visit mutes across reconnects, with a hard bound on retained names.
  const muted = new Set();
  let live, last, voices, chat, nextWake = 0;
  box.hidden = panel.hidden = true;

  const blocked = peer => muted.has(peer.handle) || BL.characters.visibility?.blocked(peer.handle) ||
    BL.voice?.mutedLocally(peer.handle) || BL.voice?.volumeOf(peer.handle) === 0;
  const radius = () => Math.min(landVoiceRange, BL.voice?.stats.radius || landVoiceRange);
  const busy = () => BL.chatCall?.room || BL.voice?.stats.micWanted && !BL.voice.stats.muted;
  const near = (peer, now, range) => peer?.listening && landInEarshot(local, peer, now, range) && !blocked(peer);
  function show(message = "") {
    notice.textContent = message;
    listen.hidden = !!live?.node;
    listen.disabled = !!live;
    listen.textContent = live && !live.node ? "Joining…" : "Join voice";
    mic.hidden = more.hidden = !live?.node;
    mic.textContent = live?.source ? "Mute mic" : live?.pending ? "Cancel mic" : "Turn mic on";
    mic.setAttribute("aria-pressed", String(!!live?.source));
    more.setAttribute("aria-expanded", String(!panel.hidden));
  }
  function refresh() {
    const s = live;
    if (!s?.node) return;
    if ((s.source || s.pending) && busy()) {
      mute(s);
      show("Finish your other voice call before speaking here.");
    }
    const prefs = BL.voice?.stats;
    s.volume.gain.value = prefs ? prefs.receiveLevel * prefs.playersLevel : 1;
    const ids = [];
    for (const peer of peers.values()) if (!blocked(peer)) ids.push(peer.id);
    const data = JSON.stringify({ voice: s.source ? "talk" : "listen", radius: radius(), peers: ids });
    if (data !== last) { last = data; send(data); }
    summary.textContent = "Nearby voice · " + radius() + " m";
  }
  function people() {
    list.replaceChildren();
    if (panel.hidden) return;
    for (const peer of peers.values()) {
      const mutedHere = muted.has(peer.handle);
      const row = button(list, "", (mutedHere ? "Unmute " : "Mute ") + peer.handle);
      row.disabled = BL.voice?.mutedLocally(peer.handle) || false;
      row.onclick = () => {
        if (mutedHere) muted.delete(peer.handle);
        else {
          if (muted.size >= 128) return stop("Voice stopped. Re-enter to reset visit mutes.");
          muted.add(peer.handle);
          live?.node?.port.postMessage(peer.slot);
        }
        refresh();
        people();
      };
    }
  }
  function mute(s) {
    s.pending = null;
    s.node?.port.postMessage(false);
    s.source?.disconnect();
    s.source = null;
    for (const track of s.stream?.getTracks() || []) track.stop();
    s.stream = null;
  }
  function stop(message) {
    const s = live;
    live = last = null;
    panel.hidden = true;
    list.replaceChildren();
    voices?.();
    chat?.();
    voices = chat = null;
    if (s) {
      mute(s);
      if (s.node) {
        s.node.port.close();
        s.node.disconnect();
        send('{"voice":"leave"}');
      }
      s.ctx.close().catch(() => {});
    }
    show(message);
  }
  listen.onclick = async () => {
    if (live || box.hidden) return;
    let s;
    try {
      const ctx = new AudioContext({ sampleRate: 16000, latencyHint: "interactive" });
      s = live = { ctx };
      show();
      await Promise.all([ctx.resume(), ctx.audioWorklet.addModule("/land-voice.js")]);
      if (s !== live) return;
      const node = s.node = new AudioWorkletNode(ctx, "land-voice", { channelCount: 1,
        channelCountMode: "explicit", outputChannelCount: [1] });
      node.onprocessorerror = () => { if (live === s) stop("Voice stopped"); };
      s.volume = ctx.createGain();
      node.connect(s.volume).connect(ctx.destination);
      node.port.onmessage = ({ data }) => {
        if (live !== s) return;
        if (s.source) {
          const now = performance.now();
          // The worklet sends square-root companded samples. Match the
          // island's 0.02 speech RMS threshold. Silence never keeps a seat.
          if (now >= nextWake) {
            let sum = 0;
            for (let i = 1; i < data.length; i++) {
              const v = (data[i] - 128) / 127;
              sum += v * v * v * v;
            }
            if (sum > 0.02 * 0.02 * (data.length - 1)) {
              nextWake = now + 1000;
              BL.net.wake();
            }
          }
          for (const peer of slots) if (near(peer, now, landVoiceRange)) {
            send(data.buffer);
            break;
          }
        }
        node.port.postMessage({ recycle: data }, [data.buffer]);
      };
      voices = BL.voice?.subscribe(refresh);
      chat = BL.chatCall?.subscribe(refresh);
      refresh();
      show();
      frame.focus();
    } catch { if (!s || s === live) stop("Voice unavailable in this browser"); }
  };
  mic.onclick = async () => {
    const s = live;
    if (!s?.node) return;
    if (s.source || s.pending) mute(s);
    else {
      if (busy()) return show("Finish your other voice call before speaking here.");
      const request = s.pending = {};
      show();
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true }
        });
        if (s !== live || request !== s.pending || busy()) {
          for (const track of stream.getTracks()) track.stop();
          if (s === live && request === s.pending) { s.pending = null; show(); }
          return;
        }
        s.stream = stream;
        s.source = s.ctx.createMediaStreamSource(stream);
        stream.getAudioTracks()[0].onended = () => {
          if (s === live && stream === s.stream) { mute(s); refresh(); show(); }
        };
        s.source.connect(s.node);
        s.node.port.postMessage(true);
        s.pending = null;
      } catch {
        if (s === live && request === s.pending) { mute(s); refresh(); show("Microphone unavailable. Still listening."); }
        return;
      }
    }
    refresh();
    show();
    frame.focus();
  };
  more.onclick = () => {
    panel.hidden = !panel.hidden;
    people();
    show();
    if (panel.hidden) frame.focus();
  };
  leave.onclick = () => { stop(); frame.focus(); };
  return {
    pose(feet, at) { local.feet = feet; local.at = at; },
    roster(players) {
      for (let i = 0; i < slots.length; i++) {
        const row = players.find(p => p.slot === i);
        const peer = row && peers.get(row.id);
        if (slots[i] && (slots[i] !== peer || !row.listening)) live?.node?.port.postMessage(i);
        if (peer) { peer.listening = row.listening; peer.slot = i; }
        slots[i] = peer;
      }
      box.hidden = false;
      refresh();
      people();
      show();
    },
    receive(data) {
      if (!live?.node) return;
      const packet = new Uint8Array(data);
      const peer = slots[packet[0]];
      if (!near(peer, performance.now(), radius())) return;
      const volume = BL.voice?.volumeOf(peer.handle) ?? 1;
      if (volume !== 1) {
        const gain = Math.sqrt(volume);
        for (let i = 1; i < packet.length; i++)
          packet[i] = Math.max(1, Math.min(255, 128 + Math.round((packet[i] - 128) * gain)));
      }
      live.node.port.postMessage(packet, [data]);
    },
    reset() { stop(); local.feet = null; slots.fill(null); box.hidden = true; },
    remove() { box.remove(); }
  };
}
