// Ember Den's live tables as the server runs them (#962), hosted by game-host.js as kind "poker" with one venue a table
// ("table-1" on), so each table is a Durable Object of its own. It runs the page's own Hold'em rules
// (src/js/poker-rules.js) and seats the practice tables' NPCs where a practice table seats them (src/js/poker-carry.js
// `preseat`), so a page that walks up to a table and goes live sees the same chairs filled. The server deals: the rules
// shuffle with crypto.getRandomValues (`shuffledDeck`); the deck is kept only in this object's own storage (`save`), never
// sent to a page.
//
// Who sees what: every page gets its own state (`stateFor`), the rules' snapshot as its seat sees it. A player gets their
// own hole cards and nobody else's; a watcher (signed out, or signed in and standing) gets every hole card face down.
// Names: the rules know a person only by a seat label ("Player 3", `label`), which is all a signed-out watcher and the
// public lobby ever see; a signed-in page has the players' display names and logins (as the room gives it) laid over the labels (`named`). No page gets
// another person's account id: a person's seat id (`u<id>`) goes only to that person, everyone else gets `seat-<n>`.
// Cards turn up only when the rules make them public: the board as it is dealt, the contenders' hands at a showdown.
// Nothing here logs or reports a card (only the table's own record in storage holds them, `save`), and an NPC's think
// time (which would hint at its decision) is never sent.
//
// The table's rules (`setup`): the first person to sit at a table nobody sits at hosts it and chooses its blinds (one of
// the rules' BLINDS), its action clock (ACT_CHOICES seconds) and how many NPCs play (0 to the carry's NPC_MAX), with
// `setup { blinds, act, bots, stack }` (`stack` the starting stack, one of the rules' STACKS: the most a person sits down
// with or tops up to, and what the host's NPCs bring); the blinds and NPCs change between hands, the clock from the next turn. Until someone
// hosts, the table keeps the practice tables' NPCs (`preseat`) and deals nothing: a table of NPCs alone is played by each
// page for itself (poker-live.js), so it costs the object nothing. The first host's table deals only once they have
// chosen its rules (`setup.awaiting`), however long that takes; others may sit meanwhile, and a host gone AWAY_MS while
// choosing hands the choice to the person seated longest, as does one who leaves others waiting (`passChoice`). A host who stands hands the table to the person seated
// longest; with nobody left the table goes back to its defaults. A table whose host sent its NPCs away deals only once
// two people are funded: the rules refuse to start with fewer, and the host tries again HAND_GAP_MS on.
// `pace` is the time between hands (the rules' PACES); `deal`, from DEAL_NOW of the players, deals the next one now.
// `style { style }` (or `sit`'s `style`) is a person's chip stacking style, shown on their seat at once: it is laid over
// the rules' snapshot (`stateFor`), never put in the rules, so it bumps no version and voids no move in flight.
//
// A page sends `sit { seat }` (signed in only; an empty chair at once, a hand under way or not, as is an NPC's who is out of
// the hand; one playing it, at the next one's start), `stand` (release the seat and cash out at once, folding any hand
// in play and leaving committed chips in its pot), `refill` (back to the table's starting stack between hands; on their feet, the cashier's top-up), `settle` (on their
// feet: the free chips they were given paid back, as many as they hold, poker-bank.js) and `act { a, n, h, v }` (fold, check, call, or raise to `n`, in hand
// `h`, chosen at the table's version `v`). An act whose version is not the table's now is refused, so a repeated tap or a
// late message never plays a later turn (the seat that closes a street often opens the next); the page hears a refusal
// as the state again with `you.ack` set to that version, and holds its buttons until then. One token bucket, POKER.
//
// Presentation (poker-play.js): each state carries `play`, the hand's public events (deal, burns, board, folds, reveals,
// result, collect, shuffle) with their ids and the server times they start and end at, the page's own timings. A turn's
// clock opens only once the cards dealt for it are down, so nobody spends decision time on the dealer's; the timeline is
// kept with the hand, so a page that comes late, or back after a restart, gets the same one.
//
// Time (#959 part 12): every turn has an action clock (ACTION_MS) and, behind it, the player's time bank (BANK_MS,
// carried between hands, BANK_REFILL_MS back every BANK_EVERY hands), drawn on only if their page is connected when the
// action clock runs out. A clock that runs out checks if it may, else folds. An NPC decides at its turn's start with the rules' `botAction` (at a high roller table, `hr-p`, its table mind's `decide`, poker-mind.js), which reads only its own seat's view, and
// acts after a think time drawn for the spot, always inside its action clock. Hands come HAND_GAP_MS apart. All of it
// runs only while a page follows the table (`running`). With nobody connected the host keeps no timer. A hand with
// nobody but NPCs dealt in sleeps where it stood, and its clocks carry on from there when someone comes back. A hand a
// person is dealt into keeps its absolute deadlines: the host wakes on an alarm as each comes due (`wakeAt`), the
// disconnected people's clocks check or fold for them and the NPCs act, until the hand ends; then nothing is due and no
// alarm is set. A page that comes back finds the clocks where they would have been.
//
// Kept tables: a public table someone opens (`openTable`) is `kept`. Its last player gone, it keeps its rules and its
// NPCs' chips, and sleeps where it stood while nobody follows it, as an NPC-only hand does: a table nobody watches
// plays nothing, since every alarm it played on was a billed wake. Every DEN_CHECK_MS an alarm asks the island room
// whether anyone is still in the Ember Den (`den`, game-host.js), and nothing else. The next to sit hosts it as it
// stands. With nobody in the Ember Den and nobody seated, it goes back to the practice tables' own (`unkeep`).
//
// Chips: free, one total a player, kept in the Worker's database (poker-bank.js) between sessions and across tables. The
// server alone counts them: a page only says how many it would like to sit with. A seat starts empty and draws from the
// total (`draw`); standing pays the seat's chips back (`pay`). Both are jobs the host runs in order (`jobs`, `ran`), so a
// draw is seated only once the database has made it. A sitting (`sid`) numbers its draws (`op`), so one asked for twice, by
// a table that restarted, gives its chips once. Free chips only ever bring a total up to poker-bank.js FREE,
// or, for a player who has had BIG of them, to BIG (`full`).
// While a person is seated the account's record here (`account:<id>`, `{ sid, op, stack, owed }`) says what the seat owes,
// written at every draw and every hand's end, and which earlier sittings are not paid in yet, until the database has them
// (`owes` settles any left behind), and the
// table keeps its own record (`save`): the rules' whole state (deck, position in it, board, bets, accepted actions), the
// people, and the open turn's clock with an NPC's decision, so a restarted object carries on with the same hand, neither
// replaying nor losing a decision. The kind is `durable`: the host writes the record and the accounts' records in one
// storage put, confirmed before the state goes out, so a hand's settlement lands whole or not at all (a failed write
// resets the object to its last record, from which the hand goes on). A hand is lost only when its record is older than
// the host's RESUME_MS when the object starts again, which the wakes above make unlikely; it is then void, its players'
// records holding their stacks from before it. An NPC-only table keeps no record. `forget` drops an account's seat and its
// record (DELETE /api/me). A player whose page has gone AWAY_MS from the game sits out once no hand has them in it, the seat
// held until SIT_OUT_MS after their page went, as if they had walked off (`dropped`), and is dealt in again when their page is back (`join`), which
// loads into the chair by itself (`seatKept`, game-summaries.js `keptSeat`). A host so gone hands the table on. One with no
// chips, or alone in a private room, stands instead (with nobody left at the table, an alarm stands them EMPTY_MS on), as one
// whose account is deleted does, and the chair stays open: no NPC takes a chair a player has left.
//
// Sitting out: `sitout` and `back`. Between hands either applies at once; during a hand it is a wish (`out`: 1 to sit
// out, 2 to come back) applied as the next hand starts, so the rules' version, and with it the clock of the turn under
// way, never moves for it; asking again takes the wish back. A seat sitting out is dealt nothing, and the blinds passing
// over it are owed (the rules' `owe`), posted when it comes back. One sitting out SIT_OUT_MS stands as the next hand
// starts, its chair empty and its chips kept (`outAt`, sent as `you.releaseAt`).
//
// Watching from a chair: a sit takes the chair alone (`look`), with no chips and nothing dealt or owed, until `plan { plan:
// post | wait, chips }` (or `refill`, or `back`) draws the chips asked for and joins the game by that plan. A host's come as
// they choose the table's rules, up to its starting stack. (A `sit { post | wait }`, an older page's, draws at once.) One who never does is let go SIT_OUT_MS after sitting, as any seat sitting out is; one
// whose page has gone AWAY_MS leaves the chair empty. A chair asked for is the only one ever given.
//
// Private rooms (`suite`, poker-suites.js): live players only, so no NPC is ever seated. The first to sit hosts only if they
// may open a game. GameHost refreshes the private offer and checks the pilot again before accepting the first rules.
// Until a host sits, nobody else is given a chair. The host also chooses whether
// the game is public or private (`setup.private`), which the host object reads (`suiteTable`) to lock the room's door. A
// choice of rules passes only to another who may open a game; once the game is under way, it goes on under whoever sat longest.
//
// The game's own standings (`setup.scores`): each account that has bought in, the chips they have brought (`in`) and taken
// away (`out`), kept until the next game is opened. While it goes on everyone in the room sees them, afterwards only those in it.
// Its chips are the room's own (`house`, poker-bank.js): as many as a seat may ask for, and no player's total touched.
//
// A private room's host also chooses whether players may buy in again (`setup.rebuys`; without it each account buys in
// once a game) and whether it is a cash game or a tournament (`setup.startAt`, when it starts, 0 for cash).
//
// A tournament: everyone pays the one buy-in (`setup.stack`) and starts with it in chips, so the prize pool is the chips
// on the table and the last player holding any takes them all. Until `startAt` a seat may be given up for its chips back,
// and one paid for is kept while its player is elsewhere; whoever is not back AWAY_MS into the start is refunded. Nothing
// is dealt before then, nor until two have paid. The blinds go up a level (the rules' LEVELS) every `every` minutes,
// from the next hand. Rebuys, if any, are for a player with no chips during the first REBUY_LEVELS levels; a game down to
// one player waits REBUY_MS for one. Once it is under way nobody new sits, nobody sits out, and whoever gives up their
// seat leaves their chips to the winner (`setup.prize`); one gone AWAY_MS is checked or folded at once. With everyone
// gone EMPTY_MS it is called off, each paid the chips they hold and an equal share of `prize` (`callOff`).
//
// Claiming an NPC's chair: a `sit` in one still playing its hand at a table someone hosts claims it (`pending`), for that
// player alone, and the table says so (`claimed`, their name). The NPC plays its hand out, and the moment it folds, or its
// hand's result has been seen, it goes, its stack with it, and the chair is theirs (`seatClaims`); until then they watch. A
// player who sits in an NPC's chair leaves the table one NPC fewer, so nobody takes its place until the host adds one. A table
// nobody hosts keeps its NPCs (each page plays those for itself); the first person to sit there, in any of its chairs, ends
// their hand and hosts.
import "../../../src/js/math.js";
import { privateVenues } from "../poker-suites.js";
import "../../../src/js/poker-rules.js";
import "../../../src/js/poker-mind.js";
import "../../../src/js/poker-carry.js";
import { createPlay } from "./poker-play.js";
import { BIG, FREE, run, IDLE_MS, LINE } from "./poker-bank.js";

const RULES = globalThis.BL.pokerRules, CARRY = globalThis.BL.pokerCarry, MIND = globalThis.BL.pokerMind;
/** The floor's tables: the rules' one count of them (poker-rules.js `TABLES`). */
export const TABLE_COUNT = RULES.TABLES;
export const VENUES = Object.freeze(Array.from({ length: TABLE_COUNT }, (_, i) => `table-${i + 1}`));
// The accounts a private game's standings keep.
const SCORES = 100;
const SEATS = RULES.SEATS, BUY_IN = RULES.BUY_IN, MAX_STACK = 1000000000;
export const TICK_MS = 500, ACTION_MS = 15000, BANK_MS = 30000, BANK_REFILL_MS = 5000, BANK_EVERY = 5;
// How often a kept table nobody follows asks whether anyone is still in the Ember Den.
export const DEN_CHECK_MS = 5 * 60000;
export const HAND_GAP_MS = RULES.PACES[0] * 1000, FIRST_DEAL_MS = 2000, AWAY_MS = 30000, SIT_OUT_MS = 600000, EMPTY_MS = 120000, SETUP_MS = 60000, DEBTS = 4;
// A tournament's: how far ahead it may start, the blind levels its rebuys last, and how long it waits on the last one.
export const START_MAX_MS = 24 * 3600000, REBUY_LEVELS = 3, REBUY_MS = 30000;
// An NPC's think time by the spot, ms (#959): an easy fold or check, a call, and a raise, an all in or a river call;
// now and then a tank on a big spot. Every range ends inside ACTION_MS, so no NPC ever times out.
const THINK_EASY = [400, 1200], THINK_CALL = [800, 2000], THINK_BIG = [1600, 4000], TANK = [4000, 5800], TANK_CHANCE = 0.08;
const ACTIONS = new Set(["fold", "check", "call", "raise"]);
// Keep the four high roller tables at their existing wire indices.
const allVenues=Object.freeze([...VENUES,...privateVenues.slice(0,4),"hr-p1","hr-p2","hr-p3","hr-p4",...privateVenues.slice(4)]);
/** The action clocks a table's host may choose, seconds; the default is ACTION_MS's. */
export const ACT_CHOICES = Object.freeze([10, 15, 20, 30, 45]);
const ACT_DEFAULT = ACTION_MS / 1000;
const styleOf = (v) => Number.isInteger(v) && v >= 0 && v < RULES.STYLES ? v : -1;
// No seat asked for (`pending`), and any seat.
const NONE = -2, ANY = -1;

/** A page's message as a table reads it: false for one that is not a message at all, null for one to ignore. */
const parse = (m, high = false) => {
  if (!m || typeof m !== "object" || Array.isArray(m) || typeof m.t !== "string") return false;
  // A sit may say whether to post the big blind or wait for it (poker-rules.js `PLANS`); `plan` changes that while waiting.
  if (m.t === "sit") return { t: "sit", seat: Number.isInteger(m.seat) && m.seat >= 0 && m.seat < SEATS ? m.seat : ANY, plan: m.plan === "wait" || m.plan === "look" ? m.plan : "post", style: styleOf(m.style) };
  if (m.t === "style") { const style = styleOf(m.style); return style < 0 ? null : { t: "style", style }; }
  if (m.t === "setup") {
    if (!Number.isInteger(m.blinds) || m.blinds < 0 || m.blinds >= RULES.BLINDS.length || !ACT_CHOICES.includes(m.act)
      || !Number.isInteger(m.bots) || m.bots < 0 || m.bots > CARRY.NPC_MAX) return null;
    if (!(high ? RULES.HIGH_STACKS : RULES.STACKS).includes(m.stack)) return null;
    // (`pace`, the time between hands, one of the rules' PACES; an older page names none and leaves it)
    return { t: "setup", blinds: m.blinds, act: m.act, bots: m.bots, stack: m.stack, ...(Number.isInteger(m.pace) && m.pace >= 0 && m.pace < RULES.PACES.length ? { pace: m.pace } : null), ...(typeof m.private === "boolean" ? { private: m.private } : null),
      ...(typeof m.rebuys === "boolean" ? { rebuys: m.rebuys } : null),
      // (a tournament: how long until it starts, ms, and the minutes between its blind levels)
      ...(Number.isSafeInteger(m.start) && m.start >= 0 && m.start <= START_MAX_MS && RULES.LEVEL_MINUTES.includes(m.every) ? { start: m.start, every: m.every } : null) };
  }
  if (m.t === "plan") return m.plan === "post" || m.plan === "wait" ? { t: "plan", plan: m.plan, chips: Number.isSafeInteger(m.chips) && m.chips > 0 && m.chips <= MAX_STACK ? m.chips : 0 } : null;
  if (m.t === "stand" && m.h !== undefined) return Number.isSafeInteger(m.h) && m.h >= 0 ? { t: "stand", h: m.h } : null;
  if (m.t === "balance" || m.t === "stand" || m.t === "refill" || m.t === "sitout" || m.t === "back" || m.t === "walk" || m.t === "show" || m.t === "deal" || m.t === "settle") return { t: m.t };
  if (m.t === "move") return Number.isInteger(m.seat) && m.seat >= 0 && m.seat < RULES.SEATS ? { t: "move", seat: m.seat } : null;
  if (m.t === "act") {
    if (!ACTIONS.has(m.a) || !Number.isSafeInteger(m.h) || m.h < 1 || !Number.isSafeInteger(m.v) || m.v < 0) return null;
    if (m.a === "raise" && !(Number.isSafeInteger(m.n) && m.n > 0 && m.n <= MAX_STACK)) return null;
    return { t: "act", a: m.a, n: m.a === "raise" ? m.n : 0, h: m.h, v: m.v };
  }
  return null;
};

/** Whether an account's record is a sitting's, with chips the database may be owed (one from before it kept them is not). */
const isSitting = (kept) => !!kept && typeof kept.sid === "string" && !!kept.sid && Number.isSafeInteger(kept.stack) && kept.stack >= 0 && kept.stack <= MAX_STACK && Number.isSafeInteger(kept.op);
const within = (range) => range[0] + Math.random() * (range[1] - range[0]);
/** A person's name in the rules and wherever a signed-out page looks: their seat's label. */
const label = (at) => `Player ${at + 1}`;
const PERSON = ["id", "seatId", "name", "connected", "awayAt", "stack", "bank", "hands", "standing", "forgotten", "pending", "ack", "plan", "style", "since", "out", "outAt", "look",
  "sid", "op", "done", "want", "due", "purse", "away", "rest", "full", "ends", "given", "walking", "moveTo", "movedAt", "dropped"];

const create = (now, env, name = "") => {
  const venue = String(name).split(":")[1], index = Math.max(0, allVenues.indexOf(venue));
  // Suites open with all eight places free. Keep the common snapshot layout
  // so saved hands and the public and high roller tables retain their indices.
  const suite = privateVenues.includes(venue), limit = suite ? RULES.SUITE_SEATS : SEATS;
  // With racks: chips of a person's own that do not fit on the felt under TABLE_MAX wait beside it (poker-rules.js).
  const high = venue?.startsWith("hr-p"), blinds = high ? RULES.HIGH_BLINDS : RULES.BLINDS;
  const defaultStack = high ? RULES.HIGH_STACKS[0] : BUY_IN;
  const rules = RULES.create({ racks: true, draw: true });
  // A high roller table's NPCs play from its own memory of everyone at it (poker-mind.js); the others keep the rules' own.
  const mind = high ? MIND.create() : null;
  if (mind) rules.watch(mind.hear);
  if (!suite) CARRY.preseat(rules, index);
  if(high){
    rules.setStack(defaultStack);rules.setBlinds(...blinds[0]);
    for(const p of rules.snapshot().seats)if(p?.bot)rules.rebuy(p.id,defaultStack);
  }
  // Account id → { id, seatId, name, connected, awayAt, stack (while standing), bank, hands, standing, forgotten, pending }.
  const people = new Map();
  // Account id → its record to write (null to drop it), taken by the host (`accountWrites`), and the changes to players'
  // chips for it to run (`jobs`).
  const writes = new Map();
  let queue = [];
  // What each account's record says: the seat they hold now as last kept (`held`), and every sitting here not paid in yet,
  // oldest first (`debts`), each `{ sid, op, stack }`. Both go with the table's record, so a restart pays in the same order.
  const held = new Map(), debts = new Map();
  const record = (id) => { const owed = debts.get(id) || [], seat = held.get(id); writes.set(id, seat || owed.length ? { ...seat, owed } : null); };
  // (`clock`: the time of the call under way)
  let clock = now;
  let connected = 0, pausedAt = 0, nextHandAt = 0, live = false;
  // The table's rules as its host chose them: `host` their account id (0, nobody), `blinds` an index into the rules'
  // BLINDS, `act` the action clock, s, and `bots` the NPCs wanted (-1: the practice tables' own, `preseat`).
  // (`reset`: the last host has gone and the practice tables' own NPCs are owed, from the next time no hand plays)
  // (`applied`: the count last seated; `bots` over it, the host has asked for more since, still to be seated)
  // (`awaiting`: when the first person sat at a table of NPCs alone, any hand under way ended for them, and nothing is
  // dealt until its host chooses the rules; the time the wait began, 0 for no wait)
  const setup = { host: 0, blinds: 0, act: ACT_DEFAULT, bots: -1, stack: defaultStack, pace: 0, reset: false, awaiting: 0, applied: -1, opening: false, due: 0, kept: false, private: false,
    rebuys: true, scores: [], startAt: 0, every: 10, started: false, levelAt: 0, prize: 0, waitAt: 0 };
  const tourney = () => setup.startAt > 0;
  const level = (now) => setup.blinds + (setup.started ? Math.floor(Math.max(0, now - setup.levelAt) / (setup.every * 60000)) : 0);
  const levelOf = (now) => RULES.LEVELS[Math.min(level(now), RULES.LEVELS.length - 1)];
  const rebuysOpen = (now) => setup.rebuys && (!setup.started || level(now) - setup.blinds < REBUY_LEVELS);
  // Who won the last tournament here and what, until the next game opens (kept in no record).
  let last = null;
  // (`kept`: a public table someone has opened stays as it was made, its rules and its NPCs' chips, after its last player
  // has gone, its NPCs playing on, until nobody is left in the Ember Den (`den`, from the island room): then it resets)
  const keepable = VENUES.includes(venue);
  // (unknown, as a table starts or restarts, until someone joins or the island room is asked)
  let den = false;
  // (`opening`: the first host has chosen, and the table opens once their chips come; `due`: when the choice passes to the
  // next player, with one waiting)
  // Who wants the next hand dealt now (`deal`), and the hand dealt that way, whose pages cut their dealer short (`cut`).
  // It takes DEAL_NOW of the players in the game and here, with chips on the felt; the result is always seen first.
  const DEAL_NOW = 0.5, hurried = new Set();
  let cutHand = -1;
  const dealers = () => [...people.values()].filter((q) => { const s = q.connected && !q.forgotten && !q.standing && !q.look ? seatFor(q) : null; return !!s && s.state !== "sittingOut" && s.stack > 0; });
  const hurry = () => { const all = dealers(); return { votes: all.filter((q) => hurried.has(q.id)).length, need: Math.max(1, Math.ceil(all.length * DEAL_NOW)) }; };
  const dealNow = (at) => {
    const h = hurry();
    if (rules.playing || setup.awaiting || !nextHandAt || !hurried.size || h.votes < h.need) return false;
    nextHandAt = Math.max(at, shown.over ? shown.over.seen : at); cutHand = rules.snapshot(null).hand + 1;
    return true;
  };
  // When each person sat down, for who hosts next (`since`).
  let sat = 0;
  // Whether a person may open a game here: anyone on the floor, and in a private room only those who may host one.
  const opens = (q) => !suite || !!q.mayHost;
  // The turn on the clock: the table's version it began at, its seat and seat id, whether an NPC holds it, when its
  // clock opens (its cards down, `shown.down`), when its action clock and bank run out, and when it is played (an NPC's decision `act`/`amount` after its think time, or a
  // person's clock running out). `from` is the version it opened at: `version` follows the table's while the turn stands (`still`).
  const turn = { version: -1, from: -1, seat: -1, id: "", npc: false, startAt: 0, actionAt: 0, bankAt: 0, dueAt: 0, act: "", amount: 0 };
  // What every page's dealer shows, on this clock (poker-play.js).
  const shown = createPlay();
  // An NPC's decision: the rules' own botAction against a table that only records what it would do.
  const decision = { a: "", n: 0 };
  const proxy = { snapshot: (viewer) => rules.snapshot(viewer), act: (_id, a, n) => { decision.a = a; decision.n = n || 0; } };

  const seatOf = (q) => rules.snapshot(null).seats.findIndex((s) => s && s.id === q.seatId);
  // A seated person's chips are their stack on the felt and their rack beside it; `feltOf` the stack alone.
  const seatFor = (q) => rules.snapshot(null).seats.find((x) => x && x.id === q.seatId);
  const stackOf = (q) => { const s = seatFor(q); return s ? s.stack + (s.rack || 0) + q.due : 0; };
  const feltOf = (q) => { const s = seatFor(q); return s ? s.stack : 0; };
  const personAt = (seatId) => typeof seatId === "string" && seatId[0] === "u" ? people.get(Number(seatId.slice(1))) || null : null;
  // A change that plays no turn (someone sits, joins or stands during a hand they are not in): the turn under way, its
  // clock and a move already chosen in it all stand.
  const still = (change) => { const v = rules.version, r = change(); if (turn.version === v) turn.version = rules.version; return r; };
  const dealtIn = (q) => { const s = seatFor(q); return rules.playing && !!s && s.inHand; };
  // A private room's chips are its own, never from or to a player's total (poker-bank.js).
  const house = suite ? { house: true } : null;
  // What the seat owes the player's total, kept until it is paid, with what the seat held as each hand ended that the database
  // has not heard of (`ends`, `[time, chips]`, poker-bank.js): every change sent carries it, so a write that fails, or a restart, never loses what it unlocks (BIG).
  const keep = (q, now = 0) => {
    if (q.forgotten || !q.done) return;
    if (now && !suite && q.full < BIG) q.ends = [...q.ends, [now, stackOf(q)]].slice(-LINE);
    held.set(q.id, { sid: q.sid, op: q.done, stack: stackOf(q), ...(q.ends.length ? { ends: q.ends } : null) }); record(q.id);
  };
  const heard = (q, last) => {
    const seat = held.get(q.id);
    q.ends = q.ends.filter(([at]) => at > last);
    if (seat && seat.ends) { seat.ends = q.ends; record(q.id); }
  };
  // A sitting that is over, to be paid in: the host runs it, again until the database has answered.
  const owe = (id, sid, op, stack, ends = []) => {
    const owed = debts.get(id) || [];
    if (owed.some((d) => d.sid === sid)) return;
    debts.set(id, [...owed, { sid, op, stack, ...(ends.length ? { ends } : null) }]);
    queue.push({ t: "cash", id, venue: name, ...house, sid, op, hold: 0, stack, ...(ends.length ? { ends } : null) });
  };
  const job = (t, q, more) => queue.push({ t, id: q.id, venue: name, ...house, sid: q.sid, op: q.op, hold: stackOf(q) + (seatFor(q)?.totalBet || 0), ...(q.ends.length ? { ends: q.ends } : null), ...more });
  const scoreOf = (q) => setup.scores.find((s) => s.id === q.id);
  // Chips brought to a private game. Past SCORES accounts the one longest gone from it goes.
  const bought = (q, got) => {
    const score = scoreOf(q);
    if (score) { score.in += got; return; }
    if (setup.scores.length >= SCORES) setup.scores.splice(Math.max(0, setup.scores.findIndex((s) => !(people.has(s.id) && seatOf(people.get(s.id)) >= 0))), 1);
    setup.scores.push({ id: q.id, name: q.name, login: q.login || "", in: got, out: 0 });
  };
  // Whether a player may bring chips to their seat now: in a private room, again only where its host allows it; and in a
  // tournament the whole buy-in or nothing, with none left, and after its start only as a rebuy. Nobody brings any before
  // a private room has a host who has chosen its rules, which set what a seat costs; the host's own come with them (`opening`).
  const buys = (q, now = clock) => {
    if (suite && (!setup.host || setup.awaiting && !(setup.opening && q.id === setup.host))) return false;
    if (suite && !setup.rebuys && scoreOf(q)) return false;
    if (!tourney()) return true;
    return stackOf(q) === 0 && !dealtIn(q) && (q.purse < 0 || q.purse + freeOf(q) >= setup.stack) && (!setup.started || !!scoreOf(q) && rebuysOpen(now));
  };
  // Chips from the player's total for their seat: as many as they ask for, between the table's least and its starting
  // stack. One draw at a time.
  const draw = (q, chips) => {
    // (nor any more while the database is too far behind to have paid in their last few)
    if (q.want || (debts.get(q.id) || []).length >= DEBTS || !buys(q)) return false;
    const s = seatFor(q), have = s.stack + (s.rack || 0) + q.due, least = RULES.buyRange(setup.stack, blinds[setup.blinds][1])[0];
    const want = tourney() ? setup.stack : Math.min(setup.stack, Math.max(least, chips || setup.stack)) - have;
    if (want <= 0) return false;
    q.op++; q.want = want;
    job("buy", q, { want });
    return true;
  };
  // The seat's chips, gone back to the player's total: the host pays them in, and the record of them goes once it has.
  const pay = (q, stack) => {
    held.delete(q.id);
    const score = scoreOf(q);
    // (a tournament's place given up before it starts was never played)
    if (score) { if (tourney() && !setup.started) setup.scores.splice(setup.scores.indexOf(score), 1); else score.out += stack; }
    if (!q.forgotten && (q.done || q.want)) { owe(q.id, q.sid, q.done, stack, q.ends); record(q.id); }
    q.sid = ""; q.op = q.done = q.want = q.due = 0; q.ends = []; q.away = false; q.purse = -1;
  };

  // An NPC out of the hand under way (or with none under way) gives its chair to whoever sits down in it.
  const idle = (s) => !rules.playing || !s.inHand || s.folded;
  // The last hand's result still on the table, which it is until the next deal: its seats stay as they were until then, so
  // it never names a newcomer for what the one before won.
  // (the next deal itself, `dealing`, makes what waited for it)
  let dealing = false;
  const resultShown = () => !dealing && !rules.playing && !!rules.snapshot(null).result;
  // And one the table shows out of it: a hand that is over is still the NPC's until its result has been seen.
  const finished = (s, now) => !s.inHand || s.folded || !rules.playing && !(shown.over && now < shown.over.seen);
  // Who else has claimed a chair.
  const claimant = (seat, q) => [...people.values()].find((o) => o !== q && o.pending === seat && o.connected && !o.forgotten && seatOf(o) < 0);
  // The host's NPC count down by one, for one about to leave: one fewer than sit here, since a count past those would put
  // one back in its place; or, where the host has asked for more since they were seated, one fewer than that and the chairs allow.
  const oneFewer = () => {
    const seats = rules.snapshot(null).seats, more = setup.bots > setup.applied;
    setup.bots = Math.max(0, Math.min(setup.bots, seats.filter((x) => more && !x || x && x.bot).length) - 1);
    setup.applied = more ? setup.applied - 1 : setup.bots;
  };
  const npcLeaves = (s) => { if (setup.host) oneFewer(); if (rules.playing) rules.quit(s.id); else rules.leave(s.id); };
  // An NPC whose chair a person takes gets up with its chips (`displaced`) and sits again between hands (`reseat`): in a
  // free chair nobody has asked for, else in the chair of the NPC holding the fewest chips, which leaves (or, holding
  // fewer than all of them, it leaves itself), so the table loses one NPC only when it is full.
  const displaced = [];
  const chipsOf = (s) => s.stack + (s.rack || 0);
  const displace = (s) => { displaced.push({ stack: chipsOf(s), style: s.style }); if (rules.playing) rules.quit(s.id); else rules.leave(s.id); };
  const asked = (k) => !!claimant(k, null) || [...people.values()].some((o) => o.moveTo === k);
  const reseat = (now) => {
    if (rules.playing || resultShown()) return;
    // (one NPC fewer: the host's count is those now seated, so none comes back into a chair a person has taken)
    let fewer = false;
    while (displaced.length) {
      const npc = displaced.shift(), seats = rules.snapshot(null).seats;
      if (npc.stack <= 0) { fewer = true; continue; }
      let at = seats.findIndex((x, k) => k < limit && !x && !asked(k));
      if (at < 0) {
        let low = -1;
        for (let k = 0; k < limit; k++) if (seats[k] && seats[k].bot && (low < 0 || chipsOf(seats[k]) < chipsOf(seats[low]))) low = k;
        fewer = true;
        if (low < 0 || chipsOf(seats[low]) >= npc.stack) continue;
        rules.leave(seats[low].id); at = low;
      }
      rules.join(CARRY.botId(index, at), `Bot ${at + 1}`, true, at, npc.style, npc.stack);
    }
    if (fewer && setup.host) setup.bots = setup.applied = Math.min(setup.bots, rules.snapshot(null).seats.filter((x) => x && x.bot).length);
  };
  // A person changing chairs, at most once every MOVE_MS: to an empty one, or to an NPC's, which takes theirs with its
  // chips. Between hands (`moveTo`, asked for during one, is made as the next starts); a chair another person holds or
  // has asked for is refused.
  const MOVE_MS = SIT_OUT_MS;
  const moveSeat = (q, now) => {
    const to = q.moveTo, from = seatOf(q);
    q.moveTo = -1;
    if (from < 0 || to < 0 || to >= limit || setup.started || to === from || rules.playing || resultShown() || q.movedAt && now - q.movedAt < MOVE_MS) return false;
    const there = rules.snapshot(null).seats[to];
    if (there && !there.bot || claimant(to, q)) return false;
    const npc = there ? { stack: chipsOf(there), style: there.style } : null;
    if (there) rules.leave(there.id);
    rules.move(q.seatId, to, label(to));
    if (npc && npc.stack > 0) rules.join(CARRY.botId(index, from), `Bot ${from + 1}`, true, from, npc.style, npc.stack);
    q.movedAt = now;
    return true;
  };
  // A new host chooses the first rules, including on return to a held
  // chair if the previous host left while this page was disconnected.
  const firstSetup = (q, now) => {
    setup.host = q.id;
    setup.bots = rules.snapshot(null).seats.filter((x) => x && x.bot).length;
    setup.applied = setup.bots;
    setup.awaiting = now;
    setup.scores = [];
    nextHandAt = q.outAt = 0;
  };
  const sitDown = (q, wanted, now) => {
    const seats = rules.snapshot(null).seats;
    if (wanted >= limit || setup.started || !setup.host && !opens(q)) { q.pending = NONE; return false; }
    let at = wanted >= 0 && !seats[wanted] ? wanted : -1;
    // A chair asked for is the only one given: nobody is ever put in another (an NPC's is given up between hands).
    const look = !!q.look, only = wanted >= 0;
    if (only && claimant(wanted, q)) { q.pending = NONE; return false; }
    if (at < 0 && only && seats[wanted] && !seats[wanted].bot) { q.pending = NONE; return false; }
    // A chair an NPC holds is given up to a person who asks for it, or when none was asked for and no chair is free.
    if (at < 0 && wanted >= 0 && seats[wanted] && seats[wanted].bot && idle(seats[wanted])) { displace(seats[wanted]); at = wanted; }
    if (at < 0 && !only) at = seats.findIndex((s, k) => k < limit && !s && !claimant(k, q));
    if (at < 0 && !only) { const bot = seats.findIndex((s, k) => k < limit && s && s.bot && !claimant(k, q)); if (bot >= 0 && CARRY.freeSeat(rules, bot)) at = bot; }
    if (at < 0) return false;
    rules.join(q.seatId, label(at), false, at, undefined, 0, "post");
    rules.sitOut(q.seatId);
    reseat(now);
    q.pending = NONE; q.standing = false; q.since = ++sat; q.out = 0; q.look = true;
    q.sid = crypto.randomUUID(); q.op = q.done = q.want = q.due = 0; q.away = false; q.purse = -1;
    // (a host choosing the table's rules takes as long as they like)
    q.outAt = setup.host || setup.kept ? now : 0;
    // The first person at a table nobody sits at hosts it, its rules as they stand, its NPCs as many as sit now.
    // A host of a table nobody sat at chooses its rules before anything is dealt (`setup.awaiting`), however they came
    // to the chair: a sit between hands, or a seat asked for during one and given at the next start.
    // (at a kept table, its rules stand: they host it as it is, with nothing to choose)
    if (!setup.host && setup.kept) setup.host = q.id;
    else if (!setup.host) firstSetup(q, now);
    if (look || !draw(q, 0)) job("read", q);
    return true;
  };
  // The chairs claimed, each given as its NPC is done. True when anything changed.
  const seatClaims = (now) => {
    let any = false;
    if (setup.host || setup.kept) for (const q of people.values()) {
      if (q.pending < 0 || !q.connected || q.forgotten || seatOf(q) >= 0) continue;
      const s = rules.snapshot(null).seats[q.pending];
      if (s && s.bot && !finished(s, now)) continue;
      still(() => sitDown(q, q.pending, now));
      any = true;
    }
    return any;
  };
  // Chips drawn for a seat come to it: one watching joins the game with them, and one playing is topped up between hands.
  const seatChips = (q, got) => {
    if (q.look) {
      still(() => rules.buyIn(q.seatId, got, q.plan));
      q.look = false; q.out = 0; q.outAt = 0;
    } else if (rules.playing) q.due += got;
    else rules.topUp(q.seatId, got, setup.stack);
  };
  // The host gone from their seat: the person playing longest hosts (else the one watching longest), or with nobody seated the table is as it was made.
  // (`gone`: a host whose page went, their seat held: only someone whose page is here takes over, else it stays theirs)
  const rehost = (gone = null) => {
    const host = people.get(setup.host);
    if (host && host !== gone && seatOf(host) >= 0) return;
    let next = null;
    for (const q of people.values()) if (seatOf(q) >= 0 && !q.forgotten && (!gone || q !== gone && q.connected) && (!setup.awaiting || opens(q)) && (!next || !!q.look === !!next.look && q.since < next.since || next.look && !q.look)) next = q;
    if (next) { setup.host = next.id; setup.opening = false; setup.due = 0; if (setup.awaiting) next.outAt = 0; return; }
    if (gone) return;
    if (setup.kept && den && !setup.awaiting) { setup.host = 0; setup.opening = false; setup.due = 0; return; }
    unkeep();
  };
  // The table as it was made: its rules the practice tables' own and its NPCs theirs, from the next time no hand plays.
  const unkeep = () => {
    setup.kept = false;
    setup.host = 0; setup.blinds = 0; setup.act = ACT_DEFAULT; setup.bots = -1; setup.stack = defaultStack; setup.pace = 0; setup.reset = true; setup.awaiting = setup.due = 0; setup.opening = false; setup.private = false;
    setup.rebuys = true; setup.startAt = setup.levelAt = setup.prize = setup.waitAt = 0; setup.every = 10; setup.started = false;
    applySetup();
  };
  // One table has one host, however many sit down at once: the first whose sit the server takes. With someone else here
  // waiting on their choice, a host has SETUP_MS to make it, then it passes to whoever has waited longest and they go to the
  // back of the line. True when anything changed.
  const passChoice = (now) => {
    let next = null;
    if (setup.awaiting && !setup.opening) for (const q of people.values()) if (q.id !== setup.host && q.connected && !q.forgotten && seatOf(q) >= 0 && opens(q) && (!next || q.since < next.since)) next = q;
    if (!next) { const had = !!setup.due; setup.due = 0; return had; }
    if (!setup.due) { setup.due = now + SETUP_MS; return true; }
    if (now < setup.due) return false;
    const old = people.get(setup.host);
    if (old) { old.since = ++sat; if (old.look) old.outAt = now; }
    setup.host = next.id; next.outAt = 0; setup.due = now + SETUP_MS;
    return true;
  };
  // The blinds and NPCs the setup asks for, between hands: NPCs sent away or seated to its count (the practice tables'
  // own without a host), and the blinds from the next hand.
  // The felt's limit follows the starting stack at once, hand or no hand (it reads no hand), so a seat taken or a refill
  // before the next deal racks nothing under the old one.
  const applySetup = () => {
    rules.setStack(setup.stack);
    if (rules.playing) return;
    const asked = setup.bots > setup.applied;
    setup.applied = setup.bots;
    const [small, big] = tourney() ? levelOf(clock) : blinds[setup.blinds];
    rules.setBlinds(small, big);
    if (setup.bots < 0) {
      // The last host gone: the NPCs a host added, and any holding other than a buy-in, leave, once, and the practice
      // tables' own are seated, so the next host starts from those.
      if (setup.reset) {
        setup.reset = false;
        const list = CARRY.npcSeats[index % CARRY.npcSeats.length];
        rules.snapshot(null).seats.forEach((s, k) => { if (s && s.bot && (suite || !list.includes(k) || s.stack + (s.rack || 0) !== BUY_IN)) rules.leave(s.id); });
      }
      displaced.length = 0;
      if (!suite) CARRY.preseat(rules, index);
      return;
    }
    // NPCs past the count leave; more sit down only as the host asks for them (`applied`), so the chair of a player who has
    // left stays open for the next player. The count is then those seated.
    // (an NPC moved out of its chair and waiting to sit again, `displaced`, counts as seated)
    const bots = () => rules.snapshot(null).seats.filter((x) => x && x.bot).length + displaced.length;
    // (those waiting to sit go first: none of them is at the table to remove)
    for (let n = bots(); n > setup.bots; n--) if (displaced.length) displaced.pop(); else if (!CARRY.removeBot(rules, index)) break;
    if (asked && bots() < setup.bots) CARRY.addBots(rules, index, setup.bots - bots(), setup.stack, limit);
    setup.bots = setup.applied = bots();
  };
  // Still in a tournament: holding chips, or with some in the pot of a hand not folded.
  const alive = (q) => { const s = seatFor(q); return !!s && !q.forgotten && (stackOf(q) > 0 || s.inHand && !s.folded && s.totalBet > 0); };
  // (`own`: a tournament's chips go with them, as a player its host sends away, or everyone as it is called off, instead
  // of to its winner; the last one in it takes everything)
  const standUp = (q, own = false) => {
    let stack = stackOf(q);
    if (setup.started && ![...people.values()].some((o) => o !== q && alive(o))) {
      stack += setup.prize; setup.prize = 0;
      if (stack && !q.forgotten) last = { id: q.id, name: q.name, chips: stack };
    } else if (setup.started && !own) { setup.prize += stack; stack = 0; }
    if (rules.playing) rules.quit(q.seatId);
    else rules.leave(q.seatId);
    pay(q, stack);
    q.standing = false; q.walking = false; q.dropped = false; q.out = 0; q.outAt = 0; q.look = false; q.moveTo = -1;
    if (q.id === setup.host) rehost();
  };
  // A seat's sitting out, `on` or back, at once (between hands, or as one starts).
  const sitOutNow = (q, on, now) => {
    q.out = 0; q.walking = false;
    if (on) { rules.sitOut(q.seatId); if (!q.outAt) q.outAt = now; } else { rules.back(q.seatId); q.outAt = 0; }
  };
  const sittingOut = (q) => { const s = seatFor(q); return !!s && s.state === "sittingOut"; };
  // A seat sitting out, or watching from its chair, is let go SIT_OUT_MS on, hand or no hand; one watching whose page has
  // gone, AWAY_MS on; never one coming back at the next deal (`out` 2). `releaseAt`: when the next of them is due.
  // Anyone else gone EMPTY_MS from a table nobody follows is too, where no next hand comes to stand them. A seat sitting out
  // (`keptOut`) is kept its whole SIT_OUT_MS however long its page is gone: its player is walking the Ember Den, maybe at
  // another table or the blackjack, and comes back to it.
  const keptOut = (q) => !!q.outAt && q.out !== 2 && !q.look && (sittingOut(q) || !!q.walking);
  const releaseOf = (q) => tourney() && !q.look ? Infinity : keptOut(q) ? q.outAt + SIT_OUT_MS : Math.min(q.outAt && q.out !== 2 ? q.outAt + SIT_OUT_MS : Infinity, q.connected ? Infinity : q.look ? q.awayAt + AWAY_MS : connected ? Infinity : q.awayAt + (keepsFor(q) ? SIT_OUT_MS : EMPTY_MS));
  // Whether a player's seat is held for them once their page is gone: they are in the game, with chips (a private room's
  // only while someone else is there, so an empty one closes).
  const keepsFor = (q) => !tourney() && !setup.awaiting && !q.look && !q.standing && !q.forgotten && (stackOf(q) > 0 || dealtIn(q)) && (!suite || connected > 0);
  // Gone AWAY_MS, and in no hand: held, until SIT_OUT_MS after they went. True when anyone was.
  const holdDropped = (now) => {
    let any = false;
    for (const q of people.values()) {
      if (q.connected || now - q.awayAt < AWAY_MS || seatOf(q) < 0 || dealtIn(q) || keptOut(q) || !keepsFor(q)) continue;
      still(() => sitOutNow(q, true, now));
      q.outAt = q.awayAt; q.dropped = any = true;
      if (q.id === setup.host) rehost(q);
    }
    return any;
  };
  const release = (now) => {
    let any = holdDropped(now);
    for (const q of [...people.values()]) {
      if (releaseOf(q) > now || seatOf(q) < 0 || dealtIn(q)) continue;
      still(() => standUp(q));
      any = true;
      if (!q.connected) people.delete(q.id);
    }
    return any;
  };
  const releaseAt = () => { let at = Infinity; for (const q of people.values()) if (seatOf(q) >= 0 && !dealtIn(q)) at = Math.min(at, releaseOf(q)); return at; };
  // What each seat holds after the last hand, for the chip leaderboard (poker-chips.js), each change once, and each
  // hand's end for their unlock (`ends`), or every IDLE_MS with none. Told once the hand's result has been seen, never as it ends: its cards may still be turning over.
  const told = new WeakMap();
  const tell = (now) => {
    if (suite) return;
    for (const q of people.values()) {
      if (q.forgotten || !q.done || seatOf(q) < 0) continue;
      const was = told.get(q), hold = stackOf(q), key = `${q.sid}:${q.done}:${hold}`;
      if (was && now - was.at >= IDLE_MS) keep(q, now);
      const last = Math.max(was ? was.last : 0, q.ends.length ? q.ends.at(-1)[0] : 0);
      if (was && was.key === key && was.last === last) continue;
      told.set(q, { key, last, at: now });
      job("hold", q, { op: q.done, hold });
    }
  };
  // Everyone in a tournament gone EMPTY_MS (and, before it starts, its start past): when it is called off, 0 for never.
  const callOffAt = () => {
    if (!tourney() || connected) return 0;
    const seated = [...people.values()].filter((q) => seatOf(q) >= 0);
    return seated.length ? Math.max(setup.started ? 0 : setup.startAt, ...seated.map((q) => q.awayAt)) + EMPTY_MS : 0;
  };
  const callOff = () => {
    const seated = [...people.values()].filter((q) => seatOf(q) >= 0), prize = setup.prize, share = Math.floor(prize / seated.length);
    setup.started = false; setup.prize = 0;
    seated.forEach((q, k) => { q.due += k ? share : prize - share * (seated.length - 1); standUp(q, true); people.delete(q.id); });
  };
  // Whether a tournament's next hand may be dealt now. It starts here, its players without chips leave here once they can
  // buy no more, and its last player wins here.
  const tourneyHand = (now) => {
    const seated = () => [...people.values()].filter((q) => seatOf(q) >= 0);
    if (!setup.started) {
      if (now < setup.startAt) { nextHandAt = setup.startAt; return false; }
      if (seated().some((q) => q.want) || seated().filter(alive).length < 2) { nextHandAt = now + HAND_GAP_MS; return false; }
      setup.started = true; setup.levelAt = now;
      rules.newGame();
      for (const q of seated()) if (q.look) standUp(q);
    }
    const left = seated().filter(alive);
    if (left.length < 2) {
      // (one busted who can still buy in again has REBUY_MS to)
      if (seated().some((q) => q.want || q.connected && buys(q, now))) {
        if (!setup.waitAt) setup.waitAt = now + REBUY_MS;
        if (now < setup.waitAt) { nextHandAt = setup.waitAt; return false; }
      }
      for (const q of seated()) if (!left.includes(q)) standUp(q);
      if (left[0]) standUp(left[0]);
      return false;
    }
    setup.waitAt = 0;
    for (const q of seated()) if (!left.includes(q) && !q.want && !rebuysOpen(now)) standUp(q);
    for (const q of seated()) if (!left.includes(q) && !setup.rebuys) standUp(q);
    applySetup();
    return true;
  };
  const startHand = (now) => {
    nextHandAt = 0;
    tell(now);
    // A reset owed since the last host left mid-hand, before anyone waiting sits down and hosts.
    if (setup.reset) applySetup();
    // The wishes made during the last hand, then anyone sitting out SIT_OUT_MS stands (`release`), their chair let go.
    for (const q of people.values()) {
      if (q.out && seatOf(q) >= 0 && !tourney()) sitOutNow(q, q.out === 1, now);
    }
    release(now);
    // Everyone leaving stands first, then the seats asked for are given, so who hosts never depends on the order the
    // people are kept in: a seat given at a table everyone else has just left makes its taker the host, who chooses.
    for (const q of people.values()) {
      const seated = seatOf(q) >= 0;
      if (seated && (q.forgotten || !q.standing && !q.connected && now - q.awayAt >= AWAY_MS && !keptOut(q) && !setup.started && now >= setup.startAt)) standUp(q);
      else if (seated && q.standing) standUp(q, true);
    }
    for (const q of people.values()) {
      if (seatOf(q) < 0 && q.pending !== NONE && q.connected) sitDown(q, q.pending, now);
      if ((q.forgotten || !q.connected) && seatOf(q) < 0) people.delete(q.id);
    }
    // Chairs changed during the last hand, then NPCs moved out of theirs sit again.
    dealing = true;
    try {
      for (const q of people.values()) if (q.moveTo >= 0 && seatOf(q) >= 0) moveSeat(q, now);
      reseat(now);
    } finally { dealing = false; }
    // A post or wait chosen during the last hand, applied before this one is dealt.
    for (const q of people.values()) if (q.plan && seatOf(q) >= 0) rules.choose(q.seatId, q.plan);
    applySetup();
    topUps();
    for (const s of rules.snapshot(null).seats) if (s && s.bot && s.stack === 0) rules.refill(s.id, setup.stack);
    // (a new host chooses the rules first: nothing is dealt until they do)
    if (setup.awaiting) return;
    if (tourney() && !tourneyHand(now)) return;
    if (cutHand === rules.snapshot(null).hand + 1) shown.cut(now);
    try { rules.start(); live = true; hurried.clear(); } catch { nextHandAt = now + HAND_GAP_MS; }
  };
  // The first host's table opens: every NPC on the starting stack they chose, then the first hand is dealt at once.
  const openTable = (now) => {
    setup.awaiting = setup.due = 0; setup.opening = false; setup.kept = keepable; last = null;
    applySetup();
    // (a host the chips never came for watches, as any other does)
    for (const q of people.values()) if (q.look && !q.outAt && seatOf(q) >= 0) q.outAt = now;
    // Every NPC brought down to the stack first, then every NPC topped up: a top-up makes room by cashing the richest
    // NPC down to its buy-in, which would undo one already rebought. With nobody over the stack, nine stacks fit.
    const seated = rules.snapshot(null).seats.filter((x) => x && x.bot);
    for (const x of seated) if (x.stack > setup.stack) rules.rebuy(x.id, setup.stack);
    for (const x of seated) if (x.stack < setup.stack) rules.rebuy(x.id, setup.stack);
    // (a new game on the host's rules: its first hand draws for the button)
    rules.newGame();
    startHand(now);
  };
  // Chips that came during a hand, onto the felt.
  const topUps = () => { for (const q of people.values()) if (q.due && seatOf(q) >= 0) { const got = q.due; q.due = 0; rules.topUp(q.seatId, got, setup.stack); } };
  const handEnded = (now) => {
    live = false;
    // An empty table may never deal again. Apply a reset deferred by its last hand now.
    if (setup.reset) applySetup();
    topUps();
    // (a runout's waits come before the result is shown, so the gap is counted past them: the result gets its time)
    nextHandAt = now + RULES.PACES[setup.pace] * 1000 + shown.paused;
    for (const q of people.values()) {
      if (seatOf(q) < 0 || q.look) continue;
      if (++q.hands % BANK_EVERY === 0) q.bank = Math.min(BANK_MS, q.bank + BANK_REFILL_MS);
      keep(q, now);
    }
  };

  // The clock for the turn now open, set when the table's version moves on to a new turn: it opens once the cards dealt
  // for it are on the felt. Absolute, so nothing that comes later (a reconnect, a restart) moves it.
  const syncTurn = (now) => {
    if (!rules.playing) { turn.version = -1; turn.seat = -1; turn.id = ""; return; }
    if (rules.version === turn.version) return;
    const s = rules.snapshot(null), who = s.seats[s.turn];
    turn.version = turn.from = rules.version; turn.seat = s.turn; turn.id = who ? who.id : ""; turn.npc = !!who && who.bot;
    turn.startAt = Math.max(now, shown.down); turn.actionAt = turn.startAt + setup.act * 1000; turn.bankAt = turn.actionAt;
    if (!who) return;
    if (who.bot) {
      decision.a = "";
      if (mind) { const d = mind.decide(rules, who.id); if (d) { decision.a = d.action; decision.n = d.amount || 0; } }
      else RULES.botAction(proxy, who.id);
      const view = rules.snapshot(who.id), l = view.legal, own = view.seats[view.turn];
      const big = decision.a === "raise" || decision.a === "call" && (l.call >= own.stack || view.board.length === 5);
      const range = decision.a === "fold" || decision.a === "check" ? THINK_EASY : big ? Math.random() < TANK_CHANCE ? TANK : THINK_BIG : THINK_CALL;
      turn.act = decision.a; turn.amount = decision.n; turn.dueAt = turn.startAt + within(range);
      return;
    }
    const q = personAt(who.id);
    turn.bankAt = turn.actionAt + (q ? q.bank : 0);
    turn.dueAt = !q || q.standing || q.walking || q.forgotten || setup.started && !q.connected && now - q.awayAt >= AWAY_MS ? now : turn.actionAt;
  };
  const afterChange = (now) => {
    shown.read(rules.snapshot(null), now);
    if (live && !rules.playing) handEnded(now);
    seatClaims(now);
    syncTurn(now);
  };
  // Checks if the seat may, else folds: a clock run out, or a player who has asked to stand.
  const passive = (id) => { const l = rules.snapshot(id).legal; if (l) rules.act(id, l.check ? "check" : "fold"); };
  // The turn come due: an NPC's decision, a connected player's action clock running into their bank, or a clock run out
  // (or a stand asked for) checking or folding. True when the table moved.
  const play = (now) => {
    if (turn.npc) {
      try { rules.act(turn.id, turn.act, turn.amount); } catch { passive(turn.id); }
      return true;
    }
    const q = personAt(turn.id), mine = q && !q.standing && !q.walking && !q.forgotten;
    if (mine && q.connected && now < turn.bankAt) { turn.dueAt = turn.bankAt; return false; }
    if (mine) q.bank = Math.max(0, q.bank - Math.max(0, now - turn.actionAt));
    passive(turn.id);
    return true;
  };
  // A person is dealt into the hand under way: its deadlines are absolute and never shifted.
  const peopleInHand = () => rules.playing && rules.snapshot(null).seats.some((s) => s && !s.bot && s.inHand);
  const shift = (d) => {
    if (nextHandAt) nextHandAt += d;
    // (nor do a tournament's blinds go up while nobody plays it)
    if (setup.started) { setup.levelAt += d; if (setup.waitAt) setup.waitAt += d; }
    // A hand that is over stays shown when it was: nobody who comes back sees its payout again.
    if (rules.playing) shown.shift(d);
    if (turn.seat >= 0) { turn.startAt += d; turn.actionAt += d; turn.bankAt += d; turn.dueAt += d; }
  };

  // A signed-in page's view of the labels: each seated person's display name in their place.
  const named = (game) => {
    const names = new Map();
    // (and whose Ooga they are, and whether they are leaving as the hand ends, or their page has `gone` and the seat is held for it)
    for (const s of game.seats) {
      const q = s && !s.bot ? personAt(s.id) : null;
      if (!q) continue;
      names.set(s.name, q.name);
      if (q.login) s.login = q.login;
      if (q.standing || q.forgotten) s.leaving = true; else if (!q.connected) s.gone = true;
      // (and a seat held while its player walks the Ember Den: when it is let go, for the ghost in its chair and the
      // countdown over its Ooga on every signed-in page)
      if (keptOut(q)) s.heldUntil = releaseOf(q);
    }
    if (!names.size) return;
    const swap = (text) => text.replace(/Player [1-9]/g, (m) => names.get(m) ?? m);
    for (const s of game.seats) if (s && names.has(s.name)) s.name = names.get(s.name);
    game.history = game.history.map(swap);
    if (game.result) game.result.names = game.result.names.map((n) => n && names.has(n) ? names.get(n) : n);
  };
  // An account's record of sittings that are over here (the table's own record lost, or everyone gone before the database
  // answered): what they owe is paid in. True while there is something to pay.
  const owes = (id, kept) => {
    const q = people.get(id);
    for (const d of kept ? [...(Array.isArray(kept.owed) ? kept.owed : []), kept] : []) if (isSitting(d) && !(q && q.sid === d.sid)) owe(id, d.sid, d.op, d.stack, d.ends);
    return debts.has(id);
  };
  // The free chips the database would give them now (poker-bank.js says the same as it gives them).
  const freeOf = (q) => { const s = seatFor(q); return q.away ? 0 : Math.max(0, q.full - q.purse - stackOf(q) - s.totalBet); };
  // A tournament as its pages see it: when it starts or started, its blinds' next step, what its winner takes, how many
  // are still in it, and whether a busted player may buy in again.
  const tourneyFor = (game) => {
    if (!tourney()) return null;
    const at = level(clock), top = RULES.LEVELS.length - 1;
    return { startAt: setup.startAt, every: setup.every, started: setup.started, level: Math.min(at, top) - setup.blinds + 1,
      nextAt: setup.started && at < top ? setup.levelAt + (at - setup.blinds + 1) * setup.every * 60000 : 0, next: at < top ? RULES.LEVELS[at + 1] : null,
      pool: game.seats.reduce((n, s) => n + (s ? s.stack + (s.rack || 0) + s.totalBet : 0), setup.prize), left: [...people.values()].filter(alive).length, open: rebuysOpen(clock) };
  };
  const scoresFor = (q) => !setup.host && !(q && scoreOf(q)) ? [] : setup.scores.map((s) => ({ name: s.name, login: s.login, in: s.in, out: s.out, seat: people.has(s.id) ? seatOf(people.get(s.id)) : -1 }));
  const stateFor = (p) => {
    const q = p && !p.watcher ? people.get(p.id) || null : null;
    const game = rules.snapshot(q ? q.seatId : null), seat = q ? game.seats.findIndex((s) => s && s.id === q.seatId) : -1;
    if (p && !p.watcher) named(game);
    // Each person's chosen stacking style over the rules' own (`style`), then no account id but the viewer's own leaves the table.
    game.seats.forEach((s, k) => { const o = s && !s.bot ? personAt(s.id) : null; if (o && o.style >= 0) s.style = o.style; });
    for (const o of people.values()) if (o.pending >= 0 && o.connected && seatOf(o) < 0 && game.seats[o.pending]?.bot) game.seats[o.pending].claimed = p && !p.watcher ? o.name : label(o.pending);
    game.seats.forEach((s, k) => { if (s && !s.bot && (!q || s.id !== q.seatId)) s.id = `seat-${k}`; });
    return {
      v: 1, table: index, game, watching: connected, nextHandAt: rules.playing ? 0 : nextHandAt,
      // The open turn's clocks; for an NPC only its action clock, never when it will act.
      clock: turn.seat >= 0 ? { seat: turn.seat, startAt: turn.startAt, actionAt: turn.actionAt, bankAt: turn.npc ? turn.actionAt : turn.bankAt } : null,
      // Between hands, how many have asked for the next one now and how many it takes; and a hand dealt that way.
      ...(rules.playing ? null : { hurry: hurry() }), ...(rules.playing && cutHand === game.hand ? { cut: true } : null),
      // The presentation's events with their ids and times (poker-play.js), so a page starts at the moment shown now.
      play: shown.events,
      // The table's rules (`setup`): its blinds, action clock (s) and NPC count, whether someone hosts it, and to its
      // host that they do.
      // (`hostSeat`: the host's chair, so the others seated while they choose see who the table waits on)
      setup: { blinds: setup.blinds, act: setup.act, bots: setup.bots, stack: setup.stack, pace: setup.pace, hosted: !!setup.host || setup.kept, kept: setup.kept, ...(suite ? { private: setup.private, rebuys: setup.rebuys, last: last && { name: last.name, chips: last.chips }, tourney: tourneyFor(game), scores: scoresFor(q) } : null), awaiting: !!setup.awaiting, waiting: !!setup.due,
        hostSeat: setup.host && people.has(setup.host) ? seatOf(people.get(setup.host)) : -1 },
      // `out`: a wish to sit out (1) or come back (2) at the next deal; `releaseAt`: when a seat sitting out is let go.
      you: q ? { hurried: hurried.has(q.id), host: q.id === setup.host, ...(suite ? { mayHost: opens(q), ...(p.retryHost ? { retryHost: true } : null), buys: seat >= 0 && !q.want && buys(q) } : null), seat, stack: seat >= 0 ? game.seats[seat].stack : 0, bank: q.bank,
        // The chips they may still bring to this seat (-1 not counted yet), how many of those are free, and one draw under way.
        chips: seat >= 0 && q.purse >= 0 ? q.purse + freeOf(q) : -1, free: seat >= 0 && q.purse >= 0 ? freeOf(q) : 0, buying: !!q.want,
        // All their chips but those on this seat, -1 not counted yet, and how many of those are at another table: as they last
        // drew there, since a table tells the database nothing of its hands until it pays a seat back.
        rest: !suite && q.purse >= 0 ? q.purse + q.rest + q.due : -1, afar: q.rest, pending: q.pending !== NONE, look: seat >= 0 && !!q.look, standing: q.standing, ack: q.ack,
        // Every free chip they were ever given, which the leaderboard takes off their total (-1 not known yet).
        given: !suite && q.purse >= 0 ? q.given ?? -1 : -1,
        // The total they are topped up to for free, 0 not known yet.
        full: q.purse >= 0 ? q.full : 0,
        // The cashier's answers to this connection, and what the last one gave.
        tops: q.tops || 0, topped: q.topped || 0,
        // Their settling up's answers to this connection, and what the last one paid back.
        settles: q.settles || 0, settled: q.settled || 0,
        out: q.out || 0, releaseAt: q.outAt ? q.outAt + SIT_OUT_MS : 0, moveTo: q.moveTo >= 0 ? q.moveTo : -1, moveAt: q.movedAt ? q.movedAt + MOVE_MS : 0 } : null
    };
  };

  return {
    join(p, at, kept = null) {
      clock = at;
      // (anyone here is in the Ember Den)
      den = true;
      if (connected++ === 0 && pausedAt) { if (!peopleInHand()) shift(at - pausedAt); pausedAt = 0; }
      if (!rules.playing && !nextHandAt) nextHandAt = at + FIRST_DEAL_MS;
      if (p.watcher) return;
      let q = people.get(p.id);
      if (!q) people.set(p.id, q = { id: p.id, seatId: `u${p.id}`, name: String(p.display || p.login).slice(0, 32), connected: false, awayAt: 0,
        stack: 0, bank: BANK_MS, hands: 0, standing: false, forgotten: false, pending: NONE, ack: -1, plan: "post", style: -1, since: 0, out: 0, outAt: 0, look: false,
        sid: "", op: 0, done: 0, want: 0, due: 0, purse: -1, away: false, rest: 0, full: FREE, ends: [], given: -1, dropped: false });
      q.connected = true; q.awayAt = 0; q.tops = q.topped = q.settles = q.settled = 0;
      owes(p.id, kept);
      // (kept while their page is here, never in the table's record)
      q.login = p.login; q.mayHost = !!p.mayHost;
      // (their total, for the page to show as they walk the floor)
      if (seatOf(q) < 0) { job("read", q); return false; }
      if (suite && !setup.host && !setup.kept && !q.forgotten && opens(q)) firstSetup(q, at);
      // Back in the chair held since their page went: dealt in from the next hand.
      if (q.dropped) {
        q.dropped = false;
        if (rules.playing) q.out = 2; else { still(() => sitOutNow(q, false, at)); dealNow(at); }
      }
      return true;
    },
    leave(p, at) {
      connected = Math.max(0, connected - 1);
      if (!connected) pausedAt = at;
      if (p.watcher) return;
      const q = people.get(p.id);
      if (!q) return;
      q.connected = false; q.awayAt = at; q.mayHost = false;
      // Gone while drawing on the bank: the turn is played now.
      if (turn.id === q.seatId && at >= turn.actionAt) turn.dueAt = at;
      if (seatOf(q) >= 0) { dealNow(at); return true; }
      people.delete(p.id);
    },
    /** A page's message, read by `parse`; true when the table's state should go out now. */
    message(p, m, at) {
      clock = at;
      const q = p.watcher ? null : people.get(p.id);
      if (!q || (m.t === "sit" || m.t === "move") && m.seat >= limit) return false;
      const seated = seatOf(q) >= 0;
      if (m.t === "balance") { job("read", q); return false; }
      if (m.t === "style") { const changed = q.style !== m.style; q.style = m.style; return changed && seated; }
      if (m.t === "setup") {
        if (q.id !== setup.host || !seated) return false;
        // (never more NPCs than the chairs nobody sits in: the same count asked for again asks for nobody new)
        // (a tournament's buy-in is one its host can pay; once players have bought in, only its clocks and door change)
        if (suite && setup.awaiting && m.start !== undefined && q.purse >= 0 && q.purse + freeOf(q) < m.stack) return false;
        if (m.pace !== undefined) setup.pace = m.pace;
        if (suite && m.private !== undefined) setup.private = m.private;
        setup.act = m.act;
        if (tourney() && !setup.awaiting) {
          if (m.start !== undefined && !setup.started) { setup.startAt = at + m.start; nextHandAt = setup.startAt; }
          return true;
        }
        setup.blinds = m.blinds; setup.stack = m.stack;
        if (suite && m.rebuys !== undefined) setup.rebuys = m.rebuys;
        if (suite && setup.awaiting) { setup.startAt = m.start === undefined ? 0 : at + m.start; if (m.every) setup.every = m.every; }
        setup.bots = suite ? 0 : Math.min(m.bots, rules.snapshot(null).seats.filter((x, k) => k < limit && (!x || x.bot)).length);
        if (setup.awaiting && !rules.playing) {
          q.plan = "post"; rules.setStack(setup.stack);
          setup.opening = true;
          if (q.want || draw(q, 0)) return true;
          openTable(at); afterChange(at); return true;
        }
        applySetup();
        return true;
      }
      if (m.t === "sit") {
        if (m.style >= 0) q.style = m.style;
        // Seated, but asking for another chair (one held since a page before this, or asked for and thought better of):
        // they move to it, unless they are in the hand under way or it is taken.
        const from = seated ? seatOf(q) : -1;
        if (seated && m.seat >= 0 && m.seat !== from && !dealtIn(q)) {
          const to = rules.snapshot(null).seats[m.seat];
          if (to && (!to.bot || !finished(to, at)) || claimant(m.seat, q)) return true;
          if (setup.started) return false;
          const stack = stackOf(q);
          still(() => { rules.leave(q.seatId); pay(q, stack); q.look = m.plan === "look"; q.plan = q.look ? "post" : m.plan; sitDown(q, m.seat, at); });
          return true;
        }
        // Seated: a sit takes back a stand asked for in this hand.
        if (seated) {
          if (!q.standing) return false;
          q.standing = false;
          if (turn.id === q.seatId) turn.dueAt = Math.max(at, turn.actionAt);
          return true;
        }
        q.look = m.plan === "look"; q.plan = q.look ? "post" : m.plan;
        // The first person at a table only its NPCs play: their hand ends now (every stack refunded), the person sits
        // and hosts at once, and the table waits for their rules (`openTable`).
        const first = !setup.host && !setup.kept && ![...people.values()].some((o) => seatOf(o) >= 0);
        if (first && rules.playing && !peopleInHand()) { try { rules.abort(); afterChange(at); } catch { /* no record of the deal (a restarted object): the hand plays out */ } }
        if (first && rules.playing) { q.pending = m.seat; return true; }
        // An NPC's chair, still playing its hand: claimed, unless someone else has (the page hears whose it is).
        const npc = m.seat >= 0 ? rules.snapshot(null).seats[m.seat] : null;
        if (npc && npc.bot && (setup.host || setup.kept) && !finished(npc, at)) { q.pending = claimant(m.seat, q) ? NONE : m.seat; return true; }
        if (still(() => sitDown(q, m.seat, at))) return true;
        // No chair now: an NPC's comes free between hands (one another person has taken is told to the page at once).
        const there = m.seat >= 0 ? rules.snapshot(null).seats[m.seat] : null;
        if (rules.playing && !(there && !there.bot) && !claimant(m.seat, q)) q.pending = m.seat;
        return true;
      }
      // Watching from the chair: any of these draws the chips and joins.
      if (seated && q.look && (m.t === "plan" || m.t === "refill" || m.t === "back")) {
        if (q.want || !buys(q)) return false;
        q.plan = m.t === "plan" ? m.plan : "post";
        return draw(q, m.chips || 0);
      }
      // Post or wait for the big blind: kept with the person and applied between hands (here, or as the next hand
      // starts), never during one, where a change to the rules' version would restart the turn's clock.
      if (m.t === "plan") {
        const changed = q.plan !== m.plan;
        q.plan = m.plan;
        if (!seated || rules.playing) return changed;
        rules.choose(q.seatId, m.plan);
        return true;
      }
      // Walked out of a private room: their seat given up, but for one paid for in a tournament.
      if (m.t === "suite-leave") { if (tourney() && seated && !q.look) return false; m = { t: "stand" }; }
      if (m.t === "stand" || m.t === "suite-evict") {
        // A suite host revoking access cannot force another player's hand to forfeit.
        // Their socket closes now. The table checks or folds on turn and cashes out after the hand.
        if (m.t === "suite-evict" && dealtIn(q)) {
          q.standing = true;
          if (turn.id === q.seatId) turn.dueAt = at;
          return true;
        }
        if (!seated) { const asked = q.pending !== NONE; q.pending = NONE; return asked; }
        const before = rules.snapshot(null);
        if (m.h !== undefined && m.h !== before.hand) return true;
        standUp(q, m.t === "suite-evict");
        const after = rules.snapshot(null);
        if (before.turn === after.turn && before.phase === after.phase && turn.version === before.version) turn.version = after.version;
        afterChange(at);
        dealNow(at);
        return true;
      }
      // A hand over with the player's cards face down: they may show them to the table (the rules' `show`).
      if (m.t === "show") return seated && rules.show(q.seatId);
      // The next hand dealt now, once enough of the players ask for it.
      if (m.t === "deal") {
        if (rules.playing || setup.awaiting || tourney() && !setup.started || hurried.has(q.id) || !dealers().includes(q)) return false;
        hurried.add(q.id);
        dealNow(at);
        return true;
      }
      // Another chair at this table: now between hands, else as the next starts (asked again, taken back).
      if (m.t === "move") {
        if (!seated || q.look || setup.started || q.movedAt && at - q.movedAt < MOVE_MS) return false;
        if (q.moveTo === m.seat) { q.moveTo = -1; return true; }
        const there = rules.snapshot(null).seats[m.seat];
        if (m.seat === seatOf(q) || there && !there.bot || claimant(m.seat, q)) return false;
        q.moveTo = m.seat;
        // (nor while the last hand's result is still on show: its seats are the players' who played it)
        if (!rules.playing && !resultShown()) { still(() => moveSeat(q, at)); dealNow(at); }
        return true;
      }
      // Sitting out to walk the Ember Den, the seat held SIT_OUT_MS (`keptOut`): at once between hands; in one, the hand
      // checked where it may be, else folded, at once on its turn (`walking`), and the seat
      // sat out from the next deal.
      if (m.t === "walk") {
        if (!seated || q.look || tourney()) return false;
        if (!dealtIn(q)) { if (q.out === 2) q.out = 0; if (sittingOut(q)) return false; sitOutNow(q, true, at); dealNow(at); return true; }
        q.out = 1; q.walking = true; if (!q.outAt) q.outAt = at;
        if (turn.id === q.seatId) turn.dueAt = at;
        return true;
      }
      // Sitting out and back: at once between hands, else a wish for the next deal (asked again, taken back).
      if (m.t === "sitout" || m.t === "back") {
        if (!seated || tourney()) return false;
        const on = m.t === "sitout";
        if (q.out) { if (q.walking && !sittingOut(q)) q.outAt = 0; q.out = 0; q.walking = false; return true; }
        if (sittingOut(q) === on) return false;
        if (rules.playing) { q.out = on ? 1 : 2; return true; }
        sitOutNow(q, on, at); dealNow(at);
        return true;
      }
      if (m.t === "settle") { if (!seated && q.pending === NONE) job("settle", q); return false; }
      if (m.t === "refill") {
        // On their feet, at the Ember Den's cashier: their total, up to what they are topped up to for free.
        if (!seated) { if (q.pending === NONE && !(q.purse >= q.full)) job("top", q); return false; }
        if (suite && !stackOf(q)) return draw(q, 0);
        if (rules.playing || feltOf(q) >= setup.stack || !buys(q)) return false;
        // Their own chips beside the felt first, then from their total.
        rules.topUp(q.seatId, 0, setup.stack);
        draw(q, 0);
        return true;
      }
      if (!seated) return false;
      // Read: the page hears the state again (`you.ack`), whether the act was taken or refused.
      q.ack = m.v;
      if (m.v < turn.from || m.v > rules.version || m.h !== rules.snapshot(null).hand || turn.id !== q.seatId || q.standing) return true;
      try { rules.act(q.seatId, m.a, m.n); } catch { return true; }
      if (at > turn.actionAt) q.bank = Math.max(0, q.bank - (at - turn.actionAt));
      afterChange(at);
      return true;
    },
    /** The table to `at`: hands dealt, NPCs played and clocks run out as they come due; true on any change. */
    step(at) {
      clock = at;
      let changed = release(at);
      if (!peopleInHand() && callOffAt() && at >= callOffAt()) { callOff(); changed = true; }
      // (a tournament yet to start keeps its record fresh while nobody follows it)
      else if (!connected && tourney() && !setup.started && at >= pausedAt + DEN_CHECK_MS) changed = true;
      if (changed) dealNow(at);
      if (seatClaims(at)) changed = true;
      for (let guard = 0; guard < 64; guard++) {
        if (!rules.playing) {
          // Woken with nobody here (`wakeAt`): the hand is over, and no other is dealt.
          if (!connected) break;
          // A host gone while choosing the rules stands, their chair left empty: the choice passes to the person seated
          // longest (`rehost`), or with nobody seated the table is its NPCs' again. Nothing is dealt until a host chooses.
          if (setup.awaiting) {
            const host = people.get(setup.host);
            if (host && (host.forgotten || !host.connected && at - host.awayAt >= AWAY_MS)) { standUp(host); people.delete(host.id); changed = true; continue; }
            if (passChoice(at)) changed = true;
            break;
          }
          // Nobody seated: the NPCs alone deal nothing here (each page plays them for itself).
          // A seat asked for during the last hand by someone still here is given now (its taker hosting and choosing):
          // the hand's start that would have given it never comes to a table nobody sits at.
          if (!setup.host && !setup.kept) {
            let given = false;
            for (const q of people.values()) if (seatOf(q) < 0 && q.pending !== NONE && q.connected && sitDown(q, q.pending, at)) given = true;
            if (!given) break;
            changed = true;
            continue;
          }
          if (!nextHandAt) nextHandAt = at + FIRST_DEAL_MS;
          if (tourney() && !setup.started && at < setup.startAt) nextHandAt = setup.startAt;
          if (at < nextHandAt) { if (shown.over && at >= shown.over.seen) tell(at); break; }
          startHand(at);
          changed = true;
          afterChange(at);
          continue;
        }
        // (a hand nobody but NPCs is dealt into sleeps while nobody follows the table, even woken for the den's check)
        if (!connected && !peopleInHand()) break;
        syncTurn(at);
        if (turn.seat < 0 || at < turn.dueAt) break;
        if (!play(at)) continue;
        changed = true;
        afterChange(at);
      }
      // Moved with nobody here (an alarm): the pause a return shifts by is from now, not from when the last page left.
      if (changed && !connected) pausedAt = at;
      return changed;
    },
    /** Until when (ms) account `id`'s chair is kept with their page gone, 0 for none, nor one they walked away from. */
    seatKept(id) {
      const q = people.get(id);
      if (!q || seatOf(q) < 0 || !keepsFor(q) || keptOut(q) && !q.dropped) return 0;
      return q.dropped ? releaseOf(q) : (q.connected ? clock : q.awayAt) + SIT_OUT_MS;
    },
    ownedStack(id,sid){
      const q=people.get(id);
      if(!q || q.sid!==sid || q.want || seatOf(q)<0)return null;
      return stackOf(q);
    },
    /** A private room's host (-1 for one whose account has gone) and whether its game is private. */
    suiteTable: () => ({ host: setup.host && people.get(setup.host)?.forgotten ? -1 : setup.host, locked: setup.private }),
    // Only initial setup creates a game. The seat order changes on each new sit and
    // each pass of the choice, even if it comes back to the same seated player.
    suiteChoice: id => !setup.awaiting ? null : !setup.opening && setup.host === id && people.get(id).since + 1,
    suiteOffer(id, allowed) { people.get(id).mayHost = allowed; },
    /** Whether a private room waits on a tournament yet to start, so its host object need not look in often. */
    suiteWaits: () => tourney() && !setup.started,
    suiteSettled: () => !peopleInHand() && !held.size && !debts.size && ![...people.values()].some(q=>q.pending>=0 || seatOf(q)>=0 || q.want),
    running: () => connected > 0,
    nextTickIn(at) {
      // (waiting on a host's rules, or with nobody seated, nothing comes due but a host going away)
      const due = rules.playing ? turn.seat >= 0 ? turn.dueAt : at + TICK_MS : setup.awaiting ? at + AWAY_MS : !setup.host && !setup.kept ? at + AWAY_MS : nextHandAt || at + FIRST_DEAL_MS;
      // (a claimed chair is given as its NPC's result has been seen)
      const claim = !rules.playing && shown.over && shown.over.seen > at && [...people.values()].some((q) => q.pending >= 0 && q.connected) ? shown.over.seen : Infinity;
      // (and so is what each seat holds told, for the leaderboard)
      const result = !rules.playing && setup.host && shown.over && shown.over.seen > at ? shown.over.seen : Infinity;
      return Math.max(1, Math.min(due, releaseAt(), claim, result) - at);
    },
    stateFor,
    state: () => stateFor(null),
    motion: () => false,
    /** When a hand a person is dealt into next comes due while nobody follows the table, or a seat is let go there (the host's alarm), else 0. */
    wakeAt(at) {
      if (connected) return 0;
      // (a kept table sleeps, woken only to ask after the Ember Den every DEN_CHECK_MS)
      const check = setup.kept && den && !setup.awaiting ? at + DEN_CHECK_MS : Infinity;
      const off = callOffAt(), beat = off ? Math.min(off, setup.started ? Infinity : pausedAt + DEN_CHECK_MS) : Infinity;
      if (!peopleInHand()) { const due = Math.min(releaseAt(), check, beat); return due < Infinity ? Math.max(due, 1) : 0; }
      syncTurn(at);
      return turn.seat >= 0 ? Math.max(turn.dueAt, 1) : at;
    },
    /** Whether the table is kept with nobody following it, so the host asks the island room whether anyone is still in the Ember Den. */
    kept: () => setup.kept && !connected,
    /** The island room's answer: with nobody in the Ember Den a kept table resets (its NPC hand called off, its NPCs the practice tables' own); true on a change. */
    den(on, at) {
      den = !!on;
      // (never under someone still seated: it waits for them to go, `rehost`)
      if (den || !setup.kept || [...people.values()].some((q) => seatOf(q) >= 0)) return false;
      if (rules.playing && !peopleInHand()) { try { rules.abort(); live = false; } catch { /* no record of the deal: it plays out, and resets after */ } }
      afterChange(at);
      unkeep();
      return true;
    },
    /** The table's record while a person is seated or the table is kept (null otherwise): enough to carry on the same hand after a restart. */
    save() {
      // (the mind's counts on a person go into it only while they sit here and have not deleted their account; an NPC's always)
      const remembered = (seatId) => { const q = personAt(seatId); return seatId[0] !== "u" || !!q && !q.forgotten && seatOf(q) >= 0; };
      if (!setup.kept && ![...people.values()].some((q) => seatOf(q) >= 0)) return null;
      // (a kept table with nobody seated keeps no one's id or name: its people's rows go, the chips owed stay to be paid)
      const seated = [...people.values()].some((q) => seatOf(q) >= 0);
      return { v: 1, rules: rules.dump(), people: seated ? [...people.values()].map((q) => PERSON.map((k) => q[k])) : [], turn: { ...turn }, nextHandAt, live, pausedAt, shown: shown.dump(), setup: { ...setup }, sat, held: [...held], debts: [...debts], displaced: [...displaced], ...(mind ? { mind: mind.dump(remembered) } : null) };
    },
    restore(data, at) {
      if (!data || data.v !== 1) return;
      rules.load(data.rules);
      if (mind) mind.load(data.mind);
      people.clear();
      for (const row of data.people) {
        const q = Object.fromEntries(PERSON.map((k, i) => [k, row[i]]));
        // Every socket went with the old object: whoever was here is away from now, until their page joins again.
        if (q.connected) q.awayAt = at;
        q.connected = false;
        people.set(q.id, q);
      }
      Object.assign(turn, data.turn);
      // (a record from before a turn kept the version it opened at)
      if (!Number.isSafeInteger(data.turn.from)) turn.from = turn.version;
      if (data.shown) shown.load(data.shown);
      displaced.length = 0;
      if (Array.isArray(data.displaced)) displaced.push(...data.displaced);
      nextHandAt = data.nextHandAt; live = data.live; pausedAt = data.pausedAt || at;
      // A record from before tables had rules: nobody hosts, and the first to sit again does.
      if (data.setup) Object.assign(setup, data.setup);
      // (nor had one kept before `applied` any NPCs still to be seated)
      if (data.setup && data.setup.applied === undefined) setup.applied = setup.bots;
      hurried.clear(); cutHand = -1;
      sat = Number.isSafeInteger(data.sat) ? data.sat : 0;
      // What the host had still to run is asked for again in its order: every sitting paid in before anyone draws anew.
      held.clear(); debts.clear(); queue = [];
      for (const [id, seat] of data.held || []) held.set(id, seat);
      for (const [id, owed] of data.debts || []) for (const d of owed) owe(id, d.sid, d.op, d.stack, d.ends);
      for (const q of people.values()) {
        if (!Number.isInteger(q.style)) q.style = -1; if (!Number.isSafeInteger(q.since)) q.since = 0;
        if (!q.full) q.full = FREE;
        if (!Array.isArray(q.ends)) q.ends = [];
        if (q.out !== 1 && q.out !== 2) q.out = 0; if (!Number.isSafeInteger(q.outAt)) q.outAt = 0;
        // (a record from before seat changes and walks: none asked for, none made)
        q.dropped = q.dropped === true; q.walking = q.walking === true; if (!Number.isInteger(q.moveTo)) q.moveTo = -1; if (!Number.isSafeInteger(q.movedAt)) q.movedAt = 0;
        // Seated since before players had a total (their chips there go with the seat), or a draw under way: asked for again.
        if (typeof q.sid !== "string" || !q.sid) { q.sid = crypto.randomUUID(); q.op = q.done = q.want = q.due = 0; q.away = false; q.purse = -1; }
        if (seatOf(q) >= 0) { if (q.want) job("buy", q, { want: q.want }); else if (q.purse < 0) job("read", q); }
      }
      if (!data.setup) rehost();
    },
    /** The accounts' records changed since the last call, as [account id, record] pairs (game-host.js writes them). */
    accountWrites() {
      const out = [...writes];
      writes.clear();
      return out;
    },
    /** The changes to players' chips since the last call, for the host to run in order (`run`), and each one's answer. */
    jobs() { const out = queue; queue = []; return out; },
    ran(j, r, at) {
      clock = at;
      // (a page walking the floor holds no sitting, nor does its balance)
      const q = people.get(j.id), here = !!q && q.sid === j.sid, read = (r) => { q.purse = r ? r.chips : 0; q.away = !!r && r.away; q.rest = r ? r.out : 0; q.full = r ? r.full : FREE; q.given = r ? r.given : 0; };
      if (here && r && j.ends) heard(q, j.ends.at(-1)[0]);
      // (a hand's winnings may have raised what they are topped up to)
      if (j.t === "hold") { const more = here && !!r && r.full > q.full; if (more) q.full = r.full; return more; }
      if (j.t === "cash") {
        const owed = (debts.get(j.id) || []).filter((d) => d.sid !== j.sid);
        if (owed.length) debts.set(j.id, owed); else debts.delete(j.id);
        if (!q || !q.forgotten) record(j.id);
        if (!q || q.sid) return false;
        read(r);
        return true;
      }
      if (!here) return false;
      read(r);
      if (j.t === "top") { q.tops++; q.topped = r ? r.got : 0; }
      if (j.t === "settle") { q.settles++; q.settled = r ? r.got : 0; }
      if (j.t === "buy") {
        if (!q.want || j.op !== q.op) return false;
        q.want = 0; q.done = j.op;
        if (suite && r && r.got) bought(q, r.got);
        // (a tournament takes the whole buy-in or none: short of it, or come too late, they get up with what came)
        if (r && r.got && tourney() && (r.got !== setup.stack || setup.started && !rebuysOpen(at))) { q.due += r.got; standUp(q, true); return true; }
        if (r && r.got) {
          seatChips(q, r.got); keep(q);
          if (setup.waitAt) { setup.waitAt = 0; nextHandAt = Math.min(nextHandAt, at + FIRST_DEAL_MS); }
        }
        // (the host whose chips have come: the table opens)
        if (setup.opening && q.id === setup.host && !rules.playing) { openTable(at); afterChange(at); }
      }
      return true;
    },
    owes,
    /** Drops an account (DELETE /api/me): its seat at once between hands, else at the next hand's start, its turns
     * checked or folded meanwhile, and nothing more written for it. True when the table changed. */
    forget(id, at) {
      writes.delete(id); held.delete(id); debts.delete(id);
      setup.scores = setup.scores.filter((s) => s.id !== id);
      if (last && last.id === id) last = null;
      // (and everything the table's mind learned of them, at once, seated or not)
      if (mind) mind.forget("u" + id);
      const q = people.get(id);
      if (!q) return false;
      q.forgotten = true; q.pending = NONE;
      if (seatOf(q) < 0) { people.delete(id); return false; }
      if (!rules.playing) { standUp(q); people.delete(id); return true; }
      if (turn.id === q.seatId) turn.dueAt = at;
      return true;
    },
    /** The table's public summary for the lobby: who sits where with what, the pot and the phase; never a card in hand. */
    summary(at, named = false) {
      const s = rules.snapshot(null);
      let seated = 0, free = 0;
      const seats = s.seats.map((x) => {
        if (!x) { free++; return null; }
        if (!x.bot) seated++;
        const o = !x.bot ? personAt(x.id) : null;
        const seat = { name: x.name, bot: x.bot, style: o && o.style >= 0 ? o.style : x.style, stack: x.stack, roundBet: x.roundBet, totalBet: x.totalBet, inHand: x.inHand, folded: x.folded };
        // Signed in (`named`), a seat held while its player walks the Ember Den says whose and until when.
        if (named && o && keptOut(o)) { seat.heldUntil = releaseOf(o); if (o.login) seat.login = o.login; }
        return seat;
      });
      return { v: 1, table: index, hand: s.hand, phase: s.phase, pot: s.pot, board: s.board, blinds: s.blinds, seats, people: seated, free, watching: connected, kept: setup.kept, at };
    },
    /** What the Inspector shows of a table: never a card. */
    inspect() {
      const s = rules.snapshot(null);
      return { hand: s.hand, phase: s.phase, people: s.seats.filter((x) => x && !x.bot).length, npcs: s.seats.filter((x) => x && x.bot).length, watching: connected };
    },
    debug: { rules, people, turn, setup, mind }
  };
};

export const poker = {
  id: "poker", code: 3, version: 1, venues: allVenues, publicVenues: VENUES, tickMs: TICK_MS, stateEvery: 40,
  // Anyone may watch (a signed-out page follows as a watcher); the host keeps a record for each account (`accounts`);
  // the Worker serves the tables' summaries for the lobby (`lobby`, game-summaries.js).
  // `durable`: the host writes the game's record and the accounts' records together, confirmed before the state goes out.
  watchers: true, accounts: true, lobby: true, durable: true,
  // At most 24 watchers a table; the other sockets are signed-in players', and a player takes a watcher's place.
  limits: { sockets: 48, watchers: 24, chars: 160 },
  buckets: { poker: { rate: 4, burst: 8 } },
  bucketOf: () => "poker",
  // The host runs the tables' changes to players' chips (poker-bank.js). What a seat holds is only for the leaderboard: one
  // the database does not take is let go, never holding up the changes behind it.
  run: (env, job) => job.t === "hold" ? run(env.DB, job).catch(() => null) : run(env.DB, job),
  parse, create
};
