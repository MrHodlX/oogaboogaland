// The island's one-of-a-kind things, when its players are spread over numbered homes: the EntropyLab chalkboard, the
// Arcade cave's cabinet seats, Tess's queue, what hosted chats say of themselves, and DSB Land's wallets in flight.
// The Room named `island` keeps them, as it keeps voice links, and holds no player for it. A home checks its own
// player (body, place, rate), then asks. The owner decides and tells every occupied Room, in one order (`seq`), and each
// keeps a copy for its pages. A page's messages are the same as in one Room. A venue's Room hears the chats alone.
// Homes and venues keep their copies in memory, and store only the ids of the chats their pages were told of.
// Without numbered homes the aquarium still has its own Room and follows the same chat-only feed.
// Internal calls only: account ids, names the pages already see and queue places. Never a session or a connection's key.
// Re-exported by protocol.js, as Tess's queue is, so the Room's checks load it with the protocol.

const WAIT_MS = 3000, HOMES_MS = 5000, RESYNC_MS = 60000, QUEUE = 128, ASKS = 64, WRITING_MS = 5000;

async function bounded(call) {
  let timer;
  const reply = Promise.resolve(call).then(value => { value?.[Symbol.dispose]?.(); return value; });
  try {
    return await Promise.race([reply, new Promise((_, no) => { timer = setTimeout(() => no(new Error("Shared island unavailable")), WAIT_MS); })]);
  } finally { clearTimeout(timer); }
}
// Whether a copy of the board is the owner's, without sending the board.
const print = marks => {
  const text = JSON.stringify(marks);
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return text.length + ":" + (h >>> 0);
};

// Players' live free wallets, as their home last told them. They end by themselves within half a minute.
function keepWallets(room, id, home, list) {
  const now = Date.now();
  for (const [other, far] of room.farWallets) if (!far.list.some(w => w.end > now)) room.farWallets.delete(other);
  if (list.length) room.farWallets.set(id, { home, list }); else room.farWallets.delete(id);
}

function owner(room, tools) {
  // A later owner always counts from a later start, so its word replaces an earlier one's.
  const epoch = Date.now(), homes = new Map(), out = [];
  // Rooms that said nobody is there. Their next arrival asks, and is told of everything again.
  const quiet = new Set();
  let seq = 0, chatSeq = 0, readAt = 0, casting = false, sweptAt = 0, seatsDue = 0, seatTurn = Promise.resolve();
  const seats = room.farSeats = new Map();
  room.farWallets = new Map();
  const mailbox = name => {
    if (!homes.has(name)) homes.set(name, { frames: [], busy: false, asked: 0 });
    return homes.get(name);
  };
  const asker = name => {
    quiet.delete(name);
    mailbox(name).asked++;
  };

  async function deliver(name, box) {
    box.busy = true;
    try {
      while (box.frames.length) {
        const frames = box.frames.splice(0), asked = box.asked;
        const heard = await bounded(room.env.ROOM.getByName(name).sharedCast({ epoch, frames }));
        if (heard === false && asked === box.asked) { quiet.add(name); homes.delete(name); return; }
      }
    } catch { box.frames.length = 0; /* The gap in `seq` has it read everything again. */ }
    finally { box.busy = false; }
  }
  async function readHomes() {
    try {
      const names = new Set((await bounded(room.occupied())).filter(n => n !== "island"));
      for (const name of [...homes.keys(), ...quiet]) if (!names.has(name)) { homes.delete(name); quiet.delete(name); }
      for (const name of names) if (!quiet.has(name)) mailbox(name);
      readAt = Date.now();
    } catch { /* The last list stands. */ }
  }
  // One list of occupied Rooms serves a few seconds of drawing. A Room opened meanwhile adds itself by asking.
  async function pump() {
    casting = true;
    try {
      while (out.length) {
        if (Date.now() - readAt >= HOMES_MS) await readHomes();
        const frames = out.splice(0);
        for (const [name, box] of homes) {
          const theirs = name.startsWith("island:") ? frames : frames.filter(f => f.chat);
          if (!theirs.length) continue;
          if (box.frames.length + theirs.length > QUEUE) box.frames.length = 0;
          box.frames.push(...theirs);
          if (!box.busy) room.background(deliver(name, box));
        }
      }
    } finally { casting = false; }
  }
  function cast(kind, data) {
    // A venue hears the chats alone, so those are counted on their own as well.
    out.push({ seq: ++seq, chat: kind === "chat" ? ++chatSeq : 0, kind, data });
    if (!casting) room.background(pump());
  }

  const seatRows = () => {
    const rows = [...seats.values()];
    for (const p of room.players.values()) if (p.cabinet) rows.push({ id: p.cabinet.id, player: p.id, name: p.display || p.login, home: "island" });
    return rows;
  };
  function seatsChanged() {
    room.background(room.ctx.storage.put("farSeats", [...seats.values()]));
    room.sendCabinets();
    if (!seats.size) return;
    seatsDue ||= Date.now() + RESYNC_MS;
    room.background(room.scheduleAlarm());
  }
  // One request at a time, so two homes asking at once have exactly one winner.
  function inTurn(work) {
    const turn = seatTurn.then(work);
    seatTurn = turn.catch(() => {});
    return turn;
  }

  return {
    owner: true, cast,
    wallet(p, zone, msg, list) {
      keepWallets(room, p.id, "island", list);
      cast("wallet", { home: "island", id: p.id, zone, msg, list });
    },
    restore(rows) {
      for (const s of Array.isArray(rows) ? rows : []) if (s && tools.CABINETS.get(s.id) && Number.isSafeInteger(s.player)) seats.set(s.id, s);
    },
    // While a seat is stored, its home is asked once a minute whether its player still sits there: one that emptied, or
    // whose word was lost, may never say. A woken owner asks at its first alarm.
    deadline: () => seats.size ? seatsDue : Infinity,
    async tick() {
      if (!seats.size || Date.now() < seatsDue) return;
      seatsDue = Date.now() + RESYNC_MS;
      let freed = false;
      await Promise.all([...seats].map(async ([id, s]) => {
        try {
          if (await bounded(room.env.ROOM.getByName(s.home).sharedSeated(id, s.player)) === false && seats.get(id) === s) freed = seats.delete(id);
        } catch { /* Not known to be free. Asked again in a minute. */ }
      }));
      if (freed) seatsChanged();
    },
    seatsSent: () => cast("seats", seatRows()),
    // Everything a Room needs to begin from, or to check itself against.
    sync(home, { chalk = null, holder = null, known = 0 } = {}) {
      asker(home);
      const now = Date.now();
      if (now - sweptAt >= RESYNC_MS) { sweptAt = now; room.background(tools.chats.sweep(room)); room.background(readHomes()); }
      // This Room slept and forgot who was writing. Their home has not.
      const same = chalk !== null && print(room.chalk.marks) === chalk;
      if (holder && known !== epoch && !room.chalkEditor) room.chalkEditor = { id: holder.id, display: holder.display, guest: home, at: now,
        // What they typed is theirs to take back only if nobody has written since.
        session: tools.CHALK.session(room.chalk, same ? holder.from : undefined) };
      const e = room.chalkEditor, reply = { epoch, seq, chatSeq, chats: [...room.chatRosters || []] };
      if (chalk === null) return reply;
      // A page given the whole board starts from no open line, so the writer's line ends here for everyone. Their next
      // point is answered with the board, as any edit is that does not follow. A home that woke, or last heard an owner
      // before this one, can have the same board and pages that do not.
      const whole = known !== epoch || !same;
      if (e && whole) e.session.open = -1;
      return { ...reply, editor: e && { id: e.id, home: e.guest, session: { ...e.session } }, ...(whole ? { marks: room.chalk.marks } : {}),
        tess: tools.tess.whole(room), seats: seatRows(), wallets: [...room.farWallets].filter(([, far]) => far.home !== home) };
    },
    // A home's players' chalk, queue and wallet messages, in its order. Whatever is for the asker alone is answered.
    // A home that has not heard this owner yet is told so (null): it reads everything first, and hands back its writer.
    ask(home, asks, known) {
      asker(home);
      if (known !== epoch) return null;
      const replies = [];
      for (const { kind, id, name, m, behind } of asks) {
        const p = { id, display: name, guest: home, seenAt: Date.now(), chalkBehind: behind, inHub: true, zone: tools.OUTSIDE,
          ws: { send: text => { replies.push({ id, text }); } } };
        if (kind === "chalk") {
          room.chalkMessage(p, m);
          // Said here as well as in its turn (`tell`), which can be lost on the way.
          if (p.told) replies.push({ id, refused: m.b });
          if (p.holds) replies.push({ id, held: seq });
        }
        else if (kind === "tess") tools.tess.message(room, p, m);
        else if (kind === "tess-here") tools.tess.presence(room, p, m.gone, m.revoked);
        else if (kind === "wallet") {
          keepWallets(room, id, home, m.list);
          cast("wallet", { home, id, ...m });
          if (m.msg) room.walletSend(m.zone, m.msg);
        }
      }
      return replies;
    },
    // A seat another home holds is asked about first: that home alone knows whether its player is still sitting there.
    seat: (home, { id, player, name }) => inTurn(async () => {
      asker(home);
      for (const p of room.players.values()) if (p.cabinet?.id === id) return false;
      const held = seats.get(id);
      if (held && (held.home !== home || held.player !== player)) {
        let still = true;
        try { still = await bounded(room.env.ROOM.getByName(held.home).sharedSeated(id, held.player)); } catch { /* Not known to be free. */ }
        if (still) return false;
      }
      for (const [other, s] of seats) if (s.player === player) seats.delete(other);
      seats.set(id, { id, player, name, home });
      seatsChanged();
      return true;
    }),
    // The seats a home's players really hold now. Anything else under its name is free.
    seatsOf: (home, rows) => inTurn(() => {
      for (const [id, s] of seats) if (s.home === home) seats.delete(id);
      for (const s of rows) if (!seats.has(s.id)) seats.set(s.id, { ...s, home });
      seatsChanged();
    }),
  };
}

function home(room, tools) {
  const name = room.ctx.id.name, whole = !!room.islandName;
  const island = () => room.env.ROOM.getByName("island");
  room.farSeats = new Map();
  room.farWallets = new Map();
  // `last`: the owner and the frame this copy is up to, or null for a copy not to be trusted.
  // `known`: the owner last heard from. `count`: which of its two counts this Room follows.
  const count = whole ? "seq" : "chat";
  // `given`: how many times it was given another drawing than it had.
  let last = null, known = 0, woken = true, missing = null, wroteAt = 0, given = 0, syncing = null, held = [], asks = [], asking = false, seatTurn = Promise.resolve(), pushing = false;
  const mine = () => [...room.players.values()].filter(p => p.cabinet && tools.CABINETS.get(p.cabinet.id)?.outdoor)
    .map(p => ({ id: p.cabinet.id, player: p.id, name: p.display || p.login }));

  function editorIs(id, from, session = tools.CHALK.session(room.chalk)) {
    const p = room.players.get(id);
    room.chalkEditor = id ? { id, session } : null;
    if (p) p.chalkAsked = false;
    // Granted after they walked off or left, or their letting go was lost.
    if (id && from === name && (!p || p.held || room.chalkRefusal(p)))
      room.chalkEditor.dropped = ask({ kind: "chalk", id, name: "", m: { t: "chalk", k: "drop" } });
  }
  function tessIs(state) {
    tools.tess.adopt(room, state);
    // Back within the queue's grace, or gone, before this copy knew they were in it.
    for (const e of state.entries) {
      const p = room.players.get(e.id), on = !!p && !p.held && tools.tess.eligible(p);
      if (on ? e.away : e.home === name && !e.away) here({ id: e.id }, !on);
    }
  }
  function seatsAre(rows) {
    room.farSeats.clear();
    const own = [];
    for (const s of rows) if (s.home === name) own.push(s); else room.farSeats.set(s.id, s);
    room.sendCabinets();
    // A release that never arrived, or a seat the owner no longer has.
    const now = mine().filter(s => !room.farSeats.has(s.id));
    if (own.length !== now.length || now.some(s => !own.some(o => o.id === s.id && o.player === s.player))) pushSeats();
  }
  const chatIs = (chat, e) => tools.chats.update(room, chat, e?.title || "", e?.speakers || 0, e?.listeners || 0, e?.ids || [], e?.people || [], e?.publisher || null, e?.stream || null);

  function take({ kind, data }) {
    if (kind === "chat") return chatIs(...data);
    if (!whole) return;
    if (kind === "chalk") {
      if (data.t === "chalk-lock") {
        editorIs(data.id, data.home);
        room.broadcast({ t: "chalk-lock", id: data.id });
        return room.chalkCatchUp();
      }
      if (!room.chalkEditor || tools.CHALK.apply(room.chalk, data, room.chalkEditor.session)) return false;
      wroteAt = Date.now();
      const p = room.players.get(data.id);
      room.broadcast(data, p?.ws);
      // Sent before their page had the last board it was given, which came without it.
      if (p && !p.held && data.b !== undefined && p.chalkBoard !== undefined && data.b !== p.chalkBoard) missing = p;
    } else if (kind === "tell") {
      // The board as it stood when the owner refused the edit: every edit before it has been applied here.
      const p = data.home === name && room.players.get(data.id);
      if (room.chalkEditor?.id === data.id) room.chalkEditor.session.open = -1;
      if (p && !p.held) p.chalkBehind = !room.chalkTell(p, room.chalkEditor?.id || 0, Date.now());
    } else if (kind === "tess") tessIs(data);
    else if (kind === "tess-pose") tools.tess.pose(room, data.id, data.a);
    else if (kind === "seats") seatsAre(data);
    else if (kind === "wallet" && data.home !== name) {
      keepWallets(room, data.id, data.home, data.list);
      if (data.msg) room.walletSend(data.zone, data.msg);
    }
  }

  function begin(reply) {
    known = reply.epoch;
    // Everyone left meanwhile. The next arrival reads it afresh.
    if (!room.players.size) { last = null; given++; return; }
    const skipped = !last || last.epoch !== reply.epoch || last.seq !== reply.seq;
    last = { epoch: known, seq: whole ? reply.seq : reply.chatSeq };
    const chats = new Map(reply.chats), before = room.liveInvites;
    room.chatsReading = true;
    try {
      for (const chat of [...room.chatRosters?.keys() || []]) if (!chats.has(chat)) chatIs(chat, null);
      for (const [chat, e] of chats) chatIs(chat, e);
    } finally { room.chatsReading = false; }
    // Deliver only the final snapshot. Restored sockets may still show a card that
    // disappeared while this Room slept, even if the new invitation set is empty.
    if (woken || before !== room.liveInvites) for (const p of room.players.values()) {
      if (!p.held && !p.awaitingWelcome && (woken || room.links.has(p.id))) room.sendLinks(p);
    }
    // Its pages may still hold the number and names from before it slept.
    if (woken) {
      woken = false;
      room.chatOnline = undefined;
      room.chatPeopleSig = "";
    }
    tools.chats.players(room);
    if (!whole) return;
    const was = room.chalkEditor?.id || 0, e = reply.editor, id = e?.id || 0;
    if (reply.marks) {
      if (print(reply.marks) !== print(room.chalk.marks)) given++;
      room.chalk = tools.CHALK.board(structuredClone(reply.marks));
    }
    const p = room.players.get(id), waiting = !!p?.chalkAsked;
    editorIs(id, e?.home, e ? { ...e.session } : undefined);
    const from = e?.session.from;
    if (reply.marks) room.chalkShow();
    // After the board too: a page that asked for the chalk opens it on this alone.
    if (reply.marks || was !== id) room.broadcast({ t: "chalk-lock", id, from });
    // They let go and took it again while this home heard neither. To them alone: a lock ends every page's open line.
    else if (waiting && !p.held) room.send(p.ws, { t: "chalk-lock", id, from });
    // The writer's page drew on a board without what was skipped, even where this one has come to the same marks.
    if (skipped) for (const q of [room.players.get(was), p]) if (q && !reply.marks) q.chalkBehind = true;
    room.chalkCatchUp();
    tessIs(reply.tess);
    seatsAre(reply.seats);
    walletsAre(reply.wallets);
  }
  // What this home had not heard of goes to its players already in that zone. The rest see it as they walk in.
  function walletsAre(rows) {
    const now = Date.now(), had = new Set([...room.farWallets.values()].flatMap(far => far.list.map(w => JSON.stringify(w))));
    room.farWallets = new Map(rows);
    const fresh = rows.flatMap(([, far]) => far.list).filter(w => w.end > now && !had.has(JSON.stringify(w)));
    for (const zone of new Set(fresh.map(w => w.zone)))
      room.walletSend(zone, { t: "wallets", list: fresh.filter(w => w.zone === zone).map(w => w.view) });
  }
  // Read everything from the owner. Frames that come meanwhile wait, and those it already covers are dropped.
  function sync() {
    return syncing ||= (async () => {
      try {
        const e = room.chalkEditor, p = e && room.players.get(e.id);
        begin(await bounded(island().sharedSync(name, whole ? { known, chalk: print(room.chalk.marks),
          holder: p && !e.dropped ? { id: p.id, display: p.display || p.login, from: e.session.from } : null } : {})));
      } catch { last = null; }
      syncing = null;
      const waited = held;
      held = [];
      // Without a reply this copy stays as it is until the next arrival, message or sweep asks again.
      if (last) for (const batch of waited) receive(batch);
    })();
  }
  function receive(batch) {
    const heard = follow(batch);
    if (missing) {
      if (room.players.get(missing.id) === missing && !missing.held) room.chalkShow(missing);
      missing = null;
    }
    return heard;
  }
  function follow(batch) {
    // Nobody here to tell. The next arrival reads it all.
    if (!room.players.size) { last = null; return false; }
    if (syncing) { held.push(batch); if (held.length > QUEUE) held.shift(); return true; }
    if (last && batch.epoch < last.epoch) return true;
    for (const f of batch.frames) {
      if (last && batch.epoch === last.epoch && f[count] <= last.seq) continue;
      if (!last || batch.epoch !== last.epoch || f[count] !== last.seq + 1 || take(f) === false) {
        room.background(sync());
        return true;
      }
      last.seq = f[count];
    }
    return true;
  }

  // An edit waits here while a call is out. If this home was given another drawing meanwhile, the edit was made on one
  // its writer no longer has, and could wipe what they never saw.
  const send = batch => bounded(island().sharedAsk(name, batch.filter(a => a.at === undefined || a.at === given).map(a =>
    a.at === undefined ? a : { ...a, behind: a.behind || !!room.players.get(a.id)?.chalkBehind }), known));

  async function sendAsks() {
    asking = true;
    try {
      while (asks.length) {
        const batch = asks;
        asks = [];
        let replies;
        try {
          replies = await send(batch);
          if (!replies) {
            await sync();
            replies = await send(batch);
          }
          if (!replies) throw new Error("Shared island unavailable");
        } catch {
          for (const { kind, id, m } of batch) {
            const p = kind === "chalk" && room.players.get(id);
            if (!p) continue;
            if (m.k === "take") room.send(p.ws, { t: "chalk-refused", why: "wait" });
            else p.chalkBehind = true;
          }
          continue;
        }
        for (const { id, text, refused, held: heldAt } of replies) {
          const p = room.players.get(id);
          if (!p || p.held) continue;
          if (text) room.send(p.ws, text);
          // Theirs already. Their page hears it once this home is as far as `island` was, so it never writes on an older board.
          else if (heldAt !== undefined) {
            if (last && last.seq >= heldAt && room.chalkEditor?.id === id) room.send(p.ws, { t: "chalk-lock", id });
            else room.background(sync());
          }
          // Unless they have had a newer board since.
          else if (refused !== undefined && refused === p.chalkBoard) p.chalkBehind = true;
        }
      }
    } finally { asking = false; }
  }
  function ask(a) {
    // Letting go always fits: at most one a player, and without it the board stays taken.
    if (asks.length >= ASKS && a.m.k !== "drop") return false;
    asks.push(a);
    if (!asking) room.background(sendAsks());
    return true;
  }
  const here = (p, gone = false, revoked = false) => ask({ kind: "tess-here", id: p.id, m: { gone, revoked } });

  function seatInTurn(work) {
    const turn = seatTurn.then(work);
    seatTurn = turn.catch(() => {});
    return turn;
  }
  function pushSeats() {
    if (pushing) return;
    pushing = true;
    // Read when its turn comes, so a seat granted just before it is in it.
    room.background(seatInTurn(async () => {
      pushing = false;
      await bounded(island().sharedSeats(name, mine()));
    }).catch(() => { /* The next list of seats shows the difference. */ }));
  }

  return {
    home: true, whole, receive, here, pushSeats,
    // Someone is in: the first one into an empty or woken home has everything read again.
    arrived() { if (!last || room.players.size === 1) room.background(sync()); },
    // The last one is out. The next arrival's welcome must not name anyone from a chat that has ended since.
    emptied() {
      last = null;
      woken = true;
      room.chatRosters = new Map();
      room.liveInvites?.clear();
      room.streamMasks?.clear();
      room.shared?.syncPauses?.();
      tools.chats.keep(room);
    },
    // Not while someone writes: strokes on their way would look like a difference and end the line, and a lost one shows
    // in the next one's number anyway.
    sweep() { if (room.players.size && !(last && Date.now() - wroteAt < WRITING_MS)) room.background(sync()); },
    chalk(p, m) {
      // Behind until the board has gone to their page (`chalkShow`): the word that it should can be lost as well.
      // A page from before boards had numbers is taken to have the last one it was sent.
      const edit = m.k !== "take" && m.k !== "drop";
      const asked = ask({ kind: "chalk", id: p.id, name: p.display || p.login, m: edit && m.b === undefined ? { ...m, b: p.chalkBoard } : m,
        behind: !!p.chalkBehind, ...(edit ? { at: given } : {}) });
      if (!asked) p.chalkBehind = true;
      return asked;
    },
    ready: () => !!last,
    tess: (p, m) => ask({ kind: "tess", id: p.id, m }),
    wallet: (p, zone, msg, list) => ask({ kind: "wallet", id: p.id, m: { zone, msg, list } }),
    // Whether the seat is this player's. `done` runs in the same turn, before any later list of seats is sent.
    seat: (p, id, done) => room.background(seatInTurn(async () => {
      let ok = null;
      try { ok = await bounded(island().sharedSeat(name, { id, player: p.id, name: p.display || p.login })); } catch { /* Not known. */ }
      if (!done(ok) && ok !== false) pushSeats();
    })),
    seated(id, player) {
      const p = room.players.get(player);
      return p?.cabinet?.id === id || p?.cabinetAsk?.id === id;
    },
  };
}

// Without the site roster the island and aquarium are the two voice owners.
// Only a stream host's current pause crosses. A change tells the other Room to
// read again, never to trust a delayed value from before a move or a new stream.
function paired(room, tools, shared) {
  if (room.env.SITE_VOICE === "1") return shared;
  const other = () => room.env.ROOM.getByName(room.aquarium ? "island" : "emberden-aquarium");
  let sent = "[]", wanted = "", reading = false, again = false, remote = null;
  function localPauses() {
    const flags = new Map();
    for (const id of room.streamMasks.keys()) {
      const p = room.players.get(id);
      if (p) flags.set(id, !!p.linksPaused);
    }
    return flags;
  }
  async function read() {
    reading = true;
    do {
      again = false;
      const key = wanted;
      let flags;
      try { flags = await bounded(other().sharedHostPauses()); }
      catch { flags = null; } // The ordinary sweep retries. Nothing remote is invited until verified.
      if (wanted && key === wanted && !again) {
        remote = flags;
        tools.chats.syncLinks(room);
      }
    } while (wanted && again);
    reading = false;
  }
  function readPauses() {
    if (!wanted) return;
    if (reading) again = true;
    else room.background(read());
  }
  function syncPauses() {
    const local = JSON.stringify([...localPauses()]);
    if (local !== sent) {
      sent = local;
      room.background(bounded(other().refreshHostPauses()).catch(() => {}));
    }
    const missing = [];
    if (room.players.size) for (const id of room.streamMasks.keys()) if (!room.players.has(id)) missing.push(id);
    const key = missing.join();
    if (key === wanted) return;
    wanted = key;
    remote = null;
    readPauses();
  }
  return { ...shared, localPauses, readPauses, syncPauses, hostPaused: id => remote?.get(id) !== false };
}

export function islandShared(room, tools) {
  if (!room.env?.ROOM) return null;
  if (!room.partitionedIsland) {
    if (!tools.chats.features(room).length) return null;
    if (room.aquarium) return paired(room, tools, home(room, tools));
    if (room.ctx.id?.name !== "island") return null;
    // Only chat reports cross to the aquarium. Seats, wallets, chalk and Tess stay local.
    const { cast, sync } = owner(room, tools);
    return paired(room, tools, { cast, sync });
  }
  if (room.ctx.id?.name === "island") return owner(room, tools);
  return room.islandName || room.venue || room.aquarium || room.casino && room.splitCasino ? home(room, tools) : null;
}
