// Voice between signed-in players near the pile, on Cloudflare Realtime SFU, ported from the OBL-Audio
// prototype. Two peer connections, as in Cloudflare's video-room example: one publishes the microphone
// (the browser offers, the SFU answers), one receives (the SFU offers, the browser answers), so each
// negotiates in one direction only. Every SFU call goes through the Worker (`/api/voice/*`); the page
// never holds credentials or another player's session. The room says whom to hear (`setPeers`, from its
// `voice` message) and this module makes it so one change at a time, since a session's changes must be
// serialised. The room lets a player hear only those in the same place (out on the island, HQ, one cave);
// this visitor can quiet or boost each player and turn their own hearing range down (below).
// `enable` must run inside the click that asks for the microphone; `toggle` is the account's button.
// `setMuted` changes mute state without acquiring a microphone, including while joining or only listening.
// Who is speaking is measured here, for the roster: an analyser on the microphone and on each voice
// received, read every SPEAK_MS while voice is on (`stats.speaking` for this page, `speaking(id)` for
// others). A speaker's own mute silences playback here too, without dropping their track. Local mute
// stops playback immediately and on the explicit staging pilot also releases the subscription.
// Mute and volume are saved locally under this listener's account id; old browser-wide login
// mutes are not imported, since they may belong to another account on a shared browser.
// The room's lists carry each voice's publication count, so a microphone published again (its owner
// reconnected or restarted) is pulled again rather than left on a dead track; a connection that fails or stays
// dropped after it was up starts voice over on its own, and a pull that misses a wanted voice is retried.
// A loss that was not the visitor's choice (a network change, a dropped socket) is a reconnect, never a leave: what
// they had is kept and put back (`recover`, `stats.reconnecting`), the microphone open again if it was open.
// Alone (#181): while the room's list of whom to hear is empty, nobody here can hear this page either (the room
// lists exactly the players driving an Ooga in the same place with a live microphone, and lets a page pull only
// those), so the microphone track is held off as a mute holds it (`stats.alone`), and comes back by itself when the
// room lists someone. It is still published, so the room can tell others this page is here to be heard. Alone is
// not a mute: the room is not told, and a visitor's own mute stands whoever comes and goes. The visitor's own meter
// reads a copy of the track the hold never touches (`ownMeter`), so alone their voice still shows as speaking, and a
// visitor can see their microphone works with nobody about; nothing of the copy is sent. In DSB Studio an
// audience can listen without publishing, so there the room's `voice` message also counts the other receive
// sessions (`listeners`), and that count holds the gate instead; no count ever acquires a microphone.
// Hearing range (#380): a visitor may turn their own hearing down from no limit to RADIUS_MIN..RADIUS_MAX metres
// (`setRadius`, `stats.radius`, 0 for no limit, kept in localStorage). It changes only how loud this page plays each
// voice it receives, never the microphone or what anyone else hears; the room still decides who is pulled, so nothing
// is saved on the network. The radius passes the local mix inside it and silences it at or beyond it (`falloff`).
// Distances are this page's last reported position (`net.state.self`)
// to each remote's, in the place both stand in: a voice in another place of the same voice group, which has coordinates
// of its own, or one not yet placed here counts as past the radius; a page with no position of its own here plays everyone.
// Movement updates the cutoff on the speaking meter's own 150 ms read; changing the range applies it immediately.
// No distance fade or volume ramp crosses the cutoff. A local mute still wins.
// Voice links (net.js `voiceLink`): the room also lists a linked partner wherever they are, and that voice plays at full
// whatever the crossing or this visitor's hearing range. `inEarshot` says whether a player can be heard where both stand.
// Levels and crossings (#392): between two levels of the main world, or along a crossing between two places
// (voice-blend.js), the room also lets a player hear the other, and each voice plays at its equal-power share
// (`BL.voiceBlend.gain`, from `net.state.blendT` and the speaker's step), gated by the hearing range, so the two fade
// into each other. Only this share eases by NEAR_STEP. The main world's zones, and Ooga Arcade's hall, its haunted
// hallway and Ghost Hunter's Arena (#422), each share one scene's coordinates (`BL.voiceBlend.sameFrame`), so the range
// is measured between them too.
// The nearest voices (voice-nearest.js): in a crowd larger than the room's `voiceNearest`, only that many are pulled, the
// nearest. The list, and so the microphone's gate, still counts everyone.
// Where a voice's level goes: with Web Audio (`GAIN_PLAY`), each voice plays through a gain fed by its
// speaking meter's own source, in the context the Join click made, while its element stays muted and only keeps the
// stream flowing; the gain carries the receive level, the hearing range, local volume and mute alike. A limiter after
// it protects boosted peaks: its ratio is 1, leaving the voice unchanged, unless the combined gain is above 1. The output never joins
// the page-wide environment mute (sound.js), which voice has never joined. Its nodes are made when a voice's track lands and disconnected when the voice is dropped, a restart or a stop (`unplug`).
// Safari suspends or interrupts that context (a call, another app), which silences every voice, so then the voices
// count as blocked, as a refused element play does, and the next tap or key wakes it (`wake`). `fades` says whether a
// range can be heard at all: where the element's volume is honoured, or through a gain. Without Web Audio, the
// element remains the playback path and volume tops out at 1 rather than offering a boost it cannot play.
// Coming back: a visitor who pressed Join voice and has not pressed Leave voice since, in this browser and account
// (`JOINED_KEY`), is put back in voice muted whenever the room lets them in (`restart(true)`), however the last session
// ended. The microphone stays closed (`stats.returning`, a listening connection) until they unmute, which opens it inside
// that press. Browsers hold sound until a first click or key, so that press connects them, or the room's welcome on a page
// that has had one. DSB Studio's sound and microphone stay its own choices, there and on the way in.
// Ooga Chat's outdoor audience (outdoor-voice.js, #661) reaches this module through `setOutdoor(held, audience, sources)`
// alone, and never acquires, publishes or unmutes anything: `held` keeps the microphone track off while a publication the
// public audience may still hold is being revoked (`stats.held`; the mute, the room and the publication are untouched, so
// the voice comes back the moment the room confirms), `audience` counts the public listeners the room admitted, who keep
// an outdoor speaker from being alone with no other player near, and `sources` names the bodyless public speakers the room
// lists to be heard, who play at full whatever the hearing range or a crossing, as a voice link does.
// Exports support, probe, ICE_BLOCKED, enable, listen, dropMic, preflight, cancelPreflight, devices, selectDevice, setReceiveLevel, setPlayersLevel, setMuted, toggle, leave, restart, resumed, stop,
// setPeers, setOutdoor, overhearTable, subscribe, dispose, inspect, speaking, inEarshot, muteLocal, mutedLocally, setVolume, volumeOf, VOLUME_MAX, setRadius, setRail, setKeyFilter, falloff, fades,
// RADIUS_MIN, RADIUS_MAX and stats.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const ICE = { iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }], bundlePolicy: "max-bundle" };
  const TURN_TLS = "turns:turn.cloudflare.com:443?transport=tcp";
  // WebKit on an IPv6-only mobile network (NAT64) reaches only the first IPv4 address a connection's UDP socket sends
  // to (bugs.webkit.org 330921): with a STUN server listed that is the STUN server, and the SFU never hears the page.
  // The SFU needs no address from STUN, since it answers the page's own checks from wherever they come. So a connection
  // that never came up is tried next without the STUN server (`bare`), one that never came up without it is tried with
  // it again, and the way that last worked is kept for this browser. `unreached(was)` takes the way the connection that
  // never came up was built, so two connections failing the same way change it once.
  const BARE_KEY = "oogaboogaland.voice-bare";
  let bare = false;
  try {
    bare = localStorage.getItem(BARE_KEY) === "1";
  } catch {
    // Storage off: found again each page.
  }
  const unreached = (was) => {
    if (bare !== was) return;
    bare = !was;
    try {
      if (bare) localStorage.setItem(BARE_KEY, "1");
      else localStorage.removeItem(BARE_KEY);
    } catch {
      // Storage off: this page only.
    }
  };
  const shaped = (config) => bare ? { ...config, iceServers: config.iceServers.filter((server) => server !== ICE.iceServers[0]) } : config;
  const ICE_GATHER_MS = 1500, RELAY_GATHER_MS = 3500, CONNECT_MS = 10000, RETRY_MS = 2000, SLOW_RETRY_MS = 15000;
  // A connection that drops after it was up gets this long to come back on its own before voice starts over.
  const DROP_GRACE_MS = 5000;
  // Coming back from a loss (`recover`, below): the waits between tries, how many in a row while the room is live, how
  // soon after the loss an open microphone comes back open, and how long a microphone is held with nothing to publish it on.
  const RECOVER_WAIT_MS = [1000, 2000, 4000, 8000, 15000], RECOVER_TRIES = 6, RETURN_MS = 60000, MIC_HOLD_MS = 120000;
  // Speaking: RMS over SPEAK_ON starts it at once; SPEAK_HOLD quiet reads in a row end it, so words do not flicker.
  const SPEAK_MS = 150, SPEAK_ON = 0.02, SPEAK_HOLD = 4, SAMPLES = 1024;
  const PREF_KEY = "oogaboogaland.voice-players.", PREF_MAX = 512;
  const JOINED_KEY = "oogaboogaland.voice-joined.", STUDIO_ZONE = "dsb-studio";
  // Hearing range: the radius in metres (0 is no limit), a crossing share's most change per meter read.
  const RADIUS_KEY = "oogaboogaland.voice-radius", RADIUS_MIN = 1, RADIUS_MAX = 60, NEAR_STEP = 0.15;
  // The keyboard noise filter (`setKeyFilter`, below): this browser's choice, and its worklet module, which only a
  // staged site names (`BL.micFilter`, scripts/distribution-mic.mjs). Without one there is no filter to offer.
  const KEY_FILTER_KEY = "oogaboogaland.voice-key-filter";
  const KEY_FILTER_URL = BL.micFilter && /^\/js\/mic-filter-[0-9a-f]{16}\.js$/.test(BL.micFilter.url)
    && typeof window.AudioWorkletNode === "function" && typeof window.AudioContext === "function" ? BL.micFilter.url : "";
  // Every other player's voice at once (Menu → Sound, sound-panel.js), for this browser on every visit.
  const PLAYERS_KEY = "oogaboogaland.voice-players-level";
  // The microphone last picked (`selectDevice`), for this browser on every visit: a join, where nothing has been chosen
  // this page, asks for it as an `ideal`, so a reload opens the same one and a device that is gone falls back to the
  // browser's choice. A pick of the default (`""`) clears it and means the browser's default.
  const MIC_KEY = "oogaboogaland.voice-mic";
  // Gains support a modest +6 dB boost on desktop as well as iOS, whose elements ignore their volume.
  // Without Web Audio, keep the element path and expose only the volume range it can actually play.
  const volumeProbe = document.createElement("audio");
  volumeProbe.volume = 0.5;
  const ELEMENT_VOLUME = volumeProbe.volume === 0.5, GAIN_PLAY = typeof window.AudioContext === "function", GAIN_TAU = 0.05;
  const VOLUME_MAX = GAIN_PLAY ? 2 : 1;
  const subscribers = new Set();
  const subs = new Map(), subsByMid = new Map(), blockedSubs = new Set();
  // Each wanted voice's publication count from the room: a new count is a microphone published again.
  const wantedGen = new Map();
  const stats = { enabled: false, rail: true, passive: false, muted: false, alone: false, micWanted: false, returning: false, speaking: false, spokeAt: 0, joining: false, peers: 0, hearing: 0, error: "", micError: "", publishing: false, blocked: false, ready: false, preflight: false, preflightPending: false, permission: "unknown", deviceId: "", receiveLevel: 1, playersLevel: 1, micLevel: 0, receiveState: "off", radius: 0, held: false, reconnecting: false, yielded: 0, keyFilter: false, keyFilterOffered: !!KEY_FILTER_URL };
  const samples = new Float32Array(SAMPLES);
  const preferences = new Map();
  const duels = BL.duelListening.create();
  // Independent of saved per-player mutes: the panel feeds room duel events even while its tab is closed.
  stats.muteDuels = false;
  let preferenceOwner = 0;
  let suppress = false;
  let mic = null, pubPc = null, subPc = null, desired = [], queue = Promise.resolve();
  let listenerCount = null;
  const LISTENERS_MAX = 2304;
  // The outdoor bridge's word (setOutdoor): the microphone held off, public listeners, public speakers to play at full.
  let outdoorHeld = false, outdoorAudience = 0, outdoorSources = null;
  // Overhearing (below, `overhear`): a receive session this page opened by itself to hear the main island's public
  // conversation without joining voice. `passive` while it is up, `passiveWanted` while the bridge says the body
  // stands in that conversation, `passiveOpening` while it connects, `passiveArmed` while it waits for a first press.
  // (so is a table in the Ember Den, for whoever sits at it or stands by it: `overhearTable`)
  let outdoorHeard = false, tableHeard = false, tableWatched = false, tableTried = -Infinity;
  // The Ember Den's fade by table (`overhearTable`'s `gain`): from a table's index, how loud its players play for a
  // spectator on the floor where they stand now (0 to 1), or null to hear them at full.
  let tableGain = null, watchedTable = -1, casinoEar = null;
  let passive = false, passiveWanted = false, passiveOpening = false, passiveArmed = false, soundWatched = false;
  // A session is up: the visitor's own voice, or the overheard conversation.
  const up = () => stats.enabled || passive;
  // The old socket clears its roster before the new one can send links.
  // crossing() has already removed every nonlinked voice from wantedGen.
  const byLink = id => (BL.net.voiceLink(id) === "linked" || !!crossingTimer && wantedGen.has(id)) &&
    !BL.bedroomSession?.paused(id);
  const outdoorSource = (id) => !!outdoorSources && outdoorSources.has(id);
  let lifecycle = 0, micGeneration = 0, microphoneWanted = stats.micWanted = false;
  let cleanup = Promise.resolve(), receiverOpening = null;
  // A returning visitor: waiting for a first press, connecting, and an Unmute pressed while that connects.
  let armed = false, rejoining = false, unmuteAsked = false;
  const requests = new Set();
  const current = (token) => { if (token !== lifecycle) throw new Error("voice operation cancelled"); };
  const abortRequests = () => { for (const controller of requests) controller.abort(); requests.clear(); };
  let audio = null, micMeter = null, speakTimer = 0, changed = false;
  // Each connection's own pending restart after a drop, so one connection's change never cancels the other's.
  const dropTimers = new Map();
  const validId = (id) => Number.isSafeInteger(id) && id > 0;
  // Login callers (the contributing roster) resolve only against the current room. Saves never key by a name,
  // so a rename keeps its settings and a different account acquiring the old name inherits nothing.
  const playerId = (player) => {
    if (validId(player)) return player;
    if (typeof player !== "string") return 0;
    const login = player.toLowerCase();
    for (const [id, rec] of BL.net.remotes) if (rec.login.toLowerCase() === login) return id;
    return 0;
  };
  const syncPreferences = () => {
    const me = BL.net.state.me, owner = me && validId(me.id) ? me.id : 0;
    if (owner === preferenceOwner) return;
    preferenceOwner = owner; preferences.clear(); duels.clear(); stats.muteDuels = false;
    suppress = false;
    if (owner) try {
      stats.muteDuels = localStorage.getItem(PREF_KEY + owner + ".duels") === "true";
      const raw = localStorage.getItem(PREF_KEY + owner);
      const saved = raw && raw.length <= 65536 ? JSON.parse(raw) : null;
      if (Array.isArray(saved)) for (const item of saved.slice(0, PREF_MAX)) {
        if (!Array.isArray(item) || !validId(item[0]) || typeof item[1] !== "boolean" || !Number.isFinite(item[2]) || item[2] < 0 || item[2] > 2) continue;
        if (item[1] || item[2] !== 1) preferences.set(item[0], { muted: item[1], volume: Math.min(VOLUME_MAX, item[2]) });
      }
    } catch {
      // Storage off or malformed: this account starts with defaults, never another account's settings.
    }
    // Reset synchronously on an account change, before any caller can play media with the previous listener's gain.
    for (const [id, s] of subs) { hear(s, heard(id)); setLevel(s, true); }
    emit();
  };
  const savePreferences = () => {
    if (!preferenceOwner) return;
    try {
      localStorage.setItem(PREF_KEY + preferenceOwner, JSON.stringify([...preferences].map(([id, p]) => [id, p.muted, p.volume])));
    } catch {
      // Storage off: this account's settings last until the page closes.
    }
  };
  // A radius in metres, held to the range; anything else (0, past RADIUS_MAX, not a number) is no limit.
  const radiusOf = (value) => {
    const metres = Math.round(Number(value));
    return metres > 0 && metres <= RADIUS_MAX ? Math.max(RADIUS_MIN, metres) : 0;
  };
  try {
    stats.radius = radiusOf(localStorage.getItem(RADIUS_KEY));
    const saved = localStorage.getItem(PLAYERS_KEY), level = Number(saved);
    if (saved !== null && level >= 0 && level <= 1) stats.playersLevel = level;
  } catch {
    // Storage is off: no limit.
  }
  try {
    stats.keyFilter = !!KEY_FILTER_URL && localStorage.getItem(KEY_FILTER_KEY) === "on";
  } catch {
    // Storage is off: no filter.
  }

  const emit = () => {
    for (const fn of subscribers) fn(stats);
  };

  // What voice needs, and what this page has: a secure page (the microphone API is not offered on one that is not),
  // WebRTC, and the microphone API. Checked before anything is asked for, so a browser that cannot do it says so
  // plainly instead of failing later as a microphone problem.
  const support = () => ({
    secure: window.isSecureContext !== false,
    webrtc: typeof RTCPeerConnection === "function",
    mic: !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)
  });
  const supportError = (s) => !s.secure ? "voice needs a secure page (https)" : !s.webrtc ? "this browser has no WebRTC" : !s.mic ? "this browser has no microphone API" : "";

  const gathered = (pc, relay = false) => new Promise((resolve) => {
    if (pc.iceGatheringState === "complete") return resolve();
    const done = () => {
      window.clearTimeout(timer);
      pc.removeEventListener("icegatheringstatechange", onChange);
      resolve();
    };
    const onChange = () => {
      if (pc.iceGatheringState === "complete") done();
    };
    const timer = window.setTimeout(done, relay ? RELAY_GATHER_MS : ICE_GATHER_MS);
    pc.addEventListener("icegatheringstatechange", onChange);
  });

  // A browser told to keep WebRTC off the local network gathers no candidates at all, so the SFU can never reach the
  // page: a VPN's "WebRTC leak protection" does this by setting Brave's IP handling policy to disable non-proxied UDP.
  // One throwaway connection, without a microphone, answers whether candidates come at all; a good answer is kept for
  // the page, a bad one is asked again next time, so turning the protection off fixes the next join.
  const ICE_BLOCKED = "WebRTC blocked";
  let iceProbe = null;
  const probe = () => {
    // A STUN-only probe cannot rule out the configured TLS relay on a UDP-blocked network.
    // Let the normal connection gather with its short-lived TURN credentials instead.
    if (BL.net.state.voiceTurn) return Promise.resolve({ ok: false, candidates: 0, blocked: false });
    if (iceProbe) return iceProbe;
    const run = (async () => {
      if (typeof RTCPeerConnection !== "function") return { ok: false, candidates: 0, blocked: false };
      let pc = null;
      try {
        pc = new RTCPeerConnection(ICE);
        pc.addTransceiver("audio", { direction: "sendonly" });
        await pc.setLocalDescription(await pc.createOffer());
        await gathered(pc);
        const sdp = pc.localDescription ? pc.localDescription.sdp : "";
        const candidates = (sdp.match(/^a=candidate:/gm) || []).length;
        // Gathering finished and there is nothing: only then is WebRTC blocked. A probe that could not run says
        // nothing about the network, so the join tries as it always did.
        return { ok: candidates > 0, candidates, blocked: pc.iceGatheringState === "complete" && candidates === 0 };
      } catch {
        return { ok: false, candidates: 0, blocked: false };
      } finally { if (pc) pc.close(); }
    })();
    iceProbe = run;
    run.then((r) => { if (!r.ok && iceProbe === run) iceProbe = null; }, () => { if (iceProbe === run) iceProbe = null; });
    return run;
  };

  // Pulling a publication before its connection is up fails, so the mic is announced only once connected.
  const connected = (pc) => new Promise((resolve, reject) => {
    if (pc.connectionState === "connected") return resolve();
    const done = (ok) => {
      window.clearTimeout(timer);
      pc.removeEventListener("connectionstatechange", onChange);
      if (ok) resolve();
      else reject(new Error("voice connection failed"));
    };
    const onChange = () => {
      if (pc.connectionState === "connected") done(true);
      else if (pc.connectionState === "failed" || pc.connectionState === "closed") done(false);
    };
    const timer = window.setTimeout(() => done(false), CONNECT_MS);
    pc.addEventListener("connectionstatechange", onChange);
  });

  const meter = (stream) => {
    if (!audio) return null;
    const source = audio.createMediaStreamSource(stream), analyser = audio.createAnalyser();
    analyser.fftSize = SAMPLES;
    source.connect(analyser);
    return { source, analyser, quiet: 0, speaking: false, tap: null, level: 0 };
  };
  // The visitor's own meter, on a copy of the microphone's track that the alone and outdoor holds never disable.
  const ownMeter = (stream) => {
    if (!audio) return null;
    const tap = new MediaStream(stream.getAudioTracks().map((t) => { const copy = t.clone(); copy.enabled = true; return copy; }));
    const m = meter(tap);
    m.tap = tap;
    return m;
  };
  const dropMeter = () => {
    if (!micMeter) return;
    micMeter.source.disconnect();
    if (micMeter.tap) for (const t of micMeter.tap.getTracks()) t.stop();
    micMeter = null;
  };

  // The keyboard noise filter: the microphone through mic-filter-worklet.js, a gate that opens on a voice and stays
  // shut on key and mouse clicks, published in place of the raw track while the choice is on. The raw microphone stays
  // the capture, the meter's source and what a mute or hold disables; the filter's track is disabled with it (`gate`),
  // since its delay line would otherwise still let sound out. Voice never depends on it: a module that will not load,
  // a node that will not build or a context that is not running sends the raw track instead.
  let filter = null, filterModule = null, pubSender = null;
  const sendTrack = () => filter && filter.stream === mic && stats.keyFilter && audio && audio.state === "running" ? filter.track : mic.getAudioTracks()[0];
  let switchingMic = false, switchError = "";
  const resend = () => { if (!switchingMic && pubPc && pubSender && mic) pubSender.replaceTrack(sendTrack()).catch(() => {}); };
  const dropFilter = () => {
    if (!filter) return;
    filter.node.port.postMessage(0);
    filter.source.disconnect(); filter.node.disconnect();
    filter.track.stop();
    filter = null;
  };
  const buildFilter = async () => {
    if (filter && filter.stream !== mic) dropFilter();
    if (!stats.keyFilter || filter || !mic || !audio) return;
    const stream = mic, context = audio;
    try {
      await (filterModule || (filterModule = context.audioWorklet.addModule(KEY_FILTER_URL)));
      if (mic !== stream || audio !== context || filter || !stats.keyFilter) return;
      const source = context.createMediaStreamSource(stream), out = context.createMediaStreamDestination();
      const node = new AudioWorkletNode(context, "mic-filter", { channelCount: 1, channelCountMode: "explicit", outputChannelCount: [1] });
      out.channelCount = 1;
      // A processor that throws would send silence from a running context: back to the microphone as it is.
      node.onprocessorerror = () => { if (filter && filter.node === node) { dropFilter(); resend(); } };
      source.connect(node); node.connect(out);
      filter = { stream, source, node, track: out.stream.getAudioTracks()[0] };
      gate();
    } catch {
      // No filter this time: the microphone goes out as it is.
      if (audio === context) filterModule = null;
    }
  };

  // One read of a meter; true when its speaking flag changed.
  const readMeter = (m) => {
    if (!m) return false;
    m.analyser.getFloatTimeDomainData(samples);
    let sum = 0;
    for (let i = 0; i < SAMPLES; i++) sum += samples[i] * samples[i];
    const level = Math.sqrt(sum / SAMPLES);
    if (m === micMeter) stats.micLevel = level;
    m.level = BL.nativeIcons.shapeLevel(m.level, level);
    if (m.level) levelsOn = true;
    const loud = level > SPEAK_ON;
    m.quiet = loud ? 0 : m.quiet + 1;
    const speaking = loud || m.speaking && m.quiet < SPEAK_HOLD;
    if (speaking === m.speaking) return false;
    m.speaking = speaking;
    return true;
  };
  const listenSub = (s) => {
    if (readMeter(s.meter)) changed = true;
  };

  // Full volume inside the radius, silence at or beyond it; 0 for the radius is no limit.
  // Unknown distances are silent while a range is set.
  const falloff = (metres, radius) => !radius || Number.isFinite(metres) && metres < radius ? 1 : 0;
  // The smoothly changing share across a crossing (#392), independent of the hard hearing-range cutoff.
  const nearness = (id) => {
    // One of too many voices at once fades out before it is dropped.
    if (withheld.has(id)) return 0;
    const s = BL.net.state, zone = s.zone, rec = BL.net.remotes.get(id);
    let share = 1;
    if ((s.blendTo || rec && rec.blendTo) && !byLink(id) && !outdoorSource(id)) {
      if (!rec) return 0;
      share = BL.voiceBlend.gain(zone, s.blendTo, s.blendT, rec.zone, rec.blendTo, rec.blendK / BL.voiceBlend.STEPS);
    }
    return share;
  };
  // The Ember Den shares one coordinate frame. Its listener is the driven Ooga's feet facing the view,
  // the same ear as the room sounds. Never use a position left over from another scene.
  const casinoPose = id => {
    const p = BL.net.remotes.get(id);
    return p && p.poseZone === p.zone && BL.voiceBlend.group(p.zone) === "emberden" ? p : null;
  };
  // Nearby conversation stays clear. It falls away across the aisle and cannot pass through a floor.
  const TALK_FULL = 4.5, TALK_HALF = 3, TALK_GONE = 16;
  const casinoShare = id => {
    const p = casinoPose(id), ear = casinoEar;
    if (!p || Math.abs(p.y - ear.y) > 1.5) return 0;
    const d = Math.hypot(p.x - ear.x, p.z - ear.z) - TALK_FULL;
    if (d <= 0) return 1;
    const u = d / (TALK_GONE - TALK_FULL);
    return u >= 1 ? 0 : Math.cos(u * Math.PI / 2) / (1 + (d / TALK_HALF) ** 2);
  };
  // Pan individual speakers even when their table sets the level. Ease through the centre as they pass.
  const casinoPan = id => {
    if (BL.net.state.zone !== "emberden" || byLink(id)) return 0;
    const p = casinoPose(id), ear = casinoEar;
    if (!p) return 0;
    const dx = p.x - ear.x, dz = p.z - ear.z;
    return .78 * (dz * ear.fx - dx * ear.fz) / Math.max(3, Math.hypot(dx, dz));
  };
  const RAIL_M = 8, RAIL_KEY = "oogaboogaland.voice-rail";
  let railExplained = false;
  const railDistance = id => {
    const me = BL.net.state.self, rec = BL.net.remotes.get(id);
    if (!rec || rec.poseZone !== rec.zone || me.zone !== rec.zone) return NaN;
    return Math.hypot(rec.x - me.x, rec.y - me.y, rec.z - me.z);
  };
  const railRange = (id) => {
    // Fade the last quarter of the rail range while keeping the player's
    // chosen hearing limit and the table's spectator switch authoritative.
    const radius = stats.radius ? Math.min(RAIL_M, stats.radius) : RAIL_M;
    const d = railDistance(id);
    if (!(d < radius)) return 0;
    return d <= .75 * radius ? 1 : Math.cos((d / radius - .75) * 2 * Math.PI);
  };
  // Whether the visitor hears spectators at a poker table (the table's Options; on until turned off, this browser's choice).
  try { stats.rail = localStorage.getItem(RAIL_KEY) !== "0"; } catch { /* storage refused: on */ }
  const setRail = (on) => {
    stats.rail = !!on;
    try { localStorage.setItem(RAIL_KEY, on ? "1" : "0"); } catch { /* the choice holds this page */ }
  };
  // What a wall between two players lets through, from 0 to 1.
  const throughWalls = (id) => {
    const transmission = BL.mainRoom?.transmission;
    if (!transmission) return 1;
    const s = BL.net.state, source = BL.net.remotes.get(id), world = BL.voiceBlend.world;
    return world(s.zone) && source && world(source.zone) && source.poseZone === source.zone && s.self.zone === s.zone ? transmission(s.self, source) : 1;
  };
  // Two zones a crossing joins share coordinates, so a voice across it is measured too.
  const withinRange = (id) => {
    // A link takes precedence even while the room also lists that partner on the rail.
    if (byLink(id)) return 1;
    const s = BL.net.state, zone = s.zone, casino = casinoEar && zone === "emberden";
    if (s.rail?.has(id)) {
      if (!stats.rail) return 0;
      const rail = railRange(id);
      return casino ? Math.min(rail, casinoShare(id)) : rail;
    }
    // A player at a table heard from the floor: that table's share by the spectator's distance to it, then the hearing
    // range as for anyone, unless it is the table followed from anywhere in the room.
    let share = 1;
    const tableVoices = BL.net.state.tableVoices;
    if (tableVoices && tableVoices.has(id)) {
      const t = BL.net.state.tableOf?.get(id);
      share = tableGain && t !== undefined ? tableGain(t) : 1;
      if (!share || tableWatched && (t === undefined || t === watchedTable)) return share;
    } else if (casino && s.pokerVoice == null) share = casinoShare(id);
    // Local acoustic preview only. Mutual links already took their own path
    // above. The room still attenuates sound at unlimited hearing range.
    if (share) share *= throughWalls(id);
    if (!share || !stats.radius || outdoorSource(id)) return share;
    const me = s.self, rec = BL.net.remotes.get(id);
    if (me.zone !== zone) return 1;
    const frame = BL.voiceBlend.sameFrame, Z = BL.zoneMap;
    const across = rec && (frame(rec.zone, zone) || Z.sharedFrame(rec.zone, zone) || rec.zone === s.blendTo || rec.blendTo === zone);
    if (!across || rec.poseZone !== rec.zone) return 0;
    return share * falloff(Z.distance(me, rec, s.localOffset), stats.radius);
  };
  // Whether this visitor could hear player `id` where both stand now: a voice link, or one place by the room's rule
  // (`sharesPlace` in worker/src/protocol.js) and inside the hearing range. For the Online Oogas panel's faded mark.
  const inEarshot = (id) => {
    if (byLink(id) || outdoorSource(id)) return true;
    const s = BL.net.state, rec = BL.net.remotes.get(id), B = BL.voiceBlend;
    if (!rec || withheld.has(id) || !withinRange(id)) return false;
    const k = s.blendTo ? Math.max(1, Math.min(B.STEPS, Math.round(s.blendT * B.STEPS))) : 0;
    return s.blendTo || rec.blendTo || B.world(s.zone) || B.world(rec.zone) ? B.shares(s.zone, s.blendTo, k, rec.zone, rec.blendTo, rec.blendK) : B.group(s.zone) === B.group(rec.zone);
  };
  const localVolume = (id) => preferences.get(id)?.volume ?? 1;
  // Overheard voices are part of the place, so the environment's mute silences them; a joined voice plays regardless.
  const playVolume = (s) => stats.receiveLevel * stats.playersLevel * s.near * s.inRange * localVolume(s.id) * (passive && BL.sound.muted ? 0 : 1);
  // The limiter compresses peaks only while the combined level is a boost over 100%.
  const limitRatio = (value) => value > 1 ? 20 : 1;
  // A voice's level where it plays: its element's volume, or on GAIN_PLAY its gain (nothing until its track lands), which
  // also carries whether it is heard at all.
  const setLevel = (s, immediate = false) => {
    if (!GAIN_PLAY) s.el.volume = playVolume(s);
    else if (s.gain) {
      const value = s.on ? playVolume(s) : 0, param = s.gain.gain;
      s.limiter.ratio.value = limitRatio(value);
      if (immediate) { param.cancelScheduledValues(audio.currentTime); param.setValueAtTime(value, audio.currentTime); }
      else param.setTargetAtTime(value, audio.currentTime, GAIN_TAU);
    }
  };
  // Opus can play comfort noise even when the sender delivers silence. Follow the publishing
  // microphone's mute, keeping its last mark if the roster clears during a linked crossing.
  const micMuted = (s) => {
    if (s.cloudId) {
      // A chat publication can share its account with a body on the island (Room.voiceSource).
      for (const cloud of BL.net.state.clouds) if (cloud.id === s.cloudId) return cloud.mic === "muted";
    } else {
      const peer = BL.net.remotes.get(s.id);
      if (peer && !peer.outsidePeer) return peer.muted;
      // A pose from another home carries no mic mark of its own.
      const audio = BL.net.state.siteRoster?.rows?.get(s.id)?.audio;
      if (audio != null) return !!(audio & 4);
    }
    return s.micMuted;
  };
  // The element stays muted on GAIN_PLAY. Apply a mic change at once in either direction.
  const hear = (s, on, muted = micMuted(s)) => {
    const changed = s.micMuted !== muted;
    s.micMuted = muted;
    s.on = on && !muted;
    if (GAIN_PLAY) setLevel(s, changed || !s.on);
    else s.el.muted = !s.on;
  };
  const refreshMic = (s) => {
    const muted = micMuted(s);
    if (s.micMuted !== muted) hear(s, heard(s.id), muted);
  };
  const refreshMics = () => subs.forEach(refreshMic);
  const nearSub = (s, id) => {
    if (s.panner) {
      const pan = casinoPan(id);
      if (pan !== s.pan) s.panner.pan.setTargetAtTime(s.pan = pan, audio.currentTime, GAIN_TAU);
    }
    // Heard or not changes at once; a level in between (a table's fade) glides there, as the crossing's share does.
    const want = nearness(id), near = s.near, inRange = withinRange(id), cutoff = (inRange > 0) !== (s.inRange > 0);
    // Table sound carries farther than a spectator's reply. Explain the
    // difference once when someone tries to talk back from the floor.
    if (casinoEar && !railExplained && stats.speaking && s.on && inRange && BL.net.state.pokerVoice == null &&
        BL.net.state.tableVoices.has(id) && !byLink(id) && railDistance(id) >= RAIL_M) {
      railExplained = true;
      BL.hud.toast(`Move within ${RAIL_M} m of players at the table. They can mute spectators.`);
    }
    if (want === near && inRange === s.inRange) return;
    s.inRange = inRange;
    s.near = want > near ? Math.min(want, near + NEAR_STEP) : Math.max(want, near - NEAR_STEP);
    setLevel(s, cutoff);
  };
  // The voice marks' levels (`level`, `ownLevel`): each meter's shown level, and `subscribeLevels` heard after every read
  // while any level is up and once more as the last falls to nothing, so a mark empties.
  const levelSubs = new Set();
  let levelsOn = false, levelsWere = false;
  const tellLevels = (fn) => fn();
  const poll = () => {
    syncPreferences();
    changed = false;
    levelsOn = false;
    readMeter(micMeter);
    // A lost socket empties the places and the links but not the list, so the choice holds until the room lists voices again.
    if (BL.net.state.room !== "live") nearestAt = Infinity;
    else if (nearestWanted() && performance.now() >= nearestAt && chooseNearest()) schedule();
    subs.forEach(listenSub);
    subs.forEach(nearSub);
    const self = stats.publishing && !!(micMeter && micMeter.speaking) && !stats.muted && !outdoorHeld;
    // net.js takes the visitor's own voice for a sign that they are there.
    if (self) stats.spokeAt = Date.now();
    if (self !== stats.speaking) {
      stats.speaking = self;
      changed = true;
    }
    if (changed || stats.preflight) emit();
    if (levelsOn || levelsWere) levelSubs.forEach(tellLevels);
    levelsWere = levelsOn;
  };

  const PLAY_BLOCKED = "Press Enable sound to hear voices";
  // A voice with media is blocked until a gesture when its element's play was refused, or on GAIN_PLAY while the
  // context is not running.
  const reflectBlocked = () => {
    const asleep = GAIN_PLAY && !!audio && audio.state !== "running";
    const blocked = blockedSubs.size > 0 || asleep && stats.hearing > 0;
    if (stats.blocked === blocked && (stats.error === PLAY_BLOCKED) === blocked) return;
    stats.blocked = blocked;
    if (stats.blocked) stats.error = PLAY_BLOCKED;
    else if (stats.error === PLAY_BLOCKED) stats.error = "";
    emit();
  };
  const playSub = (sub) => {
    const token = lifecycle, stream = sub.el.srcObject;
    if (!stream) return;
    sub.el.play().then(() => {
      if (token !== lifecycle || sub.el.srcObject !== stream) return;
      blockedSubs.delete(sub); reflectBlocked();
    }).catch(() => {
      if (token !== lifecycle || sub.el.srcObject !== stream) return;
      blockedSubs.add(sub); reflectBlocked();
    });
  };
  // Wire the output when a track arrives or the listener enters or leaves the casino. The meter,
  // microphone, mute and limiter keep their ordinary paths. Movement only updates AudioParams.
  const routeVoice = s => {
    if (!s.limiter) return;
    s.limiter.disconnect();
    if (s.panner) { s.panner.disconnect(); s.panner = null; }
    if (casinoEar && audio.createStereoPanner) {
      s.panner = audio.createStereoPanner();
      s.panner.pan.value = s.pan = casinoPan(s.id);
      s.limiter.connect(s.panner);
      s.panner.connect(audio.destination);
    } else s.limiter.connect(audio.destination);
  };
  // On GAIN_PLAY a voice sounds through a gain and peak limiter on its meter's own source. Its first
  // level is set at once, so a voice that lands faded or muted never starts at full.
  const plug = (s) => {
    s.gain = audio.createGain(); s.limiter = audio.createDynamicsCompressor();
    s.gain.gain.value = s.on ? playVolume(s) : 0;
    s.limiter.threshold.value = -1; s.limiter.knee.value = 0; s.limiter.ratio.value = limitRatio(s.gain.gain.value);
    s.limiter.attack.value = 0.003; s.limiter.release.value = 0.1;
    s.meter.source.connect(s.gain);
    // Local room reflections sit before this voice's gain: mute, range cutoff and
    // receive volume silence its dry sound and tail together. Never process the microphone.
    s.acoustics = BL.roomAcoustics.create(audio, s.meter.source, s.gain, 0.6);
    s.gain.connect(s.limiter); routeVoice(s);
  };
  // Lets go of a voice's audio nodes; a source is bound to its one stream, so nothing here is kept for reuse.
  const unplug = (s) => {
    s.acoustics?.dispose(); s.acoustics = null;
    if (s.meter) s.meter.source.disconnect();
    if (s.gain) s.gain.disconnect();
    if (s.limiter) s.limiter.disconnect();
    if (s.panner) s.panner.disconnect();
    s.meter = s.gain = s.limiter = s.panner = null;
  };
  const silence = (s) => {
    s.el.muted = true;
    s.el.pause();
    if (s.el.srcObject) {
      stats.hearing--;
      for (const track of s.el.srcObject.getTracks()) track.stop();
    }
    s.el.srcObject = null;
    blockedSubs.delete(s);
    unplug(s);
  };

  // Whether this page plays a remote voice when its microphone is on.
  const heard = (id) => {
    if (!preferenceOwner || !wantedGen.has(id)) return false;
    const sub = subs.get(id);
    return (!sub || sub.gen === wantedGen.get(id)) && !preferences.get(id)?.muted && !mutedByDuel(id);
  };

  const api = async (op, body, token = lifecycle) => {
    current(token);
    const controller = new AbortController();
    requests.add(controller);
    asked.push(performance.now());
    while (asked.at(-1) - asked[0] > 60000) asked.shift();
    const timeout = window.setTimeout(() => controller.abort(), CONNECT_MS);
    try {
      const res = await fetch(`/api/voice/${op}`, {
        method: "POST", credentials: "same-origin", signal: controller.signal,
        headers: { "content-type": "application/json", "x-room-token": BL.net.state.connectionToken || "" },
        body: JSON.stringify(body || {}),
      });
      const data = await res.json().catch(() => ({}));
      current(token);
      if (!res.ok) throw Object.assign(new Error(data.error || `voice ${op} ${res.status}`), { status: res.status });
      return data;
    } finally { window.clearTimeout(timeout); requests.delete(controller); }
  };

  // Keep the direct candidates. A configured Worker can add a short-lived TLS relay to both peers.
  // `relayKept`: the credentials last minted and when they run out, which a restart uses again, so a recovery's tries
  // never spend the Worker's limit on new ones and end with no relay.
  let relayConfig = ICE, relayRequest = null, relayTimer = 0, relayProbe = null, relayKept = null;
  const relayRenewals = [];
  const scheduleRelay = (token, ttl) => {
    window.clearTimeout(relayTimer);
    relayTimer = window.setTimeout(() => token === lifecycle ? renewRelay(token, true) : undefined, (ttl - 60) * 1000);
  };
  const clearRelay = () => {
    window.clearTimeout(relayTimer);
    relayTimer = 0; relayRequest = null; relayConfig = ICE; relayProbe = null;
  };
  const renewRelay = (token, renewal = false) => {
    if (token !== lifecycle) return;
    const sample = renewal ? { startedAt: Date.now(), credentialsMs: null, rebuildAt: null, rebuildMs: null, firstTrackMs: null,
      status: "fetching", peers: desired.length, muted: stats.muted } : null;
    if (sample) { if (relayRenewals.length === 8) relayRenewals.shift(); relayRenewals.push(sample); }
    const refresh = async () => {
      const data = await api("ice", null, token).catch(() => null);
      current(token);
      if (relayRequest !== pending) return ICE;
      const server = data?.iceServers?.[0], ttl = data?.ttl;
      if (!server || server.urls !== TURN_TLS || !server.username || !server.credential || !Number.isInteger(ttl) || ttl < 120 || ttl > 172800) {
        if (sample) sample.status = "credentials-unavailable";
        if (relayConfig !== ICE) relayTimer = window.setTimeout(() => renewRelay(token, true), 60000);
        // No relay yet: the next connection asks again instead of going without one for as long as voice lasts.
        else relayRequest = null;
        return relayConfig;
      }
      const config = { ...ICE, iceServers: [...ICE.iceServers, server] };
      relayKept = { config, until: Date.now() + ttl * 1000 };
      // setConfiguration alone does not replace an established TURN allocation. Rebuild both
      // connections before expiry. Mint credentials while the old audio still runs, then use
      // the ordinary recovery path (one publication per account) with its preserved mute.
      if (sample) {
        sample.credentialsMs = Date.now() - sample.startedAt; sample.rebuildAt = Date.now(); sample.status = "rebuilding";
        await restart(false, { config, ttl, sample });
        sample.rebuildMs = Date.now() - sample.rebuildAt; sample.status = stats.enabled ? "rebuilt" : "stopped";
      } else { relayConfig = config; scheduleRelay(token, ttl); }
      return config;
    };
    const pending = refresh().catch(() => { if (sample) sample.status = "cancelled"; return ICE; });
    relayRequest = pending;
    return pending;
  };
  const iceFor = (token) => {
    if (!BL.net.state.voiceTurn) return ICE;
    if (!relayRequest) {
      const left = relayKept ? Math.floor((relayKept.until - Date.now()) / 1000) : 0;
      if (left > 120) { relayConfig = relayKept.config; relayRequest = Promise.resolve(relayConfig); scheduleRelay(token, left); }
      else renewRelay(token);
    }
    return relayRequest;
  };

  // Either connection failing, or staying disconnected past DROP_GRACE_MS, after it was up: start voice over, which
  // publishes the microphone again (a new count, so every listener pulls it anew) and pulls every voice again.
  // Why the restart: said with its `leave`, for the room's inspector (worker/src/inspect-report.js).
  let dropWhy = "";
  const watch = (pc, was = bare) => {
    let cameUp = pc.connectionState === "connected";
    pc.addEventListener("connectionstatechange", () => {
      if (pc !== pubPc && pc !== subPc) return;
      if (pc === subPc) { stats.receiveState = pc.connectionState; emit(); }
      window.clearTimeout(dropTimers.get(pc));
      dropTimers.delete(pc);
      if (pc.connectionState === "connected") cameUp = true;
      if (pc.connectionState === "failed") { if (!cameUp) unreached(was); dropWhy = "failed"; restart(); }
      else if (pc.connectionState === "disconnected") {
        // A network change (another Wi-Fi, Wi-Fi to cellular) shows here first, seconds before the room's socket is
        // known dead: the socket is asked now, so a dead one is replaced at once and voice comes back with its welcome.
        BL.net.probe();
        dropTimers.set(pc, window.setTimeout(() => {
          dropTimers.delete(pc);
          if ((pc === pubPc || pc === subPc) && pc.connectionState !== "connected") { dropWhy = "disconnected"; restart(); }
        }, DROP_GRACE_MS));
      }
    });
  };

  // The microphone's session and connection, announced only once connected; one more try on a fresh session
  // when the first connection does not come up.
  const publish = async (token, generation, takeover) => {
    await cleanup;
    const valid = () => { current(token); if (!microphoneWanted || generation !== micGeneration) throw new Error("microphone cancelled"); };
    for (let attempt = 0; ; attempt++) {
      valid();
      const config = await iceFor(token); valid();
      let pc = null;
      try {
        await api("session", { kind: "pub", ...(takeover ? { takeover: true } : {}) }, token); valid();
        const was = bare;
        pc = takePeer("pub", config);
        pubPc = pc;
        const tx = pc.addTransceiver(sendTrack(), { direction: "sendonly" });
        pubSender = tx.sender;
        const offer = await pc.createOffer(); valid();
        await pc.setLocalDescription(offer); valid();
        await gathered(pc, config !== ICE); valid();
        const pub = await api("publish", { sdp: pc.localDescription.sdp, mid: tx.mid }, token); valid();
        await pc.setRemoteDescription(pub.dtx ? BL.voiceQuiet.ask(pub.sessionDescription) : pub.sessionDescription); valid();
        const own = pc;
        await connected(pc).catch((err) => { if (pubPc === own) unreached(was); throw err; }); valid();
        // Nobody can pull this microphone until the room is told it is live, below.
        if (pub.dtx) { await BL.voiceQuiet.prime(tx.sender, audio, sendTrack); valid(); }
        watch(pc);
        await api("live", null, token); valid();
        return;
      } catch (err) {
        if (pc) { pc.close(); if (pubPc === pc) pubPc = null; }
        valid();
        if (attempt) throw err;
      }
    }
  };

  const teardown = () => {
    window.clearTimeout(crossingTimer);
    crossingTimer = 0;
    clearRelay();
    window.clearTimeout(retryTimer);
    retried = rebuilding = false;
    for (const timer of dropTimers.values()) window.clearTimeout(timer);
    dropTimers.clear();
    window.clearInterval(speakTimer);
    speakTimer = 0;
    // Retire connections before close callbacks or UI notifications can observe them.
    const oldPub = pubPc, oldSub = subPc;
    pubPc = subPc = null;
    clearDemandTimers();
    suppress = false;
    stats.enabled = false;
    passive = stats.passive = false;
    if (oldPub) oldPub.close();
    if (oldSub) oldSub.close();
    for (const s of subs.values()) silence(s);
    subs.clear();
    subsByMid.clear();
    stats.ready = false; stats.receiveState = "off";
    stats.blocked = false;
    if (stats.error === PLAY_BLOCKED) stats.error = "";
    stats.publishing = false;
    stats.speaking = false;
    stats.peers = stats.hearing = 0;
  };

  const activate = () => {
    syncPreferences();
    if (!audio && window.AudioContext) {
      audio = new AudioContext();
      if (GAIN_PLAY) audio.addEventListener("statechange", reflectBlocked);
      if (KEY_FILTER_URL) audio.addEventListener("statechange", resend);
    }
    if (audio) audio.resume().catch(() => {});
    for (const s of subs.values()) playSub(s);
  };
  // On GAIN_PLAY a tap or key wakes a context Safari left suspended or interrupted, inside that gesture as it requires;
  // a touch counts as a gesture only as it lifts, so pointerup rather than pointerdown.
  const wake = (e) => {
    if (e.isTrusted && audio && audio.state !== "running" && audio.state !== "closed") audio.resume().catch(() => {});
  };
  if (GAIN_PLAY) {
    window.addEventListener("pointerup", wake, true);
    window.addEventListener("keydown", wake, true);
  }

  // What a silent visitor in voice hears as their tab nears leaving the room (net.js), and the hang-up as it does: on this
  // page alone, straight to the context's output as the voices go, so the environment mute does not silence them. One
  // oscillator and gain for the context's life; a cue only schedules automation on them. Each note is [Hz, seconds].
  const CUE_LEVEL = 0.22, CUE_EDGE = 0.012, CUE_GAP = 0.05, CUE_START = 0.02;
  const CUE_WARNINGS = [[[659.25, 0.16], [880, 0.24]], [[880, 0.12], [880, 0.12], [880, 0.2]]];
  const CUE_HANG_UP = [[523.25, 0.16], [392, 0.16], [261.63, 0.36]];
  let cueOsc = null, cueGain = null;
  const playCue = (notes) => {
    if (!stats.enabled || !audio || audio.state !== "running") return 0;
    if (!cueGain) {
      cueGain = audio.createGain();
      cueGain.gain.value = 0;
      cueGain.connect(audio.destination);
      cueOsc = audio.createOscillator();
      cueOsc.type = "triangle";
      cueOsc.connect(cueGain);
      cueOsc.start();
    }
    const gain = cueGain.gain, begin = audio.currentTime + CUE_START;
    gain.cancelScheduledValues(begin);
    let t = begin;
    for (let i = 0; i < notes.length; i++) {
      const hz = notes[i][0], seconds = notes[i][1];
      cueOsc.frequency.setValueAtTime(hz, t);
      gain.setValueAtTime(0, t);
      gain.linearRampToValueAtTime(CUE_LEVEL, t + CUE_EDGE);
      gain.setValueAtTime(CUE_LEVEL, t + seconds - CUE_EDGE);
      gain.linearRampToValueAtTime(0, t + seconds);
      t += seconds + CUE_GAP;
    }
    return Math.ceil((t - audio.currentTime) * 1000);
  };
  const warnLeaving = (stage) => { playCue(CUE_WARNINGS[stage]); };
  // How long the hang-up lasts, in milliseconds, so the room is left once it has played; 0 for a visitor not in voice.
  const hangUp = () => playCue(CUE_HANG_UP);

  // Listening does not acquire or publish a microphone. Both entry points run inside a gesture.
  const startListening = () => {
    stats.enabled = true; stats.ready = true;
    window.clearInterval(speakTimer);
    speakTimer = window.setInterval(poll, SPEAK_MS);
    schedule();
  };
  const listen = async () => {
    // Listening asks for no microphone, but the receiving side still needs WebRTC on a secure page.
    const s = support(), missing = s.secure ? s.webrtc ? "" : "this browser has no WebRTC" : "voice needs a secure page (https)";
    if (missing) { stats.error = missing; emit(); return; }
    activate();
    // Already in voice, or joining it: ending the overheard session here would cancel that join and leave it joining.
    if (stats.enabled || stats.joining) return;
    // A session the visitor asked for replaces the overheard one, which the room treats differently.
    if (passive || passiveOpening) endPassive();
    const token = lifecycle;
    stats.joining = true; stats.error = ""; emit();
    try {
      const ice = await probe();
      if (token !== lifecycle) return;
      if (ice.blocked) { stats.error = ICE_BLOCKED; teardown(); return; }
      await openReceiver(token);
      if (token !== lifecycle) return;
      startListening();
    } catch {
      if (token === lifecycle) { stats.error = "voice unavailable"; teardown(); }
    } finally {
      if (token === lifecycle) { stats.joining = false; emit(); }
    }
  };
  const savedMic = () => {
    try { return localStorage.getItem(MIC_KEY) || ""; } catch { return ""; }
  };
  const rememberMic = (deviceId) => {
    try {
      if (deviceId) localStorage.setItem(MIC_KEY, deviceId);
      else localStorage.removeItem(MIC_KEY);
    } catch {
      // Storage off: the choice lasts this page.
    }
  };
  const micConstraints = (deviceId = stats.deviceId, useSaved = false) => {
    const saved = !deviceId && useSaved ? savedMic() : "";
    return { audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true,
      ...(deviceId ? { deviceId: { exact: deviceId } } : saved ? { deviceId: { ideal: saved } } : {}) } };
  };
  const devices = async () => {
    const list = await navigator.mediaDevices.enumerateDevices();
    return list.filter((device) => device.kind === "audioinput").map((device) => ({ deviceId: device.deviceId, label: device.label }));
  };
  const inputError = (err) => {
    if (err.name === "NotAllowedError") return "microphone blocked";
    if (err.name === "NotFoundError" || err.name === "OverconstrainedError") return "microphone not found";
    if (err.name === "NotReadableError" || err.name === "AbortError") return "microphone could not start";
    return "microphone unavailable";
  };
  // Hardware preview is local only: it never calls the SFU or grants publication consent.
  const preflight = async (deviceId = stats.deviceId) => {
    if (stats.publishing || stats.joining) return false;
    const missing = supportError(support());
    if (missing) { stats.micError = missing; emit(); return false; }
    cancelPreflight();
    stats.deviceId = String(deviceId || "");
    activate();
    const token = lifecycle, generation = ++micGeneration;
    stats.permission = "requesting"; stats.preflightPending = true; stats.micError = ""; emit();
    try {
      const stream = await navigator.mediaDevices.getUserMedia(micConstraints());
      if (token !== lifecycle || generation !== micGeneration) {
        for (const track of stream.getTracks()) track.stop(); return false;
      }
      mic = stream; micMeter = ownMeter(stream);
      stats.preflight = true; stats.preflightPending = false; stats.permission = "granted";
      window.clearInterval(speakTimer); speakTimer = window.setInterval(poll, SPEAK_MS);
      emit(); return true;
    } catch (err) {
      if (token === lifecycle && generation === micGeneration) {
        stats.preflightPending = false;
        stats.permission = err.name === "NotAllowedError" ? "denied" : "unknown";
        stats.micError = inputError(err); emit();
      }
      return false;
    }
  };
  const cancelPreflight = () => {
    if (stats.publishing || microphoneWanted) return;
    micGeneration++;
    releaseInput(); stats.preflight = false; stats.preflightPending = false; stats.micLevel = 0;
    if (stats.permission === "requesting") stats.permission = "unknown";
    if (!up()) { window.clearInterval(speakTimer); speakTimer = 0; }
    emit();
  };
  const microphone = () => {
    const track = mic && mic.getAudioTracks()[0];
    return { active: !!track && track.readyState !== "ended", id: track?.getSettings?.().deviceId || stats.deviceId,
      label: track?.label || "Microphone", switching: switchingMic, error: switchError,
      available: !!track && !!navigator.mediaDevices?.enumerateDevices && !stats.joining && !stats.reconnecting && (stats.publishing || stats.preflight) };
  };
  // Replace only the outgoing track. Keep the old capture, publication, meter and mute until the browser accepts
  // the new one. A leave, reconnect or revoked microphone invalidates both awaits; a late capture is stopped.
  const selectDevice = async (deviceId) => {
    if (switchingMic || stats.joining || stats.reconnecting) return false;
    if (!mic) {
      if (microphoneWanted) return false;
      const ok = await preflight(deviceId);
      if (ok) rememberMic(String(deviceId || ""));
      return ok;
    }
    if (!stats.publishing && !stats.preflight) return false;
    const old = mic, sender = pubPc && pubSender, pc = pubPc, token = lifecycle, generation = micGeneration;
    const valid = () => mic === old && lifecycle === token && micGeneration === generation && pubPc === pc;
    let stream = null;
    switchingMic = true; switchError = ""; emit();
    try {
      stream = await navigator.mediaDevices.getUserMedia(micConstraints(String(deviceId || "")));
      const track = stream.getAudioTracks()[0];
      if (!track || track.readyState === "ended") throw new Error("microphone unavailable");
      track.enabled = false;
      if (!valid()) return false;
      if (sender) await sender.replaceTrack(track);
      if (!valid()) return false;
      if (track.readyState === "ended") {
        if (sender) await sender.replaceTrack(sendTrack());
        throw new Error("microphone stopped");
      }
      dropFilter(); dropMeter();
      mic = stream; stream = null;
      stats.deviceId = String(deviceId || "");
      rememberMic(stats.deviceId);
      track.onended = micLost;
      micMeter = ownMeter(mic);
      gate();
      for (const t of old.getTracks()) { t.onended = null; t.stop(); }
      buildFilter().then(resend);
      return true;
    } catch {
      if (valid()) switchError = "Could not switch microphones. Your previous microphone is still selected.";
      return false;
    } finally {
      if (stream) for (const t of stream.getTracks()) t.stop();
      switchingMic = false;
      resend();
      if (!stats.keyFilter) dropFilter();
      emit();
    }
  };
  const setReceiveLevel = (value) => {
    const level = Number(value);
    if (!Number.isFinite(level)) return;
    stats.receiveLevel = Math.max(0, Math.min(1, level));
    for (const s of subs.values()) setLevel(s);
    emit();
  };
  // Every other player's voice at once, from 0 to 1, on top of each one's own volume; kept in this browser.
  const setPlayersLevel = (value) => {
    const level = Math.max(0, Math.min(1, Number(value) || 0));
    if (level === stats.playersLevel) return;
    const changedDemand = !level !== !stats.playersLevel;
    stats.playersLevel = level;
    try {
      localStorage.setItem(PLAYERS_KEY, String(level));
    } catch {
      // Storage off: the level lasts this page.
    }
    for (const s of subs.values()) setLevel(s, level === 0);
    if (suppress && changedDemand && up()) {
      for (const id of wantedGen.keys()) changedDelivery(id);
      schedule();
    }
    emit();
  };
  // This visitor's hearing range, for this browser on every visit; apply its cutoff immediately.
  const setRadius = (metres) => {
    const radius = radiusOf(metres);
    if (radius === stats.radius) return;
    stats.radius = radius;
    try {
      localStorage.setItem(RADIUS_KEY, String(radius));
    } catch {
      // Storage off: the range lasts this page.
    }
    subs.forEach(nearSub);
    emit();
  };
  // The keyboard noise filter, for this browser on every visit; a speaker's track changes over where it stands.
  const setKeyFilter = (on) => {
    const wanted = !!on && !!KEY_FILTER_URL;
    if (wanted === stats.keyFilter) return;
    stats.keyFilter = wanted;
    try {
      localStorage.setItem(KEY_FILTER_KEY, wanted ? "on" : "off");
    } catch {
      // Storage off: the choice lasts this page.
    }
    if (wanted) buildFilter().then(resend);
    else if (!switchingMic) { resend(); dropFilter(); }
    emit();
  };
  const releaseInput = () => {
    if (mic) for (const track of mic.getTracks()) { track.onended = null; track.stop(); }
    mic = null; dropFilter();
    stats.deviceId = "";
    dropMeter();
  };
  // An unplug during negotiation must cancel that publication too. Once
  // live, come back on the device that is there.
  const micLost = (event) => {
    if (event && event.target !== mic?.getAudioTracks()[0]) return;
    if (!stats.publishing) {
      if (stats.joining && microphoneWanted) { stats.micError = "microphone disconnected"; dropMic(); }
      return;
    }
    releaseInput();
    restart();
  };
  // `recovering` (the recovery's own tries): a connection that will not come up keeps the microphone and the mute for
  // the next try, where a join of the visitor's own gives the microphone up.
  const enable = async (preserveMute = false, recovering = false) => {
    // Capture the visitor's switch decision before permission or ICE waits.
    // A stage change arriving during recovery cannot turn into a takeover.
    const takeover = !recovering && BL.net.state.voiceElsewhere === true;
    const missing = supportError(support());
    if (missing) { stats.error = missing; emit(); return; }
    activate();
    if (stats.joining || stats.publishing) return;
    disarm();
    const token = lifecycle, generation = ++micGeneration;
    stats.joining = true; stats.micError = ""; stats.error = ""; microphoneWanted = stats.micWanted = true; stats.permission = "requesting"; stats.preflight = false; stats.preflightPending = false;
    if (!preserveMute) stats.muted = false;
    emit();
    let openingReceiver = false, openingPublisher = false;
    try {
      // A preview or a capture held over a disconnect can end while no
      // publication is watching it. Never report that silent track as live.
      if (mic && !microphone().active) releaseInput();
      const stream = mic || await navigator.mediaDevices.getUserMedia(micConstraints(stats.deviceId, true));
      if (token !== lifecycle || generation !== micGeneration || !microphoneWanted) { for (const track of stream.getTracks()) track.stop(); return; }
      mic = stream;
      if (!microphone().active) throw new Error("microphone stopped");
      stats.permission = "granted";
      // Opened on the saved pick: name it, so the pickers show it and a later capture asks for it again.
      const opened = mic.getAudioTracks()[0]?.getSettings?.().deviceId;
      if (!stats.deviceId && opened && opened === savedMic()) stats.deviceId = opened;
      for (const track of mic.getAudioTracks()) { track.enabled = !stats.muted; track.onended = micLost; }
      micMeter = micMeter || ownMeter(mic);
      // Never awaited: the join publishes the raw track and changes over once the filter stands.
      buildFilter().then(resend);
      gate();
      // No candidates means the SFU can never reach this page: say why rather than wait out the publish. A gather
      // that could not run says nothing, so the publish goes ahead.
      const ice = await probe();
      if (token !== lifecycle || generation !== micGeneration || !microphoneWanted) return;
      if (ice.blocked) { stats.error = ICE_BLOCKED; if (recovering) teardown(); else dropMic(); return; }
      openingPublisher = true;
      if (recovering && recover?.travel && !subPc) {
        // A fresh join at a privacy boundary. Start both requests with the
        // destination token. Neither has to wait for microphone negotiation.
        const receive = openReceiver(token).then(() => {
          current(token);
          if (generation !== micGeneration || !microphoneWanted) return;
          startListening();
        });
        const results = await Promise.allSettled([receive, publish(token, generation, takeover)]);
        for (const result of results) if (result.status === "rejected") throw result.reason;
      } else await publish(token, generation, takeover);
      openingPublisher = false;
      if (token !== lifecycle || generation !== micGeneration || !microphoneWanted) return;
      stats.publishing = true;
      if (!subPc) { openingReceiver = true; await openReceiver(token); }
      if (token !== lifecycle) return;
      stats.returning = false;
      passive = stats.passive = false;
      if (!stats.enabled) startListening();
      setMuted(stats.muted);
    } catch (err) {
      if (token === lifecycle && generation === micGeneration) {
        const connection = openingReceiver || openingPublisher;
        if (connection) stats.error = "voice connection unavailable";
        else {
          stats.permission = err.name === "NotAllowedError" ? "denied" : "unknown";
          stats.micError = inputError(err);
        }
        if (recovering && connection) teardown();
        else dropMic();
      }
    } finally {
      if (token === lifecycle && generation === micGeneration) { stats.joining = false; gate(); emit(); }
    }
  };

  // The receiving side: a fresh session and connection, every remote voice pulled into it anew. Also the
  // recovery when the SFU refuses a pull on a receive session it calls disconnected.
  const openReceiver = (token = lifecycle, overheard = false) => {
    if (receiverOpening && receiverOpening.token === token) return receiverOpening.promise;
    const opening = { token, promise: null };
    opening.promise = createReceiver(token, overheard).finally(() => {
      if (receiverOpening === opening) receiverOpening = null;
    });
    receiverOpening = opening;
    return opening.promise;
  };
  const createReceiver = async (token, overheard = false) => {
    await cleanup;
    current(token);
    for (const s of subs.values()) silence(s);
    subs.clear();
    subsByMid.clear();
    reflectBlocked();
    if (subPc) subPc.close();
    subPc = null;
    const config = await iceFor(token); current(token);
    await api("session", overheard ? { kind: "sub", passive: true } :
      { kind: "sub", delta: true, ...(BL.net.state.voiceTransfer ? { carry: true } : {}) }, token);
    current(token);
    const was = bare, pc = takePeer("sub", config);
    subPc = pc; stats.receiveState = "idle";
    watch(pc, was);
    pc.addEventListener("track", (e) => {
      if (token !== lifecycle || pc !== subPc) return;
      const s = subsByMid.get(e.transceiver.mid);
      if (!s) return;
      syncPreferences();
      const id = s.id, first = !s.el.srcObject;
      if (relayProbe?.token === token && relayProbe.sample.firstTrackMs === null) relayProbe.sample.firstTrackMs = Date.now() - relayProbe.sample.rebuildAt;
      // A replacement takes the previous stream's slot and releases its nodes.
      unplug(s);
      s.near = nearness(id); s.inRange = withinRange(id); hear(s, heard(id) && s.gen === wantedGen.get(id)); setLevel(s, true);
      s.el.srcObject = new MediaStream([e.track]);
      s.meter = meter(s.el.srcObject);
      if (GAIN_PLAY) plug(s);
      playSub(s);
      if (first) { stats.hearing++; emit(); }
    });
  };

  // The microphone sends only when this visitor has not muted it, the room lists someone to hear it (a player, or the
  // public audience out of doors), and no public publication is still being revoked.
  const gate = () => {
    // Only a visitor who opted in to speak (passed the mic test and permission step) is ever "alone";
    // a listen-only visitor has no microphone to hold off.
    stats.alone = microphoneWanted && (stats.publishing || stats.joining) && (listenerCount ?? desired.length) === 0 && !outdoorAudience;
    stats.held = microphoneWanted && outdoorHeld;
    if (mic) for (const t of mic.getAudioTracks()) t.enabled = !stats.muted && !stats.alone && !outdoorHeld;
    if (filter) filter.track.enabled = !stats.muted && !stats.alone && !outdoorHeld;
  };
  // The outdoor bridge's whole word, applied at once (synchronously, so a hold lands before the next private word).
  // `scope` is the public conversation the body stands in now ("main", "dsb" or null): the main island's is overheard.
  const setOutdoor = (held, audience, sources, scope = null) => {
    const was = stats.alone, wasHeld = stats.held;
    outdoorHeld = !!held;
    outdoorAudience = Number.isSafeInteger(audience) && audience > 0 ? audience : 0;
    outdoorSources = sources && sources.size ? sources : null;
    gate();
    subs.forEach(nearSub);
    if (stats.alone !== was || stats.held !== wasHeld) emit();
    outdoorHeard = scope === "main"; passiveWanted = outdoorHeard || tableHeard;
    if (passiveWanted) overhear();
  };
  // Every frame from the Ember Den: whether players sit at the table the visitor is at or by. Tried again now and then, for
  // a room or connection that was not ready.
  // `watched`: the table is followed from anywhere in the room, so the visitor's own hearing range does not cut it off.
  // `gain`: from a table's index, its players' share where the visitor stands (the scene's fade by distance), or null;
  // `table`, the followed table's index, whose players alone skip the hearing range.
  // The scene writes `ear` in place and clears it on exit, including when nobody is at a table.
  const overhearTable = (on, watched = false, gain = null, table = -1, ear = null) => {
    const moved = casinoEar !== ear;
    if (moved) { casinoEar = ear; railExplained = false; subs.forEach(routeVoice); }
    if (moved || watched !== tableWatched || gain !== tableGain || table !== watchedTable) {
      tableWatched = watched; tableGain = gain; watchedTable = table;
      subs.forEach(nearSub);
    }
    if (on === tableHeard && !(on && !passive && !stats.enabled && performance.now() - tableTried > 5000)) return;
    tableHeard = on; tableTried = performance.now(); passiveWanted = outdoorHeard || on;
    if (on) overhear();
  };

  // Overhearing: a signed-in player standing in the main island's public conversation hears its speakers (island
  // players talking outdoors and Ooga Chat's on their clouds) without joining voice. The page opens a receive session by
  // itself, marked `passive` for the room, which lists only that conversation's speakers for it and counts it in nobody's
  // voice; it asks for no microphone and shows as no voice state (`stats.enabled` stays false, `stats.passive` says so).
  // It starts once the bridge says the body is public there and the browser has had a gesture, stays up while the room
  // is live (the room empties its list wherever the body is not public), and gives way to the visitor's own voice:
  // Join voice publishes over it, and a returning listener's session replaces it. Menu → Sound can mute it.
  const disarmPassive = () => {
    if (!passiveArmed) return;
    passiveArmed = false;
    window.removeEventListener("pointerup", firstPassive, true);
    window.removeEventListener("keydown", firstPassive, true);
  };
  function firstPassive(e) {
    if (!e.isTrusted) return;
    disarmPassive();
    overhear();
  }
  const overhear = async () => {
    if (!passiveWanted || passive || passiveOpening || stats.enabled || stats.joining || armed || rejoining || BL.net.state.call || BL.net.state.room !== "live") return;
    const s = support();
    if (!s.secure || !s.webrtc) return;
    if (!(navigator.userActivation && navigator.userActivation.hasBeenActive)) {
      if (passiveArmed) return;
      passiveArmed = true;
      window.addEventListener("pointerup", firstPassive, true);
      window.addEventListener("keydown", firstPassive, true);
      return;
    }
    activate();
    const token = lifecycle;
    passiveOpening = true;
    try {
      const ice = await probe();
      if (token !== lifecycle || ice.blocked || stats.enabled || stats.joining) return;
      await openReceiver(token, true);
      if (token !== lifecycle || stats.enabled || stats.joining) return;
      passive = stats.passive = true; stats.ready = true;
      // The environment's mute silences what is overheard, from the first session on.
      if (!soundWatched) { soundWatched = true; BL.sound.subscribe(() => { if (passive) for (const s of subs.values()) setLevel(s, true); }); }
      window.clearInterval(speakTimer);
      speakTimer = window.setInterval(poll, SPEAK_MS);
      schedule();
    } catch {
      // Unheard, and said nowhere: the next time the body comes outdoors it is tried again.
      if (token === lifecycle && !stats.enabled && !stats.joining) teardown();
    } finally {
      passiveOpening = false;
      if (token === lifecycle) emit();
    }
  };
  // The overheard session ends for a session of the visitor's own: its connection closes and the room forgets it.
  const endPassive = () => {
    lifecycle++; abortRequests();
    teardown();
    passiveOpening = false;
    cleanup = api("leave").catch(() => {});
  };

  const setMuted = (on) => {
    stats.muted = on;
    gate();
    BL.net.setMuted(on);
    emit();
  };

  // Whether this account pressed Join voice here and has not pressed Leave voice since.
  const joinedBefore = () => {
    const me = BL.net.state.me;
    try {
      return !!me && validId(me.id) && localStorage.getItem(JOINED_KEY + me.id) === "1";
    } catch {
      return false;
    }
  };
  const rememberJoined = (on) => {
    const me = BL.net.state.me;
    if (!me || !validId(me.id)) return;
    try {
      if (on) localStorage.setItem(JOINED_KEY + me.id, "1");
      else localStorage.removeItem(JOINED_KEY + me.id);
    } catch {
      // Storage off: the next session starts out of voice.
    }
  };

  const firstPress = (e) => {
    if (e.isTrusted && !(navigator.userActivation && !navigator.userActivation.hasBeenActive)) rejoin();
  };
  const disarm = () => {
    if (!armed) return;
    armed = false;
    window.removeEventListener("pointerup", firstPress, true);
    window.removeEventListener("keydown", firstPress, true);
  };
  const notReturning = () => { disarm(); stats.returning = false; setMuted(false); };
  // The account spoke from Ooga Chat while this page was out of voice (the room's welcome, or its word since): from
  // then on the page does not come back into voice by itself. A dropped connection there reads as not speaking for a
  // moment, and a return in that gap, or on a first press made later, would take the voice it is speaking from. Join
  // voice, the visitor's own press, clears it.
  let spokeElsewhere = false;
  const elsewhere = () => {
    if (BL.net.state.voiceElsewhere && !stats.enabled && !stats.joining) spokeElsewhere = true;
    return spokeElsewhere;
  };
  const rejoin = async () => {
    disarm();
    if (BL.net.state.zone === STUDIO_ZONE) { notReturning(); return; }
    // Armed before the account began speaking from Ooga Chat: the press leaves that voice where it is.
    if (elsewhere()) { notReturning(); overhear(); return; }
    const token = lifecycle;
    BL.net.setMuted(true);
    rejoining = true;
    await listen();
    rejoining = false;
    if (token !== lifecycle) return;
    const unmute = unmuteAsked;
    unmuteAsked = false;
    if (!stats.enabled) notReturning();
    else if (unmute) join();
  };
  const resume = () => {
    // While the account speaks from Ooga Chat on another device, coming back by itself would take that voice away: the
    // visitor is asked instead (voice-handoff.js), and Join voice is their answer.
    // In a hosted chat's voice (chat-call.js) the island's waits until the visitor leaves it, which puts it back.
    if (armed || stats.enabled || stats.joining || BL.net.state.call || BL.net.state.zone === STUDIO_ZONE || elsewhere() || !joinedBefore()) return;
    armed = stats.returning = stats.muted = true;
    window.addEventListener("pointerup", firstPress, true);
    window.addEventListener("keydown", firstPress, true);
    emit();
    if (navigator.userActivation && navigator.userActivation.hasBeenActive) rejoin();
  };

  // Joining the island's voice hangs up a hosted chat's (chat-call.js): one voice at a time, the visitor's choice. A host
  // leaves only by handing the chat to a co-host or ending it (chat-hosts.js), so for them the island's voice waits.
  const join = () => {
    if (BL.net.state.call && BL.chatCall && BL.chatCall.room?.you?.rank === "host") {
      if (BL.hud && BL.hud.toast) BL.hud.toast("You're hosting a chat · hand it to a co-host or end it to join island voice");
      return Promise.resolve();
    }
    if (BL.net.state.call && BL.chatCall) BL.chatCall.leave();
    spokeElsewhere = false; endRecovery(); return enable().then(() => { if (stats.publishing) rememberJoined(true); });
  };

  // The footer's button: join, then mute and unmute. An Unmute while a returning visitor connects waits for that.
  const toggle = () => {
    // While a speaker's voice is coming back the button is still their mute: it sets how they land.
    if (recover && recover.wanted) { recover.muted = stats.muted = !recover.muted; recover.at = Date.now(); gate(); emit(); return; }
    // The Studio room decides who may speak. Show its sound and seat
    // choices before asking for a device or trying to publish.
    if (!stats.publishing && BL.net.state.zone === STUDIO_ZONE) { BL.studioSession?.openAudio(); return; }
    if (armed) rejoin();
    if (rejoining) unmuteAsked = true;
    else if (!stats.publishing) join();
    else setMuted(!stats.muted);
  };

  // Leave voice, the visitor's own choice: unlike every other stop, the next session starts out of voice.
  const leave = () => {
    rememberJoined(false);
    if (BL.net.state.zone === STUDIO_ZONE && BL.studioSession?.leaveAudio()) return;
    stop();
  };

  // Leaving voice for good (Leave voice, sign-out, another tab took over): the microphone is released too.
  const stop = () => {
    lifecycle++; micGeneration++; abortRequests(); microphoneWanted = stats.micWanted = false;
    disarm(); rejoining = unmuteAsked = stats.returning = false; relayKept = null;
    endRecovery();
    const was = up() || stats.joining || !!pubPc || !!subPc;
    disarmPassive();
    stats.joining = false; teardown();
    releaseInput(); stats.preflight = false; stats.preflightPending = false; stats.micLevel = 0;
    if (stats.permission === "requesting") stats.permission = "unknown";
    if (audio) audio.close().catch(() => {});
    audio = null; filterModule = null;
    cueOsc = cueGain = null;
    stats.muted = stats.alone = stats.held = false; stats.micError = "";
    BL.net.setMuted(false);
    desired = [];
    listenerCount = null;
    wantedGen.clear();
    if (was) cleanup = api("leave").catch(() => {});
    emit();
    // Out of voice by choice, and still standing in the public conversation: it is overheard again.
    overhear();
  };

  // Revocation releases hardware while keeping receive-only audio available.
  const dropMic = () => {
    if (recover) recover.wanted = false;
    micGeneration++; microphoneWanted = stats.micWanted = false; stats.joining = false;
    if (!stats.enabled) clearRelay();
    releaseInput(); stats.preflight = false; stats.preflightPending = false; stats.micLevel = 0;
    if (stats.permission === "requesting") stats.permission = "unknown";
    if (pubPc) pubPc.close();
    pubPc = null; stats.publishing = false; stats.speaking = false; stats.alone = stats.held = false;
    stats.muted = true; BL.net.setMuted(true);
    cleanup = api("unpublish").catch(() => {});
    emit();
  };
  // Coming back (`recover`). A loss that was not the visitor's choice (a network change, a dropped socket, a connection
  // that failed) never ends their voice by itself: what they had is kept here from the moment of the loss, `wanted` a
  // microphone and `muted`, until voice is up again as it was. The microphone stays captured meanwhile, so coming back
  // asks the browser for nothing. While the room's socket is down nothing is tried, since every call would be refused:
  // the room's welcome brings it back (`restart(true)`). While it is live a try that fails is made again after
  // RECOVER_WAIT_MS, RECOVER_TRIES in a row at most, counted afresh from each welcome. How a speaker lands follows how
  // long it took: within RETURN_MS of the loss as they were, the microphone open if it was open; later, muted; and with
  // the microphone given up after MIC_HOLD_MS (or one the browser will not hand back), a returning listener, whose
  // Unmute opens it (`stats.returning`). `stats.reconnecting` says so meanwhile. Leave voice and `stop` end it.
  let recover = null, recoverTimer = 0, micHoldTimer = 0;
  // A planned crossing that needs a fresh join can gather candidates during
  // admission. No tracks, offers or Room requests until the new welcome.
  const discardPeers = r => {
    window.clearTimeout(r.timer);
    r.pub?.close();
    r.sub?.close();
    r.pub = r.sub = null;
  };
  const preparePeers = r => {
    r.travel = true;
    desired = [];
    wantedGen.clear();
    listenerCount = null;
    r.config = BL.net.state.voiceTurn ? relayKept?.config : ICE;
    if (!r.config || r.config !== ICE && relayKept.until <= Date.now() + 120000) return;
    r.bare = bare;
    const options = { ...shaped(r.config), iceCandidatePoolSize: 1 };
    try {
      if (r.wanted) r.pub = new RTCPeerConnection(options);
      r.sub = new RTCPeerConnection(options);
      r.timer = window.setTimeout(() => discardPeers(r), 6000);
    } catch { discardPeers(r); }
  };
  const takePeer = (kind, config) => {
    const r = recover;
    if (!r?.[kind] || r.config !== config || r.bare !== bare) return new RTCPeerConnection(shaped(config));
    const pc = r[kind];
    r[kind] = null;
    return pc;
  };
  const endRecovery = () => {
    if (recover) discardPeers(recover);
    window.clearTimeout(recoverTimer); window.clearTimeout(micHoldTimer);
    recoverTimer = micHoldTimer = 0; recover = null; stats.reconnecting = false;
  };
  // The held microphone is let go: the visitor comes back hearing, and opens it again themselves.
  const unhold = () => {
    micHoldTimer = 0;
    if (!recover || stats.publishing || stats.joining) return;
    recover.wanted = false; recover.returning = true;
    micGeneration++; microphoneWanted = stats.micWanted = false;
    releaseInput(); stats.micLevel = 0;
    emit();
  };
  // Every try has failed: out of voice, saying so, and back as a returning listener if the room still lets them in.
  const giveUp = (token) => {
    const wanted = recover.wanted;
    endRecovery();
    if (wanted) dropMic();
    teardown();
    stats.error = "voice connection unavailable";
    cleanup = api("leave", null, token).catch(() => {});
    emit();
    resume();
  };
  const attempt = async (token) => {
    const r = recover;
    const speaker = r.wanted;
    if (speaker) {
      microphoneWanted = stats.micWanted = true;
      stats.muted = r.muted || Date.now() - r.at > RETURN_MS;
      await enable(true, true);
    } else {
      if (r.returning) { stats.returning = stats.muted = true; BL.net.setMuted(true); }
      await listen();
    }
    if (token !== lifecycle || recover !== r) return;
    if (stats.enabled && (!r.wanted || stats.publishing)) { endRecovery(); emit(); return; }
    // The microphone itself is the trouble (taken away, or no longer allowed): back hearing, as a returning listener.
    if (speaker && !r.wanted) {
      r.returning = true;
      if (BL.net.state.zone !== STUDIO_ZONE) stats.micError = "";
    }
    else if (++r.tries >= RECOVER_TRIES) { giveUp(token); return; }
    stats.reconnecting = true; emit();
    recoverTimer = window.setTimeout(async () => {
      recoverTimer = 0;
      // Without the room nothing can be asked: its welcome starts this again.
      if (token !== lifecycle || recover !== r || BL.net.state.room !== "live") return;
      cleanup = api("leave", null, token).catch(() => {});
      await cleanup;
      if (token === lifecycle && recover === r) attempt(token);
    }, RECOVER_WAIT_MS[Math.min(r.tries, RECOVER_WAIT_MS.length) - 1] || 0);
  };
  // `welcomed`: the room has just let this page in, which puts a visitor out of voice back in if they were.
  const restart = async (welcomed = false, preparedRelay = null) => {
    const why = dropWhy;
    dropWhy = "";
    // The account began speaking from Ooga Chat while this page was away: that voice stands, and this page's waits for
    // the visitor's word (voice-handoff.js), as a page out of voice does.
    if (welcomed && BL.net.state.voiceElsewhere && (stats.enabled || recover)) { stop(); elsewhere(); stats.yielded++; emit(); return; }
    // A join or a listen under way is in voice too, once it may have asked the room for anything (a join captures the
    // microphone before its first call): its sessions may be the old connection's, which a new room record no longer
    // holds, so it goes on through the recovery rather than finishing as a publication nobody can pull.
    const underway = stats.joining && (!microphoneWanted || !!mic);
    if (!stats.enabled && !recover && !underway) {
      // An overheard session that dropped, or belonged to the connection before this one, is opened afresh.
      if (passive || passiveOpening) { lifecycle++; abortRequests(); teardown(); passiveOpening = false; emit(); }
      if (welcomed) resume();
      overhear();
      return;
    }
    // A welcome during a recovery is the same loss: what was kept at its start stands, and the tries start afresh.
    if (!recover) recover = { wanted: microphoneWanted, muted: stats.muted, returning: false, at: Date.now(), tries: 0 };
    else if (welcomed) recover.tries = 0;
    const r = recover;
    window.clearTimeout(recoverTimer); recoverTimer = 0;
    const token = ++lifecycle; micGeneration++; abortRequests();
    teardown(); stats.joining = false; stats.reconnecting = true;
    if (!welcomed && BL.net.state.changingZone && !r.travel) preparePeers(r);
    if (!micHoldTimer && r.wanted) micHoldTimer = window.setTimeout(unhold, MIC_HOLD_MS);
    if (preparedRelay) {
      relayConfig = preparedRelay.config; relayRequest = Promise.resolve(relayConfig);
      relayProbe = { token, sample: preparedRelay.sample }; scheduleRelay(token, preparedRelay.ttl);
    }
    emit();
    // The room's socket is down, and its sessions went with it: nothing to ask until its welcome comes here again.
    if (BL.net.state.room !== "live") return;
    // A new socket's room record holds no session of this page's; any other restart lets go of them first.
    if (!welcomed) {
      cleanup = api("leave", why ? { why } : null, token).catch(() => {});
      await cleanup;
      if (token !== lifecycle || recover !== r) return;
    }
    await attempt(token);
  };

  // The room held this page's record over a lost socket and handed it back (net.js `resume`): its sessions are still the
  // room's and every listener still pulls this microphone. Voice whose connections all stayed up stays as it is, the
  // room's next list applied as any other; anything else comes back as after any welcome.
  // Keep only existing reciprocal voices while admission changes Rooms. A
  // delayed welcome must not leave either peer connection open indefinitely.
  let crossingTimer = 0;
  const crossing = linked => {
    if (!BL.net.state.voiceTransfer || BL.net.state.room !== "live" || !stats.enabled || stats.joining || passive || recover || !subPc ||
        requests.size || BL.net.state.voiceElsewhere || crossingTimer) return false;
    const keep = id => linked.has(id) && !BL.bedroomSession?.paused(id);
    // A linked partner who only listens contributes to the Room's listener
    // count but has no publication in desired. Drop unrelated floor ears.
    let listening = false;
    if (listenerCount > desired.length) for (const id of linked) {
      if (!keep(id) || wantedGen.has(id)) continue;
      const peer = BL.net.remotes.get(id), audio = BL.net.state.siteRoster?.rows?.get(id)?.audio;
      if (peer ? peer.voice && !peer.call : (audio & 10) === 2) { listening = true; break; }
    }
    desired = desired.filter(keep);
    for (const id of wantedGen.keys()) if (!keep(id)) wantedGen.delete(id);
    for (const [id, s] of subs) if (!keep(id)) hear(s, false);
    listenerCount = listening ? desired.length + 1 : null;
    gate();
    crossingTimer = window.setTimeout(() => restart(), 6000);
    return true;
  };

  // `held`: the room still has this account in voice. Turned off on the way here, the page's `leave` went to the room
  // it left, so this one is told too, or everyone goes on seeing a speaker nobody can hear.
  const resumed = (mids, publishing, held) => {
    const crossing = !!crossingTimer;
    window.clearTimeout(crossingTimer);
    crossingTimer = 0;
    const still = (pc) => !pc || pc.connectionState === "connected";
    // A speaker with only listen-only partners has never negotiated a receiver.
    const idle = subPc?.connectionState === "new" && !subPc.remoteDescription && !subs.size;
    if (!up() || recover || stats.joining || passiveOpening || BL.net.state.voiceElsewhere ||
        !subPc || (!idle && !still(subPc)) || !still(pubPc) || stats.publishing && publishing === false) {
      if (held && !up() && !recover && !stats.joining && !passiveOpening) cleanup = api("leave").catch(() => {});
      restart(true);
      return;
    }
    if (!crossing) return;
    // The source closed floor tracks, and can have dropped a link that
    // looked live at departure. A speaker arriving alongside us can still
    // have the same generation. Let the new list pull a fresh track.
    const kept = Array.isArray(mids) ? new Set(mids) : null;
    for (const [id, s] of subs) if (kept ? !kept.has(s.mid) : !wantedGen.has(id)) {
      s.gen = null;
      hear(s, false);
    }
  };

  // Whom the room wants heard, and each one's publication count (`gens`; none from an older room).
  const setPeers = (ids, gens = null, listeners = null, allowSuppression = false, wide = false, resetReceiver = false) => {
    syncPreferences();
    suppress = allowSuppression === true && !!preferenceOwner && !suppressionFailed;
    if (!suppress && !nearestWanted() && demandTimer) clearDemandTimers();
    desired = ids.slice();
    // Only a Room advertising wide voice can exceed the ordinary audience
    // bound. An invalid count must never hold a lone microphone open.
    const limit = wide === true ? LISTENERS_MAX : 1024;
    listenerCount = Number.isSafeInteger(listeners) && listeners >= 0 && listeners <= limit ? listeners : null;
    wantedGen.clear();
    for (let i = 0; i < ids.length; i++) wantedGen.set(ids[i], gens ? gens[i] : 0);
    chooseNearest();
    for (const [id, s] of subs) hear(s, heard(id));
    const was = stats.alone;
    gate();
    if (stats.alone !== was) emit();
    schedule(resetReceiver);
  };

  // One fast rebuild, then slower retries. A lost pull can leave an
  // unanswered offer even on the replacement. An empty peer list from
  // the Room must not cancel the rebuild when that offer expires.
  let retried = false, rebuilding = false, retryTimer = 0, pendingSync = null;
  const lostReceiver = new Error("voice receiver out of sync");
  const receiverFull = new Error("voice receiver full"), receiverBusy = new Error("voice service busy");
  // The edge takes 120 voice requests a minute from an account, and each change around a listener costs up
  // to three. Past PASS_FREE of them in a minute, passes keep a gap and the next one takes every change since.
  // The gap grows with each further request, so a place that is only a little busy hardly waits.
  // A receiver just rebuilt takes its voices at once, since nobody is heard until then.
  const PASS_FREE = 30, PASS_STEP_MS = 50, PASS_GAP_MS = 2500, asked = [];
  let openedAt = null;
  const paced = run => {
    const last = asked.at(-1), wait = asked.length < PASS_FREE || last === openedAt ? 0 :
      last + Math.min(PASS_GAP_MS, (asked.length - PASS_FREE) * PASS_STEP_MS) - performance.now();
    return wait > 0 ? new Promise(resolve => { window.setTimeout(resolve, wait); }).then(run) : run();
  };
  const schedule = (reset = false) => {
    const token = lifecycle;
    // A queued pass reads the latest list. While negotiating, one successor
    // is enough even if every publication changes before the next answer.
    if (pendingSync?.token === token) {
      if (reset) pendingSync.reset = true;
      return;
    }
    const pass = pendingSync = { token, reset };
    queue = queue.then(() => paced(() => {
      if (pendingSync === pass) pendingSync = null;
      current(token);
      if (rebuilding) return;
      if (pass.reset && up()) throw lostReceiver;
      return apply(token);
    })).then(receiving => {
      if (token !== lifecycle || rebuilding) return;
      // An empty update can predate the new receiver's first real plan.
      if (receiving) retried = false;
      if (!stats.error || stats.blocked) return;
      stats.error = ""; emit();
    }, error => {
      if (token !== lifecycle || !up() || rebuilding) return;
      const refused = error === receiverFull || error === receiverBusy;
      if (refused) {
        // Refused before the Room did anything. The tracks already
        // playing stay valid, even if this is the first failure.
        stats.peers = subs.size;
        if (!passive) stats.error = error.message;
        emit();
      } else if (retried && !passive) { stats.error = "voice unavailable"; emit(); }
      if (!refused && (!retried || error === lostReceiver)) {
        const delay = retried ? SLOW_RETRY_MS : RETRY_MS;
        retried = rebuilding = true;
        window.clearTimeout(retryTimer);
        retryTimer = window.setTimeout(() => {
          if (token !== lifecycle || !up()) return;
          pendingSync = null;
          // A pass may still wait for its gap ahead of this step, and has to leave the lost receiver alone.
          queue = queue.then(() => { rebuilding = false; return openReceiver(token, passive); }).then(() => { openedAt = asked.at(-1); }, () => {});
          schedule();
        }, delay);
        return;
      }
      // Whoever is still wanted goes on being tried, slowly, rather than waiting on the room's next change.
      window.clearTimeout(retryTimer);
      retryTimer = window.setTimeout(() => { if (token === lifecycle && up()) schedule(); }, SLOW_RETRY_MS);
    });
  };

  // Close whom the room no longer wants heard, and anyone whose microphone was published again; pull whom it
  // newly wants; renegotiate when the SFU asks. A wanted voice the pull did not deliver fails the change, so
  // it is retried rather than left silent.
  // Keep eligibility and microphone gating independent of delivery. A remote mute, range,
  // silence, duel or small positive gain must never remove an otherwise eligible speaker.
  const requested = id => {
    if (withheld.has(id)) return false;
    if (!suppress || passive) return true;
    const pref = preferences.get(id);
    return stats.playersLevel > 0 && !pref?.muted && pref?.volume !== 0;
  };
  // The nearest voices only (voice-nearest.js), once the room allows more than `net.state.voiceNearest`. Linked partners,
  // the listener's own table, public speakers and a duel's opponent always play. In the Studio everyone does.
  const NEAREST_MS = 2000, FADED_MS = 1500;
  let withheld = new Set(), chosen = new Set(), nearestAt = 0;
  const nearestWanted = () => BL.net.state.voiceNearest > 0 && BL.net.state.zone !== "dsb-studio" && desired.length > BL.net.state.voiceNearest;
  const alwaysPlays = id => byLink(id) || outdoorSource(id) || duels.partner(id, preferenceOwner) ||
    BL.net.state.pokerVoice != null && !BL.net.state.rail.has(id);
  // Nobody silenced by a wall or a duel takes a place from someone who can be heard. What a visitor sets for themselves
  // (a mute, a volume, the hearing range, the rail) never moves the choice, or the Room could read it from the pulls.
  // Suppression already asks for no muted voice, so there one gives its place up.
  const voiceDistance = id => {
    const s = BL.net.state, rec = BL.net.remotes.get(id), pref = preferences.get(id);
    if (!rec || rec.poseZone !== rec.zone || s.self.zone !== s.zone || suppress && (pref?.muted || pref?.volume === 0) || mutedByDuel(id) || !throughWalls(id)) return Infinity;
    const frame = BL.voiceBlend.sameFrame(rec.zone, s.zone) || BL.zoneMap.sharedFrame(rec.zone, s.zone) || rec.zone === s.blendTo || rec.blendTo === s.zone;
    const d = frame ? BL.zoneMap.distance(s.self, rec, s.localOffset) : Infinity;
    return Number.isFinite(d) ? d : Infinity;
  };
  // Chooses again, and says whether anyone came or went. Whoever goes keeps their track while they fade.
  const chooseNearest = () => {
    if (BL.net.state.room !== "live") return false;
    if (!nearestWanted()) {
      const some = withheld.size > 0;
      chosen = new Set(desired);
      if (some) withheld = new Set();
      return some;
    }
    nearestAt = performance.now() + NEAREST_MS;
    const next = BL.voiceNearest.leaveOut(desired, BL.net.state.voiceNearest, alwaysPlays, voiceDistance, chosen), was = withheld;
    let moved = false;
    withheld = next;
    chosen = new Set(desired.filter(id => !next.has(id)));
    for (const id of desired) if (next.has(id) !== was.has(id)) {
      moved = true;
      const s = subs.get(id);
      if (!s) continue;
      s.warmUntil = next.has(id) && s.el.srcObject ? Math.max(s.warmUntil || 0, performance.now() + FADED_MS) : 0;
      if (s.warmUntil) armDelivery(s.warmUntil);
    }
    return moved;
  };
  // A short mute is a local gain change only. Keep already flowing media
  // warm for five seconds, never across a withdrawal or a new publication.
  // One timer per receiver. A slow restoration disables the optimization for
  // this page and leaves every eligible voice continuously subscribed.
  const restoring = new Map();
  let demandTimer = 0, demandAt = Infinity, suppressionFailed = false;
  const clearDemandTimers = () => {
    if (demandTimer) window.clearTimeout(demandTimer);
    demandTimer = 0;
    demandAt = Infinity;
    restoring.clear();
    for (const s of subs.values()) s.warmUntil = 0;
  };
  const checkDelivery = () => {
    demandTimer = 0;
    demandAt = Infinity;
    const now = performance.now();
    let changed = false;
    for (const [id, at] of restoring) {
      const s = subs.get(id);
      if (!wantedGen.has(id) || !requested(id) || s?.el.srcObject && s.gen === wantedGen.get(id)) restoring.delete(id);
      else if (at > now) armDelivery(at);
      else {
        suppressionFailed = true;
        suppress = false;
        clearDemandTimers();
        schedule();
        return;
      }
    }
    for (const s of subs.values()) if (s.warmUntil) {
      if (s.warmUntil > now) armDelivery(s.warmUntil);
      else { s.warmUntil = 0; changed = true; }
    }
    if (changed) schedule();
  };
  const armDelivery = at => {
    if (at >= demandAt) return;
    if (demandTimer) window.clearTimeout(demandTimer);
    demandAt = at;
    demandTimer = window.setTimeout(checkDelivery, Math.max(1, Math.ceil(at - performance.now())));
  };
  const changedDelivery = id => {
    const s = subs.get(id);
    if (s) s.warmUntil = 0;
    restoring.delete(id);
    if (!requested(id)) {
      if (s?.el.srcObject) armDelivery(s.warmUntil = performance.now() + 5000);
    } else if (!s?.el.srcObject) {
      const at = performance.now() + 750;
      restoring.set(id, at);
      armDelivery(at);
    }
  };
  // Too many requests, or the Room's cleanup backlog. Nothing was opened or closed.
  const turnedAway = error => error?.status === 429 || error?.message === "media cleanup backlog; try later";
  const apply = async (token) => {
    current(token);
    // While the socket is down the Room takes no request, and its welcome brings the list again.
    if (!up() || BL.net.state.room !== "live") return;
    // A retry that could not open a new receive session leaves none, and nothing else would notice: open one or fail the change.
    if (!subPc) { await openReceiver(token, passive); current(token); }
    const pc = subPc;
    const valid = () => { current(token); if (pc !== subPc) throw new Error("receiver replaced"); };
    let transceivers;
    for (const [id, s] of subs) {
      if (wantedGen.has(id) && s.gen === wantedGen.get(id) &&
          (requested(id) || s.warmUntil > performance.now())) continue;
      silence(s);
      transceivers ||= new Map(pc.getTransceivers().map(t => [t.mid, t]));
      const tx = transceivers.get(s.mid);
      try {
        if (tx) tx.stop();
      } catch {
        // Already stopped.
      }
      subsByMid.set(s.mid, null);
      subs.delete(id);
    }
    // A dropped track keeps its MID until the Room has taken the close. If it was turned away, the next pass asks again.
    const mids = [...subsByMid.keys()].filter(mid => !subsByMid.get(mid));
    if (mids.length) reflectBlocked();
    for (let i = 0; i < mids.length; i += 64) {
      const batch = mids.slice(i, i + 64);
      try { await api("close", { mids: batch }, token); }
      catch (error) { valid(); throw turnedAway(error) ? receiverBusy : lostReceiver; }
      valid();
      for (const mid of batch) subsByMid.delete(mid);
    }
    // One offer at a time. Membership changes during negotiation queue another pass, and
    // withdrawals before a later batch must never ask the provider to allocate that track.
    const pending = desired.filter(id => !subs.has(id) && requested(id));
    for (let i = 0; i < pending.length; i += 64) {
      const add = pending.slice(i, i + 64).filter(id => wantedGen.has(id) && !subs.has(id) && requested(id));
      if (!add.length) continue;
      stats.receiveState = pc.connectionState === "connected" ? "connected" : "connecting"; emit();
      const generations = new Map(add.map(id => [id, wantedGen.get(id)]));
      let res;
      try {
        res = await api("pull", { ids: add }, token); valid();
        for (const t of res.tracks) {
          if (t.errorCode || t.id === null) continue;
          if (typeof t.mid !== "string" || subsByMid.has(t.mid) || subs.has(t.id) || !generations.has(t.id)) throw lostReceiver;
          const el = new Audio(), gen = generations.get(t.id);
          const sub = { id: t.id, mid: t.mid, el, meter: null, gain: null, limiter: null, on: false, gen, micMuted: false,
            cloudId: gen < 0 ? "gh:" + t.id : null, near: nearness(t.id), inRange: withinRange(t.id) };
          setLevel(sub);
          el.autoplay = true;
          el.muted = true;
          hear(sub, heard(t.id) && gen === wantedGen.get(t.id));
          subs.set(t.id, sub);
          subsByMid.set(t.mid, sub);
        }
        if (res.requiresImmediateRenegotiation) {
          if (!res.sessionDescription) throw lostReceiver;
          await pc.setRemoteDescription(res.sessionDescription); valid();
          const answer = await pc.createAnswer(); valid();
          await pc.setLocalDescription(answer); valid();
          await gathered(pc, relayConfig !== ICE); valid();
          await api("renegotiate", { sdp: pc.localDescription.sdp, ...(res.offer ? { offer: res.offer } : {}) }, token); valid();
        }
      } catch (error) {
        valid();
        if (!res && (error?.message === "close old subscriptions first" || error?.message === "too many subscriptions")) throw receiverFull;
        if (!res && turnedAway(error)) throw receiverBusy;
        throw lostReceiver;
      }
      // Against the list as it stands now: someone who left or published again while this pull was out is no failure, and must not cost
      // the listener every other voice. The list that said so has queued the next pass. Nor is a speaker the room has just
      // refused (`refused`): the room's next list leaves them out, and names them again once it may ask again.
      for (const id of add) if (!subs.has(id) && !res.refused?.includes(id) && wantedGen.get(id) === generations.get(id) && requested(id)) throw new Error("voice pull incomplete");
    }
    if (!subs.size && pc.connectionState === "new") stats.receiveState = "idle";
    if (stats.peers !== subs.size || mids.length) {
      stats.peers = subs.size;
      emit();
    }
    return subs.size > 0;
  };

  // Whether a voice this page receives is speaking now; false for anyone not received.
  const speaking = (id) => {
    const s = subs.get(id);
    return !!(s && s.meter && s.meter.speaking);
  };
  // Its shown level, 0 to 1 (native-icons.js `shapeLevel`), and the visitor's own while they speak.
  const level = (id) => { const s = subs.get(id); return s && s.meter ? s.meter.level : 0; };
  const ownLevel = () => micMeter && stats.speaking ? micMeter.level : 0;
  const subscribeLevels = (fn) => { levelSubs.add(fn); return () => levelSubs.delete(fn); };

  // Preferences are available before joining voice: no context, microphone or network operation is needed.
  const setPreference = (player, muted, volume) => {
    syncPreferences();
    const id = playerId(player);
    if (!preferenceOwner || !id || id === preferenceOwner) return;
    const previous = preferences.get(id), nextMuted = muted ?? previous?.muted ?? false, nextVolume = volume ?? previous?.volume ?? 1;
    if (nextMuted === (previous?.muted ?? false) && nextVolume === (previous?.volume ?? 1)) return;
    const before = requested(id);
    if (!nextMuted && nextVolume === 1) preferences.delete(id);
    else {
      if (!previous && preferences.size >= PREF_MAX) return;
      preferences.set(id, { muted: nextMuted, volume: nextVolume });
    }
    savePreferences();
    const sub = subs.get(id);
    if (sub) { hear(sub, heard(id)); setLevel(sub, nextVolume === 0); }
    if (up() && wantedGen.has(id) && before !== requested(id)) {
      changedDelivery(id);
      schedule();
    }
    emit();
  };
  const muteLocal = (player, on) => setPreference(player, !!on, null);
  const mutedLocally = (player) => { syncPreferences(); return !!preferences.get(playerId(player))?.muted; };
  const setVolume = (player, value) => {
    const volume = Number(value);
    if (Number.isFinite(volume)) setPreference(player, null, Math.max(0, Math.min(VOLUME_MAX, volume)));
  };
  const volumeOf = (player) => { syncPreferences(); return localVolume(playerId(player)); };
  const mutedByDuel = (player) => stats.muteDuels && duels.muted(playerId(player), preferenceOwner);
  const refreshDuels = () => {
    for (const [id, s] of subs) hear(s, heard(id));
    emit();
  };
  const duel = (msg) => { if (duels.apply(msg)) refreshDuels(); };
  const setMuteDuels = (on) => {
    syncPreferences();
    if (!preferenceOwner || stats.muteDuels === !!on) return;
    stats.muteDuels = !!on;
    try { localStorage.setItem(PREF_KEY + preferenceOwner + ".duels", String(stats.muteDuels)); } catch { /* This visit only. */ }
    refreshDuels();
  };

  const subscribe = (fn) => {
    subscribers.add(fn);
    return () => subscribers.delete(fn);
  };

  const unsubscribeAccount = BL.net.subscribe(() => { elsewhere(); syncPreferences(); });
  const unsubscribeRoster = BL.net.subscribeRoster(refreshMics);
  const unsubscribeClouds = BL.net.subscribeClouds(refreshMics);
  syncPreferences();

  const dispose = () => {
    unsubscribeAccount();
    unsubscribeRoster();
    unsubscribeClouds();
    duels.clear();
    stop();
    subscribers.clear();
  };

  // For the feed panel and debugging: whom the room wants heard, whom this page pulled, both connections, where voices play
  // and the context's state.
  const inspect = () => ({ desired: desired.slice(), pulled: [...subs.keys()], publish: pubPc ? pubPc.connectionState : "none", receive: subPc ? subPc.connectionState : "none",
    playback: GAIN_PLAY ? "gain" : "element", context: audio ? audio.state : "none", relay: relayConfig !== ICE, bare,
    relayRenewals: relayRenewals.map(sample => ({ ...sample })) });

  BL.voice = { crossing, overhearTable, support, probe, ICE_BLOCKED, warnLeaving, hangUp, preflight, cancelPreflight, devices, selectDevice, microphone, setReceiveLevel, setPlayersLevel, enable, listen, dropMic, setMuted, toggle, leave, restart, resumed, stop, setPeers, setOutdoor, subscribe, dispose, inspect, speaking, level, ownLevel, subscribeLevels, inEarshot, muteLocal, mutedLocally, setVolume, volumeOf, VOLUME_MAX, duel, setMuteDuels, mutedByDuel, setRadius, setRail, setKeyFilter, falloff, fades: ELEMENT_VOLUME || GAIN_PLAY, RADIUS_MIN, RADIUS_MAX, stats };
})();
