// The hub's own pages only: scripts/distribution-terrain.mjs stages this after terrain-cache.js in one small file the
// head loads by itself, so the saved island is being read, or the Worker building it, while the game's script downloads.
// It keeps the director's `TERRAIN_CACHE` and `TERRAIN_WORKER` rules, and leaves a page asked for another scene or the 2D canvas alone.
(() => {
  "use strict";
  const BL = window.BL, params = new URLSearchParams(location.search), memory = navigator.deviceMemory;
  const cache = params.get("hubcache"), worker = params.get("terrainworker");
  const reported = Number.isFinite(memory) && memory > 0;
  const keeps = cache === "keep" || cache !== "release" && (reported ? memory >= 8 : !window.matchMedia("(pointer: coarse)").matches);
  if (worker === "0" || params.has("scene") || params.get("canvas2d") === "1") return;
  BL.terrainCache.start(BL.terrainWorker.options, worker === "1" || keeps);
})();
