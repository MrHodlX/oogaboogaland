// Stage cabinet glass, drawn on demand at the encoder's 320 × 240 logical resolution.
// Project only the run's moving pieces. No camera, world renderer, other players or HUD.
(() => {
  "use strict";
  const dark = "#101936", white = "#fff5db", gold = "#ffcd4f", mint = "#60ffdb", red = "#ff6657";
  const box = (c, color, x, y, w, h) => {
    c.fillStyle = color;
    c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  };
  const disc = (c, color, x, y, r, height = r, line = 0) => {
    c.beginPath();
    c.ellipse(x, y, r, height, 0, 0, 2 * Math.PI);
    if (line) { c.lineWidth = line; c.strokeStyle = color; c.stroke(); }
    else { c.fillStyle = color; c.fill(); }
  };
  const strip = (c, left, right) => {
    box(c, dark, 0, 0, 320, 28);
    c.font = "bold 17px monospace";
    c.fillStyle = mint; c.fillText(left, 8, 20, 148);
    c.fillStyle = gold; c.textAlign = "right"; c.fillText(right, 312, 20, 148);
  };
  const ooga = (c, x, y, jumping) => {
    box(c, dark, x - 8, y - 23, 16, 22);
    box(c, "#ed9561", x - 7, y - 18, 14, 8);
    box(c, dark, x - 5, y - 16, 3, 4); box(c, dark, x + 2, y - 16, 3, 4);
    box(c, gold, x - 6, y - 9, 12, 6);
    const hands = y - (jumping ? 19 : 10);
    box(c, "#b44d3f", x - 13, hands, 5, 10); box(c, "#b44d3f", x + 8, hands, 5, 10);
  };
  const hopper = (c, h) => {
    const actor = h.actor, p = actor.root.position, course = h.course;
    const goal = course.landings[course.landings.length - 1], dx = goal.x - h.start.x, dz = goal.z - h.start.z;
    const len = Math.hypot(dx, dz), nx = dx / len, nz = dz / len;
    const feet = p.y - actor.baseY;
    box(c, "#3061bb", 0, 0, 320, 240);
    box(c, "#398adb", 0, 76, 320, 164);
    box(c, "#55b9ed", 0, 178, 320, 62);
    for (let i = course.clouds.length - 1; i >= 0; i--) {
      const a = course.clouds[i];
      if (!a.active) continue;
      const x = 160 + ((a.z - p.z) * nx - (a.x - p.x) * nz) * 12;
      const y = 146 - ((a.x - p.x) * nx + (a.z - p.z) * nz) * 8 - (a.top - feet) * 9;
      if (x < -60 || x > 380 || y < -10 || y > 262) continue;
      const r = Math.max(8, a.rx * 12), depth = Math.max(4, a.rz * 7);
      const color = a.fading || a.warning >= 0 ? red : a.kind === "bounce" ? gold : a.kind === "portal" ? mint : white;
      disc(c, "#546abb", x, y + 6, r, depth);
      disc(c, color, x, y, r, depth);
      disc(c, color, x - r / 3, y - 3, r * 0.48, depth);
    }
    ooga(c, 160, 146, actor.hop > 0);
    strip(c, "CLOUD HOPPER", h.time.toFixed(1) + " s");
  };
  const canopy = c => {
    disc(c, red, 0, -28, 28, 12);
    disc(c, white, 0, -28, 10, 12);
    c.beginPath(); c.moveTo(-24, -25); c.lineTo(0, 0); c.lineTo(24, -25);
    c.strokeStyle = white; c.lineWidth = 2; c.stroke();
  };
  // Look down the dive. The next hoop grows as the diver closes on its plane.
  const drop = (c, s, phase, rings, index, landing, score) => {
    const p = s.p, climb = phase === "climb";
    box(c, "#1678ac", 0, 0, 320, 240);
    const scale = 235 / (30 + Math.max(0, p.y - landing.y));
    const x = 160 + (landing.x - p.x) * scale, y = 133 + (landing.z - p.z) * scale;
    disc(c, "#e6c17c", x, y, 40 * scale); disc(c, "#389467", x, y, 37 * scale);
    disc(c, white, x, y, 6 * scale); disc(c, red, x, y, 3 * scale);
    if (!climb) {
      for (let i = rings.length - 1; i >= index; i--) {
        const r = rings[i], k = 235 / (30 + Math.max(0, p.y - r.y));
        const u = 160 + (r.x - p.x) * k, v = 133 + (r.z - p.z) * k;
        disc(c, i === index ? gold : mint, u, v, r.r * k, r.r * k, i === index ? 6 : 3);
      }
    }
    c.save(); c.translate(160, 133);
    if (climb) {
      box(c, white, -34, -6, 68, 10); box(c, white, -6, -21, 12, 46);
      box(c, red, -15, 17, 30, 6);
    } else {
      if (s.phase === "open" || s.phase === "canopy") canopy(c);
      else c.rotate(Math.atan2(s.v.x, -s.v.z));
      ooga(c, 0, 11, true);
    }
    c.restore();
    strip(c, Math.round(p.y) + " m", score + " PTS");
  };
  // The ascent plot compares lean to the next fuel ring. In orbit the ship
  // follows its real angular position and orientation around the planet.
  const orbit = (c, s, phase, gate, hits, cy) => {
    box(c, dark, 0, 0, 320, 240);
    for (let i = 1; i <= 40; i++) box(c, "#799aca", i * 59 % 320, i * i * 17 % 240, 2, 2);
    const ascent = phase === "ascent" || phase === "count" || phase === "ignite";
    const angle = Math.atan2(s.p.z, s.p.y - cy);
    const r = 71 + Math.min(25, Math.max(0, s.alt) / 20);
    const x = ascent ? 56 + 140 * s.psi : 160 + Math.sin(angle) * r;
    const y = ascent ? 192 - Math.min(76, s.alt) : 134 - Math.cos(angle) * r;
    const earthY = ascent ? 426 + s.alt : 134, radius = ascent ? 203 : 59;
    disc(c, mint, 160, earthY, radius + 3); disc(c, "#257dc3", 160, earthY, radius);
    if (ascent && gate) {
      const gx = 56 + 140 * gate.lean * Math.PI / 180, gy = y - (gate.alt - s.alt);
      disc(c, gold, gx, gy, gate.arc * 140 * Math.PI / 180, 11, 4);
    }
    c.save(); c.translate(x, y);
    if (s.chute === "open") canopy(c);
    else c.rotate(Math.atan2(s.up[2], s.up[1]));
    if (s.burning) { box(c, red, -5, 12, 10, 15); box(c, gold, -3, 12, 6, 10); }
    box(c, red, -11, 4, 22, 10); box(c, white, -6, -13, 12, 25);
    box(c, red, -4, -18, 8, 6); box(c, dark, -3, -9, 6, 6);
    c.restore();
    strip(c, Math.round(s.alt) + " m", hits + " RINGS");
  };
  const spot = { x: 0, y: 0, z: 0, ry: 0, rx: 0 };
  const mine = (c, s, layout, p, chamber, unitSpot, liveUnit) => {
    const room = layout.CHAMBERS[chamber], k = Math.min(284 / (room.x1 - room.x0), 181 / (room.z1 - room.z0));
    const x = 160 - k * (room.x1 + room.x0) / 2, y = 139 - k * (room.z1 + room.z0) / 2;
    box(c, "#31223b", 0, 0, 320, 240);
    box(c, "#724543", x + room.x0 * k, y + room.z0 * k, k * (room.x1 - room.x0), k * (room.z1 - room.z0));
    box(c, red, 0, 28, 320 * Math.min(1, s.heat[chamber]), 6);
    for (let kind = 0; kind < 3; kind++) {
      const items = kind === 0 ? s.power : kind === 1 ? s.cooler : s.unit;
      for (let i = 0; i < items.length; i++) {
        if (!items[i]) continue;
        const at = kind === 0 ? layout.POWER_AT[i] : kind === 1 ? layout.COOL_AT[i] : unitSpot(i, spot);
        if (at.z < room.z0 || at.z > room.z1) continue;
        const u = x + at.x * k, v = y + at.z * k;
        const color = kind === 0 ? gold : kind === 1 ? "#4bcaff" : s.dead[i] ? red : liveUnit(i) ? mint : "#948a9a";
        box(c, dark, u - 7, v - 6, 14, 12); box(c, color, u - 5, v - 4, 10, 4);
      }
    }
    ooga(c, x + p.x * k, y + p.z * k + 8, false);
    strip(c, room.name + " " + Math.round(s.heat[chamber] * 100) + "%", Math.round(s.hash) + " TH/s");
  };
  window.BL.arcadeStage = { hopper, drop, orbit, mine };
})();
