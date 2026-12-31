// Only these playfields can go live. A station number distinguishes copies of a midway game.
// The Worker and the page use the same list. Keep the groups in the order of the hall guide.
(() => {
  "use strict";
  const BL = globalThis.BL = globalThis.BL || {};
  const games = [
    ["cloud-hopper", "Cloud Hopper", "Stage", "Left end"],
    ["drop", "Ooga Drop", "Stage", "Center left"],
    ["orbit", "Ooga Orbit", "Stage", "Center right"],
    ["mine", "Ooga Mine", "Stage", "Right end"],
    ["skee", "Thro-ball", "Midway", "Right lanes", 2],
    ["hoops", "Hoop Shot", "Midway", "Right wall", 2],
    ["shy", "Coconut Toss", "Midway", "Left wall"],
    ["ride", "Beast Ride", "Midway", "Right of entry", 3],
    ["hockey", "Air Hockey", "Midway", "Right wall & stairs", 3],
    ["billiards", "Pool", "Midway", "Behind stage", 2],
    ["claw", "Claw Machine", "Midway", "Under balcony", 3],
    ["pinball", "Pinball", "Midway", "Back right", 2],
    ["darts", "Darts", "Midway", "Back corners", 2],
    ["invaders", "Coconut Invaders", "Retro", "Upstairs · 1"],
    ["stampede", "Mammoth Stampede", "Retro", "Upstairs · 2"],
    ["pong", "Ooga Pong", "Retro", "Upstairs · 3"],
    ["snake", "Banana Snake", "Retro", "Upstairs · 4"],
    ["flap", "Ptero Flap", "Retro", "Upstairs · 5"],
    ["breaker", "Rock Breaker", "Retro", "Upstairs · 6"],
    ["dash", "Dino Dash", "Retro", "Upstairs · 7"],
    ["stacker", "Stone Stacker", "Retro", "Upstairs · 8"],
    ["raid", "Ooga Raid", "Beyond", "Back door"],
    ["block", "Block Frenzy", "Beyond", "Upper zipline"],
    ["ghost", "Ghost Hunt", "Beyond", "Upper right hall"],
    ["wheel", "Jackpot Wheel", "Stage", "Front of stage"]
  ].map(([id, name, group, where, copies = 1]) => ({ id, name, group, where, copies,
    feed: group === "Beyond" || id === "hockey" ? null : group === "Midway" || id === "wheel" ? "pieces" : "picture" }));
  const byId = new Map(games.map(g => [g.id, g]));
  // Bound each machine's counters, moving parts and player pose together.
  const validPieces = a => Array.isArray(a) && a.length > 0 && a.length <= 242 &&
    a.every(n => Number.isSafeInteger(n) && Math.abs(n) <= 999999);
  BL.arcadeProgram = { games, byId, validPieces, kind: "arcade-live", venue: "hall", displays: 4, maxBytes: 48000, interval: 100 };
})();
