// The owner sees only a private copy of their own room. Reuse the game's
// decor and bed builders. Never load the target owner's scene for a move.
(() => {
  "use strict";
  const BL = window.BL;
  const { createNode, createCamera, addChild } = BL.scene;
  const { clamp } = BL.math;
  const { home, dimensions, position, same, obstruction } = BL.roomPlacement;
  const HISTORY = 21;
  const dirtyEditors = new Set();
  // The private library supplies the build, never the destination door.
  // Keep the camera in the standard room frame, even after a swap.
  const builtIn = row => !row.layout.interior && !row.layout.palette && (row.layout.builtIn || row.builtIn);
  const den = async (root, room, signal) => {
    await BL.deferred.load("hq-den");
    signal.throwIfAborted();
    return BL.denPreview(root, room, signal);
  };
  const stone = async (root, room, signal) => {
    await BL.deferred.load("hq-stone");
    signal.throwIfAborted();
    const { pictures, build, bedding } = BL.headquarters33, art = await pictures();
    const walls = { left: [], right: [], back: [], entrance: [], hall: [] };
    const local = { ...room, x: 0, z: 0, floor: 0, ceiling: room.height, angle: Math.PI,
      entrance: { x: 0, z: -Math.hypot(room.entrance.x - room.x, room.entrance.z - room.z) } };
    const slice = { work: 0, budget: 4, until: 0 };
    const { group, animate } = await BL.buildTasks.run(build(local, art, slice, walls), "hub", signal);
    const bed = createNode({ geometry: await BL.buildTasks.run(bedding(room, slice), "hub", signal) });
    signal.throwIfAborted();
    bed.rotation.y = Math.PI;
    bed.position.x = home.bed.x;
    bed.position.z = home.bed.z;
    group.visible = true;
    for (const part of walls.hall) part.visible = false;
    addChild(root, group, bed);
    return (c, s, eye) => {
      for (const part of walls.left) part.visible = s > 0;
      for (const part of walls.right) part.visible = s < 0;
      for (const part of walls.back) part.visible = c >= 0;
      for (const part of walls.entrance) part.visible = c < 0;
      animate(0, eye);
    };
  };
  // The two other historic interiors are saved choices, just like The
  // Den. Draw their existing assets in the detached room frame: no pick
  // targets, audio or scene state are installed in the owner's preview.
  const original = async (root, room, signal, kind) => {
    await BL.deferred.load(kind === "office" ? "hq-office" : "hq-bedroom");
    signal.throwIfAborted();
    const model = kind === "office" ? BL.headquartersOffice : BL.headquartersBedroom;
    const local = { ...room, x: 0, z: 0, floor: 0, ceiling: room.height, angle: Math.PI };
    model.fit(local);
    const baked = await BL.buildTasks.run(model.build.steps({ work: 0, budget: 4, until: 0 }), "hub", signal);
    signal.throwIfAborted();
    const part = (geometry, at, rotation = { x: 0, y: 0, z: 0 }, parent = root) => {
      if (!geometry) return null;
      const node = createNode({ geometry, position: at ? { ...at } : { x: 0, y: 0, z: 0 }, rotation, sightHidden: true });
      addChild(parent, node);
      return node;
    };
    const yaw = y => ({ x: 0, y: y || 0, z: 0 });
    const walls = baked.walls.map(wall => part(wall.geometry, null, wall.rotation));
    part(baked.floor.geometry, null, baked.floor.rotation);
    part(baked.furniture);
    const bed = part(BL.headquartersModels.mattress(room), { x: home.bed.x, y: 0, z: home.bed.z }, yaw(Math.PI));
    if (kind === "office") {
      part(baked.glass);
      part(baked.art.geometry, baked.art.at, yaw(baked.art.yaw));
      for (const at of baked.lampAt) part(baked.shade, at);
      const phone = part(baked.phone, baked.phoneAt);
      part(baked.dial, baked.dialAt, yaw(0), phone);
      part(baked.handset, baked.handsetAt, yaw(0), phone);
    } else {
      part(baked.fine);
      for (const pic of baked.canvases) part(pic.geometry, pic.at, yaw(pic.yaw));
      part(baked.wardrobeDoor, baked.wardrobeAt, yaw(baked.wardrobeYaw));
      const portrait = part(baked.portrait, baked.portraitAt, yaw(baked.portraitYaw));
      part(baked.portraitArt, null, yaw(0), portrait);
      part(baked.flap.geometry, baked.flap.at, yaw(baked.flap.yaw));
    }
    root.visible = true;
    return (c, s) => {
      walls[0].visible = s < 0;
      walls[1].visible = s > 0;
      walls[2].visible = c >= 0;
      walls[3].visible = c < 0;
    };
  };
  const shell = (room, row, pieces, camera, size, opts) => {
    const backWall = pieces.backWall = createNode();
    const wood = "#633c2b", beam = "#382726", trim = "#df9954";
    const sideGeometry = BL.models.merge(
      BL.models.box({ w: 0.18, h: 3.5, d: 9, color: wood, offset: { x: 0, y: 2.15, z: 0 } }),
      BL.models.box({ w: 0.24, h: 0.14, d: 9, color: beam, offset: { x: 0, y: 3.95, z: 0 } }));
    pieces.artWall = createNode();
    addChild(pieces.artWall, createNode({ geometry: sideGeometry, position: { x: -3.78, y: 0, z: 0 } }));
    pieces.bedWall = createNode({ geometry: sideGeometry, position: { x: 3.78, y: 0, z: 0 } });
    const local = { ...room, x: 0, floor: 0, z: 0, ceiling: room.height, angle: Math.PI };
    row.key = room.roomKey;
    const design = row.layout?.architecture;
    const fittings = design && BL.bedroomDesign.valid(design);
    const root = row.layout?.palette ? BL.mainRoom.dress(local, { ...row, portable: true, privatePreview: true }, pieces, camera, size) : createNode();
    const interior = row.layout?.interior && row.art;
    if (interior) {
      BL.roomArt.install(root, BL.roomData.forDisplay(row.art));
      root.artLights?.preview(opts);
    }
    root.visible = true;
    const parts = [], plank = (x, y, z, w, h, d, color, emissive = 0) =>
      parts.push(BL.models.box({ w, h, d, color, emissive, offset: { x, y, z } }));
    // Local previews install their validated art after the shell is built.
    // Keep the same level rock underneath rugs and other floor decoration.
    if (interior || row.previewInterior) {
      // Terrain material P.floor. The box builder takes hex colours.
      const rock = "#" + BL.terrain.PALETTE[9].map(v => v.toString(16).padStart(2, "0")).join("");
      plank(0, -0.1, 0, room.width, 0.2, room.depth, rock);
      plank(0, -0.1, -4.9, room.corridorWidth, 0.2, 0.8, rock);
    } else {
      for (let i = 0; i < 18; i++)
        plank(0, -0.1, i * 0.5 - 4.25, 7.5, 0.2, 0.49, ["#936246", "#89593f", "#976647"][i % 3]);
      plank(0, -0.1, -4.9, room.corridorWidth, 0.2, 0.8, wood);
    }
    for (const side of [-1, 1]) {
      plank(side * 3.76, 0.2, 0, 0.18, 0.4, 9, beam);
      plank(side * 3.76, 0.43, 0, 0.18, 0.06, 9, trim);
      plank(side * 2.55, 0.15, -4.5, 2.5, 0.3, 0.18, beam);
    }
    const floor = createNode({ geometry: BL.models.merge(...parts) });
    parts.length = 0;
    for (const side of [-1, 1]) {
      plank(side * 2.41, 1.95, 4.5, 2.98, 3.9, 0.25, wood);
      plank(side * 0.93, 1.8, 4.35, 0.12, 1.7, 0.15, beam);
    }
    plank(0, 0.5, 4.5, 2, 1, 0.25, wood);
    plank(0, 3.25, 4.5, 2, 1.3, 0.25, wood);
    if (fittings) {
      // Only the owner's design enters this detached scene. Its controls
      // cannot send commands, register colliders or join a live room.
      const aperture = { x: 0, y: 1.8, z: 4.45, angle: Math.PI, width: 1.86, height: 1.6, flare: { edge: 4.5 } };
      const site = pieces.architecture = BL.bedroomArchitecture.create(backWall, local, aperture, design);
      // Cut away the near wall to keep the approach and furniture visible.
      if (site.partition) {
        site.partition.group.visible = false;
        // Keep the wall footprint visible when cutting away the tall panels.
        const half = room.corridorWidth / 2, w = room.width / 2 - half;
        for (const side of [-1, 1]) addChild(root, createNode({
          geometry: BL.models.box({ w, h: 0.13, d: BL.bedroomDesign.partitionHalf * 2, color: trim }),
          position: { x: side * (half + w / 2), y: 0.065, z: -site.partition.depth }
        }));
      }
      if (site.circuit) {
        opts.lights = new Float32Array(BL.bedroomDesign.MAX_LIGHTS * 8);
        opts.lightCount = 0;
        site.circuit.light(opts);
      }
    } else {
      plank(0, 1.8, 4.52, 1.86, 1.6, 0.08, "#8ad6eb", 0.45);
      plank(0, 1.8, 4.4, 0.07, 1.6, 0.12, beam);
    }
    plank(0, 1, 4.29, 2.2, 0.12, 0.38, trim);
    plank(0, 3.95, 4.5, 7.8, 0.14, 0.32, beam);
    backWall.geometry = BL.models.merge(...parts);
    const bag = pieces.interiors?.sleepingBag;
    pieces.bed = createNode({ geometry: bag ? BL.bedroomInteriors.sleeper() : BL.headquartersModels.mattress(room) });
    if (pieces.interiors?.bunk) {
      const frame = createNode({ geometry: BL.headquartersModels.bunkFrame() });
      const top = createNode({ geometry: pieces.bed.geometry, position: { x: 0, y: BL.headquartersModels.BUNK.upper, z: 0 } });
      addChild(pieces.bed, frame, top);
    }
    position(pieces, "bed", (root.studyPlacements || row.placements)?.bed || BL.roomPlacement.defaults(row.layout, row.key, bag).bed);
    addChild(root, floor, backWall, pieces.artWall, pieces.bedWall, pieces.bed);
    return root;
  };

  // One private scene for the whole session. Slot changes replace its
  // contents. No drag, reset, history step or selection touches the island.
  const open = ({ room, row, label, rendererKind, state, start, owner, laptop, write, occupied, closed }) => {
    const profile = start !== undefined;
    const dialog = document.createElement("dialog");
    dialog.className = "room-editor";
    dialog.setAttribute("aria-label", "Bedroom editor");
    dialog.innerHTML = '<header><div><small></small><h2></h2></div><button class="room-manage-button">Manage</button><button aria-label="Close editor">×</button></header>' +
      '<article><figure><div class="room-view"><canvas aria-label="Bedroom. Drag empty space to orbit. Scroll or pinch to zoom. Shift-drag or slide two fingers to pan."></canvas>' +
      '<div class="room-corners" hidden aria-hidden="true"><i></i><i></i><i></i><i></i></div></div>' +
      '<nav class="room-camera" aria-label="Camera controls">' +
      '<button aria-label="Rotate view left" title="Rotate view left">↶</button><button aria-label="Rotate view right" title="Rotate view right">↷</button>' +
      '<button aria-pressed="false" title="Zoom in to pan. Shift-drag or use two fingers for a shortcut." disabled>Pan</button>' +
      '<button aria-label="Zoom out" title="Zoom out">−</button><span></span><button aria-label="Zoom in" title="Zoom in">+</button>' +
      '<button>Reset view</button></nav>' +
      '<label class="room-slice" hidden><span>View height</span><input type="range" min="0.75" step="0.25" aria-label="View height"><span class="room-slice-value"></span></label><figcaption></figcaption></figure>' +
      '<section><label>Layout<select aria-label="Layout"></select></label>' +
      '<div class="room-items"><label>Furniture<select aria-label="Furniture"></select></label>' +
      '<p>Drag empty space to orbit. Drag an item to move it or a corner to turn it.</p><div class="room-axes"></div>' +
      '<label class="room-snap"><input type="checkbox"> Snap to 25 cm grid</label>' +
      '<nav><button>Undo</button><button>Redo</button><button>Reset item</button></nav></div>' +
      '<div class="room-manage"><label>Layout name<input type="text" maxlength="32"></label>' +
      '<nav><button>Rename</button><button>Duplicate</button></nav>' +
      '<button>Restore repository layout</button><button>Delete layout</button></div>' +
      '<output role="status"></output><nav><button>Cancel</button><button class="room-apply">Confirm</button></nav></section></article>';
    const [manage, close, undo, redo, reset, rename, duplicate, restore, remove, cancel, confirm] = dialog.querySelectorAll("header button, section button");
    const version = document.createElement("button");
    version.hidden = true;
    dialog.querySelector("output").before(version);
    const [left, right, pan, out, percent, into, resetView] = dialog.querySelector(".room-camera").children;
    const [layouts, furniture] = dialog.querySelectorAll("select"), [snap, name] = dialog.querySelectorAll("section input");
    const slice = dialog.querySelector(".room-slice"), sliceHeight = slice.querySelector("input"), sliceValue = slice.querySelector(".room-slice-value");
    const initialSlice = Math.max(0.75, room.height - 1);
    sliceHeight.max = room.height;
    sliceHeight.value = initialSlice;
    const panel = dialog.querySelector("section"), items = panel.querySelector(".room-items"), details = panel.querySelector(".room-manage");
    BL.shown.watch("room", panel, items, details);
    const note = panel.querySelector("output"), canvas = dialog.querySelector("canvas"), caption = dialog.querySelector("figcaption");
    const handles = dialog.querySelector(".room-corners");
    const hint = items.querySelector("p"), editHint = hint.textContent;
    dialog.querySelector("small").textContent = label;
    const heading = dialog.querySelector("h2");
    if (!state) heading.textContent = "Your room here";
    manage.hidden = panel.hidden = !state;
    const fields = {};
    for (const [key, title, max] of [["x", "Across (m)", 3.75], ["z", "Depth (m)", 4.5], ["yaw", "Turn (°)", 360]]) {
      const label = document.createElement("label"), input = document.createElement("input");
      input.type = "number"; input.min = -max; input.max = max; input.step = "any";
      input.inputMode = "decimal"; label.append(title, input); items.querySelector(".room-axes").append(label); fields[key] = input;
    }
    for (const type of ["pointerdown", "mousedown", "touchstart", "keydown", "wheel"])
      dialog.addEventListener(type, e => e.stopPropagation());
    document.body.append(dialog);
    dialog.showModal();
    const camera = createCamera({ orthoMix: 1, orthoHeight: 11 });
    const initialAngle = 0.33, initialPitch = Math.atan2(16, 12);
    let angle = initialAngle, pitch = initialPitch, zoom = 1, panning = false, height, c, s, rise, run;
    camera.target.y = 1.4;
    const opts = { clear: [0.072, 0.09, 0.103], ambientFloor: 0.52, shadowExtent: 7,
      light: { x: 0.4, y: 0.8, z: -0.447 }, shadowStrength: 0.48, bloomStrength: 0.22 };
    const past = [], future = [];
    let renderer, root, pieces = {}, frame = 0, disposed = false, busy = false, drag;
    let simple = BL.roomPlacement.simpleStudy(row?.layout, row?.laptop);
    let index, id, draft, reviewing, managing = false, action = "", taken = "", selectedTaken = false;
    let baseline = {}, plan = {}, changes = {}, changed = [], savedPast = [], savedFuture = [];
    const warn = e => { e.preventDefault(); e.returnValue = true; };
    // Project handles from the same camera basis used to turn and move.
    // Invert the pitch foreshortening to measure turns in the item's plane.
    let cx, cy;
    const corners = Array.from(handles.children, node => ({ node, x: 0, y: 0 }));
    const project = () => {
      handles.hidden = panning || items.hidden || !!action || !Number.isFinite(draft.x + draft.z + draft.yaw);
      if (handles.hidden) return;
      const { w, d, y, offset = 0 } = dimensions(id, simple), scale = canvas.clientHeight / camera.orthoHeight;
      const a = draft.yaw * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a);
      const dx = draft.x - camera.target.x, dz = draft.z - camera.target.z;
      cx = canvas.clientWidth / 2 - scale * (c * dx + s * dz);
      cy = canvas.clientHeight / 2 - scale * (rise * (c * dz - s * dx) + run * (y + (id === "bed" && pieces.interiors?.bunk ? BL.headquartersModels.BUNK.upper : 0) - camera.target.y));
      handles.classList.toggle("blocked", note.classList.contains("blocked"));
      for (let i = 0; i < 4; i++) {
        const u = offset + (i & 1 ? w : -w), v = i & 2 ? d : -d, corner = corners[i];
        const x = u * cos + v * sin, z = v * cos - u * sin;
        corner.x = cx - scale * (c * x + s * z);
        corner.y = cy - scale * rise * (c * z - s * x);
        corner.node.style.transform = "translate(" + corner.x + "px," + corner.y + "px)";
      }
    };
    const release = () => {
      pieces.loading?.abort();
      pieces.interiors?.dispose();
      pieces.architecture?.dispose();
      // The detached renderer belongs only to this preview. Its old
      // geometry and panels are all dead when the layout is replaced.
      if (root && !disposed) renderer.releaseUnused(new Set());
      pieces = {};
      opts.lightCount = 0;
      root = null;
    };
    const dispose = () => {
      if (disposed) return;
      disposed = true;
      window.removeEventListener("beforeunload", warn);
      dirtyEditors.delete(warn);
      cancelAnimationFrame(frame);
      observer.disconnect();
      release();
      renderer?.dispose();
      dialog.close(); dialog.remove(); closed?.();
    };
    const unavailable = () => {
      release();
      pieces.fallback = true;
      redraw();
    };
    const loadBuild = async (kind, signal) => {
      const title = ({den:"The Den", stone:"Stone room", office:"The Office", bedroom:"Original bedroom", hearth:"Fireside room"})[kind] || "Original room";
      caption.textContent = "Loading " + title.toLowerCase() + "…";
      try {
        const build = kind === "den" ? den : kind === "stone" ? stone : kind === "office" || kind === "bedroom" ? (root, room, signal) => original(root, room, signal, kind) : BL.hq21.preview;
        const view = await build(root, room, signal);
        if (signal.aborted) return;
        pieces.view = view;
        caption.textContent = "Private preview · " + title;
        redraw();
      } catch {
        if (!signal.aborted) unavailable();
      }
    };
    const draw = () => {
      frame = 0;
      if (!renderer || disposed) return;
      if (!root && builtIn(row) && !pieces.fallback && rendererKind === "webgl2") {
        root = createNode();
        pieces.loading = new AbortController();
        loadBuild(builtIn(row), pieces.loading.signal);
      } else if (!root) {
        root = shell(room, row, pieces, camera, renderer.size, opts);
        let count = 0;
        BL.scene.traverseVisible(root, node => { if (node.geometry) count++; });
        const lights = opts.lightCount || 0;
        const blocked = !state && BL.roomPlacement.conflict(row.layout, row.placements, room.roomKey);
        caption.textContent = builtIn(row) || row.layout.interior && !row.art ? "Custom preview unavailable · Standard room shown" :
          blocked ? BL.roomPlacement.name(blocked, row.layout) + " · " +
          obstruction(blocked, row.placements[blocked], row.layout, row.placements, room.roomKey) :
          "Private preview · " + count + " meshes · " + lights + (lights === 1 ? " light" : " lights");
      }
      if (pieces.loading) pieces.view?.(c, s, camera.position);
      else {
        pieces.backWall.visible = c >= 0;
        pieces.artWall.visible = s > 0;
        pieces.bedWall.visible = s < 0;
      }
      // Slice only this detached renderer. The source art, its full bounds,
      // collision checks and the live room never change with the camera.
      slice.hidden = !(row.layout?.interior && row.art);
      const cut = Number(sliceHeight.value), full = cut >= room.height;
      const heightLabel = full ? "Full room" : cut.toFixed(2) + " m";
      sliceValue.textContent = heightLabel;
      sliceHeight.setAttribute("aria-valuetext", heightLabel);
      opts.cutawayMaxY = slice.hidden || full ? 1e6 : cut;
      if (state) {
        // A selection change can arrive before the previous piece drew.
        // Reconcile all changed nodes, including a whole-draft cancellation.
        if (id) {
          pieces.drawn ||= {};
          for (const key in plan) {
            const p = key === id ? draft : plan[key].position;
            if (p !== pieces.drawn[key] && Number.isFinite(p.x + p.z + p.yaw)) {
              position(pieces, key, p);
              pieces.drawn[key] = p;
            }
          }
        }
        project();
      }
      let rendered;
      try { rendered = renderer.render(root, camera, opts); }
      catch (error) {
        if (!root.hearthPreview) throw error;
        unavailable();
        return;
      }
      if (!rendered) {
        if (renderer.failure) dispose();
        else redraw();
      }
    };
    const redraw = () => { if (!frame && !disposed) frame = requestAnimationFrame(draw); };
    const setPan = on => {
      panning = on;
      pan.setAttribute("aria-pressed", String(on));
      canvas.classList.toggle("panning", on);
      hint.textContent = on ? "Drag anywhere to pan. Tap Pan again to move furniture." : editHint;
      redraw();
    };
    const updateView = () => {
      c = Math.cos(angle); s = Math.sin(angle);
      rise = Math.sin(pitch); run = Math.cos(pitch);
      camera.orthoHeight = height / zoom;
      camera.position.x = camera.target.x + 20 * run * s;
      camera.position.y = camera.target.y + 20 * rise;
      camera.position.z = camera.target.z - 20 * run * c;
      percent.textContent = Math.round(zoom * 100) + "%";
      out.disabled = zoom <= 0.75;
      into.disabled = zoom >= 3;
      pan.disabled = zoom <= 1;
      if (pan.disabled && panning) setPan(false);
      redraw();
    };
    const observer = new ResizeObserver(() => {
      if (!canvas.clientWidth) return;
      try { renderer ||= (rendererKind === "canvas2d" ? BL.canvasRenderer : BL.glRenderer).createRenderer(canvas, { quality: "medium" }); }
      catch { dispose(); return; }
      renderer.resize();
      // A tall phone viewport must fit the diagonal as the room turns.
      const span = Math.hypot(room.width, room.depth) + 0.65;
      height = Math.max(12.8, span * canvas.clientHeight / canvas.clientWidth);
      updateView();
    });
    observer.observe(canvas);
    canvas.addEventListener("webglcontextlost", dispose);
    const requestClose = () => {
      if (busy || drag) return;
      if (!changed.length) return dispose();
      if (action === "discard") return cancel.click();
      action = "discard";
      refresh();
      cancel.focus();
    };
    // Repeated native close requests can become non-cancelable. Own Escape
    // while the draft is open and release the scene on any native close.
    dialog.onkeydown = e => {
      if (e.key !== "Escape" || e.isComposing || e.defaultPrevented) return;
      e.preventDefault();
      if (!e.repeat) requestClose();
    };
    dialog.oncancel = e => { e.preventDefault(); requestClose(); };
    dialog.onclose = dispose;
    close.onclick = requestClose;

    const initial = key => BL.roomPlacement.defaults(row.layout, room.roomKey, simple)[key];
    // A study can hide an ordinary override behind its default. Carry that
    // original position through Undo, even across a completed save.
    const positions = () => {
      const shown = simple ? BL.roomPlacement.studyPlacements(row.layout, row.placements, room.roomKey) : row.placements;
      baseline = {};
      for (const option of furniture.options) {
        const key = option.value;
        baseline[key] = { position: shown[key] || initial(key) };
        if (simple && !shown[key] && row.placements[key]) baseline[key].stored = row.placements[key];
      }
      plan = { ...baseline };
      draft = id && plan[id].position;
    };
    const entry = () => {
      if (draft === plan[id].position || same(draft, plan[id].position)) return plan[id];
      return same(draft, baseline[id].position) ? baseline[id] : { position: draft };
    };
    // Only a completed drag, reset or numeric edit is an undo step.
    const record = () => {
      const before = plan[id], after = entry();
      if (after === before) return;
      plan[id] = after;
      if (reviewing) return;
      if (past.length === HISTORY) past.shift();
      past.push({ id, before, after });
      future.length = 0;
    };
    const resetHistory = () => {
      past.length = future.length = 0;
      savedPast = []; savedFuture = [];
    };
    // Use the same mesh picker as the island, scoped to this private scene.
    // A desk above a rug wins the ray at the visible surface, even after a turn.
    const ray = {};
    const pick = (x, y) => {
      if (!pieces.picker) {
        const targets = [];
        for (const key in home) if (BL.roomPlacement.present(row.layout, key, simple)) {
          const owner = { key };
          if (pieces[key]) targets.push({ node: pieces[key], owner });
          if (key === "bed" || simple && key === "worktop")
            for (const node of pieces[key].children) targets.push({ node, owner });
          const nodes = pieces.interiors?.furnitureNodes?.[key] || (key === "worktop" && pieces.interiors?.worktopNodes);
          if (nodes) for (const node of nodes) targets.push({ node, owner });
        }
        pieces.picker = BL.weaponTargets.create(targets);
        pieces.hit = {};
      }
      renderer.ray(x, y, camera, ray);
      return pieces.picker.ray(pieces.hit, ray.ox, ray.oy, ray.oz, ray.dx, ray.dy, ray.dz, camera.far) ? pieces.hit.owner.key : "";
    };
    const active = () => !state.retained && index === state.active;
    const occupiedChange = () => {
      for (let i = 0; i < changed.length; i++) if (occupied(changed[i])) return changed[i];
      return "";
    };
    const problem = () => {
      const result = BL.roomPlacement.arrange(row.layout, row.placements, room.roomKey, simple, changes);
      if (result.reason) return BL.roomPlacement.name(result.id, row.layout, simple) + " · " + result.reason;
      return taken ? BL.roomPlacement.name(taken, row.layout, simple) + " is occupied" : "";
    };
    const refresh = (message = "", typing = false) => {
      const discarding = action === "discard";
      const locked = busy || !!drag, editing = (active() || reviewing) && !managing && !!id;
      changes = {};
      if (editing) for (const key in plan) {
        const next = key === id ? entry() : plan[key], saved = baseline[key];
        // Undo can change only the ordinary placement behind a study default.
        if (!same(next.position, saved.position) || !!next.stored !== !!saved.stored ||
            next.stored && !same(next.stored, saved.stored)) changes[key] = next;
      }
      const wasDirty = changed.length > 0;
      changed = Object.keys(changes);
      const dirty = changed.length > 0;
      if (dirty && !wasDirty) { dirtyEditors.add(warn); window.addEventListener("beforeunload", warn); }
      if (!dirty && wasDirty) { dirtyEditors.delete(warn); window.removeEventListener("beforeunload", warn); }
      taken = occupiedChange();
      selectedTaken = editing && !!occupied(id);
      const reason = !discarding && (dirty ? problem() :
        reviewing && obstruction(id, draft, row.layout, row.placements, room.roomKey));
      items.hidden = !editing;
      details.hidden = !managing || !!state.retained || state.slots[index].linked !== undefined;
      close.disabled = locked;
      manage.hidden = profile || !!state.retained || reviewing || !id && !builtIn(row) && active() && !action;
      heading.textContent = profile ? "Saved layouts" : managing ? "Manage layouts" : "Arrange room";
      manage.textContent = managing ? "Done" : "Manage";
      manage.disabled = locked || dirty || !!action;
      layouts.disabled = locked || dirty || !!action;
      furniture.disabled = locked || discarding || reviewing;
      for (const key in fields) {
        fields[key].disabled = locked || discarding;
        if (!typing && id) fields[key].value = !Number.isFinite(draft[key]) ? "" :
          key === "yaw" ? Math.round(draft[key] * 100) / 100 : draft[key];
      }
      undo.disabled = locked || discarding || reviewing || !past.length;
      redo.disabled = locked || discarding || reviewing || !future.length;
      reset.disabled = locked || discarding || !id || same(draft, initial(id));
      snap.disabled = locked || discarding;
      for (const button of [name, rename, duplicate, remove, restore]) button.disabled = busy || !!action;
      duplicate.disabled ||= (state.slotCount ?? state.slots.length) >= 3;
      rename.disabled ||= name.value.trim() === state.slots[index].name;
      const slot = state.slots[index], fixed = !!slot.base.builtIn;
      duplicate.hidden = fixed || !!slot.base.interior;
      remove.hidden = active() || fixed || (state.denOwner || state.original || state.stored !== undefined) && slot.repository === "" ||
        state.slots[state.active]?.linked === index;
      version.hidden = !profile || !slot.savedId && (!slot.receipt || !slot.art);
      version.disabled = locked || !!action;
      version.textContent = slot.savedId ? "Remove saved version" : "Save version";
      restore.hidden = !active() || fixed || !!slot.base.interior;
      confirm.parentNode.hidden = !action && !editing && active();
      cancel.textContent = discarding ? "Keep editing" : "Cancel";
      confirm.classList.toggle("room-apply", !discarding);
      confirm.textContent = discarding ? "Discard changes" : action || reviewing ? "Confirm" : editing ? "Save layout" : "Use layout";
      cancel.disabled = locked || !dirty && !action && active();
      const repair = profile && state.conflict?.index === index;
      const selecting = !action && !editing && !active() || action === "select";
      confirm.disabled = locked || selecting && (slot.locked || !!slot.base.interior && !slot.art) || repair || !!reason || editing && !dirty || !action && !editing && active();
      note.textContent = busy ? "Saving…" : discarding ? "Discard all unsaved furniture changes?" : reason || message || (repair ? "Visit your room to review this update." :
        !action && !active() && slot.locked ? "Preview only · This layout is outside your current room allowance." :
        profile && active() ? "Active layout · Drag to look around." :
        managing && state.original && !state.slots.some(s => s.base.builtIn === state.original.kind) ? "Free a slot to add " + state.original.name + "." :
        reviewing && state.conflict.relocation ? "Position clear · Saves this layout only." :
        reviewing ? "Adjust the item to accept the update." :
        dirty ? changed.length + (changed.length === 1 ? " unsaved item" : " unsaved items") +
          (selectedTaken ? " · Selected item is occupied" : " · Private preview") :
        selectedTaken ? "This item is occupied" : !active() ? "Preview only · Your room is unchanged." : managing && state.stored === undefined ? state.slots.length + " of 3 layouts" :
        builtIn(row) || row.layout.interior ? "Fixed furnishings · Drag to look around." : "Position clear");
      note.classList.toggle("blocked", !!reason || discarding || selectedTaken);
      redraw();
    };
    const show = (next, message = "", keepManaging = false) => {
      release();
      index = next;
      const slot = state.slots[index];
      reviewing = !profile && !!state.conflict && index === (state.conflict.index ?? 0);
      const design = reviewing ? state.conflict : slot;
      // A pending conflict is against the ordinary room. Show that room
      // so even a cabinet or rocker omitted by the study can be repaired.
      const layout = reviewing ? { ...design.base, study: false } : design.base;
      row = { owner, laptop: laptop && !reviewing, layout, art: slot.art, placements: design.placements, builtIn: state.builtIn };
      layouts.replaceChildren();
      for (const [i, entry] of state.slots.entries())
        layouts.add(new Option(entry.name + (!state.retained && i === state.active ? " · Active" : ""), i));
      layouts.selectedIndex = index;
      name.value = slot.name;
      simple = BL.roomPlacement.simpleStudy(row.layout, row.laptop);
      furniture.replaceChildren();
      for (const key in home) if (BL.roomPlacement.present(row.layout, key, simple) &&
          (reviewing && design.item === key || BL.bedroomInteriors || key !== "sofa" && key !== "rocker" && key !== "fireplace"))
        furniture.add(new Option(BL.roomPlacement.name(key, row.layout, simple), key));
      id = profile ? "" : reviewing ? design.item : furniture.value;
      furniture.value = id;
      positions();
      managing = !profile && !reviewing && (keepManaging || active() && !id && !builtIn(row));
      action = "";
      refresh(message);
    };
    const ask = (operation, question) => {
      action = operation;
      refresh(question);
      confirm.focus();
    };
    const submit = async operation => {
      if (busy || drag) return;
      const arranging = operation === "arrange";
      if ((arranging || operation === "resolve") && (!changed.length || occupiedChange() || problem())) { refresh(); return; }
      // Keep a single placement compatible with pages and Workers on either
      // side of a rollout. Never split a multi-piece save into writes.
      const single = arranging && changed.length === 1;
      const slot = state.slots[index];
      const data = operation === "saveVersion" ? { copy: { action: "import", source: slot.receipt, version: state.stored } } :
        operation === "removeVersion" ? { copy: { action: "delete", id: slot.savedId, version: state.stored } } :
        single ? { item: changed[0], ...changes[changed[0]] } : arranging ? { changes } :
        operation === "resolve" ? { item: id, position: draft } : { name: name.value.trim() };
      busy = true; refresh();
      try {
        state = await write({ operation: single ? "place" : operation, index, ...data,
          version: state.version, room: state.room, action: "layout" });
      } catch {
        if (!disposed) {
          busy = false;
          if (action === "restore") show(index, "Couldn’t restore. Reopen to refresh.");
          else { action = ""; refresh("Couldn’t save. Check the room and try again."); }
        }
        return;
      }
      if (disposed) return;
      busy = false;
      if (arranging) {
        row.placements = state.slots[index].placements;
        positions();
        savedPast = past.slice();
        savedFuture = future.slice();
        refresh("Layout saved");
      } else {
        if (["restore", "resolve", "select"].includes(operation)) resetHistory();
        // Import guards the private library. Another tab may have moved
        // or removed the linked slot while the confirmation was open.
        const linked = operation === "saveVersion" ? state.slots.findIndex(entry =>
          entry.linked === undefined && entry.base.interior && (entry.file || "room-data.json") === (slot.file || "room-data.json")) : -1;
        show(operation === "duplicate" ? (state.slotCount ?? state.slots.length) - 1 : operation === "rename" ? index : linked >= 0 ? linked :
          operation === "resolve" ? state.conflict?.index ?? index : state.active,
          "Saved", managing && operation !== "select");
      }
    };
    const previewStep = (from, to) => {
      const step = from.pop();
      to.push(step);
      id = furniture.value = step.id;
      plan[id] = from === past ? step.before : step.after;
      draft = plan[id].position;
      refresh();
    };
    layouts.onchange = () => show(layouts.selectedIndex, "", managing);
    manage.onclick = () => { action = ""; managing = !managing; name.value = state.slots[index].name; refresh(); };
    name.oninput = () => { action = ""; refresh(); };
    rename.onclick = () => submit("rename");
    duplicate.onclick = () => submit("duplicate");
    remove.onclick = () => ask("delete", "Delete " + state.slots[index].name + "?");
    version.onclick = () => state.slots[index].savedId ?
      ask("removeVersion", "Remove this private version? The displayed room stays as it is.") :
      ask("saveVersion", "Keep a private version to use after this file changes?");
    restore.onclick = () => {
      const slot = state.slots[index];
      row = { owner, laptop, layout: slot.repository ? slot.pending?.base || slot.base : state.source, placements: {}, builtIn: state.builtIn };
      release();
      id = "";
      ask("restore", "Restore the repository design? Everyone will return to the hall.");
    };
    undo.onclick = () => previewStep(past, future);
    redo.onclick = () => previewStep(future, past);
    reset.onclick = () => { draft = initial(id); record(); refresh(); };
    cancel.onclick = () => {
      if (action === "discard") {
        action = "";
        refresh();
        (furniture.disabled ? close : furniture).focus();
      } else if (action === "restore") show(index);
      else if (action) { action = ""; refresh(); }
      else if (!active() && !changed.length) {
        if (state.retained) dispose();
        else show(state.active);
      } else {
        plan = { ...baseline };
        draft = plan[id].position;
        past.splice(0, past.length, ...savedPast);
        future.splice(0, future.length, ...savedFuture);
        refresh("Changes cancelled");
      }
    };
    confirm.onclick = () => {
      if (action === "discard") dispose();
      else if (action) submit(action);
      else if (reviewing) submit("resolve");
      else if (!active()) ask("select", "Switch to " + state.slots[index].name + "? Everyone will return to the hall.");
      else submit("arrange");
    };
    const select = key => {
      record();
      id = furniture.value = key;
      draft = plan[key].position;
      refresh();
    };
    furniture.onchange = () => select(furniture.value);
    const round = n => snap.checked ? Math.round(n * 4) / 4 : Math.round(n * 100) / 100;
    const edit = () => {
      draft = { x: round(fields.x.valueAsNumber), z: round(fields.z.valueAsNumber), yaw: fields.yaw.valueAsNumber };
      refresh("", true);
    };
    for (const key in fields) {
      fields[key].oninput = edit;
      fields[key].onchange = () => { record(); refresh(); };
    }
    snap.onchange = () => { edit(); record(); refresh(); };
    // Camera gestures never call the layout writer or enter undo history.
    // Zoom toward the pointer or selection and return to centre at 100%.
    let viewDrag, pinch;
    // Translate the target opposite the drag in the current camera's ground
    // plane. Use the original grab point so clamping never accumulates drift.
    const panBy = (x, z, dx, dy) => {
      const scale = height / canvas.clientHeight;
      camera.target.x = clamp(x + scale * (c * dx - s * dy / rise), -room.width / 2, room.width / 2);
      camera.target.z = clamp(z + scale * (s * dx + c * dy / rise), -room.depth / 2, room.depth / 2);
      updateView();
    };
    const magnify = (value, x, y) => {
      const next = clamp(value, 0.75, 3);
      if (!height || next === zoom) return;
      const target = camera.target;
      if (next <= 1) target.x = target.z = 0;
      else if (next < zoom) {
        const k = (next - 1) / (zoom - 1);
        target.x *= k; target.z *= k;
      } else {
        const k = 1 - Math.max(1, zoom) / next;
        if (x !== undefined) {
          const rect = canvas.getBoundingClientRect(), scale = camera.orthoHeight / rect.height;
          const right = (x - rect.left - rect.width / 2) * scale, up = (rect.top + rect.height / 2 - y) * scale / rise;
          target.x = clamp(target.x - k * (c * right + s * up), -3.75, 3.75);
          target.z = clamp(target.z + k * (c * up - s * right), -4.5, 4.5);
        } else if (!handles.hidden) {
          target.x += k * (draft.x - target.x);
          target.z += k * (draft.z - target.z);
        }
      }
      zoom = next;
      updateView();
    };
    const rotate = delta => {
      if (drag || viewDrag || pinch) return;
      angle += delta;
      updateView();
    };
    left.onclick = () => rotate(-Math.PI / 6);
    right.onclick = () => rotate(Math.PI / 6);
    pan.onclick = () => { if (!drag && !viewDrag && !pinch) setPan(!panning); };
    pan.onkeydown = e => {
      if (!panning || drag || viewDrag || pinch) return;
      const x = (e.key === "ArrowLeft") - (e.key === "ArrowRight");
      const y = (e.key === "ArrowUp") - (e.key === "ArrowDown");
      if (!x && !y) return;
      e.preventDefault();
      panBy(camera.target.x, camera.target.z, 40 * x / zoom, 40 * y / zoom);
    };
    out.onclick = () => { if (!drag && !viewDrag && !pinch) magnify(zoom / 1.25); };
    into.onclick = () => { if (!drag && !viewDrag && !pinch) magnify(zoom * 1.25); };
    sliceHeight.oninput = redraw;
    resetView.onclick = () => {
      if (drag || viewDrag || pinch) return;
      angle = initialAngle; pitch = initialPitch; zoom = 1;
      camera.target.x = camera.target.z = 0;
      sliceHeight.value = initialSlice;
      updateView();
    };
    canvas.oncontextmenu = e => e.preventDefault();
    canvas.addEventListener("wheel", e => {
      e.preventDefault();
      if (drag || viewDrag || pinch) return;
      const pixels = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.clientHeight : 1);
      magnify(zoom * Math.exp(-pixels * (e.ctrlKey ? 0.009 : 0.0018)), e.clientX, e.clientY);
    }, { passive: false });
    canvas.onpointerdown = e => {
      if (!root || pinch || e.button !== 0 && e.button !== 2 && !(e.button === 1 && zoom > 1)) return;
      const first = drag || viewDrag;
      if (first) {
        if (e.pointerType !== "touch" || !first.touch || first.pointer === e.pointerId) return;
        canvas.setPointerCapture(e.pointerId);
        const a = first.touch, b = { x: e.clientX, y: e.clientY };
        const rect = canvas.getBoundingClientRect(), midX = rect.left + rect.width / 2, midY = rect.top + rect.height / 2;
        pinch = { first: first.pointer, second: e.pointerId, a, b, zoom, midX, midY,
          x: camera.target.x, z: camera.target.z, distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
          startX: ((a.x + b.x) / 2 - midX) / Math.max(1, zoom), startY: ((a.y + b.y) / 2 - midY) / Math.max(1, zoom) };
        viewDrag = null;
        if (drag || first.blocked && first.original !== id) {
          id = furniture.value = first.original;
          draft = first.beforeSelection;
          drag = null;
          refresh();
        }
        return;
      }
      if (!e.isPrimary) return;
      const touch = e.pointerType === "touch" ? { x: e.clientX, y: e.clientY } : null;
      const rect = canvas.getBoundingClientRect(), x = e.clientX - rect.left, y = e.clientY - rect.top;
      const panView = zoom > 1 && e.button !== 2 && (panning || e.shiftKey || e.button === 1);
      if (e.button === 1) e.preventDefault();
      // A canvas press can precede the numeric field's change event.
      if (items.contains(document.activeElement)) document.activeElement.blur();
      const editing = !panView && state && !items.hidden && !busy && !action && e.button === 0;
      // Keep the middle draggable even when all four touch targets overlap
      // on a narrow desk in a short viewport.
      const radius = Math.min(e.pointerType === "mouse" ? 12 : 21, Math.hypot(x - cx, y - cy));
      const turn = editing && !handles.hidden && corners.some(p => Math.hypot(x - p.x, y - p.y) <= radius);
      const key = turn ? id : editing && pick(x, y);
      const original = id, beforeSelection = draft;
      const blocked = key && key !== id && reviewing;
      if (key && key !== id && !blocked) select(key);
      if (!key || blocked || occupied(key) || !Number.isFinite(draft.x + draft.z + draft.yaw)) {
        if (key && !touch) return;
        canvas.setPointerCapture(e.pointerId);
        viewDrag = { pointer: e.pointerId, touch, x: e.clientX, y: e.clientY, angle, pitch,
          panView, tx: camera.target.x, tz: camera.target.z, blocked: !!key, original, beforeSelection };
        return;
      }
      canvas.setPointerCapture(e.pointerId);
      drag = { pointer: e.pointerId, touch, x: e.clientX, y: e.clientY, before: draft, turn, original, beforeSelection,
        threshold: e.pointerType === "mouse" ? 2 : 5,
        ox: rect.left + cx, oy: rect.top + cy, start: Math.atan2((cy - y) / rise, x - cx) };
      refresh();
    };
    canvas.onpointermove = e => {
      if (pinch) {
        const { first, second, a, b } = pinch;
        if (e.pointerId !== first && e.pointerId !== second) return;
        const point = e.pointerId === first ? a : b;
        point.x = e.clientX; point.y = e.clientY;
        // The point under the two-finger midpoint follows both translation
        // and scale, even when the fingers move together at maximum zoom.
        zoom = clamp(pinch.zoom * Math.hypot(a.x - b.x, a.y - b.y) / pinch.distance, 0.75, 3);
        if (zoom <= 1) {
          camera.target.x = camera.target.z = 0;
          updateView();
        } else panBy(pinch.x, pinch.z, ((a.x + b.x) / 2 - pinch.midX) / zoom - pinch.startX,
          ((a.y + b.y) / 2 - pinch.midY) / zoom - pinch.startY);
        return;
      }
      const held = drag || viewDrag;
      if (held?.pointer !== e.pointerId) return;
      if (held.touch) { held.touch.x = e.clientX; held.touch.y = e.clientY; }
      if (viewDrag) {
        if (viewDrag.blocked) return;
        const dx = e.clientX - viewDrag.x, dy = e.clientY - viewDrag.y;
        if (viewDrag.panView) return panBy(viewDrag.tx, viewDrag.tz, dx / zoom, dy / zoom);
        angle = viewDrag.angle + dx * Math.PI / canvas.clientWidth;
        pitch = clamp(viewDrag.pitch + dy * 1.5 / canvas.clientHeight, 0.52, 1.45);
        updateView();
        return;
      }
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < drag.threshold) return;
      drag.threshold = 0;
      if (drag.turn) {
        const x = e.clientX - drag.ox, y = (drag.oy - e.clientY) / rise;
        if (x * x + y * y < 16) return;
        const delta = Math.atan2(y, x) - drag.start;
        let yaw = Math.round(drag.before.yaw + Math.atan2(Math.sin(delta), Math.cos(delta)) * 180 / Math.PI);
        if (yaw > 360) yaw -= 360;
        if (yaw < -360) yaw += 360;
        draft = { x: drag.before.x, z: drag.before.z, yaw };
        refresh();
        return;
      }
      const scale = camera.orthoHeight / canvas.clientHeight;
      const right = (e.clientX - drag.x) * scale, up = (drag.y - e.clientY) * scale / rise;
      draft = { x: round(drag.before.x - c * right - s * up),
        z: round(drag.before.z - s * right + c * up), yaw: draft.yaw };
      refresh();
    };
    canvas.onpointerup = canvas.onlostpointercapture = canvas.onpointercancel = e => {
      if (pinch && (pinch.first === e.pointerId || pinch.second === e.pointerId)) pinch = null;
      if (viewDrag?.pointer === e.pointerId) viewDrag = null;
      if (drag?.pointer !== e.pointerId) return;
      if (e.type !== "pointerup") draft = drag.before;
      else record();
      drag = null; refresh();
    };
    const step = () => {
      if (state && !items.hidden && !busy && (selectedTaken !== !!occupied(id) || taken !== occupiedChange())) refresh("", true);
    };
    // Follow a new library in an untouched preview. Leave the old version
    // on an edit in progress so the existing save check detects a conflict.
    const sync = next => {
      if (disposed || busy || drag || pinch || viewDrag || !next) return;
      if (!state) {
        const slot = next.slots[next.active];
        if (!slot || !!row.art === !!slot.art && JSON.stringify([row.layout, row.placements, row.builtIn]) ===
          JSON.stringify([slot.base, slot.placements, next.builtIn])) return;
        release();
        row = { ...row, layout: slot.base, art: slot.art, placements: slot.placements, builtIn: next.builtIn };
        redraw();
        return;
      }
      // Moderation can change availability without a library edit. Drop
      // held art even from a closed slot while preserving an unsaved edit.
      for (const slot of state.slots) if (slot.base.interior)
        slot.art = next.slots.find(s => s.base.interior === slot.base.interior)?.art;
      if (state.version === next.version && !!row.art === !!state.slots[index].art &&
          !state.slots.some((slot, i) => slot.locked !== next.slots[i]?.locked)) return;
      const revoked = row.art && !state.slots[index].art;
      if (!revoked && (action || changed.length || managing ||
          items.contains(document.activeElement))) return;
      const prior = state.slots[index].name;
      const found = next.slots.findIndex(slot => slot.name === prior);
      const follow = !profile && index === state.active && !reviewing;
      state = next;
      resetHistory();
      show(follow || found < 0 ? state.active : found);
    };
    if (state) show(start ?? state.conflict?.index ?? state.active);
    return { dispose, step, sync };
  };
  BL.roomEditor = { open, hasUnsavedEdits: () => dirtyEditors.size > 0 };
})();
