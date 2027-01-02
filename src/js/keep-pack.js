// Valhodl's scenery kept small in memory: its meshes are over a million faces, each a small object of its own, which
// the built land holds for as long as the page lives. What keep-snapshot.js restores arrives packed. `start(root)`,
// once a scene has entered, takes every other still mesh in its graph of more than `LEAST` faces and packs it in place
// (compact-geometry.js: typed columns, read by the renderers, the pickers and `merge` alike), one an idle moment (a
// short timeout in Safari, which has no idle callback), after keep-snapshot.js has read what it stores. The halls pack
// sooner, so a phone never holds their faces and their GPU uploads at once: each piece as it is made (`built`), and the
// rest of the graph before the director uploads it (`steps`); both leave it to `start` while the snapshot is storing.
// The island packs its own graph with `steps` too, as it enters (scene-hub.js), which is why this file is not deferred.
// So does Ember Den (scene-poker.js), whose furnishings are many and small: it asks for every mesh over 100 faces, with its
// points exact (`least`, `precision`). Ooga Arcade takes the same with `start`, a few seconds in, so its peak while
// loading is no higher (scene-arcade.js).
// `stop()` in `leave`. A packed mesh stays packed (the land's builders keep it across visits), so a later visit packs
// only what is new. Off with `?compactGeometry=0`, as every packing is.
(() => {
  "use strict";
  const BL = window.BL;
  const LEAST = 500;
  const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 30));
  let run = 0;
  const stop = () => { run++; };
  // A mesh that changes as it is drawn, one whose faces are coloured again in place (`repainted`, the playing cards), or
  // one of a character's (the crew's own systems read those), stays plain.
  const heavy = (g, least = LEAST) => g.faces.length > least && !g.dynamic && !g.repainted && !g.characterPart && !BL.compactGeometry.storageOf(g);
  const gather = (node, seen, skip, least) => {
    if (skip && skip.includes(node)) return seen;
    const g = node.geometry;
    if (g && g.faces && heavy(g, least)) seen.add(g);
    for (const c of node.children) gather(c, seen, skip, least);
    return seen;
  };
  // `skip`: branches left as they are, their meshes edited in place or their points wanted exact (packed ones are
  // single precision).
  const steps = function* (root, slice, skip = null, { least = LEAST, precision = 32 } = {}) {
    const C = BL.compactGeometry;
    if (!C || !C.enabled || BL.keepSnapshot?.busy) return;
    for (const g of gather(root, new Set(), skip, least)) {
      yield* BL.buildTasks.pause(slice);
      C.pack(g, { immutable: true, renderOnly: true, precision });
    }
  };
  // A builder's finished pieces, `value` a mesh or any nest of lists and records of them, packed as they are made: their
  // faces are let go before the next piece's come, so the build never holds them all. Answers `value`.
  const built = function* (value, slice) {
    const C = BL.compactGeometry;
    if (!C || !C.enabled || BL.keepSnapshot.busy) return value;
    const found = new Set(), seen = new Set(), look = (v) => {
      if (!v || typeof v !== "object" || ArrayBuffer.isView(v) || seen.has(v)) return;
      seen.add(v);
      if (v.faces && v.verts) { if (heavy(v)) found.add(v); }
      else if (Array.isArray(v) || Object.getPrototypeOf(v) === Object.prototype) for (const key of Object.keys(v)) look(v[key]);
    };
    look(value);
    for (const g of found) { C.pack(g, { immutable: true, renderOnly: true }); yield* BL.buildTasks.pause(slice); }
    return value;
  };
  // A shape its builder keeps for the page and only draws, packed as it is finished: many never stand in the scene for
  // `start` to find (a ship's other colours, a weapon nobody holds). `precision` 64 keeps its points exact, for a shape
  // others are scaled from. `facesOf` gives a builder that makes another shape from one fresh faces: reading a packed
  // mesh's own `faces` leaves one object a face with it for good.
  const kept = (g, precision = 32) => BL.compactGeometry && BL.compactGeometry.enabled ? BL.compactGeometry.pack(g, { immutable: true, renderOnly: true, precision }) : g;
  const facesOf = (g) => BL.compactGeometry && BL.compactGeometry.storageOf(g) ? Array.from({ length: g.faces.length }, (_, n) => BL.compactGeometry.copyFace(g, n)) : g.faces;
  const start = (root, { least = LEAST, precision = 32 } = {}) => {
    const C = BL.compactGeometry, mine = ++run;
    if (!C || !C.enabled) return;
    let todo = null;
    const next = () => {
      if (mine !== run) return;
      if (BL.keepSnapshot?.busy) { setTimeout(next, 1000); return; }
      if (!todo) todo = [...gather(root, new Set(), null, least)];
      const g = todo.pop();
      if (!g) return;
      C.pack(g, { immutable: true, renderOnly: true, precision });
      idle(next);
    };
    idle(next);
  };
  BL.keepPack = { kept, facesOf, built, steps, start, stop };
})();
