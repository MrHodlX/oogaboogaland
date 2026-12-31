// Clean Sweep, the inspection of the EntropyLab hall, and its badge (achievements.js). A clipboard in the lobby, and
// another where the air shower lets out, starts a sweep: four things go wrong on the lab floor, drawn from `FAULTS`,
// each in one of the bays it could turn up in (`PLACES`) and no two in one bay. Most of the others stand about in good
// order, so each has to be looked at. The clipboard gives a clue and a side of the hall for each. Space beside a wrong
// one inspects it: what is seen, and three answers to why it is a problem, a wrong answer explained before the next
// try. Then Space puts it right by hand: the cable comes out, the phone comes down.
//
// A sweep is this visitor's own: no other player sees it, and leaving the hall ends it. It can be played by anyone; it
// counts toward the badge only signed in and online from its start to its end (achievement-sync.js `begin`), and the
// clipboard says which. Nothing on show is real: no word of a phrase, no key, and an address with letters no address has.
//
// `create({ root, hud, input, targets, fx, sound, puff, onPlaced })` is a visit's: `near(x, z, feet)` what can be worked
// from there (as a station's `near`), `tap(owner, player)`, `open()` the clipboard, `update(dt, ear)`, `dispose()`.
// `blocks()` is what the clipboards keep walkers off, `everywhere()` that and every place a prop could stand;
// `onPlaced(blocks)` says what a sweep's props take. `draw()` picks a sweep.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const { models } = BL, { cached, box, merge, noShadow } = models, { createNode, addChild, removeChild } = BL.scene;
  const A = BL.achievements, S = BL.achievementSync, CM = BL.cleanroomModels, ST = BL.cleanroomStations, { LAYOUT, INK } = CM, { BAYS, DECK, LOCK } = LAYOUT;
  const { K, TONE, bag, piece, close } = BL.cleanroomKit, { SANS, SERIF, MONO, INK: UI } = BL.cleanroomLessons, picture = BL.labDoors.picture;
  const ID = "clean-sweep", STEP = "sweep", BADGE = A.get(ID), WRONG = 4;
  // How near an Ooga stands to work a prop or a clipboard, how long putting one right takes, how soon after the last the
  // clipboard comes up with what was caught, and how near the stranger speaks.
  const REACH = 1.4, FIX_S = 0.9, RECAP_S = 1.8, HAIL = 6;
  const HALF = 0.42;

  // What can go wrong. `clue` is the clipboard's, `see` what an inspection finds ([label, text] rows), `answers` the
  // three to choose from ([text, what is said of it, whether it is right]), `fix` the act button's word and what the press
  // does, `done` what is said then, `fine` what one in good order says, `name` a tap's word for it.
  const FAULTS = {
    dice: { name: "Dice tray", clue: "Something here lands the same way every time.", cue: "roll",
      see: [["Last 12 rolls", "6 6 6 6 6 6 6 6 6 6 6 6"]], ask: "These dice are for making a key. Why is this a problem?",
      answers: [["The rolls aren't random, so the key could be guessed.", "Right. A key is only as hard to guess as the rolls behind it.", true],
        ["Sixes are too high to use.", "Any face is fine. What matters is that every face comes up as often as the others."],
        ["It needs more rolls to warm up.", "Rolling loaded dice for longer only gives more sixes."]],
      fix: ["SWAP DICE", "swap in fair dice"], done: "Fair dice, a fair mix of faces.", fine: "A fair mix of faces. Nothing wrong here." },
    cable: { name: "Offline machine", clue: "A machine marked offline isn't.", cue: "tick",
      see: [["Label", "Offline machine"], ["Screen", "Network: connected"]], ask: "Why is the cable a problem?",
      answers: [["Whatever is on it could be read or sent over the network.", "Right. Offline only protects a key while nothing is plugged in.", true],
        ["The cable makes its keys weaker.", "A cable doesn't change a key. It gives someone a way to reach it."],
        ["The cable should be a faster one.", "Speed isn't the trouble. A machine that holds keys shouldn't be connected at all."]],
      fix: ["UNPLUG", "unplug the cable"], done: "Unplugged. Now it really is offline.", fine: "Marked offline, and nothing is plugged in. Nothing wrong here." },
    keys: { name: "Key rack", clue: "Things meant to be kept apart are together.", cue: "key",
      see: [["On one rack", "Key A, key B and key C of the same multisig wallet"]], ask: "Why is this a problem?",
      answers: [["One thief or one fire gets all three.", "Right. Several keys only help while they are in different places.", true],
        ["Three keys are too many.", "Three is fine. Keeping them together is what undoes them."],
        ["Each one needs its own password first.", "A password won't help if all three burn, or go missing, together."]],
      fix: ["SEPARATE", "send two of the keys to other places"], done: "One key here, two in other places.", fine: "One key on its own. The others are kept somewhere else. Nothing wrong here." },
    payment: { name: "Payment check", clue: "A payment is about to go to the wrong place.", cue: "pass",
      see: [["Asked for", "bc1q demo 7x4k 9w2h t5rn 3v8y"], ["About to sign", "bc1q demo 7x4k 2c6j t5rn 3v8y"]], ask: "What's wrong with this payment?",
      answers: [["The middle of the address is different.", "Right. Swapped addresses often keep the same start and end. Read all of it.", true],
        ["Nothing. The start and the end match.", "That is what the trick counts on. Compare the middle too."],
        ["The address is too long.", "Both are the same length. Compare them a group at a time."]],
      fix: ["REJECT", "reject the payment"], done: "Rejected. Nothing was signed.", fine: "Every group of the address matches. Nothing wrong here." },
    support: { name: "Support desk", clue: "Someone is asking for what nobody should ask for.", cue: "steam",
      see: [["The sign says", "Free support. Tell me your 24 words and I'll fix your wallet."]], ask: "Why should you say no?",
      answers: [["Whoever has the words has the coins. Nobody honest asks for them.", "Right. Real support never needs your words.", true],
        ["They should ask by email instead.", "No way of asking makes it safe. The words are never for anyone else."],
        ["Half of the words would be enough.", "Even some of the words make the rest far easier to guess. Share none."]],
      fix: ["SHOW OUT", "show the stranger out"], done: "Shown out. Your words stay yours.", fine: "" },
    photo: { name: "Steel backup", clue: "A backup is going somewhere it shouldn't.", cue: "drop",
      see: [["Steel plate", "A wallet's backup words"], ["Phone", "Photo taken. Uploading"]], ask: "Why is this a problem?",
      answers: [["A photo of the words can end up on other people's computers.", "Right. Keep a backup on paper or steel, never in a photo.", true],
        ["The photo might come out blurry.", "A sharp photo is worse. It copies the words perfectly."],
        ["Steel plates should be polished first.", "How it looks doesn't matter. What matters is that it stays offline."]],
      fix: ["TAKE DOWN", "take the phone down"], done: "Phone gone, photo deleted.", fine: "The plate, and no camera near it. Nothing wrong here." },
    bin: { name: "Waste drums", clue: "Something secret was thrown away whole.", cue: "drop",
      see: [["In the blue drum, general waste", "A sheet headed Private key"]], ask: "Why is this a problem?",
      answers: [["Anyone could take it out and read the key.", "Right. Anything that held a secret is destroyed, not binned.", true],
        ["Paper belongs in the yellow drum.", "The yellow drum is for chemicals. The trouble is that the key can still be read."],
        ["The drum is too full.", "Even in an empty drum, a readable key is a risk."]],
      fix: ["DESTROY", "move the sheet to the red drum"], done: "In the red drum, where secrets are destroyed.", fine: "Lids on, and nothing secret in the blue one. Nothing wrong here." },
    update: { name: "Wallet update", clue: "A program isn't what its maker signed.", cue: "pass",
      see: [["Download", "Wallet update"], ["Signature", "Does not match"]], ask: "Why shouldn't this be installed?",
      answers: [["Someone may have changed the program.", "Right. A signature that doesn't match means it isn't the file its maker released.", true],
        ["The download was too slow.", "Speed doesn't change a file. The signature says this one isn't the original."],
        ["It needs a newer computer.", "On any computer, a changed wallet program could take your coins."]],
      fix: ["DELETE", "delete the download"], done: "Deleted. Get it again from its maker, and check it.", fine: "The signature matches. Nothing wrong here." }
  };
  const IDS = Object.keys(FAULTS);
  // Where each can turn up: [bay, x, z] in the bay's own frame (cleanroom-stations.js `frameOf`), clear of what stands
  // there and of where its pieces are worked from.
  const PLACES = {
    dice: [["entropy", -1.8, -4.3], ["seed", 1.08, 3], ["bip85", 2.08, 4.5]],
    cable: [["core", -1.92, 5], ["keys", 0.33, 3.5], ["psbt", 1.58, 5.25]],
    keys: [["multisig", 1.58, 5], ["journal", -1.17, -1], ["keys", 1.33, -2.75]],
    payment: [["lightning", -1.8, 4.6], ["privacy", 0.58, 4], ["psbt", -0.17, -2]],
    support: [["seed", -2.17, 4.25], ["privkey", 2.08, 3.25], ["vanity", -1.92, 2.75]],
    photo: [["seed", -3.42, -2.75], ["bip85", 0.58, 2], ["journal", 0.33, 1.75]],
    bin: [["privkey", -3.42, 4.5], ["vanity", 0.83, 4.25], ["multisig", 1.08, 2]],
    update: [["core", 0.33, -1.5], ["lightning", 4.2, -2.4], ["entropy", -4.3, -5.8]]
  };
  const bayOf = new Map(BAYS.map((b) => [b.id, b]));
  const spotOf = ([id, lx, lz]) => {
    const F = ST.frameOf(bayOf.get(id)), c = Math.cos(F.turn), s = Math.sin(F.turn);
    return { bay: id, x: F.x + lx * c + lz * s, z: F.z - lx * s + lz * c, turn: F.turn };
  };
  const SPOTS = Object.fromEntries(IDS.map((id) => [id, PLACES[id].map(spotOf)]));
  const sideOf = (b) => b.x > 0 ? "bays 02 to 06" : b.x < 0 ? "bays 08 to 12" : "bay 01 or 07";
  const shuffled = (list) => { const out = list.slice(); for (let i = out.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [out[i], out[k]] = [out[k], out[i]]; } return out; };
  /** A sweep: `[{ id, spot, wrong }]`, the four wrong ones first, each in a bay of its own. */
  const draw = () => {
    const out = [], used = new Set();
    for (const id of shuffled(IDS)) {
      const wrong = out.length < WRONG;
      // (the stranger is only ever wrong: in good order there is nobody there)
      if (!wrong && id === "support") continue;
      const spot = shuffled(SPOTS[id]).find((s) => !used.has(s.bay));
      if (!spot) { if (wrong) return draw(); continue; }
      used.add(spot.bay);
      out.push({ id, spot, wrong });
    }
    return out;
  };

  // ---- the props --------------------------------------------------------------------------------------------------
  // Each about its own middle on the floor, facing +z. `still` is what never changes; `parts` move or go as it is put
  // right: `gone` with it, `fresh` there only after, `move` how far it goes, `hop` how high on the way, `turns` how it lies
  // before and after. `screens` are pictures, one each for wrong, put right and in good order.
  const made = (build) => cached(() => { const B = bag(); build(piece(B)); return close(B); });
  const flat = (build) => cached(() => { const B = bag(); build(piece(B)); const m = close(B); return m.body; });
  const text = (g, W, words, y, size, color, font = SANS, weight = "600") => {
    let px = size;
    g.fillStyle = color; g.textAlign = "center"; g.font = `${weight} ${px}px ${font}`;
    const wide = g.measureText(words).width;
    if (wide > W * 0.92) { px *= W * 0.92 / wide; g.font = `${weight} ${px}px ${font}`; }
    g.fillText(words, W / 2, y);
  };
  // A screen or a printed sign: rows of [words, size, colour, font], spread down it.
  const sign = (back, rows, edge = null) => (g, W, H) => {
    g.fillStyle = back; g.fillRect(0, 0, W, H);
    if (edge) { g.strokeStyle = edge; g.lineWidth = H * 0.06; g.strokeRect(0, 0, W, H); }
    g.textBaseline = "middle";
    rows.forEach(([words, size, color, font], i) => text(g, W, words, H * (i + 0.5 + 0.06) / (rows.length + 0.12), H * size, color, font));
  };
  const views = (w, h, px, paints, bright = 0.9) => paints.map((paint) => cached(() => picture(w, h, px, paint, bright)));
  const DARK = "#0b1016", PAPER = "#f6f3ea", BLACK = "#15212c", RED = UI.red, GREEN = "#35d063";
  const laptop = (P) => { K.cart(P); P.bev(0.46, 0.025, 0.3, TONE.graphite, 0, 0.876, 0.04, 0.008).box(0.38, 0.004, 0.13, TONE.rubber, 0, 0.901, 0).beam(0, 0.9, -0.11, 0, 1.2, -0.2, 0.012, TONE.graphite).box(0.46, 0.05, 0.02, TONE.graphite, 0, 0.89, -0.11); };
  const LID_TILT = -0.28, lid = (P, y = 1.06) => P.geo("flat", models.moved(models.turnedX(box({ w: 0.5, h: 0.34, d: 0.016, color: TONE.graphite }), LID_TILT), 0, y, -0.157));
  const SCREEN = { at: [0, 1.0625, -0.1465], tilt: LID_TILT };
  const key = (color) => flat((P) => P.box(0.12, 0.11, 0.024, color, 0, 0.05, 0).box(0.04, 0.03, 0.026, TONE.rubber, 0, 0.115, 0).box(0.034, 0.19, 0.02, TONE.steel, 0, -0.14, 0).box(0.045, 0.024, 0.02, TONE.steel, 0.036, -0.09, 0).box(0.045, 0.024, 0.02, TONE.steel, 0.036, -0.138, 0));
  const FACES = [3, 1, 6, 2, 5, 4], twelve = (list) => [list.slice(0, 6).join(" "), list.slice(6).join(" ")];
  const rolls = (list, color) => sign(DARK, [["LAST 12 ROLLS", 0.15, UI.muted], ...twelve(list).map((row) => [row, 0.27, color, MONO])]);
  const address = (title, middle, color, stamp) => sign(DARK, [[title, 0.1, UI.muted], ["bc1q demo", 0.12, UI.fg, MONO], [`7x4k ${middle}`, 0.12, UI.fg, MONO], ["t5rn 3v8y", 0.12, UI.fg, MONO], [stamp, 0.1, color]]);
  const drum = (P, x, color) => K.drum(P, x, 0, color).box(0.3, 0.17, 0.012, color, x, 0.36, 0.241);
  const PROPS = {
    dice: {
      still: made((P) => { K.cart(P).box(0.66, 0.02, 0.44, TONE.graphite, 0, 0.876, 0.03).box(0.6, 0.32, 0.02, TONE.dark, 0, 1.17, -0.23).box(0.03, 0.3, 0.02, TONE.steel, 0, 0.876, -0.235); }),
      parts: [0, 1, 2, 3, 4, 5].map((i) => ({ g: ST.DIE, at: [(i % 3 - 1) * 0.2, 0.978, i < 3 ? -0.06 : 0.14], hop: 0.22, turns: [models.dieRotationFor(6, i), models.dieRotationFor(FACES[i], i * 0.7)] })),
      screens: [{ g: views(0.56, 0.28, 900, [rolls(Array(12).fill(6), RED), rolls([3, 1, 6, 2, 5, 4, 2, 6, 1, 3, 5, 4], GREEN), rolls([3, 1, 6, 2, 5, 4, 2, 6, 1, 3, 5, 4], GREEN)]), at: [0, 1.33, -0.218] }]
    },
    cable: {
      still: made((P) => { laptop(P); lid(P); P.box(0.16, 0.09, 0.12, TONE.dark, 0.5, 0, 0.2).box(0.07, 0.05, 0.01, TONE.screen, 0.5, 0.02, 0.262); }),
      parts: [
        { g: flat((P) => { const C = TONE.blue, r = 0.016; P.box(0.07, 0.03, 0.04, C, 0.262, 0.876, 0.05).rod(0.29, 0.89, 0.05, 0.42, 0.9, 0.09, r, C).rod(0.42, 0.9, 0.09, 0.52, 0.8, 0.14, r, C).rod(0.52, 0.8, 0.14, 0.53, 0.25, 0.19, r, C).rod(0.53, 0.25, 0.19, 0.5, 0.05, 0.2, r, C); }), at: [0, 0, 0], move: [0.2, -0.05, 0.05], gone: true },
        { g: flat((P) => { for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6, b = a + Math.PI / 6; P.rod(Math.cos(a) * 0.15, 0.25, Math.sin(a) * 0.15, Math.cos(b) * 0.15, 0.25, Math.sin(b) * 0.15, 0.022, TONE.blue); } }), at: [0, 0, 0], fresh: true }],
      screens: [{ g: views(0.46, 0.3, 900, [sign(DARK, [["NETWORK", 0.15, UI.muted], ["CONNECTED", 0.2, RED]]), ...[0, 1].map(() => sign(DARK, [["NETWORK", 0.15, UI.muted], ["NONE", 0.2, GREEN]]))]), ...SCREEN },
        { g: views(0.62, 0.1, 700, [0, 1, 2].map(() => sign("#f5c518", [["OFFLINE MACHINE", 0.62, BLACK]]))), at: [0, 0.83, 0.283] }]
    },
    keys: {
      still: made((P) => { K.cart(P).box(0.78, 0.62, 0.03, TONE.graphite, 0, 0.876, -0.16).box(0.78, 0.03, 0.2, TONE.dark, 0, 0.876, -0.12); for (const x of [-0.24, 0, 0.24]) P.box(0.02, 0.02, 0.06, TONE.steel, x, 1.215, -0.12); }),
      parts: [[INK.orange, 0], [INK.blue, 0.55], [INK.green, 0.55]].map(([color, up], i) => ({ g: key(color), at: [(i - 1) * 0.24, 1.095, -0.11], ...(up && { move: [i === 1 ? -0.1 : 0.2, up, 0.15], gone: true }) })),
      screens: [{ g: views(0.7, 0.2, 700, [sign(PAPER, [["MULTISIG WALLET", 0.24, BLACK], ["KEYS A · B · C", 0.36, "#b3261e"]]), ...[0, 1].map(() => sign(PAPER, [["MULTISIG WALLET", 0.24, BLACK], ["KEY A ONLY", 0.36, "#1d7a37"]]))]), at: [0, 1.375, -0.143] }]
    },
    payment: {
      still: made((P) => { K.cart(P); for (const x of [-0.24, 0.24]) P.box(0.45, 0.45, 0.02, TONE.graphite, x, 0.96, -0.112).box(0.05, 0.1, 0.03, TONE.dark, x, 0.876, -0.112).box(0.2, 0.015, 0.16, TONE.dark, x, 0.876, -0.08); }), parts: [],
      screens: [
        { g: views(0.42, 0.42, 900, [0, 1, 2].map(() => address("ASKED FOR", "9w2h", UI.muted, "PAY THIS ADDRESS"))), at: [-0.24, 1.185, -0.1] },
        { g: views(0.42, 0.42, 900, [address("ABOUT TO SIGN", "2c6j", UI.orange, "SIGN?"), sign("#2a0f0d", [["REJECTED", 0.17, RED], ["Nothing was signed.", 0.09, UI.fg]]), address("ABOUT TO SIGN", "9w2h", GREEN, "EVERY GROUP MATCHES")]), at: [0.24, 1.185, -0.1] }]
    },
    support: {
      still: null,
      // (a sandwich board beside the stranger, who is an agent of his own)
      parts: [{ g: flat((P) => P.box(0.84, 0.72, 0.03, TONE.dark, 0.45, 0.72, 0).box(0.05, 0.74, 0.05, TONE.steel, 0.13, 0, -0.02).box(0.05, 0.74, 0.05, TONE.steel, 0.77, 0, -0.02).box(0.9, 0.03, 0.3, TONE.dark, 0.45, 0, 0)), at: [0, 0, 0], gone: true }],
      screens: [{ g: views(0.78, 0.66, 700, [sign("#f5c518", [["FREE SUPPORT", 0.17, BLACK], ["Tell me your", 0.12, BLACK], ["24 WORDS", 0.22, "#a51610"], ["and I'll fix your wallet", 0.09, BLACK]])]), at: [0.45, 1.08, 0.017], gone: true }]
    },
    photo: {
      still: made((P) => { K.cart(P).box(0.56, 0.38, 0.02, TONE.dark, 0, 0.9, -0.17).box(0.5, 0.03, 0.12, TONE.dark, 0, 0.876, -0.15); }),
      parts: [{ g: flat((P) => P.box(0.17, 0.3, 0.014, TONE.rubber, 0.2, 0.98, 0.18).cyl(0.012, 0.12, TONE.steel, 0.2, 0.876, 0.175, 8).cyl(0.07, 0.012, TONE.dark, 0.2, 0.876, 0.175, 12)), at: [0, 0, 0], move: [0.15, -0.15, 0.1], gone: true }],
      screens: [
        // (the plate's words are only bars: nothing on it is a word)
        { g: views(0.52, 0.34, 700, [0, 1, 2].map(() => (g, W, H) => { g.fillStyle = "#c3cdd4"; g.fillRect(0, 0, W, H); g.textBaseline = "middle"; text(g, W, "BACKUP WORDS", H * 0.13, H * 0.11, BLACK); g.fillStyle = "#54626d"; for (let i = 0; i < 12; i++) g.fillRect(W * (0.07 + (i % 3) * 0.3), H * (0.3 + Math.floor(i / 3) * 0.17), W * (0.19 + (i * 7 % 4) * 0.015), H * 0.07); })), at: [0, 1.09, -0.158] },
        { g: views(0.15, 0.27, 1400, [sign("#10243a", [["↑", 0.2, "#ffffff"], ["PHOTO", 0.09, "#ffffff"], ["UPLOADING", 0.08, "#ffcf5c"], ["62%", 0.12, "#ffffff"]])]), at: [0.2, 1.13, 0.189], gone: true, move: [0.15, -0.15, 0.1] }]
    },
    bin: {
      still: made((P) => { drum(P, -0.3, INK.blue); drum(P, 0.3, INK.red); P.cyl(0.255, 0.045, INK.red, 0.3, 0.72, 0, 16); }),
      parts: [
        { g: flat((P) => P.cyl(0.255, 0.045, INK.blue, 0, 0, 0, 16)), at: [-0.3, 0.72, 0], fresh: true },
        { g: flat((P) => P.box(0.3, 0.42, 0.006, PAPER, 0, 0, 0)), at: [-0.3, 0.6, 0.02], move: [0.6, -0.1, 0], hop: 0.5, gone: true }],
      screens: [
        { g: views(0.28, 0.4, 700, [(g, W, H) => { g.fillStyle = PAPER; g.fillRect(0, 0, W, H); g.textBaseline = "middle"; text(g, W, "PRIVATE KEY", H * 0.12, H * 0.09, "#a51610"); g.fillStyle = BLACK; for (let i = 0; i < 4; i++) g.fillRect(W * 0.12, H * (0.24 + i * 0.07), W * (i === 3 ? 0.4 : 0.76), H * 0.03); }]), at: [-0.3, 0.81, 0.0245], gone: true, move: [0.6, -0.1, 0], hop: 0.5 },
        { g: views(0.28, 0.15, 700, [0, 1, 2].map(() => sign("#2f6fd6", [["GENERAL", 0.34, "#ffffff"], ["WASTE", 0.34, "#ffffff"]]))), at: [-0.3, 0.445, 0.2485] },
        { g: views(0.28, 0.15, 700, [0, 1, 2].map(() => sign("#c22b22", [["SECRETS", 0.34, "#ffffff"], ["DESTROY", 0.34, "#ffffff"]]))), at: [0.3, 0.445, 0.2485] }]
    },
    update: {
      still: made((P) => { laptop(P); lid(P); }), parts: [],
      screens: [{ g: views(0.46, 0.3, 900, [sign("#2a0f0d", [["WALLET UPDATE", 0.13, UI.fg], ["SIGNATURE", 0.12, UI.muted], ["DOES NOT MATCH", 0.17, RED], ["Install anyway?", 0.1, UI.fg]]), sign(DARK, [["WALLET UPDATE", 0.13, UI.fg], ["DELETED", 0.2, GREEN]]), sign(DARK, [["WALLET UPDATE", 0.13, UI.fg], ["SIGNATURE", 0.12, UI.muted], ["MATCHES", 0.2, GREEN]])]), ...SCREEN }]
    }
  };

  // ---- the clipboards ---------------------------------------------------------------------------------------------
  // The lobby's, across from the lesson checklist, and the lab floor's, turned to whoever leaves the air shower.
  const PAGE = { w: 1.3, h: 1.7, px: 600 }, FOOT = { hw: 0.75, hd: 0.3 };
  const CLIPS = [{ x: 8.4, y: DECK.y, z: DECK.lobby + 0.75, turn: 0 }, { x: 3, y: 0, z: LOCK.z0 - 0.75, turn: -1.2 }];
  const STAND = flat((P) => { P.box(PAGE.w + 0.14, PAGE.h + 0.14, 0.05, "#c99b00", 0, 0.62, -0.03).box(0.42, 0.1, 0.05, TONE.steel, 0, 0.62 + PAGE.h + 0.09, 0).box(0.16, 0.08, 0.06, TONE.dark, 0, 0.62 + PAGE.h + 0.16, 0); for (const s of [-1, 1]) P.box(0.07, 0.7, 0.05, TONE.steel, s * 0.5, 0, -0.03).box(0.16, 0.04, 0.5, TONE.dark, s * 0.5, 0, -0.03); });
  const boxAt = (x, z, turn, hw, hd, from, to) => { const c = Math.abs(Math.cos(turn)), s = Math.abs(Math.sin(turn)), w = hw * c + hd * s, d = hw * s + hd * c; return [x - w, x + w, z - d, z + d, from, to]; };
  const blockOf = (spot) => boxAt(spot.x, spot.z, spot.turn, HALF + 0.12, HALF, -1, 1.6);
  const blocks = () => CLIPS.map((c) => boxAt(c.x, c.z, c.turn, FOOT.hw, FOOT.hd, c.y - 1, c.y + 2.5));
  const everywhere = () => [...blocks(), ...IDS.flatMap((id) => SPOTS[id].map(blockOf))];

  const el = (tag, cls, ...children) => { const node = document.createElement(tag); if (cls) node.className = cls; node.append(...children); return node; };
  const button = (cls, words, press) => { const node = el("button", cls, words); node.type = "button"; node.addEventListener("click", press); return node; };
  const wrapped = (g, words, room) => { const rows = []; let row = ""; for (const word of words.split(" ")) { const next = row ? `${row} ${word}` : word; if (row && g.measureText(next).width > room) { rows.push(row); row = word; } else row = next; } rows.push(row); return rows; };

  /** A visit's sweeps. */
  const create = ({ root, hud, input, targets, fx, sound, puff, onPlaced }) => {
    // The sweep on now: its props, how many are put right, and what is reported toward the badge (null: it doesn't count).
    let props = [], fixed = 0, run = null, started = false, recap = 0, stranger = null, hailed = false;
    const canvas = document.createElement("canvas");
    canvas.width = PAGE.w * PAGE.px; canvas.height = PAGE.h * PAGE.px;
    const page = { verts: [-PAGE.w / 2, -PAGE.h / 2, 0, PAGE.w / 2, -PAGE.h / 2, 0, PAGE.w / 2, PAGE.h / 2, 0, -PAGE.w / 2, PAGE.h / 2, 0], faces: [{ i: [0, 1, 2, 3], color: [255, 255, 255], emissive: 0.75 }], lines: [], castShadow: false,
      imageSurface: { canvas, version: 0, rect: [-PAGE.w / 2, -PAGE.h / 2, PAGE.w, PAGE.h], background: [246, 243, 234] } };
    const say = (words) => hud.toast(words, "sweep");
    const wrongs = () => props.filter((p) => p.wrong), over = () => started && fixed === WRONG;
    // A finished sweep whose badge is still on its way: another can't start until it is in, or it would be dropped.
    const saving = () => over() && !!run && run.counts && S.earnedAt(ID) === null;

    // What the clipboard says of the badge.
    const standing = () => {
      const at = S.earnedAt(ID), known = S.status === "ready";
      if (known && at !== null) return `Badge earned ${new Date(at).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" })}. It shows on your profile.`;
      if (saving()) return "Saving your badge…";
      if (started) return run && run.counts ? "This sweep counts toward the badge." : "This sweep is practice: it doesn't count toward the badge.";
      return { none: "Badges are earned online, signed in on Ooga Booga Land. Anyone can play for practice.", out: "Sign in before you start to earn the badge. Anyone can play for practice.",
        offline: "You're offline, so a sweep now is practice and won't count toward the badge.", error: "Couldn't read your badges. A sweep may not count just now." }[S.status] || "Finish a sweep signed in and online to earn the badge.";
    };
    const intro = `Four things are wrong on the lab floor. Find each one, say why it's a problem, then put it right.`;
    const paint = () => {
      const g = canvas.getContext("2d"), W = canvas.width, H = canvas.height, x = 56;
      g.fillStyle = PAPER; g.fillRect(0, 0, W, H);
      g.textBaseline = "alphabetic"; g.textAlign = "left";
      A.draw(g, BADGE, x, 60, 128);
      g.fillStyle = BLACK; g.font = `64px ${SERIF}`; g.fillText(BADGE.name, x + 156, 122);
      g.fillStyle = "#5b6670"; g.font = `600 30px ${SANS}`; g.fillText(started ? `${fixed} of ${WRONG} put right` : "Lab inspection", x + 156, 168);
      g.fillStyle = "#c9c2ae"; g.fillRect(x, 216, W - 2 * x, 3);
      let y = 276;
      const block = (words, font, color, left, step) => { g.font = font; g.fillStyle = color; for (const row of wrapped(g, words, W - x - left)) { g.fillText(row, left, y); y += step; } };
      if (!started) {
        block(intro, `36px ${SANS}`, BLACK, x, 48);
        y += 34; block("Open the clipboard to start.", `700 36px ${SANS}`, "#8a5a00", x, 48);
      } else for (const p of wrongs()) {
        g.strokeStyle = p.fixed ? "#1d7a37" : "#7c7666"; g.lineWidth = 4; g.strokeRect(x + 2, y - 30, 34, 34);
        if (p.fixed) { g.beginPath(); g.moveTo(x + 8, y - 12); g.lineTo(x + 17, y - 3); g.lineTo(x + 31, y - 23); g.stroke(); }
        block(FAULTS[p.id].clue, `600 33px ${SANS}`, BLACK, x + 58, 42);
        block(p.fixed ? `Put right in bay ${bayOf.get(p.spot.bay).number}.` : `Look in ${sideOf(bayOf.get(p.spot.bay))}.`, `29px ${SANS}`, p.fixed ? "#1d7a37" : "#5b6670", x + 58, 40);
        y += 24;
      }
      y = H - 96; block(standing(), `27px ${SANS}`, "#5b6670", x, 36);
      page.imageSurface.version++;
    };

    // The clipboard in the board dialog, as the page's own text and buttons (a phone reads it, and a screen reader).
    const sheet = el("section", "vault-reader sweep-reader");
    const fill = () => {
      const top = el("div", "sweep-top", A.mark(BADGE, "sweep-badge"), el("div", "", el("h3", "", over() ? "All four put right" : started ? `${fixed} of ${WRONG} put right` : "Inspect the lab"), el("p", "vr-muted", standing())));
      const rows = wrongs().map((p) => {
        const F = FAULTS[p.id], bay = bayOf.get(p.spot.bay);
        return el("li", p.fixed ? "sweep-done" : "", el("strong", "", F.clue), el("span", "", p.fixed ? `Bay ${bay.number}, ${F.name.toLowerCase()}. ${F.answers.find((a) => a[2])[1].replace(/^Right\. /, "")}` : `Look in ${sideOf(bay)}.`));
      });
      sheet.replaceChildren(top, started ? el("ol", "sweep-clues", ...rows) : el("p", "", `${intro} Some of what you inspect will be fine. A wrong answer costs nothing.`),
        ...(saving() ? [] : started && !over() ? [el("p", "vr-muted", matchMedia("(pointer: coarse)").matches ? "Walk up to anything that looks out of place and tap it." : "Walk up to anything that looks out of place and press Space or the act button.")] : [button("sweep-go", started ? "Start another sweep" : "Start the sweep", start)]));
    };
    const board = { reader: sheet, title: BADGE.name, help: "", version: 1, count: 1, index: 0, go() {} };
    const open = () => { fill(); hud.openBoard(board); return true; };
    const changed = (event) => {
      paint();
      if (sheet.isConnected) fill();
      if (!event || event.id !== ID) return;
      if (event.kind === "lost") say("The connection was lost, so this sweep is practice now.");
      else if (event.fresh) say(`Badge earned: ${BADGE.name}! It's on your profile.`);
    };

    // An inspection: what is seen, the question and its three answers.
    const look = (p) => {
      const F = FAULTS[p.id], bay = bayOf.get(p.spot.bay), said = el("p", "sweep-said"), list = el("ol", "sweep-answers"), body = el("section", "vault-reader sweep-reader");
      said.setAttribute("role", "status");
      const pick = (i) => {
        const [, why, right] = p.answers[i], b = list.children[i].firstChild;
        if (p.known || b.disabled) return;
        said.textContent = right ? why : `Not that. ${why}`; said.dataset.right = right ? "1" : "0";
        sound(right ? "pass" : "warn", p.spot.x, 1.2, p.spot.z, right ? 1 : 0.5);
        if (!right) { b.disabled = true; return; }
        p.known = true;
        for (const row of list.children) if (row.firstChild !== b) row.firstChild.disabled = true;
        b.setAttribute("aria-pressed", "true");
        const back = button("sweep-go", `Now ${F.fix[1]}`, () => hud.closeBoard());
        body.append(back); back.focus();
      };
      p.answers.forEach(([words], i) => list.append(el("li", "", button("", `${i + 1}. ${words}`, () => pick(i)))));
      const seen = el("dl", "sweep-seen");
      for (const [label, words] of F.see) seen.append(el("dt", "vr-label", label), el("dd", "", words));
      body.append(el("p", "vr-muted", `Bay ${bay.number} · ${F.name}`), seen, el("h3", "", F.ask), list, said);
      hud.openBoard({ reader: body, title: "Inspection", help: "", version: 1, count: 1, index: 0, go() {}, key: (k) => { const i = "123".indexOf(k); if (i < 0) return false; pick(i); return true; } });
    };

    // ---- the props in the hall ----
    // `e` is how far a prop has gone from wrong (0) to right (1).
    const pose = (p, e) => {
      const k = e * e * (3 - 2 * e);
      for (const q of p.parts) {
        const s = q.spec, m = s.move;
        q.n.position.x = s.at[0] + (m ? m[0] * k : 0); q.n.position.y = s.at[1] + (m ? m[1] * k : 0) + (s.hop ? Math.sin(Math.PI * k) * s.hop : 0); q.n.position.z = s.at[2] + (m ? m[2] * k : 0);
        q.n.visible = s.gone ? e < 1 && (p.wrong || e > 0) : s.fresh ? e > 0.6 : true;
        if (s.turns) { const r = s.turns[e < 0.5 ? 0 : 1]; q.n.rotation.x = r.x; q.n.rotation.y = r.y; q.n.rotation.z = r.z; }
        if (s.screen) q.n.geometry = s.g[s.g.length < 2 ? 0 : !p.wrong ? 2 : e < 0.5 ? 0 : 1]();
      }
      if (stranger && p.id === "support") stranger.root.visible = e < 0.5;
    };
    const rigs = {};
    const rigOf = (id) => {
      if (rigs[id]) return rigs[id];
      const D = PROPS[id], group = createNode({}), owner = { kind: "sweep", prop: null }, parts = [], picks = [];
      if (D.still) { const m = D.still(); for (const kind of ["body", "glow", "glass", "floor"]) if (m[kind]) { const n = createNode({ geometry: m[kind], sightHidden: kind !== "body" }); addChild(group, n); if (kind === "body") picks.push([n, 0.7]); } }
      for (const spec of [...D.parts, ...D.screens.map((s) => ({ ...s, screen: true }))]) {
        const n = createNode({ geometry: spec.screen ? spec.g[0]() : spec.g(), rotation: { x: spec.tilt || 0, y: 0, z: 0 }, sightHidden: !!spec.screen });
        addChild(group, n); parts.push({ n, spec });
        if (spec.screen) picks.push([n, 0]);
      }
      return rigs[id] = { group, owner, parts, picks };
    };
    // What a tap finds, for as long as the sweep it stands in.
    const picked = [];
    const pickable = (n, owner, radius = 0) => { input.add(n, owner, { radius }); picked.push(n); };
    const allOf = (n, owner) => { if (n.geometry) pickable(n, owner); for (const child of n.children) allOf(child, owner); };
    const clear = () => {
      for (const n of picked) input.remove(n);
      picked.length = 0;
      for (const p of props) removeChild(root, p.rig.group);
      if (stranger) { removeChild(root, stranger.root); stranger.dispose(); stranger = null; }
      props = [];
    };
    const start = () => {
      if (started && !over() || saving()) return;
      if (run) run.cancel();
      clear();
      props = draw().map(({ id, spot, wrong }) => {
        const F = FAULTS[id], rig = rigOf(id), p = { id, spot, wrong, rig, parts: rig.parts, known: false, fixed: false, t: -1, answers: shuffled(F.answers), x: spot.x, z: spot.z,
          get label() { return p.known && !p.fixed ? F.fix[0] : "INSPECT"; }, get tip() { return p.known && !p.fixed ? F.fix[1] : "inspect it"; }, press: () => work(p) };
        rig.owner.prop = p;
        rig.group.position.x = spot.x; rig.group.position.z = spot.z; rig.group.rotation.y = spot.turn;
        addChild(root, rig.group);
        for (const [n, radius] of rig.picks) pickable(n, rig.owner, radius);
        if (id === "support") {
          const c = Math.cos(spot.turn), s = Math.sin(spot.turn);
          stranger = BL.agent.create({ groundAt: () => 0, form: "ape", x: spot.x - 0.4 * c, z: spot.z + 0.4 * s, heading: spot.turn, scale: 0.86 });
          if (stranger.wear.fitted) stranger.wear.outfit("lab");
          addChild(root, stranger.root); allOf(stranger.root, rig.owner); hailed = false;
        }
        // (one in good order stands as it would once put right)
        pose(p, wrong ? 0 : 1);
        return p;
      });
      fixed = 0; recap = 0; started = true;
      run = S.earnedAt(ID) === null ? S.begin(ID, STEP) : null;
      onPlaced(props.filter((p) => p.wrong || p.id !== "support").map((p) => blockOf(p.spot)));
      sound("beep", CLIPS[0].x, 1, CLIPS[0].z);
      paint(); fill();
    };
    const work = (p) => {
      const F = FAULTS[p.id];
      if (p.t >= 0) return true;
      if (!p.wrong) { say(`${F.name}: ${F.fine}`); sound("tick", p.x, 1, p.z); }
      else if (p.fixed) say(F.done);
      else if (!p.known) look(p);
      else {
        p.fixed = true; p.t = 0; fixed++;
        sound(F.cue, p.x, 1, p.z);
        if (p.id === "support") for (let i = 0; i < 18; i++) puff(stranger.root.position.x + (Math.random() - 0.5) * 0.8, 0.3 + Math.random() * 1.5, stranger.root.position.z + (Math.random() - 0.5) * 0.8, 0, 0.6 + Math.random() * 0.6, 0, 1);
        say(`${F.done} ${over() ? "That's all four." : `${fixed} of ${WRONG} put right.`}`);
        if (over()) { recap = RECAP_S; if (run) run.finish(); }
        paint();
      }
      return true;
    };

    // ---- the visit ----
    const clips = CLIPS.map((c) => {
      const at = { position: { x: c.x, y: c.y, z: c.z }, rotation: { x: 0, y: c.turn, z: 0 } }, stand = createNode({ geometry: STAND(), ...at });
      const face = createNode({ geometry: page, position: { x: 0, y: 0.69 + PAGE.h / 2, z: 0.0 }, sightHidden: true });
      addChild(stand, face); addChild(root, stand);
      input.add(face, { kind: "clipboard" }, { radius: 1 }); targets.push(face);
      return { x: c.x, z: c.z, y: c.y, label: "OPEN", tip: "open the inspection clipboard", press: open };
    });
    const near = (x, z, feet) => {
      for (let i = 0; i < clips.length; i++) { const c = clips[i]; if (Math.abs(feet - c.y) < 0.4 && Math.hypot(c.x - x, c.z - z) < REACH) return c; }
      if (feet > 0.4) return null;
      for (let i = 0; i < props.length; i++) { const p = props[i]; if (Math.hypot(p.x - x, p.z - z) < REACH) return p; }
      return null;
    };
    const tap = (owner, me) => {
      const p = owner.prop, at = me && me.root.position;
      if (at && at.y - me.baseY < 0.4 && Math.hypot(p.x - at.x, p.z - at.z) < REACH + 0.5) work(p);
      else say("Walk up to it to inspect it.");
    };
    const update = (dt, ear) => {
      for (let i = 0; i < props.length; i++) { const p = props[i]; if (p.t < 0) continue; p.t = Math.min(FIX_S, p.t + dt); pose(p, p.t / FIX_S); if (p.t === FIX_S) p.t = -1; }
      if (stranger && stranger.root.visible) {
        stranger.update(dt);
        if (!hailed && ear.y < DECK.y - 1 && Math.hypot(stranger.root.position.x - ear.x, stranger.root.position.z - ear.z) < HAIL) { hailed = true; fx.say(stranger, "Free support! Just tell me your 24 words.", 5); }
      }
      if (recap > 0 && (recap -= dt) <= 0) open();
    };
    const off = S.subscribe(changed);
    paint();
    const dispose = () => { off(); if (run) run.cancel(); clear(); };
    const liveGeometry = (set) => {
      for (const id in rigs) for (const { spec } of rigs[id].parts) { if (spec.screen) for (const g of spec.g) set.add(g()); else set.add(spec.g()); }
      if (stranger) stranger.liveGeometry(set);
    };
    return { near, tap, open, start, update, dispose, liveGeometry, get props() { return props; }, get fixed() { return fixed; }, get counts() { return !!run && run.counts; } };
  };
  BL.cleanroomSweep = { create, draw, blocks, everywhere, FAULTS, SPOTS, WRONG };
})();
