// One mesh builder for the detached preview, the owner's editor and
// a single nearby room. Only OBL supplies behavior for validated anchors.
(() => {
  "use strict";
  const BL = globalThis.BL = globalThis.BL || {};
  const vector = ([x, y, z]) => ({ x, y, z });
  // Reuse the hub's room fire slots. Transform each lamp once, with the
  // same yaw and floor as the artwork. Nothing registers outside this group.
  const lightsFor = (root, lamps) => {
    const c = Math.cos(root.rotation.y), s = Math.sin(root.rotation.y), origin = root.position;
    const sources = lamps.map(({ position: [x, y, z], color, reach, strength, flicker }) => {
      const [r, g, b] = BL.math.hexToRgb(color), k = strength / 255;
      return { x: origin.x + c * x + s * z, y: origin.y + y, z: origin.z - s * x + c * z,
        reach, r: r * k, g: g * k, b: b * k, flicker };
    });
    let time = 0;
    const sample = (now, reduced) => { time = reduced ? 0 : now; };
    const light = (opts, count = sources.length) => {
      const out = opts.lights;
      for (let i = 0; i < count; i++) {
        const lamp = sources[i], at = opts.lightCount++ * 8;
        const k = lamp.flicker && time ? .94 + .04 * Math.sin(7 * time + i) + .02 * Math.sin(17 * time + 3 * i) : 1;
        out[at] = lamp.x; out[at + 1] = lamp.y; out[at + 2] = lamp.z; out[at + 3] = lamp.reach;
        out[at + 4] = lamp.r * k; out[at + 5] = lamp.g * k; out[at + 6] = lamp.b * k; out[at + 7] = 1;
      }
    };
    const preview = opts => {
      if (!opts.lights || opts.lights.length < sources.length * 8) opts.lights = new Float32Array(sources.length * 8);
      opts.lightCount = 0;
      light(opts);
    };
    return { sample, wanted: () => sources.length, light, preview };
  };
  const install = (root, data, light = "day") => {
    const { createNode, addChild } = BL.scene;
    const decode = BL.roomData.array;
    if (data.lights?.length) root.artLights = lightsFor(root, data.lights);
    const images = data.pictures.map(p => {
      const canvas = document.createElement("canvas");
      canvas.width = p.width;
      canvas.height = p.height;
      const ctx = canvas.getContext("2d"), image = ctx.createImageData(p.width, p.height);
      const bytes = decode(p.pixels, Uint8Array);
      for (let i = 0, j = 0; i < bytes.length; i += p.channels, j += 4) {
        image.data[j] = bytes[i];
        image.data[j + 1] = bytes[i + 1];
        image.data[j + 2] = bytes[i + 2];
        image.data[j + 3] = p.channels === 4 ? bytes[i + 3] : 255;
      }
      ctx.putImageData(image, 0, 0);
      return canvas;
    });
    const meshes = data.geometries.map(g => {
      const sizes = decode(g.sizes, Uint8Array), indices = decode(g.index, Uint32Array);
      const colors = decode(g.colors, Uint8Array), glow = decode(g.emissive, Float64Array);
      const materials = g.materials && decode(g.materials, Uint8Array);
      const mesh = { verts: Array.from(decode(g.verts, Float32Array)), faces: [], lines: [],
        smooth: g.smooth, castShadow: g.castShadow, glass: g.glass, lightBeam: g.beam };
      let cursor = 0;
      for (let i = 0; i < sizes.length; i++) {
        const face = { i: Array.from(indices.subarray(cursor, cursor + sizes[i])), color: Array.from(colors.subarray(i * 3, i * 3 + 3)) };
        if (glow[i] !== -1) face.emissive = glow[i];
        if (materials?.[i]) face.roomMaterial = materials[i];
        mesh.faces.push(face);
        cursor += sizes[i];
      }
      if (g.picture) {
        const { image, rect, add } = g.picture;
        mesh.imageSurface = { canvas: images[image], version: 1, rect, background: null, tessellated: false, smooth: true, cutout: true };
        if (add !== undefined) Object.assign(mesh.imageSurface, { blend: "add", bright: add });
      }
      return mesh;
    });
    const nodes = new Map();
    for (const n of data.nodes) {
      const node = createNode({ geometry: meshes[n.geometry], position: vector(n.position), rotation: vector(n.rotation),
        scale: vector(n.scale), glow: n[light], visible: n.visible !== false });
      nodes.set(n.name, node);
      addChild(root, node);
    }
    if (data.bed) {
      const bed = createNode({ geometry: meshes[data.bed.geometry] });
      BL.roomPlacement.position({ bed }, "bed", BL.roomPlacement.home.bed);
      addChild(root, bed);
    }
    return nodes;
  };
  const sway = (data, nodes, reduced) => {
    const motions = [];
    if (!reduced) for (const m of data.motions || []) motions.push({ node: nodes.get(m.node),
      base: data.nodes.find(n => n.name === m.node).position, move: m.move, rate: 2 * Math.PI / m.period });
    return time => {
      for (let i = 0; i < motions.length; i++) {
        const m = motions[i], p = m.node.position, k = Math.sin(m.rate * time);
        p.x = m.base[0] + m.move[0] * k;
        p.y = m.base[1] + m.move[1] * k;
        p.z = m.base[2] + m.move[2] * k;
      }
    };
  };
  // Local effects are owned by one installation. Preview frames use their
  // installed light, while the visitor supplies the current day/night state.
  const reachOf = a => a.kind === "feed" ? a.reach : 1.5;
  const actionsFor = (data, nodes, reduced) => {
    const actions = new Map(), turns = [], feeds = [];
    const move = sway(data, nodes, reduced);
    for (const a of data.interactions) {
      const state = { action: a, start: -Infinity, active: false };
      actions.set(a.id, state);
      if (a.kind === "turn") {
        state.parts = (a.nodes || [a.node]).map(name => {
          const part = data.nodes.find(n => n.name === name);
          return { node: nodes.get(name), rest: part.rotation[1], x: part.position[0], z: part.position[2] };
        });
        state.from = 0;
        state.last = null;
        state.held = false;
        turns.push(state);
      } else if (a.kind === "feed") {
        state.treats = a.treats.map(name => nodes.get(name));
        state.eaters = a.eaters.map(name => ({ node: nodes.get(name), glow: nodes.get(name).glow, light: data.nodes.find(n => n.name === name) }));
        feeds.push(state);
      }
    }
    let seat = null;
    const angle = (s, time) => {
      const t = reduced ? 1 : Math.min(1, Math.max(0, (time - s.start) / 0.6));
      return s.from + ((s.active ? s.action.yaw : 0) - s.from) * t * t * (3 - 2 * t);
    };
    const ready = (a, time) => a.kind !== "feed" || time - actions.get(a.id).start >= 2;
    const use = (id, time, distance) => {
      const state = actions.get(id);
      if (!state || !Number.isFinite(time) || !Number.isFinite(distance) || distance < 0) return false;
      const a = state.action;
      if (distance > reachOf(a)) return false;
      if (a.kind === "seat") {
        seat = seat === a ? null : a;
        return true;
      }
      if (a.kind === "turn") {
        state.from = angle(state, time);
        state.active = !state.active;
        state.last = time;
        state.held = false;
      } else if (!ready(a, time)) return false;
      state.start = time;
      return true;
    };
    const sample = (time, dark, obstructed) => {
      move(time);
      for (let i = 0; i < turns.length; i++) {
        const s = turns[i];
        // Freeze the entire group at its last drawn angle. Discard the
        // blocked interval even if the next visible frame is much later.
        if (s.last !== null && obstructed) {
          const hold = obstructed(s.action);
          if (hold || s.held) s.start += time - s.last;
          s.held = hold;
          s.last = !hold && (reduced || time - s.start >= .6) ? null : time;
          if (hold) continue;
        }
        const yaw = angle(s, time), pivot = s.action.pivot;
        const sin = pivot && Math.sin(yaw), cos = pivot && Math.cos(yaw);
        for (let j = 0; j < s.parts.length; j++) {
          const part = s.parts[j];
          part.node.rotation.y = part.rest + yaw;
          // A single-node turn keeps its local origin and any sway.
          if (!pivot) continue;
          const x = part.x - pivot[0], z = part.z - pivot[2];
          part.node.position.x = yaw ? pivot[0] + x * cos + z * sin : part.x;
          part.node.position.z = yaw ? pivot[2] + z * cos - x * sin : part.z;
        }
      }
      for (let i = 0; i < feeds.length; i++) {
        const s = feeds[i];
        const elapsed = time - s.start, feeding = elapsed >= 0 && elapsed < 2;
        for (let j = 0; j < s.treats.length; j++) s.treats[j].visible = feeding;
        const strength = !feeding ? 0 : reduced ? 1 : Math.sin(elapsed * Math.PI / 2);
        for (let j = 0; j < s.eaters.length; j++) {
          const e = s.eaters[j], glow = dark === undefined ? e.glow : dark ? e.light.night : e.light.day;
          e.node.glow = glow + (1 - glow) * strength;
        }
      }
    };
    return { use, sample, ready, get seat() { return seat; } };
  };
  // Only an installed, admitted visitor can open a chair session. Local
  // effects and detached previews never ask the island for a reservation.
  const visitor = (room, yaw, data, control, sweeps, allowed, solo, site, walkable) => {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    let time = 0, actors, focus, floor, seated = null, active = true;
    const items = [], turning = new Map();
    const chairs = !solo && site ? BL.roomData.chairs(data) : [];
    let session = null, occupied = null;
    // The owner lookup is the room's. Keep the target in the same frame as
    // the chairs, with a visual cushion above the ordinary walking surface.
    let spot = null;
    if (data.pet) {
      const [x, cushion, z] = data.pet.at;
      spot = { x: room.x + c * x + s * z, y: room.floor, z: room.z - s * x + c * z,
        yaw: yaw + data.pet.yaw, walk: true, cushion };
    }
    const inside = (x, z) => {
      const dx = x - room.x, dz = z - room.z;
      return Math.abs(c * dx - s * dz) <= room.width / 2 && Math.abs(s * dx + c * dz) <= room.depth / 2;
    };
    const petRug = cave => {
      if (!spot || !active || !cave.pet.node.legs || cave.pet.hop || !allowed()) return null;
      const p = cave.root.position;
      return p.y >= room.floor - .5 && p.y < room.floor + room.height && inside(p.x, p.z) ? spot : null;
    };
    for (const a of data.interactions) {
      const [x, y, z] = a.at;
      const index = chairs.indexOf(a);
      if (a.kind === "seat" && !(solo ? BL.roomData.bench(a) : index >= 0)) continue;
      const item = { a, index: 16 + index, x: room.x + c * x + s * z, z: room.z - s * x + c * z,
        boxes: sweeps.filter(b => b.id === a.id).map(b => b.bounds) };
      if (a.kind === "seat") item.seat = { kind: "bench", personalChair: true, x: item.x, z: item.z, y: room.floor + y,
        floor: room.floor, ry: yaw + a.yaw, seatFront: .39, walkAt: { x: 0, z: 0 }, sitter: null };
      item.prompt = { kind: "bedroom", label: item.seat ? "SIT" : a.kind === "turn" ? "TURN" : "FEED",
        hint: item.seat ? "Sit down" : a.kind === "turn" ? "Turn decoration" : a.hint,
        use: crew => use(item, crew) };
      if (a.kind === "turn") turning.set(a, item);
      items.push(item);
    }
    const blocked = (item, x, feet, z) => {
      const dx = x - room.x, dz = z - room.z, u = c * dx - s * dz, v = s * dx + c * dz, h = feet - room.floor;
      for (let i = 0; i < item.boxes.length; i++) {
        const b = item.boxes[i];
        if (u + .34 >= b[0] && u - .34 <= b[3] && v + .34 >= b[2] && v - .34 <= b[5] &&
          h + 2.4 >= b[1] && h <= b[4]) return true;
      }
      return false;
    };
    const clear = (item, x, feet, z) => {
      if (item.seat && !solo && !session?.allowed(item.index)) return false;
      if (item.seat?.sitter || !control.ready(item.a, time) || blocked(item, x, feet, z)) return false;
      if (actors && (item.seat || item.boxes.length)) for (let i = 0; i < actors.length; i++) {
        const p = actors[i];
        if (item.seat ? Math.abs(p.y - room.floor) < 2.4 && Math.hypot(p.x - item.x, p.z - item.z) < .68
          : blocked(item, p.x, p.y, p.z)) return false;
      }
      return true;
    };
    const nearby = (x, feet, z, reach) => {
      if (!active || !allowed() || !(Math.abs(feet - room.floor) <= .35)) return null;
      if (!inside(x, z)) return null;
      let best = reach, choice = null;
      for (let i = 0; i < items.length; i++) {
        const item = items[i], distance = Math.hypot(item.x - x, item.z - z);
        if (distance <= best && distance <= reachOf(item.a) && clear(item, x, feet, z)) {
          best = distance;
          choice = item.prompt;
        }
      }
      return choice;
    };
    function use(item, crew) {
      const player = crew.player;
      if (!player || player.camp.seat) return false;
      const p = player.root.position;
      if (nearby(p.x, p.y - player.baseY, p.z, reachOf(item.a)) !== item.prompt) return false;
      if (!item.seat) return control.use(item.a.id, time, Math.hypot(item.x - p.x, item.z - p.z));
      if (solo) return sit(item, crew, p);
      const x = p.x, y = p.y, z = p.z;
      session.request(item.index, true, () => {
        if (player !== crew.player || player.camp.seat || document.hidden || Math.hypot(x - p.x, y - p.y, z - p.z) > .2) return false;
        // The bench checks the exit. Check the path to it as well, since
        // a shared obstacle can change while a grant is in flight.
        return nearby(p.x, p.y - player.baseY, p.z, reachOf(item.a)) === item.prompt &&
          walkable(p.x, p.z, item.x, item.z, room.floor, player.bodyHeight, player) && sit(item, crew, p);
      });
      return true;
    }
    function sit(item, crew, p) {
      item.seat.walkAt.x = p.x;
      item.seat.walkAt.z = p.z;
      if (!crew.sitPlayer(item.seat)) return false;
      seated = crew;
      occupied = item.seat;
      return true;
    }
    const revoke = () => {
      if (occupied?.sitter) seated.standPlayer(occupied.sitter);
      seated = occupied = null;
    };
    const dispose = () => {
      active = false;
      session?.dispose();
      session = actors = focus = null;
      revoke();
    };
    const sync = dt => {
      if (!active || !chairs.length) return;
      if (!allowed()) {
        session?.dispose();
        session = null;
        return;
      }
      // A refresh can just renumber the same artwork. Keep the sitter
      // until the island reports a lost reservation or the player stands.
      session ||= BL.bedroomUse.create(site, () => {}, revoke, () => {});
      if (occupied && seated.player?.camp.seat !== occupied) {
        session.release();
        revoke();
      }
      session.step(dt, true, true);
      // The hub has already posed remote bodies. Only adjust a sitter
      // confirmed by both the current room snapshot and the latest pose.
      if (!session.ready) return;
      for (let i = 0; i < items.length; i++) {
        const item = items[i], id = item.seat && session.taken[item.index];
        if (!id || id === BL.net.state.selfId) continue;
        const cave = BL.remotePlayers.body(id);
        if (!cave?.remoteSeated || !cave.root.visible) continue;
        const p = cave.root.position;
        if (Math.abs(p.y - cave.baseY - room.floor) < 2.4 && Math.hypot(p.x - item.x, p.z - item.z) < .68)
          BL.crew.posePersonalChair(cave, item.seat);
      }
    };
    const obstructed = a => !focus || !clear(turning.get(a), focus.x, floor, focus.z);
    const step = (now, others, player, feet) => {
      time = now;
      actors = others;
      focus = player;
      floor = feet;
    };
    return { nearby, dispose, step, obstructed, sync, petRug };
  };
  const load = async (site, signal, allowed, solo, walkable) => {
    const { revision, room } = site;
    const response = await fetch("/api/characters/published?rooms=1&interior=" + encodeURIComponent(revision),
      { cache: "no-store", signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]) });
    if (!response.ok) throw new Error("Interior unavailable");
    const { art, revision: shown } = await response.json();
    if (shown !== revision || typeof art !== "string" || art.length > BL.roomData.MAX_ART) throw new Error("Stale interior");
    const digest = await BL.roomData.digest(art);
    signal.throwIfAborted();
    if (digest !== site.layout.interior) throw new Error("Interior changed");
    const sweeps = [], data = BL.roomData.forDisplay(art, sweeps);
    const group = BL.scene.createNode({ position: { x: room.x, y: room.floor, z: room.z },
      rotation: { x: 0, y: Math.PI - room.angle, z: 0 }, visible: false });
    const nodes = install(group, data);
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const control = actionsFor(data, nodes, motion.matches);
    if (data.interactions.length || data.pet) group.artActions = visitor(room, group.rotation.y, data, control, sweeps,
      () => group.visible && site.group === group && allowed(), solo, site, walkable);
    if (data.pet) group.petRug = group.artActions.petRug;
    let night = false;
    group.sampleArt = (time, dark, actors, player, feet) => {
      if (dark !== night) {
        night = dark;
        for (let i = 0; i < data.nodes.length; i++) {
          const n = data.nodes[i];
          nodes.get(n.name).glow = dark ? n.night : n.day;
        }
      }
      group.artLights?.sample(time, motion.matches);
      group.artActions?.step(time, actors, player, feet);
      control.sample(time, dark, group.artActions?.obstructed);
    };
    return group;
  };
  BL.roomArt = { install, sway, actionsFor, visitor, load };
})();
