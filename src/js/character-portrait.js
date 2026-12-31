// One face camera, pose and lighting for the island and standalone Chat.
(() => {
  "use strict";
  const BL = window.BL, { iconRenderer: iconRendererMod } = BL;
  const { createNode, addChild, createCamera, boundsOf } = BL.scene;
  const ICON_PX = 48;
  // Frame only the root. Every visible part below it keeps the local pose
  // used by scene.updateLocal, including the separate turns of hand and tool.
  const copyPortraitNode = (source, excluded = null, framed = true) => {
    if (source.portraitHidden) return null;
    const copy = createNode({ geometry: source.geometry });
    if (!framed) {
      Object.assign(copy.position, source.position);
      Object.assign(copy.rotation, source.rotation);
      if (source.quaternion) copy.quaternion = source.quaternion.slice();
      if (source.poseOffset) copy.poseOffset = { ...source.poseOffset };
      copy.poseYaw = source.poseYaw;
      copy.poseLean = source.poseLean;
      copy.poseLeanY = source.poseLeanY;
      copy.poseTip = source.poseTip;
    }
    Object.assign(copy.scale, source.scale);
    copy.visible = source.visible;
    for (const child of source.children) if (child.visible && !child.portraitHidden && !excluded?.has(child)) addChild(copy, copyPortraitNode(child, excluded, false));
    return copy;
  };
  // A shell's face is its body. Start with the standing template so a seat, a
  // blink or a weapon in the player's hands can't change the silhouette.
  const bodyIcons = new WeakMap();
  const renderShellIcon = (canvas, template, px, unlit, pose) => {
    let icons = bodyIcons.get(template);
    if (!icons) bodyIcons.set(template, icons = {});
    const key = unlit ? "unlit" : "lit";
    if (!icons[key]) {
      const copies = new Map(), body = BL.models.cloneArticulated(template.root, copies), p = template.parts;
      for (const part of [p.club, p.gun, p.snack, p.dog]) if (part) copies.get(part).visible = false;
      // In the reference portrait the arms hang straight down, the open
      // gloves reaching just below the shoes. The older body has no gloves.
      const gloves = p.fingersR?.skins?.open && p.fingersL?.skins?.open;
      const armWidth = pose.width;
      for (const arm of [p.armR, p.armL]) {
        const shoulder = copies.get(arm);
        shoulder.rotation.x = shoulder.rotation.z = 0;
        if (gloves) {
          shoulder.position.x *= pose.spread;
          shoulder.position.y *= pose.drop;
          shoulder.position.z = 0;
          shoulder.scale.x *= armWidth;
          shoulder.scale.z *= armWidth;
        }
      }
      for (const fore of [p.forearmR, p.forearmL]) if (fore) copies.get(fore).rotation.x = 0;
      // Cancel the inherited arm scale at the wrists to keep the gloves full size.
      if (gloves) for (const hand of [p.fingersR, p.fingersL]) {
        const glove = copies.get(hand);
        glove.geometry = hand.skins.open;
        glove.scale.x /= armWidth;
        glove.scale.z /= armWidth;
      }
      // Fit the projected silhouette inside the round badges, including the
      // off-centre leaf and both gloves. The camera looks straight down -Z.
      const camera = createCamera({ fov: 18 }), point = new Float32Array(3);
      const top = body.position.y + p.head.position.y + boundsOf(template.headOpen).max[1];
      camera.position.y = camera.target.y = top * pose.center;
      const slope = 0.95 * Math.tan(camera.fov / 2);
      let distance = 0;
      BL.scene.updateWorld(body, null);
      BL.scene.traverseVisible(body, node => {
        if (!node.geometry) return;
        // Lift the shadows so the face and leaf read at 34 px on the dark rail.
        if (!unlit) node.highlight = pose.light;
        const v = node.geometry.verts;
        for (let i = 0; i < v.length; i += 3) {
          BL.math.mat4.transformPoint(point, node.world, v[i], v[i + 1], v[i + 2]);
          distance = Math.max(distance, point[2] + Math.hypot(point[0], point[1] - camera.target.y) / slope);
        }
      });
      camera.position.z = distance;
      const icon = document.createElement("canvas");
      const renderer = iconRendererMod.createRenderer(icon, { width: 192, height: 192, unlit });
      renderer.render(body, camera);
      renderer.dispose();
      icons[key] = icon;
    }
    const size = Math.round(px * Math.min(window.devicePixelRatio || 1, 2));
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(icons[key], 0, 0, size, size);
  };
  const renderFaceIcon = (canvas, cave, gorilla = null, px = ICON_PX, unlit = false, frame = null) => {
    // A score or a seat may still hold the previous rig until the next
    // simulation step. Never draw its custom head or crop over a local hide.
    const current = !gorilla && BL.characters?.get(cave.traits.name);
    if (current && !!current.filtered !== !!cave.traits.filtered) {
      cave = BL.models.caveman((BL.contributors || BL.characters).traitsFor(current.handle));
      frame = null;
    }
    if (!gorilla && !cave.traits.filtered) {
      const pose = cave.traits.shell?.portrait || (!cave.traits.baked && BL.characterFits.get(cave.traits.name?.toLowerCase())?.crown?.portrait);
      if (pose) return renderShellIcon(canvas, cave.template || cave, px, unlit, pose);
    }
    const renderer = iconRendererMod.createRenderer(canvas, { width: px, height: px, transparent: true, unlit });
    const source = gorilla ? gorilla.visualHead || gorilla.parts.head : cave.parts.head, geometry = gorilla ? source.geometry : cave.portraitHead;
    const root = createNode(), head = copyPortraitNode(source);
    head.geometry = geometry;
    // A character can supply two opposite corners in head space. Fit the
    // button to those corners while still drawing the complete portrait.
    const box = frame?.verts.length === 6 ? boundsOf(frame) : null;
    const bounds = box && box.radius > 0 ? box : boundsOf(geometry);
    const fit = (!gorilla && cave.traits.gasMask ? 0.68 : 0.78) / Math.max(bounds.radius, 0.05);
    head.scale.x = head.scale.y = head.scale.z = fit;
    head.position.x = -bounds.center[0] * fit;
    head.position.y = -bounds.center[1] * fit;
    head.position.z = -bounds.center[2] * fit;
    addChild(root, head);
    const camera = createCamera({ fov: 28, near: 0.1, far: 20 });
    // Caveman faces are built on +Z. Keep the portrait square to that plane so
    // the mode button reads as a face instead of another angled item icon.
    camera.position.x = camera.position.y = 0;
    camera.position.z = 2.7;
    camera.target.x = camera.target.y = camera.target.z = 0;
    renderer.render(root, camera);
    renderer.dispose();
  };
  BL.characterPortrait = { copyPortraitNode, renderFaceIcon };
})();
