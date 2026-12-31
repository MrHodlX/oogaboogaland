(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const { math, models, contributors, donations, game: gameMod, hud: hudMod, interact: interactMod, pilot: pilotMod, fx: fxMod, crew: crewMod, pile: pileMod } = BL;
  const { clamp, lerp, ease, fnv1a, randomInt } = math;
  const { createNode, addChild, removeChild, createCamera, addTween, stepTweens, tweenCount, traverseVisible } = BL.scene;
  const { DROP_HEIGHT } = pileMod;
  const { CONFETTI } = fxMod;
  const params = new URLSearchParams(location.search);
  const DEBUG = params.has("debug"), preloadedWeapon = DEBUG ? Number(params.get("weapon")) : 0;
  const preloadedAmmo = DEBUG ? params.get("ammo") : null;
  const preloadedEquipment = preloadedWeapon === 1 || preloadedWeapon === 2 || preloadedAmmo === "unlimited"
    || preloadedAmmo !== null && preloadedAmmo.trim() !== "" && Number.isFinite(Number(preloadedAmmo));
  const ROOM_HALF = 10, ROOM_H = 4.6;
  const PITCH = [0.12, 1.1], DIST = [4.5, 9.2];
  const FOLLOW = { y: 0.9, min: 3, max: 7, pitch: [0.25, 0.8] };
  const WALL = ROOM_HALF - 0.6;
  const COARSE = window.matchMedia("(pointer: coarse)").matches;
  const yawParam = parseFloat(params.get("yaw"));
  const VIEW_NAMES = { pile: "Pile", racks: "Racks", bunks: "Bunks", bench: "Bench" };
  const PRESETS = {
    pile: { yaw: Number.isFinite(yawParam) ? yawParam : -0.45, pitch: 0.3, dist: 9, target: { x: 0, y: 1.2, z: 0 } },
    racks: { yaw: 0.05, pitch: 0.22, dist: 7.5, target: { x: 0, y: 1.6, z: -6 } },
    bunks: { yaw: 1.9, pitch: 0.42, dist: 7, target: { x: -6.5, y: 0.6, z: -3.5 } },
    bench: { yaw: -1.5, pitch: 0.3, dist: 6, target: { x: 6.5, y: 1, z: 1.5 } }
  };
  const RENDER_OPTS = { shadowCenter: { x: 0, y: 1.5, z: 0 }, shadowExtent: 13.5 };
  // Festoon bulbs strung corner to corner and across under the ceiling, from the shared kit: two draws.
  const festoons = models.cached(() => {
    const set = BL.dressing.set(), y = 4.25, e = ROOM_HALF - 0.3, bulbs = [0.12, 0.24, 0.36, 0.48, 0.6, 0.72, 0.84];
    set.cable(-e, y, -e, e, y, e, 0.6, bulbs, "bulb");
    set.cable(e, y, -e, -e, y, e, 0.6, bulbs, "bulb");
    set.cable(-e, y, -2.5, e, y, -2.5, 0.45, bulbs, "bulb");
    set.cable(-e, y, 3.5, e, y, 3.5, 0.45, bulbs, "bulb");
    const out = set.build();
    // Strung under the lab's overhead light, the cables would stripe the whole floor with shadow.
    for (const layer of [out.hang, out.swing]) if (layer) models.noShadow(layer);
    return out;
  });
  const BUILD_SPOTS = [
    { x: 5.4, z: -9.3, ry: 0 }, { x: 6.7, z: -9.3, ry: 0 }, { x: 8, z: -9.3, ry: 0 },
    { x: -5.1, z: -9.3, ry: 0 }, { x: -9.1, z: -9.3, ry: 0 },
    { x: 9.4, z: -6.6, ry: -Math.PI / 2 }, { x: 9.4, z: -1.3, ry: -Math.PI / 2 },
    { x: 9.4, z: 4.6, ry: -Math.PI / 2 }, { x: 9.4, z: 6.4, ry: -Math.PI / 2 },
    { x: -9.4, z: 5, ry: Math.PI / 2 }, { x: -9.4, z: 6.6, ry: Math.PI / 2 }, { x: -9.4, z: 8.2, ry: Math.PI / 2 }
  ];
  const WALK_IN = { x: 0.6, z: 7 };
  const TICKER_AT = { x: 0, y: 3.3, z: -ROOM_HALF + 0.3 };
  const clampDrag = (p) => {
    p.x = clamp(p.x, -ROOM_HALF + 0.5, ROOM_HALF - 0.5);
    p.z = clamp(p.z, -ROOM_HALF + 0.5, ROOM_HALF - 0.5);
    return p;
  };
  const mark = (name) => {
    performance.clearMarks(`ooga:${name}`);
    performance.mark(`ooga:${name}`);
  };
  const ledGrey = models.box({ w: 0.07, h: 0.05, d: 0.02, color: "#5a5a5e", emissive: 0.25 });
  const STATE_LED = { working: 0, chilling: 3, sleeping: 1 };

  // One visit's state: made in enter(), dropped in leave().
  let renderer, game, world, go, root, camera, lab, hud, hooks, input, pilot, fx, pile, crew, pulseNodes, agent, agentPlay;
  let stateTimer = 0, unsubscribeActivity = null, dust = null, remotes = null, footsteps = null;
  const NO_ACTORS = [];
  const propTargets = [];
  const addProp = (node, owner, opts) => {
    input.add(node, owner, opts);
    propTargets.push(node);
  };
  const walkable = (fromX, fromZ, toX, toZ) => Math.abs(toX) < WALL && Math.abs(toZ) < WALL && Math.hypot(toX, toZ) > pile.pileEdge() + 0.4;
  const clampTarget = (t) => {
    t.x = clamp(t.x, -WALL, WALL);
    t.z = clamp(t.z, -WALL, WALL);
  };
  const clampCamera = (p) => {
    p.x = clamp(p.x, -ROOM_HALF + 0.4, ROOM_HALF - 0.4);
    p.z = clamp(p.z, -ROOM_HALF + 0.4, ROOM_HALF - 0.4);
    p.y = clamp(p.y, 0.5, 4.3);
  };

  const celebrate = (donation, bananas) => {
    for (const cave of crew.workingCavemen()) {
      if (cave.build) continue;
      cave.cheer = 1.6;
      fx.say(cave, ["OOGA!", "BOOGA!", "BANANA!"][fnv1a(`${donation.id}/${cave.traits.name}`) % 3], 1.8);
    }
    fx.burst(0, DROP_HEIGHT - 0.2, 0, 26, CONFETTI, 2.2);
    fx.showTicker(`THANKS ${donation.handle ? "@" + donation.handle.toUpperCase() : "ANON"} · ${gameMod.formatLarge(bananas)} BANANAS`, 4.5);
  };
  // In real mode `counted` is the API's `{ exact, rounded }`: the tally counts the exact bananas and the toasts the
  // rounded ones, while the show keeps the game's one to twelve (the pile itself follows the API's).
  const onDonation = (donation, counted = null) => {
    game.recordDonation(donation, counted && counted.exact);
    const bananas = gameMod.bananasFor(donation.sats), shown = counted ? counted.rounded : bananas;
    pile.deliverBananas(bananas);
    celebrate(donation, shown);
    const who = donation.handle ? `@${donation.handle}` : "anon";
    hud.toast(`+${gameMod.formatLarge(donation.sats)} sats · ${gameMod.formatLarge(shown)} banana${shown === 1 ? "" : "s"} · ${who}`);
    hud.setStats(game.state);
  };

  const rackInfo = (rack) => {
    if (rack.index === 0) {
      const counts = crew.stateCounts();
      return `Contributor rack · ${counts.working} working · ${counts.chilling} chilling · ${counts.sleeping} sleeping`;
    }
    return rack.index === 1 ? "Entropy rack · hashing quietly" : "Cold storage · do not touch";
  };
  const flaskStir = (flask) => {
    const geo = models.particleGeometry(flask.color, 0.05, 1);
    const p = flask.world;
    for (let i = 0; i < 7; i++) {
      fx.spawnParticle(geo, p[12] + (Math.random() - 0.5) * 0.12, p[13] + 0.55, p[14] + (Math.random() - 0.5) * 0.12, (Math.random() - 0.5) * 0.3, 2.2 + Math.random() * 1.2, (Math.random() - 0.5) * 0.3, 0.9 + Math.random() * 0.5, 2);
    }
    flask.pulse = 1.2;
  };
  const rollDie = (die) => {
    if (die.rolling) return;
    die.rolling = true;
    const result = randomInt(6) + 1;
    const startY = die.position.y;
    const r0 = { ...die.rotation };
    const final = models.dieRotationFor(result, r0.y + 1.7);
    addTween({
      dur: 0.7, ease: ease.linear, update: (k) => {
        die.position.y = startY + Math.sin(k * Math.PI) * 0.6;
        die.rotation.x = r0.x + k * Math.PI * 4;
        die.rotation.z = r0.z + k * Math.PI * 2;
        die.rotation.y = r0.y + k * 1.7;
      }, done: () => {
        Object.assign(die.rotation, final);
        die.position.y = startY;
        die.rolling = false;
        die.lastRoll = result;
        const w = die.world;
        fx.sayAt(w[12], w[13] + die.dieSize * 0.5 + 0.2, w[14], `Rolled ${result}`, 1.8);
      }
    });
  };
  const flipCard = (card) => {
    if (card.flipping) return;
    card.flipping = true;
    const from = card.rotation.z, to = from > 1 ? 0 : Math.PI;
    const y0 = card.position.y;
    addTween({
      dur: 0.45, ease: ease.inOutQuad, update: (k) => {
        card.rotation.z = lerp(from, to, k);
        card.position.y = y0 + Math.sin(k * Math.PI) * 0.25;
      }, done: () => {
        card.flipping = false;
        card.position.y = y0;
      }
    });
  };
  const syncRackLeds = () => {
    const rack = lab.equipment.racks[0];
    const list = contributors.roster;
    rack.leds.forEach((led, i) => {
      const contributor = list[i];
      if (!contributor) {
        led.geometry = ledGrey;
        return;
      }
      const cave = crew.cavemen.get(contributor.name);
      const idx = cave ? STATE_LED[cave.state] : 3;
      led.geometry = idx === 3 ? ledGrey : led.ledGeos[idx];
    });
  };
  const tooltipFor = (hit) => {
    const o = hit.owner;
    switch (o.kind) {
      case "caveman":
        return o.cave.traits.display;
      case "agent":
        return o.agent.driven ? "The Agent · you" : "The Agent · double-click to play · triple-click for its code";
      case "rack":
        return rackInfo(o.rack);
      case "flask":
        return "Flask · tap to stir";
      case "monitor":
        return `Monitor · ${crew.workingCavemen().length} eating · ${Math.floor(world.level)} bananas`;
      case "tower":
        return "Node · air-gapped · no network";
      case "die":
        return "Die · tap to roll";
      case "card":
        return "Card · tap to flip";
      case "abacus":
        return `Abacus · counting ${pile.shown} bananas`;
      default:
        return "";
    }
  };
  // As in the hub: a double-click plays the Agent, a double-click elsewhere lets it
  // go, and a third quick tap shows its true colours for a while.
  const agentDoubleTap = (hit, p) => {
    if (hit && hit.owner.kind === "agent") {
      // The second click of a double only arrives here; it still counts toward a triple.
      if (agentPlay.active) agentPlay.stop();
      else agentPlay.start(labScene, false);
      return;
    }
    if (agentPlay.active) agentPlay.stop();
    pilot.hooks.onDoubleTap(hit, p);
  };
  // As in the hub: a third click of a burst shows its code instead of driving it.
  const summonAgent = () => {
    if (agent) return agent;
    agent = labScene.agent = BL.agent.create({ groundAt: () => 0, walkable: (fromX, fromZ, x, z) => Math.abs(x) < WALL - 0.6 && Math.abs(z) < WALL - 0.6 && Math.hypot(x, z) > pile.pileEdge() + 0.6, x: WALL - 1.5, z: WALL - 1.5 });
    addChild(root, agent.root);
    // One owner for every part, so a tap on any limb is a tap on the Agent
    const agentOwner = { kind: "agent", agent };
    // The drawn body's meshes (its glyph form's too, as it is first made), or without it the rig's own parts.
    const props = (node) => { if (node.geometry) addProp(node, agentOwner); for (const child of node.children) props(child); };
    if (agent.body) { for (const rig of agent.body.rigs) props(rig); agent.body.onRig = props; }
    else for (const name of ["torso", "head", "armR", "armL", "legR", "legL"]) addProp(agent.parts[name], agentOwner);
    return agent;
  };
  const agentTripleClick = () => {
    if (!agentPlay.active || performance.now() - agentPlay.startedAt > BL.agent.TRIPLE_MS) return false;
    agent.reveal();
    agentPlay.stop(true);
    hud.toast("The Agent's true nature");
    return true;
  };
  const onTap = (hit) => {
    if (agentTripleClick()) return;
    if (!hit) return;
    const o = hit.owner;
    switch (o.kind) {
      case "caveman":
        crew.pokeCave(o.cave);
        break;
      case "agent":
        if (!o.agent.driven) o.agent.poke();
        break;
      case "flask":
        flaskStir(o.node);
        break;
      case "die":
        rollDie(o.node);
        break;
      case "card":
        flipCard(o.node);
        break;
      case "rack":
        hud.toast(rackInfo(o.rack));
        for (const led of o.rack.leds) led.flicker = 0.6;
        break;
      case "monitor":
      case "abacus":
      case "tower":
        hud.toast(tooltipFor(hit));
        o.node.pulse = 1;
        break;
      default:
        break;
    }
  };

  const update = (dt, elapsed) => {
    pilot.readInput(dt);
    crew.update(dt, elapsed);
    if (agent) {
      agent.setForm(agent.revealed ? "code" : "ape");
      agent.update(dt);
    }
    pile.update(dt);
    lab.hatch.set(pile.hatchOpen);
    lab.equipment.abacus.update(dt);
    for (let i = 0; i < lab.leds.length; i++) {
      const led = lab.leds[i];
      let glow = 0.55 + 0.45 * Math.sin(elapsed * (1.5 + i % 5 * 0.7) + i * 2.1);
      if (led.flicker > 0) {
        led.flicker -= dt;
        glow = Math.random() > 0.5 ? 1.4 : 0.2;
      }
      if (led.pulse > 0) {
        led.pulse -= dt * 1.5;
        glow += led.pulse;
      }
      led.glow = glow;
    }
    for (const node of pulseNodes) {
      if (node.pulse > 0) {
        node.pulse -= dt * 2;
        node.highlight = Math.max(0, node.pulse);
      }
    }
    fx.update(dt);
    stepTweens(dt);
    pilot.update(dt);
    // The Ooga driven goes to the room with where it stands and its health, so signed-in players here hear and
    // see each other (voice needs one); other players here are shown.
    const drivenHere = crew.player;
    BL.net.setBody(drivenHere ? drivenHere.traits.name : null);
    if (drivenHere) {
      const p = drivenHere.root.position;
      BL.net.sendPose(p.x, p.y - drivenHere.baseY, p.z, drivenHere.root.rotation.y, null, 0, BL.crew.weaponFlags(drivenHere), BL.crew.visualState(drivenHere));
      BL.net.setHealth(drivenHere.health.value, drivenHere.health.stunned);
    }
    remotes.update(dt);
    footsteps.update(drivenHere);
    dust.update(elapsed, pilot.orbit.target.x, pilot.orbit.target.z);
  };
  const drawExtra = (ctx2d, project) => {
    crew.drawDrops(ctx2d, project);
    remotes.drawNames(ctx2d, project);
  };
  const overlay = (dt) => fx.drawOverlay(dt, drawExtra);

  // A demo tip is the simulation's alone: in real mode it would count a tip nobody paid.
  const demoTip = (sats) => {
    if (!donations.real) onDonation({ id: `demo-${Date.now()}`, sats, handle: game.state.handle, message: game.state.message, at: Date.now() });
  };
  const resetDemo = () => {
    BL.game.requestReset(game, hud);
  };
  const onKey = (e) => {
    if (BL.controls.matches(e, "resetView") && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) { pilot.resetCamera(); return; }
    if (BL.controls.matches(e, "view") && !e.repeat && pilot.modeAction("mode-toggle")) return;
    if (BL.controls.matches(e, "weapon") && pilot.weaponMode(Number(e.key))) return;
    if (BL.controls.matches(e, "escape")) {
      if (!pilot.escape()) go("hub");
      return;
    }
    if (BL.controls.matches(e, "twirl") && !e.repeat && crew.twirl()) return;
    if (BL.crew.signatureMatch(e, crew.player)) { if (!e.repeat) crew.signature(); return; }
    if (BL.controls.matches(e, "swapWeapon")) pilot.weaponAction("weapon-toggle");
    if (BL.controls.matches(e, "attack")) pilot.weaponAction("weapon-fire");
    const digit = parseInt(e.key, 10);
    if (digit >= 1 && digit <= 9) {
      const contributor = contributors.roster[digit - 1];
      const cave = contributor && crew.cavemen.get(contributor.name);
      if (cave && crew.stateOf(cave) !== "working") {
        cave.override = "working";
        crew.refreshStates();
        syncRackLeds();
      }
    }
  };

  // Only pure models belong to the preparation phase. The live crew keeps ownership of its rig.
  const prepared = models.scopedMap();
  const buildSteps = function* () {
    const slice = { until: 0, budget: 20, work: 0 };
    prepared.clear();
    // Keep the room with this visit's models, before any live crew or input exists.
    prepared.set(models.labRoom, models.labRoom({ half: ROOM_HALF, wallH: ROOM_H }));
    festoons();
    yield* BL.buildTasks.pause(slice);
    for (const contributor of contributors.activeRoster.slice()) {
      prepared.set(contributor.name, models.caveman(contributors.traitsFor(contributor.name)));
      yield* BL.buildTasks.pause(slice);
    }
    // Start the live crew in a fresh task, even when the last model was cheap.
    yield;
  };
  const enter = (ctx) => {
    ({ renderer, game, world, go, agentPlay } = ctx);
    camera = createCamera({ fov: 48, near: 0.25, far: 60 });
    root = createNode();
    lab = prepared.get(models.labRoom) || models.labRoom({ half: ROOM_HALF, wallH: ROOM_H });
    addChild(root, lab.room);
    const dressed = festoons();
    addChild(lab.room, ...BL.dressing.nodes(dressed, { glow: 1 }));
    dust = BL.dressing.motes({ count: 160, span: 16, low: 0.5, high: 4.2 });
    addChild(lab.room, dust.node);
    mark("room");
    hud = hudMod.create({ signal: ctx.signal, roster: contributors.activeRoster });
    hud.setAreaLabel("LAB");
    hooks = {};
    input = interactMod.create({ canvas: ctx.canvas, renderer, camera, hooks });
    pilot = pilotMod.create({ renderer, canvas: ctx.canvas, camera, hud, presets: PRESETS, landing: "pile", pitch: PITCH, dist: DIST, follow: FOLLOW, clampTarget, clampCamera, ceilingAt: () => 4.3, coarse: COARSE, mayPossess: (cave) => cave.contributor ? BL.net.mayDrive(cave.traits.name) : null, close: { eyeHeight: 1.1, eyeRatio: 0.95, eyeForward: 0.16, pitch: [-1.35, 1.35], trailingDist: 4, orbitDist: 5, maxStep: 0.6, groundAt: () => 0 } });
    const shared = { headCeiling: () => ROOM_H, root, input, hooks, hud, game, world, renderer, camera, overlay: ctx.overlay, tickerAt: TICKER_AT, buildSpots: BUILD_SPOTS.slice(), walkIn: WALK_IN, clampDrag, viewYaw: PRESETS.pile.yaw, bedrolls: lab.bedrolls, pileScale: 0.45, weaponsEnabled: true, onShown: (shown) => { lab.equipment.abacus.setValue(shown); }, walkable, reticleTarget: () => "object" };
    shared.onWeaponImpact = (source, hit, dx, dy, dz, power) => {
      if (hit.owner.kind === "caveman") crew.damage(hit.owner.cave, power, source === crew.player);
    };
    shared.fireReachable = (x, y, z, toX, toY, toZ) => Math.abs(toX) < ROOM_HALF && Math.abs(toZ) < ROOM_HALF && toY > 0 && toY < 4.5;
    fx = shared.fx = fxMod.create(shared);
    pile = shared.pile = pileMod.create(shared);
    shared.workSites = [{
      repo: "oogaboogax/entropylab",
      route: [{ x: 3.5, z: 2.5 }, { x: 3.5, z: -2.5 }],
      position: (cave, out) => {
        out.x = -2.4 + cave.index % 4 * 1.6;
        out.y = 0;
        out.z = -4 - Math.floor(cave.index / 4) * 1.1;
      },
      target: (cave, out) => {
        const rounds = 30 - cave.weapon.ammo;
        out.x = Math.sin(rounds * 1.7 + cave.index) * 4;
        out.y = 0.8 + rounds % 4 * 0.45;
        out.z = -8.6;
      }
    }];
    mark("pile");
    // As in the hub: where accounts exist, driving shows online only for a signed-in visitor.
    shared.outsideActors = () => remotes ? remotes.actors() : NO_ACTORS;
    shared.outsideActorHeight = BL.remotePlayers.BODY_HEIGHT;
    shared.characterModel = name => prepared.get(name) || models.caveman(contributors.traitsFor(name));
    crew = shared.crew = crewMod.create(shared);
    prepared.clear();
    // Other signed-in players in the lab, as the Oogas they drive (the crew's own copy steps away meanwhile).
    remotes = BL.remotePlayers.create({ root, crew, fx });
    // The driven Ooga's own footsteps, heard by this page alone (footsteps.js).
    footsteps = BL.footsteps.create();
    mark("cavemen");
    pilot.bind(shared);

    Object.assign(hooks, {
      onHover: (hit, p) => {
        if (hit) hud.tooltip.show(tooltipFor(hit), p.x, p.y, hit.owner.cave);
        else hud.tooltip.hide();
      },
      onHoverMove: (hit, p) => hud.tooltip.show(tooltipFor(hit), p.x, p.y, hit.owner.cave),
      onTap,
      ...pilot.hooks,
      onDoubleTap: agentDoubleTap
    });
    {
      const eq = lab.equipment;
      for (const rack of eq.racks) addProp(rack.node, { kind: "rack", rack });
      for (const flask of eq.flasks) addProp(flask, { kind: "flask", node: flask }, { radius: 0.32 });
      addProp(eq.monitor, { kind: "monitor", node: eq.monitor });
      addProp(eq.tower, { kind: "tower", node: eq.tower });
      for (const die of eq.dice) addProp(die, { kind: "die", node: die }, { radius: 0.3 });
      for (const card of eq.cards) addProp(card, { kind: "card", node: card }, { radius: 0.25 });
      addProp(eq.abacus.node.children[0], { kind: "abacus", node: eq.abacus.node.children[0] });
    }
    hud.setDestinations(Object.keys(VIEW_NAMES), VIEW_NAMES);
    hud.setAreaLabel("EntropyLab");
    hud.el.modeDestination.title = "EntropyLab · choose a viewpoint";
    hud.el.modeDestinationLabel.textContent = "EntropyLab views. Open Map to choose a viewpoint";
    const presetView = (name) => {
      if (!VIEW_NAMES[name]) return false;
      pilot.goPreset(name);
      hud.setDetachedView(name, true);
      return true;
    };
    hud.onAction((action, value) => {
      if (action === "reset") resetDemo();
      else if (action === "act") pilot.action();
      else if (action === "mode-preset") return presetView(value);
      else if (action.startsWith("mode-")) pilot.modeAction(action);
      else if (action.startsWith("weapon-") || action === "magazine-swap") pilot.weaponAction(action);
      else if (action === "reset-view") pilot.resetCamera();
      else if (action === "leave") go("hub");
    });
    pulseNodes = [lab.equipment.monitor, lab.equipment.tower, lab.equipment.abacus.node.children[0]];
    crew.refreshStates(true);
    syncRackLeds();
    if (ctx.from === null && preloadedEquipment) {
      const name = params.get("character")?.trim().toLowerCase();
      const contributor = params.has("character") ? contributors.activeRoster.find(entry => entry.name.toLowerCase() === name)
        : contributors.activeRoster.find(entry => crew.stateOf(crew.cavemen.get(entry.name)) === "working") || contributors.activeRoster[0];
      const cave = contributor && crew.cavemen.get(contributor.name);
      if (cave) {
        if (!contributors.debugState && !contributors.debugRoster && crew.stateOf(cave) !== "working") { cave.override = "working"; crew.refreshStates(true); }
        pilot.possess(cave);
        crew.configureWeapon(cave, preloadedWeapon, preloadedAmmo);
      }
    }
    // Otherwise the Ooga walked in with, else the visitor's own or assigned one: there is no view without one.
    if (!pilot.player) {
      const name = world.pilot || BL.net.preferredCharacter()?.handle, cave = name && crew.cavemen.get(name);
      if (cave) pilot.possess(cave);
    }
    world.pilot = null;
    unsubscribeActivity = contributors.subscribe(() => { crew.refreshStates(); syncRackLeds(); });
    stateTimer = window.setInterval(() => {
      crew.refreshStates();
      syncRackLeds();
      fx.trimPool();
    }, 6e4);
    for (const cave of crew.cavemen.values()) crew.refreshRosterRow(cave);
    hud.setStats(game.state);
    pile.syncPile(true);
    // The lab has no Agent until Shift+A calls one in, so a lab visit holds no
    // Agent geometry of its own.
    Object.assign(labScene, { agentView: pilot.orbit, agentControls: pilot.controls, agentHandoff: () => pilot.release(true), summonAgent });
    Object.assign(labScene, {
      root, camera, input,
      debug: {
        slots: pile.slots, drops: pile.drops, core: pile.core, shell: pile.shell, delivery: pile.delivery, cavemen: crew.cavemen, lab, hud, demoTip, setPileLevel: pile.setLevel, refreshStates: crew.refreshStates, trimPool: fx.trimPool,
        get shown() {
          return pile.shown;
        },
        camera, crew, fx, pilot, controls: pilot.controls, get agent() { return agent && agent.debug; }
      }
    });
    pilot.update(0);
    mark("visibility-start");
    fx.warmVisibility(crew);
    mark("visibility");
  };
  const leave = () => {
    world.pilot = pilot.player ? pilot.player.traits.name : null;
    BL.net.setBody(null);
    window.clearInterval(stateTimer);
    unsubscribeActivity();
    unsubscribeActivity = null;
    pile.dispose();
    remotes.dispose();
    remotes = null;
    footsteps.dispose();
    footsteps = null;
    crew.dispose();
    if (agent) agent.dispose();
    fx.dispose();
    pilot.dispose();
    for (const node of propTargets) input.remove(node);
    propTargets.length = 0;
    removeChild(root, lab.room);
    const targets = input.targetCount;
    input.dispose();
    hud.dispose();
    lab = hud = hooks = input = pilot = fx = pile = crew = pulseNodes = agent = agentPlay = dust = null;
    labScene.input = labScene.debug = labScene.agent = labScene.agentView = labScene.agentControls = labScene.agentHandoff = labScene.summonAgent = null;
    return { targets };
  };
  const liveGeometry = (set) => {
    pile.liveGeometry(set);
    if (agent) agent.liveGeometry(set);
    for (const cave of crew.cavemen.values()) set.add(cave.headOpen).add(cave.headClosed);
    if (remotes) remotes.liveGeometry(set);
  };
  const stats = () => {
    let nodes = 0;
    traverseVisible(root, () => nodes++);
    const all = (n) => 1 + n.children.reduce((sum, c) => sum + all(c), 0);
    return { visibleNodes: nodes, allNodes: all(root), tweens: tweenCount(), targets: input.targetCount, ...fx.stats(), ...crew.stats(), ...pile.stats(), ...(remotes ? remotes.stats() : {}) };
  };
  const labScene = BL.deferred.scene("lab", {
    // Voice zone: the EntropyLab group, which its cave on the island shares (`lab`).
    voiceZone: "lab.hall",
    micKey: true,
    id: "lab", buildSteps, enter, update, overlay, onDonation, onKey, renderOpts: RENDER_OPTS, leave, stats, liveGeometry,
    ownKey: e => BL.crew.signatureMatch(e, crew?.player),
    root: null, camera: null, input: null, debug: null, agent: null, agentView: null, agentControls: null, agentHandoff: null, summonAgent: null,
    get inMotion() {
      return pile.inMotion || fx.inMotion;
    }
  });
  BL.scenes = BL.scenes || {};
  labScene.controlsHelp = touch => {
    const H = BL.controlsHelp, help = pilot.controlsHelp(touch, ["weapon", "attack", "swapWeapon"]), player = pilot.player;
    if (!touch && player) {
      if (!pilot.birdsEye && player.traits.nunchaku && player.state !== "sleeping" && !player.camp.burning && !player.camp.rolling) help.rows.push(H.row(BL.controls.shortcutKeys("twirl"), "Twirl nunchaku"));
      if (BL.crew.signatureOf(player)) help.rows.push(H.row([BL.crew.signatureKey(player)], BL.crew.SIGNATURES[BL.crew.signatureOf(player)]));
    }
    help.title = "Lab · " + help.title; return help;
  };
  labScene.controlsHelpHold = on => { pilot.controls.reset(); pilot.setMenuOpen(on, false); };
})();
