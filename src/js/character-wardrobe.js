// What an Ooga wears besides its hat (equipment-wardrobe.js), put on one body: the visitor's driven Ooga or another
// player's. Its character is built again with the worn pieces
// as data (models.js `templateFor`, keyed by what is worn; the character's own hooks run as ever, and nobody else's),
// and each of the body's nodes takes the geometry of the same node in that build, so its nodes, poses, gear, controls
// and companions keep their identities. A mask is a node of its own on the head, as a hat is (character-equipment.js),
// whose hat is lifted off while the body or the mask changes and put back on it. Unsupported pieces (a head of the
// character's own, a body it models itself) leave that part alone.
(() => {
  "use strict";
  const BL = window.BL, W = BL.equipmentWardrobe, { createNode, addChild, removeChild } = BL.scene;
  const worn = new WeakMap(), maps = new WeakMap(), weapons = new Map(), masks = new Map(), CACHE_MAX = 64;
  const own = (cave) => cave?.traits?.dress || {};
  const stockHead = (dress) => !(dress.model || dress.skull || dress.hat || dress.crown || dress.eyes || dress.mark || dress.refine);
  // A character that models its own body wears a body and a height only once its model has been seen in every build,
  // shape and height: built while `heroBody.dressed` gives its trunk and builder the build worn, so it follows it.
  // Whether this body can wear a slot's pieces: head pieces only on the stock head, a beard and a mouth only on the
  // regular build's face, a mask on any head the character did not shape itself, body pieces on a body it does not model.
  // `slim` is the build the body is (or is about to be) drawn in, a worn body's or its own.
  const supports = (cave, id, slim = cave?.template?.traits.slim) => {
    const slot = W.SLOT.get(id), dress = own(cave);
    if (!slot || id === "hat" || !cave?.template || !cave.parts?.head) return false;
    if (id === "pet") return true;
    // A baked character (character-baked.js) made from code this page does not have can be built no other way, so it
    // can choose a companion, size it, and wear a mask on a head it did not shape itself.
    if (cave.template.baked && !BL.characterBaked.reproducible(cave.traits)) return id === "mask" && !(dress.model || dress.skull);
    if (id === "body" || id === "height") {
      const owner = BL.characters.ownerOf(cave.traits.name);
      return !dress.model || !!BL.characterFits.get(owner)?.reviewedBody;
    }
    // An Ooga's own colours, where its file does not paint its body itself; eyes only where it draws none of its own.
    if (id === "skin" || id === "hairColor") return !dress.model;
    if (id === "eyeColor") return !dress.model && !dress.eyes;
    if (id === "mask") return !(dress.model || dress.skull);
    if (slot.place === "head") return stockHead(dress) && (id !== "beard" && id !== "mouth" || !slim);
    if (slot.place === "body") return !dress.model;
    return !cave.traits.nunchaku;
  };
  const bounded = (map, key, make) => {
    let value = map.get(key);
    if (!value) {
      if (map.size >= CACHE_MAX) map.delete(map.keys().next().value);
      map.set(key, value = make());
    }
    return value;
  };
  const meshOf = (g, s) => {
    const geo = BL.models.geometry();
    for (let i = 0; i < g.verts.length; i++) geo.verts.push(g.verts[i] * s);
    for (const f of g.faces) geo.faces.push({ i: f.i.slice(), color: f.color.slice(), emissive: f.emissive });
    if (g.slingTurn !== undefined) geo.slingTurn = g.slingTurn;
    if (g.slingHiltUp) geo.slingHiltUp = true;
    return BL.models.characterGeometry(geo);
  };
  const EYES = Object.freeze({ eyeColor: undefined, eyeGlow: undefined, wideEyes: false, noPupils: false, eyeSize: undefined, eyeIn: undefined });
  const MOUTH = Object.freeze({ flatMouth: false, snout: false });
  // Preserve the owner's place in the generated height range when switching builds.
  // Authored heights and the player's height slider take priority.
  const originalHeight = (base, slim = base.slim) => {
    if (!base.stoneIdentity || slim === base.slim || BL.characters.get(base.name)?.look?.height) return base.height;
    return base.height + (slim ? -0.1 : 0.1);
  };
  // What a saved wardrobe means for this body: the build's `wardrobe` trait and its key, and the mask apart. Null while
  // a piece it wears is not on this page yet.
  const resolve = (cave, value) => {
    const head = {}, paint = [], keys = [], state = worn.get(cave), base = (state ? state.base : cave.template).traits;
    let weapon = null, axe, mask = null, body = null;
    // The body first: what it is drawn as decides what else fits (a female build's face has no beard).
    const bodyChoice = value && value.body && supports(cave, "body") ? value.body : null, bodyPiece = bodyChoice && W.content(bodyChoice.version);
    if (bodyChoice && !bodyPiece) return null;
    const slim = bodyPiece ? bodyPiece.build === "slim" : !!base.slim;
    // A chosen height builds everything at that height, the pieces too.
    const tall = value && value.height && supports(cave, "height") ? value.height.height : 0, h = tall ? tall / 100 : originalHeight(base, slim);
    for (const id of W.WORN) {
      const choice = value && value[id];
      if (!choice || !supports(cave, id, slim)) continue;
      if (id === "height") { keys.push("height:" + tall); body = { ...body, height: h }; continue; }
      if (id === "pet") continue;
      const piece = choice.item === "none" ? "none" : choice.item === "custom" ? { color: choice.color } : W.content(choice.version);
      if (!piece) return null;
      if (id === "mask") { mask = { piece, version: choice.version, size: choice.size || 100 }; continue; }
      if (id === "body") { keys.push("body:" + choice.version); body = { ...body, slim, bodyShape: piece.shape, height: h }; continue; }
      // The Ooga's own colours are its traits: the whole build is drawn from them.
      if (id === "skin" || id === "hairColor" || id === "eyeColor") {
        keys.push(id + ":" + piece.color);
        // An eye colour on the stock head is an iris (hero-body.js `head`); a block head's eyes take it whole.
        if (id === "eyeColor" && stockHead(own(cave))) head.iris = piece.color;
        else body = { ...body, [id === "skin" ? "skin" : id === "hairColor" ? "hair" : "eyeColor"]: piece.color };
        continue;
      }
      keys.push(id + ":" + (choice.version || "none"));
      const slot = W.SLOT.get(id);
      if (slot.place === "body") paint.push([id, piece]);
      else if (id === "weapon") {
        weapon = { default: bounded(weapons, choice.version + ":" + h, () => meshOf(piece.geometry, h)), rest: piece.rest, carry: piece.carry };
        axe = piece.axe;
      } else if (piece === "none") head[id] = "none";
      else if (id === "eyes") head.eyes = { ...EYES, ...piece.traits };
      else if (id === "mouth") head.mouth = { ...MOUTH, ...piece.traits };
      else if (id === "beard") head.beard = { color: W.hexRgb(piece.color) };
      else if (id === "hair") head.hair = { ...piece, color: W.hexRgb(piece.color) };
      else head[id] = piece;
    }
    // A chosen hair colour colours a worn hairstyle too, and a chosen eye colour worn eyes.
    if (body?.hair && head.hair && head.hair !== "none") head.hair = { ...head.hair, color: W.hexRgb(body.hair) };
    if (body?.eyeColor && head.eyes) head.eyes = { ...head.eyes, eyeColor: body.eyeColor };
    const traits = {};
    if (Object.keys(head).length) traits.head = head;
    if (paint.length) traits.paint = paint;
    if (weapon) traits.weapon = weapon;
    // The pet's size is its own, set on its node (`setPet`), so it builds nothing again.
    const species = value?.pet?.item === "none" ? "none" : value?.pet?.species || "";
    const pet = species === "none" ? -1 : value?.pet && (species || cave.template.parts.dog) ? value.pet.size : 0;
    return { key: keys.join(","), traits, body, axe, mask, maskKey: mask ? (mask.version || "none") + "@" + mask.size + "@" + h : "", pet, species };
  };
  // Each node of a build, by the node of the character's first build it was made beside: two builds of one character
  // have the same nodes in the same places. Null where they do not.
  const IDENTITY = null;
  const mapping = (base, other) => {
    if (base === other) return IDENTITY;
    // Live switches can make each target the next base. A strong base
    // reference here would keep the whole chain of earlier models alive.
    let targets = maps.get(base);
    const known = targets?.get(other);
    if (known) return known;
    const map = new Map();
    const painted = base.traits.stoneIdentity && other.traits.stoneIdentity && base.parts.shinR && !other.parts.shinR;
    const walk = (a, b) => {
      // Painted clothes use the original trunk. Only the sculpt's auxiliary
      // stride and hem nodes are absent, parked by oogaRig.refit below.
      if (painted && (a === base.parts.torso || a === base.parts.legR || a === base.parts.legL)) {
        map.set(a, b);
        if (a === base.parts.torso) map.set(a.children.find(n => n.fittedStone), b.children.find(n => n.fittedStone));
        return true;
      }
      if (a.children.length !== b.children.length) return false;
      map.set(a, b);
      for (let i = 0; i < a.children.length; i++) if (!walk(a.children[i], b.children[i])) return false;
      return true;
    };
    if (!walk(base.root, other.root)) return undefined;
    if (!targets) maps.set(base, targets = new WeakMap());
    targets.set(other, map);
    return map;
  };
  const at = (map, node) => map === IDENTITY ? node : map.get(node);
  // Compare templates, never a follower's temporary hiding or pose. Its
  // eye, clearance, riding state and authored visibility are set on attach.
  const samePetFit = (a, b) => {
    if (a.visible !== b.visible || a.cameraHidden !== b.cameraHidden || a.portraitHidden !== b.portraitHidden ||
        a.scale.x !== b.scale.x || a.scale.y !== b.scale.y || a.scale.z !== b.scale.z ||
        !!a.geometry !== !!b.geometry || a.children.length !== b.children.length) return false;
    if (a.geometry && a.geometry !== b.geometry) {
      const left = BL.scene.boundsOf(a.geometry), right = BL.scene.boundsOf(b.geometry);
      for (let i = 0; i < 3; i++) if (left.min[i] !== right.min[i] || left.max[i] !== right.max[i]) return false;
    }
    for (let i = 0; i < a.children.length; i++) if (!samePetFit(a.children[i], b.children[i])) return false;
    return true;
  };
  const swap = (cave, state, target, livePet = false) => {
    // A live revision changes the look, but the clone's nodes still
    // refer to the template they were first made from.
    const from = state.current, base = BL.characterLive?.baseOf?.(cave) || state.base;
    const mapFrom = mapping(base, from), mapTo = mapping(base, target);
    if (mapFrom === undefined || mapTo === undefined) return false;
    const dog = cave.parts.dog, nextDog = target.parts.dog;
    if (livePet) {
      // A revision may put its parts in other places of the same tree: the body is then built anew.
      const mapped = (node, next) => Array.isArray(node) ? Array.isArray(next) && node.length === next.length && node.every((n, i) => at(mapTo, n) === next[i]) : at(mapTo, node) === next;
      const keys = Object.keys(base.parts);
      if (mapTo && (keys.length !== Object.keys(target.parts).length || !keys.every((k) => target.parts[k] && mapped(base.parts[k], target.parts[k])))) return false;
      // The python's live sections are cut from its baked skin. Rebuild them with the published mesh.
      if (cave.pet && (cave.pet.python || nextDog?.skins?.neck)) return false;
      const mapsTo = (node, next) => node ? at(mapTo, BL.models.templateNode(node)) === next : !next;
      if (!mapsTo(dog, nextDog) || (dog && (!samePetFit(from.parts.dog, nextDog)
        || !!from.traits.petRidesHat !== !!target.traits.petRidesHat
        // An articulated reptile's eye also depends on its posed skull joints.
        || dog.reptile && dog.spine?.[2]
        || !!dog.reptile !== !!nextDog.reptile || !!dog.hop !== !!nextDog.hop || !mapsTo(dog.tail, nextDog.tail)
        || (dog.reptile && cave.pet && BL.reptileGait.sizeOf(dog, cave.traits) !== BL.reptileGait.sizeOf(nextDog, target.traits))
        || !!dog.spine !== !!nextDog.spine || dog.spine?.some((joint, i) => !mapsTo(joint, nextDog.spine[i]))
        || (dog.legs?.length || 0) !== (nextDog.legs?.length || 0)
        || dog.legs?.some((leg, i) => !mapsTo(leg, nextDog.legs[i]))))) return false;
    }
    const extended = cave.legDirection ? cave.legDirection > 0 : !!cave.legForm;
    if (cave.legForm || cave.legDirection) BL.appleLegs.set(cave, false);
    const closed = cave.parts.head.geometry === cave.headClosed;
    // A part where the old build left it (or turned it) goes where the new one puts it: a female build's arms and legs
    // stand closer in. One the crew has posed away keeps its pose, and the next pose reads the new build's measures.
    const resting = (v, w) => v.x === w.x && v.y === w.y && v.z === w.z;
    const follow = (v, w) => { v.x = w.x; v.y = w.y; v.z = w.z; };
    const visit = (node, petBranch = false) => {
      const petRoot = node === dog;
      // An outfit never changes the pet, whose size is its own slot. A new published revision visits it once,
      // separately: a walking pet is parented to the scene, not to the Ooga.
      if (petRoot && !petBranch) return;
      const source = BL.models.templateNode(node);
      if (source) {
        const a = at(mapFrom, source), b = at(mapTo, source);
        if (a && b && a !== b) {
          if (from.tint && node.geometry && node.geometry !== a.geometry && from.tint.get(a.geometry) === node.geometry)
            node.geometry = target.tint?.get(b.geometry) || b.geometry;
          // An attached NPC pet can still show a mesh from an older build. A published pet is authoritative for
          // its own authored nodes; the live pack and other scene children have no template mapping and stay put.
          else if (petBranch || node.geometry === a.geometry) node.geometry = b.geometry;
          // V2 can be mid-stride or seated when a new build moves its joints. Keep the
          // current pose and take its other meshes too, before the next gait change.
          if (!petBranch && a.skins && b.skins) {
            for (const pose of Object.keys(a.skins)) {
              if (node.geometry === a.skins[pose] && Object.hasOwn(b.skins, pose)) {
                node.geometry = b.skins[pose];
                break;
              }
            }
            node.skins = b.skins;
          }
          if (node !== cave.root) {
            if ((!petRoot || !cave.pet) && resting(node.position, a.position)) follow(node.position, b.position);
            if (resting(node.scale, a.scale)) follow(node.scale, b.scale);
            if (petBranch && !petRoot) {
              // The gait drives leg pitch and tail pitch/yaw. Keep those moving angles, but apply
              // the authored axes even when the rest of the rotation vector is no longer at rest.
              const walking = cave.pet && dog.legs, tail = walking && node === dog.tail;
              const leg = walking && dog.legs.includes(node);
              if (!tail && !leg) node.rotation.x = b.rotation.x;
              if (!tail && !cave.pet?.reptile?.tail.includes(node) && !dog.spine?.includes(node)) node.rotation.y = b.rotation.y;
              node.rotation.z = b.rotation.z;
            } else if (petRoot && cave.pet) {
              // The follower drives yaw/roll and a ride uses a quaternion. The model still owns its pitch.
              node.rotation.x = b.rotation.x;
            } else if (resting(node.rotation, a.rotation)) follow(node.rotation, b.rotation);
          }
        }
      }
      for (const child of node.children) visit(child, petBranch);
    };
    visit(cave.root);
    if (base.traits.stoneIdentity && base.parts.shinR && target.traits.stoneIdentity) BL.oogaRig.refit(cave.parts, target.parts);
    // While a place's weapon is in the hand (crew.js `setClub`), the character's own club is put by: the new build's goes
    // there, for when it comes back, and the weapon in the hand keeps its own hold.
    const own = cave.ownClub;
    if (own) {
      for (const node of cave.clubHung) visit(node);
      const source = BL.models.templateNode(cave.parts.club), a = source && at(mapFrom, source), b = source && at(mapTo, source);
      if (a && b && own.geometry === a.geometry) own.geometry = b.geometry;
      else if (a && b && from.tint && from.tint.get(a.geometry) === own.geometry) own.geometry = target.tint?.get(b.geometry) || b.geometry;
      own.rest = target.clubRest; own.carry = target.clubCarry;
    } else { cave.clubRest = target.clubRest; cave.clubCarry = target.clubCarry; }
    if (livePet && dog) {
      visit(dog, true);
      dog.packAt = nextDog.packAt ? { ...nextDog.packAt } : undefined;
    }
    const weaponChanged = from.skins.club.default !== target.skins.club.default;
    cave.headOpen = target.headOpen; cave.headClosed = target.headClosed;
    cave.parts.head.geometry = closed ? target.headClosed : target.headOpen;
    cave.template = target; cave.portraitHead = undefined;
    // A new height: the body stands on the same feet, and what reads its height (its eyes, its seat, its hat) reads
    // this one. The crew measures the rest again (crew.js `refreshBody`).
    // (or a build with longer legs: a male one's shins, models.js `SHIN`)
    if (target.traits.height !== from.traits.height || target.root.position.y !== from.root.position.y) {
      const lift = target.root.position.y - from.root.position.y;
      // Its own traits object: a first copy shares its build's, which must keep the character's own height.
      cave.traits = { ...cave.traits, height: target.traits.height }; cave.headOffset = target.headOffset; cave.hip = target.hip;
      cave.root.position.y += lift;
      if (Number.isFinite(cave.baseY)) cave.baseY += lift;
      // The pet stands on the ground, which its Ooga's hip is now `lift` further over (crew.js `attachPet`).
      if (cave.pet) cave.pet.lift -= lift;
      if (state.nativePet) state.nativePet.lift -= lift;
    }
    cave.tint = target.tint; cave.gunHeadBounds = target.gunHeadBounds;
    if (cave.skins.club.default === from.skins.club.default) cave.skins.club.default = target.skins.club.default;
    cave.modelled = target.modelled; cave.elbow = target.elbow; cave.back = target.back; cave.armScale = target.armScale; cave.fist = target.fist;
    // Where the crew puts the arms and head back after a pose (crew.js `sleepParts`): the new build's own places.
    const shownOf = (key) => { const node = cave.parts[key], source = node && BL.models.templateNode(node); return source ? at(mapTo, source) : null; };
    const rest = cave.sleepParts, armR = shownOf("armR"), armL = shownOf("armL"), head = shownOf("head");
    // The gait restores the resting arm angles on its next step. Leave
    // the current pose alone while a seat or grip is driving the arms.
    if (armR && armL) {
      cave.armRZ = armR.rotation.z; cave.armLZ = armL.rotation.z;
    }
    if (rest && armR && armL && head) {
      rest.armRX = armR.position.x; rest.armLX = armL.position.x;
      rest.headX = head.position.x; rest.headY = head.position.y; rest.headZ = head.position.z;
    }
    // What the character's own hooks hung on its club shows only on its own club (models.js hides it off a worn weapon).
    const club = cave.parts.club, clubSource = club && BL.models.templateNode(club), clubShown = clubSource && at(mapTo, clubSource), hung = cave.clubHung || club?.children;
    if (clubShown) for (let i = 0; i < hung.length; i++) hung[i].visible = clubShown.children[i].visible;
    if (weaponChanged) for (const key of ["club", "forearmR"]) {
      const node = cave.parts[key], source = node && BL.models.templateNode(node), shown = source && at(mapTo, source);
      if (!shown) continue;
      node.position.x = shown.position.x; node.position.y = shown.position.y; node.position.z = shown.position.z;
      node.rotation.x = shown.rotation.x; node.rotation.y = shown.rotation.y; node.rotation.z = shown.rotation.z;
    }
    if (livePet && cave.pet && nextDog) BL.crew?.refreshPet?.(cave, nextDog);
    // Reapply a held extension against the incoming profile, including an opt-out.
    if (livePet && target.traits.shell !== cave.traits.shell) cave.traits = { ...cave.traits, shell: target.traits.shell };
    if (extended && BL.crew.stretches(cave)) BL.appleLegs.set(cave, true);
    return true;
  };
  // The pet at `size` per cent of the size its file built it (0: that size), its lying-down drop with it.
  const setPet = (cave, state, size) => {
    const node = cave.parts.dog;
    if (!node) return;
    if (!state.petScale) state.petScale = { x: node.scale.x, y: node.scale.y, z: node.scale.z };
    const k = size ? size / 100 : 1;
    // Planted feet are stored in world space. Replant them at the new reach on the next pose.
    if (cave.pet?.reptile && node.scale.x !== state.petScale.x * k) BL.reptileGait.release(cave.pet.reptile);
    node.scale.x = state.petScale.x * k; node.scale.y = state.petScale.y * k; node.scale.z = state.petScale.z * k;
    if (cave.pet && node.legs) {
      cave.pet.drop = 0.75 * node.legs[0].position.y * node.scale.y;
      BL.crew.fitPetPack(cave.pet);
    }
  };
  // A native companion can already be following its owner in the scene. Keep that rig for Original.
  const setSpecies = (cave, state, species) => {
    if (species === state.species) return;
    if (!state.species) {
      setPet(cave, state, 0);
      state.nativeDog = cave.parts.dog;
      state.nativePet = cave.pet;
      state.nativeParent = cave.parts.dog?.parent;
    }
    cave.pet?.stopControl?.();
    if (cave.pet?.remoteRide) {
      cave.pet.remoteRide = false;
      cave.root.poseOffset = null;
    }
    const old = cave.parts.dog;
    if (old?.parent) removeChild(old.parent, old);
    state.petScale = null;
    state.species = species;
    if (species) {
      cave.pet = null;
      if (species === "none") { delete cave.parts.dog; return; }
      const node = cave.parts.dog = BL.reptilePets.create(species,cave);
      addChild(cave.root,node);
      cave.attachCompanion?.(cave);
    } else {
      cave.pet = state.nativePet;
      if (state.nativeDog) {
        cave.parts.dog = state.nativeDog;
        if (cave.pet) {
          cave.pet.warm = false;
          addChild(state.nativeParent, state.nativeDog);
        } else addChild(cave.root,state.nativeDog);
      } else delete cave.parts.dog;
      state.nativeParent = state.nativeDog = state.nativePet = null;
    }
  };
  const MASK_AT = [0, 2.5, 3];
  const maskNode = (mask, h) => {
    if (!mask || mask.piece === "none") return null;
    const q = mask.size / 100, u = h / 16, node = createNode({ position: { x: MASK_AT[0] * u * (1 - q), y: MASK_AT[1] * u * (1 - q), z: MASK_AT[2] * u * (1 - q) },
      scale: { x: h * q, y: h * q, z: h * q } }), meshes = bounded(masks, mask.version, () => mask.piece.nodes.map((n) => meshOf(n.geometry, 1)));
    mask.piece.nodes.forEach((n, i) => addChild(node, createNode({ position: { x: n.position[0], y: n.position[1], z: n.position[2] },
      rotation: { x: n.rotation[0], y: n.rotation[1], z: n.rotation[2] }, scale: { x: n.scale[0], y: n.scale[1], z: n.scale[2] }, geometry: meshes[i] })));
    return node;
  };
  const setMask = (cave, state, mask, node = null) => {
    const head = cave.parts.head, native = cave.parts.nativeHeadgear || [];
    if (state.mask) { removeChild(head, state.mask); state.mask = null; }
    if (mask && !state.nativeVisible) state.nativeVisible = native.map((node) => node.visible);
    if (state.nativeVisible) for (let i = 0; i < native.length; i++) native[i].visible = mask ? false : state.nativeVisible[i];
    if (!mask) state.nativeVisible = null;
    else if (node) addChild(head, state.mask = node);
    cave.equipmentMaskNode = state.mask;
  };
  // A baked revision made from this page's code of its character (character-baked.js `reproducible`) is that code wearing
  // `made.worn`: the look its owner keeps in their repository, the base any other wardrobe is worn from. Anything
  // else's base is its own look. `OWN` names the code's own look where the base wears something.
  const OWN = "own";
  const bakedWorn = (cave) => {
    const made = cave?.traits && BL.characterBaked.reproducible(cave.traits) ? cave.traits.baked.made : null;
    if (!made) return null;
    const out = {};
    for (const id of W.WORN) if (made.worn[id]) { try { out[id] = W.choice(id, made.worn[id]); } catch { /* not this page's piece */ } }
    return out;
  };
  // The key of the look a body was built in, or null while a piece of it is not on this page yet.
  const keyOfBase = (cave) => { const look = cave.template.baked ? bakedWorn(cave) : null; if (!look) return ""; const r = resolve(cave, look); return r ? r.key : null; };
  // The slots that go on over a body, saved with the account whoever publishes the Ooga; the rest are its look, which a
  // character published from its owner's repository keeps there (equipment.js `compose`, the studio's Save).
  const EQUIPPED = Object.freeze(["pet", "mask", "weapon"]);
  const split = (value, equipped) => {
    if (!value) return null;
    const out = {};
    for (const id of W.WORN) if (value[id] && EQUIPPED.includes(id) === equipped) out[id] = value[id];
    return Object.keys(out).length ? out : null;
  };
  // What a body of a published character wears: its repository's look under the account's equipment.
  const compose = (cave, value, pet = BL.characterLive?.pet?.(cave.traits.baked)) => {
    // Even when this page lacks the published design's source, its clothes
    // belong to that design. Only equipment carries over from the account.
    const worn = cave.traits.baked ? { ...bakedWorn(cave), ...split(value, true) } : value;
    if (!pet) return worn;
    const next = { ...worn };
    if (pet.item === "custom" && !pet.species && pet.size === 100) delete next.pet;
    else next.pet = pet;
    return Object.keys(next).length ? next : null;
  };
  // Dressing a reproducible bake rebuilds only the owner. The published
  // Original can have a different rig and colourway from the code's pet.
  // Keep its actual subtree in the fitting and the template-to-node map.
  const keepOriginal = (base, target) => {
    const dog = base.parts.dog;
    if (!base.baked || !dog) return target;
    const children = target.root.children.filter(n => n !== target.parts.dog);
    children.splice(base.root.children.indexOf(dog), 0, dog);
    let tint = target.tint;
    if (tint && base.tint) {
      tint = new Map(tint);
      const pairs = n => {
        const twin = base.tint.get(n.geometry);
        if (twin) tint.set(n.geometry, twin).set(twin, n.geometry);
        for (const child of n.children) pairs(child);
      };
      pairs(dog);
    }
    return { ...target, root: { ...target.root, children }, parts: { ...target.parts, dog }, tint };
  };
  // Dresses the body in a saved wardrobe (null: its own look). False while a piece is not on this page yet, or when the
  // body cannot be built again the same way (a likeness made otherwise), which leaves it as it was.
  const apply = (cave, value, fitting = null) => {
    if (!cave?.template) return value === null;
    let state = worn.get(cave);
    const r = resolve(cave, value), baseKey = state ? state.baseKey : keyOfBase(cave);
    if (!r || baseKey === null) return false;
    if (!state && r.key === baseKey && !r.maskKey && !r.pet) return true;
    if (state && state.key === r.key && state.maskKey === r.maskKey && state.pet === r.pet && state.species === r.species) return true;
    if (!state) worn.set(cave, state = { base: cave.template, current: cave.template, key: baseKey, baseKey, maskKey: "", mask: null, nativeVisible: null, axe: cave.traits.stoneAxe, pet: 0, species: "", petScale: null });
    let target = null;
    if (state.key !== r.key) {
      target = state.base;
      if (r.key !== state.baseKey) {
        // Only a detached Studio fitting supplies its own fresh traits.
        const fresh = fitting || (BL.contributors || BL.characters).traitsFor(cave.traits.name);
        // (A baked base was drawn wearing its repository's look, and is made again from the same code.)
        if (!state.base.baked && (fresh.height !== state.base.traits.height || !!fresh.slim !== !!state.base.traits.slim)) return false;
        target = BL.models.templateFor({ ...fresh, ...(r.body || null), wardrobe: r.traits, wardrobeKey: r.key || OWN, ...(r.axe === undefined ? null : { stoneAxe: r.axe }) }, !!fitting);
        target = keepOriginal(state.base, target);
      }
    }
    const template = target || cave.template, changeMask = target || state.maskKey !== r.maskKey;
    const mask = changeMask ? maskNode(r.mask, template.traits.height) : state.mask;
    if (changeMask && (mask || target && target !== state.base) &&
        BL.characterBaked.outfitProblem(template, cave.bareHead.call({ template }), { mask })) return false;
    // The hat is fitted to the head under it and to the headgear left showing, which a mask hides: it comes off while
    // either changes and goes back on once both have.
    const hat = target || state.maskKey !== r.maskKey ? BL.characterEquipment.detach(cave) : null;
    if (target) {
      const done = swap(cave, state, target);
      if (done) {
        state.current = target; state.key = r.key;
        cave.traits.stoneAxe = r.axe === undefined ? state.axe : r.axe;
      }
      if (!done) { if (hat) BL.characterEquipment.apply(cave, hat.selection, hat.size, true); return false; }
    }
    if (changeMask) { setMask(cave, state, r.mask, mask); state.maskKey = r.maskKey; }
    if (hat) BL.characterEquipment.apply(cave, hat.selection, hat.size, true);
    if (state.pet !== r.pet || state.species !== r.species) { setSpecies(cave,state,r.species); setPet(cave, state, r.pet); state.pet = r.pet; }
    BL.crew?.refreshBody(cave);
    return true;
  };
  const wearing = (cave) => { const state = worn.get(cave); return state && (state.key !== state.baseKey || state.maskKey || state.pet) ? state.key + "|" + state.maskKey + (state.pet ? "|pet@" + state.species + state.pet : "") : ""; };
  // A body rebuilt from a new revision of its character (character-live.js): `base` the template its nodes were cloned
  // from, false where the two builds differ in shape.
  const rebuild = (cave, base, target) => swap(cave, { base, current: cave.template }, target, true);
  // Back to the build the body was made in, all it wore taken off, and forgotten (a new revision is coming).
  const reset = (cave) => {
    const state = worn.get(cave);
    if (!state) return true;
    const hat = BL.characterEquipment?.detach(cave);
    if (state.current !== state.base && !swap(cave, state, state.base)) { if (hat) BL.characterEquipment.apply(cave, hat.selection, hat.size, true); return false; }
    cave.template = state.base; cave.traits.stoneAxe = state.axe;
    setMask(cave, state, null); setSpecies(cave,state,""); setPet(cave, state, 0);
    worn.delete(cave);
    if (hat) BL.characterEquipment.apply(cave, hat.selection, hat.size, true);
    return true;
  };
  // The Ooga wearing `look` as a baked revision for its owner's repository (the studio's Save): built from this page's
  // code of it, so only a character this page has the code of. Null while a piece is not on this page yet.
  const bake = (cave, look) => {
    const fresh = (BL.contributors || BL.characters).traitsFor(cave.traits.name), character = BL.characters.get(cave.traits.name);
    if (!character?.source) throw new Error("This Ooga is not built from code this page has");
    const r = resolve(cave, split(look, false));
    if (!r) return null;
    // Repository bakes use the portable wardrobe body. The live sculpt's
    // cloth, articulated arms and glass are runtime effects outside that format.
    const traits = { ...fresh, baked: undefined, stoneIdentity: null, ...(r.body || null), wardrobe: r.traits, wardrobeKey: r.key || undefined, ...(r.axe === undefined ? null : { stoneAxe: r.axe }) };
    const body = BL.models.caveman(traits);
    return BL.characterBaked.bake(body.template, body.bareHead(), character, split(look, false) || {});
  };
  // `forget` drops what this module kept of a body whose nodes its holder has just replaced with a fresh build (crew.js `renewBody`).
  BL.characterWardrobe = { apply, clear: (cave) => apply(cave, null), forget: (cave) => worn.delete(cave), supports, originalHeight, wearing, rebuild, reset, bake, compose, split, bakedWorn, EQUIPPED };
})();
