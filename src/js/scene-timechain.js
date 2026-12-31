// The Timechain Sphere's rooms as a scene: this shell is always on the page, the room itself (timechain-interior.js and
// what it uses) is deferred on a hosted page and arrives only once a visit is committed. `prepare` runs before the
// director builds anything: it validates the room (`sphere-<id>` routes carry it as their place), decides whose visit
// this is and loads the code, or sends the visitor to the keypad outside instead.
//
// A visit is shared (signed in, the room's own zone) or solo (a private copy: no presence or voice). The keypad's
// commit on this page decides it (`world.sphereVisit`, used once); a reload, a step through history or a page opened
// again later finds the last visit this browser made (localStorage, with the jetpack as it was) and repeats it only as
// it was: shared needs the same account still signed in,
// and solo is repeated only while still signed out. Otherwise a signed-out visitor gets a solo copy, while a signed-in
// one (back from signing in, say), or one whose account could not be looked up, goes to the keypad outside with the
// room chosen, so a solo visit never turns shared and joining a shared room is always a deliberate Enter. Signing out
// inside a shared room leaves the visitor standing where they are: the room turns into their solo copy (`keep` writes
// the visit again as it now is). The visit's age runs from when the page last hid, so a reload of a long stay, or the
// next day's visit, still finds it.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const ROOMS = BL.timechainRooms;
  const VISIT_KEY = "ooga-sphere-visit", VISIT_AGE = 7 * 24 * 60 * 60 * 1000;
  const stored = () => {
    try {
      const raw = window.localStorage.getItem(VISIT_KEY);
      if (!raw || raw.length > 512) return null;
      const v = JSON.parse(raw), age = Date.now() - v.at;
      if (!v || ROOMS.parse(v.room) === null || v.mode !== "shared" && v.mode !== "solo" || !Number.isFinite(age) || age < 0 || age > VISIT_AGE) return null;
      if (v.login !== null && (typeof v.login !== "string" || v.login.length > 64)) return null;
      if (v.character !== null && (typeof v.character !== "string" || v.character.length > 40)) return null;
      const j = v.jetpack, jetpack = j && typeof j.equipped === "boolean" && Number.isFinite(j.fuel) && j.fuel >= 0 && j.fuel <= 1 ? { equipped: j.equipped, fuel: j.fuel } : null;
      return { room: v.room, mode: v.mode, login: v.login, character: v.character, guided: false, jetpack };
    } catch {
      return null;
    }
  };
  const store = (v) => {
    try {
      const j = v.jetpack, jetpack = j ? { equipped: !!j.equipped, fuel: j.fuel } : null;
      window.localStorage.setItem(VISIT_KEY, JSON.stringify({ room: v.room, mode: v.mode, login: v.mode === "shared" ? v.login : null, character: v.character || null, jetpack, at: Date.now() }));
    } catch {
      // Storage refused: a reload simply asks again at the keypad.
    }
  };
  let impl = null, visit = null, pending = null;
  const scene = {
    id: "timechain",
    // Between scenes the traveler is nowhere; the room publishes its own zone once the Ooga stands in it.
    voiceZone: "none",
    micKey: true,
    root: null, camera: null, input: null, debug: null, agent: null, agentView: null, agentControls: null, agentHandoff: null,
    get visit() { return visit; },
    get gameplayReady() {
      if (visit?.mode !== "shared") return false;
      const room = ROOMS.get(visit.room), net = BL.net.state;
      // A locked room confirms admission individually to each occupant.
      return !room.lockable || (net.roomLocks && !net.privateDoorClosed &&
        (net.lockedRooms[room.id] === 0 || net.roomPinRoom === room.id));
    },
    maskGameplay: hide => impl.maskGameplay(hide),
    get renderOpts() { return impl.renderOpts; },
    get inMotion() { return !!impl && impl.inMotion; },
    // Null to go ahead (or a promise of it while the code loads), or where to arrive instead.
    prepare(place, ctx) {
      const id = ROOMS.parse(place), world = ctx.world, me = BL.net.state.me;
      if (id === null) return { scene: "hub", place: "timechain" };
      const fresh = world.sphereVisit && world.sphereVisit.room === id ? world.sphereVisit : null;
      world.sphereVisit = null;
      // Room 9 is a public puzzle. A link, reload or history entry starts at the keypad.
      if (id === 9 && !fresh?.entry) return { scene: "hub", place: "timechain" };
      let v = fresh || stored();
      if (v && (v.room !== id || (v.mode === "solo" ? v !== fresh && !!me : !me || me.login !== v.login))) v = null;
      if (!v) {
        if (!BL.net.state.resolved || me) {
          world.sphereKeypad = id;
          return { scene: "hub", place: "timechain" };
        }
        v = { room: id, mode: "solo", login: null, character: null, guided: false };
      }
      pending = v;
      // The Genesis Museum's code, models, map and whitepaper pages are a group of their own on the rooms' group, so
      // only a visit to that room downloads them.
      const loading = BL.deferred.load(ROOMS.get(id).kind === "genesis" ? "timechain-genesis" : "timechain");
      return loading ? loading.then(() => null) : null;
    },
    enter(ctx) {
      visit = pending;
      pending = null;
      store(visit);
      impl = BL.timechainInterior.create(scene, ctx, visit);
    },
    update: (dt, elapsed) => impl.update(dt, elapsed),
    overlay: (dt) => impl.overlay(dt),
    onDonation: (donation, bananas) => impl.onDonation(donation, bananas),
    onKey: (e) => impl.onKey(e),
    stay: () => { if (impl) impl.stay(); },
    // As the page hides: the visit as it now is, its jetpack as the Ooga wears it where the room allows one.
    keep: () => {
      if (!visit) return;
      if (impl) visit.jetpack = impl.jetpack();
      store(visit);
    },
    leave() {
      const out = impl.leave();
      impl = null;
      visit = null;
      return out;
    },
    stats: () => impl.stats(),
    liveGeometry: (set) => impl.liveGeometry(set)
  };
  window.addEventListener("pagehide", scene.keep);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") scene.keep(); });
  BL.scenes = BL.scenes || {};
  BL.scenes.timechain = scene;
})();
