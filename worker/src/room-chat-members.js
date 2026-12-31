// Each hosted chat as the island's Online Oogas shows it (docs/ooga-chat-hosts.md, Who the island sees in chats): the
// Room's side. Each chat's Audience object tells the Room its title and counts as they change (`chatMembers`, normally
// at most every 2 s, immediately for stream link changes, all zero as it ends): how many speak, how many listen, and which accounts are there through Ooga
// Chat's app rather than the island's page (`ids`, `gh:<n>` or `x:<n>`, at most IDS_MAX). Public counts carry no account ids. Every
// page hears each chat's title and counts as they change (`{ t: "chat-summary", chat, title, speakers, listeners }`) and
// the whole set in its welcome (`chatSummaries`), and one number, how many are in chats through the app and not on the
// island, each account once however many chats it is in (`{ t: "chat-online", n }`, the welcome's `chatOnline`), which
// every "N online" adds; it is worked out here again whenever a chat's word or the island's players change. Who those are,
// for Online Oogas' Ooga Chat group (the maintainer's ask, 2026-11-25): each chat also sends its app accounts' logins and
// names (`people`, at most PEOPLE_MAX a chat), and every page and Ooga Chat member hears the whole list, players left
// out, each account once and speaking if they speak in any chat, at most PEOPLE_MAX, by name (`{ t: "chat-people",
// people: [{ id, login, display, speaking }] }`, the welcome's `chatPeople`), whenever it changes. The Room
// keeps the entries (ids too) in memory and in storage, so a hibernation wake keeps them, until the chat ends. A numbered
// home or venue has its copy from `island` in memory alone, and stores only the chats' own ids (island-shared.js). Only
// where welcome lists `chat-summary-v1`, which the `chats` switch turns on with `call-v1`.
// No timer of its own: an entry for a chat the directory no longer lists goes at the sweep the Room already runs.
// Re-exported by protocol.js, as the audience glue is, so the Room's checks load it with the protocol.

import { rosterPauses } from "./room-roster.js";
import { bridgeFeatures } from "./chat-bridge-protocol.js";
import "../../src/js/chat-policy.js";

export const CHAT_SUMMARY_FEATURE = "chat-summary-v1";
// At most this many chats kept, and no count above COUNT_MAX.
export const { CHATS_KEPT } = globalThis.BL.chatPolicy;
const COUNT_MAX = 1e6;
const CHAT = /^[A-Za-z0-9_-]{16}$/, CONTROL = /[\u0000-\u001f\u007f]/;
// A chat's people at most: its listeners (`AUDIENCE_LISTENERS`, at most 5000) and its speakers (at most 32).
const TITLE_MAX = 60, IDS_MAX = 5032, IDENTITY = /^(gh|x):[1-9][0-9]{0,19}$/;
export const PEOPLE_MAX = 200;
const LOGIN = /^[\w.-]{1,39}$/, NAME_MAX = 50, COLLATE = new Intl.Collator("en", { sensitivity: "base" });
/** An app account as Online Oogas names it, cleaned, or null. */
const person = (p) => {
  if (!p || typeof p !== "object" || typeof p.id !== "string" || !IDENTITY.test(p.id) || typeof p.login !== "string" || !LOGIN.test(p.login)) return null;
  const display = typeof p.display === "string" && p.display.trim() && p.display.length <= NAME_MAX && !CONTROL.test(p.display) ? p.display.trim() : p.login;
  return { id: p.id, login: p.login, display, speaking: p.speaking === true };
};
const on = (room) => bridgeFeatures(room.env || {}).chats;
const count = (n) => (Number.isSafeInteger(n) && n > 0 ? Math.min(n, COUNT_MAX) : 0);

/** A chat's entry, cleaned, or null for one with nobody in it: its app accounts each once, never more than everyone there. */
const entry = (title, speakers, listeners, ids, people = []) => {
  const s = count(speakers), l = count(listeners);
  if (!s && !l) return null;
  const t = typeof title === "string" && title.trim() && title.length <= TITLE_MAX && !CONTROL.test(title) ? title.trim() : "";
  const app = [...new Set(Array.isArray(ids) ? ids.filter((id) => typeof id === "string" && IDENTITY.test(id)) : [])].slice(0, Math.min(IDS_MAX, s + l));
  const seen = new Set(app), named = [];
  for (const p of Array.isArray(people) ? people.slice(0, PEOPLE_MAX) : []) {
    const q = person(p);
    if (q && seen.has(q.id) && !named.some((n) => n.id === q.id)) named.push(q);
  }
  return { title: t, speakers: s, listeners: l, ids: app, people: named };
};
const message = (chat, e) => ({ t: "chat-summary", chat, title: e ? e.title : "", speakers: e ? e.speakers : 0, listeners: e ? e.listeners : 0 });
/** In chats through the app and not on the island, each account once. */
const inChats = (room, players = room.players) => {
  const seen = new Set();
  for (const e of room.chatRosters ? room.chatRosters.values() : []) for (const id of e.ids) {
    if (id.startsWith("gh:") && players.has(Number(id.slice(3)))) continue;
    seen.add(id);
  }
  return seen;
};
const online = (room) => inChats(room).size;
/** Who is in chats through the app and not on the island, each once, speaking if they speak anywhere, by name. */
const peopleOf = (room) => {
  const out = new Map();
  for (const e of room.chatRosters ? room.chatRosters.values() : []) for (const p of e.people || []) {
    if (p.id.startsWith("gh:") && room.players.has(Number(p.id.slice(3)))) continue;
    const was = out.get(p.id);
    if (!was) out.set(p.id, { ...p });
    else if (p.speaking) was.speaking = true;
  }
  return [...out.values()].sort((a, b) => COLLATE.compare(a.display, b.display) || (a.id < b.id ? -1 : 1)).slice(0, PEOPLE_MAX);
};

// Only the two ends of a mutual link can use it. Keep the island's saved asks untouched.
// The host's effective set filters paused partners in both directions, even for an app listener.
// A stream can span many local link lists. Bound the choices independently of any one Room.
export const STREAM_OVERRIDES_MAX = 4096;
const streamIds = (list, max = globalThis.BL.chatPolicy.LINK_MAX) => Array.isArray(list) ? list.slice(0, max).filter(id => typeof id === "string" && IDENTITY.test(id)) : [];
// Only GitHub accounts have island links. If the private list outgrows a report, withhold
// invitations for this stream until it fits again. Never truncate a moderation decision.
const exclusions = ids => {
  const out = [];
  for (const id of ids) if (typeof id === "string" && id.startsWith("gh:") && IDENTITY.test(id)) {
    if (out.length === IDS_MAX) return null;
    out.push(id);
  }
  return out;
};
const streamOf = (s) => {
  if (!s || typeof s.host !== "string" || !/^gh:[1-9][0-9]{0,15}$/.test(s.host) ||
      typeof s.key !== "string" || !/^[\w-]{1,64}$/.test(s.key) || !Array.isArray(s.paused)) return null;
  const startedAt = Number.isSafeInteger(s.startedAt) && s.startedAt > 0 ? s.startedAt : 0;
  return { host: s.host, key: s.key, startedAt, linked: s.linked === true, paused: streamIds(s.paused), exceptions: streamIds(s.exceptions, STREAM_OVERRIDES_MAX),
    removed: s.removed === undefined ? [] : Array.isArray(s.removed) ? exclusions(s.removed) : null };
};

export const chatMembersRoom = {
  exclusions,
  // The host's exceptions reverse the stream default. A player's own pause always wins.
  allows(s, id) { return s.linked !== !!s.exceptions?.includes(id) && !s.paused.includes(id); },
  syncLinks(room, welcoming = 0) {
    if (!room.links || !room.chatRosters || !on(room)) return;
    const before = room.liveInvites, invites = new Map(), masks = new Map();
    // Reports can arrive out of order. Sort once for all linked players, never by roster activity.
    // Older records without a start time stay behind dated ones. Keep the timestamp off the wire.
    const streams = [];
    for (const [id, e] of room.chatRosters) if (e.stream) streams.push({ id, title: e.title, stream: e.stream });
    streams.sort((a, b) => b.stream.startedAt - a.stream.startedAt);
    const routes = room.roster?.voices?.();
    // A listed host can lack an audio route during travel or in a private room.
    // A missing host has no verified pause state, even when the roster is healthy.
    const unavailable = streams.length > 0 && room.env.SITE_VOICE === "1" && !room.roster?.summary().ready;
    const quiet = n => room.players.get(n)?.linksPaused ??
      (room.roster?.linkPaused?.(n) || routes?.get(n)?.paused || unavailable);
    for (const { id, title, stream: s } of streams) {
      const invite = { id, title, host: s.host, key: s.key };
      const host = Number(s.host.slice(3)), allowed = new Set();
      masks.set(host, allowed);
      const unverified = !room.players.has(host) && (rosterPauses(room.env)
        ? room.roster?.linkPaused?.(host) !== false : room.shared?.hostPaused?.(host));
      const silent = quiet(host) || s.removed === null || unverified;
      for (const other of room.links.get(host) || []) {
        if (!room.links.get(other)?.has(host) || !chatMembersRoom.allows(s, "gh:" + other)) continue;
        allowed.add(other);
        // A chat removal blocks joining, independently of the saved island voice link.
        if (silent || quiet(other) || s.removed?.includes("gh:" + other)) continue;
        if (!invites.has(other)) invites.set(other, []);
        invites.get(other).push(invite);
      }
    }
    room.liveInvites = invites;
    room.streamMasks = masks;
    room.shared?.syncPauses?.();
    if (room.linksReady === false || room.chatsReading) return;
    for (const n of new Set([...(before?.keys() || []), ...invites.keys()])) {
      const was = before?.get(n) || [], next = invites.get(n) || [];
      if (n === welcoming || JSON.stringify(was) === JSON.stringify(next)) continue;
      room.tellLinks(n);
    }
  },
  FEATURE: CHAT_SUMMARY_FEATURE,
  features: (room) => (on(room) ? [CHAT_SUMMARY_FEATURE] : []),
  /** The stored entries, checked as they load; one stored with its members' names before keeps only its counts. */
  restore(room, stored) {
    room.chatRosters = new Map();
    for (const raw of Array.isArray(stored) ? stored.slice(0, CHATS_KEPT) : []) {
      if (!Array.isArray(raw) || !CHAT.test(raw[0]) || !raw[1]) continue;
      const kept = raw[1], named = Array.isArray(kept.members) ? kept.members : null;
      const e = named ? entry(kept.title, named.filter((m) => m && m.role === "speaker").length, named.filter((m) => m && m.role !== "speaker").length + count(kept.more), [])
        : entry(kept.title, kept.speakers, kept.listeners, kept.ids, kept.people);
      if (e && typeof kept.publisher === "string" && /^gh:[1-9][0-9]{0,15}$/.test(kept.publisher)) e.publisher = kept.publisher;
      const stream = streamOf(kept.stream);
      if (e && stream) e.stream = stream;
      if (e) room.chatRosters.set(raw[0], e);
    }
    // Not worked out here: the woken Room's players come back after this, so the next change works it out afresh and
    // tells every page (`players`), and a welcome always works it out as it goes.
    room.chatOnline = undefined;
    room.chatPeopleSig = undefined;
  },
  keep(room) {
    if (!room.shared?.home) return room.later(room.ctx.storage.put("chatMembers", [...room.chatRosters]));
    const ids = [...room.chatRosters.keys()];
    if (ids.join() === room.chatIdsKept) return;
    room.chatIdsKept = ids.join();
    room.later(room.ctx.storage.put("chatIds", ids));
  },
  /** A home or venue that slept: the chats its pages may still show, so one that ended meanwhile can be ended there. */
  restoreIds(room, ids) {
    room.chatRosters = new Map();
    for (const id of Array.isArray(ids) ? ids.slice(0, CHATS_KEPT) : [])
      if (typeof id === "string" && CHAT.test(id)) room.chatRosters.set(id, { title: "", speakers: 0, listeners: 0, ids: [], people: [], unread: true });
    room.chatIdsKept = [...room.chatRosters.keys()].join();
  },
  /** A chat's word: its title and counts now, replacing what was kept; nobody in it drops it. Every page hears a change. */
  update(room, chat, title, speakers, listeners, ids, people = [], publisher = null, stream = null) {
    if (typeof chat !== "string" || !CHAT.test(chat)) return { ok: false };
    if (!room.chatRosters) room.chatRosters = new Map();
    const e = on(room) ? entry(title, speakers, listeners, ids, people) : null;
    // Internal only. Never expose the account id in a roster message.
    if (e && typeof publisher === "string" && /^gh:[1-9][0-9]{0,15}$/.test(publisher)) e.publisher = publisher;
    const live = streamOf(stream);
    if (e && live) e.stream = live;
    const before = room.chatRosters.get(chat);
    if (!e && !before) return { ok: true };
    if (e && !before && room.chatRosters.size >= CHATS_KEPT) return { ok: true };
    if (e && before && JSON.stringify(e) === JSON.stringify(before)) return { ok: true };
    const shown = before?.unread || JSON.stringify(message(chat, before)) !== JSON.stringify(message(chat, e));
    if (e) room.chatRosters.set(chat, e); else room.chatRosters.delete(chat);
    if (JSON.stringify(before?.stream) !== JSON.stringify(e?.stream)) {
      chatMembersRoom.syncLinks(room);
      room.bedroomVoiceChanged?.(true);
      room.enforceStudio?.();
    }
    chatMembersRoom.keep(room);
    room.shared?.cast?.("chat", [chat, e]);
    room.roster?.changed();
    if (on(room) && shown) room.broadcast(message(chat, e));
    // Several chats read at once are named together: one list after each would say who is in which.
    if (!room.chatsReading) chatMembersRoom.players(room);
    return { ok: true };
  },
  /** The island's players or a chat's word changed: every page hears the number in chats when it moves. */
  players(room) {
    // Who is counted moves the number for an Ooga Chat member whose own account comes or goes in it (`counted`), even
    // when the total stands, so the frame goes on a change of either; a page ignores a number it already has.
    const seen = inChats(room), n = seen.size, who = [...seen].sort().join();
    if (n !== room.chatOnline || who !== room.chatOnlineWho) {
      room.chatOnline = n;
      room.chatOnlineWho = who;
      if (on(room)) room.broadcast({ t: "chat-online", n });
    }
    const people = peopleOf(room), sig = JSON.stringify(people);
    // Nobody named yet (a new or woken Room) is the empty list every page starts from: nothing to tell.
    if (sig === (room.chatPeopleSig ?? "[]")) return;
    room.chatPeopleSig = sig;
    if (on(room)) room.broadcast({ t: "chat-people", people });
  },
  /** Who is in chats through the app and not on the island, as the welcome and `chat-people` name them. */
  people: (room) => peopleOf(room),
  // Only the aggregate goes to the site directory. Individual app IDs and chat membership stay here.
  siteCount: (room, players) => on(room) ? inChats(room, players).size : 0,
  /** Whether a GitHub account is among the number in chats: an Ooga Chat member's own pages then add nobody for it. */
  counted(room, id) { return inChats(room).has(`gh:${id}`); },
  /** What a page's welcome carries: every chat's, only where the feature is on. */
  welcome(room) {
    if (!on(room) || !room.chatRosters || !room.chatRosters.size) return {};
    return { chatSummaries: [...room.chatRosters].map(([chat, e]) => message(chat, e)), chatOnline: online(room), chatPeople: peopleOf(room) };
  },
  /** At the sweep: a chat the directory no longer lists (its last word lost) goes. A directory that can't be read drops nothing. */
  async sweep(room) {
    if (!room.chatRosters || !room.chatRosters.size || !room.env || !room.env.CHATS) return;
    let live;
    try { live = new Set((await room.env.CHATS.getByName("chats").list()).map((c) => c.id)); } catch { return; }
    for (const chat of [...room.chatRosters.keys()]) if (!live.has(chat)) chatMembersRoom.update(room, chat, "", 0, 0, []);
  },
};
