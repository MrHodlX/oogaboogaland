(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const { mat4, lerp, sortByKey, sortScratch } = BL.math;
  const { updateWorld, traverseVisible, matrixModeOf, hiddenFromCamera, hiddenFromCutaway } = BL.scene;
  const DEFAULT_SKY = [0.5, 0.52, 0.58];
  const DEFAULT_GROUND = [0.22, 0.2, 0.19];
  // Same indirect-light curve as the mesh shader, before mixing emissive paint.
  const bodyFill = (light) => light * (1 + 0.9 * Math.max(0, 0.86 - light));
  // The depth one face `layer` sorts before the next (view metres): far below anything a stack's layers could be told from.
  const LAYER_DEPTH = 1e-5;
  const MOON_RADIUS = 0.05477;
  // Canvas filters for a hazy moon, a whole pixel of blur each, made once.
  const MOON_BLURS = Array.from({ length: 13 }, (_, px) => px ? `blur(${px}px)` : "none");
  const buildMoonMap = () => {
    const { size, pixels } = BL.moonSurface;
    const map = document.createElement("canvas");
    map.width = map.height = size;
    const ctx = map.getContext("2d"), image = ctx.createImageData(size, size);
    const src = pixels(), dst = image.data;
    for (let i = 0, j = 0; i < src.length; i += 3, j += 4) {
      dst[j] = src[i];
      dst[j + 1] = src[i] * 0.97;
      dst[j + 2] = src[i] * 0.91;
      dst[j + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);
    return map;
  };
  const clipMoonPhase = (ctx, radius, k) => {
    ctx.beginPath();
    ctx.arc(0, 0, radius, -Math.PI / 2, Math.PI / 2);
    ctx.ellipse(0, 0, Math.max(0.001, Math.abs(k) * radius), radius, 0, Math.PI / 2, k >= 0 ? Math.PI * 1.5 : -Math.PI / 2, k < 0);
    ctx.closePath();
    ctx.clip();
  };
  const CUBE_VIEWS = new Float32Array([1, 0, 0, 0, -1, 0, -1, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 1, 0, -1, 0, 0, 0, -1, 0, 0, 1, 0, -1, 0, 0, 0, -1, 0, -1, 0]);
  const ENVIRONMENT_SIZE = 64, ENVIRONMENT_GRID = 4;
  const DEFAULT_MATRIX_APERTURE = new Float32Array([2.5, 3, 0.5, 0]);
  // Shared native Matrix greens, with quantized brightness so ripple pixels
  // never build RGB strings while a shot is crossing the mirror.
  const RIPPLE_GREENS = new Array(96);
  for (let tip = 0; tip < 3; tip++) for (let gain = 0; gain < 16; gain++) for (let odd = 0; odd < 2; odd++) {
    const emission = 0.88 + gain / 15 * 0.25, head = (tip === 2 ? 1 : tip === 1 ? 0.55 : 0) * 0.88;
    const r = Math.round(lerp((odd ? 70 : 24) * emission, 214.2, head));
    const g = Math.min(255, Math.round(lerp((odd ? 255 : 220) * emission, 255, head)));
    const b = Math.round(lerp((odd ? 112 : 74) * emission, 226.95, head));
    RIPPLE_GREENS[(tip * 16 + gain) * 2 + odd] = `rgb(${r},${g},${b})`;
  }
  // One shaded image per surface per frame: the first face drawn sets the surface's light for the frame, so a curved
  // board tessellated into a strip of faces shades once, not once a face. This also shares the first face's Matrix
  // wave tint across that surface for the frame, an accepted Canvas quality trade-off. Light is keyed as the 8-bit values the
  // paint uses (`shade`), so a sun creeping across the sky repaints only when the pixels would change. Eight reusable
  // slots share a 2,097,152-pixel budget, so the largest board (1200x540) fits beside the smaller ones; an evicted
  // slot of the same size keeps its backing store. Oversized surfaces (a Timechain room's 4096x1024 dome) use scratch
  // images outside the small cache. The dome and floor interleave in depth order: one slot would
  // repeatedly evict the other. Allocate the second only when both are on screen in the same frame.
  const createSurfaceShadeCache = (paint) => {
    const MAX_PIXELS = 2048 * 1024;
    const entries = Array.from({ length: 8 }, () => ({ canvas: null, context: null, geometry: null, source: null, pixels: 0, used: 0, frame: -1,
      version: 0, w: 0, h: 0, sourceW: 0, sourceH: 0, br: 0, bg: 0, bb: 0, r: 0, g: 0, b: 0, ar: 0, ag: 0, ab: 0 }));
    const scratch = () => ({ canvas: null, context: null, geometry: null, source: null, frame: -1, pixels: 0, used: 0, version: 0, w: 0, h: 0, sourceW: 0, sourceH: 0, br: 0, bg: 0, bb: 0 });
    const fallback = scratch(), second = scratch();
    const shade = { r: 0, g: 0, b: 0, ar: 0, ag: 0, ab: 0 };
    let pixels = 0, clock = 0, frame = 0;
    const clear = entry => {
      if (entry.canvas) entry.canvas.width = entry.canvas.height = 0;
      pixels -= entry.pixels; entry.pixels = entry.used = 0;
      entry.geometry = entry.source = null;
    };
    const channel = value => value > 0 ? Math.round(value * 255) : 0;
    const added = value => value > 0 ? Math.min(255, Math.round(value)) : 0;
    // What an entry was shaded from, light aside: the surface, its content version and every dimension it is drawn at.
    const holds = (entry, geometry, surface, source, w, h, br, bg, bb) => entry.geometry === geometry && entry.source === source
      && entry.version === surface.version && entry.w === w && entry.h === h && entry.sourceW === source.width && entry.sourceH === source.height
      && entry.br === br && entry.bg === bg && entry.bb === bb;
    const get = (geometry, rec, coverage) => {
      const surface = geometry.imageSurface, source = surface.canvas, w = surface.width || source.width, h = surface.height || source.height;
      const background = surface.background, br = background ? background[0] : -1, bg = background ? background[1] : -1, bb = background ? background[2] : -1;
      shade.r = channel(rec.canvasR); shade.g = channel(rec.canvasG); shade.b = channel(rec.canvasB);
      shade.ar = added(rec.canvasAddR); shade.ag = added(rec.canvasAddG); shade.ab = added(rec.canvasAddB);
      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        if (holds(entry, geometry, surface, source, w, h, br, bg, bb)
          && (entry.frame === frame || entry.r === shade.r && entry.g === shade.g && entry.b === shade.b
            && entry.ar === shade.ar && entry.ag === shade.ag && entry.ab === shade.ab)) {
          entry.used = ++clock; entry.frame = frame; return entry.canvas;
        }
      }
      if (fallback.frame === frame && holds(fallback, geometry, surface, source, w, h, br, bg, bb)) return fallback.canvas;
      if (second.frame === frame && holds(second, geometry, surface, source, w, h, br, bg, bb)) return second.canvas;
      // Keep the pair on their own backings even when the nearer one changes. Cap the
      // extra slot at four megapixels and release its pixels with the scene.
      const large = w * h > MAX_PIXELS;
      let entry = fallback;
      if (large && w * h <= 2 * MAX_PIXELS && (second.geometry === geometry ||
          fallback.frame === frame && fallback.geometry !== geometry)) entry = second;
      if (w * h <= MAX_PIXELS) {
        // This surface's own slot first, else the least recently used: forgetting a key keeps its backing store.
        entry = entries[0];
        for (let i = 0; i < entries.length; i++) {
          const candidate = entries[i];
          if (candidate.geometry === geometry) { entry = candidate; break; }
          if (candidate.used < entry.used) entry = candidate;
        }
        pixels -= entry.pixels; entry.pixels = 0; entry.geometry = entry.source = null;
        while (pixels + w * h > MAX_PIXELS) {
          let oldest = null;
          for (let i = 0; i < entries.length; i++) {
            const candidate = entries[i];
            if (candidate.pixels && (!oldest || candidate.used < oldest.used)) oldest = candidate;
          }
          clear(oldest);
        }
      }
      if (!entry.canvas) { entry.canvas = document.createElement("canvas"); entry.context = entry.canvas.getContext("2d"); }
      if (entry === fallback) {
        if (entry.canvas.width < w) entry.canvas.width = w;
        if (entry.canvas.height < h) entry.canvas.height = h;
      } else {
        if (entry.canvas.width !== w) entry.canvas.width = w;
        if (entry.canvas.height !== h) entry.canvas.height = h;
      }
      paint(entry.canvas, entry.context, surface, shade, coverage);
      entry.geometry = geometry; entry.source = source; entry.version = surface.version; entry.w = w; entry.h = h;
      entry.sourceW = source.width; entry.sourceH = source.height;
      entry.br = br; entry.bg = bg; entry.bb = bb; entry.frame = frame;
      if (!large) {
        entry.r = shade.r; entry.g = shade.g; entry.b = shade.b;
        entry.ar = shade.ar; entry.ag = shade.ag; entry.ab = shade.ab;
        entry.pixels = w * h; pixels += entry.pixels; entry.used = ++clock;
      }
      return entry.canvas;
    };
    return { get,
      // Called once a frame before any surface draws.
      frame: () => { frame++; },
      release: live => {
        for (const entry of entries) if (entry.geometry && !live.has(entry.geometry)) clear(entry);
        if (fallback.geometry && !live.has(fallback.geometry)) clear(fallback);
        if (second.geometry && !live.has(second.geometry)) clear(second);
      },
      dispose: () => { for (const entry of entries) clear(entry); clear(fallback); clear(second); },
      get pixels() { return pixels; }, get size() { let n = 0; for (const entry of entries) if (entry.geometry) n++; return n; } };
  };
  const createRenderer = (canvas, { width: fixedW = 0, height: fixedH = 0, transparent = false, environmentCapture = false } = {}) => {
    const ctx = canvas.getContext("2d");
    let width = 0, height = 0, dpr = 1, backdrop = null, skyGradient = null, lastF = 1;
    let perspectiveWeight = 1, orthographicDepth = 0;
    const projectedDepth = depth => perspectiveWeight * depth + orthographicDepth;
    let clearRef = null, clearStyle = "", mirrorStyle = "#71808a";
    const size = { width: 0, height: 0 };
    const skyInts = new Int32Array(6);
    const seaHaze = { height: 0, near: 0, far: 0, moonDrop: 0 };
    const moonNorth = { x: 0, y: 0, z: 0 };
    let moonMap = null;
    const mirrorInts = new Int32Array(3);
    const environment = { renderer: null, canvas: null, faces: [], contexts: [], source: null, next: 0, valid: 0, frame: 0, camera: null };
    const environmentVertices = new Float64Array((ENVIRONMENT_GRID + 1) ** 2 * 5), environmentClip = new Float64Array(40), environmentClipped = new Float64Array(40);
    const imageVertices = new Float64Array(13 * 9 * 5), imageView = mat4.create();
    let canvasMatrix = null, canvasMatrixContext = null;
    let frostTile = null, frostDepth = -Infinity;
    // Downsample the painted background under a frosted face before tinting it.
    // Snap to one screen grid so neighboring faces share the same filter footprint.
    const defocusFace = rec => {
      const step=Math.max(6,Math.round(height*.014));
      const x=Math.max(0,(Math.floor(rec.scrMinX/step)-1)*step), y=Math.max(0,(Math.floor(rec.scrMinY/step)-1)*step);
      const w=Math.min(width,(Math.ceil(rec.scrMaxX/step)+1)*step)-x;
      const h=Math.min(height,(Math.ceil(rec.scrMaxY/step)+1)*step)-y;
      if(w<=0 || h<=0)return;
      const cols=Math.ceil(w/step),rows=Math.ceil(h/step);
      if(!frostTile)frostTile=document.createElement("canvas").getContext("2d");
      if (solids) {
        // Adjacent cuts of the same ice see one frosted background, sampled
        // on the screen grid. Refresh as the painter reaches a nearer band.
        const nx=Math.ceil(width/step), ny=Math.ceil(height/step);
        if (rec.depth-frostDepth>5 || rec.depth<frostDepth) {
          if(frostTile.canvas.width<nx)frostTile.canvas.width=nx;
          if(frostTile.canvas.height<ny)frostTile.canvas.height=ny;
          frostTile.imageSmoothingQuality="high";
          frostTile.drawImage(canvas,0,0,width*dpr,height*dpr,0,0,width/step,height/step);
          frostDepth=rec.depth;
        }
        ctx.save();ctx.clip();ctx.globalAlpha=1;
        ctx.drawImage(frostTile.canvas,x/step,y/step,w/step,h/step,x,y,w,h);
        ctx.restore();
        return;
      }
      if(frostTile.canvas.width<cols)frostTile.canvas.width=cols;
      if(frostTile.canvas.height<rows)frostTile.canvas.height=rows;
      frostTile.imageSmoothingQuality="high";
      frostTile.drawImage(canvas,x*dpr,y*dpr,w*dpr,h*dpr,0,0,cols,rows);
      ctx.save();ctx.clip();ctx.globalAlpha=1;
      ctx.drawImage(frostTile.canvas,0,0,cols,rows,x,y,w,h);
      ctx.restore();
    };
    // `fogPicture`'s scratch for a picture with clear parts: the picture drawn again, then filled in the fog's colour
    // over what it covers alone. Made the first time one is fogged, grown to the canvas.
    let fogShape = null, fogShapeContext = null;
    let canvasCoverage = new WeakMap();
    const active = [];
    let sortCapacity = 0, sortIds = new Uint32Array(0), sortKeys = new Float64Array(0), sortWork = sortScratch(0);
    const DEFAULT_LIGHT = { x: 0.45, y: 0.85, z: 0.3 };
    const UP = { x: 0, y: 1, z: 0 };
    const view = mat4.create(), cutawayCloudWorld = mat4.create();
    let cutawayCloudY = 0, cutawayCloudMix = 0;
    const pool = [];
    let poolUsed = 0, suppressed = 0, rippleSurfaces = 0, rippleWaves = 0;
    // The WebGL renderer's `stats.info`, in the same shape: here a call is one painted polygon, including an actor painted into a reflector.
    // Triangles, instances, GL calls and GPU time do not apply to Canvas 2D and stay null.
    const info = { calls: 0, triangles: null, instances: null, passes: {}, gl: null, gpuMs: null, gpuMsMean: null };
    for (const name of ["shadow", "capture", "main", "post"]) info.passes[name] = { calls: 0, triangles: null, instances: null };
    let matrixActive = 0, matrixRadius = 0, matrixTime = 0, matrixDensity = 0, matrixOriginX = 0, matrixOriginZ = 0, matrixSurfaces = 0, matrixLivingSurfaces = 0, matrixArea = 0, matrixSamples = 0, matrixSampleStep = 1, matrixCulled = 0;
    let matrixCaves = null, matrixCaveBounds = null, matrixCaveNear = Infinity, matrixPermanentCave = 0, matrixPermanentPlane = null, matrixAperture = DEFAULT_MATRIX_APERTURE, matrixLivingGlobal = 1, matrixPointX = 0, matrixPointY = 0;
    const MATRIX_MASKS = new Int32Array([630678, 497559, 988959, 495513, 1009263, 288049, 456438, 616809]);
    // 32px scratch tile avoids copying a 64 KB image per tiny clipped face; sampling budget/spacing unchanged.
    const MATRIX_TILE_SIZE = 32, MATRIX_SAMPLE_BUDGET = 524288;
    const matrixTile = document.createElement("canvas");
    matrixTile.width = matrixTile.height = transparent ? 1 : MATRIX_TILE_SIZE;
    // Keep this scratch canvas CPU-backed via willReadFrequently: a GPU tile syncs its last upload per putImageData.
    const matrixCtx = matrixTile.getContext("2d", { willReadFrequently: true });
    const matrixImage = matrixCtx.createImageData(matrixTile.width, matrixTile.height);
    const matrixPixels = matrixImage.data;
    const matrixSample = new Float64Array(4);
    const matrixClipA = new Float64Array(32), matrixClipB = new Float64Array(32);
    const matrixStreams = new Float64Array(transparent ? 0 : 4096 * 6);
    const matrixPlaneKeys = new Int32Array(transparent ? 0 : 8192 * 4), matrixPlaneFrames = new Uint32Array(transparent ? 0 : 8192), matrixPlaneDepths = new Float64Array(transparent ? 0 : 8192);
    let matrixFrame = 0;
    const matrixHash = (n) => {
      let value = n | 0;
      value ^= value >>> 16;
      value = Math.imul(value, 2146121005);
      value ^= value >>> 15;
      value = Math.imul(value, -2073254261);
      value ^= value >>> 16;
      return (value >>> 8) / 16777216;
    };
    for (let stream = -2048; stream < matrixStreams.length / 6 - 2048; stream++) {
      const offset = (stream + 2048) * 6;
      const train = 7 + Math.floor(matrixHash(stream) * 6), sequence = train + 2 + Math.floor(matrixHash(stream + 41) * 5);
      matrixStreams[offset] = Math.floor(matrixHash(stream + 7) * 8);
      matrixStreams[offset + 1] = 0.56 + matrixHash(stream + 19) * 0.64;
      matrixStreams[offset + 2] = train;
      matrixStreams[offset + 3] = sequence;
      matrixStreams[offset + 4] = matrixHash(stream + 73) * sequence * 0.13;
      matrixStreams[offset + 5] = 0.58 + matrixHash(stream + 101) * 0.36;
    }
    // Most projected faces are triangles or quads. A fifth vertex covers a near-clipped quad.
    // Pool their coordinates in pages so a crowded floor does not retain a buffer per face.
    const FACE_COORDS = 10, FACES_PER_PAGE = 512;
    let coordinatePage;
    const acquire = (vertices = 2) => {
      if (poolUsed === pool.length) {
        const start = (pool.length % FACES_PER_PAGE) * FACE_COORDS;
        if (!start) coordinatePage = new Float32Array(FACES_PER_PAGE * FACE_COORDS);
        pool.push({ pts: coordinatePage.subarray(start, start + FACE_COORDS), n: 0, depth: 0, depthOffset: false, style: "", coreStyle: "", line: false, lineGlow: 0, smokeOpacity: 1, frost: false, mirror: false, mirrorNode: null, imageNode: null, imageA: 0, imageB: 0, imageC: 0, imageD: 0, canvasR: 1, canvasG: 1, canvasB: 1, canvasAddR: 0, canvasAddG: 0, canvasAddB: 0, mirrorMinX: 0, mirrorMaxX: 0, mirrorMinY: 0, mirrorMaxY: 0, portal: false, matrix: 0, matrixGlyph: false, matrixGlyphOpacity: 1, matrixWall: 0, matrixNx: 0, matrixNy: 0, matrixNz: 0, matrixPlane: 0, matrixCenterDepth: 0, matrixMinX: 0, matrixMaxX: 0, matrixMinY: 0, matrixMaxY: 0, matrixRed: 0, matrixGreen: 0, matrixBlue: 0, matrixCave: 0, matrixLocal: false, matrixLiving: false, matrixDynamic: false, matrixPermanentOnly: false, matrixPartial: false, matrixBacking: false, matrixFaceNx: 0, matrixFaceNy: 0, matrixFaceNz: 0, matrixFacePlane: 0, scrMinX: 0, scrMinY: 0, scrMaxX: 0, scrMaxY: 0 });
      }
      const rec = pool[poolUsed++];
      rec.tile = null;
      rec.band = 0;
      if (rec.pts.length < vertices * 2) rec.pts = new Float32Array(Math.min(CLIP_VERTICES * 2, Math.max(vertices * 2, rec.pts.length * 2)));
      return rec;
    };
    // Native convex faces need space for the cave planes, cut prisms and near plane.
    // A validated personal-room face can have 64 nonconvex vertices. A height
    // plane can retain 32 and add 64 crossings (96); the near plane can then
    // add up to another 48. Reserve both clips without allocating per face.
    const CLIP_VERTICES = 144, CUTAWAY_REGIONS = 8;
    // Corners are 64-bit: a land can stand kilometres from its origin, where 32-bit ones each round on their own and the
    // thin layers of a face sort through one another (gl-renderer.js FROM_EYE_GLSL is the WebGL half).
    const V = Array.from({ length: CLIP_VERTICES }, () => new Float64Array(3));
    const CLIP_IN = new Float64Array(CLIP_VERTICES * 3);
    const CLIP_OUT = new Float64Array(CLIP_VERTICES * 3);
    const MIRROR_CLIP_IN = new Float64Array(CLIP_VERTICES * 3);
    const MIRROR_CLIP_OUT = new Float64Array(CLIP_VERTICES * 3);
    const permanentFace = new Float64Array(CLIP_VERTICES * 3);
    const cutawayPlanes = new Float64Array(CUTAWAY_REGIONS * 20);
    const cutawayStack = Array.from({ length: CUTAWAY_REGIONS * 4 + 1 }, () => new Float64Array(CLIP_VERTICES * 3));
    const cutawayCounts = new Uint8Array(cutawayStack.length), cutawayNext = new Uint8Array(cutawayStack.length);
    const cutawayA = new Float64Array(CLIP_VERTICES * 3), cutawayB = new Float64Array(CLIP_VERTICES * 3);
    const lineWorld = new Float64Array(6), lineRanges = new Float64Array((CUTAWAY_REGIONS + 1) * 2);
    let cutawayUsed = 0, cutawayCount = 0, cutawaySurface = null, cutawayRegionCount = 0, lineRangeCount = 0, cutawayFade = 0;
    const rippleView = mat4.create();
    const rippleCircle = new Float32Array(98);
    for (let i = 0; i <= 48; i++) {
      rippleCircle[i * 2] = Math.cos(i * Math.PI / 24);
      rippleCircle[i * 2 + 1] = Math.sin(i * Math.PI / 24);
    }
    const BATCH_NODE = { geometry: null, world: new Float32Array(16), glow: 1, highlight: 0, scorch: 0, ember: 0, tip: 0, smokeOpacity: 1, depthBias: 0, matrixLiving: false, matrixEmissiveLiving: false, matrixCloud: false, matrixFullCave: 0 };
    // Per-vertex transform memo inside one shadeNode call: welded geometry
    // (island, water, boxes) references each vertex once per face, and the
    // world and view copies are 64-bit like V, so a cached one is bit-identical
    // to recomputing. Each vertex needs one slot, or two when lake and ordinary
    // faces deform differently.
    let wCache = new Float64Array(0), vCache = new Float64Array(0), screenCache = new Float32Array(0);
    let wStamp = new Int32Array(0), vStamp = new Int32Array(0), vertexGen = 0;
    const growVertexCache = (slots) => {
      let capacity = Math.max(4096, wStamp.length);
      while (capacity < slots) capacity *= 2;
      const wNext = new Float64Array(capacity * 3), vNext = new Float64Array(capacity * 3);
      const wsNext = new Int32Array(capacity), vsNext = new Int32Array(capacity);
      const projected = new Float32Array(capacity * 2); projected.set(screenCache); screenCache = projected;
      wNext.set(wCache); vNext.set(vCache); wsNext.set(wStamp); vsNext.set(vStamp);
      wCache = wNext; vCache = vNext; wStamp = wsNext; vStamp = vsNext;
    };
    // Face/line colours interned by their rounded ints: one string per colour
    // per page instead of one per shaded face per frame.
    const styleCache = new Map();
    const styleFor = (r, g, b) => {
      const key = (r << 16) | (g << 8) | b;
      let s = styleCache.get(key);
      if (s === undefined) {
        s = `rgb(${r},${g},${b})`;
        if (styleCache.size >= 16384) styleCache.clear();
        styleCache.set(key, s);
      }
      return s;
    };
    // One composed view*world per mirror node per render (draw order may
    // interleave ripples, sheen and body for the same record).
    let mirrorComposeNode = null;
    const composeMirrorView = (node) => {
      if (mirrorComposeNode !== node) {
        mat4.multiply(rippleView, view, node.world);
        mirrorComposeNode = node;
      }
      return rippleView;
    };
    const mirrorDebug = {
      active: false, faux: true, portal: false, reveal: 0, surfaceDrawn: false, captureValid: false, width: 0, height: 0, allocationCount: 0, reflectionPassCount: 0, skippedPassCount: 0, resources: 0, captureExcluded: true, reflectionOnlyCount: 0, planeDistance: 0, bodyContacts: 0, bodyWaves: 0,
      cameraPosition: new Float32Array(3), cameraTarget: new Float32Array(3), planeCenter: new Float32Array(3), planeNormal: new Float32Array(3), shardsDrawn: 0, environmentPassCount: 0, environmentFaces: 0, environmentSize: 0, environmentResources: 0, skipReason: "canvas-faux"
    };
    const resize = () => {
      dpr = environmentCapture ? 1 : Math.min(window.devicePixelRatio || 1, 2);
      width = fixedW || canvas.clientWidth;
      height = fixedH || canvas.clientHeight;
      size.width = width;
      size.height = height;
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      backdrop = ctx.createLinearGradient(0, 0, 0, height);
      backdrop.addColorStop(0, "#181818");
      backdrop.addColorStop(1, "#0a0a0a");
      skyGradient = null;
    };
    const easier = ["#20ff42", "#0df554", "#04ca61"], harder = ["#ff2610", "#fa0c18", "#ef0428"];
    const curtains = (event, view, hazeShift) => {
      const phase = Math.atan2(view[8], view[10]) + event.seed*6.28 + (event.calm ? 0 : event.age*.04);
      const horizon = height*.5 - view[6]*lastF + (event.drop || 0)*hazeShift;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let row=0; row<3; row++) {
        ctx.fillStyle = event.adjustment < 0 ? easier[row] : event.adjustment > 0 ? harder[row]
          : row===2 ? "#845dff" : event.tier===3 ? "#ffae3a" : row ? "#4ac5ff" : "#17ffac";
        for (let x=0; x<width; x+=4) {
          const a = phase+row*.77+Math.atan((x-width*.5)/lastF);
          const y = horizon-lastF*(.08+.095*row+.05*Math.sin(a*4+.7*Math.sin(a*7))+.02*Math.sin(a*11));
          const power = event.power*(.7+.23*Math.sin(a*150)+.07*Math.sin(a*80));
          for (let j=0;j<6;j++) {
            ctx.globalAlpha=power*(6-j)*.048;
            ctx.fillRect(x,y-(j+1)*lastF*.034,4,lastF*.034);
          }
        }
      }
      ctx.restore();
    };
    const buildSky = (horizon, zenith) => {
      let same = skyGradient !== null;
      for (let i = 0; i < 3; i++) {
        const h = Math.round(horizon[i] * 255), z = Math.round(zenith[i] * 255);
        if (skyInts[i] !== h || skyInts[i + 3] !== z) same = false;
        skyInts[i] = h;
        skyInts[i + 3] = z;
      }
      if (same) return;
      skyGradient = ctx.createLinearGradient(0, 0, 0, height);
      skyGradient.addColorStop(0, `rgb(${skyInts[3]},${skyInts[4]},${skyInts[5]})`);
      skyGradient.addColorStop(0.62, `rgb(${skyInts[0]},${skyInts[1]},${skyInts[2]})`);
      skyGradient.addColorStop(1, `rgb(${Math.round(skyInts[0] * 0.55)},${Math.round(skyInts[1] * 0.55)},${Math.round(skyInts[2] * 0.55)})`);
    };
    const clipNear = (src, count, near, dst) => {
      // All inside: the clip is the identity copy, priced per vertex.
      let inside = true;
      for (let i = 0; i < count; i++) if (src[i * 3 + 2] > -near) { inside = false; break; }
      if (inside) {
        for (let i = 0; i < count * 3; i++) dst[i] = src[i];
        return count;
      }
      let out = 0;
      for (let i = 0; i < count; i++) {
        const ax = src[i * 3], ay = src[i * 3 + 1], az = src[i * 3 + 2];
        const j = (i + 1) % count;
        const bx = src[j * 3], by = src[j * 3 + 1], bz = src[j * 3 + 2];
        const aIn = az <= -near, bIn = bz <= -near;
        if (aIn) {
          dst[out * 3] = ax;
          dst[out * 3 + 1] = ay;
          dst[out * 3 + 2] = az;
          out++;
        }
        if (aIn !== bIn) {
          const t = (-near - az) / (bz - az);
          dst[out * 3] = ax + (bx - ax) * t;
          dst[out * 3 + 1] = ay + (by - ay) * t;
          dst[out * 3 + 2] = -near;
          out++;
        }
      }
      return out;
    };
    const clipHeight = (src, count, height, dst, above = true) => {
      let out = 0;
      for (let i = 0; i < count; i++) {
        const a = i * 3, j = (i + 1) % count, b = j * 3;
        const aIn = above ? src[a + 1] >= height : src[a + 1] <= height, bIn = above ? src[b + 1] >= height : src[b + 1] <= height;
        if (aIn) {
          dst[out * 3] = src[a]; dst[out * 3 + 1] = src[a + 1]; dst[out * 3 + 2] = src[a + 2]; out++;
        }
        if (aIn !== bIn) {
          const amount = (height - src[a + 1]) / (src[b + 1] - src[a + 1]);
          dst[out * 3] = lerp(src[a], src[b], amount); dst[out * 3 + 1] = height; dst[out * 3 + 2] = lerp(src[a + 2], src[b + 2], amount); out++;
        }
      }
      return out;
    };
    const clipPlane = (src, count, nx, ny, nz, offset, dst) => {
      let out = 0;
      for (let i = 0; i < count; i++) {
        const a = i * 3, b = (i + 1) % count * 3;
        const da = nx * src[a] + ny * src[a + 1] + nz * src[a + 2] + offset, db = nx * src[b] + ny * src[b + 1] + nz * src[b + 2] + offset;
        if (da <= 0) { for (let k = 0; k < 3; k++) dst[out * 3 + k] = src[a + k]; out++; }
        if ((da <= 0) !== (db <= 0)) {
          const t = da / (da - db);
          for (let k = 0; k < 3; k++) dst[out * 3 + k] = src[a + k] + (src[b + k] - src[a + k]) * t;
          out++;
        }
      }
      return out;
    };
    const beginCutaway = (surface, count) => {
      const target = cutawayStack[0];
      for (let i = 0; i < count * 3; i++) target[i] = surface ? surface[i] : V[Math.floor(i / 3)][i % 3];
      cutawayCounts[0] = count; cutawayNext[0] = 0; cutawayUsed = 1;
    };
    const nextCutaway = () => {
      while (cutawayUsed) {
        const index = --cutawayUsed, region = cutawayNext[index];
        let count = cutawayCounts[index];
        if (region === cutawayRegionCount) {
          cutawayCount = count; cutawaySurface = cutawayStack[index]; return true;
        }
        let surface = cutawayA;
        for (let i = 0; i < count * 3; i++) surface[i] = cutawayStack[index][i];
        // Subtract one convex prism as disjoint outside pieces. Each piece
        // visits only later regions; depth-first traversal needs at most 33
        // stack slots even when a large terrain face spans all eight cuts.
        for (let side = 0; side < 5; side++) {
          const at = region * 20 + side * 4, nx = cutawayPlanes[at], ny = cutawayPlanes[at + 1];
          const nz = cutawayPlanes[at + 2], offset = cutawayPlanes[at + 3];
          let outside = 0, above = false;
          for (let i = 0; i < count; i++) {
            const d = nx * surface[i * 3] + ny * surface[i * 3 + 1] + nz * surface[i * 3 + 2] + offset;
            if (d > 0) outside++;
            if (d < 0) above = true;
          }
          // The cut removes only points strictly above its height. A face
          // lying on that plane belongs to the retained lower surface.
          if (outside === count || side === 0 && !above) {
            const target = cutawayStack[cutawayUsed];
            for (let i = 0; i < count * 3; i++) target[i] = surface[i];
            cutawayCounts[cutawayUsed] = count; cutawayNext[cutawayUsed++] = region + 1;
            break;
          }
          if (!outside) continue;
          const retained = clipPlane(surface, count, -nx, -ny, -nz, -offset, cutawayStack[cutawayUsed]);
          if (retained >= 3) { cutawayCounts[cutawayUsed] = retained; cutawayNext[cutawayUsed++] = region + 1; }
          const destination = surface === cutawayA ? cutawayB : cutawayA;
          count = clipPlane(surface, count, nx, ny, nz, offset, destination); surface = destination;
          if (count < 3) break;
        }
      }
      return false;
    };
    const cutawayLine = (regions) => {
      lineRanges[0] = 0; lineRanges[1] = 1; lineRangeCount = 1;
      for (let region = 0; region < regions && lineRangeCount; region++) {
        let start = 0, end = 1;
        for (let side = 0; side < 5; side++) {
          const at = region * 20 + side * 4, nx = cutawayPlanes[at], ny = cutawayPlanes[at + 1];
          const nz = cutawayPlanes[at + 2], offset = cutawayPlanes[at + 3];
          const a = nx * lineWorld[0] + ny * lineWorld[1] + nz * lineWorld[2] + offset;
          const b = nx * lineWorld[3] + ny * lineWorld[4] + nz * lineWorld[5] + offset;
          if (a > 0 && b > 0 || side === 0 && a >= 0 && b >= 0) { end = -1; break; }
          if ((a > 0) !== (b > 0)) {
            const t = a / (a - b);
            if (a > 0) start = Math.max(start, t); else end = Math.min(end, t);
          }
        }
        if (end <= start) continue;
        for (let i = lineRangeCount - 1; i >= 0; i--) {
          const at = i * 2, low = lineRanges[at], high = lineRanges[at + 1];
          if (start >= high || end <= low) continue;
          if (start > low && end < high) {
            lineRanges[lineRangeCount * 2] = end; lineRanges[lineRangeCount++ * 2 + 1] = high;
            lineRanges[at + 1] = start;
          } else if (start > low) lineRanges[at + 1] = start;
          else if (end < high) lineRanges[at] = end;
          else {
            lineRangeCount--;
            lineRanges[at] = lineRanges[lineRangeCount * 2]; lineRanges[at + 1] = lineRanges[lineRangeCount * 2 + 1];
          }
        }
      }
    };
    let eye = { x: 0, y: 0, z: 0 }, near = 0.2, cutawayMaxY = Infinity;
    const lightDir = new Float32Array([0, 1, 0]);
    let directStrength = 1, ambientFloor = 0.3, diffuseFloor = 0, skyLuma = 0.5, groundLuma = 0.2;
    let waterTime = 0;
    const waterWave = new Float64Array(3), waterBodyPoint = new Float64Array(3);
    let pointLights = null, pointLightCount = 0;
    // The render's `relit` gain and the upright cylinders it lights (`relitBodies`), as the WebGL renderer has them.
    let relitGain = 1, relitBodies = null, relitCount = 0;
    const relitAt = (x, y, z) => {
      for (let i = 0; i < relitCount; i++) {
        const o = i * 5, dx = x - relitBodies[o], dz = z - relitBodies[o + 1], r = relitBodies[o + 2];
        if (dx * dx + dz * dz < r * r && y > relitBodies[o + 3] && y < relitBodies[o + 4]) return relitGain;
      }
      return 1;
    };
    let spotLight = null, blacklight = null, characterProjection = null;
    const spotEnergy = (x, y, z, nx, ny, nz) => {
      if (!spotLight || spotLight[3] <= 0) return 0;
      const dx = x - spotLight[0], dy = y - spotLight[1], dz = z - spotLight[2], dist = Math.hypot(dx, dy, dz);
      if (dist < 0.0001 || dist >= spotLight[3]) return 0;
      const angle = (dx * spotLight[4] + dy * spotLight[5] + dz * spotLight[6]) / dist;
      const cone = smooth((angle - spotLight[7]) / (spotLight[11] - spotLight[7])), fade = 1 - dist / spotLight[3];
      return cone * fade * fade * Math.max(0, -(nx * dx + ny * dy + nz * dz) / dist) / (1 + 0.005 * dist * dist);
    };
    // Fog toward a colour; fogNear/fogFar start at 1e8/1e8+1 so it stays off until a frame sets one.
    const fogRgb = [0, 0, 0];
    let fogNear = 1e8, fogFar = 1e8 + 1, fogCulling = false;
    // The fog veil (`fogVeil`, only with `fog`): the background gives up that share to the fog's colour, painted over
    // it in `veilStyle` (the fog's colour, kept as well for `pictureFog`), and so does every face's fogPierce but a `fogKeep` geometry's.
    let fogVeil = 0, veilStyle = "";
    const veilInts = [-1, -1, -1];
    const smooth = (value) => {
      const t = Math.max(0, Math.min(1, value));
      return t * t * (3 - 2 * t);
    };
    const matrixTravel = (x, z, cave) => {
      if (cave && matrixCaves) {
        const offset = (cave - 1) * 4, nx = matrixCaves[offset], nz = matrixCaves[offset + 1];
        const depth = Math.max(0, matrixCaves[offset + 2] - x * nx - z * nz);
        return Math.hypot(x + nx * depth - matrixOriginX, z + nz * depth - matrixOriginZ) + depth;
      }
      return Math.hypot(x - matrixOriginX, z - matrixOriginZ);
    };
    const matrixFront = (travel) => matrixActive * (1 - smooth((travel - matrixRadius + 1.5) / 1.5));
    const matrixPlaneDistance = (x, y, z) => matrixPermanentPlane ? matrixPermanentPlane[0] * x + matrixPermanentPlane[1] * y + matrixPermanentPlane[2] * z + matrixPermanentPlane[3] : 0;
    const matrixPermanentAt = (x, y, z, cave) => {
      if (!cave || cave !== matrixPermanentCave || !matrixCaves || !matrixCaveBounds) return false;
      const depth = -matrixPlaneDistance(x, y, z), at = (cave - 1) * 4;
      const across = matrixCaves[at + 1] * (x - matrixCaveBounds[at]) - matrixCaves[at] * (z - matrixCaveBounds[at + 2]);
      const reach = matrixAperture[3] || 0.5 * (Math.abs(matrixCaves[at]) + Math.abs(matrixCaves[at + 1])), room = depth > matrixAperture[2] + 2.5 - reach, throat = depth <= matrixAperture[2];
      const height = y - matrixCaveBounds[at + 1], half = throat ? matrixAperture[0] : matrixAperture[0] + (room ? 0.5 : 0) + reach, ceiling = matrixAperture[1] + (room && !throat ? 1 : 0);
      return depth >= -1e-6 && depth <= matrixCaveBounds[at + 3] + reach && Math.abs(across) <= half + 1e-6 && height >= -1e-6 && height <= ceiling + 1e-6;
    };
    const matrixLivingCave = (x, y, z, permanentOnly = false) => {
      if (!matrixCaves || !matrixCaveBounds || Math.hypot(x - matrixOriginX, z - matrixOriginZ) < matrixCaveNear) return 0;
      const first = permanentOnly ? matrixPermanentCave - 1 : 0, end = permanentOnly ? matrixPermanentCave : matrixCaves.length / 4;
      for (let cave = first; cave < end; cave++) {
        const offset = cave * 4, sr = matrixCaves[offset], cr = matrixCaves[offset + 1];
        const depth = matrixCaves[offset + 2] - sr * x - cr * z;
        const extended = cave + 1 === matrixPermanentCave && matrixPermanentPlane && (matrixPermanentPlane[0] || matrixPermanentPlane[1] || matrixPermanentPlane[2]) && matrixPlaneDistance(x, y, z) <= 0;
        if (depth < 0 && !extended || depth > matrixCaveBounds[offset + 3]) continue;
        const localX = cr * (x - matrixCaveBounds[offset]) - sr * (z - matrixCaveBounds[offset + 2]);
        const localY = y - matrixCaveBounds[offset + 1], room = depth > 3;
        if (Math.abs(localX) <= (room ? 3.35 : 2.7) && localY >= 0 && localY <= (room ? 4.15 : 3.15)) return cave + 1;
      }
      return 0;
    };
    const matrixPlaneSlot = (nx, ny, nz, plane, write, depth) => {
      const sign = Math.abs(nx) > 0.0001 ? Math.sign(nx) : Math.abs(ny) > 0.0001 ? Math.sign(ny) : Math.sign(nz);
      const x = Math.round(nx * sign * 1000), y = Math.round(ny * sign * 1000), z = Math.round(nz * sign * 1000), d = Math.round(plane * sign * 1000);
      let slot = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791) ^ Math.imul(d, 1640531513)) & 8191;
      for (let probe = 0; probe < 8192; probe++, slot = (slot + 1) & 8191) {
        const offset = slot * 4;
        if (matrixPlaneFrames[slot] !== matrixFrame) {
          if (!write) return -1;
          matrixPlaneFrames[slot] = matrixFrame;
          matrixPlaneKeys[offset] = x; matrixPlaneKeys[offset + 1] = y; matrixPlaneKeys[offset + 2] = z; matrixPlaneKeys[offset + 3] = d;
          matrixPlaneDepths[slot] = depth;
          return slot;
        }
        if (matrixPlaneKeys[offset] === x && matrixPlaneKeys[offset + 1] === y && matrixPlaneKeys[offset + 2] === z && matrixPlaneKeys[offset + 3] === d) {
          if (write) matrixPlaneDepths[slot] = Math.max(matrixPlaneDepths[slot], depth);
          return slot;
        }
      }
      return -1;
    };
    // A projective geometry's matrices carry a last row, so its transformed points are homogeneous: divide them out.
    const divideW = (out, m, x, y, z) => {
      const h = m[3] * x + m[7] * y + m[11] * z + m[15];
      out[0] /= h; out[1] /= h; out[2] /= h;
    };
    // Reject a complete static bounding box before walking its faces. The
    // mixed perspective/orthographic side planes are linear in view space.
    // Dynamic surfaces and Matrix receiver planes keep their existing path.
    // A mesh's points are held beside its cursor: every frame reads them here, and one that keeps only the steps between
    // them (compact-geometry.js `packQuads`) would make them again in a frame after a collection.
    const compactCursors = new WeakMap();
    const faceCursor = (geometry) => {
      if (!geometry.compactGeometry || !BL.compactGeometry.storageOf(geometry)) return null;
      let held = compactCursors.get(geometry);
      if (!held) { held = { cursor: BL.compactGeometry.createCursor(geometry), verts: geometry.verts }; compactCursors.set(geometry, held); }
      return held.cursor;
    };
    const matrixReceiverCache = new WeakMap();
    const hasMatrixReceiver = (node) => {
      const g = node.geometry;
      if (matrixModeOf(node) || node.tip || g.matrixCave || g.matrixRevealBacking || g.matrixWorldGlyphSurface) return true;
      // Face flags are mutable until first render, so a cached verdict holds
      // only while the face array is the same object.
      let entry = matrixReceiverCache.get(g);
      if (entry && entry.faces === g.faces) return entry.receiver;
      let receiver = false;
      const cursor = faceCursor(g);
      for (let index = 0, count = g.faces?.length || 0; index < count; index++) {
        const face = cursor ? BL.compactGeometry.readFace(g, index, cursor) : g.faces[index];
        if (face.matrixCave || face.matrixPermanentFallback || face.matrixLocalGlyphSurface || face.matrixWorldGlyphSurface || face.color?.[3] < 0) { receiver = true; break; }
      }
      matrixReceiverCache.set(g, { faces: g.faces, receiver });
      return receiver;
    };
    const canCullBox = (node) => {
      const g = node.geometry, w = node.world;
      if (w[3] || w[7] || w[11] || w[15] !== 1) return false;
      if (matrixActive || matrixPermanentCave && hasMatrixReceiver(node) || g.matrixGlyph || g.matrixLocalGlyphSurface || g.clipPlane || g.clipSlab || g.clipSlab2 || g.clipMinY !== undefined || g.clipMaxY !== undefined || cutawayRegionCount || cutawayMaxY < Infinity || g.projective || g.portalSurface || g.lakeBody || g.lakeWaves || g.lakeChargeRise || node.matrixCloud || node.mirror || node.mirrorPortal || node.mirrorShard || node.mirrorRippleOnly || g.reflector) return false;
      return true;
    };
    let cullBox = null;
    const boxOutsideView = (w, b, margin) => {
      if (cullBox && cullBox(w, b)) return true;
      let outside = 31;
      for (let corner = 0; corner < 8 && outside; corner++) {
        const x = b[corner & 1 ? "max" : "min"][0], y = b[corner & 2 ? "max" : "min"][1], z = b[corner & 4 ? "max" : "min"][2];
        const wx = w[0] * x + w[4] * y + w[8] * z + w[12], wy = w[1] * x + w[5] * y + w[9] * z + w[13], wz = w[2] * x + w[6] * y + w[10] * z + w[14];
        const vx = view[0] * wx + view[4] * wy + view[8] * wz + view[12], vy = view[1] * wx + view[5] * wy + view[9] * wz + view[13], depth = -(view[2] * wx + view[6] * wy + view[10] * wz + view[14]);
        const span = projectedDepth(depth), hx = span * (width / 2 + margin) / lastF, hy = span * (height / 2 + margin) / lastF;
        // Match the seven-pixel line rejection (including its glow) or the
        // two-pixel face rejection, plus one for Float32 world/view rounding.
        // Crossing boxes are always retained.
        const epsilon = 1e-4 * (1 + Math.abs(wx) + Math.abs(wy) + Math.abs(wz));
        outside &= (depth < near - epsilon ? 1 : 0) | (vx < -hx - epsilon ? 2 : 0) | (vx > hx + epsilon ? 4 : 0) | (vy < -hy - epsilon ? 8 : 0) | (vy > hy + epsilon ? 16 : 0);
      }
      return outside !== 0;
    };
    const outsideView = node => canCullBox(node) && boxOutsideView(node.world, BL.scene.boundsOf(node.geometry), node.geometry.lines?.length ? 8 : 3);
    // As the WebGL renderer: with fog on and the frame asking (`fogCull: true`), a node whose bound lies wholly deeper
    // than the fog's end is the fog's own colour, and is not drawn (one that shows through the fog, or a picture, still is).
    const FOG_CENTER = [0, 0, 0];
    const pastFog = (node) => {
      const g = node.geometry;
      if (!fogCulling || fogNear >= 1e8 || environmentCapture || g.fogPierce || g.imageSurface) return false;
      const b = BL.scene.boundsOf(g), w = node.world;
      mat4.transformPoint(FOG_CENTER, w, b.center[0], b.center[1], b.center[2]);
      const scale = Math.sqrt(Math.max(w[0] * w[0] + w[1] * w[1] + w[2] * w[2], w[4] * w[4] + w[5] * w[5] + w[6] * w[6], w[8] * w[8] + w[9] * w[9] + w[10] * w[10]));
      const depth = -(view[2] * FOG_CENTER[0] + view[6] * FOG_CENTER[1] + view[10] * FOG_CENTER[2] + view[14]);
      return depth - b.radius * scale > fogFar;
    };
    // The terrace and hall each merge hundreds of props into a single mesh.
    // Adjacent faces in these immutable meshes still belong to nearby pieces.
    // Their small bounds reject whole offscreen runs without reordering faces.
    const FACE_BLOCK = 32, blockBounds = new WeakMap();
    const boundsForBlocks = packed => {
      let blocks = blockBounds.get(packed);
      if (blocks && blocks.fill === packed.fill) return blocks;
      blocks = []; blocks.fill = packed.fill;
      const { indices, offsets, positions } = packed;
      for (let i = 0; i < packed.count; i += FACE_BLOCK) {
        const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
        const end = offsets[Math.min(i + FACE_BLOCK, packed.count)];
        for (let j = offsets[i]; j < end; j++) {
          const at = indices[j] * 3;
          for (let k = 0; k < 3; k++) {
            min[k] = Math.min(min[k], positions[at+k]); max[k] = Math.max(max[k], positions[at+k]);
          }
        }
        blocks.push({ min, max });
      }
      blockBounds.set(packed, blocks);
      return blocks;
    };
    // The immutable island and hall meshes span many rooms. Index by
    // first vertex, but include every corner in the cell bound. Keep their
    // original paint order and retain the index only as long as the mesh.
    const meshCells = new WeakMap();
    const visibleCells = (geometry, w) => {
      const { verts, faces } = geometry;
      let cells = meshCells.get(faces);
      if (!cells) {
        cells = new Array(faces.length);
        const bins = new Map(), list = [];
        for (let i = 0; i < faces.length; i++) {
          const indices = faces[i].i, first = indices[0] * 3;
          const key = Math.floor(verts[first]) + 1024 * Math.floor(verts[first + 1]) +
            1048576 * Math.floor(verts[first + 2]);
          let cell = bins.get(key);
          if (!cell) {
            cell = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity], hidden: false };
            list.push(cell);
            bins.set(key, cell);
          }
          cells[i] = cell;
          for (let j = 0; j < indices.length; j++) {
            const at = indices[j] * 3;
            for (let k = 0; k < 3; k++) {
              cell.min[k] = Math.min(cell.min[k], verts[at + k]);
              cell.max[k] = Math.max(cell.max[k], verts[at + k]);
            }
          }
        }
        cells.list = list;
        meshCells.set(faces, cells);
      }
      for (let i = 0; i < cells.list.length; i++) {
        const cell = cells.list[i];
        cell.hidden = boxOutsideView(w, cell, 3);
      }
      return cells;
    };
    const shadeNode = (node, reflectionClip = null) => {
      const objectClip = reflectionClip || node.geometry.clipPlane;
      const opacity = (node.smokeOpacity === undefined ? 1 : node.smokeOpacity) * (node.geometry.glassOpacity || node.geometry.glass || 1) * (node.geometry.cutawayHide ? 1 - cutawayFade : 1);
      if (opacity === 0) return;
      if (node.mirrorRippleOnly && !node.mirrorRipples?.active && !node.mirrorBody?.contacts && !node.mirrorBody?.active) return;
      const { verts, faces, lines } = node.geometry;
      let w = node.world;
      // Raised sign details belong to the local +Z side of their board, including the edges of the relief.
      const decal = node.canvasDecal;
      if (decal && perspectiveWeight * (w[8] * (eye.x - w[12]) + w[9] * (eye.y - w[13]) + w[10] * (eye.z - w[14])) +
          orthographicDepth * (w[8] * view[2] + w[9] * view[6] + w[10] * view[10]) <= 0) return;
      if (node.matrixCloud && cutawayCloudMix > 0) {
        cutawayCloudWorld.set(w);
        cutawayCloudWorld[13] += Math.min(0, cutawayCloudY - w[13]) * cutawayCloudMix;
        w = cutawayCloudWorld;
      }
      const f = lastF;
      const ember = Math.min(1, node.ember || 0), scorch = 1 - Math.min(1, node.scorch || 0) * 0.88;
      const materialGlow = ember > 0 ? 0 : node.glow;
      const mirrorFace = !!(node.mirror || node.mirrorPortal || node.mirrorShard || node.mirrorRippleOnly || node.geometry.reflector);
      const portalFace = !!node.mirrorPortal || !!node.mirrorWalkThrough && mirrorDebug.portal;
      const localMatrixGlyph = !!node.geometry.matrixGlyph;
      const liquid = !!node.geometry.portalSurface, rectangular = !!node.geometry.portalRect, projective = !!node.geometry.projective;
      const waterBody = node.geometry.lakeBody;
      const gen = ++vertexGen;
      const cacheVerts = !waterBody && !liquid && !projective;
      const waving = !!node.geometry.lakeWaves;
      const riseParts = node.geometry.lakeCharge, riseCurve = node.geometry.lakeFlowCurve;
      const rising = !!(node.geometry.lakeChargeRise && riseParts && riseParts[1] > 0 && riseCurve);
      const lakeBit = waving || rising ? 1 : 0;
      // Every voxel face in a glyph shares this instance plane and basis.
      const glyphLength = localMatrixGlyph ? Math.hypot(w[8], w[9], w[10]) : 1;
      const glyphNx = w[8] / glyphLength, glyphNy = w[9] / glyphLength, glyphNz = w[10] / glyphLength;
      const glyphPlane = localMatrixGlyph ? glyphNx * w[12] + glyphNy * w[13] + glyphNz * w[14] : 0;
      const glyphDepth = localMatrixGlyph ? view[2] * w[12] + view[6] * w[13] + view[10] * w[14] + view[14] : 0;
      // Faces carrying a `layer` (a card's paper and print, poker-cards.js) sort as one flat stack at their node's origin,
      // or at the origin of its `layerAnchor`, in layer order after its `layerBase`, never by their own centres: by those a
      // small shape printed on a big face falls behind it at some angles.
      const layerWorld = node.layerAnchor ? node.layerAnchor.world : w, layerBase = node.layerBase || 0;
      const layerDepth = view[2] * layerWorld[12] + view[6] * layerWorld[13] + view[10] * layerWorld[14] + view[14];
      const matrixMode = matrixModeOf(node) || node.tip;
      if (mirrorFace && portalFace) return;
      let mirrorMinimumY = -Infinity;
      const mirrorReveal = mirrorFace ? Math.max(0, Math.min(1, node.mirrorReveal || 0)) : 0;
      if (mirrorReveal > 0) {
        const bounds = BL.scene.boundsOf(node.geometry), min = bounds.min, max = bounds.max;
        const low = w[13] + Math.min(w[1] * min[0], w[1] * max[0]) + Math.min(w[5] * min[1], w[5] * max[1]) + Math.min(w[9] * min[2], w[9] * max[2]);
        const high = w[13] + Math.max(w[1] * min[0], w[1] * max[0]) + Math.max(w[5] * min[1], w[5] * max[1]) + Math.max(w[9] * min[2], w[9] * max[2]);
        mirrorMinimumY = lerp(low, high, mirrorReveal);
      }
      const preserved = !!node.geometry.cutawayPreserve, selective = !preserved && cutawayRegionCount > 0;
      const clipMinimumY = node.geometry.clipMinY ?? -Infinity;
      const clipMaximumY = Math.min(preserved ? Infinity : cutawayMaxY, node.geometry.clipMaxY ?? Infinity);
      let shardDrawn = false;
      if (faces) {
        const cursor = faceCursor(node.geometry);
        const packed = cursor && node.geometry.compactGeometry;
        const cells = cullBox && !packed && (node.geometry.voxel || node.canvasCells) && faces.length >= 1024 && canCullBox(node) ?
          visibleCells(node.geometry, w) : null;
        // (never a moving mesh's: its points are rewritten where they lie, and its blocks would keep the first pose)
        const blocks = packed && packed.count >= 256 && !node.geometry.dynamic && canCullBox(node) ? boundsForBlocks(packed) : null;
        for (let index = 0, total = faces.length; index < total; index++) {
          if (cells && cells[index].hidden) continue;
          if (blocks && !(index % FACE_BLOCK) && boxOutsideView(w, blocks[index / FACE_BLOCK], 3)) { index += FACE_BLOCK - 1; continue; }
          const face = cursor ? BL.compactGeometry.readFace(node.geometry, index, cursor) : faces[index];
          const idx = cursor ? cursor.i.data : face.i, start = cursor ? cursor.i.start : 0, count = face.i.length;
          if (liquid) {
            // Portal faces are radial strips. Skip those beyond the reveal,
            // then trim only the crossing strip; the interior keeps its scale.
            const a = idx[start] * 3, b = idx[start + 1] * 3;
            const ra=rectangular?Math.max(Math.abs(verts[a]),Math.abs(verts[a+2])):Math.hypot(verts[a],verts[a+2]);
            const rb=rectangular?Math.max(Math.abs(verts[b]),Math.abs(verts[b+2])):Math.hypot(verts[b],verts[b+2]);
            if (Math.min(ra,rb) >= node.portalReveal) continue;
          }
          let centerX = 0, centerY = 0, centerZ = 0, liquidX = 0, liquidZ = 0;
          const variant = face.lake ? lakeBit : 0;
          for (let k = 0; k < count; k++) {
            const vertex = idx[start + k], b = vertex * 3;
            let slot = 0;
            if (cacheVerts) {
              slot = (vertex << lakeBit) | variant;
              if (slot * 3 + 3 > wCache.length) growVertexCache(slot + 1);
              if (wStamp[slot] === gen) {
                const at = slot * 3;
                V[k][0] = wCache[at]; V[k][1] = wCache[at + 1]; V[k][2] = wCache[at + 2];
                centerX += V[k][0]; centerY += V[k][1]; centerZ += V[k][2];
                continue;
              }
            }
            let x = verts[b], y = verts[b + 1], z = verts[b + 2];
            if (waterBody && waterBody[2] > 0) {
              BL.poolWater.sampleBody(waterBodyPoint, x, y, z, waterBody);
              x = waterBodyPoint[0]; y = waterBodyPoint[1]; z = waterBodyPoint[2];
            }
            if (liquid) {
              const radius = rectangular?Math.max(Math.abs(x),Math.abs(z)):Math.hypot(x, z);
              if (radius > node.portalReveal) { const clip = node.portalReveal / radius; x *= clip; z *= clip; }
              liquidX += x / count; liquidZ += z / count;
            }
            const displacement = liquid ? BL.oogaPortalModels.liquidHeight(x, z, node.portalTime, node.portalSurge, rectangular) : 0;
            mat4.transformPoint(V[k], w, x, y + displacement, z);
            if (face.lake && node.geometry.lakeWaves) {
              BL.poolWater.sampleWaves(waterWave, V[k][0], V[k][2], node.geometry.lakeWaves, node.geometry.lakeWaveEnd);
              V[k][1] += waterWave[0];
            }
            const charge = node.geometry.lakeCharge, curve = node.geometry.lakeFlowCurve;
            if (face.lake && node.geometry.lakeChargeRise && charge && charge[1] > 0 && curve) {
              const dx = V[k][0] - curve[0], dz = V[k][2] - curve[1], tau = Math.PI * 2;
              let distance = Math.abs(((Math.atan2(dx, dz) - curve[2]) % tau + tau) % tau * curve[3]);
              if (charge[2] > 2.5) distance = Math.min(distance, Math.max(0, charge[3] - distance));
              V[k][1] += node.geometry.lakeChargeRise * charge[1] * (1 - smooth((distance - charge[0] + 0.45) / 0.6));
            }
            if (projective) divideW(V[k], w, x, y + displacement, z);
            if (cacheVerts) {
              const at = slot * 3;
              wStamp[slot] = gen;
              wCache[at] = V[k][0]; wCache[at + 1] = V[k][1]; wCache[at + 2] = V[k][2];
            }
            centerX += V[k][0];
            centerY += V[k][1];
            centerZ += V[k][2];
          }
          let maximumY = clipMaximumY;
          if (maximumY < Infinity) {
            let below = 0;
            for (let k = 0; k < count; k++) if (V[k][1] <= maximumY) below++;
            if (!below) continue;
            if (below === count) maximumY = Infinity;
          }
          let nx = 0, ny = 0, nz = 0;
          for (let k = 0; k < count; k++) {
            const a = V[k], b = V[(k + 1) % count];
            nx += (a[1] - b[1]) * (a[2] + b[2]);
            ny += (a[2] - b[2]) * (a[0] + b[0]);
            nz += (a[0] - b[0]) * (a[1] + b[1]);
          }
          const nlen = Math.hypot(nx, ny, nz);
          if (nlen < 1e-9) continue;
          nx /= nlen;
          ny /= nlen;
          nz /= nlen;
          if (!portalFace && perspectiveWeight * (nx * (V[0][0] - eye.x) + ny * (V[0][1] - eye.y) + nz * (V[0][2] - eye.z)) - orthographicDepth * (nx * view[2] + ny * view[6] + nz * view[10]) >= 0) {
            if (!node.geometry.twoSided) continue;
            nx = -nx; ny = -ny; nz = -nz;
          }
          centerX /= count;
          centerY /= count;
          centerZ /= count;
          const lakeOcclude = node.geometry.lakeOcclude;
          if (lakeOcclude && lakeOcclude[3] > 0 && eye.y > lakeOcclude[1] && centerY < lakeOcclude[1]) {
            const dx = perspectiveWeight * (eye.x - centerX) + orthographicDepth * view[2];
            const dy = perspectiveWeight * (eye.y - centerY) + orthographicDepth * view[6];
            const dz = perspectiveWeight * (eye.z - centerZ) + orthographicDepth * view[10];
            if (dy > 0) {
              const crossing = (lakeOcclude[1] - centerY) / dy;
              if (Math.hypot(centerX + dx * crossing - lakeOcclude[0], centerZ + dz * crossing - lakeOcclude[2]) < lakeOcclude[3]) continue;
            }
          }
          let faceOpacity = opacity;
          if (node.geometry.lightBeam) {
            const along = ((centerX - w[12]) * w[0] + (centerY - w[13]) * w[1] + (centerZ - w[14]) * w[2]) / (w[0] * w[0] + w[1] * w[1] + w[2] * w[2]);
            const fade = Math.max(0, Math.min(1, 1 - along / node.geometry.lightBeam));
            if (node.geometry.roundBeam) {
              const dx = perspectiveWeight * (eye.x - centerX) + orthographicDepth * view[2];
              const dy = perspectiveWeight * (eye.y - centerY) + orthographicDepth * view[6];
              const dz = perspectiveWeight * (eye.z - centerZ) + orthographicDepth * view[10];
              const chord = Math.abs(nx * dx + ny * dy + nz * dz) / Math.max(1e-6, Math.hypot(dx, dy, dz));
              faceOpacity *= 3 * fade * chord;
            } else faceOpacity *= fade * fade;
          }
          // Mode 5 keeps its own palette in the Matrix; clouds are mode 4.
          const matrixNative = matrixMode > 4.5;
          const matrixCloud = matrixMode > 3.5 && !matrixNative;
          const matrixLiving = matrixMode > 1.5 && matrixMode < 3.5 && (matrixMode < 2.5 || face.emissive > 0);
          const permanentFallback = !matrixLiving && !!face.matrixPermanentFallback && !!matrixPermanentCave;
          const flow = matrixLiving || permanentFallback ? Math.hypot(centerX - matrixOriginX, centerZ - matrixOriginZ) : 0;
          const staticCave = face.matrixCave || node.geometry.matrixCave || 0;
          const dynamicCave = !staticCave && (matrixPermanentCave || matrixActive && matrixRadius >= matrixCaveNear) && (matrixLiving || permanentFallback) && matrixCaveBounds && flow >= matrixCaveNear;
          const cave = staticCave || (dynamicCave ? matrixLivingCave(centerX, centerY, centerZ, permanentFallback) : 0);
          let permanent = !matrixNative && matrixPermanentAt(centerX, centerY, centerZ, cave), permanentPossible = permanent, permanentClipNeeded = false;
          if (!matrixNative && matrixPermanentCave && matrixCaves && matrixCaveBounds && (staticCave === matrixPermanentCave || dynamicCave)) {
            let minPlane = Infinity, maxPlane = -Infinity, radius2 = 0;
            for (let k = 0; k < count; k++) {
              const p = V[k], d = matrixPlaneDistance(p[0], p[1], p[2]);
              minPlane = Math.min(minPlane, d); maxPlane = Math.max(maxPlane, d);
              permanent &&= matrixPermanentAt(p[0], p[1], p[2], cave);
              radius2 = Math.max(radius2, (p[0] - centerX) ** 2 + (p[1] - centerY) ** 2 + (p[2] - centerZ) ** 2);
            }
            permanent &&= maxPlane <= 1e-6;
            const at = (matrixPermanentCave - 1) * 4, roomStart = matrixAperture[2] + 2.5 - (matrixAperture[3] || 0.5 * (Math.abs(matrixCaves[at]) + Math.abs(matrixCaves[at + 1])));
            permanentClipNeeded = !permanent || minPlane < -matrixAperture[2] && maxPlane > -matrixAperture[2] || minPlane < -roomStart && maxPlane > -roomStart;
            permanentPossible = minPlane <= 1e-6;
            if (dynamicCave) {
              // Bound the whole face, then evaluate the actual cave/plane at
              // each covered sample. A crossing limb never flips as one node.
              const radius = Math.sqrt(radius2), at = (matrixPermanentCave - 1) * 4;
              const nx = matrixCaves[at], nz = matrixCaves[at + 1], depth = matrixCaves[at + 2] - nx * centerX - nz * centerZ;
              const across = nz * (centerX - matrixCaveBounds[at]) - nx * (centerZ - matrixCaveBounds[at + 2]);
              const height = centerY - matrixCaveBounds[at + 1];
              permanentPossible &&= depth - radius <= matrixCaveBounds[at + 3] && Math.abs(across) - radius <= 3.35 && height + radius >= 0 && height - radius <= 4.15;
              permanent = false;
            }
          }
          const localGlyphSurface = !face.matrixWorldGlyphSurface && !!(node.geometry.matrixLocalGlyphSurface || face.matrixLocalGlyphSurface || staticCave);
          const revealBacking = !!node.geometry.matrixRevealBacking;
          const ownedGlyph = localMatrixGlyph && cave && matrixCaves;
          const reachedGlyph = localMatrixGlyph && node.matrixFullCave && node.matrixFullCave === cave;
          let minimumFront = permanent || reachedGlyph || localMatrixGlyph && !ownedGlyph ? 1 : 0, maximumFront = permanentPossible ? 1 : minimumFront;
          if (!matrixNative && !permanent && !reachedGlyph && matrixActive && (!matrixLiving || matrixLivingGlobal) && (!localMatrixGlyph || ownedGlyph)) {
            let radiusSquared = 0;
            for (let k = 0; k < count; k++) radiusSquared = Math.max(radiusSquared, (V[k][0] - centerX) ** 2 + (V[k][2] - centerZ) ** 2);
            const distance = matrixCloud ? Math.min(matrixTravel(centerX, centerZ, cave), 36) : matrixTravel(centerX, centerZ, cave), margin = Math.sqrt(radiusSquared) * (cave && matrixCaves ? Math.SQRT2 : 1);
            // Cap the whole living face's travel interval, not its centre, so distant occupants keep partial reveal pixels.
            // Cave paths keep their entrance distance.
            const livingOutside = matrixLiving && !cave;
            minimumFront = Math.max(minimumFront, matrixFront(livingOutside ? Math.min(distance + margin, 36) : distance + margin));
            maximumFront = Math.max(maximumFront, matrixFront(livingOutside ? Math.min(Math.max(0, distance - margin), 36) : Math.max(0, distance - margin)));
          }
          if ((localMatrixGlyph || revealBacking) && maximumFront <= 0) continue;
          const partial = maximumFront > 0 && minimumFront < 1;
          const matrixAmount = !localMatrixGlyph && !partial ? minimumFront : 0;
          const clipPermanent = permanentClipNeeded && localMatrixGlyph && !matrixActive && staticCave === matrixPermanentCave && matrixPermanentPlane;
          let firstRegion = 0, lastRegion = 0, permanentReach = 0;
          if (clipPermanent) {
            let minDepth = Infinity, maxDepth = -Infinity;
            for (let k = 0; k < count; k++) {
              const depth = -matrixPlaneDistance(V[k][0], V[k][1], V[k][2]);
              minDepth = Math.min(minDepth, depth); maxDepth = Math.max(maxDepth, depth);
              for (let axis = 0; axis < 3; axis++) permanentFace[k * 3 + axis] = V[k][axis];
            }
            const at = (matrixPermanentCave - 1) * 4;
            permanentReach = matrixAperture[3] || 0.5 * (Math.abs(matrixCaves[at]) + Math.abs(matrixCaves[at + 1]));
            firstRegion = minDepth <= matrixAperture[2] ? 0 : minDepth <= matrixAperture[2] + 2.5 - permanentReach ? 1 : 2;
            lastRegion = maxDepth <= matrixAperture[2] ? 0 : maxDepth <= matrixAperture[2] + 2.5 - permanentReach ? 1 : 2;
          }
          // Clip native voxel faces themselves, including their extrusion, to
          // the union of the aperture, tunnel and room before rasterization.
          for (let region = firstRegion; region <= lastRegion; region++) {
            let surface = null, surfaceCount = count;
            if (clipPermanent) {
              surface = MIRROR_CLIP_IN; for (let k = 0; k < count * 3; k++) surface[k] = permanentFace[k];
              const at = (matrixPermanentCave - 1) * 4, sr = matrixCaves[at], cr = matrixCaves[at + 1], across = -cr * matrixCaveBounds[at] + sr * matrixCaveBounds[at + 2];
              const half = region === 0 ? matrixAperture[0] : matrixAperture[0] + (region === 2 ? 0.5 : 0) + permanentReach, ceiling = matrixAperture[1] + (region === 2 ? 1 : 0);
              for (let side = 0; side < 6; side++) {
                const destination = surface === MIRROR_CLIP_IN ? MIRROR_CLIP_OUT : MIRROR_CLIP_IN;
                if (side === 0) surfaceCount = clipPlane(surface, surfaceCount, matrixPermanentPlane[0], matrixPermanentPlane[1], matrixPermanentPlane[2], matrixPermanentPlane[3] + (region === 0 ? 0 : region === 1 ? matrixAperture[2] : matrixAperture[2] + 2.5 - permanentReach), destination);
                else if (side === 1) surfaceCount = clipPlane(surface, surfaceCount, -matrixPermanentPlane[0], -matrixPermanentPlane[1], -matrixPermanentPlane[2], -matrixPermanentPlane[3] - (region === 0 ? matrixAperture[2] : region === 1 ? matrixAperture[2] + 2.5 - permanentReach : matrixCaveBounds[at + 3] + permanentReach), destination);
                else if (side < 4) { const sign = side === 2 ? 1 : -1; surfaceCount = clipPlane(surface, surfaceCount, cr * sign, 0, -sr * sign, across * sign - half, destination); }
                else surfaceCount = clipPlane(surface, surfaceCount, 0, side === 4 ? -1 : 1, 0, side === 4 ? matrixCaveBounds[at + 1] : -matrixCaveBounds[at + 1] - ceiling, destination);
                surface = destination;
                if (surfaceCount < 3) break;
              }
              if (surfaceCount < 3) continue;
            }
            const minimumY = Math.max(clipMinimumY, mirrorMinimumY);
            // Only clipped geometry needs its face copied into the clip buffers.
            if (!surface && (minimumY > -Infinity || maximumY < Infinity)) {
              surface = MIRROR_CLIP_IN;
              for (let k = 0; k < count; k++) {
                surface[k * 3] = V[k][0]; surface[k * 3 + 1] = V[k][1]; surface[k * 3 + 2] = V[k][2];
              }
            }
            if (minimumY > -Infinity) {
              const destination = surface === MIRROR_CLIP_IN ? MIRROR_CLIP_OUT : MIRROR_CLIP_IN;
              surfaceCount = clipHeight(surface, surfaceCount, minimumY, destination);
              surface = destination;
              if (surfaceCount < 3) continue;
            }
            if (maximumY < Infinity) {
              const destination = surface === MIRROR_CLIP_IN ? MIRROR_CLIP_OUT : MIRROR_CLIP_IN;
              surfaceCount = clipHeight(surface, surfaceCount, maximumY, destination, false);
              surface = destination;
              if (surfaceCount < 3) continue;
            }
            if (objectClip) {
              if (!surface) {
                surface = MIRROR_CLIP_IN;
                for (let k = 0; k < count; k++) {
                  surface[k * 3] = V[k][0]; surface[k * 3 + 1] = V[k][1]; surface[k * 3 + 2] = V[k][2];
                }
              }
              const destination = surface === MIRROR_CLIP_IN ? MIRROR_CLIP_OUT : MIRROR_CLIP_IN;
              surfaceCount = clipPlane(surface, surfaceCount, objectClip[0], objectClip[1], objectClip[2], objectClip[3], destination);
              surface = destination;
              if (surfaceCount < 3) continue;
            }
            // A slab (n, d) keeps |n.p + d| <= 1: two planes, n.p + d - 1 <= 0 and -n.p - d - 1 <= 0.
            for (let slabIndex = 0; slabIndex < 2; slabIndex++) {
              const slab = slabIndex ? node.geometry.clipSlab2 : node.geometry.clipSlab;
              if (!slab) continue;
              if (!surface) {
                surface = MIRROR_CLIP_IN;
                for (let k = 0; k < count; k++) {
                  surface[k * 3] = V[k][0]; surface[k * 3 + 1] = V[k][1]; surface[k * 3 + 2] = V[k][2];
                }
              }
              for (let sign = 1; sign >= -1 && surfaceCount >= 3; sign -= 2) {
                const destination = surface === MIRROR_CLIP_IN ? MIRROR_CLIP_OUT : MIRROR_CLIP_IN;
                surfaceCount = clipPlane(surface, surfaceCount, slab[0] * sign, slab[1] * sign, slab[2] * sign, slab[3] * sign - 1, destination);
                surface = destination;
              }
            }
            if (surface && surfaceCount < 3) continue;
            if (selective) beginCutaway(surface, surfaceCount);
            for (let piece = 0; selective ? nextCutaway() : piece < 1; piece++) {
              if (selective) { surface = cutawaySurface; surfaceCount = cutawayCount; }
              // Cache screen coordinates alongside the view-space point. Most
              // faces share vertices and never touch a clipping plane.
              const clipDepth = mirrorFace ? 1e-7 : near;
              let direct = !surface && cacheVerts;
              if (direct) {
                let inside = 0;
                for (let k = 0; k < count; k++) {
                  const slot = (idx[start+k] << lakeBit) | variant, at = slot*3;
                  if (vStamp[slot] !== gen) {
                    mat4.transformPoint(V[k], view, wCache[at], wCache[at+1], wCache[at+2]);
                    const vx=V[k][0], vy=V[k][1], vz=V[k][2];
                    vCache[at]=vx; vCache[at+1]=vy; vCache[at+2]=vz; vStamp[slot]=gen;
                    if (vz <= -clipDepth) {
                      const scale = f / projectedDepth(-vz);
                      screenCache[slot*2] = width/2 + vx*scale;
                      screenCache[slot*2+1] = height/2 - vy*scale;
                    }
                  }
                  if (vCache[at+2] <= -clipDepth) inside++;
                }
                if (!inside) continue;
                direct = inside === count;
                if (!direct) for (let k=0; k<count; k++) {
                  const at=((idx[start+k]<<lakeBit)|variant)*3;
                  CLIP_IN[k*3]=vCache[at]; CLIP_IN[k*3+1]=vCache[at+1]; CLIP_IN[k*3+2]=vCache[at+2];
                }
              } else for (let k=0; k<surfaceCount; k++) {
                if (surface) mat4.transformPoint(V[k], view, surface[k*3], surface[k*3+1], surface[k*3+2]);
                else mat4.transformPoint(V[k], view, V[k][0], V[k][1], V[k][2]);
                CLIP_IN[k*3]=V[k][0]; CLIP_IN[k*3+1]=V[k][1]; CLIP_IN[k*3+2]=V[k][2];
              }
              const clipped = direct ? count : clipNear(CLIP_IN, surfaceCount, clipDepth, CLIP_OUT);
              if (clipped < 3) continue;
              const rec = acquire(clipped);
              let zsum = 0, minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
              for (let k=0; k<clipped; k++) {
                if (direct) {
                  const slot = (idx[start+k] << lakeBit) | variant;
                  rec.pts[k*2] = screenCache[slot*2]; rec.pts[k*2+1] = screenCache[slot*2+1]; zsum += vCache[slot*3+2];
                } else {
                  const cz = CLIP_OUT[k*3+2], scale = f / projectedDepth(-cz);
                  rec.pts[k*2] = width/2 + CLIP_OUT[k*3]*scale;
                  rec.pts[k*2+1] = height/2 - CLIP_OUT[k*3+1]*scale; zsum += cz;
                }
                minX = Math.min(minX, rec.pts[k*2]); maxX = Math.max(maxX, rec.pts[k*2]);
                minY = Math.min(minY, rec.pts[k*2+1]); maxY = Math.max(maxY, rec.pts[k*2+1]);
              }
              rec.n = clipped;
              const faceDepth = zsum / clipped;
              // Keep depth order within the relief, but fit it wholly into the layer just above the backing.
              const delta = decal ? faceDepth - layerDepth : 0;
              rec.depth = (decal ? layerDepth + (1 + .49 * delta / (1 + Math.abs(delta))) * LAYER_DEPTH :
                face.layer === undefined ? faceDepth : layerDepth + (layerBase + face.layer) * LAYER_DEPTH) - (node.depthBias || 0);
              rec.depthOffset = !!node.geometry.depthOffset;
              rec.line = false;
              rec.smokeOpacity = faceOpacity;
              rec.frost = !!node.geometry.frostPlane;
              // From above the slab, sort its relief (up to 82 mm deep)
              // under the woven rugs and the people sitting on them.
              if (solids && centerY >= solids.floor - .1) {
                rec.band = rec.frost ? 1 : node.geometry.imageSurface?.pile ? 2 : 3;
              }
              rec.mirror = mirrorFace;
              rec.mirrorNode = mirrorFace ? node : null;
              rec.imageNode = node.geometry.imageSurface ? node : null;
              if (node.geometry.imageSurface?.canvas) {
                rec.imageA = face.i[0]; rec.imageB = face.i[1]; rec.imageC = face.i[2]; rec.imageD = count === 3 ? rec.imageC : face.i[3];
              }
              rec.scrMinX = minX; rec.scrMinY = minY; rec.scrMaxX = maxX; rec.scrMaxY = maxY;
              if (mirrorFace) {
                rec.mirrorMinX = rec.mirrorMinY = Infinity;
                rec.mirrorMaxX = rec.mirrorMaxY = -Infinity;
                for (let k = 0; k < count; k++) {
                  const at = idx[start + k] * 3;
                  rec.mirrorMinX = Math.min(rec.mirrorMinX, verts[at]); rec.mirrorMaxX = Math.max(rec.mirrorMaxX, verts[at]);
                  rec.mirrorMinY = Math.min(rec.mirrorMinY, verts[at + 1]); rec.mirrorMaxY = Math.max(rec.mirrorMaxY, verts[at + 1]);
                }
              }
              rec.portal = portalFace;
              rec.matrixGlyph = localMatrixGlyph;
              rec.matrixGlyphOpacity = (node.geometry.matrixGlyphOpacity ?? 1) * opacity;
              rec.matrixCave = cave;
              // Keep cave travel for any owned or crossing face; distant static
              // fallbacks need only the ordinary radial wave sample.
              rec.matrixDynamic = dynamicCave && (matrixLiving || cave || permanentPossible);
              rec.matrixPermanentOnly = permanentFallback;
              rec.matrixLocal = localGlyphSurface;
              rec.matrixPartial = partial;
              rec.matrixBacking = revealBacking;
              if (localMatrixGlyph) {
                rec.matrixNx = glyphNx; rec.matrixNy = glyphNy; rec.matrixNz = glyphNz;
                rec.matrixPlane = glyphPlane; rec.matrixCenterDepth = glyphDepth;
                rec.matrixFaceNx = nx; rec.matrixFaceNy = ny; rec.matrixFaceNz = nz;
                rec.matrixFacePlane = nx * (centerX - eye.x) + ny * (centerY - eye.y) + nz * (centerZ - eye.z);
              } else if (maximumFront && localGlyphSurface) matrixPlaneSlot(nx, ny, nz, nx * centerX + ny * centerY + nz * centerZ, true, rec.depth);
              if (maximumFront && !localMatrixGlyph) {
                if (matrixLiving) matrixLivingSurfaces++;
                else matrixSurfaces++;
              }
              // Offscreen receivers still register plane depth for visible glyphs; skip only shading and the draw record.
              if (maxX < -2 || minX > width + 2 || maxY < -2 || minY > height + 2) { rec.mirrorNode = rec.imageNode = null; poolUsed--; continue; }
              if (node.mirrorShard && !shardDrawn) { mirrorDebug.shardsDrawn++; shardDrawn = true; }
              const emissive = Math.max((face.emissive || 0) * materialGlow, ember * 0.9);
              rec.matrixLiving = matrixLiving;
              let k, glyphDistance = 0;
              if (localMatrixGlyph) {
                const side = 1 - smooth((Math.abs(nx * w[8] + ny * w[9] + nz * w[10]) / glyphLength - 0.45) / 0.45);
                const vx = eye.x - centerX, vy = eye.y - centerY, vz = eye.z - centerZ, vlen = glyphDistance = Math.hypot(vx, vy, vz);
                const sideShade = 0.7 + Math.max(0, nx * lightDir[0] + ny * lightDir[1] + nz * lightDir[2]) * 0.22 + Math.max(0, (nx * vx + ny * vy + nz * vz) / vlen) * 0.08;
                k = lerp(0.78, 1.15, Math.min(1, emissive)) * lerp(1, sideShade, side);
              } else {
                const diffuse = Math.max(diffuseFloor, nx * lightDir[0] + ny * lightDir[1] + nz * lightDir[2]);
                const hemi = Math.max(ambientFloor, lerp(groundLuma, skyLuma, ny * 0.5 + 0.5));
                const relit = relitCount ? relitAt(centerX, centerY, centerZ) : 1;
                const light = Math.min(1, (hemi + diffuse * 0.7 * directStrength) * relit);
                k = lerp(node.oogaBody ? bodyFill(light) : light, 1.1, Math.min(1, emissive));
              }
              k = lerp(k, 1.3, node.scorch > 0 ? 0 : node.highlight * 0.4);
              const c = cursor ? cursor.color.data : face.color, colorStart = cursor ? cursor.color.start : 0;
              const r = c[colorStart], g = c[colorStart + 1], b = c[colorStart + 2];
              const detail = 0.72 + (r * 0.2126 + g * 0.7152 + b * 0.0722) / 255 * scorch * 0.28;
              const heat = 255 * detail;
              const cr = lerp(r * scorch, heat, ember * 0.9);
              const cg = lerp(g * scorch, heat * (0.12 + ember * 0.85), ember * 0.9);
              const cb = lerp(b * scorch, heat * (0.01 + ember * ember * ember * 0.74), ember * 0.9);
              const tip = node.tip > 1.5 ? 0 : node.tip || 0;
              const fog = (localMatrixGlyph ? smooth((glyphDistance - fogNear) / (fogFar - fogNear)) : Math.min(1, Math.max(0, (-rec.depth - fogNear) / (fogFar - fogNear))))
                * (1 - (node.geometry.fogPierce || 0) * (node.geometry.fogKeep ? 1 : 1 - fogVeil));
              const beam = localMatrixGlyph ? 0 : spotEnergy(centerX, centerY, centerZ, nx, ny, nz) * (1 - Math.min(1, emissive));
              let pointR = 0, pointG = 0, pointB = 0;
              if (characterProjection && (node.geometry.characterPart || node.geometry.receiveProjection)) {
                const {origin,shape,direction,map,pixels,hearth,vault}=characterProjection;
                // Trace in the chapel's frame, then dot the world normal with the rotated light.
                const chapelX=-centerZ, chapelZ=centerX;
                const wallPanes=map.width/map.height-2;
                const dist=(origin[0]-chapelX)*shape[3], along=chapelZ+dist*direction[2]-origin[2];
                let bay=Math.round(along/origin[3]), u=.5+shape[2]*(along-bay*origin[3])/shape[0];
                let v=1-(centerY+dist*direction[1]-origin[1])/shape[1];
                const roofU=.5+(chapelX-vault[0])/vault[2],roofV=.5+(chapelZ-vault[1])/vault[3];
                if(ny>0 && roofU>=0 && roofU<1 && roofV>=0 && roofV<1){
                  const w=map.height,at=4*(Math.floor(roofV*w)*map.width+(wallPanes+1)*w+Math.floor(roofU*w));
                  const gain=.60*ny*(1-Math.min(1,emissive))/255;
                  pointR+=pixels[at]*gain;pointG+=pixels[at+1]*gain;pointB+=pixels[at+2]*gain;
                }
                const hearthDist=(hearth[1]-chapelZ)/direction[2];
                const onHearth=hearthDist>0 && hearthDist<dist;
                if(onHearth){
                  bay=wallPanes;u=.5+(chapelX+hearthDist*direction[0]-hearth[0])/hearth[2];
                  v=1-(centerY+hearthDist*direction[1]-.02)/hearth[3];
                }
                if(dist>0 && bay>=0 && (bay<wallPanes || onHearth) && u>=0 && u<1 && v>=0 && v<1){
                  const w=map.height,at=4*(Math.floor(v*w)*map.width+bay*w+Math.floor(u*w));
                  const gain=1.36*Math.max(0,nx*direction[2]+ny*direction[1]-nz*direction[0])*(1-Math.min(1,emissive))/255;
                  pointR+=pixels[at]*gain;pointG+=pixels[at+1]*gain;pointB+=pixels[at+2]*gain;
                }
              }
              if (!localMatrixGlyph) for (let i = 0; i < pointLightCount; i++) {
                const o = i * 8, dx = pointLights[o] - centerX, dy = pointLights[o + 1] - centerY, dz = pointLights[o + 2] - centerZ;
                const radius = pointLights[o + 3], distance2 = dx * dx + dy * dy + dz * dz;
                if (distance2 >= radius * radius || distance2 < 1e-8) continue;
                const distance = Math.sqrt(distance2), facing = Math.max(0, (nx * dx + ny * dy + nz * dz) / distance);
                const falloff = 1 - distance / radius;
                const strength = (pointLights[o + 7] > 0.5 ? 0.72 * (1 - smooth((distance / radius - 0.2) / 0.8)) : falloff * falloff) * facing * (1 - Math.min(1, emissive));
                pointR += pointLights[o + 4] * strength;
                pointG += pointLights[o + 5] * strength;
                pointB += pointLights[o + 6] * strength;
              }
              if (node.geometry.imageSurface?.canvas) {
                const tint = tip * 0.88;
                rec.canvasR = (k + pointR + (beam ? beam * spotLight[8] : 0)) * scorch * (1 - tint) * (1 - fog);
                rec.canvasG = (k + pointG + (beam ? beam * spotLight[9] : 0)) * scorch * (1 - tint) * (1 - fog);
                rec.canvasB = (k + pointB + (beam ? beam * spotLight[10] : 0)) * scorch * (1 - tint) * (1 - fog);
                rec.canvasAddR = 214 * tint * (1 - fog) + fogRgb[0] * fog;
                rec.canvasAddG = 255 * tint * (1 - fog) + fogRgb[1] * fog;
                rec.canvasAddB = 227 * tint * (1 - fog) + fogRgb[2] * fog;
              }
              let red = lerp(lerp(cr * (k + pointR + (beam ? beam * spotLight[8] : 0)), 214, tip * 0.88), fogRgb[0], fog);
              let green = lerp(lerp(cg * (k + pointG + (beam ? beam * spotLight[9] : 0)), 255, tip * 0.88), fogRgb[1], fog);
              let blue = lerp(lerp(cb * (k + pointB + (beam ? beam * spotLight[10] : 0)), 227, tip * 0.88), fogRgb[2], fog);
              if (blacklight && blacklight[3] > 0) {
                const pale = smooth((Math.min(cr, cg, cb) / 255 - 0.55) / 0.39);
                const bright = smooth(((cr * 0.2126 + cg * 0.7152 + cb * 0.0722) / 255 - 0.55) / 0.35);
                const fluorescence = node.geometry.glass || node.geometry.glassOpacity ? 0 : Math.max(pale, bright * 0.35) * blacklight[3] * (1 - Math.min(1, emissive)) * (1 - fog);
                const shade = node.geometry.glass || node.geometry.glassOpacity ? 1 : lerp(0.3 + Math.max(pale, bright * 0.35) * 0.7, 1, Math.min(1, emissive));
                const visibility = 1 - 0.3 * smooth((Math.hypot(centerX - blacklight[0], centerY - blacklight[1], centerZ - blacklight[2]) - 4) / 10);
                // Canvas has no bloom pass, but keeps the same pale pigments and Ooga-centred darkness.
                red = lerp(fogRgb[0], red * shade + lerp(cr, 40.8, pale * 0.95) * fluorescence, visibility);
                green = lerp(fogRgb[1], green * shade + lerp(cg, 255, pale * 0.95) * fluorescence, visibility);
                blue = lerp(fogRgb[2], blue * shade + lerp(cb, 102, pale * 0.95) * fluorescence, visibility);
                if (node.geometry.imageSurface?.canvas) {
                  rec.canvasR *= visibility; rec.canvasG *= visibility; rec.canvasB *= visibility;
                  rec.canvasAddR = lerp(fogRgb[0], rec.canvasAddR, visibility);
                  rec.canvasAddG = lerp(fogRgb[1], rec.canvasAddG, visibility);
                  rec.canvasAddB = lerp(fogRgb[2], rec.canvasAddB, visibility);
                }
              }
              // Clear panes pick up the key light and become brighter toward a glancing view.
              if (node.geometry.glassOpacity && node.geometry.glassGrazing) {
                const dx=perspectiveWeight*(eye.x-centerX)+orthographicDepth*view[2];
                const dy=perspectiveWeight*(eye.y-centerY)+orthographicDepth*view[6];
                const dz=perspectiveWeight*(eye.z-centerZ)+orthographicDepth*view[10];
                const inv=1/(Math.hypot(dx,dy,dz)||1), nv=(nx*dx+ny*dy+nz*dz)*inv;
                const grazing=(1-Math.min(1,Math.abs(nv)))**3*node.geometry.glassGrazing;
                const nl=nx*lightDir[0]+ny*lightDir[1]+nz*lightDir[2];
                const glint=Math.max(0,2*nl*nv-(lightDir[0]*dx+lightDir[1]*dy+lightDir[2]*dz)*inv)**36;
                const shine=.7*grazing+.35*glint;
                red=lerp(red,224,shine); green=lerp(green,255,shine); blue=lerp(blue,250,shine);
                const base=node.geometry.glassOpacity;
                rec.smokeOpacity=faceOpacity/base*(base+(.72-base)*grazing+.12*glint);
              }
              if (face.water === "moonlit") {
                const range=Math.hypot(eye.x-centerX,eye.z-centerZ);
                const swell=(.5+.31*Math.sin(centerX*.24-centerZ*.17+waterTime*.54)
                  +.19*Math.sin(centerX*.11+centerZ*.31-waterTime*.32))/(1+range*.027);
                const haze=eye.y>centerY?smooth((range-160)/660):0;
                red=lerp(13+18*swell,skyInts[0],haze);
                green=lerp(45+53*swell,skyInts[1],haze);
                blue=lerp(71+48*swell,skyInts[2],haze);
                if (node.geometry.waterWarm) { red=214+41*swell; green=92+48*swell; blue=16+18*swell; }
                rec.smokeOpacity=Math.min(.98,opacity+.44*range/(range+8));
              } else if (face.lake && node.geometry.lakeWaves?.basin) {
                BL.poolWater.sampleWaves(waterWave,centerX,centerZ,node.geometry.lakeWaves);
                const sx=-waterWave[1], sz=-waterWave[2], len=Math.hypot(sx,1,sz);
                const light=Math.max(0,(-.46*sx+.95+.64*sz)/(1.234*len));
                const ex=eye.x-centerX, ey=eye.y-centerY, ez=eye.z-centerZ, el=Math.hypot(ex,ey,ez)||1;
                const hx=ex/el-.46/1.234, hy=ey/el+.95/1.234, hz=ez/el+.64/1.234;
                const glint=Math.pow(Math.max(0,(sx*hx+hy+sz*hz)/(len*(Math.hypot(hx,hy,hz)||1))),30);
                const grazing=(1-Math.min(1,Math.abs(sx*ex+ey+sz*ez)/(len*el)))**2;
                const shine=255*(.62*glint+.16*grazing), shade=.52+.52*light;
                red=lerp(c[colorStart]*shade+shine,fogRgb[0],fog);
                green=lerp(c[colorStart+1]*shade+.84*shine,fogRgb[1],fog);
                blue=lerp(c[colorStart+2]*shade+.58*shine,fogRgb[2],fog);
                const clear=node.geometry.lakeClear;
                rec.smokeOpacity=clear ? opacity-clear[3]*(1-smooth(Math.min(1,Math.hypot(centerX-clear[0],centerZ-clear[1])/clear[2]))) : opacity;
              } else if (face.lake) {
                // Match the WebGL waterfall palette and rectangular cells, including displaced wave lighting.
                const flow = node.geometry.lakeFlow, curve = node.geometry.lakeFlowCurve;
                let coordX = flow ? centerX * flow[0] + centerY * flow[1] + centerZ * flow[2] + flow[3] : centerX;
                let coordZ = flow ? centerX * flow[4] + centerY * flow[5] + centerZ * flow[6] + flow[7] : centerZ;
                if (curve) {
                  const dx = centerX - curve[0], dz = centerZ - curve[1], tau = Math.PI * 2;
                  coordX = Math.hypot(dx, dz);
                  coordZ = ((Math.atan2(dx, dz) - curve[2]) % tau + tau) % tau * curve[3];
                }
                const flowX = coordX + 0.12 * Math.sin(coordZ * 0.35 + waterTime * 0.4) - waterTime * 0.08, flowZ = coordZ - waterTime * 0.3;
                let h = (Math.imul(Math.floor(flowX / 0.25), 73856093) ^ Math.imul(Math.floor(flowZ / 0.75), 19349663)) >>> 0;
                h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
                const band = h % 3, foam = h % 13 === 0 && flowZ / 0.75 - Math.floor(flowZ / 0.75) < 1 / 3;
                waterWave.fill(0);
                if (node.geometry.lakeWaves) BL.poolWater.sampleWaves(waterWave, centerX, centerZ, node.geometry.lakeWaves, node.geometry.lakeWaveEnd);
                // The hanging water uses its curved face normal; the free surface uses the wave gradient.
                const side = ny < 0 ? -1 : 1, waving = !!node.geometry.lakeWaves;
                const waterNx = waving ? -waterWave[1] : nx * side, waterNy = waving ? 1 : ny * side, waterNz = waving ? -waterWave[2] : nz * side;
                const length = Math.hypot(waterNx, waterNy, waterNz);
                const shade = 0.88 + 0.22 * Math.max(0, (-waterNx * 0.4 + waterNy + waterNz * 0.3) / length / Math.sqrt(1.25));
                const pulse = 0.96 + 0.08 * Math.sin(coordZ * 1.04719755 - waterTime * Math.PI);
                const grain = 0.94 + 0.06 * Math.sin(flowX * 43) * Math.sin(flowZ * 31);
                const sheen = (0.5 + 0.5 * Math.sin(flowX * 6 + Math.sin(flowZ * 4))) ** 12;
                const glow = shade * pulse * grain * Math.max(0.35, materialGlow) * 1.08;
                const dx = perspectiveWeight * (eye.x - centerX) + orthographicDepth * view[2];
                const dy = perspectiveWeight * (eye.y - centerY) + orthographicDepth * view[6];
                const dz = perspectiveWeight * (eye.z - centerZ) + orthographicDepth * view[10];
                const grazing = 1 - Math.min(1, Math.abs((waterNx * dx + waterNy * dy + waterNz * dz) / length / (Math.hypot(dx, dy, dz) || 1)));
                rec.smokeOpacity = Math.min(0.95, opacity + (foam ? 0.12 : 0) + grazing * grazing * 0.06);
                red = lerp((foam ? 226 : band === 0 ? 45 : band === 1 ? 74 : 124) * glow + 25.5 * sheen, fogRgb[0], fog);
                green = lerp((foam ? 245 : band === 0 ? 125 : band === 1 ? 166 : 200) * glow + 40.8 * sheen, fogRgb[1], fog);
                blue = lerp(255 * glow + 45.9 * sheen, fogRgb[2], fog);
                const charge = node.geometry.lakeCharge;
                if (charge && charge[1] > 0) {
                  let distanceAlong = charge[2] < 1.5 ? Math.hypot(centerX - charge[4], centerZ - charge[5]) : Math.abs(coordZ);
                  if (charge[2] > 2.5) distanceAlong = Math.min(distanceAlong, Math.max(0, charge[3] - distanceAlong));
                  const lit = 1 - smooth((distanceAlong - charge[0] + 0.45) / 0.6);
                  const leading = 1 - smooth(Math.abs(distanceAlong - charge[0]) / 0.9);
                  const strength = Math.min(1, charge[1] * (lit * 0.7 + leading * 0.3));
                  red = lerp(red, lerp(215, fogRgb[0], fog), strength * 0.75);
                  green = lerp(green, lerp(245, fogRgb[1], fog), strength * 0.75);
                  blue = lerp(blue, lerp(255, fogRgb[2], fog), strength * 0.75);
                }
              }
              if (liquid) {
                const time = node.portalTime, radius = rectangular?Math.max(Math.abs(liquidX),Math.abs(liquidZ)):Math.hypot(liquidX, liquidZ);
                const interference = Math.sin(Math.hypot(liquidX - 0.22, liquidZ + 0.17) * 32 - time * 4)
                  + Math.sin(Math.hypot(liquidX + 0.31, liquidZ - 0.24) * 25 - time * 3);
                const crest = smooth((interference - 0.8) / 1.1), pulse = (0.5 + 0.5 * Math.sin(radius * 20 - time * 2)) ** 12;
                const shine = crest * 0.55 + pulse * 0.18 + smooth((radius - 0.88) / 0.12) * 0.25;
                red = lerp(6 + shine * 85, fogRgb[0], fog);
                green = lerp(44 + interference * 14 + shine * 140, fogRgb[1], fog);
                blue = lerp(92 + interference * 22 + shine * 150, fogRgb[2], fog);
              }
              if (maximumFront && !localMatrixGlyph) {
                const pulse = matrixLiving ? 0.88 + Math.sin(matrixTime * 2.2 - flow * 0.5) * 0.08 : 0;
                const matrixFog = smooth((Math.hypot(centerX - eye.x, centerY - eye.y, centerZ - eye.z) - fogNear) / (fogFar - fogNear));
                const mr = matrixLiving ? 214 * pulse : fogRgb[0] * matrixFog;
                const mg = matrixLiving ? 255 * pulse : fogRgb[1] * matrixFog;
                const mb = matrixLiving ? 227 * pulse : fogRgb[2] * matrixFog;
                rec.matrixRed = mr; rec.matrixGreen = mg; rec.matrixBlue = mb;
                red = lerp(red, mr, matrixAmount);
                green = lerp(green, mg, matrixAmount);
                blue = lerp(blue, mb, matrixAmount);
                if (node.geometry.imageSurface?.canvas) {
                  rec.canvasR *= 1 - matrixAmount; rec.canvasG *= 1 - matrixAmount; rec.canvasB *= 1 - matrixAmount;
                  rec.canvasAddR = lerp(rec.canvasAddR, mr, matrixAmount);
                  rec.canvasAddG = lerp(rec.canvasAddG, mg, matrixAmount);
                  rec.canvasAddB = lerp(rec.canvasAddB, mb, matrixAmount);
                }
              }
              if (!localMatrixGlyph) rec.style = rec.mirror ? mirrorStyle : styleFor(Math.min(255, Math.round(red)), Math.min(255, Math.round(green)), Math.min(255, Math.round(blue)));
              rec.matrix = 0;
              if (localMatrixGlyph || maximumFront && (partial || !matrixLiving && !localGlyphSurface)) {
                rec.matrixMinX = Math.max(0, Math.floor(Math.min(width, minX))); rec.matrixMaxX = Math.min(width, Math.ceil(Math.max(0, maxX)));
                rec.matrixMinY = Math.max(0, Math.floor(Math.min(height, minY))); rec.matrixMaxY = Math.min(height, Math.ceil(Math.max(0, maxY)));
                if (rec.matrixMaxX > rec.matrixMinX && rec.matrixMaxY > rec.matrixMinY) {
                  if (localMatrixGlyph) {
                    rec.matrixRed = Math.max(0, red - fogRgb[0] * fog);
                    rec.matrixGreen = Math.max(0, green - fogRgb[1] * fog);
                    rec.matrixBlue = Math.max(0, blue - fogRgb[2] * fog);
                    rec.style = styleFor(Math.min(255, Math.round(rec.matrixRed)), Math.min(255, Math.round(rec.matrixGreen)), Math.min(255, Math.round(rec.matrixBlue)));
                  } else {
                    rec.matrix = maximumFront;
                    rec.matrixWall = Math.abs(ny) >= Math.max(Math.abs(nx), Math.abs(nz)) ? 0 : Math.abs(nx) >= Math.abs(nz) ? 1 : 2;
                    rec.matrixNx = nx; rec.matrixNy = ny; rec.matrixNz = nz;
                    rec.matrixPlane = nx * (centerX - eye.x) + ny * (centerY - eye.y) + nz * (centerZ - eye.z);
                  }
                  matrixArea += (rec.matrixMaxX - rec.matrixMinX) * (rec.matrixMaxY - rec.matrixMinY);
                }
              }
            }
          }
        }
      }
      if (lines) {
        for (const line of lines) {
          const a = line.i[0] * 3, b = line.i[1] * 3;
          mat4.transformPoint(V[0], w, verts[a], verts[a + 1], verts[a + 2]);
          mat4.transformPoint(V[1], w, verts[b], verts[b + 1], verts[b + 2]);
          if (projective) {
            divideW(V[0], w, verts[a], verts[a + 1], verts[a + 2]);
            divideW(V[1], w, verts[b], verts[b + 1], verts[b + 2]);
          }
          if (objectClip) {
            const da = objectClip[0] * V[0][0] + objectClip[1] * V[0][1] + objectClip[2] * V[0][2] + objectClip[3];
            const db = objectClip[0] * V[1][0] + objectClip[1] * V[1][1] + objectClip[2] * V[1][2] + objectClip[3];
            if (da > 0 && db > 0) continue;
            if (da > 0 || db > 0) {
              const end = V[da > 0 ? 0 : 1], other = V[da > 0 ? 1 : 0], amount = da > 0 ? da / (da - db) : db / (db - da);
              for (let k = 0; k < 3; k++) end[k] = lerp(end[k], other[k], amount);
            }
          }
          if (V[0][1] < clipMinimumY && V[1][1] < clipMinimumY) continue;
          if (V[0][1] < clipMinimumY || V[1][1] < clipMinimumY) {
            const end = V[V[0][1] < clipMinimumY ? 0 : 1], other = V[V[0][1] < clipMinimumY ? 1 : 0];
            const amount = (clipMinimumY - end[1]) / (other[1] - end[1]);
            end[0] = lerp(end[0], other[0], amount); end[2] = lerp(end[2], other[2], amount); end[1] = clipMinimumY;
          }
          if (V[0][1] > clipMaximumY && V[1][1] > clipMaximumY) continue;
          if (V[0][1] > clipMaximumY || V[1][1] > clipMaximumY) {
            const end = V[V[0][1] > clipMaximumY ? 0 : 1], other = V[V[0][1] > clipMaximumY ? 1 : 0];
            const amount = (clipMaximumY - end[1]) / (other[1] - end[1]);
            end[0] = lerp(end[0], other[0], amount); end[2] = lerp(end[2], other[2], amount); end[1] = clipMaximumY;
          }
          lineWorld.set(V[0], 0); lineWorld.set(V[1], 3);
          cutawayLine(selective ? cutawayRegionCount : 0);
          for (let interval = 0; interval < lineRangeCount; interval++) {
            for (let k = 0; k < 2; k++) {
              const t = lineRanges[interval * 2 + k];
              mat4.transformPoint(V[k], view, lerp(lineWorld[0], lineWorld[3], t),
                lerp(lineWorld[1], lineWorld[4], t), lerp(lineWorld[2], lineWorld[5], t));
            }
            CLIP_IN.set(V[0], 0);
            CLIP_IN.set(V[1], 3);
            const clipped = clipNear(CLIP_IN, 2, near, CLIP_OUT);
            if (clipped < 2) continue;
            const rec = acquire();
            for (let k = 0; k < 2; k++) {
              const cz = CLIP_OUT[k * 3 + 2];
              const scale = f / projectedDepth(-cz);
              rec.pts[k * 2] = width / 2 + CLIP_OUT[k * 3] * scale;
              rec.pts[k * 2 + 1] = height / 2 - CLIP_OUT[k * 3 + 1] * scale;
            }
            if (Math.max(rec.pts[0], rec.pts[2]) < -7 || Math.min(rec.pts[0], rec.pts[2]) > width + 7 || Math.max(rec.pts[1], rec.pts[3]) < -7 || Math.min(rec.pts[1], rec.pts[3]) > height + 7) { poolUsed--; continue; }
            rec.n = 2;
            rec.depth = (CLIP_OUT[2] + CLIP_OUT[5]) / 2 - (node.depthBias || 0);
            rec.line = true;
            rec.depthOffset = false;
            rec.smokeOpacity = opacity;
            rec.imageNode = null;
            rec.mirror = false;
            rec.mirrorNode = null;
            rec.portal = false;
            rec.lineGlow = Math.max((line.emissive || 0) * materialGlow, ember * 0.9);
            const c = line.color;
            const heat = 255 * (0.72 + (c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722) / 255 * scorch * 0.28);
            const red = lerp(c[0] * scorch, heat, ember * 0.9);
            const green = lerp(c[1] * scorch, heat * (0.12 + ember * 0.85), ember * 0.9);
            const blue = lerp(c[2] * scorch, heat * (0.01 + ember * ember * ember * 0.74), ember * 0.9);
            rec.style = styleFor(Math.round(red), Math.round(green), Math.round(blue));
            rec.coreStyle = rec.lineGlow > 0.5 ? styleFor(Math.round(red + (255 - red) * 0.55), Math.round(green + (255 - green) * 0.55), Math.round(blue + (255 - blue) * 0.55)) : "";
          }
        }
      }
    };
    const shadeBatch = (node) => {
      if (cutawayFade === 1 && node.geometry.cutawayHide) return;
      const data = node.instanceData;
      const glyphs = !!node.geometry.matrixGlyph;
      const tanX = width * 0.5 / lastF, tanY = height * 0.5 / lastF;
      const sideX = Math.sqrt(1 + perspectiveWeight * perspectiveWeight * tanX * tanX), sideY = Math.sqrt(1 + perspectiveWeight * perspectiveWeight * tanY * tanY);
      BATCH_NODE.geometry = node.geometry;
      BATCH_NODE.depthBias = node.depthBias || 0;
      BATCH_NODE.matrixLiving = !!node.matrixLiving;
      BATCH_NODE.matrixEmissiveLiving = !!node.matrixEmissiveLiving;
      BATCH_NODE.matrixCloud = !!node.matrixCloud;
      const count = node.drawInstanceCount === undefined ? node.instanceCount : Math.max(0, Math.min(node.instanceCount, node.drawInstanceCount));
      suppressed += node.instanceCount - count;
      if (node.cullSphere) {
        const sphere = node.cullSphere, x = sphere[0], y = sphere[1], z = sphere[2], r = sphere[3];
        const cx = view[0] * x + view[4] * y + view[8] * z + view[12];
        const cy = view[1] * x + view[5] * y + view[9] * z + view[13];
        const depth = -(view[2] * x + view[6] * y + view[10] * z + view[14]);
        const span = projectedDepth(depth);
        if (depth + r < near || Math.abs(cx) > span * tanX + r * sideX || Math.abs(cy) > span * tanY + r * sideY) { matrixCulled += count; return; }
      }
      for (let instance = 0; instance < count; instance++) {
        const offset = instance * 20;
        const facing = data[offset + 19];
        if (facing && facing * (data[offset + 8] * (perspectiveWeight * (eye.x - data[offset + 12]) + orthographicDepth * view[2])
          + data[offset + 9] * (perspectiveWeight * (eye.y - data[offset + 13]) + orthographicDepth * view[6])
          + data[offset + 10] * (perspectiveWeight * (eye.z - data[offset + 14]) + orthographicDepth * view[10])) <= 0) continue;
        BATCH_NODE.matrixFullCave = 0;
        if (glyphs) {
          const x = data[offset + 12], y = data[offset + 13], z = data[offset + 14];
          const cx = view[0] * x + view[4] * y + view[8] * z + view[12];
          const cy = view[1] * x + view[5] * y + view[9] * z + view[13];
          const depth = -(view[2] * x + view[6] * y + view[10] * z + view[14]);
          // The .079 x .121 x .01 voxel glyph fits a .08-radius sphere; the instance basis is orthogonal, caves included.
          const radius = 0.08 * Math.sqrt(Math.max(
            data[offset] ** 2 + data[offset + 1] ** 2 + data[offset + 2] ** 2,
            data[offset + 4] ** 2 + data[offset + 5] ** 2 + data[offset + 6] ** 2,
            data[offset + 8] ** 2 + data[offset + 9] ** 2 + data[offset + 10] ** 2));
          const span = projectedDepth(depth);
          if (depth + radius < near || Math.abs(cx) > span * tanX + radius * sideX || Math.abs(cy) > span * tanY + radius * sideY) { matrixCulled++; continue; }
          const cave = node.geometry.matrixCave;
          if (matrixCaves && cave && cave !== matrixPermanentCave) {
            const travel = matrixTravel(x, z, cave);
            if (!matrixActive || travel - radius * Math.SQRT2 >= matrixRadius) { matrixCulled++; continue; }
            // Cave travel is sqrt(2)-Lipschitz; five radii bound every face-front test, float rounding included.
            if (matrixActive === 1 && travel + radius * 5 <= matrixRadius - 1.5) BATCH_NODE.matrixFullCave = cave;
          }
        }
        for (let i = 0; i < 16; i++) BATCH_NODE.world[i] = data[offset + i];
        BATCH_NODE.glow = Math.max(0, data[offset + 16]);
        BATCH_NODE.ember = Math.max(0, -data[offset + 16]);
        BATCH_NODE.highlight = Math.max(0, data[offset + 17]);
        BATCH_NODE.scorch = Math.max(0, -data[offset + 17]);
        BATCH_NODE.tip = Math.max(0, data[offset + 18]);
        BATCH_NODE.smokeOpacity = data[offset + 18] < 0 ? -1 - data[offset + 18] : 1;
        // Same conservative box reject shadeNode passes at the dispatch site;
        // outsideView declines every matrix/mirror/water path itself.
        if (!glyphs && outsideView(BATCH_NODE)) continue;
        shadeNode(BATCH_NODE);
      }
    };
    // The per-frame gather callback is module-level: render() re-arms the two
    // scratch fields instead of allocating a closure each frame.
    let gatheredMirror = null;
    const layerFrame = { bodyFill };
    let solids = null;
    const gatherLayerGlass = node => {
      if ((node.geometry?.glassOpacity || node.geometry?.glass) && !outsideView(node) && !pastFog(node)) shadeNode(node);
    };
    const emitTile = (canvas,x,y,w,h,depth,above=true,scale=1) => {
      const rec=acquire();rec.tile=canvas;rec.tileScale=scale;rec.band=solids && above ? 3 : 0;rec.depth=depth;rec.depthOffset=rec.matrixGlyph=rec.line=false;
      rec.pts[0]=x;rec.pts[1]=y;rec.pts[2]=w;rec.pts[3]=h;
    };
    // A personal part can fail during culling as well as shading. Roll back
    // this part's draw list and let traversal continue with the other actors.
    const gatherPersonal = (node, gather) => {
      const owner = node.geometry.personalBody;
      if (owner.failed) return;
      const before = poolUsed;
      try { gather(node); }
      catch {
        poolUsed = before;
        BL.characterLive.failMesh(owner);
      }
    };
    const gatherNode = node => node.geometry?.personalBody ? gatherPersonal(node, gatherPart) : gatherPart(node);
    const gatherPart = (node) => {
      if(node.canvasLayer){
        if(outsideView(node) || pastFog(node))return;
        const layer=node.canvasLayer;
        updateWorld(layer.root,node.parent.world);
        traverseVisible(layer.root,gatherLayerGlass);
        layer.draw(layer.root,layerFrame,emitTile);
        return;
      }
      if (environmentCapture && (node.mirror || node.mirrorPortal || node.mirrorShard || node.mirrorRippleOnly)) return;
      if (node.mirror || node.mirrorPortal) {
        if (mirrorDebug.active) throw new Error("A scene may contain at most one mirror node");
        gatheredMirror = node;
        mirrorDebug.active = true;
        mirrorDebug.skippedPassCount++;
        const w = node.world, nlen = Math.hypot(w[8], w[9], w[10]) || 1;
        mirrorDebug.planeCenter[0] = w[12];
        mirrorDebug.planeCenter[1] = w[13];
        mirrorDebug.planeCenter[2] = w[14];
        mirrorDebug.planeNormal[0] = w[8] / nlen;
        mirrorDebug.planeNormal[1] = w[9] / nlen;
        mirrorDebug.planeNormal[2] = w[10] / nlen;
        const center = mirrorDebug.planeCenter, normal = mirrorDebug.planeNormal;
        const eyeD = (eye.x - center[0]) * normal[0] + (eye.y - center[1]) * normal[1] + (eye.z - center[2]) * normal[2];
        mirrorDebug.planeDistance = Math.abs(eyeD);
        mirrorDebug.portal = !!node.mirrorPortal;
        mirrorDebug.reveal = Math.max(0, Math.min(1, node.mirrorReveal || 0));
        mirrorDebug.cameraPosition[0] = eye.x - 2 * eyeD * normal[0];
        mirrorDebug.cameraPosition[1] = eye.y - 2 * eyeD * normal[1];
        mirrorDebug.cameraPosition[2] = eye.z - 2 * eyeD * normal[2];
        mirrorDebug.cameraTarget[0] = mirrorDebug.cameraPosition[0] + normal[0];
        mirrorDebug.cameraTarget[1] = mirrorDebug.cameraPosition[1] + normal[1];
        mirrorDebug.cameraTarget[2] = mirrorDebug.cameraPosition[2] + normal[2];
      }
      if (!hiddenFromCutaway(node) && (environmentCapture || !hiddenFromCamera(node))) {
        if (node.instanceData) shadeBatch(node);
        else if (node.geometry && !outsideView(node) && !pastFog(node)) {
          if (!solids || !solids.submit(node)) shadeNode(node);
        }
      }
    };
    // Integrate each voxel face over the sample footprint: keeps small distant pixels, no screen-size cutoff.
    const matrixCoverage = (mask, cross, travel, halfX, halfY, shiftX, shiftY, blockX, blockY) => {
      const loX = cross - halfX - shiftX, hiX = cross + halfX - shiftX;
      const loY = travel - halfY - shiftY, hiY = travel + halfY - shiftY;
      const x0 = Math.max(0, Math.ceil((loX + 0.0315 - blockX) / 0.021));
      const x1 = Math.min(3, Math.floor((hiX + 0.0315 + blockX) / 0.021));
      const y0 = Math.max(0, Math.ceil((0.0525 - hiY - blockY) / 0.021));
      const y1 = Math.min(5, Math.floor((0.0525 - loY + blockY) / 0.021));
      let area = 0;
      for (let y = y0; y <= y1; y++) {
        const cy = (2.5 - y) * 0.021;
        const overlapY = Math.max(0, Math.min(hiY, cy + blockY) - Math.max(loY, cy - blockY));
        for (let x = x0; x <= x1; x++) {
          if (!((mask >> (y * 4 + x)) & 1)) continue;
          const cx = (x - 1.5) * 0.021;
          area += overlapY * Math.max(0, Math.min(hiX, cx + blockX) - Math.max(loX, cx - blockX));
        }
      }
      return area / (4 * halfX * halfY);
    };
    const sampleMatrix = (rec, x, y, z, dxx, dxy, dxz, dyx, dyy, dyz) => {
      matrixSample[3] = 0;
      const relX = x - matrixOriginX, relZ = z - matrixOriginZ, flow = Math.hypot(relX, relZ);
      const cave = rec.matrixDynamic ? matrixLivingCave(x, y, z, rec.matrixPermanentOnly) : rec.matrixCave;
      const frontTravel = cave && matrixCaves ? matrixTravel(x, z, cave) : flow;
      let permanent = matrixPermanentAt(x, y, z, cave);
      if (permanent && !rec.matrixLiving) {
        const depth = -matrixPlaneDistance(x, y, z);
        const footprint = 0.5 * (Math.abs(matrixPermanentPlane[0] * dxx + matrixPermanentPlane[1] * dxy + matrixPermanentPlane[2] * dxz)
          + Math.abs(matrixPermanentPlane[0] * dyx + matrixPermanentPlane[1] * dyy + matrixPermanentPlane[2] * dyz));
        permanent = depth >= footprint + 0.000001;
      }
      const front = permanent ? 1 : rec.matrixLiving && !matrixLivingGlobal ? 0 : rec.matrixPartial ? matrixFront(rec.matrixLiving && !cave ? Math.min(frontTravel, 36) : frontTravel) : matrixActive;
      if (front <= 0) return;
      const vx = eye.x - x, vy = eye.y - y, vz = eye.z - z, distance = Math.hypot(vx, vy, vz);
      const fog = smooth((distance - fogNear) / (fogFar - fogNear));
      if (rec.matrixPartial) {
        matrixSample[0] = rec.matrixLiving ? rec.matrixRed : fogRgb[0] * fog;
        matrixSample[1] = rec.matrixLiving ? rec.matrixGreen : fogRgb[1] * fog;
        matrixSample[2] = rec.matrixLiving ? rec.matrixBlue : fogRgb[2] * fog;
        matrixSample[3] = front * 255;
      }
      if (rec.matrixLocal || rec.matrixLiving) return;
      let stream, cross, travel, ax, az, bx, by, bz;
      if (rec.matrixWall) {
        const coord = rec.matrixWall === 1 ? z : x;
        const facing = rec.matrixWall === 1 ? -Math.sign(rec.matrixNx) : Math.sign(rec.matrixNz);
        stream = Math.floor(coord / 0.12);
        cross = (coord - (stream + 0.5) * 0.12) * facing;
        travel = -y;
        ax = rec.matrixWall === 1 ? 0 : facing; az = rec.matrixWall === 1 ? facing : 0;
        bx = bz = 0; by = 1;
      } else {
        const rx = flow > 0.0001 ? relX / flow : 1, rz = flow > 0.0001 ? relZ / flow : 0;
        ax = -rz; az = rx; bx = rx; by = 0; bz = rz;
        const angle = Math.atan2(relZ, relX);
        const level = Math.max(0, Math.min(6, Math.ceil(Math.log2(Math.max(flow, 0.75) / 0.75))));
        const count = 32 * 2 ** level, step = Math.PI * 2 / count;
        const ray = Math.floor((angle + Math.PI) / step + 0.5);
        stream = ((ray % count + count) % count) * (2048 / count);
        let delta = angle - (ray * step - Math.PI);
        if (delta > Math.PI) delta -= Math.PI * 2;
        if (delta < -Math.PI) delta += Math.PI * 2;
        cross = delta * flow;
        travel = flow;
      }
      const offset = (stream + 2048) * 6;
      if (offset < 0 || offset >= matrixStreams.length || matrixStreams[offset] >= matrixDensity * 8) return;
      const moving = (travel - matrixTime * matrixStreams[offset + 1] - matrixStreams[offset + 4]) / 0.13;
      const cell = Math.floor(moving), localY = (moving - cell - 0.5) * 0.13;
      const halfX = Math.max(0.000001, (Math.abs(ax * dxx + az * dxz) + Math.abs(ax * dyx + az * dyz)) * matrixSampleStep * 0.5);
      const halfY = Math.max(0.000001, (Math.abs(bx * dxx + by * dxy + bz * dxz) + Math.abs(bx * dyx + by * dyy + bz * dyz)) * matrixSampleStep * 0.5);
      const normalView = Math.max(0.00001, Math.abs(rec.matrixNx * vx + rec.matrixNy * vy + rec.matrixNz * vz));
      const shiftX = -(vx * ax + vz * az) * 0.01 / normalView;
      const shiftY = -(vx * bx + vy * by + vz * bz) * 0.01 / normalView;
      const sx = Math.abs(shiftX) >= Math.abs(shiftY) ? ax * Math.sign(-shiftX) : bx * Math.sign(-shiftY);
      const sy = Math.abs(shiftX) >= Math.abs(shiftY) ? 0 : by * Math.sign(-shiftY);
      const sz = Math.abs(shiftX) >= Math.abs(shiftY) ? az * Math.sign(-shiftX) : bz * Math.sign(-shiftY);
      const sideShade = 0.7 + Math.max(0, sx * lightDir[0] + sy * lightDir[1] + sz * lightDir[2]) * 0.22 + Math.max(0, (sx * vx + sy * vy + sz * vz) / distance) * 0.08;
      const sequence = matrixStreams[offset + 3], train = matrixStreams[offset + 2];
      const first = Math.max(-2, Math.floor((localY - halfY - Math.abs(shiftY) * 2 + 0.065) / 0.13));
      const last = Math.min(2, Math.floor((localY + halfY + Math.abs(shiftY) * 2 + 0.065) / 0.13));
      let coverage = 0, red = 0, green = 0, blue = 0;
      for (let neighbor = first; neighbor <= last; neighbor++) {
        const flowCell = cell + neighbor, position = (flowCell % sequence + sequence) % sequence;
        if (position >= train) continue;
        const glyph = (Math.abs(stream * 73 + flowCell * 151) + Math.floor(matrixTime * 20)) & 7;
        const mask = MATRIX_MASKS[glyph], glyphY = (localY - neighbor * 0.13) * (rec.matrixWall ? -1 : 1);
        const area = Math.min(1, matrixCoverage(mask, cross, glyphY, halfX, halfY, shiftX * 1.5, shiftY * 1.5, 0.008 + Math.abs(shiftX) * 0.5, 0.008 + Math.abs(shiftY) * 0.5));
        const face = Math.min(area, matrixCoverage(mask, cross, glyphY, halfX, halfY, shiftX * 2, shiftY * 2, 0.008, 0.008));
        if (!area) continue;
        const glow = matrixStreams[offset + 5] * (0.48 + (position + 1) / train * 0.52);
        const tip = position === train - 1 ? 1 : position === train - 2 ? 0.55 : 0;
        const emission = (0.78 + glow * 0.37) * lerp(1, sideShade, 1 - face / area);
        red += lerp((glyph & 1 ? 70 : 24) * emission, 214.2, tip * 0.88) * area;
        green += lerp((glyph & 1 ? 255 : 220) * emission, 255, tip * 0.88) * area;
        blue += lerp((glyph & 1 ? 112 : 74) * emission, 226.95, tip * 0.88) * area;
        coverage += area;
      }
      if (!coverage) return;
      const area = Math.min(1, coverage);
      if (rec.matrixPartial) {
        matrixSample[0] = lerp(matrixSample[0], lerp(red / coverage, fogRgb[0], fog), area);
        matrixSample[1] = lerp(matrixSample[1], lerp(green / coverage, fogRgb[1], fog), area);
        matrixSample[2] = lerp(matrixSample[2], lerp(blue / coverage, fogRgb[2], fog), area);
      } else {
        matrixSample[0] = lerp(red / coverage, fogRgb[0], fog);
        matrixSample[1] = lerp(green / coverage, fogRgb[1], fog);
        matrixSample[2] = lerp(blue / coverage, fogRgb[2], fog);
        matrixSample[3] = area * front * 255;
      }
    };
    const drawMatrix = (rec, target = ctx) => {
      const step = matrixSampleStep, span = MATRIX_TILE_SIZE * step;
      const nx = rec.matrixNx, ny = rec.matrixNy, nz = rec.matrixNz, plane = rec.matrixPlane;
      const rx = view[0] / lastF, ry = view[4] / lastF, rz = view[8] / lastF;
      const ux = -view[1] / lastF, uy = -view[5] / lastF, uz = -view[9] / lastF;
      const ndx = nx * rx + ny * ry + nz * rz, ndy = nx * ux + ny * uy + nz * uz;
      let clipped = false;
      for (let ty = rec.matrixMinY; ty < rec.matrixMaxY; ty += span) {
        const rows = Math.min(MATRIX_TILE_SIZE, Math.ceil((rec.matrixMaxY - ty) / step));
        for (let tx = rec.matrixMinX; tx < rec.matrixMaxX; tx += span) {
          const cols = Math.min(MATRIX_TILE_SIZE, Math.ceil((rec.matrixMaxX - tx) / step));
          let painted = false;
          for (let iy = 0; iy < rows; iy++) {
            const py = ty + (iy + 0.5) * step - height * 0.5;
            for (let ix = 0; ix < cols; ix++) {
              const px = tx + (ix + 0.5) * step - width * 0.5;
              const vx = rx * px + ux * py, vy = ry * px + uy * py, vz = rz * px + uz * py;
              const dx = perspectiveWeight * vx - view[2], dy = perspectiveWeight * vy - view[6], dz = perspectiveWeight * vz - view[10];
              const denominator = nx * dx + ny * dy + nz * dz;
              const depth = (plane - orthographicDepth * (nx * vx + ny * vy + nz * vz)) / denominator;
              const i = (iy * MATRIX_TILE_SIZE + ix) * 4;
              matrixPixels[i + 3] = 0;
              matrixSamples++;
              if (depth < near || !Number.isFinite(depth)) continue;
              const span = projectedDepth(depth), ddx = -span * ndx / denominator, ddy = -span * ndy / denominator;
              sampleMatrix(rec, eye.x + vx * span - view[2] * depth, eye.y + vy * span - view[6] * depth, eye.z + vz * span - view[10] * depth,
                rx * span + dx * ddx, ry * span + dy * ddx, rz * span + dz * ddx,
                ux * span + dx * ddy, uy * span + dy * ddy, uz * span + dz * ddy);
              if (!matrixSample[3]) continue;
              matrixPixels[i] = matrixSample[0]; matrixPixels[i + 1] = matrixSample[1]; matrixPixels[i + 2] = matrixSample[2]; matrixPixels[i + 3] = matrixSample[3];
              painted = true;
            }
          }
          if (!painted) continue;
          // Empty samples change no pixels and need no Canvas clipping state, so clip lazily.
          if (!clipped) { target.save(); target.clip(); clipped = true; }
          matrixCtx.putImageData(matrixImage, 0, 0, 0, 0, cols, rows);
          target.drawImage(matrixTile, 0, 0, cols, rows, tx, ty, cols * step, rows * step);
        }
      }
      if (clipped) target.restore();
    };
    const matrixPolygonCoverage = (rec, x, y, step) => {
      let count = rec.n, src = matrixClipA, dst = matrixClipB;
      // Distant faces often fit one sample; clipping copies unchanged vertices 4x - keep the same area and centroid.
      const maxX = x + step, maxY = y + step;
      let contained = true, area = 0, centerX = 0, centerY = 0;
      for (let i = 0; i < count; i++) {
        const j = (i + 1) % count, px = rec.pts[i * 2], py = rec.pts[i * 2 + 1];
        if (px < x || px > maxX || py < y || py > maxY) { contained = false; break; }
        area += px * rec.pts[j * 2 + 1] - rec.pts[j * 2] * py;
        if (rec.matrixPartial) { centerX += px; centerY += py; }
      }
      if (contained) {
        matrixPointX = rec.matrixPartial ? centerX / count : 0;
        matrixPointY = rec.matrixPartial ? centerY / count : 0;
        return Math.min(1, Math.abs(area) * 0.5 / (step * step));
      }
      for (let i = 0; i < count * 2; i++) src[i] = rec.pts[i];
      for (let edge = 0; edge < 4; edge++) {
        const axis = edge & 1, sign = edge < 2 ? 1 : -1;
        const limit = (axis ? y : x) + (edge < 2 ? 0 : step);
        let out = 0;
        for (let i = 0; i < count; i++) {
          const a = i * 2, b = ((i + 1) % count) * 2;
          const da = (src[a + axis] - limit) * sign, db = (src[b + axis] - limit) * sign;
          if (da >= 0) { dst[out * 2] = src[a]; dst[out * 2 + 1] = src[a + 1]; out++; }
          if ((da >= 0) !== (db >= 0)) {
            const t = da / (da - db);
            dst[out * 2] = lerp(src[a], src[b], t); dst[out * 2 + 1] = lerp(src[a + 1], src[b + 1], t); out++;
          }
        }
        if (out < 3) return 0;
        count = out;
        const swap = src; src = dst; dst = swap;
      }
      area = 0;
      matrixPointX = matrixPointY = 0;
      for (let i = 0; i < count; i++) {
        const j = (i + 1) % count;
        area += src[i * 2] * src[j * 2 + 1] - src[j * 2] * src[i * 2 + 1];
        if (rec.matrixPartial) { matrixPointX += src[i * 2]; matrixPointY += src[i * 2 + 1]; }
      }
      if (rec.matrixPartial) { matrixPointX /= count; matrixPointY /= count; }
      return Math.min(1, Math.abs(area) * 0.5 / (step * step));
    };
    const drawMatrixGlyph = (rec) => {
      const step = matrixSampleStep;
      // Faces partition a voxel silhouette; sum area-weighted. source-over would attenuate shared AA pixels twice.
      ctx.fillStyle = rec.style;
      for (let y = rec.matrixMinY; y < rec.matrixMaxY; y += step) for (let x = rec.matrixMinX; x < rec.matrixMaxX; x += step) {
        let coverage = matrixPolygonCoverage(rec, x, y, step);
        matrixSamples++;
        if (!coverage) continue;
        if (rec.matrixPartial) {
          const px = (matrixPointX - width * 0.5) / lastF, py = (height * 0.5 - matrixPointY) / lastF;
          const vx = view[0] * px + view[1] * py, vy = view[4] * px + view[5] * py, vz = view[8] * px + view[9] * py;
          const dx = perspectiveWeight * vx - view[2], dy = perspectiveWeight * vy - view[6], dz = perspectiveWeight * vz - view[10];
          const nx = rec.matrixFaceNx, ny = rec.matrixFaceNy, nz = rec.matrixFaceNz;
          const depth = (rec.matrixFacePlane - orthographicDepth * (nx * vx + ny * vy + nz * vz)) / (nx * dx + ny * dy + nz * dz), span = projectedDepth(depth);
          const wx = eye.x + vx * span - view[2] * depth, wy = eye.y + vy * span - view[6] * depth, wz = eye.z + vz * span - view[10] * depth;
          coverage *= matrixPermanentAt(wx, wy, wz, rec.matrixCave) ? 1 : matrixFront(matrixTravel(wx, wz, rec.matrixCave));
          if (!coverage) continue;
        }
        ctx.globalAlpha = coverage * rec.matrixGlyphOpacity;
        ctx.fillRect(x, y, step, step);
      }
    };
    const rippleRing = (x, y, radius) => {
      const m = rippleView;
      let connected = false;
      ctx.beginPath();
      for (let i = 0; i <= 48; i++) {
        const px = x + rippleCircle[i * 2] * radius, py = y + rippleCircle[i * 2 + 1] * radius;
        const depth = -(m[2] * px + m[6] * py + m[14]);
        if (depth <= 1e-7) { connected = false; continue; }
        const scale = lastF / projectedDepth(depth);
        const sx = width * 0.5 + (m[0] * px + m[4] * py + m[12]) * scale;
        const sy = height * 0.5 - (m[1] * px + m[5] * py + m[13]) * scale;
        if (connected) ctx.lineTo(sx, sy);
        else ctx.moveTo(sx, sy);
        connected = true;
      }
      ctx.stroke();
    };
    const ripplePixel = (x, y, halfX = 0.008, halfY = halfX) => {
      const m = rippleView;
      for (let i = 0; i < 4; i++) {
        const px = x + (i === 0 || i === 3 ? -halfX : halfX), py = y + (i < 2 ? -halfY : halfY);
        CLIP_IN[i * 3] = m[0] * px + m[4] * py + m[12];
        CLIP_IN[i * 3 + 1] = m[1] * px + m[5] * py + m[13];
        CLIP_IN[i * 3 + 2] = m[2] * px + m[6] * py + m[14];
      }
      const count = clipNear(CLIP_IN, 4, 1e-7, CLIP_OUT);
      if (count < 3) return;
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const depth = -CLIP_OUT[i * 3 + 2];
        const scale = lastF / projectedDepth(depth);
        const sx = width * 0.5 + CLIP_OUT[i * 3] * scale, sy = height * 0.5 - CLIP_OUT[i * 3 + 1] * scale;
        if (i) ctx.lineTo(sx, sy);
        else ctx.moveTo(sx, sy);
      }
      ctx.closePath(); ctx.fill();
    };
    const drawMirrorRipples = (node, rec) => {
      const ripples = node.mirrorRipples;
      if (!ripples || !ripples.active) return;
      const { CAPACITY, START_RADIUS, SPEED, WIDTH, GLYPH_THRESHOLD } = BL.mirrorRipples;
      const waves = ripples.waves;
      composeMirrorView(node);
      const m = rippleView, scale = Math.max(Math.hypot(m[0], m[1]), Math.hypot(m[4], m[5]));
      // Paint within the mirror face's clip and depth order. The fallback keeps
      // its silver tint beneath small light/dark crests instead of an opaque flash.
      for (let i = 0; i < CAPACITY; i++) {
        const offset = i * 4, strength = waves[offset + 3];
        if (strength <= 0) continue;
        const x = waves[offset], y = waves[offset + 1], radius = START_RADIUS + waves[offset + 2] * SPEED;
        const reach = radius + WIDTH * 2;
        if (x + reach < rec.mirrorMinX || x - reach > rec.mirrorMaxX || y + reach < rec.mirrorMinY || y - reach > rec.mirrorMaxY) continue;
        const depth = Math.max(1e-7, -(m[2] * x + m[6] * y + m[14]));
        ctx.lineWidth = Math.max(0.7, Math.min(4, 0.012 * scale * lastF / projectedDepth(depth)));
        ctx.strokeStyle = "#21313b"; ctx.globalAlpha = strength * 0.18;
        rippleRing(x, y, radius + WIDTH * 0.5);
        ctx.strokeStyle = "#ebf5fa"; ctx.globalAlpha = strength * 0.34;
        rippleRing(x, y, radius);
        if (radius > WIDTH * 2.5) {
          ctx.globalAlpha = strength * 0.13;
          rippleRing(x, y, radius - WIDTH * 2.5);
        }
        if (strength <= GLYPH_THRESHOLD) continue;
        const bright = Math.min(1, (strength - GLYPH_THRESHOLD) / (0.85 - GLYPH_THRESHOLD));
        const mutation = Math.floor(ripples.time * 20);
        const firstColumn = Math.floor(Math.max(x - reach, rec.mirrorMinX - 0.04) / 0.12);
        const lastColumn = Math.floor(Math.min(x + reach, rec.mirrorMaxX + 0.04) / 0.12);
        for (let col = firstColumn; col <= lastColumn; col++) {
          const stream = (col + 2048) * 6, train = matrixStreams[stream + 2], sequence = matrixStreams[stream + 3];
          const travel = ripples.time * matrixStreams[stream + 1] + matrixStreams[stream + 4];
          const first = Math.floor((-Math.min(y + reach, rec.mirrorMaxY + 0.061) - travel) / 0.13);
          const last = Math.floor((-Math.max(y - reach, rec.mirrorMinY - 0.061) - travel) / 0.13);
          for (let row = first; row <= last; row++) {
            const position = (row % sequence + sequence) % sequence;
            if (position >= train) continue;
            const cx = (col + 0.5) * 0.12, cy = -travel - (row + 0.5) * 0.13;
            const distance = Math.hypot(cx - x, cy - y);
            if (Math.abs(distance - radius) > WIDTH * 2) continue;
            const glyph = (Math.abs(col * 73 + row * 151) + mutation) & 7, mask = MATRIX_MASKS[glyph];
            const glow = matrixStreams[stream + 5] * (0.48 + (position + 1) / train * 0.52);
            const gain = Math.max(0, Math.min(15, Math.round((0.78 + glow * 0.37 - 0.88) / 0.25 * 15)));
            const tip = position === train - 1 ? 2 : position === train - 2 ? 1 : 0;
            ctx.fillStyle = RIPPLE_GREENS[(tip * 16 + gain) * 2 + (glyph & 1)];
            for (let bit = 0; bit < 24; bit++) {
              if (!((mask >> bit) & 1)) continue;
              const px = cx + ((bit & 3) - 1.5) * 0.021, py = cy + (2.5 - (bit >> 2)) * 0.021;
              const distance = Math.hypot(px - x, py - y);
              const crest = (distance - radius) / WIDTH;
              if (Math.abs(crest) > 2) continue;
              ctx.globalAlpha = bright * bright * (3 - 2 * bright) * Math.exp(-crest * crest) * 0.82;
              ripplePixel(px, py);
            }
          }
        }
      }
      ctx.globalAlpha = 1;
    };
    // The main pass keeps its sorted records in active. A visible looking glass can
    // then reuse the keys and the unused end of the face pool for its posed actor.
    const reserveSort = (count) => {
      if (count <= sortCapacity) return;
      sortCapacity = Math.max(256, sortCapacity);
      while (sortCapacity < count) sortCapacity *= 2;
      sortIds = new Uint32Array(sortCapacity); sortKeys = new Float64Array(sortCapacity); sortWork = sortScratch(sortCapacity);
    };
    const originalView = mat4.create(), actorReflection = mat4.create(), actorView = mat4.create();
    const reflectedEye = { x: 0, y: 0, z: 0 }, actorPlane = new Float64Array(4);
    let actorGlassFace = null;
    const gatherReflectedPart = part => part.geometry?.personalBody ? gatherPersonal(part, reflectPart) : reflectPart(part);
    const reflectPart = part => {
      const g = part.geometry;
      if (!g || g.meshRig || hiddenFromCutaway(part)) return;
      const bounds = BL.scene.boundsOf(g), face = actorGlassFace;
      mat4.multiply(actorView, view, part.world);
      // Reject against this pane's screen bounds before shading detailed hair and gear.
      let outside = 31;
      for (let i = 0; i < 8 && outside; i++) {
        const x = (i & 1 ? bounds.max : bounds.min)[0], y = (i & 2 ? bounds.max : bounds.min)[1], z = (i & 4 ? bounds.max : bounds.min)[2];
        mat4.transformPoint(V[0], actorView, x, y, z);
        const span = projectedDepth(-V[0][2]), px = V[0][0] * lastF, py = -V[0][1] * lastF;
        outside &= (-V[0][2] < near - 0.001 ? 1 : 0)
          | (px < (face.scrMinX - width / 2 - 2) * span ? 2 : 0) | (px > (face.scrMaxX - width / 2 + 2) * span ? 4 : 0)
          | (py < (face.scrMinY - height / 2 - 2) * span ? 8 : 0) | (py > (face.scrMaxY - height / 2 + 2) * span ? 16 : 0);
      }
      if (!outside) shadeNode(part, actorPlane);
    };
    const drawReflectedActor = (node, face) => {
      // Reflect the eye and its world-to-view transform. Shading stays in the
      // real room, and the first-person head stays visible to the reflected eye.
      const w = node.world, len = Math.hypot(w[8], w[9], w[10]);
      if (!len) return;
      const nx = w[8] / len, ny = w[9] / len, nz = w[10] / len;
      const offset = nx * w[12] + ny * w[13] + nz * w[14], side = nx * eye.x + ny * eye.y + nz * eye.z - offset;
      if (side <= 0) return;
      actorPlane[0] = -nx; actorPlane[1] = -ny; actorPlane[2] = -nz; actorPlane[3] = offset;
      actorReflection[0] = 1 - 2 * nx * nx; actorReflection[5] = 1 - 2 * ny * ny; actorReflection[10] = 1 - 2 * nz * nz;
      actorReflection[1] = actorReflection[4] = -2 * nx * ny; actorReflection[2] = actorReflection[8] = -2 * nx * nz;
      actorReflection[6] = actorReflection[9] = -2 * ny * nz;
      actorReflection[12] = 2 * offset * nx; actorReflection[13] = 2 * offset * ny; actorReflection[14] = 2 * offset * nz;
      reflectedEye.x = eye.x - 2 * side * nx; reflectedEye.y = eye.y - 2 * side * ny; reflectedEye.z = eye.z - 2 * side * nz;
      const originalEye = eye, first = poolUsed;
      originalView.set(view); mat4.multiply(view, originalView, actorReflection);
      eye = reflectedEye; actorGlassFace = face;
      traverseVisible(node.reflectedActor, gatherReflectedPart);
      view.set(originalView); eye = originalEye; actorGlassFace = null;
      const count = poolUsed - first;
      poolUsed = first;
      reserveSort(count);
      for (let i = 0; i < count; i++) { sortIds[i] = i; sortKeys[i] = pool[first + i].depth; }
      sortByKey(sortIds, 0, count, sortKeys, 1, 0, sortWork);
      for (let i = 0; i < count; i++) {
        const part = pool[first + sortIds[i]];
        if (!part.line && (part.scrMaxX < face.scrMinX || part.scrMinX > face.scrMaxX || part.scrMaxY < face.scrMinY || part.scrMinY > face.scrMaxY)) continue;
        ctx.globalAlpha = part.smokeOpacity;
        ctx.beginPath(); ctx.moveTo(part.pts[0], part.pts[1]);
        for (let k = 1; k < part.n; k++) ctx.lineTo(part.pts[k * 2], part.pts[k * 2 + 1]);
        if (!part.line) { ctx.closePath(); ctx.fillStyle = part.style; ctx.fill(); }
        ctx.strokeStyle = part.line && part.coreStyle || part.style; ctx.lineWidth = part.line ? 1.4 : 1; ctx.stroke();
        info.calls++; info.passes.capture.calls++;
      }
      ctx.globalAlpha = 1;
    };
    const drawMirrorSheen = (node, opacity, span) => {
      const source = node.mirrorShard || node, geometry = node.geometry;
      const bounds = BL.scene.boundsOf(source.mirrorCaptureGeometry || source.geometry), min = bounds.min, max = bounds.max;
      const original = geometry.mirrorSource, verts = geometry.verts;
      const ox = original ? original[0] - verts[0] : 0, oy = original ? original[1] - verts[1] : 0, oz = original ? original[2] - verts[2] : 0;
      composeMirrorView(node);
      // The fallback's silver streak belongs to the glass plane. Project its
      // fixed endpoints rather than rebuilding a diagonal from screen bounds.
      const h = max[1] - min[1];
      mat4.transformPoint(V[0], rippleView, min[0] - h * 0.2 - ox, min[1] - oy, min[2] - oz);
      mat4.transformPoint(V[1], rippleView, max[0] - ox, max[1] - h * 0.18 - oy, min[2] - oz);
      CLIP_IN.set(V[0], 0); CLIP_IN.set(V[1], 3);
      if (clipNear(CLIP_IN, 2, 1e-7, CLIP_OUT) < 2) return;
      ctx.strokeStyle = "rgba(235,245,250,.2)";
      ctx.globalAlpha = opacity;
      ctx.lineWidth = Math.max(2, span * 0.06);
      ctx.beginPath();
      for (let i = 0; i < 2; i++) {
        const at = i * 3, depth = -CLIP_OUT[at + 2];
        const scale = lastF / projectedDepth(depth);
        const x = width * 0.5 + CLIP_OUT[at] * scale, y = height * 0.5 - CLIP_OUT[at + 1] * scale;
        if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      }
      ctx.stroke(); ctx.globalAlpha = 1;
    };
    let bodyLight = 0, bodyCrest = 0;
    const sampleMirrorBody = (body, gx, gy, y) => {
      bodyLight = bodyCrest = 0;
      gx = Math.max(0, Math.min(body.width - 1, gx));
      gy = Math.max(0, Math.min(body.height - 1, gy));
      const x0 = Math.floor(gx), y0 = Math.floor(gy), tx = gx - x0, ty = gy - y0;
      const right = Math.min(x0 + 1, body.width - 1) - x0, top = Math.min(y0 + 1, body.height - 1) - y0;
      const data = body.pixels, waves = body.waves, stride = body.width * body.height * 4;
      for (let layer = 0; layer < body.layers; layer++) {
        const w = (layer - 1) * 4;
        if (layer === 0 ? !body.contacts : waves[w + 1] <= 0) continue;
        const a = layer * stride + (y0 * body.width + x0) * 4;
        if (!data[a + 3]) continue;
        const b = a + right * 4, c = a + top * body.width * 4, d = c + right * 4;
        const value = lerp(lerp(data[a], data[b], tx), lerp(data[c], data[d], tx), ty);
        const distance = (value / 255 - 0.5) * BL.mirrorBody.RANGE * 2;
        if (layer === 0) {
          const phase = (distance - 0.02) / 0.075, contact = Math.exp(-phase * phase);
          bodyLight += contact * 0.022;
          bodyCrest = Math.max(bodyCrest, contact * (0.66 + 0.06 * Math.sin(body.time * 3 + y * 4)));
          continue;
        }
        const phase = (distance - waves[w] * BL.mirrorBody.SPEED) / BL.mirrorBody.WIDTH;
        if (phase > 3 || phase < -5.5) continue;
        const primary = Math.exp(-phase * phase), trailingPhase = phase + 2.5;
        bodyLight += (primary - Math.exp(-trailingPhase * trailingPhase) * 0.28) * waves[w + 1] * 0.055;
        const bright = Math.max(0, Math.min(1, (waves[w + 1] - 0.55) / 0.3));
        bodyCrest = Math.max(bodyCrest, primary * bright * bright * (3 - 2 * bright));
      }
    };
    const drawMirrorBody = (node, rec) => {
      const body = node.mirrorBody;
      if (!body || !body.contacts && !body.active) return;
      if (!node.mirrorRippleOnly) {
        mirrorDebug.bodyContacts = body.contacts;
        mirrorDebug.bodyWaves = body.active;
      }
      const bounds = BL.scene.boundsOf(node.geometry), minX = bounds.min[0], minY = bounds.min[1];
      const dx = (bounds.max[0] - minX) / body.width, dy = (bounds.max[1] - minY) / body.height;
      composeMirrorView(node);
      // Sample the same fixed silhouette atlas as WebGL. Only the narrow crests
      // paint over the fallback's silver face, leaving the body's interior clear.
      // Fractured panes share the atlas; each face samples only its own bounds.
      const firstRow = Math.max(0, Math.floor((rec.mirrorMinY - minY) / dy) - 1);
      const lastRow = Math.min(body.height, Math.ceil((rec.mirrorMaxY - minY) / dy) + 1);
      const firstColumn = Math.max(0, Math.floor((rec.mirrorMinX - minX) / dx) - 1);
      const lastColumn = Math.min(body.width, Math.ceil((rec.mirrorMaxX - minX) / dx) + 1);
      for (let row = firstRow; row < lastRow; row++) {
        const y = minY + (row + 0.5) * dy;
        for (let col = firstColumn; col < lastColumn; col++) {
          sampleMirrorBody(body, col, row, y);
          if (Math.abs(bodyLight) < 0.001) continue;
          ctx.fillStyle = bodyLight > 0 ? "#ebf5fa" : "#21313b";
          ctx.globalAlpha = Math.min(0.32, Math.abs(bodyLight) * 3);
          ripplePixel(minX + (col + 0.5) * dx, y, dx * 0.51, dy * 0.51);
        }
      }
      const mutation = Math.floor(body.time * 20);
      for (let col = Math.floor(Math.max(minX, rec.mirrorMinX - 0.04) / 0.12); col <= Math.floor(Math.min(bounds.max[0], rec.mirrorMaxX + 0.04) / 0.12); col++) {
        const stream = (col + 2048) * 6, train = matrixStreams[stream + 2], sequence = matrixStreams[stream + 3];
        const travel = body.time * matrixStreams[stream + 1] + matrixStreams[stream + 4];
        const first = Math.floor((-Math.min(bounds.max[1], rec.mirrorMaxY + 0.061) - travel) / 0.13);
        const last = Math.floor((-Math.max(minY, rec.mirrorMinY - 0.061) - travel) / 0.13);
        for (let row = first; row <= last; row++) {
          const position = (row % sequence + sequence) % sequence;
          if (position >= train) continue;
          const cx = (col + 0.5) * 0.12, cy = -travel - (row + 0.5) * 0.13;
          sampleMirrorBody(body, (cx - minX) / dx - 0.5, (cy - minY) / dy - 0.5, cy);
          if (bodyCrest < 0.0001) continue;
          const glyph = (Math.abs(col * 73 + row * 151) + mutation) & 7, mask = MATRIX_MASKS[glyph];
          const glow = matrixStreams[stream + 5] * (0.48 + (position + 1) / train * 0.52);
          const gain = Math.max(0, Math.min(15, Math.round((0.78 + glow * 0.37 - 0.88) / 0.25 * 15)));
          const tip = position === train - 1 ? 2 : position === train - 2 ? 1 : 0;
          ctx.fillStyle = RIPPLE_GREENS[(tip * 16 + gain) * 2 + (glyph & 1)];
          for (let bit = 0; bit < 24; bit++) {
            if (!((mask >> bit) & 1)) continue;
            const px = cx + ((bit & 3) - 1.5) * 0.021, py = cy + (2.5 - (bit >> 2)) * 0.021;
            sampleMirrorBody(body, (px - minX) / dx - 0.5, (py - minY) / dy - 0.5, py);
            if (bodyCrest < 0.025) continue;
            ctx.globalAlpha = bodyCrest * 0.82;
            ripplePixel(px, py);
          }
        }
      }
      ctx.globalAlpha = 1;
    };
    const destroyEnvironment = () => {
      if (!environment.renderer) return;
      environment.renderer.dispose();
      environment.canvas.width = environment.canvas.height = 0;
      for (const face of environment.faces) face.width = face.height = 0;
      environment.renderer = environment.canvas = environment.camera = environment.source = null;
      environment.faces.length = environment.contexts.length = 0;
      environment.valid = environment.next = environment.frame = 0;
      mirrorDebug.resources = mirrorDebug.environmentResources = mirrorDebug.environmentFaces = mirrorDebug.environmentSize = 0;
    };
    const updateEnvironment = (root, source, camera, opts) => {
      if (!environment.renderer) {
        environment.canvas = document.createElement("canvas");
        environment.renderer = createRenderer(environment.canvas, { width: ENVIRONMENT_SIZE, height: ENVIRONMENT_SIZE, environmentCapture: true });
        environment.camera = BL.scene.createCamera({ fov: 90, near: 0.025, far: camera.far });
        environment.camera.up = { x: 0, y: 1, z: 0 };
        for (let face = 0; face < 6; face++) {
          const canvas = document.createElement("canvas");
          canvas.width = canvas.height = ENVIRONMENT_SIZE;
          environment.faces.push(canvas); environment.contexts.push(canvas.getContext("2d"));
        }
        mirrorDebug.resources = mirrorDebug.environmentResources = 7;
        mirrorDebug.environmentSize = ENVIRONMENT_SIZE;
        mirrorDebug.allocationCount++;
      }
      if (environment.source !== source) {
        environment.source = source;
        environment.valid = environment.next = environment.frame = 0;
      }
      if (environment.valid === 63 && environment.frame++ % 4 !== 0) return;
      const face = environment.next, at = face * 6, c = environment.camera, w = source.world;
      c.position.x = w[12] + w[8] * 0.04; c.position.y = w[13] + w[9] * 0.04; c.position.z = w[14] + w[10] * 0.04;
      c.target.x = c.position.x + CUBE_VIEWS[at]; c.target.y = c.position.y + CUBE_VIEWS[at + 1]; c.target.z = c.position.z + CUBE_VIEWS[at + 2];
      c.up.x = CUBE_VIEWS[at + 3]; c.up.y = CUBE_VIEWS[at + 4]; c.up.z = CUBE_VIEWS[at + 5]; c.far = camera.far;
      environment.renderer.render(root, c, opts);
      environment.contexts[face].drawImage(environment.canvas, 0, 0, ENVIRONMENT_SIZE, ENVIRONMENT_SIZE);
      environment.valid |= 1 << face;
      environment.next = (face + 1) % 6;
      mirrorDebug.environmentFaces = environment.valid;
      mirrorDebug.environmentPassCount++;
    };
    // Both image screens and shard captures use the same clipped affine
    // triangles. A bounded grid supplies perspective without resampling or
    // quantizing the source image into generated geometry.
    const drawImageTriangle = (image, vertices, a, b, c, minX, minY, maxX, maxY, direction = false, target = ctx) => {
      const input = environmentClip, output = environmentClipped;
      for (let k = 0; k < 5; k++) { input[k] = vertices[a + k]; input[5 + k] = vertices[b + k]; input[10 + k] = vertices[c + k]; }
      let count = 0;
      for (let i = 0; i < 3; i++) {
        const from = i * 5, to = (i + 1) % 3 * 5, inside = input[from + 2] < -0.0001, next = input[to + 2] < -0.0001;
        if (inside) { for (let k = 0; k < 5; k++) output[count * 5 + k] = input[from + k]; count++; }
        if (inside !== next) {
          const t = (-0.0001 - input[from + 2]) / (input[to + 2] - input[from + 2]);
          for (let k = 0; k < 5; k++) output[count * 5 + k] = input[from + k] + (input[to + k] - input[from + k]) * t;
          count++;
        }
      }
      for (let i = 0; i < count; i++) {
        // Environment coordinates are directions at infinity. Their angular
        // spread tends to zero as the rays become parallel in an overhead view.
        const at = i * 5, depth = -output[at + 2];
        const scale = lastF / (direction ? Math.max(1e-6, perspectiveWeight) * depth : projectedDepth(depth));
        output[at] = width * 0.5 + output[at] * scale; output[at + 1] = height * 0.5 - output[at + 1] * scale;
      }
      for (let i = 1; i + 1 < count; i++) {
        const at = i * 5, bt = at + 5, x0 = output[0], y0 = output[1], x1 = output[at], y1 = output[at + 1], x2 = output[bt], y2 = output[bt + 1];
        if (Math.max(x0, x1, x2) < minX || Math.min(x0, x1, x2) > maxX || Math.max(y0, y1, y2) < minY || Math.min(y0, y1, y2) > maxY) continue;
        const u0 = output[3], v0 = output[4], u1 = output[at + 3], v1 = output[at + 4], u2 = output[bt + 3], v2 = output[bt + 4];
        const det = u0 * (v1 - v2) + u1 * (v2 - v0) + u2 * (v0 - v1);
        if (Math.abs(det) < 1e-9) continue;
        target.save(); target.beginPath(); target.moveTo(x0, y0); target.lineTo(x1, y1); target.lineTo(x2, y2); target.closePath(); target.clip();
        target.transform((x0 * (v1 - v2) + x1 * (v2 - v0) + x2 * (v0 - v1)) / det,
          (y0 * (v1 - v2) + y1 * (v2 - v0) + y2 * (v0 - v1)) / det,
          (x0 * (u2 - u1) + x1 * (u0 - u2) + x2 * (u1 - u0)) / det,
          (y0 * (u2 - u1) + y1 * (u0 - u2) + y2 * (u1 - u0)) / det,
          (x0 * (u1 * v2 - u2 * v1) + x1 * (u2 * v0 - u0 * v2) + x2 * (u0 * v1 - u1 * v0)) / det,
          (y0 * (u1 * v2 - u2 * v1) + y1 * (u2 * v0 - u0 * v2) + y2 * (u0 * v1 - u1 * v0)) / det);
        target.drawImage(image, 0, 0); target.restore();
      }
    };
    const drawShardEnvironment = (node, opacity, minX, minY, maxX, maxY) => {
      const w = node.world, length = Math.hypot(w[8], w[9], w[10]), nx = w[8] / length, ny = w[9] / length, nz = w[10] / length;
      minX = Math.max(0, minX); maxX = Math.min(width, maxX); minY = Math.max(0, minY); maxY = Math.min(height, maxY);
      ctx.globalAlpha = opacity;
      for (let face = 0; face < 6; face++) {
        if (!(environment.valid & (1 << face))) continue;
        const at = face * 6, dx = CUBE_VIEWS[at], dy = CUBE_VIEWS[at + 1], dz = CUBE_VIEWS[at + 2], ux = CUBE_VIEWS[at + 3], uy = CUBE_VIEWS[at + 4], uz = CUBE_VIEWS[at + 5];
        const rx = dy * uz - dz * uy, ry = dz * ux - dx * uz, rz = dx * uy - dy * ux;
        for (let y = 0; y <= ENVIRONMENT_GRID; y++) for (let x = 0; x <= ENVIRONMENT_GRID; x++) {
          const sx = x / ENVIRONMENT_GRID * 2 - 1, sy = 1 - y / ENVIRONMENT_GRID * 2;
          const ex = dx + rx * sx + ux * sy, ey = dy + ry * sx + uy * sy, ez = dz + rz * sx + uz * sy, dot = 2 * (ex * nx + ey * ny + ez * nz);
          const vx = ex - dot * nx, vy = ey - dot * ny, vz = ez - dot * nz, out = (y * (ENVIRONMENT_GRID + 1) + x) * 5;
          environmentVertices[out] = view[0] * vx + view[4] * vy + view[8] * vz;
          environmentVertices[out + 1] = view[1] * vx + view[5] * vy + view[9] * vz;
          environmentVertices[out + 2] = view[2] * vx + view[6] * vy + view[10] * vz;
          environmentVertices[out + 3] = x / ENVIRONMENT_GRID * ENVIRONMENT_SIZE; environmentVertices[out + 4] = y / ENVIRONMENT_GRID * ENVIRONMENT_SIZE;
        }
        for (let y = 0; y < ENVIRONMENT_GRID; y++) for (let x = 0; x < ENVIRONMENT_GRID; x++) {
          const a = (y * (ENVIRONMENT_GRID + 1) + x) * 5, b = a + 5, c = a + (ENVIRONMENT_GRID + 1) * 5, d = c + 5;
          drawImageTriangle(environment.faces[face], environmentVertices, a, b, d, minX, minY, maxX, maxY, true);
          drawImageTriangle(environment.faces[face], environmentVertices, a, d, c, minX, minY, maxX, maxY, true);
        }
      }
      ctx.globalAlpha = 1;
    };
    const canvasMask = (surface) => {
      const source = surface.canvas;
      let mask = canvasCoverage.get(source);
      if (!mask) {
        const canvas = document.createElement("canvas");
        mask = { canvas, context: canvas.getContext("2d"), version: NaN };
        canvasCoverage.set(source, mask);
      }
      const canvas = mask.canvas;
      if (mask.version !== surface.version || canvas.width !== source.width || canvas.height !== source.height) {
        if (canvas.width !== source.width) canvas.width = source.width;
        if (canvas.height !== source.height) canvas.height = source.height;
        const paint = mask.context;
        paint.globalCompositeOperation = "source-over";
        paint.clearRect(0, 0, canvas.width, canvas.height); paint.drawImage(source, 0, 0);
        // Native canvases have 8-bit coverage. Eight additive doublings make every nonzero alpha opaque,
        // matching the old opaque pixel quads without reading pixels or creating one canvas per face.
        paint.globalCompositeOperation = "lighter";
        for (let i = 0; i < 8; i++) paint.drawImage(canvas, 0, 0);
        paint.globalCompositeOperation = "source-over";
        mask.version = surface.version;
      }
      return canvas;
    };
    // The last style strings built, rebuilt only when their 8-bit values change.
    const paintStyles = { br: -1, bg: -1, bb: -1, background: "#000", tint: -1, tintStyle: "", add: -1, addStyle: "" };
    const paintCanvasSurface = (canvas, paint, surface, shade, coverage) => {
      const source = surface.canvas, sw = surface.width || source.width, sh = surface.height || source.height, styles = paintStyles;
      const gain = Math.max(shade.r, shade.g, shade.b, 255);
      paint.globalCompositeOperation = "source-over";
      paint.clearRect(0, 0, sw, sh);
      const background = surface.background;
      if (!background) paint.fillStyle = "#000";
      else {
        if (background[0] !== styles.br || background[1] !== styles.bg || background[2] !== styles.bb) {
          styles.br = background[0]; styles.bg = background[1]; styles.bb = background[2];
          styles.background = `rgb(${styles.br},${styles.bg},${styles.bb})`;
        }
        paint.fillStyle = styles.background;
      }
      paint.fillRect(0, 0, sw, sh); paint.drawImage(source, 0, 0);
      paint.globalCompositeOperation = "multiply";
      const tr = Math.round(shade.r * 255 / gain), tg = Math.round(shade.g * 255 / gain), tb = Math.round(shade.b * 255 / gain), tint = (tr * 256 + tg) * 256 + tb;
      if (tint !== styles.tint) { styles.tint = tint; styles.tintStyle = `rgb(${tr},${tg},${tb})`; }
      paint.fillStyle = styles.tintStyle;
      paint.fillRect(0, 0, sw, sh);
      // Multiply supplies all dimming without Canvas filters (absent in older Safari). Restore overbright gain
      // by adding the image to itself: full doublings, then the remaining fraction, before the additive light.
      paint.globalCompositeOperation = "lighter";
      for (let boost = gain / 255; boost > 1; boost /= 2) {
        paint.globalAlpha = Math.min(1, boost - 1);
        paint.drawImage(canvas, 0, 0);
      }
      paint.globalAlpha = 1;
      const add = (shade.ar * 256 + shade.ag) * 256 + shade.ab;
      if (add !== styles.add) { styles.add = add; styles.addStyle = `rgb(${shade.ar},${shade.ag},${shade.ab})`; }
      paint.fillStyle = styles.addStyle;
      paint.fillRect(0, 0, sw, sh);
      paint.globalCompositeOperation = "destination-in"; paint.drawImage(coverage, 0, 0);
      paint.globalCompositeOperation = "source-over";
    };
    const canvasShades = createSurfaceShadeCache(paintCanvasSurface);
    const drawCanvasSurface = (node, rec) => {
      const surface = node.geometry.imageSurface, source = surface.canvas, sw = surface.width || source.width, sh = surface.height || source.height;
      if (!sw || !sh) return;
      const coverage = surface.blend ? source : canvasMask(surface), shaded = canvasShades.get(node.geometry, rec, coverage);
      mat4.multiply(imageView, view, node.world);
      const v = node.geometry.verts, a = rec.imageA * 3, b = rec.imageB * 3, c = rec.imageC * 3, d = rec.imageD * 3;
      const m = imageView, rect = surface.rect, curve = surface.curve;
      const oblique = perspectiveWeight * (Math.abs(m[2] * rect[2]) + Math.abs(m[6] * rect[3])) > 0.0001;
      // On a small, nearly equidistant face the affine image already projects within
      // a pixel. Subdivide in proportion to projected size and relative depth change.
      let divisions = 1;
      if (oblique) {
        const za = -(m[2]*v[a] + m[6]*v[a+1] + m[10]*v[a+2] + m[14]);
        const zb = -(m[2]*v[b] + m[6]*v[b+1] + m[10]*v[b+2] + m[14]);
        const zc = -(m[2]*v[c] + m[6]*v[c+1] + m[10]*v[c+2] + m[14]);
        const zd = -(m[2]*v[d] + m[6]*v[d+1] + m[10]*v[d+2] + m[14]);
        const closest = Math.min(za, zb, zc, zd);
        const span = Math.max(rec.scrMaxX-rec.scrMinX, rec.scrMaxY-rec.scrMinY);
        const depthChange = perspectiveWeight * (Math.max(za, zb, zc, zd) - closest);
        divisions = closest > near && !curve ? Math.max(1, Math.ceil(Math.sqrt(span * depthChange / projectedDepth(closest)))) : 12;
      }
      const columns = surface.tessellated ? 1 : Math.min(divisions, 12), rows = Math.min(divisions, 8);
      for (let y = 0; y <= rows; y++) for (let x = 0; x <= columns; x++) {
        const u = x / columns, t = 1 - y / rows, at = (y * (columns + 1) + x) * 5;
        const px = lerp(lerp(v[a], v[b], u), lerp(v[d], v[c], u), t);
        const py = lerp(lerp(v[a + 1], v[b + 1], u), lerp(v[d + 1], v[c + 1], u), t);
        const pz = lerp(lerp(v[a + 2], v[b + 2], u), lerp(v[d + 2], v[c + 2], u), t);
        imageVertices[at] = m[0] * px + m[4] * py + m[8] * pz + m[12];
        imageVertices[at + 1] = m[1] * px + m[5] * py + m[9] * pz + m[13];
        imageVertices[at + 2] = m[2] * px + m[6] * py + m[10] * pz + m[14];
        const localX = curve ? Math.atan2(px, curve[0] - pz) * curve[0] - curve[1] : px;
        const localY = curve ? py - curve[2] : py;
        imageVertices[at + 3] = (localX - rect[0]) / rect[2] * sw;
        imageVertices[at + 4] = (1 - (localY - rect[1]) / rect[3]) * sh;
      }
      ctx.save(); ctx.clip(); ctx.imageSmoothingEnabled = !!surface.smooth;
      for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) {
        const a = (y * (columns + 1) + x) * 5, b = a + 5, c = a + (columns + 1) * 5, d = c + 5;
        drawImageTriangle(shaded, imageVertices, a, b, d, 0, 0, width, height);
        drawImageTriangle(shaded, imageVertices, a, d, c, 0, 0, width, height);
      }
      // No `fogPicture` here: `shaded` already carries the fog, from its record's colour (`canvasAddR` and the rest).
      ctx.restore();
      if (rec.matrix && (matrixDensity > 0 || rec.matrixPartial)) {
        // The old sampler drew only over real pigment quads. Mask its unchanged screen-space result through
        // the projected coverage, rather than letting a new coarse panel paint Matrix into transparent gaps.
        if (!canvasMatrix) { canvasMatrix = document.createElement("canvas"); canvasMatrixContext = canvasMatrix.getContext("2d"); }
        if (canvasMatrix.width < width) canvasMatrix.width = width;
        if (canvasMatrix.height < height) canvasMatrix.height = height;
        const target = canvasMatrixContext;
        const left = Math.max(0, Math.floor(rec.scrMinX) - 1), top = Math.max(0, Math.floor(rec.scrMinY) - 1);
        const w = Math.min(width, Math.ceil(rec.scrMaxX) + 1) - left, h = Math.min(height, Math.ceil(rec.scrMaxY) + 1) - top;
        if (w <= 0 || h <= 0) return;
        target.clearRect(left, top, w, h);
        target.save(); target.beginPath(); target.moveTo(rec.pts[0], rec.pts[1]);
        for (let i = 1; i < rec.n; i++) target.lineTo(rec.pts[i * 2], rec.pts[i * 2 + 1]);
        target.closePath(); target.clip(); target.imageSmoothingEnabled = false;
        drawMatrix(rec, target);
        target.globalCompositeOperation = "destination-in";
        for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) {
          const a = (y * (columns + 1) + x) * 5, b = a + 5, c = a + (columns + 1) * 5, d = c + 5;
          drawImageTriangle(coverage, imageVertices, a, b, d, 0, 0, width, height, false, target);
          drawImageTriangle(coverage, imageVertices, a, d, c, 0, 0, width, height, false, target);
        }
        target.restore();
        ctx.drawImage(canvasMatrix, left, top, w, h, left, top, w, h);
      }
    };
    const drawImageSurface = (node, rec) => {
      const surface = node.geometry.imageSurface, asset = surface.asset, image = surface.fallback ? surface.fallback() : asset.load();
      const dynamic = surface.dynamic === true;
      if (!surface.fallback && (dynamic ? image.readyState < 2 || image.seeking || !image.videoWidth || !image.videoHeight : !image.complete || !image.naturalWidth)) return;
      const imageWidth = dynamic ? image.videoWidth : surface.fallback ? image.width : asset.width;
      const imageHeight = dynamic ? image.videoHeight : surface.fallback ? image.height : asset.height;
      mat4.multiply(imageView, view, node.world);
      const rect = surface.rect, z = node.geometry.verts[2], m = imageView;
      // Front-on screens are exactly affine; oblique screens use at most
      // 192 triangles, including near-plane clipping of each image tile.
      const oblique = perspectiveWeight * (Math.abs(m[2] * rect[2]) + Math.abs(m[6] * rect[3])) > 0.0001;
      const columns = oblique ? 12 : 1, rows = oblique ? 8 : 1;
      for (let y = 0; y <= rows; y++) for (let x = 0; x <= columns; x++) {
        const px = rect[0] + rect[2] * x / columns, py = rect[1] + rect[3] * (1 - y / rows), at = (y * (columns + 1) + x) * 5;
        imageVertices[at] = m[0] * px + m[4] * py + m[8] * z + m[12];
        imageVertices[at + 1] = m[1] * px + m[5] * py + m[9] * z + m[13];
        imageVertices[at + 2] = m[2] * px + m[6] * py + m[10] * z + m[14];
        imageVertices[at + 3] = imageWidth * x / columns;
        imageVertices[at + 4] = imageHeight * y / rows;
      }
      ctx.save(); ctx.clip();
      if (!oblique && imageVertices[2] < -near && imageVertices[7] < -near && imageVertices[12] < -near && imageVertices[17] < -near) {
        const scale = lastF / projectedDepth(-imageVertices[2]), x = width / 2 + imageVertices[0] * scale, y = height / 2 - imageVertices[1] * scale;
        ctx.transform((imageVertices[5] - imageVertices[0]) * scale / imageWidth,
          -(imageVertices[6] - imageVertices[1]) * scale / imageWidth,
          (imageVertices[10] - imageVertices[0]) * scale / imageHeight,
          -(imageVertices[11] - imageVertices[1]) * scale / imageHeight, x, y);
        ctx.drawImage(image, 0, 0);
        dimPicture(surface);
        fogPicture(node, rec, image, 1, 1);
        ctx.restore();
        return;
      }
      // A face can cover just a sliver of the image (the chapel inlay's radial
      // wedges). Reject tiles outside its clip, allowing a pixel for antialiasing.
      const left = Math.max(0, rec.scrMinX - 1), top = Math.max(0, rec.scrMinY - 1);
      const right = Math.min(width, rec.scrMaxX + 1), bottom = Math.min(height, rec.scrMaxY + 1);
      for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) {
        const a = (y * (columns + 1) + x) * 5, b = a + 5, c = a + (columns + 1) * 5, d = c + 5;
        drawImageTriangle(image, imageVertices, a, b, d, left, top, right, bottom);
        drawImageTriangle(image, imageVertices, a, d, c, left, top, right, bottom);
      }
      dimPicture(surface);
      fogPicture(node, rec, image, columns, rows);
      ctx.restore();
    };
    // A picture, all but light added to the view, as dim as the scene asks (`pictureDim`): darkened inside its clip.
    const dimPicture = (surface) => {
      if (pictureDim >= 1 || surface.blend === "add") return;
      const alpha = ctx.globalAlpha;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = alpha * (1 - pictureDim);
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      ctx.globalAlpha = alpha;
    };
    // The scene's distance fog over a picture (`pictureFog`, only with `fog`), as the WebGL renderer's picture program
    // takes it: the fog's colour over it inside its clip, by its record's depth, less its fogPierce (a `fogKeep` one's
    // kept, anyone else's cut by the veil). Light added to the view fades by its own alpha and takes none. A picture
    // with clear parts (a cutout, or one blended by its alpha) takes the fog only over what it paints: `image` drawn
    // again through `imageVertices` (`columns` by `rows` cells, as the caller just drew it) into `fogShape`, filled in
    // the fog's colour over its own coverage, and laid over the picture. An opaque picture takes a fill over its clip.
    // A canvas-backed picture never comes here: its shade takes the fog with the rest of its light.
    const fogPicture = (node, rec, image, columns, rows) => {
      if (!pictureFog) return;
      const g = node.geometry, surface = g.imageSurface;
      if (surface.blend === "add") return;
      const k = Math.min(1, Math.max(0, (-rec.depth - fogNear) / (fogFar - fogNear))) * (1 - (g.fogPierce || 0) * (g.fogKeep ? 1 : 1 - fogVeil));
      if (k <= 0) return;
      const alpha = ctx.globalAlpha;
      if (surface.cutout || surface.blend) {
        const left = Math.max(0, Math.floor(rec.scrMinX) - 1), top = Math.max(0, Math.floor(rec.scrMinY) - 1);
        const w = Math.min(width, Math.ceil(rec.scrMaxX) + 1) - left, h = Math.min(height, Math.ceil(rec.scrMaxY) + 1) - top;
        if (w <= 0 || h <= 0) return;
        if (!fogShape) { fogShape = document.createElement("canvas"); fogShapeContext = fogShape.getContext("2d"); }
        // In device pixels, as the canvas is: the same CSS-pixel drawing under the same `dpr` transform, laid over 1:1.
        const dw = Math.round(width * dpr), dh = Math.round(height * dpr);
        if (fogShape.width < dw) fogShape.width = dw;
        if (fogShape.height < dh) fogShape.height = dh;
        const t = fogShapeContext;
        t.setTransform(dpr, 0, 0, dpr, 0, 0); t.globalCompositeOperation = "source-over"; t.globalAlpha = 1; t.clearRect(left, top, w, h);
        t.imageSmoothingEnabled = ctx.imageSmoothingEnabled;
        for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) {
          const a = (y * (columns + 1) + x) * 5, b = a + 5, c = a + (columns + 1) * 5, d = c + 5;
          drawImageTriangle(image, imageVertices, a, b, d, left, top, left + w, top + h, false, t);
          drawImageTriangle(image, imageVertices, a, d, c, left, top, left + w, top + h, false, t);
        }
        t.globalCompositeOperation = "source-in"; t.fillStyle = veilStyle; t.fillRect(left, top, w, h);
        t.globalCompositeOperation = "source-over";
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.globalAlpha = alpha * k;
        ctx.drawImage(fogShape, left * dpr, top * dpr, w * dpr, h * dpr, left, top, w, h);
        ctx.globalAlpha = alpha;
        return;
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = alpha * k;
      ctx.fillStyle = veilStyle;
      ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      ctx.globalAlpha = alpha;
    };
    let pictureDim = 1, pictureFog = false;
    // A doorway can look out across hundreds of thousands of small faces. Walk the painter
    // order backwards and mark only tiles wholly inside a later opaque polygon. Do not use
    // this across filters (which sample neighbouring pixels) or a reflected view.
    let covered = new Uint8Array(0);
    const trimCovered = () => {
      const size = 4, cols = Math.ceil(width / size), rows = Math.ceil(height / size);
      if (covered.length < cols * rows) covered = new Uint8Array(cols * rows);
      else covered.fill(0, 0, cols * rows);
      for (let i = active.length - 1; i >= 0; i--) {
        const r = active[i];
        if (r.frost) return;
        if (r.line || r.tile || r.imageNode || r.mirror || r.matrixGlyph || r.matrix || r.matrixBacking) continue;
        // Include the full one-pixel stroke at the default miter limit and the antialias fringe.
        const left = Math.max(0, Math.floor((r.scrMinX - 6) / size)), right = Math.min(cols - 1, Math.floor((r.scrMaxX + 6) / size));
        const top = Math.max(0, Math.floor((r.scrMinY - 6) / size)), bottom = Math.min(rows - 1, Math.floor((r.scrMaxY + 6) / size));
        let hidden = true;
        for (let y = top; hidden && y <= bottom; y++) for (let x = left; x <= right; x++) {
          if (!covered[y * cols + x]) { hidden = false; break; }
        }
        if (hidden) {
          active[i] = null;
          info.calls--; info.passes.main.calls--;
          continue;
        }
        if (r.smokeOpacity !== 1 || r.n > 4 || r.scrMaxX - r.scrMinX < size + 2 || r.scrMaxY - r.scrMinY < size + 2) continue;
        const p = r.pts, n = r.n * 2;
        // A tile centre must lie on the same side of every edge, with a margin
        // for its most distant corner and one extra pixel for antialiasing.
        for (let y = top; y <= bottom; y++) {
          const cy = (y + 0.5) * size;
          for (let x = left; x <= right; x++) {
            if (covered[y * cols + x]) continue;
            const cx = (x + 0.5) * size;
            let side = 0;
            for (let a = n - 2, b = 0; b < n; a = b, b += 2) {
              const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], d = dx * (cy - p[a + 1]) - dy * (cx - p[a]);
              if (Math.abs(d) <= (size * 0.5 + 1) * (Math.abs(dx) + Math.abs(dy)) || side * d < 0) { side = 0; break; }
              side = d;
            }
            if (side) covered[y * cols + x] = 1;
          }
        }
      }
    };
    const render = (root, camera, opts = {}) => {
      canvasShades.frame();
      pictureDim = opts.pictureDim === undefined ? 1 : Math.max(0, Math.min(1, opts.pictureDim));
      cutawayMaxY = opts.cutawayMaxY < 1e6 ? opts.cutawayMaxY : Infinity;
      cutawayFade = Math.max(0, Math.min(1, Number.isFinite(opts.cutawayFade) ? opts.cutawayFade : opts.birdsEyeCutaway ? 1 : 0));
      cutawayCloudY = opts.cutawayCloudY || 0;
      cutawayCloudMix = Math.max(0, Math.min(1, opts.cutawayCloudMix || 0));
      const regions = opts.cutawayRegions;
      cutawayRegionCount = Math.max(0, Math.min(CUTAWAY_REGIONS, regions?.length || 0, opts.cutawayRegionCount | 0));
      for (let i = 0; i < cutawayRegionCount; i++) {
        const region = regions[i], at = i * 20, c = region.cos, s = region.sin, x = region.x, z = region.z;
        const mix = Math.max(0, Math.min(1, region.mix === undefined ? 1 : region.mix));
        // Canvas has no depth-fragment coverage mask. Moving the section plane
        // through the roof gives its fallback the same smooth timing instead
        // of snapping when the WebGL aperture fades.
        cutawayPlanes[at] = 0; cutawayPlanes[at + 1] = -1; cutawayPlanes[at + 2] = 0; cutawayPlanes[at + 3] = region.y + (1 - mix) * 64;
        cutawayPlanes[at + 4] = c; cutawayPlanes[at + 5] = 0; cutawayPlanes[at + 6] = -s;
        cutawayPlanes[at + 7] = -c * x + s * z - region.halfWidth;
        cutawayPlanes[at + 8] = -c; cutawayPlanes[at + 9] = 0; cutawayPlanes[at + 10] = s;
        cutawayPlanes[at + 11] = c * x - s * z - region.halfWidth;
        cutawayPlanes[at + 12] = s; cutawayPlanes[at + 13] = 0; cutawayPlanes[at + 14] = c;
        cutawayPlanes[at + 15] = -s * x - c * z - region.halfDepth;
        cutawayPlanes[at + 16] = -s; cutawayPlanes[at + 17] = 0; cutawayPlanes[at + 18] = -c;
        cutawayPlanes[at + 19] = s * x + c * z - region.halfDepth;
      }
      const { light = DEFAULT_LIGHT, directStrength: strength = 1, ambientFloor: ambient = 0.3, diffuseFloor: diffuse = 0, clear = null, sky = DEFAULT_SKY, ground = DEFAULT_GROUND, horizon = null, zenith = null, fog = null, fogNear: near0 = 0, fogFar: far0 = 0, matrix = null } = opts;
      characterProjection = opts.characterProjection || null;
      spotLight = opts.spotLight || null;
      blacklight = opts.blacklight || null;
      matrixActive = matrix ? matrix.active : 0;
      matrixRadius = matrix ? matrix.radius : 0;
      matrixTime = matrix ? matrix.time : 0;
      matrixDensity = matrix ? matrix.density : 0;
      matrixOriginX = matrix ? matrix.origin[0] : 0;
      matrixOriginZ = matrix ? matrix.origin[2] : 0;
      matrixCaves = matrix ? matrix.caves || null : null;
      matrixCaveBounds = matrix ? matrix.caveBounds || null : null;
      matrixCaveNear = matrix ? matrix.caveNear === undefined ? Infinity : matrix.caveNear : Infinity;
      matrixPermanentCave = matrix ? matrix.permanentCave || 0 : 0;
      matrixPermanentPlane = matrix ? matrix.permanentPlane || null : null;
      matrixAperture = matrix && matrix.permanentAperture || DEFAULT_MATRIX_APERTURE;
      matrixLivingGlobal = matrix ? matrix.livingGlobal ?? 1 : 1;
      matrixSurfaces = matrixLivingSurfaces = matrixArea = matrixSamples = matrixCulled = 0;
      matrixFrame++;
      // This sky has no fog at its foot (`fogRise`), so there what lies past the fog shows against it, and is drawn.
      fogCulling = opts.fogCull === true && opts.fogRise === undefined;
      if (fog) {
        fogRgb[0] = fog[0] * 255;
        fogRgb[1] = fog[1] * 255;
        fogRgb[2] = fog[2] * 255;
        fogNear = near0;
        fogFar = Math.max(far0, near0 + 1);
        fogVeil = opts.fogVeil > 0 ? Math.min(1, opts.fogVeil) : 0;
        pictureFog = opts.pictureFog === true;
        if (fogVeil > 0 || pictureFog) {
          const vr = Math.round(fogRgb[0]), vg = Math.round(fogRgb[1]), vb = Math.round(fogRgb[2]);
          if (vr !== veilInts[0] || vg !== veilInts[1] || vb !== veilInts[2]) {
            veilInts[0] = vr; veilInts[1] = vg; veilInts[2] = vb;
            veilStyle = `rgb(${vr},${vg},${vb})`;
          }
        }
      } else {
      fogNear = 1e8;
      fogFar = 1e8 + 1;
      fogVeil = 0;
      pictureFog = false;
      }
      const gradientSky = !!(horizon && zenith) && !opts.viewRoots;
      if (gradientSky) buildSky(horizon, zenith);
      if (clear !== clearRef) {
        clearRef = clear;
        clearStyle = clear ? `rgb(${Math.round(clear[0] * 255)},${Math.round(clear[1] * 255)},${Math.round(clear[2] * 255)})` : "";
      }
      // The faux tint follows the sky; rebuilt only when a channel moves.
      const mr = Math.round((sky[0] * 0.55 + ground[0] * 0.25 + 0.12) * 255), mg = Math.round((sky[1] * 0.55 + ground[1] * 0.25 + 0.14) * 255), mb = Math.round((sky[2] * 0.55 + ground[2] * 0.25 + 0.17) * 255);
      if (mr !== mirrorInts[0] || mg !== mirrorInts[1] || mb !== mirrorInts[2]) {
        mirrorInts[0] = mr;
        mirrorInts[1] = mg;
        mirrorInts[2] = mb;
        mirrorStyle = `rgb(${mr},${mg},${mb})`;
      }
      lastF = height / 2 / Math.tan(camera.fov / 2);
      const orthoMix = camera.orthoHeight > 0 ? Math.max(0, Math.min(1, camera.orthoMix || 0)) : 0;
      perspectiveWeight = 1 - orthoMix;
      orthographicDepth = orthoMix * Math.max(0, camera.orthoHeight || 0) / (2 * Math.tan(camera.fov / 2));
      near = camera.near;
      layerFrame.far = camera.far;
      eye = camera.position;
      mat4.lookAt(view, camera.position, camera.target, camera.up || UP);
      const llen = Math.hypot(light.x, light.y, light.z) || 1;
      lightDir[0] = light.x / llen;
      lightDir[1] = light.y / llen;
      lightDir[2] = light.z / llen;
      directStrength = strength;
      ambientFloor = ambient;
      diffuseFloor = diffuse;
      pointLights = opts.lights || null;
      pointLightCount = pointLights ? Math.min(6, opts.lightCount || 0) : 0;
      relitGain = opts.relit === undefined ? 1 : opts.relit;
      relitBodies = opts.relitBodies || null;
      relitCount = relitGain !== 1 && relitBodies ? Math.min(BL.glRenderer.RELIT_MAX, opts.relitCount || 0) : 0;
      skyLuma = sky[0] * 0.2126 + sky[1] * 0.7152 + sky[2] * 0.0722;
      groundLuma = ground[0] * 0.2126 + ground[1] * 0.7152 + ground[2] * 0.0722;
      waterTime = performance.now() * 0.001 % 3600;
      poolUsed = 0;
      suppressed = rippleSurfaces = rippleWaves = 0;
      mirrorDebug.active = false;
      mirrorDebug.portal = false;
      mirrorDebug.reveal = 0;
      mirrorDebug.surfaceDrawn = false;
      mirrorDebug.bodyContacts = mirrorDebug.bodyWaves = 0;
      mirrorDebug.shardsDrawn = 0;
      gatheredMirror = null;
      mirrorComposeNode = null;
      layerFrame.width=width; layerFrame.height=height; layerFrame.view=view; layerFrame.near=near;
      layerFrame.fogNear=fogNear; layerFrame.fogFar=fogFar; layerFrame.fogRgb=fogRgb;
      layerFrame.light=lightDir; layerFrame.focal=lastF; layerFrame.perspective=perspectiveWeight;
      layerFrame.ortho=orthographicDepth; layerFrame.ambient=ambientFloor; layerFrame.diffuse=diffuseFloor;
      layerFrame.direct=directStrength; layerFrame.sky=skyLuma; layerFrame.ground=groundLuma;
      layerFrame.lights=pointLights; layerFrame.count=pointLightCount;
      solids = !environmentCapture && !matrixActive && !cutawayRegionCount && !characterProjection && !spotLight &&
        !blacklight && opts.canvasSolids?.begin(layerFrame, eye) ? opts.canvasSolids : null;
      const viewActor = !environmentCapture && opts.beforeView?.();
      cullBox = !environmentCapture && !orthoMix && !cutawayFade && !opts.viewRoots && opts.canvasCullAt ?
        opts.canvasCullAt(eye) : null;
      if (opts.viewRoots) {
        for (const node of opts.viewRoots) {
          updateWorld(node, node.parent?.world || null);
          traverseVisible(node, gatherNode);
        }
      } else { updateWorld(root, null); traverseVisible(root, gatherNode); }
      cullBox = null;
      if (solids) solids.finish(emitTile);
      const mirrorNode = gatheredMirror;
      if (viewActor) { opts.afterView?.(); updateWorld(viewActor.root, viewActor.root.parent?.world || null); }
      if (!environmentCapture && mirrorNode && mirrorDebug.shardsDrawn) updateEnvironment(root, mirrorNode, camera, opts);
      active.length = poolUsed;
      // Reuse the face-pool high-water mark; equal depths keep gather order.
      reserveSort(poolUsed);
      for (let i = 0; i < poolUsed; i++) {
        const rec = pool[i];
        // A large backing polygon must precede its own voxel faces, even when its centre is nearer in an oblique view.
        if (rec.matrixGlyph && !rec.line) {
          let plane = matrixPlaneSlot(rec.matrixNx, rec.matrixNy, rec.matrixNz, rec.matrixPlane - 0.015, false, 0);
          if (plane < 0) plane = matrixPlaneSlot(rec.matrixNx, rec.matrixNy, rec.matrixNz, rec.matrixPlane + 0.015, false, 0);
          if (plane >= 0 && rec.depth <= matrixPlaneDepths[plane]) rec.depth = matrixPlaneDepths[plane] + 0.0001 + (rec.depth - rec.matrixCenterDepth) * 0.001;
        }
        // Painter fallback for the GL surface bias: near-equal face depths favor the overlay, without
        // changing projection, fog or genuinely nearer occluders. Lines never inherit a pooled face's bias.
        sortIds[i] = i; sortKeys[i] = rec.depth + (rec.band ? rec.band * (camera.far + 1) : 0) + (rec.depthOffset ? 0.0001 : 0);
      }
      sortByKey(sortIds, 0, poolUsed, sortKeys, 1, 0, sortWork);
      for (let i = 0; i < poolUsed; i++) active[i] = pool[sortIds[i]];
      info.calls = info.passes.main.calls = poolUsed;
      info.passes.capture.calls = 0;
      matrixSampleStep = Math.max(1, Math.ceil(Math.sqrt(matrixArea / MATRIX_SAMPLE_BUDGET)));
      if (matrixArea) {
        let samples;
        do {
          samples = 0;
          for (const rec of active) if ((rec.matrix || rec.matrixGlyph) && !rec.line) samples += Math.max(0, Math.ceil((rec.matrixMaxX - rec.matrixMinX) / matrixSampleStep)) * Math.max(0, Math.ceil((rec.matrixMaxY - rec.matrixMinY) / matrixSampleStep));
          if (samples > MATRIX_SAMPLE_BUDGET) matrixSampleStep = Math.max(matrixSampleStep + 1, Math.ceil(matrixSampleStep * Math.sqrt(samples / MATRIX_SAMPLE_BUDGET)));
        } while (samples > MATRIX_SAMPLE_BUDGET);
      }
      if (transparent) ctx.clearRect(0, 0, width, height);
      else {
        ctx.fillStyle = gradientSky ? skyGradient : clear ? clearStyle : backdrop;
        const hazeShift = gradientSky ? BL.daylight.hazeDropAt(eye.y) * lastF : 0;
        // Translate the cached haze gradient instead of rebuilding: colors and allocation stay camera-independent.
        ctx.translate(0, hazeShift);
        ctx.fillRect(0, -hazeShift, width, height);
        ctx.translate(0, -hazeShift);
        if (gradientSky && opts.blockSky?.power > 0) curtains(opts.blockSky, view, hazeShift);
        const moon = opts.moon, moonSun = opts.moonSun || opts.sunDirection;
        if (gradientSky && opts.skyMoonDisc !== false && moon && moonSun) {
          BL.daylight.seaHaze(seaHaze, eye.y, opts);
          const moonHeight = moon.y + seaHaze.moonDrop;
          const mx = view[0] * moon.x + view[4] * moon.y + view[8] * moon.z;
          const my = view[1] * moon.x + view[5] * moon.y + view[9] * moon.z;
          const mz = view[2] * moon.x + view[6] * moon.y + view[10] * moon.z;
          if (moonHeight > -MOON_RADIUS && mz < -0.05) {
            const radius = lastF * MOON_RADIUS / -mz;
            const cx = width * 0.5 + mx * lastF / -mz, cy = height * 0.5 - my * lastF / -mz;
            if (cx + radius > 0 && cx - radius < width && cy + radius > 0 && cy - radius < height) {
              if (!moonMap) moonMap = buildMoonMap();
              const facing = Math.max(-1, Math.min(1, moon.x * moonSun.x + moon.y * moonSun.y + moon.z * moonSun.z));
              const tx = moonSun.x - moon.x * facing, ty = moonSun.y - moon.y * facing, tz = moonSun.z - moon.z * facing;
              const sx = view[0] * tx + view[4] * ty + view[8] * tz;
              const sy = view[1] * tx + view[5] * ty + view[9] * tz;
              const k = -facing;
              ctx.save();
              ctx.translate(cx, cy);
              // Match the sky pass's contrast loss with only a slight blur.
              const low = Math.min(1, Math.max(0, (moonHeight - 0.02) / 0.38)), moonNight = opts.stars || 0;
              const moonHaze = Math.min(1, Math.max(1 - low * low * (3 - 2 * low), 0.5 * (1 - moonNight)) + 0.5 * (opts.clouds || 0));
              ctx.filter = MOON_BLURS[Math.min(12, Math.round(moonHaze * radius * 0.006))];
              // Canvas has no wave surface to hide the lower limb. Fade the
              // disc through the gradient as it crosses the same horizon.
              const rise = Math.min(1, 0.5 + moonHeight / (2 * MOON_RADIUS));
              const moonVisibility = rise * rise * (3 - 2 * rise) * (1 - 0.24 * moonHaze);
              const moonAlpha = moonVisibility * (0.3 + 0.7 * moonNight);
              const phaseAngle = Math.atan2(-sy, sx);
              ctx.rotate(phaseAngle);
              // Only the phase clip turns with the sun. Keep the map north-up.
              BL.moonSurface.north(moonNorth, moon, opts.starMatrix);
              const northX = view[0] * moonNorth.x + view[4] * moonNorth.y + view[8] * moonNorth.z;
              const northY = view[1] * moonNorth.x + view[5] * moonNorth.y + view[9] * moonNorth.z;
              const northAngle = Math.atan2(northX, northY) - phaseAngle;
              ctx.beginPath();
              ctx.arc(0, 0, radius, 0, Math.PI * 2);
              ctx.clip();
              if (moonNight < 1 && k < 1) {
                // Turn the clip to its complement to shade only the unlit side.
                ctx.save();
                ctx.rotate(Math.PI);
                clipMoonPhase(ctx, radius, -k);
                ctx.rotate(northAngle - Math.PI);
                ctx.globalCompositeOperation = "multiply";
                ctx.globalAlpha = 0.2 * moonVisibility * (1 - moonNight);
                ctx.drawImage(moonMap, -radius, -radius, 2 * radius, 2 * radius);
                ctx.restore();
              }
              ctx.globalCompositeOperation = "screen";
              if (moonNight > 0) {
                ctx.globalAlpha = moonNight * moonAlpha * (1 + facing) * 0.08;
                ctx.rotate(northAngle);
                ctx.drawImage(moonMap, -radius, -radius, 2 * radius, 2 * radius);
                ctx.rotate(-northAngle);
              }
              clipMoonPhase(ctx, radius, k);
              ctx.rotate(northAngle);
              ctx.globalAlpha = moonAlpha;
              ctx.drawImage(moonMap, -radius, -radius, 2 * radius, 2 * radius);
              ctx.restore();
            }
          }
        }
        // The fog veil takes the background (sky, moon, clear colour) into the fog by its share.
        if (fogVeil > 0) {
          ctx.globalAlpha = fogVeil;
          ctx.fillStyle = veilStyle;
          ctx.fillRect(0, 0, width, height);
          ctx.globalAlpha = 1;
        }
      }
      ctx.lineJoin = "round";
      let glyphBlend = false, glyphComposite = "";
      // Same-value canvas writes skip the state assignment across records;
      // branches that draw outside the ordinary fill/stroke path reset them.
      if (poolUsed > 30000 && !environmentCapture && dpr >= 1) trimCovered();
      let lastFill = null, lastStroke = null, lastWidth = 0, lastAlpha = NaN;
      frostDepth = -Infinity;
      for (const rec of active) {
        if (!rec) continue;
        // Glyphs paint sampled rects, never the polygon path; keep additive state across records without reordering.
        if (rec.matrixGlyph && !rec.line) {
          const composite = rec.matrixGlyphOpacity < 1 ? "source-over" : "lighter";
          if (!glyphBlend || glyphComposite !== composite) { ctx.globalCompositeOperation = glyphComposite = composite; glyphBlend = true; }
          drawMatrixGlyph(rec);
          lastFill = lastStroke = null; lastWidth = 0; lastAlpha = NaN;
          continue;
        }
        if (glyphBlend) { ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over"; glyphBlend = false; lastAlpha = 1; }
        if(rec.tile){
          const p=rec.pts;ctx.globalAlpha=1;lastAlpha=1;
          const k=rec.tileScale;
          ctx.drawImage(rec.tile,p[0]*k,p[1]*k,p[2]*k,p[3]*k,p[0],p[1],p[2],p[3]);
          continue;
        }
        ctx.beginPath();
        ctx.moveTo(rec.pts[0], rec.pts[1]);
        if (rec.line) {
          if (lastAlpha !== rec.smokeOpacity) { ctx.globalAlpha = rec.smokeOpacity; lastAlpha = rec.smokeOpacity; }
          ctx.lineTo(rec.pts[2], rec.pts[3]);
          if (rec.lineGlow > 0) {
            if (lastStroke !== rec.style) { ctx.strokeStyle = rec.style; lastStroke = rec.style; }
            const glowAlpha = 0.12 * rec.lineGlow * rec.smokeOpacity;
            if (lastAlpha !== glowAlpha) { ctx.globalAlpha = glowAlpha; lastAlpha = glowAlpha; }
            if (lastWidth !== 11) { ctx.lineWidth = 11; lastWidth = 11; }
            ctx.stroke();
            const midAlpha = 0.28 * rec.lineGlow * rec.smokeOpacity;
            if (lastAlpha !== midAlpha) { ctx.globalAlpha = midAlpha; lastAlpha = midAlpha; }
            if (lastWidth !== 4.5) { ctx.lineWidth = 4.5; lastWidth = 4.5; }
            ctx.stroke();
            if (lastAlpha !== rec.smokeOpacity) { ctx.globalAlpha = rec.smokeOpacity; lastAlpha = rec.smokeOpacity; }
          }
          const coreStyle = rec.coreStyle || rec.style;
          if (lastStroke !== coreStyle) { ctx.strokeStyle = coreStyle; lastStroke = coreStyle; }
          const coreWidth = rec.lineGlow > 0 ? 1.8 : 1.4;
          if (lastWidth !== coreWidth) { ctx.lineWidth = coreWidth; lastWidth = coreWidth; }
          ctx.stroke();
          if (lastAlpha !== 1) { ctx.globalAlpha = 1; lastAlpha = 1; }
        } else {
          for (let k = 1; k < rec.n; k++) ctx.lineTo(rec.pts[k * 2], rec.pts[k * 2 + 1]);
          ctx.closePath();
          if (rec.frost) defocusFace(rec);
          // A cut-out picture (a sprite) has no face of its own behind it.
          const canvasImage = rec.imageNode?.geometry.imageSurface.canvas;
          if (!canvasImage && (!rec.matrixBacking || !rec.matrixPartial) && !(rec.mirrorNode && (rec.mirrorNode.mirrorRippleOnly || rec.mirrorNode.mirrorShard && environment.valid === 63)) && !(rec.imageNode && rec.imageNode.geometry.imageSurface.cutout)) {
            if (rec.smokeOpacity !== 1 && lastAlpha !== rec.smokeOpacity) { ctx.globalAlpha = rec.smokeOpacity; lastAlpha = rec.smokeOpacity; }
            if (lastFill !== rec.style) { ctx.fillStyle = rec.style; lastFill = rec.style; }
            ctx.fill();
            if (lastStroke !== rec.style) { ctx.strokeStyle = rec.style; lastStroke = rec.style; }
            if (lastWidth !== 1) { ctx.lineWidth = 1; lastWidth = 1; }
            ctx.stroke();
            if (rec.smokeOpacity !== 1 && lastAlpha !== 1) { ctx.globalAlpha = 1; lastAlpha = 1; }
          }
          if (rec.imageNode) {
            if (lastAlpha !== rec.smokeOpacity) { ctx.globalAlpha = rec.smokeOpacity; lastAlpha = rec.smokeOpacity; }
            // Light adds onto what is behind it, as the WebGL renderer's blended pass does.
            const additive = rec.imageNode.geometry.imageSurface.blend === "add";
            if (additive) ctx.globalCompositeOperation = "lighter";
            if (rec.imageNode.geometry.imageSurface.canvas) drawCanvasSurface(rec.imageNode, rec);
            else drawImageSurface(rec.imageNode, rec);
            rec.imageNode = null;
            if (additive) ctx.globalCompositeOperation = "source-over";
            if (lastAlpha !== 1) { ctx.globalAlpha = 1; lastAlpha = 1; }
          }
          if (!canvasImage && rec.matrix && (matrixDensity > 0 || rec.matrixPartial) && !rec.mirrorNode?.mirrorRippleOnly) {
            if (lastAlpha !== rec.smokeOpacity) { ctx.globalAlpha = rec.smokeOpacity; lastAlpha = rec.smokeOpacity; }
            drawMatrix(rec);
            if (lastAlpha !== 1) { ctx.globalAlpha = 1; lastAlpha = 1; }
          }
          if (rec.mirror) {
            const node = rec.mirrorNode;
            if (!node.mirrorShard && !node.mirrorRippleOnly) mirrorDebug.surfaceDrawn = true;
            const minX = rec.scrMinX, maxX = rec.scrMaxX, minY = rec.scrMinY, maxY = rec.scrMaxY;
            ctx.save();
            ctx.clip();
            if (rec.portal) {
              const cell = Math.max(7, (maxY - minY) / 18);
              for (let y = minY; y < maxY; y += cell) {
                for (let x = minX; x < maxX; x += cell) {
                  const upper = y < minY + (maxY - minY) * 0.56;
                  const checker = (Math.floor((x - minX) / cell) + Math.floor((y - minY) / cell)) & 1;
                  ctx.fillStyle = upper ? (checker ? "#668e82" : "#759991") : (checker ? "#3f6448" : "#587453");
                  ctx.fillRect(x, y, cell + 0.5, cell + 0.5);
                }
              }
            }
            if (node.reflectedActor && !environmentCapture) drawReflectedActor(node, rec);
            if (node.mirrorShard) drawShardEnvironment(node, rec.smokeOpacity, minX, minY, maxX, maxY);
            else if (!node.mirrorRippleOnly) drawMirrorSheen(node, rec.smokeOpacity, maxY - minY);
            if (!rec.portal && !node.mirrorShard) {
              drawMirrorRipples(node, rec);
              drawMirrorBody(node, rec);
              if (node.mirrorRippleOnly) { rippleSurfaces++; rippleWaves += node.mirrorRipples ? node.mirrorRipples.active : 0; }
            }
            ctx.restore();
            rec.mirrorNode = null;
          }
        }
      }
      if (glyphBlend) { ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over"; }
      return true;
    };
    const P = new Float32Array(3);
    const project = (x, y, z, out = {}) => {
      mat4.transformPoint(P, view, x, y, z);
      const depth = projectedDepth(-P[2]);
      if (depth <= 0.01) return null;
      const scale = lastF / depth;
      out.x = width / 2 + P[0] * scale;
      out.y = height / 2 - P[1] * scale;
      out.depth = P[2];
      return out;
    };
    const ray = (px, py, camera, out) => mat4.rayFromView(out, view, width, height, camera.fov, camera.position, px, py, camera.orthoMix, camera.orthoHeight);
    resize();
    // Size changes arrive with the viewport; no per-frame client probe.
    const onResize = () => resize();
    if (!fixedW) {
      window.addEventListener("resize", onResize);
      if (window.visualViewport) window.visualViewport.addEventListener("resize", onResize);
    }
    return {
      kind: "canvas2d",
      render: BL.scene.withDrawPoses(render),
      resize,
      project,
      ray,
      setQuality: () => { },
      setScale: () => { },
      releaseGeometry: () => { },
      prepareScene: () => { },
      prepareProjection: () => { },
      prepareGeometry: () => true,
      prepareGeometrySteps: function* () {},
      prepareSteps: function* () { },
      // Canvas has no resident GPU geometry records.
      geometryRecords: function* () { },
      geometryReady: () => true,
      createRig: () => null,
      releaseUnused: (live) => { BL.models.addLods(live); canvasShades.release(live); if (environment.source && !live.has(environment.source.geometry)) destroyEnvironment(); return 0; },
      dispose: () => {
        destroyEnvironment();
        canvasShades.dispose();
        if (moonMap) { moonMap.width = moonMap.height = 0; moonMap = null; }
        if (canvasMatrix) canvasMatrix.width = canvasMatrix.height = 0;
        if (fogShape) fogShape.width = fogShape.height = 0;
        if (frostTile) frostTile.canvas.width = frostTile.canvas.height = 0;
        canvasCoverage = new WeakMap();
        if (!fixedW) {
          window.removeEventListener("resize", onResize);
          if (window.visualViewport) window.visualViewport.removeEventListener("resize", onResize);
        }
        mirrorDebug.active = false;
        mirrorDebug.portal = false;
        mirrorDebug.reveal = 0;
        mirrorDebug.surfaceDrawn = false;
        mirrorDebug.bodyContacts = mirrorDebug.bodyWaves = 0;
        mirrorDebug.shardsDrawn = 0;
        for (const rec of pool) { rec.mirrorNode = null; rec.imageNode = null; }
      },
      get quality() {
        return "low";
      },
      get stats() {
        return { waterTextures: 0, records: 0, active: 0, mirrorResources: mirrorDebug.resources, imageTextures: 0, rippleBodyTextures: 0, shadowResources: 0, shadowSize: 0, shadowPassCount: 0, shadowFinite: true, culled: matrixCulled, drawn: 0, suppressed, rippleSurfaces, rippleWaves, matrixSurfaces, matrixLivingSurfaces, matrixSamples, matrixSampleStep, matrixSampleBudget: MATRIX_SAMPLE_BUDGET, matrixTileBytes: matrixPixels.byteLength, info };
      },
      get mirror() {
        return mirrorDebug;
      },
      get ready() {
        return true;
      },
      get lost() {
        return false;
      },
      get failure() {
        return null;
      },
      get size() {
        return size;
      }
    };
  };
  BL.canvasRenderer = { createRenderer };
})();
