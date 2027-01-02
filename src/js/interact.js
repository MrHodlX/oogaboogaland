(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const { boundsOf } = BL.scene;
  const TAP_PX = 7;
  const TAP_MS = 420;
  const LONG_PRESS_MS = 320;
  const DOUBLE_MS = 380;
  const DOUBLE_PX = 24;
  const WHEEL_GAP_MS = 220;
  // How much faster a slow and a quick thumb turn the view of an Ooga driven by touch.
  const LOOK_SLOW = 1.5, LOOK_FAST = 2.4;
  // A thumb that looks by pushing like a stick (controls.js) turns the view as a steady swipe would: this many pixels a
  // second at full push, and less of them up and down.
  const PUSH_RATE = 500, PUSH_TILT = 0.65;
  const create = ({ canvas, renderer, camera, hooks = {}, preciseHover = false }) => {
    const targets = [];
    const weaponTargets = BL.weaponTargets.create(targets);
    const pointers = new Map();
    const ray = { ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: 0 };
    const hoverHit = { node: null, owner: null, distance: Infinity };
    const visibleHit = { node: null, owner: null, distance: Infinity };
    // Scratch for the per-frame hover path only: every consumer reads the
    // answer synchronously (tooltip hooks take primitives out of it). The
    // gesture path keeps its own pick result, which `gesture` retains.
    const hoverPick = { node: null, owner: null, t: 0 };
    const hoverPoint = { x: -1, y: -1 };
    const C = new Float32Array(3);
    const aimView = BL.math.mat4.create(), aimInverse = BL.math.mat4.create(), aimUp = { x: 0, y: 1, z: 0 };
    const aimCursors = new WeakMap();
    let hoverX = -1, hoverY = -1, hoverDirty = false, hovered = null;
    let hoverIgnored = null;
    let gesture = null;
    let pinchDist = 0;
    let zoomGesture = 0, wheelAt = -Infinity, wheelDirection = 0;
    let longPressTimer = 0;
    const lastTap = { at: -Infinity, node: null, owner: null, x: 0, y: 0 };
    // Every body part of one actor is the same target, so a poke hop cannot break a double
    // tap: a caveman by its cave, anything else (the Agent) by one shared owner object.
    const sameTarget = (hit) => hit ? hit.node === lastTap.node || hit.owner === lastTap.owner || (!!hit.owner.cave && !!lastTap.owner && hit.owner.cave === lastTap.owner.cave) : lastTap.node === null;
    const call = (name, a, b, c, d) => hooks[name] ? hooks[name](a, b, c, d) : undefined;
    const add = (node, owner, { radius = 0 } = {}) => {
      targets.push({ node, owner, radius, geometry: null, bounds: null });
      weaponTargets.register(node);
    };
    const remove = (node) => {
      const i = targets.findIndex((t) => t.node === node);
      if (i >= 0) targets.splice(i, 1);
      if (hovered === node) {
        hovered = null;
        call("onHover", null, { x: hoverX, y: hoverY });
        canvas.style.cursor = "grab";
      }
    };
    const nodeShown = (node) => {
      for (let n = node; n; n = n.parent) if (!n.visible || n.cameraHidden) return false;
      return true;
    };
    const worldScale = (m) => Math.sqrt(Math.max(
      m[0] * m[0] + m[1] * m[1] + m[2] * m[2],
      m[4] * m[4] + m[5] * m[5] + m[6] * m[6],
      m[8] * m[8] + m[9] * m[9] + m[10] * m[10]));
    const pickInto = (out, px, py, ignoreCave = null, currentView = false) => {
      if (currentView) {
        BL.math.mat4.lookAt(aimView, camera.position, camera.target, camera.up || aimUp);
        BL.math.mat4.rayFromView(ray, aimView, renderer.size.width, renderer.size.height, camera.fov, camera.position, px, py, camera.orthoMix, camera.orthoHeight);
      } else renderer.ray(px, py, camera, ray);
      let best = null, bestT = Infinity, bestPriority = -Infinity, precise = false;
      for (const t of targets) {
        const { node } = t;
        if (!node.geometry || !nodeShown(node) || ignoreCave && t.owner.cave === ignoreCave) continue;
        // A caveman swaps its head geometry, so key the bounds memo on the geometry, not the node.
        if (t.geometry !== node.geometry) {
          t.geometry = node.geometry;
          t.bounds = boundsOf(node.geometry);
        }
        const b = t.bounds;
        const m = node.world;
        BL.math.mat4.transformPoint(C, m, b.center[0], b.center[1], b.center[2]);
        const r = (t.radius || b.radius) * worldScale(m);
        const lx = C[0] - ray.ox, ly = C[1] - ray.oy, lz = C[2] - ray.oz;
        const tca = lx * ray.dx + ly * ray.dy + lz * ray.dz;
        if (tca < 0) continue;
        const d2 = lx * lx + ly * ly + lz * lz - tca * tca;
        if (d2 > r * r) continue;
        const thc = Math.sqrt(r * r - d2);
        // Authored controls may refine their broad sphere to the visible surface.
        const hitT = t.owner.pickRay ? t.owner.pickRay(ray) : tca - thc;
        if (!Number.isFinite(hitT) || t.owner.pickRay && hitT < 0) continue;
        // An overlapping high-priority pick sphere can win even when the die is visibly in front of it.
        if (t.owner.precisePick) precise = true;
        const priority = t.owner.priority || 0;
        if (priority > bestPriority || (priority === bestPriority && hitT < bestT)) {
          bestT = hitT;
          bestPriority = priority;
          best = t;
        }
      }
      if (!best) return null;
      const { kind, prop } = best.owner;
      if (preciseHover && (precise || kind === "pile" || kind === "prop"
        && (prop === "bush" || prop === "tree" || prop === "palm" || prop === "canopy"))) {
        // The pile and foliage have pick spheres that extend well past their edges.
        // Use the same mesh hit as hover so a tap reaches the visible target.
        if (!weaponTargets.ray(visibleHit, ray.ox, ray.oy, ray.oz, ray.dx, ray.dy, ray.dz,
            camera.far, ignoreCave, null, true)) return null;
        out.node = visibleHit.node;
        out.owner = visibleHit.owner;
        out.t = visibleHit.distance;
        return out;
      }
      out.node = best.node;
      out.owner = best.owner;
      out.t = bestT;
      return out;
    };
    const pick = (px, py, ignoreCave = null, currentView = false) => pickInto({}, px, py, ignoreCave, currentView);
    const acceptHover = owner => !hoverIgnored || owner.cave !== hoverIgnored;
    const pickHover = (px, py) => {
      if (!preciseHover) return pickInto(hoverPick, px, py, hoverIgnored);
      renderer.ray(px, py, camera, ray);
      return weaponTargets.ray(hoverHit, ray.ox, ray.oy, ray.oz, ray.dx, ray.dy, ray.dz,
        camera.far, null, acceptHover, true) ? hoverHit : null;
    };
    const aimPoint = (px, py, out, ignoreCave = null) => {
      // A one-off aim entry must use the current eye, not the renderer's
      // previous frame. Refine only the same target the pointer would select.
      const hit = pick(px, py, ignoreCave, true);
      if (!hit) return false;
      const node = hit.node, geometry = node.geometry, verts = geometry.verts;
      BL.math.mat4.invert(aimInverse, node.world);
      BL.math.mat4.transformPoint(C, aimInverse, ray.ox, ray.oy, ray.oz);
      const ox = C[0], oy = C[1], oz = C[2], m = aimInverse;
      // Leave the local direction unnormalized so t remains world distance,
      // including geometry with nonuniform scale.
      const dx = m[0] * ray.dx + m[4] * ray.dy + m[8] * ray.dz;
      const dy = m[1] * ray.dx + m[5] * ray.dy + m[9] * ray.dz;
      const dz = m[2] * ray.dx + m[6] * ray.dy + m[10] * ray.dz;
      let nearest = Infinity, cursor = null;
      if (geometry.compactGeometry) {
        cursor = aimCursors.get(geometry);
        if (!cursor) { cursor = BL.compactGeometry.createCursor(geometry); aimCursors.set(geometry, cursor); }
      }
      for (let index = 0; index < geometry.faces.length; index++) {
        const face = cursor ? BL.compactGeometry.readFace(geometry, index, cursor) : geometry.faces[index];
        const indices = face.i, a = indices[0] * 3;
        for (let i = 1; i + 1 < indices.length; i++) {
          const b = indices[i] * 3, c = indices[i + 1] * 3;
          const e1x = verts[b] - verts[a], e1y = verts[b + 1] - verts[a + 1], e1z = verts[b + 2] - verts[a + 2];
          const e2x = verts[c] - verts[a], e2y = verts[c + 1] - verts[a + 1], e2z = verts[c + 2] - verts[a + 2];
          const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
          const determinant = e1x * px + e1y * py + e1z * pz;
          if (Math.abs(determinant) < 1e-10) continue;
          const tx = ox - verts[a], ty = oy - verts[a + 1], tz = oz - verts[a + 2];
          const u = (tx * px + ty * py + tz * pz) / determinant;
          if (u < 0 || u > 1) continue;
          const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
          const v = (dx * qx + dy * qy + dz * qz) / determinant;
          if (v < 0 || u + v > 1) continue;
          const t = (e2x * qx + e2y * qy + e2z * qz) / determinant;
          if (t >= 0 && t < nearest) nearest = t;
        }
      }
      if (nearest < Infinity) {
        out.x = ray.ox + ray.dx * nearest;
        out.y = ray.oy + ray.dy * nearest;
        out.z = ray.oz + ray.dz * nearest;
      } else {
        // Generous hover spheres also select the gaps around an object. In
        // those gaps, focus that object's center instead of the wall behind it.
        const center = boundsOf(geometry).center;
        BL.math.mat4.transformPoint(C, node.world, center[0], center[1], center[2]);
        out.x = C[0]; out.y = C[1]; out.z = C[2];
      }
      return true;
    };
    const groundPoint = (px, py, planeY, out) => {
      renderer.ray(px, py, camera, ray);
      if (Math.abs(ray.dy) < 1e-5) return null;
      const t = (planeY - ray.oy) / ray.dy;
      if (t < 0) return null;
      out.x = ray.ox + ray.dx * t;
      out.y = planeY;
      out.z = ray.oz + ray.dz * t;
      return out;
    };
    // The two live pointers, without materialising the map's values.
    const PINCH = { d: 0, x: 0, y: 0 };
    const pinchSpan = (out) => {
      let ax = 0, ay = 0, n = 0;
      for (const q of pointers.values()) {
        if (n === 0) {
          ax = q.x;
          ay = q.y;
        } else if (n === 1) {
          out.d = Math.hypot(ax - q.x, ay - q.y);
          out.x = (ax + q.x) * 0.5; out.y = (ay + q.y) * 0.5;
        }
        n++;
      }
      return out;
    };
    const local = (e) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top, pointerType: e.pointerType };
    };
    const clearLongPress = () => {
      if (longPressTimer) {
        window.clearTimeout(longPressTimer);
        longPressTimer = 0;
      }
    };
    const startGrab = (hit, p) => {
      if (call("onGrabStart", hit, p) === false) return false;
      gesture.mode = "grab";
      gesture.hit = hit;
      canvas.style.cursor = "grabbing";
      return true;
    };
    // Turns the view by a finger's travel. While an Ooga is driven by touch it turns faster, the faster the finger goes
    // (`BL.interact.lookGain`, for the pilot's angles; a pointer moved on the ground keeps to the finger).
    // A drag that began on a button comes here too, from controls.js.
    let lookAt = 0;
    const orbitBy = (e, dx, dy) => {
      if (BL.controls.pushLook(e, dx, dy)) return;
      if (e.pointerType === "touch" && BL.controls.driving()) {
        const speed = Math.hypot(dx, dy) / Math.max(4, e.timeStamp - lookAt);
        BL.interact.lookGain = LOOK_SLOW + (LOOK_FAST - LOOK_SLOW) * BL.math.clamp((speed - 0.25) / 1.25, 0, 1);
        lookAt = e.timeStamp;
        BL.controls.markLook(e, dx, dy);
      }
      call("onOrbit", dx, dy);
      BL.interact.lookGain = 1;
    };
    const onPointerDown = (e) => {
      const tracked = pointers.get(e.pointerId);
      if (tracked && tracked.pointerType !== e.pointerType) return;
      const p = local(e);
      // A lost lift must never turn the next swipe into a pinch, even if the other thumb kept walking.
      if (e.pointerType === "touch") {
        clearTouches(e);
        const first = pointers.size ? null : BL.controls.unland(e);
        if (first) {
          pointers.set(first.pointerId, local(first));
          canvas.setPointerCapture(first.pointerId);
        } else if (!(gesture && gesture.mode === "pending" && gesture.start.pointerType === "touch"
          && BL.controls.pinchPair(e.timeStamp - gesture.at, p.x - gesture.start.x, p.y - gesture.start.y))
          && BL.controls.land(e, (up) => { if (up) tap(pick(p.x, p.y), p, up.timeStamp); })) return;
        if (pointers.size >= 2) return;
      }
      pointers.set(e.pointerId, p);
      if (document.pointerLockElement !== canvas) {
        // A cancelled or synthetic pointer may no longer exist in the browser.
        try { canvas.setPointerCapture(e.pointerId); } catch (err) { if (err.name !== "NotFoundError") throw err; }
      }
      if (pointers.size === 2) {
        clearLongPress();
        if (gesture && gesture.mode === "grab") {
          call("onGrabEnd", gesture.hit, p, null, true);
          canvas.style.cursor = "grab";
        }
        if (gesture && gesture.mode === "orbit") BL.controls.dropLook(gesture.pointerId);
        pinchSpan(PINCH);
        pinchDist = PINCH.d;
        zoomGesture++;
        gesture = { mode: "pinch" };
        return;
      }
      if (e.button !== 0 && e.pointerType === "mouse") return;
      const hit = pick(p.x, p.y);
      gesture = { mode: "pending", start: p, last: p, at: e.timeStamp, hit, pointerId: e.pointerId, moved: false };
      if (hit && hit.owner.grab) {
        if (e.pointerType === "mouse") startGrab(hit, p);
        else {
          longPressTimer = window.setTimeout(() => {
            longPressTimer = 0;
            if (gesture && gesture.mode === "pending" && !gesture.moved) startGrab(hit, gesture.last);
          }, LONG_PRESS_MS);
        }
      }
    };
    const onPointerMove = (e) => {
      const tracked = pointers.get(e.pointerId);
      if (tracked && tracked.pointerType !== e.pointerType) return;
      const p = local(e);
      if (e.pointerType === "mouse") {
        hoverX = p.x;
        hoverY = p.y;
        hoverDirty = true;
      }
      // Both mouse buttons = a walk that drags to turn: no tap on release, no grab in hand.
      // Pressed together they arrive as one move with no pointerdown, so the chord registers its own pointer.
      if (e.pointerType === "mouse" && (e.buttons & 3) === 3 && (!gesture || (gesture.pointerId === e.pointerId && gesture.mode !== "chord"))) {
        clearLongPress();
        if (gesture && gesture.mode === "grab") call("onGrabEnd", gesture.hit, p, null, true);
        pointers.set(e.pointerId, p);
        if (document.pointerLockElement !== canvas) canvas.setPointerCapture(e.pointerId);
        gesture = { mode: "chord", start: p, last: p, at: performance.now(), hit: null, pointerId: e.pointerId, moved: true };
        canvas.style.cursor = "grabbing";
        return;
      }
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, p);
      if (!gesture) return;
      if (gesture.mode === "pinch" && pointers.size === 2) {
        pinchSpan(PINCH);
        const d = PINCH.d || 1;
        call("onZoom", pinchDist / d, zoomGesture, PINCH.x, PINCH.y);
        pinchDist = d;
        return;
      }
      if (gesture.pointerId !== e.pointerId) return;
      let dx = p.x - gesture.last.x, dy = p.y - gesture.last.y;
      gesture.last = p;
      if (gesture.mode === "pending") {
        const far = Math.hypot(p.x - gesture.start.x, p.y - gesture.start.y) > TAP_PX;
        if (far) {
          gesture.moved = true;
          clearLongPress();
          gesture.mode = "orbit";
          // A thumb's first travel counts: what told a drag from a tap turns the view as well.
          if (e.pointerType === "touch") { lookAt = gesture.at; dx = p.x - gesture.start.x; dy = p.y - gesture.start.y; }
        }
      }
      if (gesture.mode === "orbit" || gesture.mode === "chord") {
        orbitBy(e, dx, dy);
        canvas.style.cursor = "grabbing";
      } else if (gesture.mode === "grab") {
        call("onGrabMove", gesture.hit, p);
      }
    };
    // Input timestamps keep a quick tap quick even when a frame delays its handlers.
    const tap = (hit, p, now) => {
      if (now - lastTap.at < DOUBLE_MS && sameTarget(hit) && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < DOUBLE_PX) {
        lastTap.at = -Infinity;
        lastTap.node = null;
        lastTap.owner = null;
        call("onDoubleTap", hit, p);
      } else {
        lastTap.at = now;
        lastTap.node = hit ? hit.node : null;
        lastTap.owner = hit ? hit.owner : null;
        lastTap.x = p.x;
        lastTap.y = p.y;
        call("onTap", hit, p);
      }
    };
    const finish = (id, p, cancelled, at) => {
      pointers.delete(id);
      clearLongPress();
      if (!gesture) return;
      if (gesture.mode === "pinch") {
        if (pointers.size < 2) gesture = null;
        return;
      }
      if (gesture.pointerId !== id) return;
      const g = gesture;
      gesture = null;
      if (g.mode === "orbit" && p.pointerType === "touch") BL.controls.dropLook(id);
      canvas.style.cursor = "grab";
      hoverDirty = true;
      if (g.mode === "grab") {
        const dropHit = cancelled ? null : pick(p.x, p.y);
        call("onGrabEnd", g.hit, p, dropHit && dropHit.node !== g.hit.node ? dropHit : null, cancelled);
      } else if (g.mode === "pending" && !cancelled && at - g.at < TAP_MS) {
        tap(g.hit, p, at);
      }
    };
    const endGesture = (e, cancelled) => {
      // A virtual mouse can share a finger's id. A late loss of capture can arrive after a normal lift.
      if (pointers.get(e.pointerId)?.pointerType !== e.pointerType) return;
      finish(e.pointerId, local(e), cancelled, e.timeStamp);
    };
    const onPointerUp = (e) => endGesture(e, false);
    const onPointerCancel = (e) => endGesture(e, true);
    // Cancel only touch input. A missing lift must not tap, drop a grabbed object or reset the double-tap clock.
    const clearTouches = (next = null) => {
      for (const [id, p] of pointers) if (p.pointerType === "touch" && (!next || BL.controls.staleTouch(canvas, id, next)))
        finish(id, p, true);
    };
    const onLostCapture = (e) => { if (e.pointerType === "touch") endGesture(e, true); };
    const onTouchesEnd = (e) => { if (!e.touches.length) clearTouches(); };
    const onInterrupt = () => clearTouches();
    const onHidden = () => { if (document.hidden) clearTouches(); };
    const listenTouchEnds = (method) => {
      canvas[method]("lostpointercapture", onLostCapture);
      window[method]("touchend", onTouchesEnd, { capture: true, passive: true });
      window[method]("touchcancel", onTouchesEnd, { capture: true, passive: true });
      window[method]("blur", onInterrupt);
      window[method]("pagehide", onInterrupt);
      document[method]("visibilitychange", onHidden);
    };
    const onPointerLeave = () => {
      hoverX = -1;
      hoverY = -1;
      hoverDirty = true;
    };
    const onWheel = (e) => {
      e.preventDefault();
      // With shift held a wheel scrolls sideways: its distance arrives as deltaX on most browsers, deltaY on some.
      // A sideways swipe without shift is not a wheel, and stays as inert as it was.
      const scroll = e.shiftKey ? e.deltaX || e.deltaY : e.deltaY;
      if (!scroll) return;
      const direction = Math.sign(scroll);
      // Momentum is part of the same scroll. A pause or reversal starts a
      // fresh gesture, so a long swipe can stop at a camera-mode boundary.
      if (e.timeStamp - wheelAt > WHEEL_GAP_MS || direction !== wheelDirection) zoomGesture++;
      wheelAt = e.timeStamp;
      wheelDirection = direction;
      // Keep a large swipe's distance instead of reducing every event to one
      // notch. The camera damps the resulting target distance independently.
      const delta = scroll * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.clientHeight : 1);
      const p = local(e);
      call("onZoom", Math.exp(Math.max(-1200, Math.min(1200, delta)) * 2.5e-3), zoomGesture, p.x, p.y);
    };
    const onContextMenu = (e) => e.preventDefault();
    let suspended = false;
    listenTouchEnds("addEventListener");
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerCancel);
    canvas.addEventListener("pointerleave", onPointerLeave);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("contextmenu", onContextMenu);
    const update = (dt = 0) => {
      const { pushX, pushY } = BL.controls.lookThumb;
      if (dt && (pushX || pushY)) call("onOrbit", pushX * PUSH_RATE * dt, pushY * PUSH_RATE * PUSH_TILT * dt);
      // A view change can hide our own name without any pointer movement.
      const ignored = call("hoverIgnore") || null;
      if (ignored !== hoverIgnored) { hoverIgnored = ignored; hoverDirty = true; }
      if (!hoverDirty) return;
      hoverDirty = false;
      const busy = gesture && gesture.mode !== "pending";
      const hit = !busy && hoverX >= 0 ? pickHover(hoverX, hoverY) : null;
      const node = hit ? hit.node : null;
      if (node !== hovered) {
        hovered = node;
        hoverPoint.x = hoverX; hoverPoint.y = hoverY;
        call("onHover", hit, hoverPoint);
        if (!busy) canvas.style.cursor = hit ? "pointer" : "grab";
      } else if (hit) {
        hoverPoint.x = hoverX; hoverPoint.y = hoverY;
        call("onHoverMove", hit, hoverPoint);
      }
    };
    const reset = (preserveZoom = false) => {
      clearLongPress();
      if (gesture && gesture.mode === "grab") call("onGrabEnd", gesture.hit, gesture.last, null, true);
      if (gesture && gesture.mode === "orbit") BL.controls.markLook();
      if (preserveZoom !== true || !gesture || gesture.mode !== "pinch") {
        gesture = null;
        for (const pointerId of pointers.keys()) if (canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId);
        pointers.clear();
        pinchDist = 0;
      }
      lastTap.at = -Infinity;
      lastTap.node = lastTap.owner = null;
      hoverX = hoverY = -1;
      hoverDirty = false;
      hoverIgnored = null;
      if (hovered) call("onHover", null, { x: -1, y: -1 });
      hovered = null;
      canvas.style.cursor = "grab";
    };
    const suspend = () => {
      if (suspended) return;
      suspended = true;
      reset();
      listenTouchEnds("removeEventListener");
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerCancel);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("contextmenu", onContextMenu);
    };
    const resume = () => {
      if (!suspended) return;
      suspended = false;
      listenTouchEnds("addEventListener");
      canvas.addEventListener("pointerdown", onPointerDown);
      canvas.addEventListener("pointermove", onPointerMove);
      canvas.addEventListener("pointerup", onPointerUp);
      canvas.addEventListener("pointercancel", onPointerCancel);
      canvas.addEventListener("pointerleave", onPointerLeave);
      canvas.addEventListener("wheel", onWheel, { passive: false });
      canvas.addEventListener("contextmenu", onContextMenu);
    };
    const dispose = () => { suspend(); targets.length = 0; };
    return {
      add, remove, orbitBy, pick, aimPoint, weaponTargets, groundPoint, update, reset, suspend, resume, dispose, get targetCount() {
        return suspended ? 0 : targets.length;
      },
      // A drag is still held, even if it has paused.
      get orbiting() {
        return !!gesture && (gesture.mode === "orbit" || gesture.mode === "chord");
      }
    };
  };
  BL.interact = { create, DOUBLE_MS, lookGain: 1 };
})();
