// The island's saved form: the finished build's own lists, its mesh packed (compact-geometry.js) and its voxel grid in
// runs, so saving and restoring copy a few hundred typed arrays and make no face an object. Nothing is rounded: every
// number comes back bit for bit. The Worker packs (terrain-worker.js), and so does a page that built its island itself
// (terrain-cache.js `save`); the page unpacks as it restores (terrain-snapshot.js, whose `validate` judges the record).
(() => {
  "use strict";
  const BL = window.BL;
  // Cloning a view clones the whole buffer under it, and short lists of a packed mesh may be the start of a long shared one.
  const own = list => ArrayBuffer.isView(list) && list.byteLength < list.buffer.byteLength ? list.slice() : list;
  const pack = ({ gridData, grid, geometry, ...rest }) => {
    const { verts, faces, compactGeometry, ...mesh } = geometry, fields = BL.compactGeometry.fieldsOf(geometry);
    for (const key in fields) fields[key] = own(fields[key]);
    return { packed: 2, options: rest.options, rest, mesh, fields, grid: { length: grid.length, runs: own(grid.runs), cells: own(grid.cells) } };
  };
  const unpack = ({ rest, mesh, fields, grid }) => {
    const geometry = BL.compactGeometry.restore({ ...mesh }, fields);
    return { ...rest, grid: BL.terrain.readGrid(grid.length, grid.runs, grid.cells),
      geometry: BL.compactGeometry.enabled ? geometry : BL.compactGeometry.unpack(geometry) };
  };
  BL.terrainPack = { pack, unpack };
})();
