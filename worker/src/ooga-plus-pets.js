// Compose two validated bakes of one handle. Only the original companion
// subtree crosses over. The caller validates the resulting bake again.
const family = data => {
  const root = data.parts.dog, ids = new Set([root]);
  for (let i = root + 1; i < data.nodes.length; i++)
    if (ids.has(data.nodes[i].parent)) ids.add(i);
  return ids;
};

const remap = (values, map) => Object.fromEntries(Object.entries(values).map(([key, value]) => [key, map(value)]));

export const withCompanion = (body, donor) => {
  if (!Number.isInteger(body.parts.dog) || !Number.isInteger(donor.parts.dog)) return null;
  const nodes = [], geometries = [];
  const copy = (data, pet) => {
    const branch = family(data), ids = new Map(), meshes = new Map();
    if (pet) for (const [key, id] of Object.entries(data.parts)) {
      if (key !== "dog" && (Array.isArray(id) ? id.some(i => branch.has(i)) : branch.has(id)))
        throw new RangeError("Companion includes a body part");
    }
    for (let i = 0; i < data.nodes.length; i++) if (branch.has(i) === pet) ids.set(i, nodes.length + ids.size);
    // Fail closed on a joint or part shared between the two branches.
    const node = id => {
      if (!ids.has(id)) throw new RangeError("Companion crosses rig");
      return ids.get(id);
    };
    const geometry = id => {
      if (meshes.has(id)) return meshes.get(id);
      const index = geometries.length, mesh = { ...data.geometries[id] };
      meshes.set(id, index);
      geometries.push(mesh);
      for (const key of ["pointing", "tinted"]) if (mesh[key] !== undefined) mesh[key] = geometry(mesh[key]);
      return index;
    };
    for (const id of ids.keys()) {
      const n = { ...data.nodes[id] };
      if (id) n.parent = id === data.parts.dog ? 0 : node(n.parent);
      if (n.legs) n.legs = n.legs.map(node);
      if (n.spine) n.spine = n.spine.map(node);
      if (n.tail !== undefined) n.tail = node(n.tail);
      if (n.geometry !== undefined) n.geometry = geometry(n.geometry);
      if (n.skins) n.skins = remap(n.skins, geometry);
      nodes.push(n);
    }
    // A colourway may have a second mesh referenced only by its pair.
    // Bring both directions across for the meshes this branch uses.
    const tint = () => {
      const used = new Set(meshes.keys());
      return (data.build.tint || []).filter(([a, b]) => used.has(a) || used.has(b))
        .map(pair => pair.map(geometry));
    };
    return { node, geometry, tint };
  };
  try {
    const { node, geometry, tint } = copy(body, false), companion = copy(donor, true);
    const parts = { ...body.parts };
    for (const [key, id] of Object.entries(parts))
      parts[key] = key === "dog" ? companion.node(donor.parts.dog) : Array.isArray(id) ? id.map(node) : node(id);
    const build = { ...body.build };
    for (const key of ["headOpen", "headClosed", "portraitHead"]) build[key] = geometry(build[key]);
    build.skins = remap(build.skins, skins => remap(skins, geometry));
    const bare = body.bare && remap(body.bare, geometry);
    if (build.tint) build.tint = [...tint(), ...companion.tint()];
    // The body's recipe still dresses it. Wardrobe swaps keep the baked pet.
    return { ...body, nodes, geometries, parts, build, bare };
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
};
