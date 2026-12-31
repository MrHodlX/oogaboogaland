// Host only. One drone: fly it, and it hovers wherever it is left. Before the broadcast it flies a private
// candidate that never aliases the published lens; on air it flies the published lens itself. The local
// game is always drawn last, restoring the renderer's picking matrices.
(() => {
  "use strict";
  const BL=window.BL, F=BL.broadcastFlight, shot=F.create(), draft=F.create();
  const host={x:0,y:0,z:0}, probe={x:0,y:0,z:0}, start={x:0,y:0,z:0};
  let scene=null, owner=null, editor=null, editing=false, manual=false, fixed=false, returning=false;
  let live=false, fade=0, blocked=0, notify=null, reason="", available=false;
  const mode=()=> BL.gameplayCapture.held ? "Connecting" : returning ? "Returning to My View" : editing ? "Flying the drone" : fixed ? "Drone" : "My View";
  let badge=null;
  const update=()=>{
    if (live && !badge) {
      badge=document.createElement("button");
      badge.type="button"; badge.className="bc-live";
      badge.title="Open Go Live controls";
      badge.onclick=()=>BL.sheet.selectTab("cloud",true);
      document.body.append(badge);
    }
    if (badge) {
      if (!live) { badge.remove(); badge=null; }
      else {
        badge.hidden=editing;
        badge.textContent="● LIVE · "+mode();
      }
    }
    notify?.();
  };
  const release=()=>{
    if (editing) editor.hide();
    editing=manual=false;
    BL.broadcastGear.release();
  };
  const reset=()=>{
    release();
    fixed=returning=false; owner=null; fade=0; shot.reset();
    update();
  };
  const leaveScene=()=>{
    reset(); BL.broadcastGear.stop(); scene=null; available=false; reason="";
    if (editor) { editor.dispose(); editor=null; }
    update();
  };
  const stop=()=>{ live=false; leaveScene(); };
  const home=()=>{
    release();
    if (live && fixed) { returning=true; shot.reset(); update(); BL.sheet.closePanel("cloud"); }
    else reset();
  };
  // Done, Escape, A and B all leave the drone where it is.
  const leave=()=>{
    if (!editing) return;
    if (!manual) F.read(shot.camera,draft.camera);
    fixed=true; returning=false; fade=0; shot.reset(); release(); update();
    if (live) BL.sheet.closePanel("cloud");
  };
  const cancel=()=>{
    release();
    if (!fixed) owner=null;
    update();
  };
  // Traverse the same finite public volume for a tap, a joystick step or
  // the path from a player's shoulder to the initial preview.
  const clear=(a,b)=>{
    if (Math.max(Math.abs(b.x),Math.abs(b.y),Math.abs(b.z))>BL.broadcastWire.MAX_POSITION) return false;
    const space=scene.broadcast, n=Math.max(1,Math.ceil(F.distance(a,b)/.18));
    if (!Number.isFinite(n) || n>650) return false;
    if (n===1) return space.clear(a,b);
    Object.assign(start,a);
    for(let i=1;i<=n;i++){
      probe.x=a.x+(b.x-a.x)*i/n; probe.y=a.y+(b.y-a.y)*i/n; probe.z=a.z+(b.z-a.z)*i/n;
      if(!space.clear(start,probe)) return false;
      Object.assign(start,probe);
    }
    return true;
  };
  const point={x:0,y:0,z:0};
  const place=(u,v,ratio)=>{
    if (!editing || manual || !available) return;
    const c=draft.camera,p=c.position,k=Math.tan(c.fov/2),s=Math.sin(c.yaw),t=Math.cos(c.yaw);
    const f=Math.cos(c.pitch)-v*k*Math.sin(c.pitch);
    point.x=p.x+3*(s*f+u*ratio*k*t); point.z=p.z+3*(-t*f+u*ratio*k*s);
    point.y=p.y+3*(Math.sin(c.pitch)+v*k*Math.cos(c.pitch));
    if (clear(p,point)) { Object.assign(p,point); draft.reset(); F.aim(c); }
    else blocked=.7;
  };
  const begin=()=>{
    if (editing || returning || !available) return;
    const player=scene.debug.pilot.player;
    Object.assign(host,player.root.position); host.y-=player.baseY;
    const flight=live ? shot : draft, c=flight.camera;
    if (fixed) F.read(c,shot.camera);
    else {
      F.read(c,scene.camera);
      Object.assign(point,host); point.y+=1.65;
      if (!clear(point,point)) { reason="Move to a public area to fly the drone."; update(); return; }
      if (!clear(point,c.position)) {
        Object.assign(c.position,point); c.pitch=0; F.aim(c);
      }
    }
    reason=""; flight.reset(); blocked=0; owner=scene.debug.pilot.player;
    editor ||= BL.broadcastControls.create(leave,home,place);
    if (document.pointerLockElement) document.exitPointerLock();
    editing=true; manual=live;
    if (manual) fixed=true;
    scene.input.reset();
    editor.show(manual); update();
  };
  const draw=(camera,renderer,rigs,source)=>{
    // Never render or copy a view through the back of the island shell.
    const cover=scene.broadcast.cover?.(camera,source.width,source.height);
    if (cover) return cover;
    // Judge this detached eye independently. The director settles the local
    // camera again before drawing the host’s own view.
    scene.debug.pilot.syncHeadVisibility(owner,camera);
    return renderer.render(scene.root,camera,scene.renderOpts,rigs) && source;
  };
  const step=(active,source,renderer,rigs,elapsed,capture)=>{
    if (scene && scene!==active && (editing || fixed)) return false;
    scene=active;
    const player=scene.debug?.pilot?.player;
    // Only the original public pose scopes carry camera gear on the wire.
    if (live && (scene.id==="hub" || scene.id==="dsb" || scene.id==="poker")) BL.broadcastGear.track(scene);
    // An entrance can start moving the camera before the zone name changes.
    // Cut to the approved player view before drawing another detached frame.
    const exterior=!!scene.broadcast?.ready();
    if (live && fixed && !exterior) {
      if (document.hidden) return false;
      reset();
    }
    const ok=exterior && !!player && renderer.kind!=="canvas2d" && source.width/source.height<5;
    if (ok!==available) { available=ok; reason=ok?"":"The drone needs a public outdoor Ooga view."; update(); }
    if (!fixed && !editing) { fade=Math.max(0,fade-elapsed/F.FADE); return true; }
    if (!ok || player!==owner) return false;
    Object.assign(host,player.root.position); host.y-=player.baseY;
    if (fixed && !shot.valid(clear)) return false;
    const dt=Math.min(.05,elapsed);
    if (manual && document.hidden) shot.reset();
    if (editing && !document.hidden) editor.read(); // A gamepad action can close the editor.
    if (editing && !document.hidden) {
      const flight=manual ? shot : draft;
      if (!flight.valid(clear)) { if (manual) return false; cancel(); }
      else {
        // A refused move leaves the lens at the public position validated above.
        if (!flight.fly(dt,clear,editor.axes)) blocked=.6;
        blocked=Math.max(0,blocked-dt);
        const c=flight.camera;
        editor.status(F.distance(host,c.position),blocked?"Outside the public camera area":"");
        if (manual) BL.broadcastGear.pose(player,editor.axes,c.position,dt);
      }
    }
    if (returning) {
      const done=shot.follow(dt,clear,scene.camera);
      fade=shot.fade;
      if (done) { fixed=returning=false; owner=null; update(); }
    }
    const due=capture?.due();
    if (fixed && (due || manual && !document.hidden)) {
      const frame=draw(shot.camera,renderer,rigs,source);
      if (!frame) return false;
      if (due) capture.draw(frame,fade,null,source);
      if (manual && !document.hidden) editor.draw(frame,source);
    }
    if (editing && !manual) {
      const frame=draw(draft.camera,renderer,rigs,source);
      if (!frame) return false;
      editor.draw(frame,source);
    }
    return true;
  };
  // The same two shots in setup and the host panel. While the peer connects,
  // don't open a private flight that could become a live shot mid-edit.
  const menu=(make,button,setup=false)=>{
    const title=make("strong","","Fly the drone"), status=make("span","bc-note");
    const back=button("bc-option",make("strong","","My View")), fly=button("bc-option",title);
    back.prepend(BL.nativeIcons.svg("eye"));
    fly.prepend(BL.nativeIcons.svg("drone"));
    const box=make("div","bc-picker",back,fly,status);
    if (setup) box.prepend(make("strong","bc-label","Stream camera"));
    box.setAttribute("role","group");
    box.setAttribute("aria-label","Stream camera");
    status.setAttribute("role","status");
    back.setAttribute("aria-label","My View");
    fly.setAttribute("aria-haspopup","dialog");
    let pending=false;
    const paint=()=>{
      const drone=editing || fixed, connecting=pending && !live;
      title.textContent=drone?"Drone view":"Fly the drone";
      fly.setAttribute("aria-label",title.textContent);
      back.setAttribute("aria-description",returning?"Returning…":drone && live?"Return to player":"Follows you");
      fly.setAttribute("aria-description",!available?"Unavailable":connecting?"Connecting…":
        live ? (drone?"Adjust on air":"Live to viewers") : (drone?"Adjust shot":"Private preview"));
      status.textContent=BL.gameplayCapture.held?"Waiting for the room to connect.":reason || (!available?"The drone needs a public outdoor Ooga view.":
        drone && !returning?"Switching tabs keeps the drone live. Entering another zone switches to My View.":"");
      back.setAttribute("aria-pressed",String(!drone));
      fly.setAttribute("aria-pressed",String(drone));
      back.disabled=returning;
      fly.disabled=!available || returning || connecting;
    };
    fly.onclick=begin; back.onclick=()=>{ if (fixed || editing) home(); };
    return {box,show(on,connecting=false){
      box.hidden=!on;
      pending=connecting;
      if(on) { notify=paint; update(); }
      else if(notify===paint) notify=null;
    }};
  };
  BL.broadcastCamera={step,stop,leaveScene,menu,reset,home,refresh:update,
    publish(){ live=true; update(); },
    get hovering(){return live && fixed && !returning;},
    get available(){return available;}, get controlling(){return editing;}, get detached(){return fixed;}, get fade(){return fade;},
    get active(){return live;}, get lens(){return fixed?shot.camera:null;},
    get actions(){return manual?editor.axes:null;}
  };
})();
