// Data only. The offline tools, Worker and page check the same mesh
// grammar and swept bounds. The pilot parser never grants publication.
(() => {
  "use strict";
  const BL = globalThis.BL = globalThis.BL || {};
  const LIMIT = 2 * 1024 * 1024;
  const MAX_ART = 128 * 1024;
  const limits = Object.freeze({ bytes: MAX_ART, normalizedBytes: MAX_ART, nodes: 48, meshes: 24, triangles: 8000 });
  const meshLimits = { bytes: LIMIT, geometries: limits.meshes, verts: 40000, faces: 30000 };
  const PACK = "obl-interior-pack-1";
  const requireField = (ok, field) => { if (!ok) throw new Error("Invalid room " + field); };
  const range = (n, lo, hi) => Number.isFinite(n) && n >= lo && n <= hi;
  const count = (n, max) => Number.isInteger(n) && range(n, 0, max);
  const vector = (a, size, bound) => Array.isArray(a) && a.length === size && a.every(n => range(n, -bound, bound));
  const fields = (item, names, at) => {
    requireField(item && typeof item === "object" && !Array.isArray(item), at);
    for (const key of Object.keys(item)) requireField(names.includes(key), at + "." + key);
  };
  const list = (items, max, at) => {
    requireField(Array.isArray(items) && items.length <= max, at);
    return items;
  };
  const id = s => typeof s === "string" && /^[a-z][a-z0-9-]{0,39}$/.test(s);
  const plainText = (s, length) => typeof s === "string" && s.trim() && s.length <= length
    && !/[\x00-\x1f\x7f-\x9f\u2028\u2029\u202a-\u202e\u2066-\u2069]/.test(s);
  const validHint = s => plainText(s, 80);
  const anchor = a => vector(a, 3, 4.5) && Math.abs(a[0]) <= 3.75 && a[1] >= 0 && a[1] <= 4.25;
  const array = (encoded, Type, at) => {
    requireField(typeof encoded === "string", at);
    let raw;
    try { raw = atob(encoded); } catch { requireField(false, at); }
    requireField(btoa(raw) === encoded && raw.length % Type.BYTES_PER_ELEMENT === 0, at);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return new Type(bytes.buffer);
  };

  // The same five little-endian arrays as an Ooga mesh. Charge instances
  // separately so repeating one cheap-to-store mesh cannot evade draw limits.
  const mesh = (g, pictures, at, pilot, review) => {
    fields(g, ["verts", "sizes", "index", "colors", "emissive", "smooth", "castShadow", "glass", "water", "beam", "picture", "materials"], at);
    const v = array(g.verts, Float32Array, at), sizes = array(g.sizes, Uint8Array, at);
    const indices = array(g.index, Uint32Array, at), colors = array(g.colors, Uint8Array, at);
    const glow = array(g.emissive, Float64Array, at);
    requireField(v.length && !(v.length % 3) && v.every(n => range(n, -16, 16)), at + ".verts");
    requireField(sizes.length && sizes.every(n => range(n, 3, 64)) && sizes.reduce((a, b) => a + b, 0) === indices.length
      && indices.every(n => n < v.length / 3), at + ".index");
    requireField(colors.length === 3 * sizes.length && glow.length === sizes.length
      && glow.every(n => n === -1 || range(n, 0, 1)), at + ".colors");
    for (const flag of ["smooth", "castShadow", "water"])
      requireField(g[flag] === undefined || typeof g[flag] === "boolean", at + "." + flag);
    requireField((g.glass === undefined || range(g.glass, 0, 1)) && (g.beam === undefined || range(g.beam, 0, 8)), at);
    if (g.materials !== undefined) {
      const ids = array(g.materials, Uint8Array, at + ".materials");
      requireField(!pilot && ids.length === sizes.length && ids.every(n => n <= 7), at + ".materials");
    }
    if (g.picture !== undefined) {
      const p = g.picture;
      fields(p, ["image", "rect", "add"], at + ".picture");
      requireField(count(p.image, pictures - 1) && vector(p.rect, 4, 16) && p.rect[2] > 0 && p.rect[3] > 0
        && (p.add === undefined || range(p.add, 0, pilot ? 2 : 1)), at + ".picture");
      if (p.add > 1) review.push(at + " uses additive brightness above 1. Review before conversion.");
    }
    return { flat: v.every((value, i) => i % 3 !== 1 || value === 0), vertices: v.length / 3, faces: sizes.length, triangles: indices.length - 2 * sizes.length };
  };

  const bytes = text => new TextEncoder().encode(text).length;
  // Preserve the small document for storage, hashing and seat lookups. Only
  // geometry is packed. All checks and rendering use the expanded version.
  const expand = source => {
    if (source?.format !== PACK) return source;
    const packed = array(source.geometries, Uint8Array, "geometry pack");
    const block = BL.characterBaked.unpack(packed, meshLimits);
    fields(block, ["geometries"], "geometry pack");
    const data = { ...source, format: "obl-interior-1", geometries: block.geometries };
    requireField(bytes(JSON.stringify(data)) <= LIMIT, "expanded size");
    return data;
  };
  const parse = (text, pilot) => {
    requireField(typeof text === "string" && bytes(text) <= LIMIT, "file size");
    const source = JSON.parse(text);
    return pilot ? source : expand(source);
  };
  const reviewRoom = (text, pilot = false) => reviewData(parse(text, pilot), pilot);
  const reviewData = (data, pilot) => {
    const keys = ["name", "frame", "geometries", "pictures", "nodes", "bed", "interactions"];
    fields(data, keys.concat(pilot ? ["draft", "suggested", "stand"] : ["format", "motions", "lights", "pet"]), "document");
    requireField(pilot ? data.draft === 0 : data.format === "obl-interior-1", "version");
    requireField(plainText(data.name, 64), "name");
    const frame = data.frame;
    fields(frame, pilot ? ["width", "depth", "height", "passage"] : ["width", "depth", "height"], "frame");
    requireField(frame.width === 7.5 && frame.depth === 9 && frame.height === 4.25, "frame");
    const review = [];
    let pixels = 0, vertices = 0, faces = 0, triangles = 0;
    for (const p of list(data.pictures, 16, "pictures")) {
      fields(p, ["width", "height", "channels", "pixels"], "picture");
      const size = p.width * p.height;
      requireField(count(p.width, 256) && count(p.height, 256) && size > 0 && [3, 4].includes(p.channels)
        && array(p.pixels, Uint8Array, "picture").length === size * p.channels, "picture");
      pixels += size;
    }
    requireField(pixels <= 65536, "pixel budget");
    const meshes = list(data.geometries, 96, "geometries").map((g, i) => {
      const result = mesh(g, data.pictures.length, "mesh " + i, pilot, review);
      vertices += result.vertices;
      faces += result.faces;
      return result;
    });
    requireField(vertices <= meshLimits.verts && faces <= meshLimits.faces, "mesh budget");
    const names = new Set(), floor = new Set(), hidden = new Set(), passage = [];
    const draw = (index, at) => {
      requireField(count(index, meshes.length - 1), at + ".geometry");
      triangles += meshes[index].triangles;
      requireField(triangles <= 60000, "triangle budget");
    };
    for (const n of list(data.nodes, 96, "nodes")) {
      fields(n, ["name", "place", "position", "rotation", "scale", "geometry", "day", "night", "visible"], "node");
      requireField(id(n.name) && !names.has(n.name), "node name");
      names.add(n.name);
      if (n.visible === false) hidden.add(n.name);
      if (pilot && n.place === "passage") passage.push(n.name);
      else requireField(n.place === "room" || !pilot && n.place === "floor", n.name + ".place");
      requireField(vector(n.position, 3, 16) && vector(n.rotation, 3, 8) && vector(n.scale, 3, 16)
        && n.scale.every(s => s > 0), n.name + ".transform");
      requireField(range(n.day, 0, 1) && range(n.night, 0, 1)
        && (n.visible === undefined || typeof n.visible === "boolean"), n.name + ".appearance");
      draw(n.geometry, n.name);
      if (n.place === "floor") {
        // A painted surface has no height. Test every vertex, including
        // unused ones, before exempting the part from standing clearances.
        requireField(meshes[n.geometry].flat && !n.rotation[0] && !n.rotation[2]
          && range(n.position[1], 0.001, 0.005), n.name + ".floor");
        floor.add(n.name);
      }
    }
    requireField(names.size > 0, "empty room");
    if (data.bed !== undefined) {
      fields(data.bed, ["geometry", "mattress"], "bed");
      requireField(data.bed.mattress === "plain", "bed mattress");
      draw(data.bed.geometry, "bed");
    }
    if (data.pet !== undefined) {
      fields(data.pet, ["at", "yaw"], "pet");
      // The cushion can rise one follower step above the shared floor.
      requireField(anchor(data.pet.at) && data.pet.at[1] <= .45 && range(data.pet.yaw, -Math.PI, Math.PI), "pet spot");
    }
    if (pilot) {
      if (passage.length) review.push("Remove passage parts: " + passage.join(", "));
      if (data.stand !== undefined) review.push("Remove owner collision mesh. OBL owns walkable surfaces.");
      if (data.suggested !== undefined) review.push("Motion suggestions ignored. Review every moving part separately.");
      review.push("Prototype only. Confirm the actual room boundary before use.");
    }
    // One bounded translation per decoration. No owner timing functions,
    // paths or code. Draft 0 suggestions remain opaque and never play.
    const moving = new Set();
    if (data.motions !== undefined) for (const motion of list(data.motions, 16, "motions")) {
      fields(motion, ["kind", "node", "move", "period"], "motion");
      requireField(motion.kind === "sway" && names.has(motion.node) && !floor.has(motion.node) && !moving.has(motion.node)
        && vector(motion.move, 3, 0.5) && range(motion.period, 2, 60), "sway");
      moving.add(motion.node);
    }
    if (data.lights !== undefined) for (const lamp of list(data.lights, 3, "lights")) {
      fields(lamp, ["position", "color", "reach", "strength", "flicker"], "light");
      requireField(anchor(lamp.position) && typeof lamp.color === "string" && /^#[0-9a-f]{6}$/i.test(lamp.color)
        && range(lamp.reach, 0.1, 4.4) && range(lamp.strength, 0.01, 2)
        && (lamp.flicker === undefined || typeof lamp.flicker === "boolean"), "light");
    }
    const actions = list(data.interactions, 16, "interactions");
    const ids = new Set(), feeding = new Set();
    for (const a of actions) {
      const base = ["id", "kind", "at"];
      const turning = !pilot && a?.kind === "turn";
      const grouped = turning && a.nodes !== undefined;
      if (turning) base.push("hint");
      const extra = a?.kind === "seat" ? ["yaw"] : grouped ? ["nodes", "pivot", "yaw"] : a?.kind === "turn" ? ["node", "yaw"]
        : ["reach", "label", "hint", "eaters", "treats", "seenBy"];
      fields(a, base.concat(extra), "interaction");
      requireField(id(a.id) && !ids.has(a.id) && anchor(a.at), "interaction anchor");
      if (turning && a.hint !== undefined) requireField(validHint(a.hint), "turn hint");
      ids.add(a.id);
      if (a.kind === "feed") {
        requireField(a.seenBy === "self" && range(a.reach, 0.1, 2) && a.label === "FEED"
          && validHint(a.hint), "feed");
        const targets = new Set();
        for (const group of [a.eaters, a.treats]) {
          requireField(list(group, 16, "feed targets").length, "feed targets");
          for (const name of group) {
            requireField(names.has(name) && !floor.has(name) && !targets.has(name), "feed targets");
            if (!pilot) {
              requireField(!feeding.has(name) && hidden.has(name) === (group === a.treats), "feed visibility or shared target");
              feeding.add(name);
            }
            targets.add(name);
          }
        }
      } else if (grouped) {
        requireField(list(a.nodes, names.size, "turn group").length >= 2 && new Set(a.nodes).size === a.nodes.length
          && a.nodes.every(name => names.has(name) && !floor.has(name) && !moving.has(name))
          && anchor(a.pivot) && range(a.yaw, -Math.PI, Math.PI), "turn group");
      } else {
        requireField((a.kind === "seat" || (a.kind === "turn" && names.has(a.node) && !floor.has(a.node)))
          && range(a.yaw, -Math.PI, Math.PI), "interaction");
      }
    }
    return { nodes: names.size, meshes: meshes.length, vertices, faces, triangles, pixels,
      interactions: actions.map(a => a.kind), ...(moving.size ? { moving: moving.size } : {}), review, activation: false };
  };

  const triple = ([x, y, z]) => ({ x, y, z });
  const box = () => [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  const include = (b, x, y, z) => {
    b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.min(b[2], z);
    b[3] = Math.max(b[3], x); b[4] = Math.max(b[4], y); b[5] = Math.max(b[5], z);
  };
  const overlaps = (a, b) => a[0] <= b[3] && a[3] >= b[0] && a[1] <= b[4] && a[4] >= b[1] && a[2] <= b[5] && a[5] >= b[2];

  // fromTRS applies yaw last. At each quarter turn of a corner's polar
  // angle one horizontal component reaches an extremum. Include both ends.
  const turn = (bounds, p, centre, yaw) => {
    const x = p[0] - centre.x, z = p[2] - centre.z;
    const start = Math.atan2(x, z), end = start + yaw, radius = Math.hypot(x, z);
    const add = angle => include(bounds, centre.x + radius * Math.sin(angle), p[1], centre.z + radius * Math.cos(angle));
    add(end);
    const step = Math.PI / 2;
    for (let k = Math.ceil(Math.min(start, end) / step); k * step <= Math.max(start, end); k++) add(k * step);
  };

  const inspect = (text, room, pilot = false, examples, sweeps) =>
    inspectData(parse(text, pilot), room, pilot, examples, sweeps);
  const inspectData = (data, room, pilot, examples, sweeps) => {
    const report = reviewData(data, pilot);
    const { roomKey, width, height, depth, corridorWidth, entrance, x, z } = room;
    if (width !== data.frame.width
      || height !== data.frame.height || depth !== data.frame.depth || corridorWidth !== 2.6
      || ![x, z, entrance?.x, entrance?.z].every(Number.isFinite)) throw new Error("Unknown or mismatched bedroom destination");
    const half = corridorWidth / 2, front = -depth / 2, back = depth / 2, side = width / 2;
    const clearance = Math.hypot(entrance.x - x, entrance.z - z);
    const { home, footprint } = BL.roomPlacement, bed = home.bed;
    const zones = [
      ["entrance", [-half, 0, front, half, height, Math.max(front + 0.5, 2.8 - clearance + 0.37)]],
      ["walking path", [-0.55, 0, front, 0.55, 2.4, back]],
      ["window", [-1.1, 0, back - 0.65, 1.1, 2.75, back]],
      // Keep the approach above and the entire inset glass aperture
      // (bedroom-window.js) clear, including the edges above reach.
      ["window", [-1.75, 1, back - 0.2, 1.75, 3, back]],
      ["bed approach", [0.5, 0, bed.z - 1.2, bed.x - 0.8, 2.4, bed.z + 0.34]]
    ];
    // Only OBL supplies the selected layout, independently of the art.
    // With no layout information reserve every standard switch position.
    const design = room.layout?.architecture;
    if (design !== undefined) requireField(BL.bedroomDesign.valid(design), "architecture");
    const partition = design?.partition ? BL.bedroomDesign.partitionDepth(room) : 0;
    requireField(Number.isFinite(partition), "partition");
    const switches = BL.bedroomDesign.anchors(width, depth, partition);
    const installed = !room.layout ? ["window", "entry", "side", "near"] :
      design?.lights ? [design.master, ...design.lights.map(l => l.switch)] : [];
    for (const key of installed) {
      const [sx, sz, angle] = switches[key], dx = .36 * Math.sin(angle), dz = .36 * Math.cos(angle);
      zones.push(["switch " + key, [sx + Math.min(0, dx) - .2, 0, sz + Math.min(0, dz) - .2,
        sx + Math.max(0, dx) + .2, 2.4, sz + Math.max(0, dz) + .2]]);
    }
    for (const b of footprint("bed", bed, {}, false))
      zones.push([b.access ? "bed exit" : "bed", [b.x - b.w, 0, b.z - b.d, b.x + b.w, 2.4, b.z + b.d]]);
    const issues = new Set(), turns = new Map();
    const motion = new Map((data.motions || []).map(m => [m.node, m.move]));
    const seats = [];
    // Only the local migration report requests an example. Keep at most
    // one polygon per issue, even for a large wall spanning many zones.
    const flag = (issue, bounds, mesh, face) => {
      issues.add(issue);
      if (examples && mesh !== undefined && !examples.has(issue)) examples.set(issue, { issue, mesh, face, bounds });
    };
    const inspect = (name, b, bedding = false, mesh, face) => {
      if (b[0] < -side || b[3] > side || b[1] < 0 || b[4] > height || b[2] < front || b[5] > back)
        flag(name + ": outside bedroom", b, mesh, face);
      for (const [label, zone] of zones) {
        if (bedding && label === "bed") continue;
        if (overlaps(b, zone)) flag(name + ": " + label, b, mesh, face);
      }
    };
    for (const action of data.interactions) {
      if (action.kind === "turn") {
        for (const name of action.nodes || [action.node]) {
          if (turns.has(name)) issues.add(name + ": multiple turn requests");
          turns.set(name, action);
        }
      }
      const [ax, ay, az] = action.at, radius = action.kind === "seat" ? 0.34 : 0;
      const bounds = [ax - radius, ay, az - radius, ax + radius, ay + (radius ? 1.5 : 0), az + radius];
      inspect(action.id, bounds);
      if (radius) {
        for (const seat of seats) if (overlaps(bounds, seat)) issues.add(action.id + ": overlapping seats");
        seats.push(bounds);
      }
    }
    let cushion = null;
    if (data.pet) {
      const [px, py, pz] = data.pet.at;
      // Reserve the follower's minimum clearance. The room can still draw
      // a stationary bed under it without supplying any collision geometry.
      cushion = [px - .3, py, pz - .3, px + .3, py + .5, pz + .3];
      inspect("pet", cushion);
      if (seats.some(seat => overlaps(cushion, seat))) issues.add("pet: overlapping seat");
    }
    const geometry = data.geometries.map(g => ({
      verts: array(g.verts, Float32Array), sizes: array(g.sizes, Uint8Array), index: array(g.index, Uint32Array)
    }));
    const nodes = [...data.nodes];
    if (data.bed) nodes.push({ name: "bed decoration", geometry: data.bed.geometry,
      position: [bed.x, 0, bed.z], rotation: [0, Math.PI, 0], scale: [1, 1, 1] });
    const { mat4 } = BL.math, matrix = mat4.create(), p = [];
    const groups = data.interactions.some(a => a.kind === "turn" && a.nodes);
    const obstacles = [];
    let work = 0;
    for (const n of nodes) {
      const { verts, sizes, index } = geometry[n.geometry];
      work += verts.length / 3 + index.length;
      if (work > 400000) throw new Error("Excessive instanced bedroom geometry");
      const position = triple(n.position), action = turns.get(n.name), move = motion.get(n.name);
      const pivot = action?.pivot ? triple(action.pivot) : position, yaw = action?.yaw;
      mat4.fromTRS(matrix, position, triple(n.rotation), triple(n.scale));
      const corners = [];
      for (let i = 0; i < verts.length; i += 3) {
        mat4.transformPoint(p, matrix, verts[i], verts[i + 1], verts[i + 2]);
        const b = box();
        include(b, ...p);
        if (yaw) turn(b, p, pivot, yaw);
        // Bound the whole translation in either direction, including at
        // every point on the turn. Extrema may occur between samples.
        if (move) for (let axis = 0; axis < 3; axis++) {
          b[axis] -= Math.abs(move[axis]);
          b[axis + 3] += Math.abs(move[axis]);
        }
        corners.push(b);
      }
      // Check even unused vertices against the shell. Use a conservative
      // box per polygon so a face spanning an aisle cannot bridge the gap.
      const total = box();
      for (const b of corners) {
        include(total, b[0], b[1], b[2]);
        include(total, b[3], b[4], b[5]);
      }
      if (total[0] < -side || total[3] > side || total[1] < 0 || total[4] > height || total[2] < front || total[5] > back)
        issues.add(n.name + ": outside bedroom");
      // The visitor can test a turn against people with the same swept
      // boxes we just checked. Never take collision shapes from the owner.
      if (sweeps && action) sweeps.push({ id: action.id, bounds: total });
      const faces = groups && n.place !== "floor" ? [] : null;
      if (faces) obstacles.push({ name: n.name, action, total, faces });
      let cursor = 0, number = 0;
      for (const size of sizes) {
        const face = box();
        for (let j = 0; j < size; j++) {
          const b = corners[index[cursor++]];
          include(face, b[0], b[1], b[2]);
          include(face, b[3], b[4], b[5]);
        }
        if (faces) faces.push(face);
        if (n.place !== "floor") inspect(n.name, face, n.name === "bed decoration", n.geometry, number);
        if ((move || yaw) && seats.some(seat => overlaps(face, seat))) flag(n.name + ": moving through a seat", face, n.geometry, number);
        if ((move || yaw) && cushion && overlaps(face, cushion)) flag(n.name + ": moving through the pet spot", face, n.geometry, number);
        number++;
      }
    }
    // Each rigid member sweeps a conservative box. Compare that box
    // with other parts' swept faces, including hidden or swaying pieces.
    // Never cross-multiply face counts. Parts in one turn move together.
    for (const member of obstacles) {
      if (!member.action?.nodes) continue;
      for (const other of obstacles) {
        if (member.action === other.action || !overlaps(member.total, other.total)) continue;
        if (other.faces.some(face => overlaps(member.total, face)))
          issues.add(member.name + ": turn blocked by " + other.name);
      }
    }
    return { ...report, roomKey, issues: [...issues], preview: !pilot && !issues.size };
  };

  // A portable variation must clear even the shortest B1 entrance. This
  // fixed shell has no movable furniture or partition. Keep preview limits
  // independent of the smaller publication budget.
  const validate = (text, sweeps) => {
    requireField(typeof text === "string" && bytes(text) <= MAX_ART, "publication size");
    const source = JSON.parse(text);
    requireField(bytes(JSON.stringify(source)) <= limits.normalizedBytes, "normalized publication size");
    const data = expand(source);
    const report = inspectData(data, { width: 7.5, depth: 9, height: 4.25, corridorWidth: 2.6,
      // The standalone art slot never inherits Home lighting or a partition.
      layout: { format: 1 }, x: 0, z: 0, entrance: { x: 0, z: -4.75 } }, false, null, sweeps);
    requireField(report.preview, report.issues[0]);
    requireField(report.nodes <= limits.nodes && report.meshes <= limits.meshes && report.triangles <= limits.triangles, "publication budget");
    return { source, data };
  };
  const publication = (text, sweeps) => validate(text, sweeps).source;
  const forDisplay = (text, sweeps) => validate(text, sweeps).data;
  // A standalone layout replaces the preset furniture. Use its four chair
  // positions in document order, ignoring decorative anchors out of reach.
  const bench = a => a.kind === "seat" && range(a.at[1], .35, .75);
  const chairs = data => data.interactions.filter(bench).slice(0, 4);
  const digest = async art => {
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(art));
    return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("");
  };
  BL.roomData = { LIMIT, MAX_ART, PACK, limits, reviewRoom, inspect, publication, forDisplay, expand, array, bench, chairs, digest };
})();
