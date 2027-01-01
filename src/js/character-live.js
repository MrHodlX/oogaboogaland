// Characters published from their owners' own repositories (docs/character-repos.md), on a page whose Worker reads them
// (`/api/me`'s `characterRepos`). The page reads the cast list at startup and listens for changes from the island
// room (`net.subscribeCharacters`). A notice refreshes the handle's optional motion and pets even if the body digest stayed
// the same. It fetches missing revisions by digest. If a list or revision read fails,
// the page retries after each delay in RETRY_MS. A newer revision or withdrawal stops retries for the old file.
// The page runs the same validator as the Worker and never retries a failed character check. A valid revision
// replaces the registry entry until withdrawn. The page keeps its own code under the look (characters.js `publish`),
// so a character made from that code can be dressed again here. Bodies already shown follow on a scheduled equipment pass
// (equipment.js calls `refresh` for the visitor's own Ooga and every other player's, the crew for its own): rebuilt in
// place where the two builds have the same shape, else built anew where they stand (`outdated`), with a brief sparkle.
(() => {
  "use strict";
  const BL = window.BL;
  let LIST = "/api/characters/published";
  const DIGEST = /^[a-f0-9]{64}$/;
  const original = new Map(), wanted = new Map(), bases = new WeakMap(), refused = new WeakMap();
  // Keep motion independent of geometry. A loop belongs only to the exact
  // body that passed validation with it, including every copy of that body.
  const motions = new WeakMap(), pets = new WeakMap(), requested = new Map(), loading = new Map();
  const visibility = BL.characters.visibility, displayed = new WeakMap(), checked = new WeakMap();
  const RECHECK_MS = 30000;
  const observedRevision = handle => displayed.get(BL.characters.get(handle));
  const applyRow = (row, live = false) => {
    if (typeof row?.handle !== "string" || !BL.characters.get(row.handle) || !DIGEST.test(row.digest)) return;
    const key = row.handle.toLowerCase(), prior = requested.get(key);
    visibility?.identify(row.handle, row.ownerKey);
    requested.set(key, row);
    checked.set(row, Date.now());
    want(row.handle, row.digest, live, 0, prior?.digest !== row.digest);
  };
  const bindExtras = (key, current) => {
    const row = requested.get(key);
    if (!current?.baked || !row || current.digest !== row.digest) return;
    const verified = DIGEST.test(row.revision);
    if (verified && displayed.get(current) === row.revision) return;
    displayed.delete(current);
    let complete = true;
    if (Object.hasOwn(row, "pets")) {
      if (row.pets === null) pets.delete(current.baked);
      else if (row.pets !== pets.get(current.baked)?.text) {
        try {
          const choice = BL.equipmentWardrobe.repositoryPet(JSON.parse(row.pets));
          pets.set(current.baked, { text: row.pets, choice });
        } catch { complete = false; } // Keep the last validated companion without claiming the new revision.
      }
    }
    if (!Object.hasOwn(row, "movements")) return;
    if (row.movements == null) motions.delete(current.baked);
    else {
      let data;
      try { data = JSON.parse(row.movements); } catch { return; }
      if (!BL.characterMovements.valid(data)) return;
      motions.set(current.baked, data);
    }
    if (verified && complete) displayed.set(current, row.revision);
  };
  const listeners = new Set();
  // A read that failed (a slow start, a limit, a dropped connection) is tried again after each of these, then left.
  const RETRY_MS = [3000, 15000, 60000];
  let started = false, stamp = null;

  const fetchText = async (url, limit) => {
    const reply = await fetch(url, { credentials: "same-origin", headers: { accept: "application/json" }, signal: AbortSignal.timeout(15000) });
    if (!reply.ok) throw new Error(`${url}: ${reply.status}`);
    return BL.characterBaked.readText(reply, limit);
  };

  // The page's own code of a character, with no revision over it; null where it has only a baked one.
  const codeOf = (own) => own && own.source ? { ...own, baked: undefined, digest: undefined } : null;
  // A revision as this page shows it: over its code where it has that, else on its own.
  // Its name, look and lines are the revision's own; its code stays the page's.
  const revision = (own, data, digest) => {
    if (!own.source) return { ...BL.characterBaked.entry(data, digest), handle: own.handle, github: own.github };
    const look = BL.characterBaked.visualLook(data);
    // These actions belong to reviewed island characters. Only a compatible
    // rig can show them. A recipe hash is a fitting hint, never a grant.
    const base = own.look;
    if (base?.maintainer) look.maintainer = true;
    if (base?.jetTank) look.jetTank = base.jetTank;
    if (base?.footRockets && data.parts.jetpack !== undefined) look.footRockets = true;
    if (base?.nunchaku && data.parts.chuk !== undefined) look.nunchaku = true;
    return { ...own, ...data.character, look, handle: own.handle, github: own.github, baked: data, digest };
  };
  // A detached fitting must use the same hooks and defaults as a live
  // installation, without replacing the character in the registry.
  const fittingTraits = (handle, data, digest) => {
    const own = original.get(handle.toLowerCase()) || BL.characters.get(handle);
    return BL.characters.traitsFor(handle, own.display, false, false, revision(own, data, digest));
  };
  // The registry back to the page's own character, or on to a published revision of it.
  const loads = BL.characterLoads, failed = new Map(), owners = new WeakMap();
  let staging = null;
  const show = (handle, character, keep = false) => {
    const current = BL.characters.get(handle);
    if (!current || current === character) return;
    if (!original.has(handle.toLowerCase())) original.set(handle.toLowerCase(), current);
    BL.characters.replace(character);
    if (current.filtered || character.filtered) BL.models.forgetCharacter(handle);
    BL.models.forgetBaked(character.handle);
    // Its build made now, before any swap, so a body renewed from it on the next one is a clone (models.js caches it).
    // A revision that cannot be built is never shown: whoever it belongs to keeps the Ooga they had.
    if (character.baked) {
      const build = () => {
        try {
          staging = character.baked;
          const traits = (BL.contributors || BL.characters).traitsFor(handle);
          BL.models.templateFor(traits);
          return true;
        } catch {
          failed.set(handle, character.digest);
          return false;
        } finally { staging = null; }
      };
      if (!loads.admit(handle, character.baked, build)) {
        BL.characters.replace(current);
        if (loads.retained(handle) === character) loads.release(handle);
        BL.models.forgetBaked(handle);
        return;
      }
    } else loads.release(handle, keep && current);
    displayed.delete(current);
    bindExtras(handle.toLowerCase(), character);
    for (const fn of listeners) fn(character.handle);
  };
  // Do not fall back to the bundled copy of a withdrawn or locally hidden
  // character. Keep identity and roster position, discard all authored hooks.
  const stock = (key, local = false) => {
    const c = BL.characters.get(key);
    if (!c) return;
    loads.cancel(c.handle, null);
    loading.delete(key);
    // A local choice must never enroll an otherwise unknown handle in
    // the network refresh set. The full cast response still identifies it.
    if (wanted.has(key) || requested.has(key) || visibility?.held(key)) wanted.set(key, null);
    const row = requested.get(key);
    if (c.filtered) {
      if (local) return;
      const saved = loads.retained(c.handle);
      if (saved && (visibility.held(key) || saved.digest !== row?.digest)) loads.release(c.handle);
      return;
    }
    if (c.baked) { motions.delete(c.baked); pets.delete(c.baked); }
    displayed.delete(c);
    const { handle, github, display } = c;
    const keep = local && c.baked && !visibility.held(key) && (!row || row.digest === c.digest);
    show(handle, { handle, github, display, generated: true, filtered: true, look: { filtered: true } }, keep);
  };
  const setHidden = (handle, on, id) => {
    // Include offline cast members and temporary players with the same
    // owner, without disturbing another handle waiting for a decision.
    const keys = new Set([handle.toLowerCase(), ...wanted.keys(), ...original.keys()]);
    if (on) {
      if (!visibility.hide(handle)) return false;
      for (const key of keys) if (visibility.hidden(key)) stock(key, true);
    } else {
      for (const key of keys) if (!visibility.hidden(key)) keys.delete(key);
      visibility.restore(handle, id);
      for (const key of keys) if (!visibility.hidden(key)) {
        const own = original.get(key), row = requested.get(key);
        // A normal publication stays current until a notice or a changed
        // stamp. Never race a new decision or extend a temporary rollback.
        if (asking.has(key) || pending.has(key)) continue;
        if (row?.digest) {
          if (!visibility.held(key) || row.guardFallback || Date.now() - checked.get(row) < RECHECK_MS) want(key, row.digest);
        } else if (own && !row && !visibility.held(key)) show(own.handle, loads.retained(own.handle) || own);
      }
    }
    // A chat-only account can have a profile and portraits without a body.
    if (!BL.characters.get(handle)) {
      if (!on) BL.models.forgetCharacter(handle.toLowerCase());
      for (const fn of listeners) fn(handle);
    }
    return true;
  };
  // Losing a cache slot does not withdraw a publication. Keep its digest
  // wanted so a later encounter can request it again.
  const retire = handle => {
    if (visibility?.blocked(handle)) return stock(handle.toLowerCase());
    const own = original.get(handle.toLowerCase()) || BL.characters.get(handle);
    const { github, display, joined, lastCommit } = own;
    const fallback = codeOf(own) || (!own.baked ? own : { handle, github, display, joined, lastCommit, generated: true });
    show(handle, fallback);
    loads.release(handle);
  };
  // Mesh records can outlive their body. A small identity tag lets a renderer
  // drop exactly that revision without retaining its JSON or changing the
  // live scene graph during traversal. Context loss is the renderer's concern.
  const owner = (name, data) => {
    const c = BL.characters.get(name);
    if (c?.baked !== data) return null;
    let tag = owners.get(data);
    if (!tag) {
      tag = { handle: c.handle, digest: c.digest, failed: false };
      owners.set(data, tag);
    }
    return tag;
  };
  const failMesh = tag => {
    if (tag.failed) return;
    tag.failed = true;
    Promise.resolve().then(() => {
      const live = BL.characters.get(tag.handle);
      if (live?.baked && owners.get(live.baked) === tag) {
        failed.set(tag.handle, tag.digest);
        retire(tag.handle);
      }
    });
  };
  // A template built again after cache release can fail too. During staging
  // let show() roll back to the previous known-good body instead.
  const failBuild = traits => {
    if (staging === traits.baked) return false;
    const c = BL.characters.get(traits.name);
    if (!c || c.baked !== traits.baked) return false;
    failed.set(c.handle, c.digest);
    retire(c.handle);
    return true;
  };
  const revisit = handle => {
    const key = handle.toLowerCase(), digest = wanted.get(key) || requested.get(key)?.digest;
    if (visibility?.hidden(key)) return stock(key);
    if (digest) want(handle, digest);
    else if (started && digest === undefined) ask(handle);
  };
  const hosted = (live, data, digest) => {
    if (visibility?.blocked(live.handle) || failed.get(live.handle) === digest) return;
    show(live.handle, { ...live, baked: data, digest });
    bindExtras(live.handle.toLowerCase(), BL.characters.get(live.handle));
  };

  // Compare just the authored companion, including its legs and tail. Node and mesh numbers can shift when
  // the owner changes clothes. Compare the mesh strings directly, without decoding or serializing them again.
  const PET_FIELDS = ["verts", "colors", "index", "sizes", "emissive", "normals"];
  const petMeshes = (data) => {
    const root = data.parts.dog, family = new Set(), meshes = [];
    for (let i = root; i < data.nodes.length; i++) {
      const node = data.nodes[i];
      if (i !== root && !family.has(node.parent)) continue;
      family.add(i);
      if (node.geometry !== undefined) meshes.push(data.geometries[node.geometry]);
    }
    return meshes;
  };
  const changedPet = (before, after) => {
    if (!Number.isInteger(after.parts.dog)) return false;
    const b = petMeshes(after);
    if (!b.length) return false;
    if (!before.baked) return !BL.models.templateFor((BL.contributors || BL.characters).traitsFor(before.handle)).parts.dog;
    if (!Number.isInteger(before.baked.parts.dog)) return true;
    const a = petMeshes(before.baked);
    return a.length !== b.length || a.some((mesh, i) => PET_FIELDS.some((key) => mesh[key] !== b[i][key]));
  };

  const want = async (handle, digest, live = false, tries = 0, changed = false) => {
    const key = String(handle).toLowerCase(), current = BL.characters.get(key);
    if (!current || (digest !== null && !DIGEST.test(digest))) return;
    if (digest && requested.get(key)?.notice) return;
    if (visibility?.hidden(key) || (visibility?.held(key) && (!digest || requested.get(key)?.digest !== digest))) return stock(key);
    BL.characterLoads.cancel(current.handle, digest);
    if (wanted.get(key) !== digest) loading.delete(key);
    wanted.set(key, digest);
    if (digest === null) {
      loads.release(current.handle);
      requested.delete(key);
      if (current.baked) { motions.delete(current.baked); pets.delete(current.baked); }
      const own = original.get(key) || current;
      displayed.delete(current);
      if (current.baked || current.filtered) show(current.handle, codeOf(own) || own);
      return;
    }
    if (current.digest === digest) {
      const before = displayed.get(current);
      bindExtras(key, current);
      if (before !== displayed.get(current)) for (const fn of listeners) fn(current.handle);
      return;
    }
    // Every path, including restoration and the shared stamp timer,
    // remembers the desired digest but leaves a parked body for view().
    if (!changed && loads.isParked?.(current.handle)) return;
    if (failed.get(current.handle) === digest) return;
    // The handle list can arrive before a room notice's larger body file.
    // Share the load, including with a Studio save awaiting the same body.
    if (loading.has(key)) return loading.get(key);
    const task = load(key, current, handle, digest, live, tries);
    loading.set(key, task);
    try { return await task; }
    finally { if (loading.get(key) === task) loading.delete(key); }
  };
  const load = async (key, current, handle, digest, live, tries) => {
    const own = original.get(key), follow = live && BL.equipment?.onPetPublication?.(current);
    const publish = (next) => {
      const reset = follow && changedPet(current, next.baked);
      show(current.handle, next);
      if (BL.characters.get(key) !== next) return;
      // Studio saves and polling can show a revision without a room notice.
      if (started && requested.get(key)?.digest !== digest) ask(key);
      else bindExtras(key, next);
      // Neither a digest nor a missing collection proves a new pet upload.
      if (reset && !pets.has(next.baked)) return followAccountPet(next, follow);
    };
    const saved = loads.retained(current.handle);
    if (saved && saved.digest === digest) return publish(saved);
    if (own && own.digest === digest) return publish(own);
    let data;
    try { data = await BL.characterLoads.request(`${LIST}/pack/${digest}`, `${LIST}/json/${digest}`, own || current, digest); }
    catch {
      // Only while it is still the newest word for this handle.
      if (tries < RETRY_MS.length) setTimeout(() => { if (wanted.get(key) === digest) want(handle, digest, live, tries + 1); }, RETRY_MS[tries]);
      return;
    }
    // Recheck after the asynchronous digest comparison, including withdrawals.
    if (!data || wanted.get(key) !== digest || BL.characters.get(key)?.digest === digest) return;
    return publish(revision(own || current, data, digest));
  };

  const followAccountPet = async (next, follow) => {
    const ticket = check;
    try {
      const status = JSON.parse(await fetchText("/api/characters/repo", 64 * 1024));
      const row = status.characters.find(r => r.handle === next.handle);
      if (ticket !== check || row?.digest !== next.digest || row.worn || row.pets || BL.net.ownCharacter() !== next) return;
      // Changes to movements or opting out of a pet book can also bring
      // back the linked file. Only a new body clears its return marker.
      if (!row.returned) return follow();
    } catch { /* Unknown authority. Keep the account choice. */ }
  };

  // Only a fresh authoritative list can clear a hold. A rollback carries
  // both a denial and the one replacement the server allows.
  const decide = (key, row, revoked, live = false) => {
    if (!BL.characters.get(key)) return;
    if (visibility?.held(key) && !DIGEST.test(row?.revision)) {
      requested.delete(key);
      return stock(key);
    }
    if (revoked || row?.guardFallback) {
      // A replacement can have failed to build, leaving an older body
      // on screen. Only the currently approved revision may remain.
      visibility?.hold(key, true);
      if (!row || observedRevision(key) !== row.revision) stock(key);
    } else if (DIGEST.test(row?.revision)) visibility?.hold(key, false);
    if (row) applyRow(row, live);
    else {
      requested.delete(key);
      want(key, null);
    }
  };
  const read = async (tries = 0) => {
    try {
      const list = JSON.parse(await fetchText(LIST + "?movements=1&revisions=1", 640 * 1024));
      if (list.stamp && !stamp) stamp = list.stamp;
      // A late, cached startup list must not supersede a room notice received while it was in flight.
      const rows = new Map(list.characters.slice(0, 256).map(row => [row.handle.toLowerCase(), row]));
      const denied = new Set(list.revoked?.map(row => row.handle.toLowerCase()));
      for (const key of new Set([...rows.keys(), ...denied])) {
        if (!wanted.has(key) && !asking.has(key) && !pending.has(key)) decide(key, rows.get(key), denied.has(key));
      }
    } catch {
      // The page keeps what it was built with meanwhile.
      if (tries < RETRY_MS.length) setTimeout(read, RETRY_MS[tries], tries + 1);
    }
  };

  // The players met who are not in the cast, however many the island has: each is asked for by name as its body is built
  // (remote-players.js), those of one moment in one request, and the room tells of changes after. Past MET_KEEP, the ones
  // no longer here are forgotten, with what they published.
  const ASK_MS = 50, ASK_MAX = 40, MET_KEEP = 96;
  // The current request owns each handle until it settles or a later
  // lookup supersedes it. The batch itself is the identity token.
  const met = new Set(), asking = new Set(), told = new Set(), pending = new Map();
  const flush = async (single) => {
    const handles = single ? [single] : [...asking].slice(0, ASK_MAX);
    if (!handles.length) return;
    for (const h of handles) { asking.delete(h); pending.set(h, handles); }
    if (!single && asking.size) setTimeout(flush, ASK_MS);
    const before = handles.map(h => requested.get(h));
    try {
      const list = JSON.parse(await fetchText(`${LIST}?handles=${handles.map(encodeURIComponent).join(",")}&movements=1&revisions=1`, 256 * 1024));
      const rows = new Map(list.characters.map((row) => [row.handle.toLowerCase(), row]));
      const denied = new Set(list.revoked?.map(row => row.handle.toLowerCase()));
      handles.forEach((h, i) => {
        if (pending.get(h) !== handles) return;
        decide(h, rows.get(h), denied.has(h), before[i]?.notice === true);
        if (connected) told.add(h);
      });
    } catch {
      // A temporary rollback cannot keep displaying on stale authority.
      handles.forEach((h, i) => {
        if (pending.get(h) !== handles) return;
        stamp = null; // Retry this decision even if its stamp stays unchanged.
        if (visibility?.held(h) && !before[i]?.guardFallback) {
          requested.delete(h);
          stock(h);
        }
      });
    } finally {
      for (const h of handles) if (pending.get(h) === handles) pending.delete(h);
    }
  };
  // A Studio poll or wear receipt is private. Only the public decision
  // can select a file, including a moderator's time-limited replacement.
  const readPublication = async handle => {
    const key = handle.toLowerCase();
    await flush(key);
    await loading.get(key);
  };
  const ask = (handle) => {
    const key = handle.toLowerCase();
    pending.delete(key);
    if (!asking.size) setTimeout(flush, ASK_MS);
    asking.add(key);
  };
  const meet = (handle) => {
    if (!started) return;
    const key = String(handle).toLowerCase();
    if (BL.characters.meet(handle)) {
      met.add(key);
      if (visibility?.blocked(key)) stock(key);
      ask(key);
    } else {
      // A local visibility change also rebuilds the existing body. Never
      // send another lookup on that path. A failed file may be retried.
      if (met.has(key) && told.has(key) && wanted.get(key)) want(handle, wanted.get(key));
      return;
    }
    if (met.size <= MET_KEEP) return;
    const here = new Set([key]);
    if (BL.net) for (const rec of BL.net.remotes.values()) if (rec.bodyName) here.add(rec.bodyName.toLowerCase());
    for (const gone of met) if (!here.has(gone)) {
      const name = BL.characters.get(gone).handle;
      loads.forget(name); failed.delete(name);
      asking.delete(gone); pending.delete(gone);
      BL.models.forgetCharacter(name);
      visibility?.forget(gone);
      BL.characters.unmeet(gone);
      met.delete(gone); told.delete(gone); loading.delete(gone); requested.delete(gone); wanted.delete(gone); original.delete(gone);
      if (met.size <= MET_KEEP) break;
    }
  };

  // A shown body whose character has changed since it was built: rebuilt in place from the new revision, whatever it
  // wore taken off first (equipment.js puts it back on: true says so). Cheap when nothing changed (one lookup), so it
  // runs on every equipment pass.
  const refresh = (cave, scheduled = false) => {
    const traits = cave && cave.traits, name = traits && traits.name;
    // The hosted build can deliver a baked look before, or without, a live service.
    if (!name) return false;
    const character = BL.characters.get(name);
    if (!character || !!character.filtered !== !!traits.filtered || (character.baked || null) === (traits.baked || null)
      || refused.get(cave) === character) return false;
    if (scheduled && !loads.rebuild()) return false;
    try { return rebuild(cave, traits, character); }
    catch (error) {
      if (!character.baked || !failBuild({ name, baked: character.baked })) throw error;
      // A partway swap needs a new rig, even if the prior body was stock.
      refused.set(cave, BL.characters.get(name));
      return true;
    }
  };
  const rebuild = (cave, traits, character) => {
    const name = traits.name;
    if (BL.characterWardrobe && !BL.characterWardrobe.reset(cave)) { refused.set(cave, character); return false; }
    const fresh = (BL.contributors || BL.characters).traitsFor(name), target = BL.models.templateFor(fresh);
    if (BL.characters.get(name) !== character) return false;
    const base = bases.get(cave) || cave.template, hat = BL.characterEquipment?.detach(cave);
    const done = BL.characterWardrobe.rebuild(cave, base, target);
    if (hat && !character.filtered) BL.characterEquipment.apply(cave, hat.selection, hat.size, true);
    if (!done) { refused.set(cave, character); return true; }
    bases.set(cave, base);
    // At the height the revision was drawn at (a worn height), which the swap has already stood it on.
    cave.traits = { ...fresh, display: traits.display, height: target.traits.height, slim: target.traits.slim };
    BL.crew?.refreshBody(cave);
    return true;
  };

  // A shown body that an in-place rebuild could not take to its character's newest revision (one with parts the old
  // build lacks, or lacks parts it had: a hat drawn on, a pet): its holder builds the body anew where it stands
  // (remote-players.js `renew`, crew.js `renewBody`). False until `refresh` has tried it.
  const outdated = (cave) => {
    const name = cave && cave.traits && cave.traits.name, character = name && BL.characters.get(name);
    // Changing visibility needs a fresh rig even for two unbaked bodies.
    // The holder releases active effects, speech and detached companions.
    return !!character && (refused.get(cave) === character || !!character.filtered !== !!cave.traits.filtered);
  };
  // A brief rise of sparks over a body built anew in front of others, so the change reads as one; none under reduced
  // motion. `fx` is the scene's own particle pool, which caps it.
  let sparks = null;
  const sparkle = (fx, cave) => {
    if (!fx || !cave || !cave.root.visible) return;
    try { if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return; } catch { /* Shown. */ }
    sparks ||= ["#fff6d8", "#f5c542", "#9fe7ff"].map((c) => BL.models.particleGeometry(c, 0.05, 1));
    const p = cave.root.position, h = (cave.visualHeight ?? cave.bodyHeight) || cave.traits.height || 1, base = p.y - (cave.baseY || 0);
    for (let i = 0; i < 18; i++) {
      const a = i / 18 * Math.PI * 2 + Math.random() * 0.3, r = 0.25 + Math.random() * 0.2, y = base + h * (0.1 + Math.random() * 0.85);
      fx.spawnParticle(sparks[i % sparks.length], p.x + Math.cos(a) * r, y, p.z + Math.sin(a) * r, Math.cos(a) * 0.3, 0.6 + Math.random() * 0.6, Math.sin(a) * 0.3, 0.7 + Math.random() * 0.4, 4, 0, -Infinity);
    }
  };

  // The equipment API has revisions but no save time. Remember which publication this browser
  // actually saw with this exact choice. A first visit or a different save only establishes a baseline.
  const PET_KEY = "ooga-pet-publication";
  let observed, check = 0, connected = false;
  const observePet = async ({ record, busy }) => {
    if (busy || observed === record) return;
    observed = record;
    const ticket = ++check, owner = BL.net.ownCharacter();
    const follow = owner && BL.equipment.onPetPublication(owner);
    if (!follow) return;
    try {
      const { sha256 } = BL.characterBaked;
      const choice = await sha256(JSON.stringify([BL.net.state.me.id, owner.handle, record.revision, record.wardrobe.pet]));
      // The public list can still be cached from before the save. Only the owner's uncached status
      // establishes order. A newer room notice or equipment change cancels this read.
      const status = JSON.parse(await fetchText("/api/characters/repo", 64 * 1024));
      if (ticket !== check || !Array.isArray(status.characters)) return;
      const row = status.characters.find((r) => r.handle === owner.handle);
      if (!row || row.worn || row.returned || row.pets || !DIGEST.test(row.digest) || !Number.isSafeInteger(row.publishedAt) || row.publishedAt <= 0) return;
      if (status.bodies) await readPublication(owner.handle);
      else await want(owner.handle, row.digest);
      const current = BL.net.ownCharacter();
      if (ticket !== check || current?.digest !== row.digest || !current.baked) return;
      // A mesh can be shared by many nodes. Hash its bytes only once, preserving the order of references.
      const meshes = petMeshes(current.baked), unique = [...new Set(meshes)];
      const fields = unique.map((mesh) => PET_FIELDS.map((key) => mesh[key]));
      const pet = meshes.length ? await sha256(JSON.stringify([fields, meshes.map((m) => unique.indexOf(m))])) : null;
      if (ticket !== check || BL.net.ownCharacter() !== current) return;
      let prior;
      try { prior = JSON.parse(localStorage.getItem(PET_KEY)); } catch { /* No usable observation. */ }
      if (prior?.choice === choice && Number.isSafeInteger(prior.at) && prior.at > 0 && DIGEST.test(prior.digest)
        && (prior.pet === null || DIGEST.test(prior.pet))) {
        if (row.publishedAt < prior.at) return;
        if (row.publishedAt > prior.at && prior.digest !== row.digest && pet && prior.pet !== pet) return await follow();
      }
      localStorage.setItem(PET_KEY, JSON.stringify({ choice, at: row.publishedAt, digest: row.digest, pet }));
    } catch { /* Without reliable history keep the saved choice. Try again on refresh or reconnect. */ }
  };

  // Chat has no island socket or local player. Only fetch a named public
  // appearance after a portrait or profile asks for it, through its own edge.
  const portraits = new Set();
  const portrait = (handle, signal) => {
    const key = handle.toLowerCase();
    if (!/^[a-z0-9-]{1,39}$/.test(key)) return;
    if (!started) {
      LIST = "/api/chat/public/appearance";
      started = true;
      watch(10000, signal);
    }
    if (!BL.characters.get(key)) return meet(key);
    if (met.has(key) || portraits.has(key)) return;
    portraits.add(key);
    ask(key);
  };
  const recheck = () => {
    for (const key of portraits) if (!wanted.has(key)) ask(key);
    for (const key of wanted.keys()) ask(key);
    // Include a first encounter whose initial request did not finish.
    for (const key of met) if (!wanted.has(key)) ask(key);
  };
  // The room shares one opaque moderation stamp. Unchanged decisions
  // leave ordinary connected players alone. Rollbacks still need their
  // expiry checked and disconnected pages may have missed any notice.
  const poll = async () => {
    if (window.document?.hidden) return;
    let current;
    try {
      current = await BL.roomFeeds?.read("decisions", 27000) ||
        JSON.parse(await fetchText(LIST + "?decisions=1", 1024));
    } catch { return recheck(); }
    if (!current?.stamp || current.stamp !== stamp) {
      stamp = current?.stamp || null;
      // The first publication for a cast member has no entry in wanted.
      if (BL.net && stamp) read();
      return recheck();
    }
    if (BL.net && !connected) return recheck();
    if (BL.net) for (const key of met) if (!told.has(key)) ask(key);
    for (const key of wanted.keys()) if (visibility?.held(key) && !requested.has(key)) ask(key);
    for (const [key, row] of requested) {
      if (pending.has(key) || asking.has(key)) continue;
      if (row.notice || (visibility?.held(key) && !row.guardFallback)) ask(key);
      else if (row.digest && BL.characters.get(key)?.filtered && !visibility?.hidden(key)) want(key, row.digest);
    }
  };
  const watch = (ms, signal) => {
    const timer = window.setInterval?.(poll, ms);
    window.document?.addEventListener?.("visibilitychange", poll, { signal });
    window.addEventListener?.("online", poll, { signal });
    signal?.addEventListener("abort", () => window.clearInterval(timer), { once: true });
  };
  const start = () => {
    if (started) return;
    started = true;
    read();
    // Recover missed notices even if the socket stays connected.
    watch(RECHECK_MS);
    const own = BL.net.ownCharacter();
    if (own && own.temporary) ask(own.handle);
    for (const key of wanted.keys()) if (visibility?.held(key)) ask(key);
    BL.net.subscribeCharacters((list) => {
      for (const row of list.slice(0, 8)) if (row && typeof row.handle === "string") {
        if (row.handle === BL.net.ownCharacter()?.handle) check++;
        if (!BL.characters.get(row.handle)) continue;
        const key = row.handle.toLowerCase();
        // The socket is a hint. It cannot authorise a body or lift a hold.
        requested.set(key, { notice: true });
        if (!row.digest || visibility?.held(key)) stock(key);
        else {
          loads.cancel(BL.characters.get(key).handle, null);
          loading.delete(key);
          wanted.set(key, null);
        }
        ask(key);
      }
    });
    if (BL.equipment) {
      BL.equipment.subscribe(observePet);
      observePet(BL.equipment.state);
    }
  };
  BL.net?.subscribe((net) => {
    if (net.characterRepos) start();
    if (connected && net.room !== "live") { observed = null; told.clear(); }
    if (started && !connected && net.room === "live") {
      // A motion or companion edit can leave the character digest unchanged.
      recheck();
      // What a newcomer published while the room was out of reach was told to nobody.
      const own = BL.net.ownCharacter();
      if (own && own.temporary) ask(own.handle);
      if (BL.equipment) observePet(BL.equipment.state);
    }
    connected = net.room === "live";
  });
  // `subscribe(fn)` hears each handle whose revision this page shows anew (the studio redraws its Ooga).
  // `forget` drops what `refresh` kept of a body its holder has built anew in place (crew.js `renewBody`).
  const accepts = (handle, digest) => {
    const key = String(handle).toLowerCase();
    return !visibility?.blocked(key) && (!wanted.has(key) || wanted.get(key) === digest);
  };
  const retryDeferred = (handle, digest) => {
    const key = String(handle).toLowerCase();
    if (wanted.get(key) === digest) return want(handle, digest);
    // No publication notice yet: check the list, don't let a stale build's digest outrank it.
    if (!wanted.has(key)) return read();
  };
  if (visibility) for (const c of BL.characters.all()) if (visibility.blocked(c.handle)) stock(c.handle.toLowerCase());
  BL.characterLive = { portrait, setHidden, observedRevision, start, meet, hosted, retire, revisit, owner, failMesh, failBuild, fittingTraits, readPublication, pet: baked => pets.get(baked)?.choice, movements: baked => motions.get(baked), refresh, baseOf: cave => bases.get(cave), want, accepts, retryDeferred, outdated, sparkle, notify: (handle) => { for (const fn of listeners) fn(handle); }, forget: (cave) => { bases.delete(cave); refused.delete(cave); }, subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); }, get started() { return started; } };
})();
