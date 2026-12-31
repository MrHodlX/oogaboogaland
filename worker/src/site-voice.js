// Private Room-to-Room microphone resolution. The roster never sees media references. Public
// listeners outdoors and in the lands the homes link share their place's sound, as in one Room. Other eligible pairs
// require the island's mutual link.
import { inVoice, placesOverlap, voiceLinked, voicePlaces } from "./protocol.js";
import { linkedZone } from "./linked-zones.js";
import { accountRoom, splitIsland } from "./socket-home.js";
import { STUDIO_ZONE, studioCanSpeak, studioHostAllowed } from "./studio-policy.js";

const publicPlayer = p => p && !p.held && !p.travel && !p.suite && !p.suiteEntry && !p.roomLock;
const bounded = async call => {
  let timer;
  try {
    const reply = Promise.resolve(call).then(value => {
      value?.[Symbol.dispose]?.();
      return value;
    });
    return await Promise.race([reply, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error("Voice grant unavailable")), 2000);
    })]);
  } finally { clearTimeout(timer); }
};

export function siteVoice(room) {
  const name = room.ctx.id.name;
  // Where a player is heard by others standing there, or "" for one heard by link alone.
  const at = p => p.body && !p.call && !p.voice.passive && linkedZone(p.zone, room.env) ? voicePlaces(p) : "";
  // A paused account's links carry nothing either way (bedroom-privacy.js). A place's own sound stays public.
  // `here` is `at(p)`, for a caller that tries many speakers.
  const hears = (p, q, links, here = at(p)) => !p.call && (placesOverlap(here, q.at) ||
    !p.linksPaused && !q.paused && voiceLinked(links, p.id, q.id));
  const remote = key => room.env.ROOM.getByName(key);
  const island = () => name === "island" ? room : remote("island");
  const routes = () => room.roster.voices();
  const seated = p => !room.socketHome || p.seat?.until > Date.now() && p.seat.source === name;
  const local = p => publicPlayer(p) && seated(p) && routes().get(p.id)?.source === name;
  const sourceGen = p => {
    if (!p.voice.pub || !p.voice.track || p.call) return 0;
    if (p.zone === STUDIO_ZONE && (!studioCanSpeak(room.studio, p) ||
        !studioHostAllowed(room.env, room.studio.hostId))) return 0;
    return p.voice.gen;
  };
  let timer, refreshing, ready = name === "island";
  const audible = () => ready ? room.audibleLinks || room.links : null;
  const subscriptions = new WeakMap();

  // A floor switch moves the speaker's publication too. The listener
  // staying behind already has that track. Keep only that exact MID in
  // announcements while the two Rooms exchange ownership. This never
  // supplies a publication to a pull or authorizes a new listener.
  const otherFloor = name === "emberden-casino" ? "emberden-aquarium" :
    name === "emberden-aquarium" ? "emberden-casino" : null;
  const moving = new Map();
  function forgetMove(id, revoke = false) {
    const move = moving.get(id);
    if (!move) return;
    clearTimeout(move.timer);
    moving.delete(id);
    if (revoke) changed();
  }
  function holdSpeaker(p, destination = otherFloor, transfer) {
    if (otherFloor && p.voice.carry && !p.voice.passive && !p.suite && !p.suiteEntry && !p.roomLock &&
        !p.linksPaused && !p.call && seated(p))
      beginMove(p.id, name, destination, transfer);
  }
  // A close with "travel" can reach the directory before the new socket
  // reaches the other floor. Only the other floor needs the deadline. It
  // must still match this generation against its own live subscription.
  function liftNotice(p) {
    const move = moving.get(p.id);
    if (move?.held === p && p.held && !p.linksPaused && seated(p) && ready &&
        move.until > Date.now() && move.gen === sourceGen(p))
      return { id: p.id, from: name, to: move.to, gen: move.gen, until: move.until };
  }
  function beforeDeparture(notice) {
    if (notice.to === name && notice.from === otherFloor && notice.until > Date.now() &&
        routes().get(notice.id)?.gen === notice.gen)
      beginMove(notice.id, otherFloor, name, null, notice.until);
  }
  function beginMove(id, from, to, transfer, until = transfer?.until ?? Date.now() + 6000) {
    if (!otherFloor || !ready || room.env.VOICE_TRANSFER !== "1" ||
        !(from === name && to === otherFloor || from === otherFloor && to === name)) return;
    const route = routes().get(id);
    if (from !== name && (route?.source !== from || route.paused)) return;
    const held = from === name && !transfer ? room.players.get(id) : null;
    const gen = from === name ? sourceGen(room.players.get(id)) : route.gen;
    if (moving.size >= room.capacity || from !== name && moving.has(id)) return;
    const listeners = new Map(), hearing = new Map();
    for (const other of room.links.get(id) || []) {
      const p = room.players.get(other);
      if (!local(p) || !p.voice.sub || p.voice.passive || p.linksPaused || p.call || !voiceLinked(room.audibleLinks || room.links, p.id, id)) continue;
      // A listen-only traveller has no microphone in the peer list. Keep
      // counting the existing listener so the other mic doesn't gate off.
      if (!gen) {
        const receiving = held ? Object.values(held.voice.mids).includes(other) :
          transfer ? transfer.keep.some(row => row.id === other && row.gen === sourceGen(p)) : route.listener;
        if (receiving && sourceGen(p)) hearing.set(p, sourceGen(p));
        continue;
      }
      for (const [mid, speaker] of Object.entries(p.voice.mids || {})) {
        if (speaker !== id) continue;
        const saved = subscriptions.get(p)?.get(mid);
        if (from === name ? saved : saved?.source !== from || saved.gen !== gen || saved.id !== id) continue;
        listeners.set(p, { sub: p.voice.sub, mid });
        break;
      }
    }
    if (!listeners.size && !hearing.size && !held) return;
    forgetMove(id);
    const move = { from, to, gen, listeners, hearing, held, transfer, until };
    moving.set(id, move);
    move.timer = setTimeout(() => forgetMove(id, true), Math.max(0, move.until - Date.now()));
  }
  // The old socket can close before releaseDeparture reserves the sessions.
  // Preserve the traveller's existing linked tracks too, including when
  // the traveller is listen-only. A held seat cannot make new pulls.
  function heldTrack(p, id, mid) {
    const move = moving.get(p.id);
    if (!ready || move?.held !== p || move.until <= Date.now() || !seated(p) || p.call || !p.voice.carry ||
        !voiceLinked(room.audibleLinks || room.links, p.id, id)) return false;
    const q = room.players.get(id), saved = subscriptions.get(p)?.get(mid);
    if (q) return !saved && local(q) && !!sourceGen(q);
    const route = routes().get(id);
    return !!route?.gen && !route.paused && saved?.id === id && saved.gen === route.gen && saved.source === route.source;
  }
  function continuing(p, id, mid) {
    if (p.held) return heldTrack(p, id, mid);
    const move = moving.get(id), held = move?.listeners.get(p);
    if (!held) return false;
    const q = room.players.get(id), route = routes().get(id);
    const receiver = room.players.get(p.id) === p && local(p) && !p.voice.passive && !p.call &&
      p.voice.sub === held.sub && p.voice.mids[held.mid] === id;
    const speaker = move.held ? move.held === q && q.held && seated(q) && sourceGen(q) === move.gen :
      !q || move.to === name && publicPlayer(q) && seated(q) && !q.call && !q.stageActive &&
      (!q.voice.track || sourceGen(q) === move.gen);
    const same = !route || !route.paused && (route.source === move.from || route.source === move.to) &&
      (!route.gen || route.gen === move.gen);
    if (ready && move.until > Date.now() && receiver && speaker && same &&
        voiceLinked(room.audibleLinks || room.links, p.id, id))
      return mid === undefined || held.mid === mid;
    move.listeners.delete(p);
    return false;
  }
  function finishMove(id, incoming = true) {
    const move = moving.get(id);
    if (!move || incoming !== (move.to === name)) return;
    const q = room.players.get(id), route = routes().get(id);
    const adopted = move.to === name ? q?.voiceTransferred && sourceGen(q) === move.gen :
      move.transfer?.finished && route?.source === move.to && route.gen === move.gen;
    if (adopted) for (const [p, { mid }] of move.listeners) {
      if (!continuing(p, id, mid)) continue;
      if (move.to === name) subscriptions.get(p)?.delete(mid);
      else {
        const saved = subscriptions.get(p) || new Map();
        saved.set(mid, { id, gen: move.gen, source: move.to });
        subscriptions.set(p, saved);
      }
    }
    forgetMove(id, incoming && !adopted);
  }
  function keepPlaying(p, peers) {
    if (!moving.size) return;
    for (const [id, move] of moving) if (move.listeners.has(p) && !peers.includes(id) && continuing(p, id)) peers.push(id);
  }
  const movingGen = id => moving.get(id)?.gen || 0;

  // Admission precedes welcome, which normally requests the first roster.
  // A carried link needs both the listener's new route and this Room's link
  // snapshot before its first voice plan. Share the normal batched refresh.
  const arrivals = new Map();
  function prepareTransfer(p) {
    if (ready && local(p)) return true;
    if (arrivals.has(p) || arrivals.size >= room.capacity) return false;
    return new Promise(resolve => {
      const timer = setTimeout(() => finish(false), 1200);
      function finish(ok) {
        clearTimeout(timer);
        arrivals.delete(p);
        resolve(ok);
      }
      arrivals.set(p, finish);
      room.roster.changed();
    });
  }
  function admitTransfers() {
    for (const [p, finish] of arrivals) if (local(p)) finish(true);
  }

  // Speakers whose own Room has just refused a listener that this Room still pairs them with, because the directory is
  // late with one of the two. Off the listener's list, the refusal costs only that voice, never the page's whole
  // receiver. For a moment alone: the refusal may itself have come of a late row that is about to be put right.
  // A Room that did not answer at all is left longer: each try holds up the listener's other voices.
  const REFUSED_MS = 2000, SILENT_MS = 8000, refused = new WeakMap();
  function turnAway(p, turned, wait = REFUSED_MS) {
    const held = refused.get(p) || new Map();
    refused.set(p, held);
    for (const [id, route] of turned) held.set(id, route);
    setTimeout(() => {
      for (const [id, route] of turned) if (held.get(id) === route) held.delete(id);
      if (room.players.get(p.id) === p) room.updateVoice();
    }, wait);
    room.updateVoice();
  }
  const turnedAway = (p, id) => {
    const route = refused.get(p)?.get(id);
    return !!route && route === routes().get(id);
  };

  // MID -> account alone cannot distinguish two consecutive publications from
  // that account. Keep only the current allocations' owner and generation in RAM.
  function allocated(p, kept, remote) {
    const saved = subscriptions.get(p) || new Map();
    for (const mid of saved.keys()) if (!Object.hasOwn(p.voice.mids, mid)) saved.delete(mid);
    for (const track of kept) {
      if (track.errorCode || typeof track.mid !== "string") continue;
      const row = remote?.get(track.id);
      if (row) saved.set(track.mid, { id: track.id, gen: row.gen, source: routes().get(track.id)?.source });
      else saved.delete(track.mid);
    }
    subscriptions.set(p, saved);
  }

  function retireReplaced(p) {
    const saved = subscriptions.get(p), v = p.voice, closed = [];
    for (const [mid, id] of Object.entries(v.mids || {})) {
      const row = saved?.get(mid), route = routes().get(id);
      if (continuing(p, id, mid)) continue;
      if (!row && !room.voiceSource(id)?.remote) continue;
      if (row && row.id === id && row.gen === route?.gen && row.source === route.source &&
          room.voiceSource(id)?.remote) continue;
      // A cold Room no longer has the proof. Rebuild the subscription through
      // normal authorization even if the account appears unchanged to the page.
      saved?.delete(mid);
      closed.push(mid);
      delete v.mids[mid];
      const counts = v.reopened ||= {};
      counts[id] = (counts[id] || 0) + 1;
    }
    if (!closed.length) return;
    p.sent = null;
    room.receiverChanged?.(p);
    room.saveAttachment(p);
    room.background(room.queueClose(v.sub, closed));
  }

  // Lost revocation notifications must not leave an established remote subscription open.
  // Recheck only Rooms with outstanding subscriptions. Sender validation includes generation.
  function arm() {
    if (timer || !room.players.size || !routes().size) return;
    timer = setTimeout(() => {
      timer = null;
      room.background(verifyOpen());
    }, 5000);
  }
  async function verifyOpen() {
    // At most one liveness request per source Room, shared by all local listeners.
    const groups = new Map(), live = new Map(), checked = new Set();
    for (const p of room.players.values()) {
      for (const id of Object.values(p.voice.mids || {})) {
        const route = routes().get(id);
        if (!route?.gen || route.source === name || room.players.has(id)) continue;
        if (!groups.has(route.source)) groups.set(route.source, new Set());
        groups.get(route.source).add(id);
      }
    }
    if (!groups.size) return;
    const jobs = [...groups].map(async ([source, ids]) => {
      const versions = await bounded(remote(source).siteVersions(name));
      for (const row of versions) if (ids.has(row.id)) live.set(row.id, row);
      checked.add(source);
    });
    await Promise.allSettled([...jobs, refresh(true)]);
    let changed = false;
    for (const p of room.players.values()) {
      const v = p.voice, closed = [];
      for (const [mid, id] of Object.entries(v.mids || {})) {
        const route = routes().get(id), verified = live.get(id);
        if (!groups.get(route?.source)?.has(id) || room.players.has(id)) continue;
        if (verified?.lift) beforeDeparture(verified.lift);
        else if (verified && route.gen === verified.gen && hears(p, verified, audible())) continue;
        if ((!verified || verified.lift) && checked.has(route.source) && moving.get(id)?.from === route.source &&
            continuing(p, id, mid)) continue;
        closed.push(mid);
        const counts = v.reopened ||= {};
        counts[id] = (counts[id] || 0) + 1;
        delete v.mids[mid];
      }
      if (!closed.length) continue;
      changed = true;
      p.sent = null;
      room.receiverChanged?.(p);
      room.saveAttachment(p);
      room.background(room.queueClose(v.sub, closed));
    }
    if (changed) room.updateVoice();
    arm();
  }

  function summary(p) {
    if (!publicPlayer(p) || !seated(p)) return null;
    return { audio: 1 | (inVoice(p) ? 2 : 0) | (p.muted ? 4 : 0) | (room.inCall(p) ? 8 : 0),
      listener: !!p.voice.sub && !p.call, gen: sourceGen(p), at: at(p), paused: !!p.linksPaused };
  }
  function observe(p) {
    const v = summary(p);
    const tag = v && [v.audio, v.listener, v.gen, v.at, v.paused].join("/");
    if (tag !== p.siteVoiceTag) { p.siteVoiceTag = tag; room.roster.changed(); }
  }
  // In a venue with a Room of its own, remote accounts are heard only by mutual link.
  // Never walk the complete site roster for every attendee of a packed venue.
  function candidates(p, here) {
    return here ? routes().keys() : ready && room.links.get(p.id);
  }
  function plan(desired, listener, requested) {
    const sources = routes();
    for (const p of listener ? [listener] : room.players.values()) {
      if (!p.voice.sub || !local(p)) continue;
      const here = at(p), ids = requested || candidates(p, here);
      if (!ids) continue;
      const peers = desired.get(p.id), seen = new Set(peers);
      for (const id of ids) {
        const q = sources.get(id);
        if (!q?.gen || q.source === name || room.players.has(id) || seen.has(id) || turnedAway(p, id)) continue;
        if (hears(p, q, audible(), here)) peers.push(q.id);
      }
      if (peers.length !== seen.size) peers.sort((a, b) => a - b);
    }
    return desired;
  }
  function listeners(p) {
    if (!local(p)) return 0;
    let count = 0;
    const here = at(p), ids = candidates(p, here);
    if (ids) for (const id of ids) {
      const q = routes().get(id);
      if (q?.listener && q.source !== name && hears(p, q, audible(), here)) count++;
      else if (moving.size && ready && !q?.paused && !p.call && voiceLinked(room.audibleLinks || room.links, p.id, id)) {
        const move = moving.get(id);
        if (move?.hearing.has(p) && move.until > Date.now() && move.hearing.get(p) === sourceGen(p)) count++;
      }
    }
    return count;
  }

  // Every receiving Room resolves its own requests, grouped by publishing Room. Only the
  // provider's publication session and track are returned, never its receive session.
  async function resolve(p, ids) {
    const results = new Map(), groups = new Map();
    if (!local(p) || !p.voice.sub) return results;
    const turned = new Map(), silent = new Map();
    const here = at(p);
    for (const id of ids) {
      const route = routes().get(id);
      if (!route?.gen || route.source === name || room.players.has(id) || !hears(p, route, audible(), here)) continue;
      if (!groups.has(route.source)) groups.set(route.source, []);
      groups.get(route.source).push({ id, gen: route.gen });
    }
    await Promise.allSettled([...groups].map(async ([source, list]) => {
      let rows;
      try { rows = await bounded(remote(source).sitePublications(p.id, name, list, here)); } catch {
        // Unless they have left it meanwhile, for a Room that may well answer.
        for (const { id } of list) {
          const route = routes().get(id);
          if (route) (route.source === source ? silent : turned).set(id, route);
        }
        return;
      }
      if (room.players.get(p.id) !== p || !local(p) || !p.voice.sub) return;
      // The answer says where the speaker is, which the directory may not know yet. The listener may have moved meanwhile.
      for (const row of rows) {
        const route = routes().get(row.id);
        if (ids.has(row.id) && route?.source === source && route.gen === row.gen &&
            hears(p, row, audible())) results.set(row.id, row);
      }
      for (const { id } of list) if (!results.has(id) && routes().get(id)) turned.set(id, routes().get(id));
    }));
    if (room.players.get(p.id) === p) {
      if (turned.size) turnAway(p, turned);
      if (silent.size) turnAway(p, silent, SILENT_MS);
    }
    if (results.size) arm();
    return results;
  }

  // `heardAt` is where the listener's own Room has them now. The directory's copy is late at every doorway.
  async function publications(listener, owner, requests, heardAt) {
    // Their row is replaced as they walk. It must still be a listener's, in the Room that asks.
    const asking = () => { const r = routes().get(listener); return r?.listener && r.source === owner ? r : null; };
    if (!asking() || owner === name ||
        !Array.isArray(requests) || !requests.length || requests.length > 64) return [];
    const linked = requests.some(q => {
      const p = room.players.get(q.id);
      return p && !placesOverlap(heardAt, at(p));
    });
    const confirmed = linked ? await bounded(island().linkViewOf(listener, true)) : null;
    const receiver = asking();
    if (!receiver) return [];
    const result = [];
    for (const q of requests) {
      const p = room.players.get(q.id);
      if (!local(p) || !q.gen || sourceGen(p) !== q.gen) continue;
      const here = at(p), together = placesOverlap(heardAt, here);
      if (!(together || !p.linksPaused && !receiver.paused && confirmed?.linked.includes(q.id))) continue;
      const row = { id: q.id, gen: q.gen, session: p.voice.pub, track: p.voice.track, at: here, paused: !!p.linksPaused };
      // Everyone `outdoors` in room-voice-receiver.js needs a proof, a linked partner at the end of a crossing too.
      if (room.env.VOICE_VERIFY_ROOM === "1" && p.zone === "outside" && here) {
        const lease = p.roomVoice, good = lease && lease.version === q.gen && lease.expiresAt > Date.now();
        if (!good && together) continue;
        if (good) row.proof = { key: lease.key, epoch: lease.epoch, version: lease.version, expiresAt: lease.expiresAt };
      }
      result.push(row);
    }
    return result;
  }

  function versions(listenerRoom) {
    const rows = [];
    for (const p of room.players.values()) {
      if (local(p) && sourceGen(p)) rows.push({ id: p.id, gen: sourceGen(p), at: at(p), paused: !!p.linksPaused });
      else if (p.held && otherFloor && listenerRoom === otherFloor) {
        // The five-second liveness check can beat even the roster update.
        const lift = liftNotice(p);
        if (lift) rows.push({ id: p.id, lift });
      }
    }
    return rows;
  }

  // The island's links as last read. A read that fails with no news of a change keeps them for KEEP_MS, so a slow
  // island costs nobody a voice. One that fails after news (`told`) closes them at once: the news may be a withdrawal.
  // Either way it is tried again until it succeeds, while anyone is here.
  const KEEP_MS = 20000, RETRY_MS = 1000;
  let known, read = 0, latest, told = false, failedAt = 0, tries = 0, retryTimer;
  // `poll` only compares revisions. A read overtaken by a newer one ends with that one's result.
  function refresh(poll = false) {
    if (name === "island") return Promise.resolve();
    if (!poll) told = true;
    if (!room.players.size) { settled(); return Promise.resolve(); }
    return latest = readLinks(++read);
  }
  async function readLinks(seq) {
    try {
      const version = await bounded(island().linkRevision());
      if (seq !== read) return latest;
      if (!told && ready && known === version) return settled();
      // The links have changed, whoever's notice was lost. Only reading them will do now.
      told = true;
      // A Commons read shares linkRead. It can supersede the snapshot without
      // notifying the players. Retry once before treating the read as lost.
      for (let attempt = 0; ; attempt++) {
        const pending = room.refreshLinks(), revision = room.linkRead;
        await bounded(pending);
        if (seq !== read) return latest;
        if (revision === room.linkRead) break;
        if (attempt) throw new Error("Link refresh superseded");
      }
      known = version;
      told = false;
      settled();
      const first = !ready;
      ready = true;
      if (first) room.enforceStudio();
      admitTransfers();
    } catch {
      if (seq !== read) return latest;
      failedAt ||= Date.now();
      clearTimeout(retryTimer);
      retryTimer = setTimeout(() => room.background(refresh(true)), RETRY_MS * (1 << Math.min(3, tries++)));
      // A snapshot still on its way is dropped either way: it may be older than the next one read.
      room.linkRead++;
      if (!told && ready && Date.now() - failedAt < KEEP_MS) return false;
      ready = false;
      room.links.clear();
      if (room.streamMasks?.size) room.bedroomVoiceChanged();
      room.enforceStudio();
      return false;
    }
  }
  function settled() {
    clearTimeout(retryTimer);
    failedAt = tries = 0;
  }
  // Everyone arriving, resumed included, may have linked or unlinked in another Room since this one last read. Their
  // welcome waits for the comparison, but never long. Without an answer their own links wait for the next good read.
  async function arrive(p) {
    let read = false;
    try { read = await bounded(refresh(true)) !== false; } catch { /* Too slow to wait for. */ }
    if (read || name === "island") return;
    known = undefined;
    room.linkRead++;
    if (room.links.delete(p.id) && room.streamMasks?.size) room.bedroomVoiceChanged();
  }
  function invalidate() {
    if (room.env.ROSTER) {
      room.background(bounded(room.env.ROSTER.getByName("site").invalidateVoice()).catch(() => {}));
      return;
    }
    const peers = new Set();
    for (const route of routes().values()) if (route.source !== name) peers.add(route.source);
    for (const key of peers) room.background(bounded(remote(key).siteLinkRefresh()).catch(() => {}));
  }
  function changed() {
    for (const [id, move] of moving) if (move.from === name) {
      const route = routes().get(id);
      if (route && route.source !== name && (route.gen || !move.gen && route.listener)) finishMove(id, false);
    }
    for (const p of room.players.values()) if (p.voice.sub) retireReplaced(p);
    room.enforceStudio();
    arm();
    if (ready) admitTransfers();
    if (!ready && !refreshing && room.players.size) {
      refreshing = refresh(true).finally(() => { refreshing = null; });
      room.background(refreshing);
    }
  }
  // A returning player's roster can be empty or still name the previous Room.
  // Resolve a withdrawal privately, even when neither player is receiving audio.
  async function withdraw(id) {
    const target = await accountRoom(room.env, id, true);
    if (!target) return invalidate();
    if (target !== name && target !== "island") {
      try { if (await bounded(remote(target).siteLinkRefresh()) === false) invalidate(); }
      catch { invalidate(); }
    }
  }
  async function link(p, msg) {
    if (!seated(p) || !room.linkToken(p)) return;
    const peers = new Set(room.players.keys());
    if (local(p)) for (const id of routes().keys()) peers.add(id);
    const reply = await bounded(island().applyLink(p.id, msg, [...peers]));
    if (reply?.all === "unlinked") invalidate();
    else if (msg.t === "link" && !msg.on && splitIsland(room.env)) {
      if (reply) room.background(withdraw(msg.to));
    } else {
      const names = new Set();
      for (const r of routes().values()) if (r.source !== name && r.source !== "island" &&
          (msg.t === "link-all" || r.id === msg.to)) names.add(r.source);
      for (const key of names) room.background(bounded(remote(key).siteLinkRefresh()).catch(() => {}));
    }
    await refresh();
    if (reply && room.players.get(p.id) === p) room.sendLinks(p, reply.refused, reply.all, reply.n);
  }
  return { summary, observe, plan, listeners, resolve, publications, versions, changed, refresh, arrive, link, invalidate, allocated, prepareTransfer,
    turnedAway, holdSpeaker, liftNotice, beforeDeparture, beginMove, finishMove, forgetMove, keepPlaying, movingGen, continuing };
}
