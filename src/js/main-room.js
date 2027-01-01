// HQ claims, moves, swap offers and decor. The server supplies the permanent room key and
// approved settings. Geometry lives in the room's own frame, +z toward the
// window, +x toward the bunk. The island owns the bed. Its live anchor follows the active layout.
(() => {
  "use strict";
  const BL = window.BL;
  const { createNode, addChild, removeChild } = BL.scene;
  const { box, merge, noShadow } = BL.models;
  const preview = BL.bedroomInteriors?.preview;
  const palettes = {
    cedar: ["#4a251c", "#ad5b37", "#b34934", "#fac478"],
    lagoon: ["#192c33", "#975633", "#137877", "#f3b463"],
    midnight: ["#191b39", "#604460", "#463d83", "#ef9b79"]
  };
  // Rooms whose owner built the interior in code. It is fetched as a visitor nears the door, and only while the claim is
  // permanent, active and has no preset. The nameplate's wood is recoloured by face colour, its lettering is not.
  const INTERIORS = {
    "HQ-33": { owner: "rules-without-rulers", code: "hq-stone", module: () => BL.headquarters33,
      plate: { "74,51,25": [16, 13, 12], "143,101,56": [30, 25, 22], "156,112,64": [37, 31, 27], "58,42,24": [84, 84, 92] } }
  };
  const interiorOf = row => {
    if (row.portable) return row.builtIn === "stone" ? INTERIORS["HQ-33"] : null;
    const own = INTERIORS[row.key];
    return own && row.owner === own.owner && row.layout && !row.layout.palette && !row.expiresAt && !row.daysAway ? own : null;
  };
  // Metres to start and stop readying an interior, and the milliseconds of a frame it may take outside and inside.
  const NEAR = 30, FAR = 36, SLICE = 3, HURRY = 12;
  // A bounded canvas per decorative surface.
  const panel = (w, h, px, py, paint) => {
    const canvas = document.createElement("canvas");
    canvas.width = px; canvas.height = py;
    paint(canvas.getContext("2d"), px, py);
    const x = w / 2, y = h / 2;
    return { verts: [-x, -y, 0, x, -y, 0, x, y, 0, -x, y, 0], lines: [], castShadow: false,
      faces: [{ i: [0, 1, 2, 3], color: [255, 255, 255], emissive: 0.36 }],
      imageSurface: { canvas, version: 1, rect: [-x, -y, w, h], background: null, tessellated: false, smooth: true } };
  };
  const connectedDesk = row => row.screenShare || row.laptop || row.roomScreen;
  const dress = (room, row, pieces = null, camera, size, interiors) => {
    const interactive = interiors || row.privatePreview;
    const l = row.layout, [dark, wood, cloth, trim] = palettes[l.palette];
    const simple = BL.roomPlacement.simpleStudy(l, row.laptop);
    if (simple) row = { ...row, placements: BL.roomPlacement.studyPlacements(l, row.placements, row.key) };
    const initial = (simple || row.portable && l.architecture?.partition) && BL.roomPlacement.defaults(l, row.key, simple);
    const light = l.lighting === "ice" ? "#8fe7ff" : l.lighting === "amber" ? "#ffbe53" : dark;
    const glow = l.lighting === "off" ? 0 : 0.95, back = room.depth / 2 - 0.25, side = room.width / 2 - 0.25;
    const group = createNode({ position: { x: room.x, y: room.floor, z: room.z },
      rotation: { x: 0, y: Math.PI - room.angle, z: 0 }, visible: false });
    if (simple) group.studyPlacements = row.placements;
    const parts = [];
    // Keep the built-in lanterns and shelf strip on the master supply.
    // Rooms without a circuit still bake them into the existing mesh.
    const accents = glow && row.revision && l.architecture?.lights ? [] : parts;
    const accent = (x, y, z, w, h, d) =>
      accents.push(box({ w, h, d, color: light, emissive: glow, offset: { x, y, z } }));
    const slab = (x, y, z, w, h, d, color, emissive = 0.07) =>
      parts.push(box({ w, h, d, color, emissive, offset: { x, y, z } }));
    const picture = (geometry, x, y, z, yaw, pitch = 0, parent = group) => {
      const node = createNode({ geometry, position: { x, y, z }, rotation: { x: pitch, y: yaw, z: 0 }, sightHidden: true });
      addChild(parent, node);
      return node;
    };
    if (!simple) {
      // Two lanterns frame the view, above the headboard and the work surface.
      for (const s of [-1, 1]) {
        slab(s * 1.6, 2.91, back, 0.38, 0.75, 0.12, dark);
        accent(s * 1.6, 2.91, back - 0.13, 0.23, 0.49, 0.2);
        for (const y of [2.62, 3.2]) slab(s * 1.6, y, back - 0.13, 0.34, 0.09, 0.31, trim);
      }
      slab(0, 3.28, back, 2.62, 0.77, 0.14, wood);
      picture(panel(2.54, 0.69, 768, 208, (g, w, h) => {
        g.fillStyle = dark; g.fillRect(0, 0, w, h);
        g.strokeStyle = trim; g.lineWidth = 5; g.strokeRect(9, 9, w - 18, h - 18);
        g.textAlign = "center"; g.fillStyle = trim; g.font = "bold 42px monospace";
        g.fillText(row.occupant || row.owner, w / 2, 78, w - 60);
        g.font = "bold 56px sans-serif"; g.fillStyle = "#fff4cc";
        g.fillText(l.welcome, w / 2, 155, w - 62);
      }), 0, 3.28, back - 0.075, Math.PI, 0, pieces?.backWall);
      // Only the detached preview cuts away the window wall from behind.
      if (pieces?.backWall) picture(noShadow(merge(...parts.splice(0))), 0, 0, 0, 0, 0, pieces.backWall);
    }
    // The right wall leaves a straight route to the window, the opposite
    // ladder and the standing spot between the two bunks.
    if (l.furniture !== "none") {
      const laptop = simple || row.laptop && l.furniture === "writing-desk";
      const separate = laptop || pieces || initial || row.placements?.worktop, start = parts.length;
      const desk = l.furniture === "writing-desk", x = separate ? 0 : -side + 0.38, z = separate ? 0 : 1.5;
      if (!simple) {
        slab(x, 0.85, z, 0.8, 0.12, 2.48, wood);
        slab(x + 0.4, 0.86, z, 0.018, 0.05, 2.48, trim);
        for (const end of [-1, 1]) {
          slab(x, 0.4, z + end * 1.08, 0.66, 0.8, 0.13, dark);
          if (interactive || desk && end < 0) continue;
          for (let j = 0; j < 3; j++) {
            const y = 0.21 + j * 0.23;
            slab(x, y, z + end * 0.73, 0.66, 0.215, 0.54, cloth);
            slab(x + 0.35, y, z + end * 0.73, 0.06, 0.04, 0.17, trim);
          }
        }
      }
      if (desk && !laptop) {
        slab(x - 0.16, 1.16, z, 0.07, 0.51, 0.09, dark);
        slab(x - 0.16, 1.43, z, 0.09, 0.61, 1.02, dark);
        slab(x - 0.11, 1.43, z, 0.02, 0.52, 0.93, "#10252e");
        for (let i = 0; i < 13; i++) {
          const h = 0.08 + 0.18 * (1 + Math.sin(i * 0.86)) * 0.5 + i * 0.009;
          slab(x - 0.09, 1.21 + h / 2, z + (i - 6) * 0.063, 0.02, h, 0.045, i % 3 ? "#49e3b0" : trim, 0.64);
        }
        slab(x + 0.19, 0.94, z, 0.23, 0.055, 0.69, dark);
        for (let k = 0; k < 3; k++) slab(x + 0.13 + 0.06 * k, 0.974, z, 0.036, 0.015, 0.59, "#b4b9b1");
      }
      if (separate) {
        const node = simple ? BL.bedroomDesk.build(picture) : picture(noShadow(merge(...parts.splice(start))), 0, 0, 0, 0);
        BL.roomPlacement.place(node, row.placements?.worktop || (initial || BL.roomPlacement.home).worktop);
        if (laptop) group.laptop = BL.bedroomLaptop.build(node, panel, picture, simple);
        if (simple) {
          group.projector = BL.bedroomProjector.build(group.laptop, panel, picture, back);
          // A furnished study displays only the idle desktop, including in the editor.
          if (!row.screenShare && !row.laptop) {
            group.projector.on = true;
            group.projector.step();
          }
        }
        if (pieces) pieces.worktop = node;
      }
    }
    if (!simple) {
      const movable = pieces || initial || row.placements?.cabinet, shelfStart = parts.length;
      const shelf = movable ? 0 : -1.55, edge = movable ? 0 : -side;
      slab(edge, 1.74, shelf, 0.1, 1.82, 2.55, dark);
      for (const y of [0.86, 1.2, 2.61]) slab(edge + 0.18, y, shelf, 0.46, 0.085, 2.65, wood);
      if (!movable) accent(edge + 0.08, 2.53, shelf, 0.12, 0.05, 2.39);
      if (accents !== parts) {
        group.accents = createNode({ geometry: noShadow(merge(...accents)), sightHidden: true });
        addChild(group, group.accents);
      }
      for (let i = 0; i < 3; i++) {
        const x = edge + 0.22, z = shelf + (i - 1) * 0.8, piece = l.shelf[i];
        if (piece === "plant") {
          slab(x, 1.4, z, 0.28, 0.32, 0.31, "#c55e36");
          slab(x, 1.56, z, 0.32, 0.08, 0.36, trim);
          for (let j = -2; j <= 2; j++) slab(x, 1.72, z + j * 0.09, 0.21, 0.71 - Math.abs(j) * 0.21, 0.1, j % 2 ? "#3c9267" : "#72b55a");
        } else if (piece === "books") {
          for (let j = 0; j < 5; j++) {
            if (interactive && j === 2) continue;
            const h = 0.46 + (j % 3) * 0.085;
            slab(x, 1.24 + h / 2, z + (j - 2) * 0.116, 0.27, h, 0.11, [cloth, wood, "#a03537", trim, cloth][j]);
            slab(x + 0.14, 1.35, z + (j - 2) * 0.116, 0.015, 0.035, 0.09, "#ffda95");
          }
        } else if (piece === "apple") {
          slab(x, 1.28, z, 0.31, 0.08, 0.47, trim);
          slab(x, 1.49, z, 0.29, 0.34, 0.31, "#d83232");
          slab(x, 1.51, z, 0.27, 0.22, 0.4, "#d83232");
          slab(x, 1.71, z, 0.05, 0.12, 0.04, wood);
          slab(x, 1.75, z + 0.1, 0.09, 0.08, 0.18, "#7fc352");
        }
      }
      if (movable) {
        const node = picture(noShadow(merge(...parts.splice(shelfStart))), 0, 0, 0, 0);
        BL.roomPlacement.place(node, row.placements?.cabinet || (initial || BL.roomPlacement.home).cabinet);
        group.shelfAccent = picture(noShadow(box({ w: 0.12, h: 0.05, d: 2.39, color: light, emissive: glow })),
          0.08, 2.53, 0, 0, 0, node);
        if (pieces) pieces.cabinet = node;
      }
    }
    // The study reserves this wall for the retractable screen.
    if (!simple && l.art !== "none") {
      slab(-side, 2.59, 1.5, 0.12, 1.44, 2.36, wood);
      if (pieces?.artWall) picture(noShadow(parts.pop()), 0, 0, 0, 0, 0, pieces.artWall);
      picture(panel(2.21, 1.31, 384, 224, (g, w, h) => {
        g.fillStyle = cloth; g.fillRect(0, 0, w, h);
        g.fillStyle = "#ffda85"; g.beginPath(); g.arc(273, 74, 42, 0, 2 * Math.PI); g.fill();
        for (let j = 0; j < 3; j++) {
          g.fillStyle = [trim, wood, dark][j];
          for (let x = 0; x < w; x += 8) g.fillRect(x, 96 + j * 44 + Math.round(5 * Math.sin(x / 54 + j * 3)) * 8, 8, h);
        }
        if (l.art === "orchard") {
          g.fillStyle = dark; g.fillRect(94, 73, 17, 118);
          g.fillRect(26, 56, 154, 54); g.fillRect(52, 32, 100, 99);
          g.fillStyle = "#ff6241";
          for (const [x, y] of [[39, 78], [79, 45], [129, 96], [151, 66], [73, 102]]) g.fillRect(x, y, 16, 16);
        }
      }), -side + 0.064, 2.59, 1.5, Math.PI / 2, 0, pieces?.artWall);
    }
    if (l.rug !== "none") {
      const size = BL.roomPlacement.dimensions("rug", simple);
      const node = picture(panel(2 * size.w, 2 * size.d, 300, simple ? Math.round(300 * size.d / size.w) : 340, (g, w, h) => {
        g.fillStyle = dark; g.fillRect(0, 0, w, h);
        g.fillStyle = cloth; g.fillRect(15, 15, w - 30, h - 30);
        g.lineWidth = 5; g.strokeStyle = trim; g.strokeRect(9, 9, w - 18, h - 18);
        g.translate(w / 2, h / 2);
        if (l.rug === "diamond") {
          for (let i = simple ? -1 : 0; i <= (simple ? 1 : 0); i++) {
            g.save(); g.translate(0, i * h / 3); g.rotate(Math.PI / 4);
            for (let d = 24; d < 175; d += 35) g.strokeRect(-d / 2, -d / 2, d, d);
            g.restore();
          }
        } else {
          if (row.portable) g.fillStyle = trim;
          const limit = 30 * Math.floor((h / 2 - 30) / 30);
          for (let y = -limit; y <= limit; y += 30) g.fillRect(-115, y, 230, 7);
        }
      }), 0, 0.016, -1.38, 0, -Math.PI / 2);
      if (row.placements?.rug || initial) BL.roomPlacement.place(node, row.placements?.rug || initial.rug);
      if (pieces) pieces.rug = node;
    }
    if (parts.length) picture(noShadow(merge(...parts)), 0, 0, 0, 0);
    // The study replaces the mattress even before a socket connects.
    // Build the same seats and rest frame without opening a use session.
    if (interactive || simple) {
      group.interiors = BL.bedroomInteriors.create(room, group, row, palettes[l.palette], panel, camera, size, !interactive);
      group.petRug = group.interiors.petRug;
      if (pieces) pieces.interiors = group.interiors;
    }
    return group;
  };

  const clock = seconds => Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
  // The same carved lintel as the fixed rooms. The eleven possible clock
  // glyphs share meshes across all doors and ticks.
  const digits = new Map();
  const digit = ch => {
    if (digits.has(ch)) return digits.get(ch);
    const rows = BL.hubModels.SIGN_GLYPHS[ch], geo = { verts: [], faces: [], lines: [], castShadow: false };
    for (let y = 0; y < 5; y++) for (let x = 0; x < 3; x++) if (rows[y][x] === "1") {
      const i = geo.verts.length / 3, t = 2.5 - y;
      geo.verts.push(x, t - 1, 0, x + 1, t - 1, 0, x + 1, t, 0, x, t, 0);
      geo.faces.push({ i: [i, i + 1, i + 2, i + 3], color: [255, 191, 82], emissive: 0.7 });
    }
    digits.set(ch, geo);
    return geo;
  };
  const nameplate = (door, row) => {
    const { room, node } = door;
    const boardTop = node.position.y + node.geometry.roomLifehashSign.board[4];
    const y = row.expiresAt || row.daysAway ? (boardTop + room.ceiling) / 2 : room.floor + 4;
    const label = row.owner + (row.daysAway ? " " + row.daysAway + "d away" : "");
    const geometry = BL.headquartersModels.roomSign(room, true, label, true, !!row.expiresAt);
    const wood = interiorOf(row)?.plate;
    if (wood) for (const face of geometry.faces) if (!face.roomSignInk) face.color = wood[face.color.join()] || face.color;
    const plate = createNode({
      position: { x: room.entrance.x - Math.sin(room.angle) * 0.32, y,
        z: room.entrance.z + Math.cos(room.angle) * 0.32 },
      rotation: { x: 0, y: -room.angle, z: 0 }, geometry, matrixSignLiving: true, sightHidden: true
    });
    if (row.expiresAt) {
      const { x, z, cell } = geometry.roomLifehashSign.timer;
      for (let i = 0; i < 5; i++) addChild(plate, createNode({ position: { x: x + i * 4 * cell, y: 0, z },
        scale: { x: cell, y: cell, z: 1 }, geometry: digit("0"), matrixSignLiving: true, sightHidden: true }));
    }
    return plate;
  };
  const promptFor = (login, room) => "Help me claim my Ooga Booga Land room in my public GitHub repo " + login +
    "/ooga. Read https://github.com/OogaBoogaX/oogaboogaland/blob/rock/docs/character-repos.md#main-room first. " +
    "Use my existing linked repo if renamed. Preserve my character, wardrobe and other files. " +
    "Use standard 2 in ooga.json with mainRoom true. If I have no character files use characters: []. " +
    "Create main-room/room.json with exactly " + JSON.stringify({ format: 1, room: room.roomKey }) +
    ". Help me publish it on the default branch so OBL can check my claim. Leave the interior as is.";

  const designPrompt = (login, key) => "Help me customize my Ooga Booga Land room at " + JSON.stringify(key) +
    " in my linked GitHub repository for " + login + ". Read https://github.com/OogaBoogaX/oogaboogaland/blob/rock/docs/character-repos.md#preparing-a-room-change. " +
    "Verify my account, repository and current door first. Ask which layout and furnishings I want. " +
    "Use OBL’s room-design tool in a new folder. Keep the existing manifest entries, builder, overrides and other files. " +
    "Do not move or claim a door, export private placements or run repository code. Validate and show me every room-preview image and the diff. " +
    "Wait for my approval before changing my repository or publishing.";

  // Only offer reports for a layout actually on display in this visit.
  let displayed = null;
  const observed = name => {
    if (displayed) for (const site of displayed.values()) {
      const handle = site.occupant || site.owner;
      if (site.revision && site.layout && handle.toLowerCase() === name.toLowerCase())
        return { handle, room: site.key, revision: site.revision };
    }
    return null;
  };
  // Keep both rest IDs, the ladder, weapons and the wake-up point on the
  // same transform. Never move the cached communal navigation endpoint.
  const positionBed = (bed, placement, ladders, bag) => {
    if (!placement && !bed.originalWalk) return;
    // The hearth restores the stock mattress and aisle when it leaves.
    // Do that before capturing walkAt and moving the new preset's bed.
    if (bed.hearth) BL.hq21.leave();
    const room = bed.room, p = placement || BL.roomPlacement.home.bed;
    const c = Math.cos(room.angle), s = Math.sin(room.angle);
    bed.node.position.x = bed.x = room.x - c * p.x + s * p.z;
    bed.node.position.z = bed.z = room.z - s * p.x - c * p.z;
    // The stored mattress faces the headboard. Both beanbags face forward.
    const angle = bed.node.rotation.y = p.yaw * Math.PI / 180 - room.angle + (bag ? Math.PI : 0);
    if (bag && !bed.bunk && !bed.stockBoxes) {
      bed.stockBoxes = bed.collisionBoxes;
      bed.collisionBoxes = new Float64Array([-.59, 0, -.63, .59, bed.sleep.surface, .63]);
    } else if (!bag && bed.stockBoxes) {
      bed.collisionBoxes = bed.stockBoxes;
      bed.stockBoxes = null;
    }
    bed.sr = Math.sin(angle);
    bed.cr = Math.cos(angle);
    if (bed.bunk) {
      bed.bunk.position.x = bed.x;
      bed.bunk.position.z = bed.z;
      bed.bunk.rotation.y = angle;
      const ladder = ladders.find(entry => entry.bunk === bed.bunk), local = bed.bunk.geometry.bunk.ladder;
      ladder.nx = bed.cr;
      ladder.nz = -bed.sr;
      ladder.x = bed.x + bed.cr * local.x + bed.sr * local.z;
      ladder.z = bed.z - bed.sr * local.x + bed.cr * local.z;
    }
    if (!placement) {
      if (bed.standAt) bed.standAt = bed.originalWalk;
      bed.walkAt = bed.originalWalk;
      bed.originalWalk = null;
      return;
    }
    if (!bed.originalWalk) {
      bed.originalWalk = bed.walkAt;
      bed.walkAt = { ...bed.walkAt };
      if (bed.standAt) bed.standAt = bed.walkAt;
    }
    if (bag) {
      // Sleep from the table side. Keep the front free for sitting.
      bed.walkAt.x = bed.x + .87 * bed.cr + 1.16 * bed.sr;
      bed.walkAt.z = bed.z - .87 * bed.sr + 1.16 * bed.cr;
      return;
    }
    const side = bed.sleep.width / 2 + 0.5;
    bed.walkAt.x = bed.x + side * bed.cr;
    bed.walkAt.z = bed.z - side * bed.sr;
  };

  const read = async (path, headers) => {
    const response = await fetch(path, { cache: "no-store", headers, signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error("Room list unavailable");
    return response.json();
  };
  // Profiles and HQ share the public door list. An explicit refresh after a move always starts a new read.
  let pendingRooms = null;
  const publishedRooms = fresh => {
    if (!fresh && pendingRooms) return pendingRooms;
    const reading = read("/api/characters/published?rooms=1&unified=1", { "x-ooga-revisions": "1" })
      .finally(() => { if (pendingRooms === reading) pendingRooms = null; });
    pendingRooms = reading;
    return reading;
  };
  // Match the map's occupied doors only. A hold names the visitor who reserved it.
  const roomOf = async (login, current) => {
    const shared = await BL.roomFeeds.read("rooms-v2", 15000);
    if (!current()) return null;
    const feed = shared || await publishedRooms(false);
    return feed.rooms.find(row => !row.expiresAt && !row.daysAway && row.owner.toLowerCase() === login)?.key || null;
  };

  // `showBed` redraws a bed after its `dressed` bedding is set or cleared.
  const create = (root, hq, viewed, holds, assignBeds, { renderer, camera, showBed, previewDoors }) => {
    const doors = new Map(), sites = new Map(), originals = new Map(), originalRooms = new Map(), visible = [], eligible = new Set();
    const studies = [], desks = [], rugs = new Map();
    displayed = sites;
    for (const door of hq.hangingSigns) doors.set(door.room.roomKey, door);
    let active = true, next = 0, request = 0, offset = 0, near = null, own = null, vacant = [];
    let revision = 0, hearthRoom = null, denRoom, laptop = null, unifiedBedrooms = false;
    // The card can address home from either floor. Only the physical door
    // under the player can offer a knock, move or swap with another room.
    let homeRoom = null, otherRoom = null;
    // The visitor's own claim: whose it is, the rooms it was read beside and when to read it again.
    let below = false, claim = null, claimOf = null, beside = "", claimAt = 0;
    let login = null, custom = false, backup = null, busy = false, folded = false, ready = false;
    const card = document.createElement("aside");
    card.className = "hq-claim menu-panel banner-panel"; card.hidden = true;
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-label", "Room controls");
    card.innerHTML = '<header class="sound-mixer-head"><h2></h2><time></time>' +
      '<button type="button" class="modal-close" aria-label="Close room controls">×</button></header>' +
      '<section class="slab"><p role="status"></p><textarea readonly hidden aria-label="Room prompt"></textarea></section>' +
      '<nav><button type="button" class="primary"></button><button type="button">Check now</button>' +
      '<button type="button" data-action="release">Release reservation</button></nav>';
    const [title, timer, close, note, fallback, primary, check, release] = card.querySelectorAll("h2,time,button,p,textarea");
    const switchRoom = document.createElement("button");
    switchRoom.type = "button"; switchRoom.className = "menu-button"; switchRoom.hidden = true;
    title.parentNode.after(switchRoom);
    const bar = document.createElement("div"), reopen = document.createElement("button");
    bar.className = "hq-room-bar banner-action"; bar.hidden = true;
    card.id = "hq-room-controls";
    reopen.className = "hq-reopen menu-button"; reopen.type = "button";
    reopen.setAttribute("aria-controls", card.id);
    reopen.setAttribute("aria-haspopup", "dialog");
    bar.append(reopen);
    for (const type of ["pointerdown", "mousedown", "touchstart", "keydown"])
      for (const node of [card, bar]) node.addEventListener(type, e => e.stopPropagation());
    document.body.append(card, bar);
    const controls = previewDoors ? BL.bedroomSession.mount(card, () => near) : null;
    const open = room => eligible.has(room) && (!sites.has(room) || !!sites.get(room).daysAway);
    const left = site => Math.max(0, Math.ceil((site.expiresAt * 1000 - (Date.now() + offset)) / 1000));
    // Keep the original reservation controls separate. These buttons are
    // reused as the owner reviews a move, sends an offer or answers one.
    const actions = document.createElement("nav"), buttons = [];
    for (let i = 0; i < 5; i++) {
      const button = document.createElement("button");
      button.type = "button"; actions.append(button); buttons.push(button);
    }
    const awayHint = document.createElement("small");
    awayHint.className = "room-away";
    awayHint.textContent = "Go inside to hold the door open or edit your room.";
    actions.hidden = awayHint.hidden = true; card.append(actions, awayHint);
    let editor = null, editingRoom = null, profileCurrent = null;
    const arrange = async (target, profile) => {
      if (editor || !claim?.library || !own || own.key !== claim.library.room || login !== BL.net.state.me?.login) return;
      // Poll only the descriptors. Request the owner's artwork when
      // opening a preview, and discard it on a room or account change.
      if (claim.library.slots.some(slot => slot.base.interior && !slot.art)) {
        const prior = claim.library, user = login, door = near, choice = review;
        if (!await refresh(true, true) || editor || !active || login !== user || !claim?.library ||
            own?.key !== prior.room || claim.library.version !== prior.version || profile && !profile.current() ||
            !profile && (card.hidden || near !== door || review !== choice)) return;
      }
      // The home card can stay open while the owner walks away during the artwork read.
      if (!target && !profile && interior !== own.room) return;
      if (media && !media.live.hidden) {
        BL.hud.toast("Stop sharing before editing the room.");
        return;
      }
      editingRoom = own.room;
      profileCurrent = profile?.current;
      const user = login, key = own.key;
      const closed = () => {
        editor = editingRoom = null;
        profileCurrent = null;
        if (active) render();
      };
      card.hidden = bar.hidden = true;
      const mattress = hq.mattresses.find(bed => bed.room === own.room && !bed.bunk);
      const upper = hq.mattresses.find(bed => bed.room === own.room && bed.bunk);
      const occupied = item => own?.group?.interiors?.occupied?.(item) ||
        item === "bed" && !!(mattress?.sleeper || upper?.sleeper);
      const write = async data => {
        const version = data.operation === "saveVersion" || data.operation === "removeVersion";
        if (!active || !editor || user !== BL.net.state.me?.login || key !== own?.key ||
            profile && (!profile.current() || data.operation !== "select" && !version)) throw new Error("Room unavailable");
        if (data.item && occupied(data.item) || data.changes && Object.keys(data.changes).some(occupied))
          throw new Error("Item occupied");
        const path = "/api/characters/repo/room";
        const headers = { "content-type": "application/json" };
        if (version) headers["x-obl-player"] = String(BL.net.state.me.id);
        const reply = await fetch(version ? "/api/me/designs" : path, { method: version ? "POST" : "PUT",
          signal: AbortSignal.timeout(10000), headers, body: JSON.stringify(version ? data.copy : data) });
        if (!reply.ok) throw new Error("Room changed");
        const { library } = version ? await read(path + "?art=1") : await reply.json();
        if (!active || user !== BL.net.state.me?.login || key !== own?.key || library?.room !== key) throw new Error("Room changed");
        if (profile?.current()) profile.saved(library);
        window.dispatchEvent(new Event("bedroom-update"));
        refresh();
        return library;
      };
      if (target) {
        const state = claim.library, slot = state.slots[state.active];
        editor = BL.roomEditor.open({ room: target, rendererKind: renderer.kind, label: labelOf(target) + " · Private move preview",
          row: { owner: user, laptop: own.laptop, layout: slot.base, art: slot.art, placements: slot.placements, builtIn: state.builtIn }, closed });
      } else editor = BL.roomEditor.open({ room: own.room, rendererKind: renderer.kind, owner: user, laptop: own.laptop,
        label: labelOf(own.room), state: claim.library, start: profile?.index, write, closed, occupied });
    };
    let review = null, selected = null, presented = null, count = 0;
    const editRoom = () => arrange();
    const disabled = run => busy || run === editRoom && interior !== own?.room;
    const choice = (label, run) => {
      const button = buttons[count++];
      button.hidden = false; button.disabled = disabled(run);
      button.className = count === 1 ? "primary" : "";
      button.removeAttribute("aria-label");
      button.removeAttribute("title");
      button.textContent = label; button.onclick = run;
    };
    // The same action slots take full labels for offers and confirmations.
    const toolIcons = [];
    const tool = (label, name, path, run) => {
      choice(label, run);
      const button = buttons[count - 1];
      button.className = "";
      button.title = name;
      button.setAttribute("aria-label", name);
      if (!toolIcons[count - 1]) {
        const ns = "http://www.w3.org/2000/svg";
        const icon = document.createElementNS(ns, "svg"), line = document.createElementNS(ns, "path");
        icon.setAttribute("viewBox", "0 0 24 24");
        icon.setAttribute("aria-hidden", "true");
        line.setAttribute("d", path);
        icon.append(line);
        toolIcons.push(icon);
      }
      button.prepend(toolIcons[count - 1]);
    };
    const labelOf = room => (room.basement ? "B1 " : "HQ ") + room.index;
    const remaining = deadline => {
      const minutes = Math.ceil((deadline * 1000 - Date.now() - offset) / 60000);
      return minutes >= 60 ? Math.floor(minutes / 60) + "h " + minutes % 60 + "m" : minutes > 0 ? minutes + "m" : "";
    };
    const incoming = item => !item.outgoing && left(item);
    // Keep keyboard focus in the card without letting a repeated Enter commit.
    const cancel = e => { review = null; render(); if (!e.detail) buttons[0].focus(); };
    const ownerCard = (site, mine) => {
      const home = labelOf(own.room), here = labelOf(near), key = near.roomKey;
      const offers = claim.offers.filter(item => left(item) && doors.has(item.source) && doors.has(item.target));
      const sent = offers.find(item => item.outgoing), wait = remaining(claim.moveAfter);
      let index = mine ? offers.findIndex(item => item.token === selected) : -1;
      if (mine && index < 0) index = Math.max(0, offers.findIndex(incoming));
      const item = offers[index], other = item?.other || site?.owner;
      const target = item ? labelOf(doors.get(item.outgoing ? item.target : item.source).room) : here;
      const copy = () => {
        if (!claim.library) return choice("Copy update prompt", () => act("update"));
        choice(claim.library.conflict ? "Review room update" : "Edit room", editRoom);
        if (!claim.library.conflict) choice("Copy design prompt", () => act("design"));
      };
      const payload = item ? { source: item.source, room: item.target, token: item.token, other } :
        { source: own.key, room: key, other };
      const action = mine ? item && !item.outgoing ? "accept" : null : site ? "offer" : "move";
      const signature = JSON.stringify([login, action, payload, !mine && sent?.token]);
      // A poll can reuse the focused Cancel or Decline button for a different offer.
      if ((signature !== presented || review && wait) && actions.contains(document.activeElement)) close.focus();
      presented = signature;
      if (review !== signature || wait) review = null;
      const preview = e => { review = signature; render(); if (!e.detail) buttons[1].focus(); };
      const message = text => { note.textContent = text; };
      primary.parentNode.hidden = true;
      if (review) {
        const moving = action === "move", sending = action === "offer";
        const destination = mine ? item.source : key, library = claim.library;
        const slot = library && !library.retained && library.slots[library.active];
        const blocked = slot && BL.roomPlacement.conflict(slot.base, slot.placements, destination);
        const question = moving ? "Move to " + target + "? " + home + " will be open to everyone immediately." :
          (sending ? "Offer " : "Trade ") + home + " for " + other + "’s " + target + "?" + (sending ? " They have 24 hours to accept." : "");
        message(blocked ? BL.roomPlacement.name(blocked, slot.base) + " won’t fit at " + target + ". Adjust it at " + home + " or switch layouts first." :
          question + (library ? " Your designs follow you. " : " Personal decor follows you. Built-in interiors stay at their doors. ") +
          (moving ? "Moving" : "Swapping") + " cancels pending offers and starts a 24-hour cooldown" + (moving ? "." : " for both owners."));
        choice(moving ? "Confirm move" : sending ? "Send offer" : "Confirm swap", () => act(action, payload));
        if (blocked) buttons[0].disabled = true;
        choice("Cancel", cancel);
        if (slot) choice("Preview my room here", () => arrange(doors.get(destination).room));
      } else if (wait) {
        message("You can move or swap again in " + wait + "." + (mine && !claim.library ? " Update your room file to publish at " + home + "." : ""));
        if (mine) copy();
      } else if (mine && item) {
        selected = item.token;
        message((item.outgoing ? "You offered " + home + " for " + other + "’s " + target :
          other + " offers " + target + " for your " + home) + ". Expires in " + remaining(item.expiresAt) + ".");
        if (item.outgoing) choice("Withdraw offer", () => act("withdraw", payload));
        else {
          choice("Accept", preview);
          choice("Decline", () => act("decline", payload));
        }
        if (offers.length > 1) choice("Next (" + (index + 1) + "/" + offers.length + ")", () => {
          selected = offers[(index + 1) % offers.length].token; render();
        });
        copy();
      } else if (mine && connectedDesk(site) && media && switches && claim.library && !claim.library.conflict) {
        message("");
        actions.className = "room-tools";
        tool("Guests", "Manage guests", "M15 20v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2M9 4a3.5 3.5 0 1 0 .01 0M16 4a3.5 3.5 0 0 1 0 7M18 14q3 1 3 5", guests.onclick);
        tool("Edit room", "Edit room", "M4 16 16 4q1-1 2 0l2 2q1 1 0 2L8 20l-5 1zM14 6l4 4", editRoom);
        tool("Copy prompt", "Copy design prompt", "M8 8h12v13H8zM15 5V3H3v13h2", () => act("design"));
      } else if (mine) {
        message("Visit an open bedroom to move or another owner’s room to request a swap. Publish decor in main-room/room.json.");
        copy();
      } else if (!site) {
        message("Move from " + home + " to " + here + " and bring your personal decor.");
        choice("Move here", preview);
      } else if (sent?.target === key) {
        message("You offered " + home + " for " + other + "’s " + here + ". Expires in " + remaining(sent.expiresAt) + ".");
        choice("Withdraw offer", () => act("withdraw", { ...payload, token: sent.token }));
      } else if (sent || offers.some(o => o.source === key)) {
        message("Choose My room to review your pending offer.");
      } else if (access && !access.swap) {
        message("Swap requests are unavailable.");
      } else if (remaining(claim.offerAfter)) {
        message("Wait a minute before sending another offer.");
      } else {
        message("Ask " + other + " to trade " + here + " for your " + home + ".");
        choice("Request room swap", preview);
      }
      for (let i = count; i < buttons.length; i++) buttons[i].hidden = true;
      actions.hidden = !count;
    };
    // This private read is independent of the public decor feed. Keep
    // hallway swaps on the existing offer and confirmation path.
    let access = null, accessRead = 0, knockButton = null, switches = null, guests = null;
    const doorActions = document.createElement("nav");
    doorActions.hidden = true;
    card.append(doorActions);
    const readDoor = async () => {
      const read = ++accessRead, account = BL.net.state.me?.id;
      if (access) {
        switches?.dispose(); switches = null;
        access = knockButton = guests = null;
        doorActions.hidden = true;
        doorActions.replaceChildren();
      }
      if (!near || !BL.net.state.bedroomAccess || !account) return;
      const key = near.roomKey;
      const result = await BL.bedroomAccess.request(account, "door", { key }).catch(() => null);
      if (!active || read !== accessRead || account !== BL.net.state.me?.id || !result?.door) return;
      const info = access = result.door;
      const add = (label, run) => {
        const button = document.createElement("button");
        button.type = "button"; button.textContent = label; button.onclick = run;
        doorActions.append(button);
        return button;
      };
      if (info.mine) {
        switches = BL.bedroomAccess.privacy(key, true);
        doorActions.append(switches.node);
        guests = add("Manage Guests", () => BL.profileOpen(BL.net.ownCharacter()?.handle || info.login, { guests: true }));
      } else {
        if (info.knock && info.cooling) {
          knockButton = add("Knocked", null);
          knockButton.disabled = true;
          knockButton.title = "Wait five minutes between knocks.";
        } else if (info.knock) knockButton = add("Knock", async e => {
          const b = e.currentTarget;
          b.disabled = true;
          try {
            const response = await BL.bedroomAccess.request(account, "knock", { key });
            if (read !== accessRead) return;
            if (response.rang) b.textContent = "Knocked";
            else { BL.hud.toast("Stand by the door. Wait five minutes between knocks."); b.disabled = false; }
          } catch { b.disabled = false; BL.hud.toast("Couldn’t knock. Try again."); }
        });
        add("View Owner’s Profile", () => BL.profileOpen(info.login));
      }
      render();
    };
    // One room card for the door, the whole interior and nearby shared audio.
    // The personal fader follows the room we're standing in, even when the
    // card is showing our own door. Only the host gets the live actions.
    const strip = document.createElement("div");
    strip.className = "bedroom-strip";
    let interior = null, media = null, personal = null, viewer = false;
    const showMedia = (next, row = null, guest = false) => {
      if (media === next && personal === row && viewer === guest) return;
      if (personal && personal !== row) personal.remove();
      personal = row;
      viewer = guest;
      if (media) { media.panel.remove(); media.live.remove(); }
      media = next;
      if (media) {
        if (!near && !interior) folded = true;
        strip.append(media.live);
        note.parentNode.before(media.panel);
        doorActions.after(awayHint, actions);
      } else {
        doorActions.before(actions);
      }
      if (active) render();
    };
    const render = () => {
      if (editor) { card.hidden = bar.hidden = true; return; }
      const site = sites.get(near), mine = site && site.owner === login, held = site?.expiresAt;
      const owner = own && own.owner === login && !own.expiresAt && !own.daysAway && claim?.home === own.key &&
        Array.isArray(claim.offers) && !held && !site?.daysAway;
      const privateDoor = access && (!site || !held && !site.daysAway && site.owner === access.login);
      doorActions.hidden = !privateDoor || !!review;
      const hidden = !near || !privateDoor && !doors.has(near.roomKey) || !privateDoor && !!site && !held && !mine && !site.daysAway && !owner ||
        !site && !privateDoor && (near === homeRoom || owner && !vacant.includes(near.roomKey));
      actions.className = "";
      actions.hidden = !owner || hidden; count = 0;
      if (!owner || hidden || folded) review = null;
      // Viewers can use the bar directly. Keep door actions and their own room reachable.
      const inStudy = personal && interior && interior === laptop?.room;
      const available = !hidden || !!inStudy || !!media || !!homeRoom;
      const watching = inStudy && viewer && laptop.owner !== login;
      reopen.hidden = !!watching && !homeRoom && !knockButton && !access?.mine;
      if (reopen.hidden) folded = true;
      switchRoom.hidden = !otherRoom;
      switchRoom.disabled = busy;
      if (otherRoom) switchRoom.textContent = near === homeRoom ? "Nearby room · " + labelOf(otherRoom) : "My room · " + labelOf(homeRoom);
      awayHint.hidden = !homeRoom || !own || near !== homeRoom || interior === homeRoom || !!review;
      card.hidden = !available || folded;
      bar.hidden = !available || !folded;
      reopen.setAttribute("aria-expanded", String(!card.hidden));
      note.parentNode.hidden = hidden;
      if (media) media.panel.hidden = watching || media.room === homeRoom && near !== homeRoom;
      // Hall listeners keep the level in the expanded playback controls.
      if (personal && (inStudy || media)) {
        const host = inStudy ? strip : media.sound;
        if (personal.parentNode !== host) host.prepend(personal);
        const dock = folded ? bar : card;
        if (strip.parentNode !== dock) {
          if (folded) bar.append(strip);
          else title.parentNode.after(strip);
        }
      } else strip.remove();
      if (hidden) {
        primary.parentNode.hidden = true;
        if (!available) return;
        title.textContent = labelOf(interior || near || media.room) + " · Room controls";
        timer.textContent = "";
        reopen.textContent = "Room controls";
        return;
      }
      const waiting = backup === near.roomKey, unavailable = (own || homeRoom) && !mine || backup && !waiting;
      const reserve = custom && open(near) && !unavailable && !mine;
      const label = labelOf(near);
      title.textContent = label + " · " + (mine ? held ? "Reserved for you" : "Your room" : held ? "Reserved" : owner && site ? "Claimed" : "Open");
      timer.textContent = held ? clock(left(site)) : "";
      const pending = owner && mine && claim.offers.some(incoming);
      reopen.textContent = pending ? "Room controls · Swap request" : "Room controls";
      fallback.hidden = true;
      if (privateDoor && (!owner || !site)) {
        primary.parentNode.hidden = true;
        actions.hidden = true;
        title.textContent = label + (access.mine ? " · Your room" : " · " + access.login);
        note.textContent = access.mine ? "Manage access from your profile." : "@" + access.login + "’s Room";
        return;
      }
      if (owner) return ownerCard(site, mine);
      note.textContent = !login ? "Sign in with GitHub to claim a room." :
        !ready ? "Couldn’t check your account. Try again shortly." :
        unavailable ? "You already have a room, reservation or backup claim." :
        mine && !held ? "Claimed. Publish changes in main-room/room.json to redecorate." :
        mine ? "Paste the prompt into your clanker. Publish before time runs out, then check here." +
          (site.waiting ? " If you give up the reservation, the first person in line gets the room." : "") :
        waiting ? "You’re first in line. If the reservation expires unused or is given up, this room is yours." :
        held ? site.owner + (site.waiting ? " has this hour. Someone is already first in line." :
          " has this hour. Publish a valid room first to get it if they give it up or let it expire.") :
        site?.daysAway ? site.owner + " was last seen " + site.daysAway + " days ago. All rooms are claimed. " +
          (reserve ? "Reserve this one to publish your room." : "You can claim this one through GitHub.") :
        reserve ? "Get an hour to publish your room. Your username and timer will appear above the door." :
        "Default Oogas can claim through GitHub. Paste the prompt into your clanker, publish, then check here.";
      primary.hidden = !!login && !!(!ready || mine && !held || unavailable || waiting || held && !mine && site.waiting);
      primary.textContent = !login ? "Sign in with GitHub" : reserve ? "Reserve for 1 hour" : "Copy clanker prompt";
      primary.dataset.action = !login ? "login" : reserve ? "reserve" : "copy";
      check.hidden = primary.hidden || !login || reserve;
      release.hidden = !mine || !held;
      primary.parentNode.hidden = primary.hidden && release.hidden;
      primary.disabled = check.disabled = release.disabled = busy || !!held && !left(site);
    };
    const selectRoom = (room, keepOpen) => {
      editor?.dispose();
      near = room; review = selected = null;
      controls?.render();
      readDoor();
      const home = near === homeRoom || !!own && !own.expiresAt && own.room === near;
      const site = sites.get(near);
      const claimed = site && !site.expiresAt && !site.daysAway || near && !doors.has(near.roomKey);
      folded = !keepOpen && (!near || (home ? !claim?.offers?.some(incoming) : !!claimed));
      render();
    };
    switchRoom.onclick = () => {
      selectRoom(near === homeRoom ? otherRoom : homeRoom, true);
      card.scrollTop = 0;
    };
    const dismiss = event => {
      const restore = !event?.detail && card.contains(document.activeElement);
      if (homeRoom && near !== homeRoom) selectRoom(homeRoom, true);
      folded = true; render();
      if (restore && !bar.hidden) reopen.focus({ preventScroll: true });
    };
    close.onclick = dismiss;
    reopen.onclick = e => {
      folded = false; render();
      card.scrollTop = 0;
      if (!e.detail) close.focus({ preventScroll: true });
    };
    card.addEventListener("click", e => { if (e.detail && e.target.tagName === "BUTTON") e.target.blur(); });
    const escape = e => {
      if (!card.hidden && e.key === "Escape" && !document.querySelector("dialog:modal")) {
        e.preventDefault(); e.stopPropagation(); dismiss();
      }
    };
    document.addEventListener("keydown", escape, true);
    const act = async (action, change) => {
      const room = near, user = login;
      if (busy || !room || user !== BL.net.state.me?.login) return;
      if (action === "copy" || action === "update" || action === "design") {
        const text = action === "copy" ? promptFor(user, room) : action === "design" ? designPrompt(user, room.roomKey) :
          "In my linked Ooga repository for " + user +
            ", update only the room key in main-room/room.json to " + JSON.stringify(room.roomKey) +
          ". Preserve my decor and all other files. Help me publish the updated file on the default branch.";
        try {
          await navigator.clipboard.writeText(text);
          if (near === room && login === user) note.textContent = action === "design" ? "Copied. Choose your design and review the previews before publishing." :
            action === "update" ? "Copied. Paste into your clanker to update the door key." :
              "Copied. Paste into your clanker, then check here once it’s published.";
        } catch {
          if (near === room && login === user) { fallback.value = text; fallback.hidden = false; fallback.select(); }
        }
        return;
      }
      const givingUp = action === "release", site = sites.get(room);
      if (givingUp && (!site?.expiresAt || site.owner !== user || !left(site))) return;
      busy = true; review = null; ++request; render();
      note.textContent = change ? "Updating rooms…" : givingUp ? "Giving up reservation…" : action === "reserve" ? "Reserving…" : "Checking GitHub…";
      try {
        const reply = await fetch("/api/characters/repo/" + (action === "check" ? "sync" : "room"), {
          method: change ? "PUT" : givingUp ? "DELETE" : "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(30000),
          body: JSON.stringify(change ? { ...change, action } : { room: room.roomKey, expiresAt: givingUp ? site.expiresAt : undefined })
        });
        const result = await reply.json();
        if (!active || user !== BL.net.state.me?.login) return;
        window.dispatchEvent(new Event("bedroom-update"));
        await refresh();
        if (near === room && login === user) {
          if (change) {
            const destination = action === "accept" ? change.source : change.room;
            const status = result.error || (!result.changed ? "Couldn’t confirm the change." :
              action === "withdraw" ? "Offer withdrawn." : action === "decline" ? "Offer declined." :
              action === "offer" ? "Offer sent." : "You moved to " + labelOf(doors.get(destination).room) + ".");
            note.textContent = status + " " + note.textContent;
          } else if (result.error) note.textContent = result.error;
          else if (action === "check" && !own?.layout && !backup) note.textContent = "No claim found yet. Check that your room is on the default branch.";
        }
      } catch {
        if (near === room && login === user) {
          render();
          note.textContent = "Couldn’t reach the island. " + note.textContent;
        }
      }
      finally {
        busy = switchRoom.disabled = false;
        for (const button of buttons) button.disabled = disabled(button.onclick);
        const current = sites.get(near);
        primary.disabled = check.disabled = release.disabled = !!current?.expiresAt && !left(current);
      }
    };
    primary.onclick = () => {
      if (primary.dataset.action === "login") location.assign("/auth/login?next=%2Fhq");
      else act(primary.dataset.action);
    };
    check.onclick = () => act("check");
    release.onclick = () => act("release");
    // Build an owner's interior a slice a frame, then upload it. Until it is all there, or if its pictures fail, the
    // room stays plain.
    const interiorSteps = function* (site, slice) {
      const { pictures, build, bedding } = site.interior.module(), { pause } = BL.buildTasks;
      let art = null, failed = false;
      pictures().then(ready => { art = ready; }, () => { failed = true; });
      while (!art && !failed) yield;
      if (failed) return;
      const { group, animate } = yield* build(site.room, art, slice);
      const sheets = yield* bedding(site.room, slice);
      for (const geometry of new Set(group.children.map(node => node.geometry))) {
        renderer.prepareGeometry(geometry, true);
        yield* pause(slice);
      }
      const bed = hq.mattresses.find(bed => bed.room === site.room && !bed.bunk);
      bed.dressed = sheets;
      showBed(bed);
      Object.assign(site, { bed, group, animate });
      addChild(root, group);
    };
    const stepInterior = (site, now, p, feet) => {
      const { room, ready } = site, reach = site.close ? FAR : NEAR;
      const close = feet < room.ceiling && (p.x - room.x) ** 2 + (feet - room.floor) ** 2 + (p.z - room.z) ** 2 <= reach * reach;
      // Walking away forgets a failed try, so the next approach asks again.
      if (site.close && !close && !site.group) ready.reset();
      site.close = close;
      site.warming = false;
      if (!close) { if (site.group) site.group.visible = false; return; }
      if (!site.group) {
        const inside = holds(room, p.x, feet, p.z, 0);
        if (inside && !site.inside) ready.commit();
        site.inside = inside;
        ready.approach();
        const working = ready.working;
        ready.step(inside ? HURRY : SLICE);
        site.warming = working || ready.working;
        if (!site.group) return;
      }
      // The hallway is dressed too, so it stays while the player is in it or near its arch, whichever way they face.
      site.group.visible = viewed(room) || holds(room, p.x, feet, p.z, 9);
      if (site.group.visible) site.animate(now, camera.position);
    };
    // A publication can fill an empty door or remove the last site. Read
    // the public list once even when both ends of a move changed.
    let freshAfter = 0, reporting = 0, readingBeds = 0, bedRead = 0, bedUntil = 0;
    const receive = key => {
      if (!active || key !== undefined && !doors.has(key)) return;
      freshAfter = Date.now();
      bedRead = 0;
      if (!document.hidden && !busy) refresh();
      else next = 0;
    };
    const resume = () => {
      if ((below || BL.net.state.bedReporter) && !document.hidden) receive();
    };
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", resume);
    const previewSaved = async (key, index, name, current, saved) => {
      if (!active || editor || !current()) return false;
      if (!await refresh() || !current() || own?.key !== key || claim?.library?.slots[index]?.name !== name) return false;
      await arrange(null, { index, current, saved });
      return !!editor;
    };
    if (BL.roomPlacement) Object.assign(BL.roomPlacement, { receive, previewSaved });
    const releaseArt = site => {
      site.loadingArt?.abort();
      site.loadingArt = null;
      site.group?.artActions?.dispose();
      if (site.group) removeChild(root, site.group);
      site.group = null;
    };
    const requestArt = async site => {
      const controller = site.loadingArt = new AbortController();
      try {
        const solo = preview || location.protocol === "file:" && !BL.net.state.backend;
        const allowed = () => active && interior === site.room && sites.get(site.room) === site &&
          BL.net.state.characterRepos && !site.revoked && !site.expiresAt && Date.now() - site.checkedArt < 60000 &&
          !BL.characters.visibility?.hiddenOwner(site.ownerKey) && (solo || BL.net.state.interiors &&
            BL.bedroomSession.connected && BL.bedroomSession.gates.get(site.key)?.inside);
        const group = await BL.roomArt.load(site, controller.signal, allowed, solo, solo ? null : hq.solids.walkable);
        if (!active || controller.signal.aborted || sites.get(site.room) !== site) return;
        site.group = group;
        addChild(root, group);
      } catch {
        // Stay in the standard shell. Retry only on a subsequent fresh
        // room decision, never at frame rate or on a retired site.
        if (!controller.signal.aborted) site.failedArt = site.checkedArt;
      } finally {
        if (site.loadingArt === controller) site.loadingArt = null;
      }
    };
    const remove = site => {
      if (site.layout?.interior) releaseArt(site);
      site.gates?.dispose();
      site.group?.interiors?.dispose();
      if (site.ready) site.ready.reset();
      if (site.bed) { site.bed.dressed = null; showBed(site.bed); }
      if (site.group) removeChild(root, site.group);
      removeChild(root, site.plate);
      const door = doors.get(site.room.roomKey);
      if (door) door.node.visible = true;
    };
    // Update countdown digits once a second, independent of the frame rate.
    let interval = 0, retryAt = 0;
    const tick = () => {
      let expired = false;
      for (const site of visible) if (site.expiresAt) {
        const seconds = left(site);
        site.plate.visible = seconds > 0;
        if (seconds) {
          const text = clock(seconds).padStart(5, "0");
          for (let i = 0; i < 5; i++) site.plate.children[i].geometry = digit(text[i]);
        } else expired = true;
        if (site.room === near) {
          timer.textContent = clock(seconds);
          if (!seconds) primary.disabled = check.disabled = release.disabled = true;
        }
      }
      if (expired && Date.now() >= retryAt) { retryAt = Date.now() + 10000; next = 0; }
    };
    // Use a fresh public list after an action. Otherwise share the island's read
    // and fetch private offers while the owner is inside or using the card.
    // A scheduled poll must not cancel the owner's pending preview.
    // Explicit refreshes, account changes and departures still supersede it.
    let opening = 0;
    const refresh = async (fresh = true, previewArt = false) => {
      if (!active || !fresh && opening && opening === request) return;
      const generation = ++request, user = BL.net.state.me?.login;
      if (previewArt) opening = generation;
      const stale = () => !active || generation !== request || user !== BL.net.state.me?.login;
      try {
        const reporter = BL.net.state.bedReporter;
        readingBeds = reporter;
        let shared = !fresh && !reporter && await BL.roomFeeds?.read("rooms-v2", 15000);
        if (shared && BL.roomFeeds.at(shared) <= freshAfter) shared = null;
        // The room can take seconds to answer: ask the Worker only for a visitor still here.
        if (stale()) return;
        const feed = preview ? BL.bedroomInteriors.fixture() : shared || await publishedRooms(fresh || reporter || !!freshAfter);
        // `now` is the server's clock when the list was read, which for a shared one was a while ago.
        const { rooms, keys, now } = feed, readAt = shared ? BL.roomFeeds.at(shared) : Date.now(), around = JSON.stringify([rooms, keys, feed.vacant, feed.denReserved, feed.unifiedBedrooms]);
        let account = user === claimOf ? claim : null;
        const ask = user && (fresh || below && (!account || around !== beside || Date.now() >= claimAt ||
          near && account.home === near.roomKey && (near === interior || !folded)));
        if (ask) account = await read("/api/characters/repo/room" + (editor || previewArt ? "?art=1" : ""))
          .catch(() => editor ? account : null);
        if (stale() || !Array.isArray(rooms) || rooms.length > hq.roomSigns.length) return;
        const unified = feed.unifiedBedrooms === true;
        if (unified) for (const door of hq.roomSigns) doors.set(door.room.roomKey, door);
        if (ask) { beside = around; claimAt = Date.now() + 300000; }
        claim = account; claimOf = user;
        offset = Number.isFinite(now) ? now * 1000 - readAt : 0;
        const seen = new Map();
        let timed = false;
        for (const row of rooms) {
          const door = doors.get(row.key), room = door?.room;
          if (!room || !unified && door.originalRoom) continue;
          // A poll during a brief dropout must not rebuild the same study
          // under its sitter. The session still requires fresh permissions.
          const old = sites.get(room);
          const returning = old?.interiorActions && old.group.laptop && (BL.bedroomUse.recovering || BL.bedroomMedia.recovering);
          const interiors = preview || !!((BL.net.state.interiors || returning) && row.revision && !row.expiresAt && !row.revoked);
          const signature = JSON.stringify(row) + (interiors ? ":interactive" : "");
          const interior = interiorOf(row);
          const site = old?.signature === signature ? old : { ...row, signature, room, plate: nameplate(door, row),
            group: row.layout?.palette ? dress(room, row, null, camera, renderer.size, interiors) : null, painted: !!interior, interior: renderer.kind === "webgl2" ? interior : null };
          if (row.layout?.interior) {
            BL.characters.visibility?.identify(row.owner, row.ownerKey);
            site.checkedArt = readAt;
          }
          if (interiors && site.group?.interiors) site.interiorActions = site.group.interiors;
          if (site !== old && site.interior) site.ready = BL.doorReady.create({ code: site.interior.code, scope: "hub", steps: slice => interiorSteps(site, slice) });
          if (row.expiresAt) timed = true;
          seen.set(room, site);
        }
        let changed = unifiedBedrooms !== unified || sites.size !== seen.size || eligible.size !== keys?.length;
        unifiedBedrooms = unified;
        for (const [room, old] of sites) if (seen.get(room) !== old) { changed = true; remove(old); }
        if (changed || keys?.some(key => !eligible.has(doors.get(key)?.room))) revision++;
        vacant = Array.isArray(feed.vacant) ? feed.vacant : [];
        if (!unified) for (const door of hq.roomSigns) if (door.originalRoom) doors.delete(door.room.roomKey);
        eligible.clear();
        for (const key of keys || []) if (doors.has(key)) eligible.add(doors.get(key).room);
        sites.clear(); visible.length = 0;
        for (const site of originals.values()) {
          if (seen.has(site.room)) { site.gates?.dispose(); site.gates = null; }
          else visible.push(site);
        }
        originalRooms.clear();
        studies.length = desks.length = 0; rugs.clear();
        hearthRoom = null;
        denRoom = feed.denReserved ? null : undefined;
        login = user; ready = !!account; custom = !!account?.custom; backup = account?.backup; own = null;
        for (const [room, site] of seen) {
          // Only the Worker's grant may connect a study to shared media.
          if (connectedDesk(site) && site.group?.laptop) desks.push(site);
          const props = site.group?.interiors;
          if (props?.sleepingBag) {
            studies.push(props);
            if (props.rugOwner) rugs.set(props.rugOwner, site);
          } else if (site.layout?.interior && !site.revoked && !site.expiresAt && !site.daysAway) {
            // Art can arrive or disappear between feed updates. Resolve the
            // current group only when the owner's follower asks for its spot.
            rugs.set(BL.characters.ownedBy(site.owner)?.handle || site.owner, site);
          }
          if (site.portable && site.builtIn === "hearth") hearthRoom = room;
          if (site.portable && site.builtIn === "den") denRoom = room;
          if (site.portable && ["den", "office", "bedroom"].includes(site.builtIn)) originalRooms.set(site.builtIn, room);
          if (site.group && !site.group.parent) addChild(root, site.group);
          if (!site.plate.parent) addChild(root, site.plate);
          doors.get(room.roomKey).node.visible = !!(site.expiresAt || site.daysAway);
          if (site.owner === login || site.occupant && site.occupant === login) own = site;
          sites.set(room, site); visible.push(site);
        }
        // A poll renders before the next step. Keep an unchanged subscription
        // so a viewer's folded bar does not gain a Room controls button.
        if (laptop && !desks.includes(laptop)) laptop = null;
        if (editor && (editingRoom !== own?.room || !claim?.library || own?.owner !== login)) editor.dispose();
        else if (editor && ask) editor.sync(claim.library);
        if (changed) for (const bed of hq.mattresses) {
          const site = sites.get(bed.room);
          const bag = site?.group?.interiors?.sleepingBag;
          const initial = (bag || site?.portable && site.layout?.architecture?.partition) &&
            BL.roomPlacement.defaults(site.layout, site.key, bag);
          positionBed(bed, (site?.group?.studyPlacements || site?.placements)?.bed || initial?.bed, hq.ladders, bag);
          if (bag && !bed.bunk) {
            site.bed = bed;
            site.group.interiors.homeBed = bed;
            bed.dressed = BL.bedroomInteriors.sleeper();
            showBed(bed);
          }
        }
        // A detached claim has no public nameplate. Only a vacant door can take another sleeper.
        assignBeds(sites, feed.vacant);
        bedRead = reporter;
        bedUntil = readAt + 30000;
        if (near && BL.net.state.bedroomAccess) readDoor();
        clearInterval(interval);
        if (timed) { interval = setInterval(tick, 1000); tick(); }
        render();
        return true;
      } catch { /* Preserve the last good view through a failed poll. */ }
      finally {
        if (opening === generation) opening = 0;
        if (generation === request) readingBeds = 0;
      }
    };
    // Walking phase already arrives with the normal body pose. Only
    // replay a plant inside a nearby bedroom and never after a teleport.
    const footstep = (cave, rec) => {
      const gait = rec.visualBody ? rec.visual?.[17] : 0;
      const phase = gait >= 1 && gait <= 629 && !rec.rest ? (gait > 315 ? 2 : 1) : 0;
      const previous = cave.bedroomFoot;
      cave.bedroomFoot = phase;
      if (!phase || !previous || previous === phase) return;
      const p = cave.root.position;
      for (let i = 0; i < visible.length; i++) {
        const actions = visible[i].interiorActions;
        if (actions?.inside(p, p.y - cave.baseY)) { actions.cue(p, "foot"); break; }
      }
    };
    const canvasCullAt = (eye, terrain) => {
      // Facing the hall hides the decor before the eye leaves its tunnel.
      for (let i = 0; i < visible.length; i++) {
        const cull = visible[i].interiorActions?.canvasCullAt(eye, terrain);
        if (cull) return cull;
      }
      return null;
    };
    const fireAt = focus => {
      // A first-person target can be beyond the wall. Prefer the eye's
      // room, keeping the target for an orbit looking in from outside.
      // Public art follows its visible group even without a live socket.
      // Only preset fires need the interactive bedroom session.
      const eye = camera.position, presets = preview || BL.net.state.interiors;
      let target = null;
      for (let i = 0; i < visible.length; i++) {
        const { group, room } = visible[i];
        if (group?.visible && group.artLights) {
          if (holds(room, eye.x, eye.y, eye.z, 0)) return group.artLights;
          if (holds(room, focus.x, focus.y, focus.z, 0)) target = group.artLights;
        }
        const props = presets && group?.interiors;
        if (!props) continue;
        if (props.inside(eye, eye.y)) return props.fire;
        if (props.inside(focus, focus.y)) target = props.fire;
      }
      return target;
    };
    const nearby = (x, feet, z, reach) => {
      const art = interior && sites.get(interior)?.group?.artActions;
      if (art) return art.nearby(x, feet, z, reach);
      for (let i = 0; i < visible.length; i++) {
        const action = visible[i].group?.interiors?.nearby(x, feet, z, reach);
        if (action) return action;
      }
      return null;
    };
    const step = (now, p, feet, dt = 0, actors, pet, hour = 12, zone = BL.net.state.zone, sleeping = false) => {
      // The local Worker can enforce admission even on a page opened
      // without the debug controls.
      if (!spaces.length && (previewDoors || BL.bedroomSession?.gates.size)) enablePrivacy();
      if (spaces.length || BL.net.state.hqFence) checkPet(pet);
      if (preview && !request) refresh();
      const underground = feet < -4 && BL.net.state.characterRepos;
      if (login && login !== BL.net.state.me?.login) {
        editor?.dispose();
        login = claimOf = claim = own = backup = selected = review = null;
        ready = custom = false; next = 0; ++request; readDoor(); render();
      }
      if (underground !== below) { below = underground; if (below) next = 0; }
      const reporter = BL.net.state.bedReporter;
      if (reporter !== reporting) {
        reporting = reporter;
        // A swap notice can start the read before the next frame.
        if (reporter) next = bedRead === reporter || readingBeds === reporter ? now + 20 : 0;
      }
      const host = BL.net.state.hostId && BL.net.state.hostId === BL.net.state.selfId;
      if ((underground || BL.net.state.characterRepos && (host || reporter)) && now >= next && !document.hidden && !BL.net.idle && !busy) {
        next = now + 20;
        refresh(false);
      }
      // Only a recognised doorway can offer claims or private actions.
      let closest = null, inside = null;
      if (feet < -4) for (let i = 0; i < hq.roomSigns.length; i++) {
        const room = hq.roomSigns[i].room;
        if (!unifiedBedrooms && denRoom !== undefined && room === hq.denSite.source) continue;
        if (!holds(room, p.x, feet, p.z, 1)) continue;
        const dx = p.x - room.x, dz = p.z - room.z, s = Math.sin(room.angle), c = Math.cos(room.angle);
        if (Math.abs(dx * s - dz * c) <= room.depth / 2 && Math.abs(dx * c + dz * s) <= room.width / 2) inside = room;
        if (underground && (eligible.has(room) || BL.net.state.bedroomAccess && !doors.has(room.roomKey))) closest = room;
        if (inside || closest) break;
      }
      if (BL.petPresence?.home) BL.petPresence.visit(root, sites.get(closest), closest && viewed(closest) && holds(closest, p.x, feet, p.z, 0));
      const inHQ = zone === "hq" || zone === "hq-basement";
      // An idle HQ 2 owner can watch a study they visit. Keep a live HQ 2
      // capture across both floors even when it has no audience.
      const study = inside && sites.get(inside);
      const followStudy = study?.roomScreen && study.group?.laptop && !BL.bedroomMedia.roaming;
      let nearest = Infinity;
      laptop = null;
      for (let i = 0; i < desks.length; i++) {
        const desk = desks[i], r = desk.room;
        if (desk.roomScreen && r !== inside) continue;
        if (followStudy ? desk === study : desk.owner === login) { laptop = desk; break; }
        if (feet < r.floor - .2 || feet > r.ceiling) continue;
        const dx = p.x - r.x, dz = p.z - r.z;
        const distance = r === inside ? -1 : dx * dx + dz * dz;
        if (distance < nearest) { laptop = desk; nearest = distance; }
      }
      // A lost repository link can hide the public listing while the
      // private session still identifies the owner's door.
      const assigned = BL.bedroomSession?.own;
      const permanent = own && own.owner === login && !own.expiresAt && !own.daysAway &&
        (claim?.home === own.key || assigned?.key === own.key) ? own.room :
        !own && login && assigned && BL.net.state.bedroomAccess ? doors.get(assigned.key)?.room : null;
      const home = inHQ ? permanent : null;
      if (permanent && !inHQ) closest = inside = null;
      const other = home && closest !== home ? closest : null;
      const changedRoom = inside !== interior || other !== otherRoom || home !== homeRoom;
      const visiting = !!otherRoom && near === otherRoom;
      const target = visiting && other === otherRoom ? other : home || closest;
      interior = inside;
      homeRoom = home; otherRoom = other;
      if (target !== near) selectRoom(target, !!home && visiting && !folded);
      else if (changedRoom) {
        if (!near) folded = true;
        render();
      }
      if (profileCurrent && !profileCurrent()) editor.dispose();
      editor?.step();
      if (knockButton) {
        const dx = p.x - near.entrance.x, dz = p.z - near.entrance.z;
        const s = Math.sin(near.angle), c = Math.cos(near.angle), along = dx * s - dz * c;
        const hide = along < -2.5 || along > .8 || Math.abs(dx * c + dz * s) >= 1.8 || Math.abs(feet - near.floor) > 1.5;
        if (knockButton.hidden !== hide) knockButton.hidden = hide;
      }
      // The study has an owner-only rest. A visitor using an ordinary
      // bunk should never end the owner's share.
      const asleep = laptop?.bed ? laptop.group.interiors.sleeping() : laptop?.group.interiors?.ownerResting();
      if (laptop && !laptop.roomScreen) BL.bedroomLaptop.fold(laptop.group.laptop, !!asleep, dt);
      const deskOwner = !!laptop && laptop.owner === login;
      const stop = deskOwner && (!inHQ || sleeping || asleep) || asleep && BL.bedroomInteriors.preview;
      BL.bedroomMedia.step(stop ? null : laptop, camera, p, feet, showMedia, deskOwner);
      // The previous screen still needs to retract after switching rooms.
      for (let i = 0; i < desks.length; i++) {
        const desk = desks[i], group = desk.group;
        // A share-capable study is an ordinary idle study until this
        // particular desk has media, even if the visitor is elsewhere.
        if (desk.roomScreen) {
          const resting = !!group.interiors?.sleeping();
          BL.bedroomLaptop.fold(group.laptop, resting, dt);
          if (desk !== BL.bedroomMedia.playing) group.projector.on = !resting;
        }
        group.projector?.step(dt);
      }
      for (let i = 0; i < visible.length; i++) {
        const site = visible[i];
        if (site.original) {
          // Only the original assignment gets a gate here. A stored or
          // relocated Den must not leave a second entrance in B1.
          const session = BL.bedroomSession;
          const assigned = session.connected || session.gates.size ? session.gates.has(site.room.roomKey) : previewDoors;
          if (!assigned || site.original.room !== site.room) {
            site.gates?.dispose();
            site.gates = null;
            continue;
          }
          site.gates ||= BL.bedroomGates.create(root, hq, site);
        } else if (spaces.length && !site.expiresAt && !site.daysAway && site.layout) {
          // The hearth owns its door and its first-draw fence. HQ 33 has a painted window.
          const hearth = renderer.kind === "webgl2" && !site.layout.palette &&
            (site.portable ? site.builtIn === "hearth" : site.layout.room === "HQ-21");
          if (!hearth) site.gates ||= BL.bedroomGates.create(root, hq, site);
        }
        site.gates?.step(dt, p, feet, camera.position, actors);
        if (site.layout?.interior) {
          const gate = BL.bedroomSession?.gates.get(site.key);
          const allowed = underground && renderer.kind === "webgl2" && site.room === closest && site.revision &&
            !BL.characters.visibility?.hiddenOwner(site.ownerKey) && (!gate || gate.inside || gate.enter) && Date.now() - site.checkedArt < 60000;
          if (!allowed) {
            if (site.group || site.loadingArt) releaseArt(site);
          } else if (site.group) {
            site.group.visible = viewed(site.room);
            site.group.artActions?.sync(dt);
            if (site.group.visible) site.group.sampleArt(now, hour < 5 || hour >= 19, actors, p, feet);
          } else if (!site.loadingArt && site.checkedArt !== site.failedArt) requestArt(site);
        } else if (site.interior) stepInterior(site, now, p, feet);
        else if (site.group) {
          site.group.visible = viewed(site.room);
          const props = site.group.interiors;
          props?.step(dt, p, feet, site);
          if (props?.sleepingBag && !connectedDesk(site)) {
            const sleeping = props.sleeping();
            BL.bedroomLaptop.fold(site.group.laptop, sleeping, dt);
            site.group.projector.on = !sleeping;
            site.group.projector.step(dt);
          }
        }
      }
    };
    const cameraClear = (x, y, z, tx, ty, tz, radius) => {
      for (let i = 0; i < visible.length; i++) {
        const gate = visible[i].gates;
        if (gate && !gate.cameraClear(x, y, z, tx, ty, tz, radius)) return false;
      }
      return true;
    };
    const transmission = (a, b) => {
      let gain = 1;
      for (let i = 0; i < visible.length && gain; i++) {
        const gate = visible[i].gates;
        if (gate) gain *= gate.transmission(a, b);
      }
      return gain;
    };
    // The socket can know a claim before the public decor feed arrives.
    // The visual owner of a custom door also need not be a standard gate.
    const spaces = [], petAt = { x: 0, y: 0, z: 0 }, previous = { x: 0, y: 0, z: 0 };
    let drive = null, petWindow = null;
    const gatesFor = room => (sites.get(room) || originals.get(room))?.gates;
    const enablePrivacy = () => {
      // These rooms already own their signs and beds. Share the entrance
      // controller without putting a second assignment into the claim feed.
      for (const original of hq.denSites) {
        const room = original.source || original.room;
        const site = { original, room, owner: original.spec.owner, gates: null };
        originals.set(room, site);
        visible.push(site);
      }
      for (const sign of hq.roomSigns) {
        const room = sign.room;
        spaces.push({ room, s: Math.sin(room.angle), c: Math.cos(room.angle),
          door: Math.hypot(room.entrance.x, room.entrance.z) + 0.37, roof: null });
      }
      Object.assign(BL.mainRoom, { cameraClear, transmission, privateAt, labelsVisible, protectView, spaceAt });
    };
    const spaceAt = (p, pad = 0) => {
      if (p.y > -2.75 + pad || p.y < -23.51 - pad) return null;
      for (let i = 0; i < spaces.length; i++) {
        const { room, s, c, door } = spaces[i];
        if (p.y < room.floor - 0.01 - pad || p.y >= room.ceiling + pad) continue;
        const z = p.x * s - p.z * c;
        if (z < door - pad || z > room.radius + room.depth / 2 + pad ||
            Math.abs(p.x * c + p.z * s) > pad + (z < room.radius - room.depth / 2 - pad ? room.corridorWidth / 2 : room.width / 2)) continue;
        const gates = gatesFor(room);
        if (!pad && gates?.outsideWindow(p)) continue;
        if (BL.bedroomSession.gates.has(room.roomKey) || gates) return room;
      }
      return null;
    };
    // A plate is a screen overlay, so the depth buffer cannot hide it.
    // Suppress marks across boundaries. Leave the actual bodies visible
    // through glass and open doors.
    const labelsVisible = p => {
      const room = spaceAt(p), eye = camera.position;
      // A pet's eye alone never makes the driver an occupant.
      if (room !== spaceAt(eye) || room && BL.bedroomSession.gates.get(room.roomKey)?.inside === false) return false;
      return !room || gatesFor(room)?.labelsVisible(eye, p) !== false;
    };
    const privateAt = p => {
      const room = spaceAt(p);
      return !!room && !BL.bedroomSession.gates.get(room.roomKey)?.inside;
    };
    // An overhead slice removes the rock ceiling. Keep a cap over both
    // the room and its throat for every non-occupant, regardless of lock.
    const roofOf = ({ room, door }) => {
      const length = room.radius - room.depth / 2 - door;
      const color = "#57473f";
      const geometry = noShadow(merge(box({ w: room.width + 0.4, h: 0.16, d: room.depth + 0.4, color }),
        box({ w: room.corridorWidth + 0.4, h: 0.15, d: length + 0.4, color, offset: { z: (room.depth + length) / 2 } })));
      geometry.cutawayPreserve = true;
      const roof = createNode({ geometry, position: { x: room.x, y: room.ceiling, z: room.z },
        rotation: { x: 0, y: -room.angle, z: 0 }, sightHidden: true });
      addChild(root, roof);
      return roof;
    };
    const lastEye = { x: 0, y: 0, z: 0 };
    let haveEye = false, covered = false;
    const forbidden = (p, pad) => {
      const room = spaceAt(p, pad), access = room && BL.bedroomSession.gates.get(room.roomKey);
      return access && !access.inside && !access.enter ? room : null;
    };
    // A solo pet reaching an open window does not admit its driver.
    // Keep the camera with the same drive only for this public crossing.
    const checkPet = pet => {
      const next = pet?.drive;
      if (!next) { drive = petWindow = null; return; }
      petAt.x = next[0]; petAt.y = next[1]; petAt.z = next[2];
      // A solo pet cannot transfer its owner to another Room. A mounted
      // rider crosses with the body and follows normal admission.
      const fenced = pet.solo && BL.net.state.hqFence && BL.bedroomWindow.hqPrivate(petAt.x, petAt.y, petAt.z);
      const room = !fenced && forbidden(petAt, 0), gates = room && gatesFor(room);
      const crossed = gates && drive === next && BL.bedroomSession.gates.get(room.roomKey).pane &&
        (petWindow === gates || gates.crossesWindow(previous, petAt));
      // A solo pet can cross while its pilot stays on the ledge.
      if (crossed && !petWindow) BL.net.poseNow();
      petWindow = crossed ? gates : null;
      if (fenced || room && !crossed) {
        // Drop control before the pilot samples the pet's eyes.
        pet.stopControl();
        pet.mode = 0;
        pet.node.visible = pet.warm = false;
        drive = null;
        return;
      }
      drive = next;
      previous.x = petAt.x; previous.y = petAt.y; previous.z = petAt.z;
    };
    // Targeted looks and pet views can replace the swept orbit entirely.
    // Recheck the last eye too, since this frame may revoke its access.
    const protectView = (radius, overhead, heightAt, pet) => {
      const eye = camera.position;
      // A long muzzle can reach through a closed panel while the pet's
      // feet are still clear. Keep its view direction on the near side.
      if (pet?.drive && pet.node.cameraHidden &&
          !cameraClear(pet.x, eye.y, pet.z, eye.x, eye.y, eye.z, radius)) {
        camera.target.x += pet.x - eye.x;
        camera.target.z += pet.z - eye.z;
        eye.x = pet.x; eye.z = pet.z;
      }
      const room = forbidden(eye, radius);
      if (room && !(petWindow && pet?.drive === drive && gatesFor(room) === petWindow)) {
        const safe = haveEye && !forbidden(lastEye, radius);
        eye.x = safe ? lastEye.x : room.approach.x;
        eye.y = safe ? lastEye.y : room.floor + 1.6;
        eye.z = safe ? lastEye.z : room.approach.z;
      }
      lastEye.x = eye.x; lastEye.y = eye.y; lastEye.z = eye.z;
      haveEye = true;
      if (!overhead && !covered) return;
      covered = overhead;
      for (let i = 0; i < spaces.length; i++) {
        const space = spaces[i], r = space.room, gate = BL.bedroomSession.gates.get(r.roomKey);
        const show = overhead && gate && !gate.inside && heightAt(r.x, r.z) >= r.floor;
        if (show) space.roof ||= roofOf(space);
        if (space.roof) space.roof.visible = !!show;
      }
    };
    const cut = hide => {
      for (let i = 0; i < visible.length; i++) {
        const { group, plate } = visible[i];
        if (plate) hide(plate);
        if (group?.visible) for (let j = 0; j < group.children.length; j++) hide(group.children[j]);
      }
    };
    const dispose = () => {
      active = false;
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", resume);
      BL.bedroomMedia.leave();
      editor?.dispose();
      switches?.dispose();
      if (displayed === sites) displayed = null;
      controls?.dispose();
      for (const space of spaces) if (space.roof) removeChild(root, space.roof);
      if (BL.mainRoom.transmission === transmission) BL.mainRoom.transmission = BL.mainRoom.cameraClear = BL.mainRoom.privateAt = BL.mainRoom.labelsVisible = BL.mainRoom.protectView = BL.mainRoom.spaceAt = null;
      if (BL.roomPlacement?.receive === receive) BL.roomPlacement.receive = BL.roomPlacement.previewSaved = null;
      document.removeEventListener("keydown", escape, true);
      clearInterval(interval); card.remove(); bar.remove();
      for (const site of sites.values()) remove(site);
      for (const site of originals.values()) site.gates?.dispose();
      originals.clear();
      sites.clear(); visible.length = studies.length = 0; rugs.clear();
    };
    return { step, cut, dispose, refresh, sites, open, nearby, footstep, fireAt, canvasCullAt, get hearthRoom() { return hearthRoom; },
      beanbagFor(id) {
        for (let i = 0; i < studies.length; i++) {
          const seat = studies[i].beanbagFor(id);
          if (seat) return seat;
        }
      },
      petRug: cave => rugs.get(cave.traits.name)?.group?.petRug?.(cave),
      get bedRevision() { return bedRead && Date.now() < bedUntil ? bedRead : 0; },
      get denRoom() { return denRoom; },
      get unifiedBedrooms() { return unifiedBedrooms; },
      originalRoom: kind => originalRooms.get(kind),
      get revision() { return revision; }, get warming() { return visible.some(site => site.warming); } };
  };
  BL.mainRoom = { create, observed, dress, roomOf };
})();
