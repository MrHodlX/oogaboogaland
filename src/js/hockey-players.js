// Shared-table presentation only: real human rigs, a solo Clanker and scores anchored to their heads.
// No NPC account, voice peer, simulation authority or extra per-frame room traffic is created here.
(() => {
  "use strict";
  const BL = window.BL, W = BL.hockeyWire;
  const { addChild, createNode, removeChild, boundsOf } = BL.scene;
  const APPROACH_MS = 2400, SCALE = 0.72, DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7"];
  const create = ({ root, games, body }) => {
    const net = BL.net, bots = [null, null, null];
    const poses = new Array(6).fill(null), target = { x: 0, y: 0, z: 0 };
    const H = BL.arcadeModels.HOCKEY, halfL = H.w * W.SCALE / 2, halfW = H.d * W.SCALE / 2;
    const decks = poses.map((_, index) => {
      const table = W.TABLES[index >> 1], sign = index % 2 ? -1 : 1;
      const deck = createNode({ geometry: BL.arcadeModels.hockeyPieces().platform, visible: false,
        position: { x: table[0], y: 0, z: table[1] + sign * W.SEAT },
        rotation: { x: 0, y: sign < 0 ? Math.PI : 0, z: 0 }, sightHidden: true });
      addChild(root, deck);
      return deck;
    });
    // Restore before the crew/remote animator runs, so a departure, body switch or scene exit cannot keep
    // a hockey lean or overwrite the first ordinary walking pose. Six reusable records cover all seats.
    const restore = () => {
      for (let i = 0; i < decks.length; i++) decks[i].visible = false;
      for (const rec of poses) if (rec?.applied) {
        for (const saved of rec.parts) {
          const n = saved.node, a = saved.values;
          n.position.x = a[0]; n.position.y = a[1]; n.position.z = a[2];
          n.rotation.x = a[3]; n.rotation.y = a[4]; n.rotation.z = a[5];
          n.quaternion = saved.quaternion; n.poseYaw = a[6]; n.poseLean = a[7];
        }
        for (const saved of rec.gear) saved.node.visible = saved.visible;
        rec.applied = false;
      }
    };
    const reach = (slot, cave, game, side, end, dt) => {
      if (!cave?.root.visible || !cave.parts.fingersR || !cave.parts.torso || !game?.mallet) return;
      let rec = poses[slot];
      if (!rec || rec.cave !== cave) {
        rec = poses[slot] = { cave, leg: cave.baseY === undefined ? cave.root.position.y : cave.baseY, applied: false, footX: NaN, footZ: NaN, step: 0,
          parts: [cave.root, ...["torso", "head", "legL", "legR", "armL", "armR", "forearmL", "forearmR"].map(key => cave.parts[key]).filter(Boolean)].map(node => ({ node, values: new Float64Array(8), quaternion: null })),
          gear: ["gun", "club", "snack"].filter(key => cave.parts[key]).map(key => ({ node: cave.parts[key], visible: false })), aim: BL.math.quat.create(), brace: BL.math.quat.create() };
      }
      for (const saved of rec.parts) {
        const n = saved.node, a = saved.values;
        a[0] = n.position.x; a[1] = n.position.y; a[2] = n.position.z;
        a[3] = n.rotation.x; a[4] = n.rotation.y; a[5] = n.rotation.z;
        a[6] = n.poseYaw; a[7] = n.poseLean; saved.quaternion = n.quaternion;
        n.quaternion = null; n.poseYaw = n.poseLean = 0;
      }
      game.mallet(side, target);
      const center = W.TABLES[slot >> 1], sign = end ? -1 : 1;
      const arm = cave.parts.armR, leg = rec.leg, shoulder = leg + arm.position.y;
      // A turned, rounded belly takes less room than the corners of its
      // bounding box. Cache a second bound from the dressed mesh on change.
      const torso = cave.parts.torso;
      if (rec.shape !== torso.geometry) {
        rec.shape = torso.geometry;
        const box = boundsOf(rec.shape), v = rec.shape.verts;
        rec.front = Math.max(0.17, torso.position.z + box.max[2] * torso.scale.z) + 0.025;
        rec.breadth = Math.max(Math.abs(box.min[0]), box.max[0]) * torso.scale.x;
        let r2 = 0;
        for (let j = 0; j < v.length; j += 3) {
          const x = v[j] * torso.scale.x, z = Math.max(0, torso.position.z + v[j + 2] * torso.scale.z);
          r2 = Math.max(r2, x * x + z * z);
        }
        rec.radius = Math.max(rec.front, Math.sqrt(r2) + 0.025);
      }
      const front = rec.front, breadth = rec.breadth;
      const tx = target.x - center[0], tz = sign * (target.z - center[1]);
      // Taller, deep-chested players turn the striking shoulder towards
      // the goal. Leave room to bend the elbow above a close block.
      const broad = Math.max(0, Math.min(1, (front - 0.32) / 0.18));
      const close = Math.max(0, Math.min(1, (tz - halfL + 0.45) / 0.35));
      const span = cave.modelled ? (Math.hypot(cave.elbow.y, cave.elbow.z) + cave.elbow.length) * cave.armScale
        : -cave.parts.fingersR.position.y, across = arm.position.x;
      const hand = cave.modelled ? span * (0.9994 - 0.055 * broad * close) : span;
      // Fit to the standing shoulder, independent of the shot.
      const lift = Math.max(0, Math.min(0.55, target.y + Math.min(0.5 - 0.19 * broad, span * 0.81) - shoulder));
      const deck = decks[(slot & ~1) + end];
      deck.visible = lift > 0.025;
      deck.scale.y = deck.visible ? lift : 1;
      const floor = deck.visible ? lift : 0, height = target.y - floor;
      const shoulderRadius = Math.hypot(shoulder, arm.position.z);
      // Shuffle across the back of the goal. Keep both feet on the deck at the
      // corners and step back a little for close blocks, never round a side rail.
      const width = halfW - 0.11;
      const stance = tx + (sign * across * 0.52 - tx * 0.2) * (1 - broad);
      const fx = center[0] + Math.max(-width, Math.min(width, stance));
      const dx = target.x - fx;
      const stand = Math.sqrt(across * across + Math.max(0, hand * hand - (height - shoulder) ** 2)) + 0.04;
      const gap = Math.max(halfL + 0.35 - tz, Math.sqrt(Math.max(0, stand * stand - dx * dx)));
      const lateral = dx * dx - across * across, wanted = Math.sqrt(Math.max(0, gap * gap + lateral));
      const mount = Math.atan2(arm.position.z, shoulder);
      const radius = Math.hypot(wanted, height);
      const cosine = (radius * radius + shoulderRadius * shoulderRadius - hand * hand) / (2 * radius * shoulderRadius);
      const planted = Math.atan2(wanted, height) - Math.acos(Math.max(-1, Math.min(1, cosine))) - mount;
      const rail = halfL + 0.17, top = H.y + 0.16;
      // Hold the shoulder high enough to swing. At full stretch the free
      // hand supports the player's weight and both feet can leave the deck.
      const drop = Math.min(hand * 0.88, Math.max(0.36, front + 0.09));
      const maxLean = Math.PI / 2 - 0.005;
      let lo = Math.max(0, planted), hi = maxLean, lean = lo;
      let yaw = 0, footY = floor, fz = 0, c = 0, sn = 0, cl = 0, sl = 0;
      // Find the smallest additional lift that clears the rail. The arm ends
      // exactly at the handle in every candidate. Planted blocks exit at once.
      for (let attempt = 0; attempt <= 10; attempt++) {
        cl = Math.cos(lean); sl = Math.sin(lean);
        const up = shoulder * cl - arm.position.z * sl;
        const down = Math.max(0.22 + (drop - 0.22) * sl * sl, up - height);
        footY = target.y + down - up;
        const forward = shoulder * sl + arm.position.z * cl + Math.sqrt(Math.max(0, hand * hand - down * down));
        const dz = -sign * Math.sqrt(Math.max(0, forward * forward - lateral));
        fz = target.z - dz;
        yaw = Math.atan2(dx, dz) - Math.atan2(across, forward);
        c = Math.cos(yaw); sn = Math.sin(yaw);
        // Project the body onto the plane touching the end rail. Both
        // bounds contain the torso, so the tighter of the two is safe.
        const extent = Math.min(front * Math.abs(c) + breadth * Math.abs(sn) * cl,
          rec.radius * Math.sqrt(c * c + sn * sn * cl * cl));
        const clearance = (footY - top) * sl * Math.abs(c) + (sign * (fz - center[1]) - rail) * cl - extent;
        if (clearance >= 0) {
          if (!attempt) break;
          hi = lean;
        } else lo = lean;
        if (attempt < 10) lean = attempt === 9 ? hi : (lo + hi) * 0.5;
      }
      const p = cave.root.position;
      p.x = fx + sn * leg * sl; p.y = footY + leg * cl; p.z = fz + c * leg * sl;
      cave.root.rotation.x = lean; cave.root.rotation.y = yaw; cave.root.rotation.z = 0;
      const rx = target.x - p.x, ry = target.y - p.y, rz = target.z - p.z, z = sn * rx + c * rz;
      const ax = c * rx - sn * rz - arm.position.x, ay = cl * ry + sl * z - arm.position.y, az = -sl * ry + cl * z - arm.position.z;
      const length = Math.hypot(ax, ay, az) || 1, q = rec.aim;
      if (cave.modelled) {
        // The shared rig solver places the hand through its elbow, including authored arm scale.
        if (!BL.crew.reachArm(cave, arm, cave.parts.forearmR, q, ax + arm.position.x, ay + arm.position.y, az + arm.position.z, -0.6, cl, -sl))
          BL.crew.reachArm(cave, arm, cave.parts.forearmR, q, ax + arm.position.x, ay + arm.position.y, az + arm.position.z, 0, 0, 1);
      } else {
        q[0] = -az / length; q[1] = 0; q[2] = ax / length; q[3] = 1 - ay / length;
        if (Math.hypot(q[0], q[2], q[3]) < 1e-6) { q[0] = 1; q[3] = 0; }
        BL.math.quat.normalize(q); arm.quaternion = q;
      }
      cave.parts.torso.rotation.x = cave.parts.torso.rotation.y = cave.parts.torso.rotation.z = 0;
      cave.parts.head.rotation.x = 0.18 - lean * 0.78;
      const airborne = Math.min(1, Math.max(0, (footY - floor) / 0.32));
      const free = cave.parts.armL;
      free.rotation.x = -0.5; free.rotation.y = free.rotation.z = 0;
      if (cave.modelled && cave.parts.forearmL) {
        // Brace at the back rail. On the longest shots the palm slides in
        // along the ice so the elbow can keep its bend.
        const forward = sl * free.position.y + cl * free.position.z;
        const sx = p.x + c * free.position.x + sn * forward - center[0];
        const sz = sign * (p.z - sn * free.position.x + c * forward - center[1]);
        const bx = center[0] + Math.max(-halfW + 0.05, Math.min(halfW - 0.05, sx)) - p.x;
        const edge = Math.min(halfL + 0.05, sz + hand * 0.58);
        const bz = center[1] + sign * edge - p.z;
        const by = H.y + 0.11 + Math.max(0, Math.min(0.09, edge - halfL + 0.2)) - p.y;
        const along = sn * bx + c * bz;
        BL.crew.reachArm(cave, free, cave.parts.forearmL, rec.brace, c * bx - sn * bz,
          cl * by + sl * along, cl * along - sl * by, 0.6, cl, -sl);
      }
      // A bounded sidestep on moving frames; no clock, timer or network pose is added.
      const moved = Number.isFinite(rec.footX) ? Math.hypot(fx - rec.footX, fz - rec.footZ) : 0;
      rec.step += Math.min(moved, dt * 3) * 9; rec.footX = fx; rec.footZ = fz;
      const stride = Math.sin(rec.step) * Math.min(0.12, moved * 2);
      // Fold at the hips while the legs are outside the rail. Let the
      // trailing leg hang towards the step, then straighten over the rim.
      const room = sign * (p.z - center[1]) - rail - Math.abs(sn) * breadth;
      const hang = Math.max(0, lean - Math.acos(Math.min(1, (p.y - floor) / leg))) *
        Math.max(0, Math.min(1, (room - 0.09) / 0.2));
      cave.parts.legL.rotation.x = stride + airborne * 0.1 - Math.min(0.38, hang);
      cave.parts.legR.rotation.x = -stride - Math.min(0.63, hang);
      for (const saved of rec.gear) { saved.visible = saved.node.visible; saved.node.visible = false; }
      rec.applied = true;
    };
    // Only the hall draws bodies. A cached table can still name someone
    // already walking away while the leave reply is pending.
    const human = id => id === net.state.selfId ? null : body(id);
    const update = dt => {
      const now = net.serverNow();
      for (let i = 0; i < 3; i++) {
        const t = net.hockeyTables[i], active = t && (t.phase === "play" || t.phase === "done");
        // A reserved table has stopped its demo. Rest both mallets and
        // stand the waiting players on their steps before the face-off.
        if (t?.phase === "lobby") games[i].attract(0, 0);
        if (active || t?.phase === "lobby") for (let side = 0; side < 2; side++) if (t.ids[side]) reach(i * 2 + side, human(t.ids[side]), games[i], side, side ^ (t.e === 1 ? 1 : 0), dt);
        if (!active || t.ids[1]) { if (bots[i]) { bots[i].rig.dispose(); bots[i] = null; } }
        else {
          let b = bots[i];
          if (!b || b.session !== t.s) {
            if (b) b.rig.dispose();
            const rig = BL.agent.create({ managed: true, groundAt: () => 0, scale: SCALE });
            rig.root.sightHidden = true;
            rig.wear.hat(BL.arcadeModels.staffHat(0));
            addChild(root, rig.root);
            b = bots[i] = { rig, session: t.s, start: t.start || now };
          }
          // A short clear route behind the far rail, in from the central aisle. All viewers use server start time.
          const center = W.TABLES[i], sign = center[0] < 0 ? 1 : -1;
          const k = Math.max(0, Math.min(1, (now - b.start) / APPROACH_MS)), walk = Math.min(1, k / 0.8);
          const across = (games[i]?.rivalU || 0) * (t.e === 1 ? -1 : 1), x = center[0] + sign * 1.5 * (1 - walk) + across * W.SCALE * 0.65 * walk;
          const z = center[1] + (t.e === 1 ? W.SEAT : -W.SEAT), facing = (t.e === 1 ? Math.PI : 0) - sign * Math.PI / 2 * (1 - Math.max(0, (k - 0.8) / 0.2));
          b.rig.poseManaged(dt, x, 0, z, facing, walk < 1 ? 0.8 : 0, false, true);
          if (k === 1) {
            b.rig.parts.armR.rotation.x = -0.85;
            b.rig.parts.armR.rotation.z = Math.max(-0.5, Math.min(0.5, across));
          }
        }
      }
    };
    // Like the existing nameplates, use the projected head silhouette, not a fixed character-height guess.
    let left = 0, right = 0, top = 0;
    const head = (node, project) => {
      if (!node.visible) return;
      if (node.geometry) {
        const b = boundsOf(node.geometry), m = node.world;
        for (let j = 0; j < 8; j++) {
          const x = b[j & 1 ? "max" : "min"][0], y = b[j & 2 ? "max" : "min"][1], z = b[j & 4 ? "max" : "min"][2];
          const p = project(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]);
          if (p) { left = Math.min(left, p.x); right = Math.max(right, p.x); top = Math.min(top, p.y); }
        }
      }
      for (const child of node.children) head(child, project);
    };
    const draw = (ctx, project) => {
      ctx.save(); ctx.font = "bold 26px monospace"; ctx.textAlign = "center"; ctx.textBaseline = "bottom"; ctx.lineJoin = "round"; ctx.lineWidth = 5; ctx.strokeStyle = "#17120d";
      for (let i = 0; i < 3; i++) {
        const t = net.hockeyTables[i];
        if (!t || t.phase === "lobby") continue;
        const a = t.ids[0] === net.state.selfId && games[i]?.playing ? games[i].capture() : t.a;
        for (let side = 0; side < 2; side++) {
          const score = DIGITS[a ? a[8 + side] : 0];
          ctx.fillStyle = (side ^ (t.e === 1 ? 1 : 0)) ? "#ff8471" : "#43ede2";
          const cave = t.ids[side] ? human(t.ids[side]) : bots[i]?.rig;
          if (!cave || !cave.root.visible) continue;
          left = top = Infinity; right = -Infinity; head(cave.visualHead || cave.parts.head, project);
          if (!Number.isFinite(top)) continue;
          const x = Math.round((left + right) / 2), y = Math.round(top) - 34;
          ctx.strokeText(score, x, y); ctx.fillText(score, x, y);
        }
      }
      ctx.restore();
    };
    return { update, draw, restore,
      liveGeometry(set) { for (const b of bots) if (b) b.rig.liveGeometry(set); },
      dispose() { restore(); for (const deck of decks) removeChild(root, deck); for (const b of bots) if (b) b.rig.dispose(); bots.fill(null); poses.fill(null); }
    };
  };
  BL.hockeyPlayers = { create };
})();
