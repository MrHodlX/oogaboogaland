// A local viewfinder over the game. The only pixels copied here are a single
// candidate frame. Guides, device mattes and controls are document elements.
(() => {
  "use strict";
  const BL = window.BL;
  const create = (leave, home, place) => {
    const node = (tag, cls, text = "") => {
      const el = document.createElement(tag);
      el.className = cls; el.textContent = text;
      return el;
    };
    const button = (text, click) => {
      const el = node("button","foot-button",text);
      el.onclick = click;
      return el;
    };
    const dialog = node("dialog","bc-editor"), frame = node("div","bc-frame"), picture = node("canvas","bc-picture");
    dialog.setAttribute("aria-label","Broadcast camera");
    const stage = node("div","bc-stage"), guide = node("div","bc-guide"), line = node("div","bc-line"), tools = node("div","bc-tools");
    const badge = node("strong","bc-badge"), info = node("span","bc-info");
    const done = button("Done",leave), reset = button("My View",home);
    reset.setAttribute("aria-label","Return to My View");
    done.classList.add("foot-primary");
    const device = node("select","bc-select"), fit = button("Preview fit",() => { fitting = !fitting; layout(); });
    device.setAttribute("aria-label","Crop guide or preview device");
    for (const label of ["Full feed","Phone portrait","Phone landscape","Desktop"]) device.add(new Option(label));
    const hint = node("span","bc-hint","");
    const aspect = [0,9/19.5,19.5/9,16/10];
    let fitting = false, ratio = 1;
    const layout = () => {
      const i = device.selectedIndex, sample = aspect[i] || ratio, box = fitting ? sample : ratio;
      dialog.classList.toggle("bc-fit",fitting);
      dialog.classList.toggle("bc-framing",fitting || !!i);
      guide.hidden = fitting || !i;
      guide.style.width = Math.min(100,100*sample/ratio)+"%";
      guide.style.height = Math.min(100,100*ratio/sample)+"%";
      fit.textContent = fitting ? "Show guides" : "Preview fit";
      fit.setAttribute("aria-pressed",String(fitting));
      hint.textContent = fitting ? "Viewer fit · full outgoing frame" : i ? "Crop guide only · viewers see the full frame" :
        (matchMedia("(pointer: coarse)").matches ? "Drag to aim" : "WASD fly · Q/E height · drag or arrows aim · +/− zoom") + " · it stays where you leave it";
      // The stage keeps the source aspect as the status and controls wrap around it.
      frame.style.setProperty("--bc-ratio",String(box));
    };
    device.onchange = layout;
    const pad = node("div","bc-pad"), held = new Map(), keys = new Set(), blocked = new Set(), axes = new Float32Array(6);
    const codes = ["KeyA","KeyD","KeyS","KeyW","KeyQ","KeyE","ArrowLeft","ArrowRight","ArrowDown","ArrowUp","Minus","Equal"];
    for (const [i,label] of ["Left","Right","Back","Fwd","Down","Up","Pan −","Pan +","Tilt −","Tilt +","−","+"] .entries()) {
      if (i>=6 && i<10) continue;
      const b = button(label, null);
      b.onpointerdown = e => { b.setPointerCapture(e.pointerId); held.set(e.pointerId,i); };
      b.onlostpointercapture = b.onpointercancel = b.onpointerup = e => held.delete(e.pointerId);
      pad.append(b);
    }
    let id = null, x, y, travel, dx = 0, dy = 0, dragged = false, lastPad = 0;
    picture.onpointerdown = e => {
      if (id !== null || fitting) return;
      picture.setPointerCapture(id=e.pointerId); x=e.clientX; y=e.clientY; dragged=false; travel=0;
    };
    picture.onpointermove = e => {
      if (id !== e.pointerId) return;
      dx += e.clientX-x; dy += y-e.clientY;
      travel+=Math.hypot(e.clientX-x,e.clientY-y);
      if (travel>3) dragged=true;
      x=e.clientX; y=e.clientY;
    };
    picture.onpointerup = e => {
      if (id !== e.pointerId) return;
      id = null;
      if (!dragged) {
        const r = picture.getBoundingClientRect();
        place((x-r.left)/r.width*2-1,1-(y-r.top)/r.height*2,ratio);
      }
    };
    picture.onpointercancel = picture.onlostpointercapture = e => { if (id === e.pointerId) id=null; };
    const key = e => {
      if (blocked.has(e.code)) {
        if (e.type==="keyup" || !e.repeat) blocked.delete(e.code);
        if (e.type==="keyup" || e.repeat) { e.stopImmediatePropagation(); e.preventDefault(); return; }
      }
      if (e.type==="keyup") keys.delete(e.code);
      if (!dialog.open || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key==="Escape") { if (e.type==="keydown") leave(); }
      else if (e.key==="Tab" || e.key==="Enter" || e.target.tagName==="SELECT" && e.key.startsWith("Arrow")) return;
      else if (e.type==="keydown") keys.add(e.code);
      e.stopImmediatePropagation(); e.preventDefault();
    };
    const clear = () => {
      for (const code of keys) blocked.add(code);
      keys.clear(); held.clear(); id=null; dx=dy=0; axes.fill(0);
      BL.controls.resetAll(); BL.gamepad.requireNeutral();
    };
    const stick = BL.gamepad.cameraStick;
    const addButton = i => { axes[i>>1] += i%2 ? 1 : -1; };
    const read = () => {
      const g = BL.gamepad.state, b = BL.gamepad.BUTTON, bits = g.physical, fresh = bits & ~lastPad;
      lastPad = bits;
      if (fresh & (b.a|b.b)) { leave(); return; }
      axes[0]=stick(g.rawLx); axes[1]=-stick(g.rawLy);
      axes[2]=!!(bits&b.rb)-!!(bits&b.lb);
      axes[3]=stick(g.rawRx)+dx/12; axes[4]=-stick(g.rawRy)+dy/12;
      axes[5]=!!(bits&b.rt)-!!(bits&b.lt);
      dx=dy=0;
      for (let i=0;i<12;i++) if (keys.has(codes[i])) axes[i>>1] += i%2 ? 1 : -1;
      held.forEach(addButton);
      for (let i=0;i<6;i++) axes[i]=Math.min(1,Math.max(-1,axes[i]));
    };
    line.append(badge,info);
    tools.append(device,fit,reset,done);
    frame.append(picture,guide);
    stage.append(frame);
    dialog.append(line,stage,hint,pad,tools);
    document.body.append(dialog);
    dialog.oncancel = e => { e.preventDefault(); leave(); };
    window.addEventListener("keydown",key,true);
    window.addEventListener("keyup",key,true);
    const ctx = picture.getContext("2d",{alpha:false});
    let oldRange, oldIssue;
    const show = manual => {
      clear(); fitting=false; device.selectedIndex=0;
      oldRange=oldIssue=null;
      badge.textContent=manual ? "● ON AIR" : "Not on air";
      badge.classList.toggle("bc-air",manual);
      lastPad=BL.gamepad.state.physical;
      dialog.showModal(); dialog.focus(); layout(); window.addEventListener("resize",layout);
      window.addEventListener("blur",clear);
      document.addEventListener("visibilitychange",clear);
    };
    const hide = () => {
      if (!dialog.open) return;
      clear(); dialog.close(); picture.width=picture.height=1;
      window.removeEventListener("resize",layout); window.removeEventListener("blur",clear);
      document.removeEventListener("visibilitychange",clear);
    };
    const draw = (frame,source) => {
      if (picture.width!==source.width || picture.height!==source.height) {
        picture.width=source.width; picture.height=source.height;
        ratio=picture.width/picture.height; layout();
      }
      ctx.drawImage(frame,0,0,picture.width,picture.height);
    };
    const status = (r,issue) => {
      const n=Math.round(r);
      if (n===oldRange && issue===oldIssue) return;
      oldRange=n; oldIssue=issue;
      info.textContent=issue || n+" m from you";
      info.classList.toggle("bc-warn",!!issue);
    };
    return { show,hide,draw,status,read,axes,dispose() {
      hide(); dialog.remove(); window.removeEventListener("keydown",key,true); window.removeEventListener("keyup",key,true);
    }};
  };
  BL.broadcastControls={ create };
})();
