// Tess on the island (her rig is `tess.js`). She works the island's own machines with her beam; a few seconds after a
// visitor lands, while they are still taking in the view they landed on, she notices them and comes to them, in front
// of their view and to one side, or ahead of the Ooga they drive. One who moves the view or their Ooga first is busy
// with the island, and she leaves them be. A visitor who is not signed in gets a quick look round the island; a signed-in one, once the page knows who
// they are, gets what is new since their last visit in this browser, and nothing at all when nothing is. A tour stops
// at each landmark: the view glides there each time the visitor goes on (the camera moves only on input), and she flies
// ahead and points her soft beam at it. She greets once a page, and offers the island tour unasked only until this
// browser has answered it; a tap on her brings it at any time. The view is the visitor's again when the tour ends.
// Under her offer a visitor can type a question (#270). The page answers what it knows by itself (`answer`): a place
// becomes a trip there and back, and a few common questions have their own lines. One it can't answer goes to the
// page's Worker, which asks Claude (`/api/tess`), where the Worker says it can (`net.state.tess`); elsewhere, and when
// that fails, she says her offline line.
//
// Another place she guides hands `create` its own tables as `guide` (the Lightning Jet Hangar's `hangar-guide.js`): its
// stops, lines, work spots, answers and suggestions, what she calls it, the keys she remembers it by, and what the
// Worker hears it is about; it has no news, and offers its tour to everyone until this browser has answered it.
//
// Deprecated for now: her pop-up (the greeting, the offer with its tour and questions, and the shared queue) is off on
// the island and in the hangar until #1700 settles what replaces it. She greets nobody and can't be tapped, but can
// still be lent, and flies her round of the place's sights (`tess-round.js`: the place's own `round`, or one of its work
// spots) on the room's clock, so every live player sees her alike. `debug=1&tesspopup=1` brings the pop-up back
// (`POPUP`), with her old work spots.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const NAME = "Tess";
  const LINES = {
    greeting: "Hi! I'm Tess. New here? Want a quick look round the island?",
    again: "Want a look round the island? Or ask me about it.",
    declined: "No problem! Tap me any time for a tour.",
    pile: "This is the pile. Donations become bananas for the crew.",
    crew: "Every Ooga stands for one of the crew's contributors.",
    jumbotron: "The jumbotron shows the crew's activity, live.",
    timechain: "Out west, the Timechain Sphere: ten rooms behind one door, from a planetarium to a movie theater.",
    timechainWalls: "Walk over the bridge and pick a room at the keypad, 0 to 8. Room 9 asks for a code.",
    timechainBoards: "Room 0, the Conference Room, has the live block and mining charts and the holdings desk.",
    timechainShare: "Signed in, you share a room with whoever picks the same number. Only the Conference Room locks.",
    bca: "B.C.A., Banana Certified Accounting: the island's own accounting office.",
    bcaInside: "Gorillas walk in through its veil, put on suits and count the bananas at two walnut desks.",
    bcaMotto: "Abacuses, ledger screens, filing cabinets. Their motto: count bananas, keep receipts, build in public.",
    lab: "EntropyLab, the crew's lab. Donated bananas feed the Oogas who work there.",
    labInside: "Inside: dice to roll, cards to flip, flasks to stir and an air-gapped node.",
    labCrew: "Oogas who contributed lately are at work; the quiet ones chill or sleep.",
    bifrost: "Up the north pass, ₿IFRÖST: windows to other worlds.",
    factory: "The Lightning Factory: a live Lightning node, shown in 3D. My home!",
    factoryLines: "Each line is a channel. Payments ride through the core as glowing sats.",
    factoryForge: "The forge opens and closes channels on-chain, and tips at the kiosk come out as bananas.",
    arcade: "Ooga Arcade: games, tickets and prizes.",
    mempool: "The vine bridge leads to the Mempool island: the live Bitcoin mempool.",
    mempoolWeather: "Arriving transactions make its weather, from dry to downpour.",
    mempoolLake: "Everything waiting fills its lake. A deep backlog floods the shore and spills over the cliffs.",
    mempoolBlock: "Each block strikes lightning and drops a cube of the lake into the chamber below.",
    mempoolChamber: "Down there, wall paintings read the chain out. Walk in through the hill by the bridge.",
    done: "That's the island! Off you go, and come find me any time.",
    newsDone: "That's what's new! Have fun out there.",
    cancelled: "All good. Back to work!",
    hello: "Hi! Ask me where anything is, or for a tour.",
    thanks: "Any time!",
    whoAmI: "I'm Tess, the island's guide. I work its machines and show people round.",
    donate: "Press Feed the Oogas in the Bananas donated panel: Lightning or on-chain.",
    donateKiosk: "Or tip at the Lightning Factory's kiosk and watch your sats cook into bananas.",
    controls: "W A S D moves, drag looks round, scroll zooms, and Space jumps or uses things.",
    controlsMore: "Double-click an Ooga to play it, and hold Left Shift to run.",
    controlsPhone: "On a phone, the left stick moves and the right one looks.",
    signIn: "Contributors sign in with GitHub in the Contributing Oogas panel.",
    signInPerks: "Then you drive your own Ooga, and can talk in voice and chat.",
    newsIntro: "Here's what's new:",
    takeThere: "Ask me to take you there!",
    unknown: "I don't know that one yet. Try a place, or ask me for a tour.",
    more: "Anything else? Ask away.",
    later: "I'll be at work. Tap me any time!",
    thinking: "Good question! Let me think...",
    refused: "That one's not for me. Ask me about the island!",
    resting: "I'm resting my voice until tomorrow. Ask me about a place!",
    slowDown: "One at a time! Ask me again in a minute.",
    newsKortik: "New in the Factory: Kortik's Switchboard, where a grumpy samurai routes Lightning by hand. Don't poke him!",
    newsSphereRooms: "The Timechain Sphere has rooms behind its doors now. Pick one at the keypad!",
    newsSphereTen: "Every room in the Timechain Sphere is its own place now: a planetarium, a temple, a block party, a mining museum, a movie theater and more. Pick a number at the keypad!",
    newsBca: "New at 10 o'clock: B.C.A., Banana Certified Accounting. Suited gorillas count the bananas!",
    newsMainland: "You can tip from right here now, no trip to the Factory. Your bananas fly out of its roof tube onto the pile!",
    newsPanels: "The Bananas, Oogas and Chat panels have one new look, and the Bananas panel ranks the top donors.",
    newsOnchain: "The kiosk takes tips on-chain now, as well as over Lightning, and tells you when yours confirms.",
    newsDonations: "New in the Factory: a donation kiosk. Your sats come out as bananas!",
    newsArcadeFront: "Ooga Arcade has a brand-new front.",
    newsChat: "Ooga Chat is open: it's the last pull tab on the island's drawer.",
    newsTess: "And me! I fly round the Factory now, and give tours there.",
    newsVoice: "Voice now follows you into every cave, with health bars and online dots.",
    newsDsb: "Through ₿IFRÖST, DSB Land has jetpacks and open exploring now.",
    newsRainforest: "The Mempool island is a rainforest now, round a lake as deep as the backlog.",
    newsShared: "The island is shared now: signed in, you see other players and can talk.",
    newsPoker: "Through ₿IFRÖST's poker window: Banana Poker.",
    newsBifrost: "₿IFRÖST is open: walk through the arch to other worlds.",
    newsArcade: "Ooga Arcade opened: games, tickets and prizes.",
    newsFactory: "The Lightning Factory opened: a Lightning node at work.",
    newsTimechain: "The Timechain Sphere opened out west. Walk inside!",
    repos: "Over the stone bridge past the Oogatron: Merge Rock, slowly turning, a carved totem for each of 171 open-source Bitcoin projects, sorted by kind.",
    reposLit: "Each stands as tall as Bitcoin leans on its project, and lights up for a day after its repo merges a pull request.",
    newsRepos: "Merge Rock opened off the south rim: 170 totems, one for each open-source Bitcoin project. They light up when their repos merge."
  };
  // The island tour, one stop a landmark: where the view looks from (`eye`) and at (`look`), and the lines she says
  // there. She hovers between the view and the landmark, off to its right, and her beam lands on `look`.
  const caveView = (id, distance = 23.75, height = 9.5, aim = 4.5) => {
    const angle = BL.terrain.caveClocks[id] * Math.PI / 6, x = Math.sin(angle), z = -Math.cos(angle);
    return { eye: [x * distance, height, z * distance], look: [x * BL.terrain.MEADOW, aim, z * BL.terrain.MEADOW] };
  };
  const STOPS = [
    { id: "pile", title: "The pile", eye: [6, 8, 11], look: [0, 1.2, 0], lines: ["pile", "crew"] },
    { id: "jumbotron", title: "Jumbotron", eye: [7, 8, 22], look: [0, 9, 43.5], lines: ["jumbotron"] },
    { id: "repos", title: "Merge Rock", eye: [7, 12, 41], look: [0, 3, 77], lines: ["repos", "reposLit"] },
    { id: "timechain", title: "Timechain Sphere", eye: [-29, 16, 10], look: [-56, 5, 23], lines: ["timechain", "timechainWalls", "timechainBoards", "timechainShare"] },
    { id: "bca", title: "B.C.A.", ...caveView("c10"), lines: ["bca", "bcaInside", "bcaMotto"] },
    { id: "lab", title: "EntropyLab", ...caveView("c11"), lines: ["lab", "labInside", "labCrew"] },
    { id: "bifrost", title: "₿IFRÖST", eye: [3, 11, -23], look: [0, 9, -49], lines: ["bifrost"] },
    { id: "factory", title: "Lightning Factory", ...caveView("c2"), lines: ["factory", "factoryLines", "factoryForge"] },
    { id: "arcade", title: "Ooga Arcade", ...caveView("c3", 21, 7, 4), lines: ["arcade"] },
    { id: "mempool", title: "Mempool island", eye: [38, 14, 9], look: [60, 6, 21], lines: ["mempool", "mempoolWeather", "mempoolLake", "mempoolBlock", "mempoolChamber"] }
  ];
  // What is new on the island, newest first: the day it shipped, the stop it is shown at (none for what is everywhere)
  // and her line. A new feature worth showing a returning visitor is one entry here, added at the top: a visitor's news
  // is everything listed above the newest entry they were last offered.
  const NEWS = [
    { date: "2026-11-11", at: "repos", line: "newsRepos" },
    { date: "2026-11-10", at: "timechain", line: "newsSphereTen" },
    { date: "2026-10-22", at: "factory", line: "newsKortik" },
    { date: "2026-10-19", at: "timechain", line: "newsSphereRooms" },
    { date: "2026-10-18", at: "bca", line: "newsBca" },
    { date: "2026-10-17", at: "pile", line: "newsMainland" },
    { date: "2026-10-17", at: null, line: "newsPanels" },
    { date: "2026-10-16", at: "factory", line: "newsOnchain" },
    { date: "2026-10-15", at: "factory", line: "newsDonations" },
    { date: "2026-10-13", at: "arcade", line: "newsArcadeFront" },
    { date: "2026-10-12", at: null, line: "newsChat" },
    { date: "2026-10-10", at: "factory", line: "newsTess" },
    { date: "2026-10-07", at: null, line: "newsVoice" },
    { date: "2026-10-07", at: "bifrost", line: "newsDsb" },
    { date: "2026-10-05", at: "mempool", line: "newsRainforest" },
    { date: "2026-10-03", at: null, line: "newsShared" },
    { date: "2026-10-02", at: "bifrost", line: "newsPoker" },
    { date: "2026-09-29", at: "bifrost", line: "newsBifrost" },
    { date: "2026-09-29", at: "arcade", line: "newsArcade" },
    { date: "2026-09-26", at: "factory", line: "newsFactory" },
    { date: "2026-09-25", at: "timechain", line: "newsTimechain" }
  ];
  // A first signed-in visit in this browser has no last visit to count from: it sees this many of the newest.
  const FIRST_NEWS = 5;
  // Where she works with nobody to guide, near the plaza, where a newcomer looks first: hovering at `at`, her working
  // beam on `aim`.
  const WORK = [
    { at: [2.6, 3.6, 2.8], aim: [0.6, 0.9, 0.6] },
    { at: [2.4, 10, 24.6], aim: [0.6, 9, 28.2] },
    { at: [5.6, 6.6, 16.4], aim: [7.6, 5.6, 18.3] },
    { at: [7, 3, 5.6], aim: [8.8, 0.5, 7.4] },
    { at: [-2.8, 5.2, 17], aim: [-4.6, 4.2, 19.3] }
  ];
  const NOTICE_AFTER = 2.5, OFFER_TIME = 12, GLIDE = 1.8, RETURN = 1.2, VISITS = "ooga-tess-visits", TOURED = "ooga-tess-tour", QUEUE_DECLINED = "ooga-tess-queue";
  // How long she waits on the Worker's answer, and her line for each way it can say no.
  const ASK_TIME = 15000, FAILED = { refused: "refused", resting: "resting", busy: "slowDown" };
  // The view counts as moved past half a metre or about three degrees, after a second to settle on arrival and on an
  // Ooga handed to the visitor (the island hands a signed-in contributor their own).
  const SETTLE = 1, MOVED = 0.5, TURNED = 0.05;
  const pose = () => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0 });
  // A stop's view: its eye, heading at its look.
  const viewOf = (stop, out) => {
    const dx = stop.look[0] - stop.eye[0], dy = stop.look[1] - stop.eye[1], dz = stop.look[2] - stop.eye[2];
    out.x = stop.eye[0]; out.y = stop.eye[1]; out.z = stop.eye[2];
    out.yaw = Math.atan2(dx, dz); out.pitch = Math.atan2(dy, Math.hypot(dx, dz));
    return out;
  };

  // How far to the view's side she can hover `ahead` metres out and still be in it: 65% of the way to the screen's edge,
  // so a narrow (portrait) screen keeps her in view. The camera's field of view is vertical.
  const sideRoom = (camera, ahead) => 0.65 * ahead * Math.tan(camera.fov / 2) * innerWidth / innerHeight;
  // Where she hovers at each of `stops`, into `spots`: half way from the view to the landmark, up to 2.2 m to the view's
  // right (less on a narrow screen), a little up. Laid for the screen's shape as a tour starts.
  const laySpots = (camera, stops, spots) => {
    stops.forEach((stop, i) => {
      const dx = stop.look[0] - stop.eye[0], dz = stop.look[2] - stop.eye[2], d = Math.hypot(dx, dz), side = Math.min(2.2, sideRoom(camera, d * 0.5));
      spots[i][0] = stop.eye[0] + dx * 0.5 - dz / d * side;
      spots[i][1] = stop.eye[1] + (stop.look[1] - stop.eye[1]) * 0.5 + 0.4;
      spots[i][2] = stop.eye[2] + dz * 0.5 + dx / d * side;
    });
  };
  // A tour is a list of legs, each a stop (-1: where the visitor is) with its title and what she says there: its
  // lines, each starting a new bubble, and the line each bubble belongs to (`lineAt`), for her beam.
  const legOf = (stop, title, ids, lines = LINES) => ({ stop, title, text: ids.map((id) => lines[id]).join("\n"),
    lineAt: ids.flatMap((id) => BL.fx.beatsOf(lines[id]).map(() => id)) });
  // Lines about something beside a stop's landmark: while she says one she faces the middle of what the place hands
  // her under that name (`targets`) and points a beam at each of them at once, then goes back to the landmark.
  const POINT_AT = {};
  // What is new after `seen`, the newest entry last answered (its `line` and `date`; null for none yet, which gets the
  // newest few): every entry listed above it, so one added later the same day still counts. If that entry has left the
  // list, every entry dated after it.
  const freshAfter = (seen) => {
    if (!seen) return NEWS.slice(0, FIRST_NEWS);
    const at = NEWS.findIndex((n) => n.line === seen.line);
    return at >= 0 ? NEWS.slice(0, at) : NEWS.filter((n) => n.date > seen.date);
  };
  // News as legs: what is everywhere first, said where the visitor is, then each place in the island tour's order, the
  // newest of its news first.
  const legsOf = (fresh) => {
    const legs = [], here = fresh.filter((n) => !n.at).map((n) => n.line);
    if (here.length) legs.push(legOf(-1, "All over the island", here));
    STOPS.forEach((stop, i) => {
      const lines = fresh.filter((n) => n.at === stop.id).map((n) => n.line);
      if (lines.length) legs.push(legOf(i, stop.title, lines));
    });
    return legs;
  };
  // What a typed question asks, answered from what the page knows: the lines she says (`lines`), the stop a trip goes
  // to (`go`), the place it is about (`place`, for a following "take me there"), or the island tour (`tour`); null
  // when the page can't answer it. Words are matched whole, after folding case, accents and punctuation; a place is
  // named by its longest matching alias. An alias that also names an idea (`IDEAS`: Lightning, the mempool, mining)
  // takes the visitor there when they ask to go, but a question about it is left to the Worker, and "it" or "there"
  // stands for the last place only in a trip ("take me there").
  const PLACES = {
    pile: ["pile", "banana pile", "bananas pile"],
    jumbotron: ["jumbotron", "oogatron"],
    repos: ["merge rock", "repo island", "repos island", "repos", "repo", "repositories", "repository", "totem", "totems", "totem island", "stone bridge", "open source"],
    timechain: ["timechain", "timechain sphere", "sphere"],
    bca: ["bca", "b c a", "banana certified accounting", "accounting"],
    lab: ["lab", "entropylab", "entropy lab"],
    bifrost: ["bifrost", "dsb", "dsb land", "poker", "banana poker", "portal", "arch", "north pass"],
    factory: ["factory", "lightning factory", "lightning", "lightning node", "kiosk"],
    arcade: ["arcade", "ooga arcade", "games", "game", "rally", "ooga rally", "drop", "orbit", "mine", "tickets", "prizes"],
    mempool: ["mempool", "mempool island", "rainforest", "lake", "chamber", "vine bridge"]
  };
  const IDEAS = new Set(["lightning", "lightning node", "mempool", "mine", "game", "drop"]);
  const WORDS = {
    greet: ["hi", "hello", "hey", "hiya", "howdy", "yo", "gm", "good morning", "good evening"],
    thanks: ["thanks", "thank you", "thx", "ty", "cheers"],
    who: ["who are you", "what are you", "your name", "who is tess", "who s tess", "whos tess", "what is tess"],
    tour: ["tour", "show me around", "show me round", "look around", "look round", "new here"],
    trip: ["take me", "go to", "go there", "show me", "where", "how do i get", "how to get", "find", "bring me", "fly me",
      "fly to", "lead me", "get to", "head to", "walk to", "visit"],
    there: ["there", "it"],
    donate: ["donate", "donation", "donating", "tip", "tips", "tipping", "feed", "zap", "pay"],
    controls: ["the controls", "keyboard", "what keys", "which keys", "how do i play", "how to play", "how do i move", "how to move",
      "move around", "how do i walk", "walk around", "how do i jump", "how do i run", "how do i fly", "camera"],
    signIn: ["sign in", "signin", "sign up", "log in", "login", "account"],
    news: ["whats new", "what s new", "what is new", "anything new", "news", "updates", "what changed"]
  };
  const fold = (text) => ` ${String(text).toLowerCase().replace(/₿/g, "b").normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ").trim()} `;
  const has = (q, words) => words.some((w) => q.includes(` ${w} `));
  const placeIn = (q, named) => {
    let best = -1, length = 0;
    STOPS.forEach((stop, i) => {
      for (const alias of PLACES[stop.id]) {
        if (alias.length > length && !(named && IDEAS.has(alias)) && q.includes(` ${alias} `)) { best = i; length = alias.length; }
      }
    });
    return best;
  };
  const answer = (question, last = null) => {
    const q = fold(question), words = q.trim() ? q.trim().split(" ").length : 0;
    if (!words) return null;
    const reply = (lines, go = null, place = null) => ({ lines, go, place, tour: false });
    if (words <= 3 && has(q, WORDS.greet)) return reply(["hello"]);
    if (words <= 4 && has(q, WORDS.thanks)) return reply(["thanks"]);
    if (has(q, WORDS.who)) return reply(["whoAmI"]);
    if (has(q, WORDS.tour)) return { lines: [], go: null, place: null, tour: true };
    const any = placeIn(q, false), place = placeIn(q, true), trip = any >= 0 ? any : last !== null && has(q, WORDS.there) ? last : -1;
    if (trip >= 0 && has(q, WORDS.trip)) return reply(STOPS[trip].lines, trip, trip);
    if (has(q, WORDS.donate)) return reply(["donate", "donateKiosk"], null, STOPS.findIndex((stop) => stop.id === "factory"));
    if (place < 0 && has(q, WORDS.controls)) return reply(["controls", "controlsMore", "controlsPhone"]);
    if (has(q, WORDS.signIn)) return reply(["signIn", "signInPerks"]);
    if (place < 0 && has(q, WORDS.news)) return reply(["newsIntro", ...NEWS.slice(0, 3).map((n) => n.line)]);
    if (place >= 0) return reply([...STOPS[place].lines.slice(0, 2), "takeThere"], null, place);
    return null;
  };
  // What the suggestions under her offer ask: each one the page answers by itself.
  const SUGGESTIONS = ["Take me to the games", "How do I donate?", "What's the Mempool island?"];
  // The newest entry offered to each signed-in login in this browser. Kept in localStorage only; anything unreadable there
  // counts as none.
  const DAY = /^\d{4}-\d{2}-\d{2}$/;
  const visits = () => {
    try {
      const saved = JSON.parse(localStorage.getItem(VISITS) || "{}");
      if (saved && typeof saved === "object" && !Array.isArray(saved)) return saved;
    } catch { /* Unreadable: no visits. */ }
    return {};
  };
  // The newest entry a login has answered her about, or null for none. News counts as seen once the visitor answers her
  // offer (Show me or Not now), so news they ignored, or were too busy to be offered, waits for the next visit.
  const lastSeen = (login) => {
    const seen = visits()[login];
    return seen && typeof seen.line === "string" && typeof seen.date === "string" && DAY.test(seen.date) ? seen : null;
  };
  const markSeen = (login, entry) => {
    const all = visits();
    all[login] = { line: entry.line, date: entry.date };
    try { localStorage.setItem(VISITS, JSON.stringify(all)); } catch { /* A private window keeps no visits. */ }
  };
  // Whether this browser has answered her island tour, Show me or Not now: a visitor who is not signed in is then not
  // offered it again unasked. Kept in localStorage only; anything unreadable there counts as not yet.
  const toured = (key) => {
    try { return localStorage.getItem(key) === "1"; } catch { return false; }
  };
  const markToured = (key) => {
    try { localStorage.setItem(key, "1"); } catch { /* Storage unavailable: she offers it again next visit. */ }
  };
  // Under debug, `tessnews=YYYY-MM-DD` plays the signed-in greeting as if the visitor's last visit were that day: the
  // news from that day on.
  const DEBUG_NEWS = (() => {
    const params = new URLSearchParams(location.search), day = params.get("tessnews");
    return params.get("debug") === "1" && day && DAY.test(day) ? day : null;
  })();

  // Whether her deprecated pop-up is on (see the header).
  const POPUP = (() => {
    const params = new URLSearchParams(location.search);
    return params.get("debug") === "1" && params.get("tesspopup") === "1";
  })();
  // With her pop-up off, nothing of her is registered for a tap or a hover.
  const NO_INPUT = { add() {}, remove() {} };

  // The island's own tables, as another place hands its own (see the header): the place's name in her offer's heading
  // and the tour's, the box's prompt, the `world` flag that says she has greeted this page and the localStorage key that
  // says this browser has answered her tour, and what the Worker hears a question is about.
  const ISLAND_GUIDE = {
    stops: STOPS, lines: LINES, work: WORK, answer, suggestions: SUGGESTIONS, pointAt: POINT_AT, news: true,
    title: "island guide", tour: "Island tour", ask: "Ask me about the island", greeted: "tessGreeted", toured: TOURED, about: (stop) => stop.id
  };

  const create = ({ parent, input, fx, camera, pilot, visitor, world, hud, busy, coarse, quality, landing, targets = {}, guide = ISLAND_GUIDE, popup = POPUP, round = null }) => {
    const G = guide, LN = G.lines, PLACE = G.stops, VIEWS = PLACE.map((stop) => viewOf(stop, pose())), SPOTS = PLACE.map(() => [0, 0, 0]);
    const TOUR = PLACE.map((stop, i) => legOf(i, stop.title, stop.lines, LN)), WORKS = G.work;
    const rig = BL.tess.create({ parent, input: popup ? input : NO_INPUT, fx, camera, kind: "tess", coarse, quality }), position = rig.position;
    const state = {
      phase: "work", stage: "beam", timer: 3, site: 0, seen: 0, again: false, kind: "island", legs: TOUR, welcome: null,
      stop: -1, arrived: false, closing: null, holding: false, tourGuest: false, glide: 0, glideTime: GLIDE,
      login: null, newest: null, still: landing, settle: SETTLE, driven: null, asked: false, place: null, ask: null
    };
    const spot = { x: 0, y: 0, z: 0 }, home = pose(), from = pose(), to = pose();
    const net = BL.net, sharedPose = new Array(12).fill(0);
    let sharedToken = "", sharedConnection = "", queueShown = false, queueRoom = "", queueSeen = null, queueVisible = false, queueHere = true, sharedDone = "", poseAt = 0, touchAt = 0, wasShared = false, sharedIdle = false;
    const shared = () => popup && G === ISLAND_GUIDE && !!net.state.me && net.state.tessShared;
    const queue = () => net.state.tessGuide;
    const active = () => shared() && net.state.room === "live" && queue()?.phase === "active" && queue().token !== sharedDone && queue().until > net.serverNow();
    const queueAction = op => net.sendTess({ op, token: queue()?.token || "" });
    // The room takes a join or an accepted turn only from the island's own ground (tess-queue.js `eligible`), and says
    // nothing to anyone else, so a panel open off it (a tap on her, or a visitor who walked off) says so itself rather
    // than offer a button that does nothing.
    const onIsland = () => net.state.zone === "outside";
    // Not now on her greeting, kept for the account in this browser: she does not offer the queue unasked again, and a
    // tap on her still opens it.
    const declinedKey = () => `${QUEUE_DECLINED}:${net.state.me.id}`;
    const touch = () => { if (active()) queueAction("touch"); };
    position.x = WORKS[0].at[0]; position.y = WORKS[0].at[1]; position.z = WORKS[0].at[2];
    // The offer and the tour's controls live on screen, in the HUD's wood, built for the visit and removed on leave.
    const panel = document.createElement("div");
    panel.className = "greeter-menu";
    panel.hidden = true;
    const heading = document.createElement("p");
    heading.className = "greeter-menu-title";
    const go = document.createElement("button"), skip = document.createElement("button");
    go.type = skip.type = "button";
    go.className = skip.className = "greeter-choice";
    const row = document.createElement("div"), help = document.createElement("p");
    row.className = "greeter-row";
    help.className = "greeter-menu-help";
    help.setAttribute("aria-live", "polite");
    help.setAttribute("aria-atomic", "true");
    row.append(go, skip);
    // Under the offer, a question box and three suggestions, each of which the page answers by itself.
    const form = document.createElement("form"), field = document.createElement("input"), send = document.createElement("button");
    form.className = "greeter-ask";
    field.type = "text"; field.maxLength = 200; field.autocomplete = "off"; field.enterKeyHint = "send";
    field.placeholder = coarse ? "Ask me anything" : G.ask;
    field.setAttribute("aria-label", `Ask ${NAME} a question`);
    send.type = "submit"; send.className = "greeter-choice"; send.textContent = "Ask";
    form.append(field, send);
    const chips = document.createElement("div");
    chips.className = "greeter-chips";
    for (const text of G.suggestions) {
      const chip = document.createElement("button");
      chip.type = "button"; chip.className = "greeter-chip"; chip.textContent = text;
      chip.addEventListener("click", () => { chip.blur(); question(text); });
      chips.append(chip);
    }
    panel.append(heading, row, form, chips, help);
    // On the stage beside the sheet and the sticks, so it inherits the drawer's live --drawer-height that sheet.js
    // writes there for a resized drawer, and rides over the sticks that height lifts.
    const stage = document.getElementById("stage");
    if (popup) stage.append(panel);
    // A question out with the Worker: Ask and the suggestions wait until her answer is in.
    const pending = (ask) => {
      state.ask = ask; send.disabled = !!ask;
      for (const chip of chips.children) chip.disabled = !!ask;
    };
    go.addEventListener("click", () => { go.blur(); forward(); });
    skip.addEventListener("click", () => { skip.blur(); back(true); });
    // Asking blurs the box, so the keyboard folds away and her answer shows; Escape there only leaves the box. While she
    // thinks over one question, the box keeps the next as a draft.
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      if (state.ask) return;
      const text = field.value; field.value = ""; field.blur(); question(text);
    });
    field.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); field.blur(); } });
    field.addEventListener("input", touch);
    const show = (phase) => {
      state.phase = phase;
      // Moving on from her offer drops a question still out with the Worker.
      if (phase !== "offer" && state.ask) { state.ask.abort(); pending(null); }
      panel.hidden = phase !== "offer" && phase !== "tour";
      panel.classList.toggle("greeter-tour", phase === "tour");
      form.hidden = chips.hidden = phase !== "offer";
      const news = state.kind === "news";
      if (phase === "offer") {
        heading.textContent = news ? `${NAME} · what's new` : `${NAME} · ${G.title}`;
        go.textContent = "Show me"; skip.textContent = "Not now";
        help.textContent = `${coarse ? "Tap to choose, or ask" : "Enter starts · Esc closes"}${BL.net.state.tess ? "\nWhat I can't answer goes to Claude" : ""}`;
      } else if (phase === "tour" && state.kind === "trip") {
        heading.textContent = `${NAME} · ${state.legs[state.stop].title}`;
        label(); skip.textContent = "Back";
        help.textContent = coarse ? "Tap to go on · move to stop" : "Enter goes on · Esc goes back · move to stop";
      } else if (phase === "tour") {
        heading.textContent = `${news ? "What's new" : G.tour} · ${state.stop + 1} / ${state.legs.length}\n${state.legs[state.stop].title}`;
        label(); skip.textContent = "End tour";
        help.textContent = coarse ? "Tap to go on · move to stop" : "Enter goes on · Esc ends · move to stop";
      }
    };
    // Next goes on through what she says at a stop before it moves on: Finish only on the last stop's last bubble.
    const label = () => {
      go.textContent = state.stop === state.legs.length - 1 && !(state.arrived && rig.more) ? "Finish" : "Next";
    };
    const say = (id) => rig.say(LN[id]);
    // What she says at a stop, a bubble at a time: each goes on by itself, Next skips ahead, and the last stays up
    // until the tour moves on.
    const tell = () => { rig.say(state.legs[state.stop].text, true); label(); };
    // Flying to the visitor or a tour's stop she keeps her own pace `base` close by, and goes faster from far off, so
    // the trip takes about COME_TIME however far out the view is.
    const COME_TIME = 2.5, COME_MAX = 60;
    const pace = (base, x, y, z) => Math.max(base, Math.min(COME_MAX, Math.hypot(x - position.x, y - position.y, z - position.z) / COME_TIME));
    // A flight to (x, y, z) over an arc: up from where she is, over, and down onto it.
    const flyTo = (x, y, z, speed, track = false) => {
      const d = Math.hypot(x - position.x, z - position.z), rise = Math.max(2, Math.min(8, d * 0.25));
      rig.clearPath(speed, 1.2);
      if (d > 3) rig.push((position.x + x) / 2, Math.max(position.y, y) + rise, (position.z + z) / 2);
      rig.push(x, y, z);
      if (track) rig.track();
    };
    // Off to another of her machines.
    const nextSite = () => {
      let site = state.site;
      while (site === state.site) site = Math.floor(Math.random() * WORKS.length);
      state.site = site;
      const w = WORKS[site].at;
      flyTo(w[0], w[1], w[2], 4);
      state.stage = "fly";
    };
    const toWork = () => {
      if (shared()) { sharedDone = queue()?.token || ""; queueAction("cancel"); sharedToken = ""; queueShown = false; queueRoom = ""; }
      nextSite();
      show("work");
    };
    // Her work, a machine at a time: fly there, beam on it a while, rest, and on to the next.
    const work = (dt) => {
      if (state.stage === "fly") {
        if (rig.steer(dt)) { state.stage = "beam"; state.timer = 6 + Math.random() * 4; }
      } else if ((state.timer -= dt) <= 0) {
        if (state.stage === "beam") { state.stage = "rest"; state.timer = 0.6; }
        else return true;
      }
      return false;
    };
    // In front of the view and to its right, a little below its middle; or ahead of the Ooga the visitor drives, off to
    // its right at head height, where the view over its shoulder shows her.
    const placeBy = () => {
      const actor = visitor();
      if (actor) {
        const p = actor.root.position, ax = Math.sin(actor.root.rotation.y), az = Math.cos(actor.root.rotation.y);
        spot.x = p.x - az + ax * 1.8; spot.z = p.z + ax + az * 1.8; spot.y = p.y - actor.baseY + ((actor.visualHeight ?? actor.bodyHeight) || 1.2) * 0.8;
        return;
      }
      const e = camera.position, t = camera.target, fx0 = t.x - e.x, fy0 = t.y - e.y, fz0 = t.z - e.z, f = Math.hypot(fx0, fy0, fz0) || 1;
      const rx = -fz0, rz = fx0, r = Math.hypot(rx, rz) || 1, side = Math.min(1.5, sideRoom(camera, 4.2));
      spot.x = e.x + fx0 / f * 4.2 + rx / r * side; spot.y = e.y + fy0 / f * 4.2 - 0.35; spot.z = e.z + fz0 / f * 4.2 + rz / r * side;
    };
    // Who the visitor is, once the page knows: the signed-in account, or none.
    const account = () => DEBUG_NEWS ? { login: "you", display: "you" } : BL.net.state.me;
    const newsOffer = (me) => {
      const fresh = DEBUG_NEWS ? NEWS.filter((n) => n.date >= DEBUG_NEWS) : freshAfter(lastSeen(me.login));
      if (!fresh.length) return false;
      const count = fresh.length;
      state.kind = "news"; state.legs = legsOf(fresh); state.login = DEBUG_NEWS ? null : me.login; state.newest = fresh[0];
      state.welcome = `Welcome back, ${me.display || me.login}! ${count === 1 ? "One new thing" : `${count} new things`} since you were last here. Want to see?`;
      return true;
    };
    // The visit's one greeting: the island tour for a visitor who is not signed in, until this browser has answered it;
    // for a signed-in one, what is new since their last visit here, or no greeting at all when nothing is.
    const greet = () => {
      world[G.greeted] = true;
      if (shared()) { if (!toured(declinedKey())) { queueShown = true; queueRoom = ""; } return; }
      const me = G.news ? account() : null;
      if (!me) { if (toured(G.toured)) return; state.kind = "island"; state.legs = TOUR; state.welcome = null; notice(); return; }
      if (newsOffer(me)) notice();
    };
    const notice = () => { rig.flare(); show("notice"); state.timer = 1.1; };
    const approach = () => { placeBy(); flyTo(spot.x, spot.y, spot.z, pace(6, spot.x, spot.y, spot.z), true); show("approach"); };
    const offer = (text) => {
      state.timer = OFFER_TIME; state.asked = false;
      state.tourGuest = state.kind === "island" && !(G.news && account());
      rig.clearPath(3, 1); rig.push(spot.x, spot.y, spot.z); rig.track();
      rig.nod(); show("offer"); rig.say(text);
    };
    // The view's pose, read and written as an eye and a heading, eased by smoothstep with the heading turning the
    // short way round.
    const readPose = (out) => {
      const p = camera.position, t = camera.target, dx = t.x - p.x, dy = t.y - p.y, dz = t.z - p.z;
      out.x = p.x; out.y = p.y; out.z = p.z;
      out.yaw = Math.atan2(dx, dz); out.pitch = Math.atan2(dy, Math.hypot(dx, dz));
    };
    // Whether the visitor is still on the view they landed on. The camera moves only on input, and follows the Ooga
    // they drive, so a moved view is a visitor who has started on the island. Once moved, it stays so for the visit.
    const landed = pose(), looking = pose();
    const watchStill = (dt) => {
      const actor = visitor();
      if (actor !== state.driven) { state.driven = actor; state.settle = SETTLE; }
      if (state.settle > 0) { state.settle -= dt; readPose(landed); return; }
      readPose(looking);
      let turn = Math.abs(looking.yaw - landed.yaw);
      if (turn > Math.PI) turn = 2 * Math.PI - turn;
      if (Math.hypot(looking.x - landed.x, looking.y - landed.y, looking.z - landed.z) > MOVED || turn > TURNED
        || Math.abs(looking.pitch - landed.pitch) > TURNED) state.still = false;
    };
    const putPose = (a, b, k) => {
      const e = k * k * (3 - 2 * k), yaw = a.yaw + Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw)) * e;
      const pitch = a.pitch + (b.pitch - a.pitch) * e, cp = Math.cos(pitch), p = camera.position, t = camera.target;
      p.x = a.x + (b.x - a.x) * e; p.y = a.y + (b.y - a.y) * e; p.z = a.z + (b.z - a.z) * e;
      t.x = p.x + Math.sin(yaw) * cp; t.y = p.y + Math.sin(pitch); t.z = p.z + Math.cos(yaw) * cp;
    };
    const glideTo = (view, time) => {
      readPose(from);
      to.x = view.x; to.y = view.y; to.z = view.z; to.yaw = view.yaw; to.pitch = view.pitch;
      state.glide = 0; state.glideTime = time;
    };
    // A leg at a stop glides the view there while she flies ahead, and her lines start once she is there; one where the
    // visitor is keeps the view and her by them, and she starts at once.
    const visit = (index) => {
      const leg = state.legs[index];
      state.stop = index; state.arrived = leg.stop < 0;
      show("tour");
      if (leg.stop >= 0) {
        glideTo(VIEWS[leg.stop], GLIDE);
        const s = SPOTS[leg.stop];
        flyTo(s[0], s[1], s[2], pace(10, s[0], s[1], s[2]));
        rig.hush();
      } else glideTo(home, GLIDE);
      show("tour");
      if (state.arrived) tell();
    };
    // The tour takes the view and the pilot as the island's chalkboard does: inactive, the pilot lets go of held keys
    // and stops the driven Ooga's steering, fire and swing, so nothing walks on through the tour. Both come back, with
    // fresh controls, once the view is home.
    const hold = () => {
      pilot.setActive(false); pilot.controls.reset(true); input.reset();
      pilot.setExternalControl(true);
      state.holding = true;
      document.body.classList.add("tess-touring");
    };
    const release = (keepInput = false) => {
      pilot.setExternalControl(false);
      pilot.setActive(true, keepInput);
      if (!keepInput) { pilot.controls.reset(); input.reset(); }
      state.holding = false;
      document.body.classList.remove("tess-touring");
    };
    // The visitor never stops driving their Ooga: a movement (keys, a stick, a pad) while she shows them round ends the
    // tour where it is, the view is the Ooga's own again as it was, and the movement goes on to the Ooga.
    const interrupt = () => {
      rig.hush();
      release(true);
      toWork();
    };
    // Called by the scene before the pilot reads its input, so the movement that ends a tour moves the Ooga that frame
    // with its own camera back; `update` asks again for a scene that does not.
    const yieldToMovement = () => {
      if (state.holding && !lender && pilot.controls.moving()) interrupt();
    };
    // The tour keeps where the view was, to give it back.
    const startTour = () => {
      laySpots(camera, PLACE, SPOTS);
      readPose(home);
      hold();
      if (document.pointerLockElement) document.exitPointerLock();
      visit(0);
    };
    // The view glides home and she flies back to the visitor, and says her last line once she is there.
    const endTour = (line) => {
      rig.hush();
      glideTo(home, RETURN);
      state.closing = line; state.arrived = false;
      placeBy(); flyTo(spot.x, spot.y, spot.z, pace(10, spot.x, spot.y, spot.z), true);
      show("returning");
    };
    // An answer to her offer, Show me or Not now, counts its news as seen, or the island tour as answered; an offer she
    // got no answer to waits for the next visit.
    const answered = () => {
      if (state.kind === "news" && state.login) { markSeen(state.login, state.newest); state.login = null; }
      else if (state.tourGuest) markToured(G.toured);
    };
    // The panel's two buttons and their keys: on, and back out.
    const forward = () => {
      if (shared() && !active()) {
        queueAction(queue()?.phase === "ready" ? "accept" : "join");
        return;
      }
      touch();
      if (state.phase === "offer") {
        // Another actor or panel may have taken the controls since she offered. Leave its control and unread news alone.
        if (busy()) { toWork(); return; }
        answered(); startTour();
      }
      else if (state.phase === "tour") {
        // What she is saying here comes first, a bubble at a time.
        if (state.arrived && rig.next()) { label(); return; }
        if (state.stop === state.legs.length - 1) endTour(state.kind === "news" ? "newsDone" : state.kind === "trip" ? "more" : "done");
        else visit(state.stop + 1);
      }
    };
    const back = (said = false) => {
      if (shared() && !active()) {
        // Not now, pressed with no place in the queue, answers her greeting for good; Leave queue only leaves.
        const phase = queue()?.phase;
        if (said && phase !== "wait" && phase !== "ready") markToured(declinedKey());
        queueAction("cancel"); queueShown = false; queueRoom = ""; show("work"); return;
      }
      if (state.phase === "offer") { answered(); say(state.asked ? "later" : "declined"); toWork(); }
      else if (state.phase === "tour") endTour(state.kind === "trip" ? "more" : "cancelled");
    };
    // Escape waves her off while she comes over or offers, and ends a tour, before the island's own Escape.
    const escape = () => {
      if (shared() && queueShown && !active()) { back(); return true; }
      if (state.phase === "notice" || state.phase === "approach") { toWork(); return true; }
      if (state.phase === "offer" || state.phase === "tour") { back(); return true; }
      return state.phase === "returning" && state.holding;
    };
    // A typed question, answered by the page: a place is a trip there and back, a tour request starts the tour, and
    // anything else she says where she is. One the page can't answer goes to the Worker, or gets her offline line. Her
    // offer then stands again for a follow-up.
    const question = (text) => {
      if (state.phase !== "offer" || state.ask || !text.trim()) return;
      if (shared() && !active()) return;
      touch();
      // Another actor or panel may have taken the controls since she offered.
      if (busy()) { toWork(); return; }
      const a = G.answer(text, state.place);
      state.asked = true; state.timer = OFFER_TIME;
      if (!a) { if (BL.net.state.tess) consult(text); else say("unknown"); return; }
      if (a.place !== null) state.place = a.place;
      if (a.tour) {
        if (state.kind === "island") answered();
        state.kind = "island"; state.legs = TOUR; startTour();
      } else if (a.go !== null) {
        state.kind = "trip"; state.legs = [legOf(a.go, PLACE[a.go].title, a.lines, LN)]; startTour();
      } else rig.say(a.say || a.lines.map((id) => LN[id]).join("\n"));
    };
    // The Worker's answer: what she says, a line a bubble, and a place to fly the visitor to, or none. She thinks aloud
    // while it comes; one that comes after she has moved on is dropped, and a failure gets one of her own lines.
    const consult = async (text) => {
      const ask = new AbortController(), timer = setTimeout(() => ask.abort(), ASK_TIME);
      pending(ask);
      rig.flare(); rig.say(LN.thinking, true);
      let reply = null;
      try {
        const res = await fetch("/api/tess", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" },
          body: JSON.stringify({ question: text, about: G.about(state.place === null ? null : PLACE[state.place]) }), signal: ask.signal });
        reply = await res.json();
      } catch { /* Offline, too slow, dropped or no JSON: her offline line. */ }
      clearTimeout(timer);
      if (state.ask !== ask) return;
      pending(null); state.timer = OFFER_TIME;
      if (!reply || typeof reply.say !== "string") { say(FAILED[reply && reply.error] || "unknown"); return; }
      const go = PLACE.findIndex((stop) => stop.id === reply.go);
      if (go < 0) { rig.say(reply.say); return; }
      if (busy()) { rig.hush(); toWork(); return; }
      state.place = go; state.kind = "trip";
      state.legs = [{ stop: go, title: PLACE[go].title, text: reply.say, lineAt: BL.fx.beatsOf(reply.say).map(() => null) }];
      startTour();
    };
    // Back from a trip she offers again, ready for the next question, the island tour behind Show me.
    const offerAgain = () => {
      state.kind = "island"; state.legs = TOUR; state.asked = true; state.timer = OFFER_TIME;
      state.tourGuest = !(G.news && account());
      rig.clearPath(3, 1); rig.push(spot.x, spot.y, spot.z); rig.track();
      show("offer");
    };
    // A tap on her at work brings her over with the island tour; her rings flare and she nods at once, so the tap
    // shows before she arrives.
    const tap = (granted = false) => {
      if (shared() && !granted) { queueShown = true; queueRoom = ""; return; }
      if (state.phase !== "work" || busy()) return;
      world[G.greeted] = true;
      state.kind = "island"; state.legs = TOUR; state.again = true;
      state.welcome = state.login = null;
      if (granted && G.news) newsOffer(account());
      rig.flare(); rig.nod();
      placeBy(); flyTo(spot.x, spot.y, spot.z, pace(6, spot.x, spot.y, spot.z), true);
      show("approach");
    };
    const captureKey = (e) => {
      if (state.phase !== "offer" && state.phase !== "tour" || e.metaKey || e.ctrlKey || e.altKey) return;
      // Enter alone: the arrows are movement, which reaches the Ooga and ends a tour (`interrupt`).
      if (e.key !== "Enter") return;
      const target = e.target;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable || target.closest && target.closest("dialog"))) return;
      // Enter on one of her own buttons (Ask, a suggestion, Show me, Not now) presses that button.
      if (e.key === "Enter" && target instanceof Node && panel.contains(target)) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (!e.repeat) forward();
    };
    window.addEventListener("keydown", captureKey, true);
    // A place may borrow her (the hangar, while Kortik's Sis smashes the Jet):
    // while lent she drops whatever she was doing and `driver(rig, dt)` flies her; given back, she goes back to work.
    let lender = null;
    const lend = (driver) => {
      if (driver && !lender) {
        if (state.holding) release();
        rig.hush();
        rig.mode = 0; rig.aims = null;
        show("lent");
      } else if (!driver && lender) {
        rig.root.visible = true;
        rig.mode = 0;
        toWork();
      }
      lender = driver;
    };
    // Her round: she keeps to where the room's clock has her, catching up smoothly after anything that took her off it,
    // sweeps her beam over what stands there, and then looks up at whoever is nearest, if anyone is close.
    const course = popup ? null : round || BL.tessRound.create({ stops: BL.tessRound.patches(WORKS) }), on = BL.tessRound.pose();
    const CATCH_UP = 6, CATCH_MAX = 14, SNAP = 25, NEAR = 10;
    const calmMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let started = false, turned = -1, lit = -1, looked = -1, met = null;
    const nearest = (actor) => {
      let best = NEAR, found = null;
      if (actor) {
        const p = actor.root.position, d = Math.hypot(p.x - position.x, p.y - position.y, p.z - position.z);
        if (d < best) { best = d; found = p; }
      }
      for (const p of net.remotes.values()) {
        if (!p.body || p.zone !== net.state.zone) continue;
        const d = Math.hypot(p.x - position.x, p.y - position.y, p.z - position.z);
        if (d < best) { best = d; found = p; }
      }
      return found;
    };
    const patrol = (dt, elapsed) => {
      course.at(net.serverNow() / 1000, on);
      const dx = on.x - position.x, dy = on.y - position.y, dz = on.z - position.z, d = Math.hypot(dx, dy, dz);
      if (!started || d > SNAP) {
        started = true;
        position.x = on.x; position.y = on.y; position.z = on.z;
        rig.stop();
      } else if (dt > 0) {
        const step = d > 1e-6 ? Math.min(d * (1 - Math.exp(-dt * CATCH_UP)), CATCH_MAX * dt) / d : 0;
        position.x += dx * step; position.y += dy * step; position.z += dz * step;
        rig.vel.x = dx * step / dt; rig.vel.y = dy * step / dt; rig.vel.z = dz * step / dt;
      }
      const flying = on.stage === "fly", scanning = on.stage === "scan" && on.k > 0;
      rig.mode = scanning ? 1 : 0;
      if (!flying) { rig.aim.x = on.aim.x; rig.aim.y = on.aim.y; rig.aim.z = on.aim.z; }
      // Still at her stop, she faces her work, not her drift.
      rig.steady = !flying && d < 1; rig.calm = false;
      if (flying && on.flip && turned !== on.slot && on.k > 0.45) {
        turned = on.slot;
        if (on.k < 0.6 && !calmMotion.matches) rig.flip();
      }
      if (scanning && lit !== on.slot) { lit = on.slot; rig.flare(); }
      if (on.stage === "look") {
        if (looked !== on.slot) { looked = on.slot; met = nearest(visitor()); if (met) rig.nod(); }
      } else met = null;
      rig.watching = !!met;
      if (met) { rig.watch.x = met.x; rig.watch.y = met.y + 0.4; rig.watch.z = met.z; }
      rig.update(dt, elapsed);
    };
    // Queue state never carries conversation text or a view. Only the lease holder runs the private
    // guide above; other visitors follow Tess's visible pose without touching their pilot or camera.
    const sharedUpdate = (dt, elapsed) => {
      if (!shared()) {
        if (wasShared) { if (state.holding) release(); rig.hush(); sharedToken = ""; queueShown = false; queueRoom = ""; show("work"); }
        wasShared = false; return false;
      }
      if (!wasShared) { if (state.holding) release(); rig.hush(); show("work"); }
      wasShared = true;
      if (net.state.room === "live" && sharedConnection !== net.state.connectionToken) {
        sharedConnection = net.state.connectionToken; queueAction("watch");
      }
      if (active()) {
        sharedIdle = false;
        if (sharedToken !== queue().token) {
          if (busy()) { sharedDone = queue().token; queueAction("cancel"); return true; }
          if (state.holding) release();
          rig.hush(); show("work");
          sharedToken = queue().token; queueShown = true; queueRoom = ""; tap(true);
        }
        if ((state.phase === "tour" || state.phase === "returning") && elapsed - touchAt > 15) { touchAt = elapsed; touch(); }
        return false;
      }
      if (sharedToken || state.holding || state.ask) {
        if (state.holding) release();
        rig.hush(); show("work"); sharedToken = ""; queueRoom = ""; sharedIdle = false;
      }
      const q = queue(), a = q?.pose;
      rig.aims = null;
      if (a) {
        rig.clearPath(4, 1); rig.stop(); sharedIdle = false;
        const k = 1 - Math.exp(-dt * 16);
        position.x += (a[0] - position.x) * k; position.y += (a[1] - position.y) * k; position.z += (a[2] - position.z) * k;
        rig.mode = a[3]; rig.aim.x = a[4]; rig.aim.y = a[5]; rig.aim.z = a[6];
        rig.watch.x = a[7]; rig.watch.y = a[8]; rig.watch.z = a[9]; rig.watching = !!a[10]; rig.steady = !!a[11];
      } else {
        // Nobody's turn: she works her machines as she does for a signed-out visitor, each page on its own, since
        // nobody is publishing where she is.
        if (!sharedIdle) { sharedIdle = true; nextSite(); }
        if (work(dt)) nextSite();
        const w = WORKS[state.site];
        rig.mode = state.stage === "beam" ? 1 : 0; rig.aim.x = w.aim[0]; rig.aim.y = w.aim[1]; rig.aim.z = w.aim[2]; rig.watching = rig.steady = false;
      }
      rig.calm = !!q?.busy;
      // She greets only a visitor who lands on the island's own ground: one who arrives off it could not join anyway,
      // and taps her once there.
      const here = onIsland();
      if (!queueShown && !world[G.greeted] && state.still && here && !busy()) {
        watchStill(dt); state.seen += dt;
        if (state.still && state.seen > NOTICE_AFTER) greet();
      }
      if (q !== queueSeen || queueShown !== queueVisible || net.state.room !== queueRoom || here !== queueHere) {
        queueSeen = q; queueVisible = queueShown; queueRoom = net.state.room; queueHere = here; show("queue"); panel.hidden = !queueShown;
        heading.textContent = `${NAME} · island guide`;
        const ready = q?.phase === "ready", waiting = q?.phase === "wait", connected = net.state.room === "live";
        const full = !waiting && !ready && q?.count >= 32;
        go.hidden = waiting; go.disabled = !connected || full || !here;
        go.textContent = ready ? "Talk to Tess" : "Join queue";
        skip.textContent = waiting || ready ? "Leave queue" : "Not now";
        help.textContent = !connected ? "Reconnecting · your place is held for 15 seconds"
          : !here ? waiting || ready ? "Away from the island · your place is held for 15 seconds"
            : "Tess talks with visitors on the main island's ground. Walk onto it to join her queue."
          : ready ? "Your turn · choose Talk to Tess within 20 seconds. Your conversation stays private."
          : waiting ? `Your place: ${q.position} of ${q.count} · kept while you explore this island. When ready, accept within 20 seconds.`
          : full ? "The queue is full. A place will open when another visitor finishes or leaves."
          : "Talk privately with Tess, one visitor at a time. Join when you are ready.";
      }
      rig.update(dt, elapsed); return true;
    };
    const update = (dt, elapsed) => {
      if (lender) { lender(rig, dt); rig.update(dt, elapsed); return; }
      if (!popup) { patrol(dt, elapsed); return; }
      if (sharedUpdate(dt, elapsed)) return;
      go.hidden = false; go.disabled = false;
      yieldToMovement();
      const actor = visitor();
      if (state.still && (state.phase === "work" || state.phase === "notice" || state.phase === "approach")) watchStill(dt);
      // A greeting she started is dropped, without a word, when the visitor gets going first; one they asked for by a
      // tap is not.
      if (!state.still && !state.again && (state.phase === "notice" || state.phase === "approach")) { world[G.greeted] = false; toWork(); }
      switch (state.phase) {
        case "work":
          if (state.stage === "fly") {
            if (rig.steer(dt)) { state.stage = "beam"; state.timer = 6 + Math.random() * 4; }
            break;
          }
          // A newcomer gets a moment to look round, and to see her at work, before she notices them; she waits until
          // the page knows whether they are signed in.
          state.seen = world[G.greeted] || !state.still || busy() || !BL.net.state.resolved && !DEBUG_NEWS ? 0 : state.seen + dt;
          if (state.seen > NOTICE_AFTER) { greet(); if (state.phase !== "work") break; }
          if ((state.timer -= dt) <= 0) {
            if (state.stage === "beam") { state.stage = "rest"; state.timer = 0.6; }
            else toWork();
          }
          break;
        case "notice":
          if ((state.timer -= dt) <= 0) approach();
          break;
        case "approach":
          placeBy(); rig.setLast(spot.x, spot.y, spot.z); rig.steer(dt);
          if (rig.lastPoint && Math.hypot(spot.x - position.x, spot.y - position.y, spot.z - position.z) < 0.5) {
            offer(state.welcome || LN[state.again ? "again" : "greeting"]);
            state.again = false; state.welcome = null;
          }
          break;
        case "offer":
          placeBy(); rig.setLast(spot.x, spot.y, spot.z); rig.steer(dt);
          // Her offer stands for a while once she has finished asking, and for as long as a question is being written.
          if (document.activeElement === field || field.value) state.timer = OFFER_TIME;
          else if (rig.said && !state.ask && (state.timer -= dt) <= 0) { say(state.asked ? "later" : "declined"); toWork(); }
          break;
        case "tour": {
          // Where the visitor is, she keeps by them; at a stop, she flies there and starts once she is nearly in place.
          const at = state.legs[state.stop].stop;
          if (at < 0) { placeBy(); rig.clearPath(3, 1); rig.push(spot.x, spot.y, spot.z); rig.track(); }
          rig.steer(dt);
          if (!state.arrived && rig.lastPoint && Math.hypot(SPOTS[at][0] - position.x, SPOTS[at][1] - position.y, SPOTS[at][2] - position.z) < 1.5) {
            state.arrived = true;
            tell();
          }
          // Once she has said it all, the tour goes on by itself: to the next stop, or home after the last.
          else if (state.arrived && rig.said) forward();
          break;
        }
        case "returning":
          placeBy(); rig.setLast(spot.x, spot.y, spot.z); rig.steer(dt);
          if (!state.arrived) {
            if (rig.lastPoint && Math.hypot(spot.x - position.x, spot.y - position.y, spot.z - position.z) < 1.5) { state.arrived = true; say(state.closing); }
          } else if (rig.said && !state.holding) { if (state.kind === "trip") offerAgain(); else toWork(); }
          break;
      }
      // The view: gliding to a stop, held there, and gliding home, written after the pilot's own every frame; home, it is
      // the visitor's again.
      if (state.holding) {
        state.glide = Math.min(1, state.glide + dt / state.glideTime);
        putPose(from, to, state.glide);
        if (state.phase === "returning" && state.glide >= 1) release();
      }
      // What she shows: her working beam on the machine she works, her pointing beam on a stop's landmark once she is
      // there, otherwise she watches the visitor: their Ooga, or the view.
      const working = state.phase === "work" && state.stage === "beam", at = state.phase === "tour" ? state.legs[state.stop].stop : -1;
      rig.mode = working ? 1 : at >= 0 && rig.onLastLeg ? 2 : 0;
      if (working) { const a = WORKS[state.site].aim; rig.aim.x = a[0]; rig.aim.y = a[1]; rig.aim.z = a[2]; }
      else if (rig.mode === 2) {
        // At a stop, the landmark; through a line about something beside it, a beam to each of those at once.
        const speech = rig.speech, line = state.arrived && speech ? state.legs[state.stop].lineAt[speech.beat] : null;
        const list = line && G.pointAt[line] ? targets[G.pointAt[line]] : null;
        rig.aims = list && list.length ? list : null;
        if (rig.aims) {
          let x = 0, y = 0, z = 0;
          for (let i = 0; i < list.length; i++) { x += list[i].x; y += list[i].y; z += list[i].z; }
          rig.aim.x = x / list.length; rig.aim.y = y / list.length; rig.aim.z = z / list.length;
        } else { const a = PLACE[at].look; rig.aim.x = a[0]; rig.aim.y = a[1]; rig.aim.z = a[2]; }
      }
      rig.steady = state.phase === "offer" || state.phase === "tour" && at < 0;
      rig.calm = rig.steady || state.phase === "tour";
      rig.watching = state.phase !== "work";
      if (actor) { const p = actor.root.position; rig.watch.x = p.x; rig.watch.y = p.y - actor.baseY + ((actor.visualHeight ?? actor.bodyHeight) || 1.2) * 0.8; rig.watch.z = p.z; }
      else { rig.watch.x = camera.position.x; rig.watch.y = camera.position.y; rig.watch.z = camera.position.z; }
      rig.update(dt, elapsed);
      if (active() && elapsed - poseAt >= 0.25) {
        poseAt = elapsed;
        sharedPose[0] = position.x; sharedPose[1] = position.y; sharedPose[2] = position.z; sharedPose[3] = rig.mode;
        sharedPose[4] = rig.aim.x; sharedPose[5] = rig.aim.y; sharedPose[6] = rig.aim.z;
        // Without a driven Ooga the local look target is the private camera. Observers keep a neutral look.
        sharedPose[7] = actor ? rig.watch.x : position.x; sharedPose[8] = actor ? rig.watch.y : position.y; sharedPose[9] = actor ? rig.watch.z : position.z;
        sharedPose[10] = actor && rig.watching ? 1 : 0; sharedPose[11] = rig.steady ? 1 : 0;
        // Millimetres keep even the farthest island pose below the room's 256-character frame limit.
        for (let i = 0; i < sharedPose.length; i++) sharedPose[i] = Math.round(sharedPose[i] * 1000) / 1000;
        net.sendTess({ op: "pose", token: sharedToken, a: sharedPose });
      }
    };
    let suspended = false;
    const suspend = () => {
      if (suspended) return;
      suspended = true;
      if (shared()) { sharedDone = queue()?.token || ""; queueAction("cancel"); }
      sharedToken = sharedConnection = queueRoom = ""; queueShown = false;
      if (state.ask) { state.ask.abort(); pending(null); }
      window.removeEventListener("keydown", captureKey, true);
      if (state.holding) release();
      state.still = false;
      rig.hush();
      show("work");
      panel.remove();
    };
    const resume = () => {
      if (!suspended) return;
      suspended = false;
      if (popup) stage.append(panel);
      window.addEventListener("keydown", captureKey, true);
    };
    const dispose = () => { suspend(); rig.dispose(); };
    return { root: rig.root, state, update, yieldToMovement, escape, tap, suspend, resume, dispose, liveGeometry: rig.liveGeometry, light: rig.light, lend, get coachingReady() { return state.phase === "work" || state.phase === "queue" && !queueShown; }, get holding() { return state.holding; }, get lent() { return !!lender; }, get speech() { return rig.speech; } };
  };
  BL.hubGuide = { create, NAME, LINES, STOPS, NEWS, freshAfter, legsOf, answer, SUGGESTIONS, fold, has };
})();
