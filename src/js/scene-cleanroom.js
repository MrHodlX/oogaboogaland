// The EntropyLab clean room, behind the sliding doors at the back of the island's EntropyLab cave (`lab-doors.js`;
// `cleanroom-models.js` has the hall). Whoever walks in stays themselves: the Ooga the island handed over
// (`world.pilot`), or on a page that opens here, `character=`, else their own. They come through the doors onto the
// lobby of a viewing deck that runs round the hall behind glass; a stair goes down from the lobby's middle into the
// gowning airlock, the only way onto the lab floor. There an Ooga steps over the bench, stands under the gowning arch
// until the suit is on (`cleanroom-suit.js`), and goes through the air shower, whose two doors never stand open
// together. Coming back the suit goes off as it steps back over the bench. Everyone on the floor wears the suit, the
// other players' Oogas too, by where they stand.
//
// Walking back out through the doors, Escape and the Leave button all go back to the island's lab. The clean room is a
// room of EntropyLab: its voice zone is in the lab's group.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const { math, models, contributors, hud: hudMod, interact: interactMod, pilot: pilotMod, fx: fxMod } = BL;
  const CM = BL.cleanroomModels, LD = BL.labDoors, { LESSONS } = BL.cleanroomLessons, CHECK = BL.cleanroomChecklist, SWEEP = BL.cleanroomSweep, GUESS = BL.cleanroomGuess;
  const { clamp } = math;
  const { createNode, addChild, removeChild, createCamera, stepTweens, tweenCount, traverseVisible } = BL.scene;
  const { LAYOUT, INK, GATES } = CM, { HALL, DECK, STAIR, LOCK, DOOR_Z, BAYS } = LAYOUT, D = LD.DOOR;

  const params = new URLSearchParams(location.search);
  const COARSE = window.matchMedia("(pointer: coarse)").matches;
  const REDUCED = window.matchMedia("(prefers-reduced-motion: reduce)");
  const PITCH = [-0.2, 1.3], DIST = [3, 26];
  const FOLLOW = { y: 0.9, min: 3, max: 7, pitch: [0.25, 0.8] };
  // How far into the lobby the doors walk an Ooga in with a third-person view, room enough for that view behind it.
  const KEPT_REACH = 4;
  const view = (x, y, z, yaw, pitch, dist) => ({ yaw, pitch, dist, target: { x, y, z } });
  // `lobby` stands at the overlook and looks down the hall, as an arrival does.
  const VIEW_NAMES = { lobby: "Lobby", airlock: "Airlock", floor: "Lab floor", deck: "Deck" };
  const PRESETS = {
    lobby: view(0, DECK.y + 1.6, DECK.lobby + 2.5, 0, 0.3, 9),
    airlock: view(0, 1.4, LOCK.arch.z, 0.7, 0.42, 13),
    floor: view(0, 1.5, -15, 0, 0.36, 24),
    deck: view(HALL.x1 - 1.8, DECK.y + 1.5, -6, -Math.PI / 2, 0.28, 12)
  };
  // In through the doors: a few steps onto the lobby, facing the overlook, the view behind it.
  const ARRIVAL = { position: { x: 0, y: DECK.y, z: HALL.z1 - 5 }, yaw: 0, pitch: 0.24, dist: 4.2 };
  // The diffuse ceiling light leaves headroom for the bay lights. Neutral bounce keeps the vertical whites
  // and the undersides of the equipment legible; the directional key still models the edges of the steel.
  const HALL_LIGHT = {
    sky: [0.57, 0.59, 0.61], ground: [0.50, 0.51, 0.52], key: [1, 0.99, 0.96], strength: 0.35,
    ambientFloor: 0.44, diffuseFloor: 0.27, bloom: 0.29
  };
  const RENDER_OPTS = {
    clear: [0.66, 0.72, 0.77], sky: HALL_LIGHT.sky, ground: HALL_LIGHT.ground, direct: HALL_LIGHT.key, directStrength: HALL_LIGHT.strength, ambientFloor: HALL_LIGHT.ambientFloor, diffuseFloor: HALL_LIGHT.diffuseFloor,
    light: { x: 0.3, y: 0.9, z: 0.32 }, shadowCenter: { x: 0, y: 2, z: -7 }, shadowExtent: 40,
    lights: new Float32Array(BL.glRenderer.POINT_LIGHT_CAPACITY * 8), lightCount: 0, bloomStrength: HALL_LIGHT.bloom
  };
  // The fixed lights, [x, y, z, radius, r, g, b], carry the glow of the doors, the gowning arch and the air shower.
  const LIGHTS = [
    [0, DECK.y + 2.4, HALL.z1 - 1.4, 8, 0.25, 0.6, 0.52],
    [0, 2.3, LOCK.arch.z, 6, 0.07, 0.16, 0.11],
    [0, 2.2, (LOCK.shower.z0 + LOCK.shower.z1) / 2, 5, 0.35, 0.5, 0.6]
  ];
  // On the epoxy directly below, the work light adds about 0.27/0.29/0.30 to the lighting factor.
  // The radius and mounting height stay fixed: the dark breaks between bays are as important as the pools.
  const WORK_LIGHT = { y: 4, radius: 7.5, rgb: [1.24, 1.32, 1.40] };
  const BAY_LIGHTS = BAYS.map(({ x, z }) => [x, WORK_LIGHT.y, z, WORK_LIGHT.radius, ...WORK_LIGHT.rgb]);
  // Three concealed wall washers under the far deck, on the axes of the bays. Blue-white rather than another
  // signal colour. Use only spare light slots, and never a partial set that would unbalance the end wall.
  const WALL_WASH = { spacing: (LAYOUT.WING.front + LAYOUT.WING.back) / 2, drop: 1.32, offset: 1.65, radius: 6, rgb: [0.09, 0.34, 0.58] };
  const REAR_LIGHTS = [-WALL_WASH.spacing, 0, WALL_WASH.spacing].map((x) =>
    [x, DECK.y - DECK.slab - WALL_WASH.drop, HALL.z0 + HALL.wall + WALL_WASH.offset, WALL_WASH.radius, ...WALL_WASH.rgb]);
  // A softer pair lights the overlook on either side of the stair.
  const LOBBY_LIGHTS = [-4.6, 4.6].map((x) => [x, DECK.y + 3.2, DECK.lobby + 1.9, 7, 0.26, 0.29, 0.32]);
  // The Canvas 2D renderer paints faces far to near by their middles: the shell's big faces sort as if this much
  // farther, behind what stands in the hall.
  const SHELL_BIAS = 10, GLASS_BIAS = 4;
  // Suiting up under the arch takes `SUIT_S` seconds; the air shower blows for `SHOWER_S`, and a door slides in
  // `DOOR_S`. How near a door (along the airlock and across it) an Ooga stands for it to answer.
  const VIEW_GAP = 0.25, SUIT_S = 2.8, SHOWER_S = 3.2, DOOR_S = 0.6, DOOR_NEAR = 2.3, DOOR_ACROSS = 1.7;
  const TIPS = {
    exit: ["Island · EntropyLab cave", COARSE ? "The way back: walk through the doors." : "The way back: walk through the doors, or press Escape."],
    name: ["EntropyLab", "A lab of EntropyLab's own tools. The stair in the lobby's middle goes down to the airlock."],
    rule: ["Run Offline · Bring your own entropy", "EntropyLab's rule: it is a calculator, not a key generator, and nothing leaves the page."],
    arch: ["Gowning arch", COARSE ? "Stand under it to suit up." : "Stand under it to suit up before the lab floor."],
    shower: ["Air shower", "Its doors never open together. It lets a suited Ooga through."],
    bay: ["", "This bay's equipment is still on its way."],
    checklist: ["Lab Explorer · open your lesson checklist"],
    clipboard: ["Clean Sweep · open the inspection clipboard"],
    guess: ["Beat the Gorilla · can he guess your next flip?"],
    sweep: [COARSE ? "Tap to inspect" : "Space beside it to inspect"]
  };

  let renderer, game, world, go, root, camera, hud, hooks, input, pilot, fx, canvas = null;
  let people = null, avatar = null, playerWorld = null, scene = null, leaving = false, unsubscribeAccount = null, remotes = null, footsteps = null, suit = null;
  let doors = null, doorWalk = null, grabNext = false, still = 0, stillHold = 0, copy = null, mist = null;
  // How far on the visitor's own suit is, the hint last given in the gowning room, and the air shower: its phase, its
  // clock, the way its Ooga came in (1 from the gowning room, -1 from the floor) and how far each door stands open.
  let suitLevel = 0, hinted = "";
  const lock = { phase: "idle", t: 0, from: 0, inK: 0, outK: 0, lampIn: -1, lampOut: -1, spray: 0 };
  const targets = [];
  const NO_ACTORS = [];
  // Who stands in the driven Ooga's way: the other players here. The lab's staff (cleanroom-staff.js) are walked through.
  const outsideActors = () => remotes ? remotes.actors() : NO_ACTORS;
  const mayPossess = (cave) => BL.net.mayDrive(cave.traits.name);
  const feetOf = () => avatar ? avatar.root.position.y - avatar.baseY : DECK.y;

  // Back to the island's lab as the same Ooga, nothing held or hovered here carried out.
  const leaveRoom = () => {
    if (leaving) return;
    world.pilot = pilot.player ? pilot.player.traits.name : null;
    if (!go("hub")) return;
    leaving = true;
    pilot.controls.reset(); input.reset(); pilot.setActive(false); hud.tooltip.hide();
  };
  // Through the doors and out to the island, as one walk: the island's own frame takes over from the hall's.
  const throughDoors = (crossing) => {
    if (leaving) return false;
    world.cleanroomCrossing = crossing;
    world.pilot = pilot.player ? pilot.player.traits.name : null;
    grabNext = true;
    pilot.controls.reset(); input.reset(); pilot.setActive(false); hud.tooltip.hide();
    leaving = true;
    if (!go("hub", null, true)) { leaving = false; world.cleanroomCrossing = null; pilot.setActive(true); return false; }
    return true;
  };
  // What the island needs ready first: where it was let go, its pure builds. A device that lets the old place go before
  // it builds the next (director.js `depart`) has no room for both: there the director builds it, once the room has gone.
  const readyIsland = (ctx) => () => {
    const hub = BL.scenes.hub;
    if (!hub.buildSteps || hub.retained || ctx.hubPolicy === "release") return null;
    return BL.buildTasks.run(BL.models.withScope("hub", () => hub.buildSteps(ctx)), "hub", ctx.signal);
  };
  const stay = () => { leaving = false; grabNext = false; world.cleanroomCrossing = null; if (doorWalk) doorWalk.reset(); pilot.setActive(true); };
  const accountChanged = () => {
    if (!avatar) return;
    const released = BL.net.state.released;
    const denied = mayPossess(avatar) || (released && released.name === avatar.traits.name ? "That Ooga is no longer yours to drive" : null);
    BL.net.state.released = null;
    // Nobody walks the clean room without an Ooga: one no longer theirs goes back to the island, which hands them their own.
    if (denied && people.player === avatar) {
      pilot.release(true);
      hud.toast(denied);
      leaveRoom();
    }
  };
  const onKey = (e) => {
    if (BL.controls.matches(e, "resetView") && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && !leaving) return pilot.resetCamera();
    if (BL.controls.matches(e, "view") && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && !leaving) {
      if (pilot.modeAction("mode-toggle")) { e.preventDefault(); return true; }
    }
    if (BL.controls.matches(e, "escape")) {
      pilot.escape();
      return true;
    }
    return !leaving && BL.crew.signatureKeyDown(e, people);
  };
  // In real mode `counted` is the API's `{ exact, rounded }`, which the tally counts (the pile itself follows the API's).
  const onDonation = (donation, counted = null) => {
    game.recordDonation(donation, counted && counted.exact);
    const bananas = counted ? counted.rounded : BL.game.bananasFor(donation.sats);
    hud.toast(`+${BL.game.formatLarge(donation.sats)} sats · ${BL.game.formatLarge(bananas)} banana${bananas === 1 ? "" : "s"} · ${donation.handle ? `@${donation.handle}` : "anon"}`);
    hud.setStats(game.state);
  };

  // The hall's nodes, from its cached meshes: the shell, the deck and its glass, the stair, the airlock with its two
  // doors, lamps and the arch's ring, the copy of the island's room past the doors with the island's own furniture and
  // its picture in the mouth, the lobby's plates, the floor's markings and each bay's totem.
  const build = () => {
    const s = { glass: [], bays: [] }, canvas2d = renderer.kind !== "webgl2";
    const add = (geometry, opts) => { const n = createNode({ geometry, ...opts }); addChild(root, n); return n; };
    const shell = CM.shell(), deck = CM.deck(), stair = CM.stair(), air = CM.airlock(), lobby = CM.lobby();
    const far = canvas2d ? { depthBias: SHELL_BIAS } : null;
    add(shell.floor, far); add(shell.walls, far); add(shell.roof, far); add(shell.trim);
    // The satin floor reflects the hall where a second draw of the room is affordable.
    if (renderer.kind === "webgl2" && !COARSE && renderer.quality !== "low") {
      const gloss = CM.glossFloor();
      s.gloss = add(gloss, { position: gloss.at, rotation: { x: -Math.PI / 2, y: 0, z: 0 }, sightHidden: true });
    }
    s.roofGlow = add(shell.glow, { sightHidden: true });
    add(deck.flat); add(deck.floor, far); add(deck.glow, { sightHidden: true });
    add(stair.flat); add(stair.glow, { sightHidden: true });
    add(air.flat); add(air.marks, far); add(air.glow, { sightHidden: true });
    for (const g of [deck.glass, stair.glass, air.glass]) s.glass.push(add(g, { sightHidden: true, ...(canvas2d ? { depthBias: GLASS_BIAS } : null) }));
    // The air shower's doors, each on a node that slides aside, and the lamp over each on the side it is come to from.
    const S = LOCK.shower, leaf = CM.lockDoor();
    const door = (z) => { const n = createNode({ position: { x: 0, y: 0, z } }); addChild(n, createNode({ geometry: leaf.frame }), createNode({ geometry: leaf.pane, sightHidden: true })); addChild(root, n); return n; };
    s.doorIn = door(S.z1); s.doorOut = door(S.z0);
    s.lampIn = add(CM.lockLamp(0), { position: { x: 0, y: 2.42, z: S.z1 + 0.14 }, sightHidden: true });
    s.lampOut = add(CM.lockLamp(0), { position: { x: 0, y: 2.42, z: S.z0 - 0.14 }, sightHidden: true });
    s.ring = add(CM.archRing(), { position: { x: 0, y: LOCK.arch.h - 0.2, z: LOCK.arch.z }, sightHidden: true });
    // Past the doors: the island's room, its furniture as the island builds it, and the island through its mouth.
    const room = CM.copyRoom(world.cleanroomRoom || null);
    copy = room;
    add(room.rock, far);
    const furniture = BL.hubModels.entropyLab({ w: room.w, h: room.h, from: room.mouth - room.wide, to: room.mouth - room.back }, DECK.y);
    furniture.node.position.x = 0; furniture.node.position.y = DECK.y; furniture.node.position.z = room.mouth;
    addChild(root, furniture.node);
    s.furniture = furniture;
    const outside = world.cleanroomView;
    add(outside ? BL.factoryModels.outsideView(outside, room.view - DOOR_Z) : CM.meadow(), {
      position: { x: 0, y: outside ? DECK.y : DECK.y + room.mouthH / 2, z: room.view }, rotation: { x: 0, y: Math.PI, z: 0 }, sightHidden: true });
    // The lobby: its dressing, and the plates on the front wall.
    add(lobby.flat); add(lobby.glow, { sightHidden: true });
    const plate = (geometry, x, y, kind) => { const n = add(geometry, { position: { x, y, z: HALL.z1 - 0.05 }, rotation: { x: 0, y: Math.PI, z: 0 }, sightHidden: true }); input.add(n, { kind }); targets.push(n); return n; };
    plate(lobby.exit, 0, DECK.y + room.h + 0.5, "exit");
    plate(lobby.name, -8.4, DECK.y + 2.7, "name"); plate(lobby.rule, 8.4, DECK.y + 2.7, "rule");
    // The floor's markings (its aisles, the keep-clear box and the bays' numbers), and a totem for each bay with its plate.
    add(CM.floorMarks(), far);
    const totem = CM.totem();
    BAYS.forEach((b, i) => {
      const t = CM.totemAt(b), n = createNode({ position: { x: t.x, y: 0, z: t.z }, rotation: { x: 0, y: t.turn, z: 0 }, geometry: totem.flat });
      const face = createNode({ geometry: CM.totemFace(i), position: { x: 0, y: CM.TOTEM.h / 2 + 0.1, z: CM.TOTEM.d / 2 + 0.006 }, sightHidden: true });
      addChild(n, createNode({ geometry: totem.glow, sightHidden: true }), face);
      addChild(root, n);
      input.add(n, { kind: "bay", bay: i }, { radius: 1.4 });
      targets.push(n);
      s.bays.push(n);
    });
    // The stations' equipment, consoles and screens; a tap on a screen opens its station's lesson.
    stations = BL.cleanroomStations.create({ hud, sound: (name, x, y, z, loud) => audio.cue(name, x, y, z, loud), sit: (seat) => !!people && people.sitPlayer(seat),
      // A bay whose every piece the visitor has worked: its totem's light turns green, until End Session.
      onWhole: (id, on) => { const i = BAYS.findIndex((b) => b.id === id); if (i >= 0 && s.bays[i]) s.bays[i].children[0].geometry = on ? totem.done : totem.glow; },
      steam: (x, y, z) => { if (Math.random() < 0.5) fx.spawnParticle(mist, x + (Math.random() - 0.5) * 0.5, y + Math.random() * 0.3, z, (Math.random() - 0.5) * 0.5, 0.9 + Math.random() * 0.8, 0.3 + Math.random() * 0.4, 0.9, 4, 0.5); },
      puff: (x, y, z, vx, vy, vz, life) => { fx.spawnParticle(mist, x, y, z, vx, vy, vz, life, 4, 0.15); } });
    for (const n of stations.nodes) addChild(root, n);
    if (far) for (const n of stations.floors) n.depthBias = far.depthBias;
    for (const p of stations.picks) { input.add(p.node, { kind: "lesson", id: p.id }, { radius: p.radius }); targets.push(p.node); }
    // Every piece of a station that can be worked is found by a pointer too, ahead of the screen behind it.
    stations.items.forEach((item, i) => { input.add(item.pick, { kind: "item", at: i, priority: 1 }, { radius: item.seat ? 0.3 : 0.26 }); targets.push(item.pick); });
    // The lobby's two lecterns carry the lessons that belong to no bay: why the lab runs offline, and Verify.
    lobby.lecterns.forEach(([x, z], i) => {
      const id = i ? "verify" : "offline", n = add(LECTERN(id), { position: { x, y: DECK.y + 1.02 + 0.031, z: z + 0.017 }, rotation: { x: -(Math.PI / 2 - 0.5), y: 0, z: 0 }, sightHidden: true });
      input.add(n, { kind: "lesson", id }, { radius: 0.9 }); targets.push(n);
    });
    // And the board that counts the lessons read toward Lab Explorer.
    const [cx, cz] = lobby.checklist, checklist = add(CHECK.geometry(), { position: { x: cx, y: DECK.y + 1.54, z: cz + 0.045 }, sightHidden: true });
    input.add(checklist, { kind: "checklist" }, { radius: 1.3 }); targets.push(checklist);
    return s;
  };
  const lamp = (i, x, y, z, radius, r, g, b) => {
    const o = i * 8, l = RENDER_OPTS.lights;
    l[o] = x; l[o + 1] = y; l[o + 2] = z; l[o + 3] = radius; l[o + 4] = r; l[o + 5] = g; l[o + 6] = b; l[o + 7] = 0;
  };
  const lightUp = () => {
    const reduced = COARSE || renderer.quality === "low";
    let count = 0;
    for (const l of LIGHTS) lamp(count++, ...l);
    for (let i = 0; i < BAY_LIGHTS.length; i += reduced ? 2 : 1) lamp(count++, ...BAY_LIGHTS[i]);
    if (!reduced) for (const l of LOBBY_LIGHTS) lamp(count++, ...l);
    if (!reduced && count + REAR_LIGHTS.length <= BL.glRenderer.POINT_LIGHT_CAPACITY) {
      for (let i = 0; i < REAR_LIGHTS.length; i++) lamp(count++, ...REAR_LIGHTS[i]);
    }
    RENDER_OPTS.lightCount = count;
  };

  // The four slabs of the viewing deck leave the stair open to the hall roof.
  const headCeiling = (x, z, feet) => {
    if (z >= HALL.z1) return DECK.y + (z < copy.wide ? copy.h : copy.mouthH);
    if (feet < LOCK.h && Math.abs(x) < LOCK.half && z > LOCK.z0 && z < LOCK.z1) {
      const S = LOCK.shower;
      return Math.abs(x) < S.half && z > S.z0 && z < S.z1 ? S.h : LOCK.h;
    }
    const under = DECK.y - DECK.slab;
    if (feet < under && (Math.abs(x) >= HALL.x1 - DECK.w || z <= HALL.z0 + DECK.w || z >= DECK.lobby)) return under;
    return HALL.h;
  };

  // The floor an Ooga walks here (`cleanroomModels`): its ground, a step along it on foot, and the same in the air
  // without the floor within a step, so a jump clears nothing it should not.
  const groundFor = (x, z, feet) => CM.supportAt(x, z, feet);
  const walkableFor = (ax, az, bx, bz, y, height, actor) => CM.walkable(ax, az, bx, bz, y, actor.bodyRadius || 0.35);
  const flyableFor = (ax, az, bx, bz, y, height, actor) => {
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.2)), radius = actor.bodyRadius || 0.35;
    for (let i = 1; i <= steps; i++) {
      if (!CM.clearAt(ax + (bx - ax) * i / steps, az + (bz - az) * i / steps, y, radius, ax + (bx - ax) * (i - 1) / steps, az + (bz - az) * (i - 1) / steps)) return false;
    }
    return true;
  };
  // Pets keep to the viewing deck. While its Ooga is down the stair, in the gowning room or on the lab floor, a pet goes
  // round the deck's ring overhead to the spot nearest its Ooga and watches it from there (crew.js's pet `hold`, at the
  // deck's own height); once its Ooga is back up it comes round to it and heels again. It sets off from where it stands
  // and is let go at its heel, so it never jumps. Its Ooga counts as down from `below` under the deck; it is sent
  // `lead` metres ahead round the ring at a time, straight to a spot within `reach` when the way is clear, let go
  // within `home` of its heel, and changes sides of the ring only for one nearer by `slack`.
  const PET = { below: 0.25, lead: 3.2, reach: 6, home: 0.35, slack: 3 };
  // A hold goes with its Ooga: another player's body the pool has dropped is out of the graph, and its hold is let go.
  const letGo = (hold, cave) => { if (!cave.root.parent) holds.delete(cave); };
  const SPOT = { x: 0, z: 0 }, holds = new Map();
  let petTold = false, stations = null, staff = null, sweep = null, guess = null, actPrompt = false, atSpot = null, atTip = null, audio = null, doorsWere = 0;
  // What the sound's bed follows: the air shower's blast and the grinders' spin, and where each is.
  const ROOM = { shower: 0, grind: 0, showerAt: { x: 0, z: (LOCK.shower.z0 + LOCK.shower.z1) / 2 }, grindAt: { x: 0, z: 0 } };
  const petLife = (cave, feet) => {
    const pet = cave.pet;
    if (!pet || !cave.root.visible) return;
    const below = feet < DECK.y - PET.below, p = cave.root.position;
    let hold = pet.hold;
    if (!hold) {
      if (!below) return;
      hold = holds.get(cave);
      if (!hold) holds.set(cave, hold = { x: 0, z: 0, y: DECK.y, yaw: 0, side: -1 });
      hold.side = -1; hold.x = pet.x; hold.z = pet.z; hold.yaw = pet.heading;
      pet.hold = hold;
      // The visitor is told once why theirs is not coming.
      if (!petTold && people && cave === people.player) { petTold = true; hud.toast("Pets wait on the viewing deck. Yours will follow you round it."); }
    }
    // Where it is headed: the ring's nearest spot to its Ooga down below, or its heel behind its Ooga up on the deck.
    let gx, gz;
    if (below) {
      const s = CM.ringNear(p.x, p.z, hold.side, PET.slack);
      hold.side = CM.ringSide(s);
      CM.ringAt(s, SPOT); gx = SPOT.x; gz = SPOT.z;
    } else {
      const h = cave.root.rotation.y, sh = Math.sin(h), ch = Math.cos(h);
      gx = p.x - sh * pet.back + ch * pet.side; gz = p.z - ch * pet.back - sh * pet.side;
      hold.side = -1;
    }
    hold.yaw = Math.atan2(p.x - pet.x, p.z - pet.z);
    // One that is nowhere yet, or somehow under the deck, turns up at its spot on it.
    if (!pet.warm || pet.feet < DECK.y - 1) {
      pet.warm = false;
      if (!below) { CM.ringAt(CM.ringNear(gx, gz), SPOT); gx = SPOT.x; gz = SPOT.z; }
      hold.x = gx; hold.z = gz;
      return;
    }
    const d = Math.hypot(gx - pet.x, gz - pet.z);
    if (!below && d < PET.home) { pet.hold = null; return; }
    if (d < PET.reach && CM.walkable(pet.x, pet.z, gx, gz, DECK.y, 0.3)) { hold.x = gx; hold.z = gz; return; }
    const L = CM.RING.length, from = CM.ringNear(pet.x, pet.z);
    let turn = (CM.ringNear(gx, gz) - from) % L;
    if (turn > L / 2) turn -= L; else if (turn < -L / 2) turn += L;
    CM.ringAt(from + Math.max(-PET.lead, Math.min(PET.lead, turn)), SPOT);
    hold.x = SPOT.x; hold.z = SPOT.z;
  };
  // A lectern's face: its lesson's first page, as the board shows it.
  const LECTERN = BL.models.variants((id) => LD.picture(1.36, 0.85, 1280 / 1.36, (g) => BL.cleanroomLessons.paint(g, LESSONS[id], 0), 0.8));
  // A station's lesson, in the HUD's board dialog; and Space in a station, which works whatever the Ooga stands at
  // (a console runs its bay's demonstration, a piece of equipment answers for itself), or anywhere else inside the
  // bay's lines runs its demonstration. A console with none opens the lesson.
  const openLesson = (id) => hud.openBoard(BL.cleanroomLessons.board(id).open());
  const work = (at) => { if (at.press() === false) openLesson(at.id); };
  // (a prop of the sweep, its clipboard, or the gorilla's stand, before the bay it stands in)
  const placeAt = (x, z, feet) => sweep.near(x, z, feet) || guess.near(x, z, feet) || stations.near(x, z, feet);
  const useStation = (x, z, reach, feet) => {
    const at = stations && placeAt(x, z, feet);
    if (!at) return false;
    work(at);
    return true;
  };
  // A tap on a piece of equipment works it from beside it, and from further off says what it is and to walk up to it.
  const tapItem = (item) => {
    const me = people && people.player, p = me && me.root.position;
    if (p && !me.camp.seat && p.y - me.baseY < 0.4 && Math.hypot(item.sx - p.x, item.sz - p.z) < item.reach + 0.5) return work(item);
    hud.toast(`${item.name}: walk up to it to ${item.tip}.`);
  };
  // There is no banana pile in here. Space must jump even when the rifle needs ammunition.
  const reloadPolicy = { near: () => false, available: () => false };
  // A reload of this tab stands where the Ooga stood (visit-spot.js), while the floor is still there to walk on from.
  const stoodAt = (ctx) => {
    const spot = ctx.from === null && !ctx.place ? BL.visitSpot.take("cleanroom", "") : null;
    return spot && Math.abs(groundFor(spot.x, spot.z, spot.y) - spot.y) < 0.05 && BL.visitSpot.holds(spot, walkableFor, avatar) ? spot : null;
  };
  // The doors' passage and the room past them, where the view may stand behind whoever comes in.
  const inDoorway = (p) => Math.abs(p.x) < copy.w / 2 && p.z > HALL.z1 - 0.7 && p.y > DECK.y && p.y < DECK.y + copy.h;

  // The floor with what stands on it: the stations, the gorilla's stand, and the sweep's `extra`.
  const layFloor = (extra) => { CM.furnish([...BL.cleanroomStations.blocks(), ...GUESS.blocks(), ...extra]); CM.floorOf(world.cleanroomRoom || null); };

  const enter = (ctx) => {
    ({ renderer, game, world, go } = ctx);
    canvas = ctx.canvas;
    camera = createCamera({ fov: 55, near: 0.3, far: 400 });
    root = createNode();
    hud = hudMod.create({ roster: contributors.activeRoster });
    hud.setAreaLabel("LAB");
    hooks = {};
    input = interactMod.create({ canvas: ctx.canvas, renderer, camera, hooks });
    layFloor(SWEEP.blocks());
    const clampTarget = (p) => {
      p.y = clamp(p.y, 0.5, HALL.h - 2.5);
      if (inDoorway(p)) { p.x = clamp(p.x, -copy.w / 2 + 0.5, copy.w / 2 - 0.5); p.z = Math.min(p.z, copy.wide - 0.6); return; }
      p.x = clamp(p.x, HALL.x0 + 1, HALL.x1 - 1); p.z = clamp(p.z, HALL.z0 + 1, HALL.z1 - 0.8);
    };
    // Inside the hall's walls, or past its doors in the copy of the island's room, whichever the eye is in: it goes
    // from one to the other only through the doorway, as whoever it follows does, so a view kept behind an Ooga
    // walking out trails it through the doors. And only with something to take it out there: the doors open, a walk
    // through them under way, or what it follows already in the doorway. With the doors shut it is held inside the
    // hall however it is turned, since their leaves are no part of `CM.sight`'s blinds and a view behind them would
    // show the doors and not the Ooga.
    const clampCamera = (p) => {
      p.y = clamp(p.y, 0.6, HALL.h - 0.6);
      const t = pilot && pilot.orbit.target, out = !!doors && doors.k > 0 || !!doorWalk && doorWalk.holding || !!t && t.z > HALL.z1 - 0.2;
      if (out && p.z > DOOR_Z + 0.3) {
        p.x = clamp(p.x, -copy.w / 2 + 0.4, copy.w / 2 - 0.4); p.y = clamp(p.y, DECK.y + 0.5, DECK.y + copy.h - 0.4);
        p.z = Math.min(p.z, copy.view - 1);
      } else {
        p.x = clamp(p.x, HALL.x0 + 0.8, HALL.x1 - 0.8); p.z = Math.max(p.z, HALL.z0 + 0.8);
        if (p.z > HALL.z1 - 0.6 && !(out && Math.abs(p.x) < D.half - 0.3 && p.y > DECK.y + 0.3 && p.y < DECK.y + D.top - 0.25)) p.z = HALL.z1 - 0.6;
      }
      // And where it can see what it follows: in front of any solid thing between them (a deck's slab, the air
      // shower's fan units, a bank of lockers, the front wall round the doors), never behind it.
      if (!t) return;
      const k = CM.sight(t.x, t.y, t.z, p.x, p.y, p.z);
      if (k >= 1) return;
      const reach = Math.hypot(p.x - t.x, p.y - t.y, p.z - t.z), to = Math.max(0, k - VIEW_GAP / Math.max(reach, 1e-6));
      p.x = t.x + (p.x - t.x) * to; p.y = t.y + (p.y - t.y) * to; p.z = t.z + (p.z - t.z) * to;
    };
    pilot = pilotMod.create({
      // The visitor's view, combat and weapon come in from the last scene and go on to the next (pilot.js `carried`).
      carry: true,
      renderer, canvas: ctx.canvas, camera, hud, presets: PRESETS, landing: "lobby", pitch: PITCH, dist: DIST,
      follow: FOLLOW, clampTarget, clampCamera: BL.pilot.lineClamp(clampCamera, () => pilot && pilot.orbit.target), ceilingAt: () => HALL.h - 0.6, coarse: COARSE, mayPossess,
      close: { eyeHeight: 1.1, eyeRatio: 0.95, eyeForward: 0.16, pitch: [-1.35, 1.35], trailingDist: 4, orbitDist: 5, maxStep: 0.6, groundAt: (x, z) => CM.supportAt(x, z, feetOf()) }
    });
    const tipFor = (hit) => {
      const o = hit.owner;
      if (o.kind === "lesson") { const lesson = LESSONS[o.id]; return `${lesson.number} · ${lesson.name} · open the lesson`; }
      if (o.kind === "staff") return o.tip;
      if (o.kind === "item") { const item = stations.items[o.at]; return `${item.name} · ${COARSE ? "tap" : "Space beside it"} to ${item.tip}`; }
      return o.kind === "bay" ? `${BAYS[o.bay].number} · ${BAYS[o.bay].name} · open the lesson` : TIPS[o.kind] ? TIPS[o.kind][0] : "";
    };
    Object.assign(hooks, {
      onHover: (hit, p) => {
        if (hit) hud.tooltip.show(tipFor(hit), p.x, p.y);
        else hud.tooltip.hide();
      },
      onHoverMove: (hit, p) => hud.tooltip.show(tipFor(hit), p.x, p.y),
      onTap: (hit) => {
        if (!hit) return;
        const o = hit.owner;
        if (o.kind === "exit") return hud.toast("Walk through the doors to return to the island.");
        if (o.kind === "bay") return openLesson(BAYS[o.bay].id);
        if (o.kind === "lesson") return openLesson(o.id);
        if (o.kind === "rule") return openLesson("offline");
        if (o.kind === "checklist") return hud.openBoard(CHECK.board);
        if (o.kind === "clipboard") return sweep.open();
        if (o.kind === "guess") return guess.open();
        if (o.kind === "sweep") return sweep.tap(o, people && people.player);
        if (o.kind === "staff") return staff.poke(o.at);
        if (o.kind === "item") return tapItem(stations.items[o.at]);
        if (TIPS[o.kind]) hud.toast(TIPS[o.kind][1]);
      },
      ...pilot.hooks
    });
    hud.setDestinations(Object.keys(VIEW_NAMES), VIEW_NAMES);
    hud.setAreaLabel("EntropyLab");
    hud.el.modeDestination.title = "EntropyLab · choose a viewpoint";
    hud.el.modeDestinationLabel.textContent = "EntropyLab views. Open Map to choose a viewpoint";
    const presetView = (name) => {
      if (leaving || !VIEW_NAMES[name]) return false;
      pilot.goPreset(name);
      hud.setDetachedView(name, true);
      return true;
    };
    hud.onAction((action, value) => {
      if (action === "leave") hud.toast("Walk through the doors to return to the island.");
      else if (action === "reset-view") pilot.resetCamera();
      else if (action === "mode-preset") return presetView(value);
      else if (action === "act") pilot.action();
      else if (!leaving && action.startsWith("mode-")) pilot.modeAction(action);
    });
    hud.setStats(game.state);
    fx = fxMod.create({ smokeFree: true, root, input, hooks, hud, game, world, renderer, camera, overlay: ctx.overlay, tickerAt: { x: 0, y: 8, z: 0 } });
    scene = build();
    // The staff plan their ways clear of every place a sweep could put something.
    layFloor(SWEEP.everywhere());
    staff = BL.cleanroomStaff.create({ root, stations, input, targets, lessons: LESSONS, fx });
    layFloor(SWEEP.blocks());
    sweep = SWEEP.create({ root, hud, input, targets, fx, sound: (name, x, y, z, loud) => audio.cue(name, x, y, z, loud), onPlaced: (blocks) => layFloor([...SWEEP.blocks(), ...blocks]),
      puff: (x, y, z, vx, vy, vz, life) => { fx.spawnParticle(mist, x, y, z, vx, vy, vz, life, 4, 0.4); } });
    guess = GUESS.create({ root, hud, input, targets, fx, sound: (name, x, y, z, loud) => audio.cue(name, x, y, z, loud), host: () => staff.list.find((g) => g.id === "entropy").agent, flipper: stations.items.find((i) => i.name === "Coin flipper") });
    suit = BL.cleanroomSuit.create({ renderer });
    audio = BL.cleanroomAudio.create();
    doorsWere = 0;
    mist = models.particleGeometry("#e6f8ff", 0.05, 1);
    // The doors back to the island (lab-doors.js), this side's copy of the island's.
    const crossing = ctx.from === "hub" ? world.cleanroomCrossing : null;
    world.cleanroomCrossing = null;
    doors = LD.create({ parent: root, y: DECK.y, z: DOOR_Z, width: copy.w, height: copy.h });
    input.add(doors.logo, { kind: "name" }); targets.push(doors.logo);
    // The visitor's Ooga: `character=` on a page that opens here, else the one the island handed over, else their own
    // or assigned one (`preferredCharacter`): there is no view without one.
    const asked = ctx.from === null ? params.get("character")?.trim().toLowerCase() : null;
    const named = asked ? contributors.roster.find((c) => c.name.toLowerCase() === asked) : null;
    const assigned = BL.net.preferredCharacter();
    const picked = named || world.pilot && contributors.roster.find((c) => c.name === world.pilot)
      || assigned && contributors.roster.find((c) => c.name === assigned.handle) || null;
    const playerName = picked && !BL.net.mayDrive(picked.name) ? picked.name : null;
    world.pilot = null;
    still = stillHold = 0; grabNext = false; suitLevel = 0; hinted = "";
    Object.assign(lock, { phase: "idle", t: 0, from: 0, inK: 0, outK: 0, lampIn: -1, lampOut: -1, spray: 0 });
    for (const gate of [GATES.showerIn, GATES.showerOut, GATES.entrance]) CM.setGate(gate, true);
    if (playerName) {
      // Keep the visitor's weapons and magazines across the doorway, as the hangar does.
      playerWorld = { level: 0, weapons: world.weapons, magazine: world.magazine };
      const shared = { headCeiling, root, input, hud, game, world: playerWorld, playerName, weaponsEnabled: true, fx, viewYaw: 0, outsideActors, outsideActorHeight: BL.remotePlayers.BODY_HEIGHT,
        groundAt: groundFor, walkable: walkableFor, flyable: flyableFor, reloadPolicy, useNear: useStation };
      people = shared.crew = BL.crew.create(shared);
      world.weapons = playerWorld.weapons;
      world.magazine = playerWorld.magazine;
      pilot.bind(shared);
      avatar = people.cavemen.get(playerName);
      // In as it left the last scene (pilot.js `arrive`). The clean room has no weapons, so what it came in with waits
      // parked until it leaves.
      if (!pilot.arrive(avatar)) people.selectWeapon(avatar.weapon.selectedSlot, avatar);
      people.parkWeapons(avatar);
      pilot.refreshCombat();
      doorWalk = BL.arcadeDoors.walk({ door: doors, frame: { x: 0, z: 0, sr: 0, cr: 1, ry: 0, plane: DOOR_Z, floor: DECK.y }, sign: 1, pilot, crew: people, camera,
        prepare: readyIsland(ctx), onThrough: throughDoors, followMin: FOLLOW.min, half: D.half, keepView: true, keptReach: KEPT_REACH });
      if (crossing) {
        // On in through the doors as far to their side and as far short of them as the Ooga stood on the island.
        const x = clamp(crossing.across, -D.half + 0.5, D.half - 0.5), z = DOOR_Z - crossing.past;
        Object.assign(avatar.root.position, { x, y: DECK.y + avatar.baseY, z });
        pilot.navigate({ position: { x, y: DECK.y, z }, yaw: 0, pitch: crossing.pitch, dist: crossing.dist, framed: true });
        doorWalk.arrive(crossing, avatar, 0);
        still = 1; stillHold = BL.factoryWindow.GLIDE.still;
      } else {
        const stood = stoodAt(ctx);
        pilot.navigate(stood ? { yaw: stood.yaw - Math.PI, pitch: ARRIVAL.pitch, dist: ARRIVAL.dist, position: stood } : ARRIVAL);
      }
    }
    unsubscribeAccount = BL.net.subscribe(accountChanged);
    CHECK.start(hud, openLesson);
    // Other signed-in players in the clean room, as the Oogas they drive, suited wherever they stand on the clean side.
    remotes = BL.remotePlayers.create({ root, crew: people, fx, unarmed: true,
      posed: (cave, feetY) => { suit.wear(cave, CM.cleanSide(cave.root.position.x, cave.root.position.z, feetY) ? 1 : 0); petLife(cave, feetY); } });
    // The driven Ooga's own footsteps, heard by this page alone (footsteps.js).
    footsteps = BL.footsteps.create();
    lightUp();
    leaving = false;
    scene_.root = root;
    scene_.camera = camera;
    scene_.input = input;
    scene_.debug = {
      hud, camera, controls: pilot.controls, pilot, crew: people, cavemen: people ? people.cavemen : null,
      cleanroom: { layout: LAYOUT, lock, get scene() { return scene; }, get avatar() { return avatar; }, get doors() { return doors; }, get walk() { return doorWalk; },
        get suit() { return suit; }, get suitLevel() { return suitLevel; }, set suitLevel(v) { suitLevel = v; }, get copy() { return copy; }, get stations() { return stations; }, get staff() { return staff; }, get sweep() { return sweep; }, get guess() { return guess; }, get audio() { return audio; } }
    };
  };

  // The visitor's suit: on the floor everyone wears it; in the gowning room it goes on a piece at a time while they
  // stand under the arch; over the bench or up the stair it is off.
  const suitLife = (dt, me) => {
    if (!me) return;
    const p = me.root.position, feet = p.y - me.baseY, A = LOCK.arch, was = suitLevel;
    if (!CM.cleanSide(p.x, p.z, feet)) suitLevel = 0;
    else if (!(Math.abs(p.x) < LOCK.half && p.z > LOCK.shower.z1 && p.z < LOCK.bench.z)) suitLevel = 1;
    else if (suitLevel < 1 && Math.hypot(p.x, p.z - A.z) < A.r && feet < 0.3) suitLevel = Math.min(1, suitLevel + dt / SUIT_S);
    suit.wear(me, suitLevel);
    // The suit going on is heard: a zip as it starts and at each piece, a chime when it is all on, a thud as it comes off.
    if (suitLevel !== was) {
      if (was === 0 && suitLevel < 1) audio.cue("suit", p.x, 1.2, p.z);
      else if (suitLevel >= 1 && was > 0 && was < 1) audio.cue("ready", p.x, 1.6, p.z);
      else if (suitLevel === 0 && was >= 1) audio.cue("drop", p.x, 1, p.z);
      else { const O = BL.cleanroomSuit.ORDER; for (let i = 0; i < O.length; i++) if (was < O[i][3] && suitLevel >= O[i][3]) { audio.cue("suit", p.x, 1.2, p.z, 0.6); break; } }
    }
    if (was < 1 && suitLevel >= 1 && was > 0) {
      hud.toast("Suited up. The air shower is open.");
      for (let i = 0; i < 14; i++) fx.spawnParticle(mist, p.x + (Math.random() - 0.5) * 0.9, feet + 0.4 + Math.random() * 1.5, p.z + (Math.random() - 0.5) * 0.9, (Math.random() - 0.5) * 0.6, 0.6 + Math.random() * 0.8, (Math.random() - 0.5) * 0.6, 0.7, 4, 0.4);
    } else if (was >= 1 && suitLevel === 0) {
      hud.toast("Suit off, back in its cabinet.");
      for (let i = 0; i < 10; i++) fx.spawnParticle(mist, p.x + (Math.random() - 0.5) * 0.8, feet + 0.3 + Math.random() * 1.4, p.z + (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.8, 0.4 + Math.random() * 0.6, (Math.random() - 0.5) * 0.8, 0.6, 4, 0.4);
    }
    // In the gowning room without the suit: where to stand, said once a visit to the room.
    const here = Math.abs(p.x) < LOCK.half && p.z > LOCK.shower.z1 && p.z < LOCK.bench.z - 0.4 && feet < 0.3 && suitLevel < 1;
    if (here && hinted !== "arch") { hinted = "arch"; hud.hint("Stand under the gowning arch to suit up"); }
    else if (!here && p.z > LOCK.bench.z + 0.6) hinted = "";
    // The arch's ring: it turns over the Ooga's head, and comes down round it and back up as the suit goes on.
    const ring = scene.ring, on = suitLevel > 0 && suitLevel < 1;
    ring.rotation.y += dt * (on ? 5 : 0.6);
    const sweep = on ? Math.abs(Math.sin(suitLevel * Math.PI * 2)) : 0, to = A.h - 0.2 - sweep * (A.h - 0.6);
    ring.position.y += (to - ring.position.y) * Math.min(1, dt * 10);
  };
  // The air shower: a door answers whoever stands before it (the gowning room's only a suited Ooga), and once they
  // are inside both shut, the air blows, and the far door lets them out. Its two doors are never open together.
  const lockLife = (dt, me) => {
    const S = LOCK.shower, p = me ? me.root.position : null, feet = me ? p.y - me.baseY : 9, onFloor = !!me && feet < 1;
    const across = onFloor && Math.abs(p.x) < DOOR_ACROSS;
    const inBox = onFloor && Math.abs(p.x) < S.half && p.z > S.z0 + 0.4 && p.z < S.z1 - 0.4;
    const atIn = across && p.z >= S.z1 - 0.4 && p.z < S.z1 + DOOR_NEAR, atOut = across && p.z <= S.z0 + 0.4 && p.z > S.z0 - DOOR_NEAR;
    let wantIn = false, wantOut = false;
    if (lock.phase === "idle") {
      wantIn = atIn && suitLevel >= 1 && lock.outK === 0;
      wantOut = atOut && lock.inK === 0;
      if (inBox) { lock.phase = "closing"; lock.from = lock.inK >= lock.outK ? 1 : -1; }
      else if (atIn && suitLevel < 1 && p.z < S.z1 + 0.9 && hinted !== "door") { hinted = "door"; hud.toast("The air shower opens for a suited Ooga. Stand under the gowning arch first."); }
    } else if (lock.phase === "closing") {
      if (!inBox) lock.phase = "idle";
      else if (lock.inK === 0 && lock.outK === 0) { lock.phase = "blowing"; lock.t = REDUCED.matches ? SHOWER_S * 0.5 : SHOWER_S; }
    } else if (lock.phase === "blowing") {
      lock.t -= dt;
      // Air from the nozzles down both walls, across the Ooga.
      lock.spray += dt;
      while (lock.spray > 0.03 && !REDUCED.matches) {
        lock.spray -= 0.03;
        const s = Math.random() < 0.5 ? -1 : 1;
        fx.spawnParticle(mist, s * (S.half - 0.1), 0.5 + Math.random() * 1.8, S.z0 + 0.4 + Math.random() * (S.z1 - S.z0 - 0.8), -s * (2.4 + Math.random() * 1.6), (Math.random() - 0.3) * 0.5, (Math.random() - 0.5) * 0.4, 0.42, 5, 0.2);
      }
      if (lock.t <= 0) { lock.phase = "release"; audio.cue("ready", 0, 2, (S.z0 + S.z1) / 2); }
    } else {
      if (lock.from > 0) wantOut = true; else wantIn = true;
      if (!inBox && !(lock.from > 0 ? atOut && p.z > S.z0 - 0.5 : atIn && p.z < S.z1 + 0.5)) lock.phase = "idle";
    }
    const slide = (k, open) => clamp(k + (open ? dt : -dt) / DOOR_S, 0, 1), inWas = lock.inK, outWas = lock.outK;
    lock.inK = slide(lock.inK, wantIn); lock.outK = slide(lock.outK, wantOut);
    // A door heard as it starts to slide and as it seals.
    if (!inWas !== !lock.inK) audio.cue(lock.inK ? "door" : "seal", 0, 1.2, S.z1);
    if (!outWas !== !lock.outK) audio.cue(lock.outK ? "door" : "seal", 0, 1.2, S.z0);
    ROOM.shower = lock.phase === "blowing" ? 1 : 0;
    CM.setGate(GATES.showerIn, lock.inK < 0.85); CM.setGate(GATES.showerOut, lock.outK < 0.85);
    const ease = (k) => k * k * (3 - 2 * k) * S.door * 1.9;
    scene.doorIn.position.x = ease(lock.inK); scene.doorOut.position.x = -ease(lock.outK);
    // The lamps: red locked, amber while the air blows, green when a door will open.
    const busy = lock.phase === "closing" || lock.phase === "blowing";
    const lampIn = busy ? 1 : suitLevel >= 1 || lock.phase === "release" ? 2 : 0, lampOut = busy ? 1 : 2;
    if (lampIn !== lock.lampIn) { lock.lampIn = lampIn; scene.lampIn.geometry = CM.lockLamp(lampIn); }
    if (lampOut !== lock.lampOut) { lock.lampOut = lampOut; scene.lampOut.geometry = CM.lockLamp(lampOut); }
  };

  const update = (dt, elapsed) => {
    const drivenHere = people && people.player;
    // The island's last frame dissolves away once the clean room has taken over.
    if (still > 0 && (stillHold -= dt) <= 0) still = Math.max(0, still - dt / BL.factoryWindow.GLIDE.dissolve);
    suit.restore();
    pilot.readInput(dt);
    // The doors: the walk through them, which holds them shut against anyone it is not taking through.
    if (doorWalk && !leaving) doorWalk.update(dt, pilot.player);
    else doors.update(dt, !!doorWalk && doorWalk.holding);
    CM.setGate(GATES.entrance, doors.k < 0.5);
    if (!doorsWere !== !doors.k) audio.cue(doors.k ? "door" : "seal", 0, DECK.y + 1.3, DOOR_Z);
    doorsWere = doors.k;
    if (drivenHere) petLife(drivenHere, drivenHere.root.position.y - drivenHere.baseY);
    if (people) people.update(dt, elapsed);
    lockLife(dt, drivenHere);
    suitLife(dt, drivenHere);
    // The stations: their demonstrations and screens, and the act button's word for what the Ooga stands at (a
    // console, a piece of equipment, or anywhere else in a bay its demonstration); seated on a stool, for getting up.
    stations.update(dt);
    const seated = !!drivenHere && !!drivenHere.camp.seat;
    const at = drivenHere && !seated ? placeAt(drivenHere.root.position.x, drivenHere.root.position.z, drivenHere.root.position.y - drivenHere.baseY) : null;
    if (seated) { hud.setAct("STAND"); actPrompt = true; }
    else if (at) { hud.setAct(at.label); actPrompt = true; }
    else if (actPrompt) { actPrompt = false; pilot.showAct(); }
    // The sound: heard from the driven Ooga, or the view's target with none, the way the view faces.
    ROOM.grind = stations.grind; ROOM.grindAt.x = stations.grindAt.x; ROOM.grindAt.z = stations.grindAt.z;
    const ear = drivenHere ? drivenHere.root.position : camera.target;
    audio.listen(ear.x, ear.y, ear.z, camera.target.x - camera.position.x, camera.target.z - camera.position.z);
    audio.update(dt, ROOM);
    // (the hint again when the same place's next press has become another thing: a station's procedure moving on)
    const tip = at ? at.tip : null;
    if (at !== atSpot || tip !== atTip) { atSpot = at; atTip = tip; if (at) hud.hint(COARSE ? `Tap ${at.label} to ${tip}` : `Press Space to ${tip}`); }
    pilot.update(dt);
    if (doorWalk) doorWalk.view(dt);
    // The Ooga driven here goes to the room with where it stands and its health; other players here are shown.
    BL.net.setBody(drivenHere ? drivenHere.traits.name : null);
    if (drivenHere) {
      const p = drivenHere.root.position;
      BL.net.sendPose(p.x, p.y - drivenHere.baseY, p.z, drivenHere.root.rotation.y, null, 0, BL.crew.weaponFlags(drivenHere), BL.crew.visualState(drivenHere));
      BL.net.setHealth(drivenHere.health.value, drivenHere.health.stunned);
      if (!leaving && !(doorWalk && doorWalk.holding)) BL.visitSpot.note("cleanroom", "", drivenHere);
    }
    // The staff work their bays' equipment.
    staff.update(dt, ear);
    sweep.update(dt, ear);
    guess.update(dt, ear);
    remotes.update(dt);
    suit.paint();
    holds.forEach(letGo);
    footsteps.update(drivenHere);
    // Keep the screens scrolling past the doors, with no operator at the keyboards.
    scene.furniture.updateScreens(dt, 0, true);
    scene.roofGlow.glow = 1;
    hud.updateBoard(elapsed);
    stepTweens(dt);
    fx.update(dt, elapsed);
  };
  const drawExtra = (ctx2d, project) => {
    remotes.drawNames(ctx2d, project);
    // Over everything: the island's last frame, dissolving off the clean room's first; and the clean room's own, taken
    // once drawn as the Ooga walks out.
    BL.factoryWindow.still(ctx2d, still);
    if (grabNext) { grabNext = false; BL.factoryWindow.grab(canvas); }
  };
  const overlay = (dt) => fx.drawOverlay(dt, drawExtra);

  const leave = () => {
    pilot.setExternalControl(false);
    // Left by Back or Forward rather than by its doors, the clean room hands the Ooga on, so the next scene plays the
    // same one; the doors and Escape have handed theirs over already.
    if (!leaving) world.pilot = pilot.player ? pilot.player.traits.name : null;
    unsubscribeAccount();
    unsubscribeAccount = null;
    CHECK.stop();
    BL.net.setBody(null);
    if (doorWalk) doorWalk.reset();
    staff.dispose();
    sweep.dispose();
    guess.dispose();
    staff = sweep = guess = null;
    remotes.dispose();
    remotes = null;
    footsteps.dispose();
    footsteps = null;
    suit.dispose();
    holds.clear(); petTold = false; stations = null; actPrompt = false; atSpot = null; atTip = null;
    audio.dispose(); audio = null;
    suit = null;
    if (avatar) people.unparkWeapons(avatar);
    if (people) people.dispose();
    fx.dispose();
    pilot.dispose();
    for (const n of targets) input.remove(n);
    targets.length = 0;
    while (root.children.length) removeChild(root, root.children[root.children.length - 1]);
    const count = input.targetCount;
    input.dispose();
    hud.dispose();
    scene = hud = hooks = input = pilot = fx = people = avatar = playerWorld = doors = doorWalk = copy = mist = null;
    scene_.input = scene_.debug = null;
    return { targets: count };
  };
  const liveGeometry = (set) => {
    if (scene) { for (let i = 0; i < 3; i++) set.add(CM.lockLamp(i)); set.add(CM.totem().done).add(CM.totem().glow).add(CHECK.geometry()); }
    if (staff) staff.liveGeometry(set);
    if (sweep) sweep.liveGeometry(set);
    if (guess) guess.liveGeometry(set);
    if (doors) doors.liveGeometry(set);
    if (suit) suit.liveGeometry(set);
    if (stations) stations.liveGeometry(set);
    if (avatar) set.add(avatar.headOpen).add(avatar.headClosed);
    if (remotes) remotes.liveGeometry(set);
  };
  const stats = () => {
    let nodes = 0;
    traverseVisible(root, () => nodes++);
    const all = (n) => 1 + n.children.reduce((sum, c) => sum + all(c), 0);
    return { visibleNodes: nodes, allNodes: all(root), tweens: tweenCount(), targets: input.targetCount, suited: suit.stats().worn, petHolds: holds.size, ...fx.stats(), ...(remotes ? remotes.stats() : {}) };
  };
  // The hall's meshes, built a piece a slice behind the island's shut doors or the fade.
  const buildSteps = function* () {
    CM.shell(); yield;
    CM.deck(); yield;
    CM.stair(); CM.airlock(); CM.lockDoor(); CM.archRing(); yield;
    CM.lobby(); CM.floorMarks(); CM.totem(); yield;
    BL.cleanroomStations.build(); yield;
    for (let i = 0; i < BAYS.length; i++) { CM.totemFace(i); if (i % 4 === 3) yield; }
  };

  const scene_ = BL.deferred.scene("cleanroom", {
    // Voice zone: the EntropyLab group, which its cave on the island shares (`lab`).
    voiceZone: "lab.cleanroom",
    micKey: true,
    controlsHelp: (touch) => { const help = BL.crew.signatureHelp(pilot.controlsHelp(touch, ["weapon", "attack", "swapWeapon"]), pilot.player, touch); help.title = "EntropyLab · " + help.title; return help; },
    controlsHelpHold: (on) => { pilot.controls.reset(); pilot.setMenuOpen(on, false); },
    id: "cleanroom", buildSteps, enter, update, overlay, onDonation, onKey, renderOpts: RENDER_OPTS, stay, leave, stats, liveGeometry,
    root: null, camera: null, input: null, debug: null,
    get walkingToHub() { return doorWalk?.phase === "opening" || doorWalk?.phase === "walking"; },
    get inMotion() { return !!fx && fx.inMotion; }
  });
})();
