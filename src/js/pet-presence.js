// A trip changes where the selected pet is drawn, never the selection. The Room delivers
// a separate, occupant-only bedroom view. Only live changes play the existing glyphs.
(() => {
  "use strict";
  const BL = window.BL, { removeChild } = BL.scene;
  let player = null, pool = null, count = 0, home = null, guest = null, pets = null, installed = null, changed = false;
  const slots = Array.from({ length: 20 }, () => ({ time: 0 }));
  const beam = (pet, incoming) => {
    const node = pet.node;
    if (!node?.visible || count >= slots.length) return;
    const at = node.position, slot = slots[count++];
    slot.x = at.x; slot.y = pet.feet; slot.z = at.z; slot.yaw = node.rotation.y;
    slot.time = 0; slot.incoming = incoming;
  };
  const step = (root, dt, current) => {
    player = current;
    if (guest?.pet && dt > 0 && !guest.pet.node.sightHidden) pets.update(guest, dt, false);
    if (!count) return;
    if (!pool) pool = BL.sleepBeam.create({ root, capacity: slots.length });
    for (let i = count - 1; i >= 0; i--) {
      const s = slots[i];
      s.time += dt;
      if (s.time >= .55) {
        pool.hide(--count);
        slots[i] = slots[count]; slots[count] = s;
      } else pool.show(i, s.x, s.y, s.z, s.yaw, s.time / .55, s.incoming, null);
    }
  };
  const apply = (cave, value, prior, away = value?.trip > 0) => {
    const pet = cave.pet;
    const live = prior && value?.move && value.move === value.trip && prior.trip !== value.trip
      && !cave.ghostTrack && !cave.nonInteractive;
    cave.petAway = away;
    if (!pet) return;
    if (away) {
      if (live) beam(pet, false);
      pet.stopControl?.();
      pet.node.visible = pet.warm = pet.arriving = false;
      pet.mode = 0; pet.yaw = NaN;
      if (pet.ride) { pet.ride.kind = 0; pet.node.quaternion = null; pet.node.cameraHidden = false; }
    } else if (live) {
      // The HTTP acknowledgement can beat the matching private Room message.
      if (home && home.character.toLowerCase() === cave.traits.name.toLowerCase() && -value.trip > home.trip) {
        if (guest?.pet) beam(guest.pet, false);
        reset();
      }
      pet.warm = false; pet.arriving = true;
    }
  };
  const arrive = pet => {
    if (!pet.node.visible || !pet.warm) return;
    pet.arriving = false;
    beam(pet, true);
  };

  const drop = () => {
    const n = guest?.pet?.node;
    if (n?.parent) removeChild(n.parent, n);
    guest = pets = installed = null;
  };
  const receive = msg => {
    const next = msg.home;
    if (next && (typeof next.owner !== "string" || typeof next.character !== "string"
      || !Number.isSafeInteger(next.trip) || next.trip <= 0 || !Number.isSafeInteger(next.revision) || next.revision < next.trip)) return;
    if (next && home?.owner === next.owner && home.revision >= next.revision) return;
    if (!next && msg.move < 0 && guest?.pet) beam(guest.pet, false);
    drop();
    changed = !!next && next.trip === msg.move && home?.trip !== next.trip;
    home = next;
  };
  // A pet sent home uses the same spot as a follower. Only the pet enters the scene graph.
  // A new layout at the same door can move the spot, so follow the installed site.
  const visit = (root, site, visible) => {
    if (!home || !site || site.expiresAt || site.daysAway || site.owner !== home.owner) {
      if (guest) drop();
      return;
    }
    if (guest?.pet) {
      guest.pet.node.sightHidden = !visible;
      guest.pet.node.visible = visible;
    }
    const r = site.room;
    if (installed !== site) {
      drop();
      const name = BL.characters.get(home.character)?.handle;
      if (!name) return;
      const body = BL.models.caveman(BL.contributors.traitsFor(name));
      BL.crew.preparePresentation(body);
      body.baseY = body.root.position.y;
      BL.characterWardrobe.apply(body, BL.characterWardrobe.compose(body, home.pet ? { pet: home.pet } : null, BL.characterLive?.pet?.(body.traits.baked)));
      installed = site; guest = body;
      if (!body.parts.dog) return;
      // Keep the same pet while artwork loads or is withdrawn. Only a
      // following pet watches visitors with its owner.
      const centre = { x: r.x, y: r.floor, z: r.z, yaw: -r.angle, sit: true };
      const petRug = cave => site.group?.petRug?.(cave) || centre;
      pets = BL.crew.createPets({ groundAt: () => r.floor, petRug, rugVisitor: () => null }, root);
      pets.attach(body);
      const pet = body.pet;
      body.root.visible = true;
      body.root.position.x = r.x; body.root.position.z = r.z;
      body.root.position.y = r.floor + body.baseY;
      body.root.rotation.y = -r.angle;
      pets.update(body, 1 / 60, false);
      pet.node.sightHidden = !visible;
      pet.node.visible = visible;
      if (changed) beam(pet, true);
      changed = false;
    }
  };
  const reset = () => { receive({ home: null }); };
  const leave = () => {
    reset(); player = null;
    pool?.dispose(); pool = null; count = 0;
  };
  BL.net.subscribe(net => { if (!net.me || !net.equipment || net.room !== "live") reset(); });
  BL.characterLive?.subscribe(name => { if (home && name.toLowerCase() === home.character.toLowerCase()) drop(); });
  BL.petPresence = { get player() { return player; }, get home() { return home; }, step, apply, arrive, visit, receive, reset, leave };
})();
