// Cosmetic pose only. Centimetres, centiradians, mount and length. Flying
// the drone adds six signed stick percentages and planted body yaw/head pitch.
(() => {
  "use strict";
  const BL = globalThis.BL ||= {};
  const position = 40000;
  const limits = [position,position,position,315,158,4,210,100,100,100,100,100,100,315,120];
  const valid = a => {
    if (!Array.isArray(a) || a.length !== 7 && a.length !== limits.length) return false;
    for (let i=0;i<a.length;i++) if (!Number.isInteger(a[i]) || Math.abs(a[i]) > limits[i]) return false;
    return a[5]>=0 && a[6]>=0 && (a.length===7 || a[5]===0);
  };
  const mainland = new Set(["outside","between","sphere","rainforest","bifrost","repos"]);
  const scope = zone => mainland.has(zone) ? "main" : zone==="dsb-outside" ? "dsb" : zone==="emberden" ? "emberden" : null;
  BL.broadcastWire = { valid, scope, MAX_POSITION: position / 100 };
})();
