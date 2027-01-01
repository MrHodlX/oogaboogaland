// P drives a companion alone or carries its owner. Both jump or jet together.
// The pet and rider share an orbit or the pet's eyes. In combat the pilot
// keeps the aiming camera and uses the same eye position at full zoom.
(() => {
  "use strict";
  const BL = window.BL, { clamp, lerp } = BL.math;
  const angle = a => Math.atan2(Math.sin(a), Math.cos(a));
  const smooth = t => { t = clamp(t, 0, 1); return t*t*(3-2*t); };
  const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  const DECK_SLACK = 0.6;
  // Both flanks first, then short and longer steps along them on foot.
  const DISMOUNT = [0, -.6, .6, -1.2, 1.2];
  let driven = null;
  const sample = visual => driven && driven.visualData === visual ? driven.pet?.drive : null;
  const available = (c, ride = false, flight = false) => c?.pet?.warm && c.pet.node.visible && !c.pet.wrapping
    && (flight || c.pet.solo?.flight || (ride && c.jet && c.hop > 0 ? c.pet.mode === 1 || c.pet.mode === 2
      : !c.pet.mode && (c.pet.mount || !c.hop && !c.hopV))) && !c.camp?.seat && !c.grabbedBy && !c.ladder?.plane && !c.health?.stunned && !c.health?.ko;
  // The baked seat is measured from the pet's foot plane in model units. Check the worn size too.
  const rideable = (pet, scale = 1) => {
    const n = pet.node, seat = pet.saddle, sy = n.scale.y * scale, sz = n.scale.z * scale;
    return !!seat && !pet.ride && n.petSize !== "small" && pet.runLength * sz >= .5
      && Number.isFinite(seat.y) && seat.y * sy >= .5 && seat.y * sy <= 1.6
      && Number.isFinite(seat.z) && Math.abs(seat.z * sz) <= .6;
  };
  const mount = c => {
    const pet = c.pet, p = c.root.position, dx = p.x - pet.x, dz = p.z - pet.z;
    const y = p.y - c.baseY, h = c.traits.height;
    if (pet.hold || pet.keeping || Math.hypot(dx, dz) > 3 || Math.abs(y - pet.feet) > .45) return null;
    const clearance = c.bodyHeight + Math.max(0, pet.lift + pet.saddle.y * pet.node.scale.y + .14*h) + .09;
    const rise = c.hop || 0, floor = pet.ridePath(c, p.x, p.z, y - rise, pet.x, pet.z,
      clearance + .3*h + Math.max(0, pet.feet - y), rise || null);
    if (!Number.isFinite(floor) || !rise && Math.abs(floor - pet.feet) > .05) return null;
    // Keep the follower's visual height while handing its support to the rider's jump.
    const gap = rise ? pet.feet - y : 0;
    if (rise) { pet.mode = 0; pet.feet = floor; }
    return { t: 0, off: false, gap, align: !!rise, dx: -dx, dz: -dz, x: p.x, z: p.z, y: y - rise, yaw: c.root.rotation.y, clearance, scale: pet.node.scale.y,
      side: dx * Math.cos(pet.heading) - dz * Math.sin(pet.heading) < 0 ? -1 : 1 };
  };
  const dismount = c => {
    const pet = c.pet, m = pet.mount;
    if (m.off) return true;
    if ((c.hop || c.hopV) && !c.jet) return false;
    // Reverse an unfinished hop along its own path. Once seated, try the original flank, then the other.
    if (m.t === 1) {
      const s = Math.sin(pet.heading), co = Math.cos(pet.heading);
      const gap = pet.reach + c.bodyRadius + .18, seat = pet.saddle.z * pet.node.scale.z;
      const flank = c.hop ? (pet.side < 0 ? -1 : 1) : m.side;
      // A post and the edge of a hammock can block both flanks. After
      // turning, the same opening can lie ahead of or behind the saddle.
      for (let i = 0; i < (c.hop ? 2 : DISMOUNT.length * 2); i++) {
        const side = i & 1 ? -flank : flank, along = seat + DISMOUNT[i >> 1] * gap;
        const x = pet.x + side * gap * co + along * s, z = pet.z - side * gap * s + along * co;
        const y = pet.ridePath(c, pet.x, pet.z, pet.feet, x, z, m.clearance + .3*c.traits.height, c.hop || null);
        if (!Number.isFinite(y) || !c.hop && Math.abs(pet.feet - y) > .45) continue;
        m.gap = 0; m.align = !!c.hop; m.yaw = pet.heading; m.side = side;
        m.dx = x - pet.x; m.dz = z - pet.z;
        m.x = m.align ? pet.x : x; m.z = m.align ? pet.z : z; m.y = m.align ? pet.feet : y;
        m.off = true;
        return true;
      }
      return false;
    }
    m.off = true;
    return true;
  };
  const create = (camera, onControl) => {
    let owner, pet, near, up, ortho, third = false;
    const stop = () => {
      if (!pet) return;
      BL.scene.hideFromCamera(pet.node, camera, false);
      if (pet.mount) {
        if (owner.hop) {
          pet.feet = pet.drive[1]; pet.mode = 2; pet.fall = Math.min(0, owner.hopV);
        }
        owner.root.poseOffset = null;
        pet.mount = null;
      }
      if (pet.solo?.hop) {
        pet.feet += pet.solo.hop; pet.fall = Math.min(0, pet.solo.hopV); pet.mode = 2;
      }
      if (pet.solo) {
        owner.parts.head.rotation.x = 0;
        if (pet.solo.flight && owner.jet) owner.jet.thrust = false;
      }
      pet.stopControl = pet.solo = pet.drive = null;
      pet.node.rotation.x = pet.restPitch;
      camera.near = near; camera.up = up; camera.orthoMix = ortho;
      if (driven === owner) driven = null;
      owner = pet = null; third = false;
      onControl?.(false);
    };
    const start = (c, thirdPerson, ride = false) => {
      const flight = !ride && c?.jet && c.hop > 0 && !c.jetRecovering && c.jetFuel > 0 && c.pet
        && !rideable(c.pet) && !c.pet.python && !c.pet.hold && !c.pet.keeping;
      if (!available(c, ride, flight)) return false;
      const m = ride && rideable(c.pet) ? mount(c) : null;
      if (ride && !m) return false;
      let floor = 0, rise = 0;
      if (flight) {
        const p = c.pet, at = p.node.position, feet = at.y - c.baseY - p.lift;
        floor = p.floorAt(at.x, at.z, feet);
        if (!Number.isFinite(floor) || floor < -100 || floor > feet + .01) return false;
        rise = Math.max(0, feet - floor);
        p.x = at.x; p.z = at.z; p.feet = floor; p.mode = 0;
        p.heading = c.root.rotation.y;
        if (p.ride) { p.ride.kind = 0; p.node.cameraHidden = false; }
        c.hopV = 0;
      }
      owner = driven = c;
      pet = c.pet;
      near = camera.near; up = camera.up; ortho = camera.orthoMix;
      pet.stopControl = stop;
      pet.mount = m;
      pet.solo = m ? null : { flight, pitch: c.parts.head.rotation.x, hop: rise, hopV: 0, jumps: 0, clearance: Math.max(.5, pet.lift + pet.eye.y * pet.node.scale.y) };
      third = ride || !!thirdPerson;
      if (!third) BL.scene.hideFromCamera(pet.node, camera, true);
      pet.drive = new Float64Array([pet.x, pet.feet, pet.z, angle(pet.heading), 0]);
      pet.speed = 0;
      onControl?.(true);
      return true;
    };
    const turn = (yaw, pitch) => {
      const p = pet.drive;
      p[3] = angle(p[3] + yaw);
      p[4] = clamp(p[4] + pitch, -1.25, 1.25);
    };
    const valid = c => owner === c && pet === c.pet && available(c)
      && (!pet.mount || rideable(pet) && pet.mount.scale === pet.node.scale.y && !pet.hold && !(pet.mount.off && pet.mount.t === 0));
    // `facing` is the third-person camera's forward yaw; first person walks along the pet's own heading.
    const input = (c, axes, dt, facing, aiming = false, x = axes.x, y = axes.y) => {
      if (!pet) return false;
      if (!valid(c)) { stop(); return false; }
      if (!third && !aiming) turn(axes.yaw * 2.7 * dt, -axes.pitch * 1.9 * dt);
      const p = pet.drive, f = third || aiming ? facing : p[3], s = Math.sin(f), co = Math.cos(f);
      const walk = BL.pilot.WALK;
      const flying = (pet.mount || pet.solo?.flight) && c.jet && !c.jetRecovering && c.jetFuel > 0 && (axes.up > 0 || c.hop > .05);
      const speed = flying ? BL.crew.JET_SPEED : walk.speed * (axes.sprint ? walk.run : 1);
      const step = speed * dt / Math.max(1, Math.hypot(x, y));
      const dx = step * (y * s - x * co), dz = step * (y * co + x * s);
      p[0] = pet.x + dx;
      p[2] = pet.z + dz;
      if (aiming && !third) p[3] = angle(facing);
      else if (third && (aiming || dx || dz)) {
        const target = aiming ? facing : Math.atan2(dx, dz);
        p[3] = angle(p[3] + angle(target - p[3]) * (1 - Math.exp(-12 * dt)));
      }
      return true;
    };
    const eyePosition = pos => {
      const node = pet.node, eye = pet.eye, s = Math.sin(pet.heading), co = Math.cos(pet.heading);
      const x = eye.x * node.scale.x, z = eye.z * node.scale.z;
      pos.x = node.position.x + x * co + z * s;
      pos.y = node.position.y + eye.y * node.scale.y;
      pos.z = node.position.z - x * s + z * co;
    };
    // First person places the camera; third person writes the orbit's centre, the pet at eye height, into `out`.
    const view = (c, out) => {
      if (!pet) return false;
      if (!valid(c)) { stop(); return false; }
      const node = pet.node, eye = pet.eye, a = pet.drive, pos = camera.position;
      const s = Math.sin(a[3]), co = Math.cos(a[3]), cp = Math.cos(a[4]);
      camera.near = third ? near : .025; camera.up = null; camera.orthoMix = 0;
      if (third) {
        if (pet.mount) {
          const p = c.root.position, offset = pet.rider;
          out.x = p.x + offset.x; out.y = p.y + offset.y + c.traits.height * .35; out.z = p.z + offset.z;
          return true;
        }
        out.x = node.position.x; out.y = node.position.y + eye.y * node.scale.y; out.z = node.position.z;
        return true;
      }
      eyePosition(pos);
      camera.target.x = pos.x + cp * s;
      camera.target.y = pos.y + Math.sin(a[4]);
      camera.target.z = pos.z + cp * co;
      return true;
    };
    // Zoom moves between the pet's eyes and the orbit. Into the eyes it looks along the pet's heading.
    const setThird = on => {
      if (!pet || third === on || !on && pet.mount && (pet.mount.off || pet.mount.t < 1)) return false;
      third = on;
      BL.scene.hideFromCamera(pet.node, camera, !on);
      pet.drive[4] = 0;
      return true;
    };
    const getOff = () => {
      if (valid(owner)) return dismount(owner);
      stop();
      return true;
    };
    return { start, stop, turn, view, input, setThird, eyePosition, dismount: getOff,
      get mounted() { return !!pet?.mount; }, get active() { return !!pet; }, get third() { return third; } };
  };

  // Spare visual gait codes carry the side and progress. The pet pose itself stays compatible.
  const gait = m => (m.side < 0 ? 1400 : 1600) + Math.round(m.t * 100);
  const rider = (c, t, side) => {
    const pet = c.pet, n = pet.node, root = c.root, p = root.position, h = c.traits.height;
    const offset = pet.rider, seat = pet.saddle, z = seat.z * n.scale.z;
    const cross = smooth((t - .16) / .7), sit = smooth((t - .48) / .5);
    const load = Math.sin(Math.PI * smooth(t / .34)), hop = Math.sin(Math.PI * smooth((t - .14) / .82));
    const swing = Math.sin(Math.PI * smooth((t - .28) / .62));
    const motion = calm?.matches ? 0 : 1;
    // Push off before crossing the spine. The far knee clears it first, then both knees settle.
    offset.x = (n.position.x + z * Math.sin(pet.heading) - pet.x) * cross;
    offset.z = (n.position.z + z * Math.cos(pet.heading) - pet.z) * cross;
    offset.y = (n.position.y + seat.y*n.scale.y + .13*h - p.y) * cross
      + (.29*hop - .055*load) * h * motion;
    root.poseOffset = offset;
    const sway = pet.reptile ? pet.reptile.motion * Math.cos(pet.reptile.phase * 2 * Math.PI) : 0;
    BL.crew.poseRider(c, cross, sit, side, swing * motion, load * motion, sway * motion);
  };
  const carry = (c, dt) => {
    const pet = c.pet, m = pet.mount, root = c.root, p = root.position;
    const next = clamp(m.t + dt * (m.off ? -1 / .78 : 1 / .92), 0, 1);
    // In flight the pilot stays on course. The pet moves under the pilot
    // (or back to the free flank) along the checked segment.
    if (m.align && next !== m.t) {
      const left = 1 - smooth(next);
      const x = m.x + m.dx * left, z = m.z + m.dz * left;
      const floor = pet.ridePath(c, pet.x, pet.z, pet.feet, x, z, m.clearance + .3*c.traits.height,
        c.hop ? p.y - c.baseY - pet.feet : null);
      if (!Number.isFinite(floor)) { m.off = !m.off; return; }
      pet.drive[0] = pet.node.position.x = pet.x = x;
      pet.drive[2] = pet.node.position.z = pet.z = z;
      pet.feet = floor;
    }
    m.t = next;
    const k = m.align && m.t < 1 ? 0 : smooth((m.t - .08) / .8);
    p.x = lerp(m.x, pet.x, k); p.z = lerp(m.z, pet.z, k);
    if (c.hop) {
      // The crew already integrated the vertical step. Only rebase it on the new support.
      c.hop = Math.max(0, p.y - c.baseY - pet.floorAt(p.x, p.z, p.y - c.baseY));
    } else p.y = c.baseY + lerp(m.y, pet.feet, k);
    if (m.t === 1) m.align = false;
    root.rotation.y = m.yaw + angle(pet.heading - m.yaw) * smooth(m.t / .72);
    rider(c, m.t, m.side);
    pet.ownX = p.x; pet.ownY = p.y; pet.ownZ = p.z;
    pet.yaw = root.rotation.y;
  };
  const remoteRider = (c, visual, mix) => {
    const code = visual?.[17];
    const pet = c.pet, t = code >= 1600 ? code - 1600 : code - 1400;
    pet.remoteFlight = !!pet.remote && code === 1300;
    pet.remoteRide = !!pet.remote && t >= 0 && t <= 100 && rideable(pet);
    pet.remoteAir = (pet.remoteRide || pet.remoteFlight) && visual[22] === 100;
    if (!pet.remoteRide) { c.root.poseOffset = null; return; }
    pet.remoteMix = pet.warm ? mix : 1;
    pet.remoteMount = c.root.poseOffset !== pet.rider ? t / 100 : lerp(pet.remoteMount, t / 100, mix);
    pet.remoteSide = code >= 1600 ? 1 : -1;
  };

  // Body yaw and head pitch already travel with the owner. Hold yaw inside
  // the overhead cone, where a tiny horizontal step can reverse the bearing.
  const watchPet = (c, pet, dt) => {
    const root = c.root, head = c.parts.head, at = pet.node.position, p = root.position;
    const dx = at.x - p.x, dz = at.z - p.z, distance = Math.hypot(dx, dz);
    const dy = at.y + pet.eye.y * pet.node.scale.y - (p.y - c.baseY + c.headOffset * .95 + (c.viewLift || 0));
    const turn = smooth((distance - .12) / .32);
    root.rotation.y += angle(Math.atan2(dx, dz) - root.rotation.y) * turn * (1 - Math.exp(-7 * dt));
    const pitch = clamp(-Math.atan2(dy, Math.max(.12, distance)), -.8, .65);
    head.rotation.x = pet.solo.pitch = lerp(pet.solo.pitch, pitch, 1 - Math.exp(-10 * dt));
    head.rotation.y = 0;
  };

  // Translate the whole crossing with the live stride. Both endpoints and
  // the path between them have to fit before either endpoint can advance.
  const crossStep = (c, pet, m, dx, dz, floor, height) => {
    const x = m.x + dx, z = m.z + dz, rise = c.hop ? c.root.position.y - c.baseY - m.y : 0;
    const y = pet.ridePath(c, m.x, m.z, m.y, x, z, height, rise);
    if (!Number.isFinite(y) || !rise && (Math.abs(y - floor) > .45 || m.y - y > BL.pilot.WALK.step)) return false;
    if (!Number.isFinite(pet.ridePath(c, x, z, y, pet.x + dx, pet.z + dz, height, rise ? m.y + rise - y : null))) return false;
    m.x = x; m.z = z; m.y = y;
    if (m.off) m.yaw = pet.drive[3];
    return true;
  };

  // Both copies walk through the same posing code. Only the driver's inputs
  // are checked against terrain; peers interpolate the accepted coordinates.
  const update = (cave, dt, ceilingAt) => {
    const p = cave.pet, node = p.node, a = p.drive || p.remote;
    const dx = a[0] - p.x, dz = a[2] - p.z, distance = Math.hypot(dx, dz);
    let moved = 0;
    if (p.drive) {
      // The room's bounds on a position, taken from the middle of the area its Ooga is in (net.js `sendPose`).
      const o = BL.zoneMap.offsetOf(BL.net.state.zone);
      const jump = p.solo || cave, m = p.mount, crossing = m && (m.t < 1 || m.off);
      const clearance = (m || p.solo).clearance + (crossing ? .3 * cave.traits.height : 0);
      if (p.solo && (jump.hop || jump.hopV || jump.flight && cave.jet?.thrust)) {
        jump.hopV -= BL.pilot.WALK.gravity * dt;
        if (jump.flight && cave.jet?.thrust) jump.hopV = Math.min(BL.crew.JET_RISE, jump.hopV + BL.crew.JET_ACCEL * dt);
        jump.hop = Math.max(0, jump.hop + jump.hopV * dt);
        if (ceilingAt) {
          const limit = Math.max(0, ceilingAt(p.x, p.z, p.feet + jump.hop, cave) - p.feet - clearance);
          if (jump.hop > limit) { jump.hop = limit; jump.hopV = 0; }
        }
        if (!jump.hop) jump.jumps = jump.hopV = 0;
      }
      const rise = m && cave.hop ? cave.root.position.y - cave.baseY - p.feet : jump.hop || 0;
      const floor = distance ? p.ridePath(cave, p.x, p.z, p.feet, a[0], a[2], clearance, rise) : p.feet;
      if (distance && Number.isFinite(floor) && Math.abs(a[0] - o.x) <= 360 && Math.abs(a[2] - o.z) <= 360
        && floor >= -130 && floor <= 100
        && (!crossing || crossStep(cave, p, m, dx, dz, floor, clearance))) {
        // A raised rim changes the support height, never the jump arc.
        if (rise || p.feet - floor > BL.pilot.WALK.step) {
          jump.hop = Math.max(0, p.feet + rise - floor);
          if (p.solo && !rise) jump.jumps = 1;
        }
        p.x = a[0]; p.z = a[2]; p.feet = floor; moved = distance;
      }
      a[0] = p.x; a[1] = p.feet; a[2] = p.z;
      p.heading = a[3];
    } else {
      // Aboard a moving ship its sampled place slides over the deck it is carried with: it walks only past that slack.
      const mix = p.remoteRide ? p.remoteMix : (!p.warm || distance > 4 ? 1 : 1 - Math.exp(-18 * dt)) * (p.deck && distance < 4 ? Math.max(0, 1 - DECK_SLACK / (distance || 1)) : 1);
      p.x += dx * mix; p.z += dz * mix; p.feet += (a[1] - p.feet) * (p.deck ? 1 - Math.exp(-18 * dt) : mix);
      p.heading += angle(a[3] - p.heading) * (p.deck ? 1 - Math.exp(-18 * dt) : mix);
      moved = distance * mix;
    }
    p.mode = 0; p.warm = true; p.speed = dt > 0 ? moved / dt : 0;
    // The rider owns the tank, thrust and altitude. Both copies draw its burn.
    const flight = p.solo?.flight || p.remoteFlight;
    p.pack.visible = !!(p.mount || p.remoteRide || flight) && !!cave.jet;
    p.flame.visible = p.pack.visible && cave.jet.power > (flight ? 1 : 0);
    if (p.flame.visible) p.flame.scale.y = cave.jet.flame.scale.y;
    node.quaternion = null;
    node.position.x = p.x; node.position.y = cave.baseY + p.feet + p.lift; node.position.z = p.z;
    node.rotation.x = p.restPitch - (p.python || p.mount || p.remoteRide ? 0 : a[4] * .2);
    node.rotation.y = p.heading; node.rotation.z = 0;
    // Air travel is not a stride. Let go of planted feet before posing the legs,
    // so a turn in flight cannot pull the reptile's knees back to the ground.
    const lifted = p.drive ? (p.solo || cave).hop > 0 : p.remoteAir;
    if (p.pack.visible && (lifted || p.flame.visible)) {
      if (p.reptile) BL.reptileGait.release(p.reptile);
      if (node.legs) {
        const gait = BL.crew.QUAD_GAIT;
        p.wag += dt;
        BL.crew.poseQuadruped(node, gait.flyFront, gait.flyHind, 0, .2 * Math.sin(p.wag * 7), 0);
      }
    } else if (p.reptile && dt > 0) {
      p.course = moved ? Math.atan2(dx, dz) : p.heading;
      const walk = BL.pilot.WALK;
      p.runMix += (clamp((p.speed / walk.speed - 1) / (walk.run - 1), 0, 1) - p.runMix) * Math.min(1, dt * 9);
      p.down = p.sit = 0;
      BL.reptileGait.pose(cave, moved, dt);
    } else if (node.legs && !p.reptile) {
      const gait = BL.crew.QUAD_GAIT;
      p.step += moved * gait.stride;
      p.wag += dt;
      BL.crew.poseQuadruped(node, 0, 0, Math.sin(p.step) * gait.swing * Math.min(1, p.speed / gait.pace), .2 * Math.sin(p.wag * 7), 0);
    }
    if (p.drive) {
      // Share airborne feet while keeping support for the next ground query.
      const rise = p.mount && cave.hop ? cave.root.position.y - cave.baseY - p.feet
        + p.mount.gap * (1 - smooth(p.mount.t)) : (p.solo || cave).hop || 0;
      node.position.y += rise;
      a[1] += rise;
      if (p.mount) carry(cave, dt);
      else watchPet(cave, p, dt);
    } else if (p.remoteRide) rider(cave, p.remoteMount, p.remoteSide);
  };
  BL.petControl = { create, update, sample, rideable, gait, remoteRider };
})();
