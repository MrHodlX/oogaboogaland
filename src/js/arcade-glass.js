// A real screen in the room. The normal depth test puts the player, hands, joystick,
// onlookers and cabinet lip in front of the picture, including on an oblique approach.
// A bounded pool follows the closest occupied machines that face this visitor.
(() => {
  "use strict";
  const BL = window.BL, limit = BL.arcadeProgram.displays;
  const { addChild, removeChild, createNode } = BL.scene;
  const slots = [], choices = new Array(limit).fill(null);
  const packet = { t: "glass", runs: [] };
  let next = 0, used = 0;

  const create = () => {
    const canvas = document.createElement("canvas"), decoder = new Image();
    canvas.width = 384; canvas.height = 288;
    const ctx = canvas.getContext("2d", { alpha: false }), w = BL.arcadeModels.SCREEN.w, h = BL.arcadeModels.SCREEN.h;
    const surface = { canvas, version: 0, rect: [-w / 2, -h / 2, w, h], pixelScreen: true };
    const geometry = { verts: [-w/2,-h/2,0, w/2,-h/2,0, w/2,h/2,0, -w/2,h/2,0],
      faces: [{ i: [0,1,2,3], color: [255,255,255], emissive: 1 }], lines: [], castShadow: false, imageSurface: surface };
    const node = createNode({ position: { x: 0, y: 0, z: 0.018 }, geometry, visible: false, sightHidden: true });
    const channel = { node, decoder, mount: null, exhibit: null, run: 0, player: 0, pending: 0, last: 0 };
    decoder.onerror = () => { channel.pending = 0; };
    decoder.onload = () => {
      const run = channel.pending;
      channel.pending = 0;
      if (!run || run !== channel.run) return;
      const scale = Math.min(canvas.width / decoder.width, canvas.height / decoder.height);
      const width = Math.round(decoder.width * scale), height = Math.round(decoder.height * scale);
      ctx.fillStyle = "#070c1c"; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingEnabled = decoder.width > canvas.width;
      ctx.drawImage(decoder, (canvas.width - width) >> 1, (canvas.height - height) >> 1, width, height);
      surface.version++;
      node.visible = true;
      channel.last = performance.now();
    };
    return channel;
  };
  const drop = c => {
    c.exhibit?.release();
    if (c.exhibit) c.exhibit.player = 0;
    c.exhibit = null;
    if (c.node.parent) removeChild(c.node.parent, c.node);
    c.mount = null;
    c.run = c.player = c.last = 0;
    c.node.visible = false;
  };
  const clear = link => {
    if (packet.runs.length) {
      packet.runs.length = 0;
      if (link?.state === "live") link.send(packet);
    }
    for (let i = 0; i < slots.length; i++) drop(slots[i]);
    slots.length = 0; choices.fill(null);
    next = used = 0;
  };
  const picture = (id, m) => {
    for (let i = 0; i < slots.length; i++) {
      const c = slots[i];
      if (c.player !== id || c.run !== m.run || c.pending) continue;
      if (c.exhibit) {
        if (BL.arcadeProgram.validPieces(m.pieces) && c.exhibit.present(m.pieces)) c.last = performance.now();
        continue;
      }
      if (m.t !== "picture") continue;
      c.pending = m.run;
      c.decoder.src = "data:image/jpeg;base64," + m.data;
    }
  };
  const near = active => {
    const yard = active.arcadeYard;
    if (!yard || !BL.net.cabinetSeats.size) return false;
    const p = active.camera.position, s = yard[0].slot;
    return Math.abs(p.y - s.y) < 10 && Math.hypot(p.x - s.x, p.z - s.z) < 18;
  };
  const scan = (entries, list, camera, exterior) => {
    if (!entries) return;
    const p = camera.position, dx = camera.target.x - p.x, dz = camera.target.z - p.z;
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i], at = exterior ? e.slot : e.at;
      if (!at) continue;
      const x = at.x - p.x, z = at.z - p.z, d = x*x + z*z;
      if (d > 225 || Math.abs((at.y || 0) + 1.5 - p.y) > 4 || x*dx + z*dz < -0.1) continue;
      if (!exterior && !e.exhibit && x * Math.sin(at.turn) + z * Math.cos(at.turn) > 0.25) continue;
      const seat = e.seat && BL.net.cabinetSeats.get(e.seat);
      if (e.seat && !seat) continue;
      for (let j = 0; j < list.length; j++) {
        const s = list[j];
        if (s.id === BL.net.state.me?.id) continue;
        if (s.game !== e.game || (seat ? seat.player !== s.id : s.slot !== e.index)) continue;
        let k = used;
        while (k && choices[k - 1].distance > d) k--;
        if (k >= limit) break;
        if (used < limit) used++;
        for (let l = used - 1; l > k; l--) choices[l] = choices[l - 1];
        e.show = s; e.distance = d; choices[k] = e;
        break;
      }
    }
  };
  const update = (active, list, link, now) => {
    if (now < next) return;
    next = now + 300;
    used = 0;
    if (list.length) {
      scan(active.arcadeDisplays, list, active.camera, false);
      scan(active.arcadeYard, list, active.camera, true);
    }
    let changed = false;
    for (let i = 0; i < slots.length; i++) {
      const c = slots[i];
      if (!c.mount) continue;
      let keep = false;
      for (let j = 0; j < used; j++) {
        const e = choices[j];
        if (!e) continue;
        if ((e.exhibit || e.screen) === c.mount && e.show.run === c.run && e.show.id === c.player) { keep = true; choices[j] = null; break; }
      }
      if (!keep) { drop(c); changed = true; }
      else if (now - c.last > 2500) { c.node.visible = false; c.exhibit?.release(); }
    }
    for (let i = 0; i < used; i++) {
      const e = choices[i];
      if (!e) continue;
      let k = 0;
      while (k < slots.length && slots[k].mount) k++;
      if (k === slots.length) slots.push(create());
      const c = slots[k];
      c.run = e.show.run; c.player = e.show.id; c.mount = e.exhibit || e.screen;
      c.exhibit = e.exhibit || null;
      if (c.exhibit) c.exhibit.player = c.player;
      else addChild(c.mount, c.node);
      choices[i] = null; changed = true;
    }
    if (changed) {
      packet.runs.length = 0;
      for (let i = 0; i < slots.length; i++) if (slots[i].run) packet.runs.push(slots[i].run);
      link.send(packet);
    }
  };
  BL.arcadeGlass = { near, update, clear, picture };
})();
