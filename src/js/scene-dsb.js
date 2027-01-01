// Approved DSB exterior with reusable, separately lit building interiors.
(() => {
  "use strict";
  const BL=window.BL, S=BL.scene, daylight=BL.daylight;
  const params=new URLSearchParams(location.search), DEBUG=params.has("debug"), LATITUDE=37;
  // Native room viewpoints for the local, disconnected Studio walkthrough.
  const studioTour=params.get("net")==="0"&&params.get("view")?.startsWith("studio-");
  let navigationViews = null;
  let interiorView = null, interiorFocused = false;
  const OVERVIEW={yaw:-0.08,pitch:1.22,dist:207,target:{x:-2,y:10,z:-1}};
  const reduced=matchMedia("(prefers-reduced-motion: reduce)");
  const VIEW_NAMES={overview:"Overview",portara:"Portara","evening-gate":"Portara sunset",fishers:"Fishing berth",panigyri:"Harbor festival","sea-rose":"Sea rose trail","coastal-chora":"Chora","coastal-harbor":"Harbor","sea-watch":"Sea watch","coastal-beach":"Apollo's Cove","coastal-ruins":"Aegean ruins","coastal-trail":"Sacred Way","olympus-slide":"Olympus Slide","water-falls":"Waterfalls","water-pool":"Pool","vac-windmills":"Windmills","vac-lower":"Lower town","vac-central":"Central town","vac-upper":"Upper town"};
  const JETPACK_HUD_STATE={owned:false,equipped:false,fuel:1,blocked:false};
  // Same mutable sampling surface as the hub; geography and camera stay fixed.
  const renderOpts={
    clear:new Float32Array(3),horizon:new Float32Array(3),zenith:new Float32Array(3),sky:new Float32Array(3),ground:new Float32Array(3),sun:new Float32Array(3),direct:new Float32Array(3),
    light:{x:0,y:1,z:0},sunDirection:{x:0,y:1,z:0},moon:{x:0,y:1,z:0},celestialPole:{x:0,y:1,z:0},starMatrix:new Float32Array(9),
    shadowCenter:{x:0,y:10,z:0},shadowExtent:110,fogNear:250,fogFar:600,lights:new Float32Array(BL.glRenderer.POINT_LIGHT_CAPACITY*8),lightCount:0,time:0
  };
  renderOpts.fog=renderOpts.horizon;
  // Four path lamps. Keep within even the lowest light tier.
  const LAMP_SPOTS=[[-49,-45],[-63,36],[20,63],[64,49]], lamps=[];
  let islandLife,islandSound,clock,water,waterInteraction,weather,nature,detail,enrichment,interiors,exterior,noderunner,tv,studioSession,studioScreen=null,studioTools,maxisReview=false,studioReview=false,shopMenu,shopTools,shopPick=null,shopReview=false,shopMenuReview=0;
  let inkMenu,inkTools,inkPick=null,inkReview=false,inkMenuReview=0,inkLayoutObserver,inkLayoutPending=false;
  let farmerMenu,farmerPick=null;
  let svrnMenu,svrnPick=null,svrnReview=false;
  let rescue=null,exitPick=null,program=null,show=null,snacks=null,lift=null,aimButton=null,studioProgram=null;
  const throwTomato=()=>{
    if(interiors.transitioning||leaving||lift?.busy)return;
    if(snacks)snacks.toss();else if(seatRoom())crew.throwTomato();
  };
  const leaveSnacks=()=>{
    lift?.dispose();lift=null;
    if(!snacks)return;
    input.remove(snacks.popper);snacks.dispose();snacks=null;
    show?.dispose();show=null;aimButton.hidden=true;
  };
  let wallets=null,unheardWallets=null,walletsMenu=null,walletsPick=null,walletsReview=false,walletTools=null,walletText=null,walletLines=null,walletLine=null,walletSpace=0;
  let memeMenu,memeReview=false,contextReview=false,stackchainMenu,stackchainReview=false;
  let bigMenu,bigPick=null,bigReview=false,bigMenuReview=0;
  const requestInkLayout=()=>{inkLayoutPending=true;};
  // Measure only on layout changes; both Proof of Ink browse affordances share Jump's anchor.
  const layoutInkBrowse=()=>{
    if(!matchMedia("(pointer: coarse), (max-width: 720px)").matches)return;
    const jump=document.getElementById("act").getBoundingClientRect();
    if(!jump.width)return;
    const x=jump.left+jump.width/2;
    let half=Math.min(90,x-12,document.documentElement.clientWidth-x-12);
    for(const id of ["joy-move","joy-look"]){
      const r=document.getElementById(id).getBoundingClientRect();
      if(r.width)half=Math.min(half,x>r.right?x-r.right-8:r.left>x?r.left-x-8:half);
    }
    for(const el of [inkTools,context]){
      el.style.setProperty("--ink-action-x",`${x}px`);
      el.style.setProperty("--ink-action-y",`${jump.top-8}px`);
      el.style.setProperty("--ink-action-width",`${Math.max(44,half*2)}px`);
    }
  };
  const sampleDaylight=()=>{
    daylight.sample(clock.read(),renderOpts,clock.dayOfYear,LATITUDE,clock.continuousDay);
    BL.dsbAtmosphere.light(renderOpts);
    const k=renderOpts.lampFactor, lights=renderOpts.lights;
    renderOpts.lightCount=0;slide?.lights(renderOpts);
    let count=renderOpts.lightCount;
    for(const lamp of lamps){
      lamp.glow=k;
      if(k<=.001||count>=BL.glRenderer.POINT_LIGHT_CAPACITY)continue;
      const p=lamp.position,o=count++*8;
      lights[o]=p.x;lights[o+1]=p.y;lights[o+2]=p.z;lights[o+3]=10;
      lights[o+4]=k;lights[o+5]=.65*k;lights[o+6]=.3*k;lights[o+7]=0;
    }
    renderOpts.lightCount=count;
    if(!interiors?.active)noderunner?.lights(renderOpts);
    atmosphere?.lights(renderOpts);
  };
  // DSB Land's code is deferred on a hosted page and arrives before the visit is built, while the screen holds dark.
  const scene=BL.deferred.scene("dsb",{id:"dsb",renderOpts,
    // Its script may have run ahead of its styles, for the window's picture.
    prepare(){const loading=BL.deferred.load("dsb");return loading?loading.then(()=>null):null;}},false,"dsb");
  let slide=null,beach=null,inCove=false,atmosphere=null,town=null,entrance=null,olympus=null,vacancies=null,collision=null;
  let root,camera,land,pilot,crew,avatar,hud,input,fx,gate,game,world,go,overlayCanvas,panel,context,danceButton,dancing=false,leaving=false,held=false;
  // `held`: the entrance holds the avatar until it arrives. Otherwise the visitor always drives it; a view of a place is
  // the pilot's look, which leaves it standing under the visitor's control.
  let jetpackBeforeInterior=false;
  const VOICE_ZONES={"dsb-studio":"dsb-studio","maxis-club":"dsb-maxis","without-rulers":"dsb-without-rulers","proof-of-ink":"dsb-proof-of-ink","big-bitcoin":"dsb-big-bitcoin","meme-factory":"dsb-meme-factory","stackchain-magazine":"dsb-stackchain","svrn-society":"dsb-svrn","puppy-rescue":"dsb-puppy-rescue","free-wallets":"dsb-free-wallets","farmer-bills":"dsb-farmer.shop","farmer-ranch":"dsb-farmer.ranch"};
  let remotes=null,unsubscribeAccount=null,footsteps=null;
  const voiceZone=()=>VOICE_ZONES[interiors?.active?.room.id]||"dsb-outside";
  const mayPossess=cave=>BL.net.mayDrive(cave.traits.name);
  const jetpackAllowed=()=>!interiors?.active;
  const jetpackStatus=cave=>{
    JETPACK_HUD_STATE.owned=!!cave?.jetpackOwned;
    JETPACK_HUD_STATE.equipped=!!cave?.jet;
    JETPACK_HUD_STATE.fuel=cave?.jetFuel??1;
    JETPACK_HUD_STATE.blocked=JETPACK_HUD_STATE.owned&&!jetpackAllowed();
    return JETPACK_HUD_STATE;
  };
  const toggleJetpack=()=>{
    const cave=crew.player;
    if(!cave||!cave.jetpackOwned)return false;
    // A pack is seated against the shoulder, so take the dance off the body first.
    noderunner.releasePose();
    if(cave.jet){crew.removeJetpack(cave);hud.toast("Jetpack off");}
    else if(!jetpackAllowed()){hud.toast("No jetpacks indoors");return false;}
    else if(crew.wearJetpack(cave,BL.hubModels.jetpack(),BL.hubModels.jetFlame()))hud.toast("Jetpack on!");
    else return false;
    pilot.showAct();return true;
  };
  // DSB Land's outdoor scope (outdoor-scope.js): no room active, no entry or exit fading, the arrival done, an Ooga driven.
  const shareScope=()=>{
    const travelling=entrance&&entrance.phase!=="done";
    const reason=!travelling&&!crew.player?"no-body":BL.outdoorScope.dsbReason(!!travelling,!!interiors?.transitioning,!!interiors?.active);
    BL.outdoorScope.report(reason==="outdoor"?"dsb":null,reason);
  };
  // dance-v1 shares just the visitor's own move. A peer's request cue can
  // lead our steps but must never be echoed back as a new request.
  const danceMove=()=>dancing&&nearTv()?(tv.requested?2:1):0;
  const sharePresence=()=>{
    shareScope();
    const travelling=entrance&&entrance.phase!=="done";
    const driven=!travelling&&crew.player;
    BL.net.setZone(travelling?"dsb-transit":voiceZone());
    BL.net.setBody(driven?driven.traits.name:null);
    if(driven){
      const p=driven.root.position,offset=studioRoom()&&driven.camp.seat?.roomOffset;
      if(toss)BL.net.sendPose(toss.to.x,toss.to.y,toss.to.z,Math.PI);
      else{
        const visual=BL.crew.visualState(driven);
        if(slide?.active&&visual)slide.share(visual);
        BL.net.sendPose(p.x+(offset?.x??0),p.y-driven.baseY+(offset?.y??0),p.z+(offset?.z??0),driven.root.rotation.y,null,BL.crew.jetFlags(driven),BL.crew.weaponFlags(driven),visual,0,danceMove());
      }
      BL.net.setHealth(driven.health.value,driven.health.stunned);
    }
  };
  const accountChanged=()=>{
    if(!avatar)return;
    const released=BL.net.state.released;
    const denied=mayPossess(avatar)||(released?.name===avatar.traits.name?"That Ooga is no longer yours to drive":null);
    BL.net.state.released=null;
    if(denied){if(slide?.active)slide.finish();if(crew.player){pilot.release(true);hud.toast(denied);}avatar.root.visible=false;}
    crew.refreshRosterRow(avatar);sharePresence();
  };
  const sheetFocus=e=>{if(!e.target.closest(".sheet"))return;pilot.controls.reset();input.reset();crew.setWeaponTrigger(false);};
  const drawExtra=(ctx2d,project)=>{
    remotes?.drawNames(ctx2d,project);rescue?.drawOverlay(ctx2d,project);wallets?.drawOverlay(ctx2d,project);snacks?.draw(ctx2d,project);
    const overlay=overlayCanvas.getContext("2d");entrance?.overlay(overlay,overlayCanvas.parentElement.clientWidth,overlayCanvas.parentElement.clientHeight);
    const fade=interiors?.fade||slide?.fade;
    if(fade){overlay.save();overlay.fillStyle=`rgba(0,0,0,${fade})`;overlay.fillRect(0,0,overlayCanvas.parentElement.clientWidth,overlayCanvas.parentElement.clientHeight);overlay.restore();}
    if(!DEBUG||params.get("pos")==="0"||slide?.active||!weather||show||program?.visible||context?.classList.contains("maxis-entry")||context?.classList.contains("farmer-entry"))return;
    const c=overlayCanvas.getContext("2d"),s=weather.state;
    c.save();c.font="12px monospace";c.fillStyle="rgba(5,20,30,.8)";c.fillRect(12,160,350,78);c.fillStyle="#e7f3fa";
    c.fillText(`Weather: ${s.mode} · ${s.quality}`,20,176);
    c.fillText(`Rain ${s.precipitation.toFixed(2)} · cloud ${s.cloud.toFixed(2)}`,20,193);
    c.fillText(`Wind ${s.wind.strength.toFixed(2)} · ${s.exterior?"exterior":"interior / hidden"}`,20,210);
    if(nature)c.fillText(`Nature: ${nature.stats.visible}/${nature.stats.total} · seed ${nature.stats.seed}`,20,227);c.restore();
  };
  const before={x:0,y:0,z:0},after={x:0,y:0,z:0};
  const nearPath = (path, x, z, radius2) => {
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i], dx = b[0] - a[0], dz = b[1] - a[1], length = dx * dx + dz * dz;
      const t = length ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / length)) : 0;
      if ((x - a[0] - dx * t) ** 2 + (z - a[1] - dz * t) ** 2 < radius2) return true;
    }
    return false;
  };
  // Use the authored path widths and ground under the feet. Raised structures and rooms have hard floors.
  const footSurface = (x, feet, z) => {
    if (interiors.active || Math.abs(feet - land.heightAt(x, z)) > 0.1) return "stone";
    if (nearPath(land.waterfront, x, z, 3.3 ** 2)) return "stone";
    for (const lane of land.lanes) if (nearPath(lane, x, z, 1.75 ** 2)) return "stone";
    if (nearPath(land.trail, x, z, 2.5 ** 2) || feet < 1.5 || BL.dsbCoast.beach(x, z) > 0.5) return "dirt";
    return feet > 23 ? "stone" : "grass";
  };
  const nearGate=()=>avatar&&Math.hypot(avatar.root.position.x+45,avatar.root.position.z+44)<10;
  // In as it left the last scene (pilot.js `arrive`): view, combat, and the look, pitch and zoom the navigate keeps. DSB
  // Land has no weapons, so what it came in with waits parked until it leaves. Building doors keep the visitor's view too.
  const walk=()=>{held=false;pilot.arrive(avatar);pilot.navigate({position:{x:avatar.root.position.x,y:avatar.root.position.y-avatar.baseY,z:avatar.root.position.z},yaw:Math.PI,pitch:.22,dist:7});crew.parkWeapons(avatar);pilot.refreshCombat();pilot.setActive(true);};
  const presetView=name=>{
    if(leaving||gate?.isOpen||interiors?.transitioning)return false;
    if(interiors?.active)return false;
    if(!VIEW_NAMES[name])return false;
    pilot.freeCursor();pilot.goPreset(name);hud.setDetachedView(name);hud.el.modeDestination.title="DSB island · "+VIEW_NAMES[name]+" · choose a viewpoint";return true;
  };
  const overviewView=()=>presetView("overview");
  const exitHint=()=>hud.toast(interiors?.active?"Walk up to the exit and use the door.":"Use the DSB Dialer, then walk through the gate.");
  const escapeView=()=>{
    if(!interiors?.transitioning)pilot.escape();
    return true;
  };
  const nearTv=()=>!held&&!interiors?.active&&!interiors?.transitioning&&noderunner?.near(avatar.root.position);
  // The TV's screen counts as seen outdoors within TV_SEEN_M of the camera and inside a cone of the vertical field of view's
  // full angle about its line of sight, generous for a wide frame; the station is asked for news only then (dsb-tv.js).
  const TV_SEEN_M=60;
  const tvSeen=()=>{if(interiors.active)return false;const w=noderunner.screen.world,c=camera.position,t=camera.target,vx=w[12]-c.x,vy=w[13]-c.y,vz=w[14]-c.z,fx=t.x-c.x,fy=t.y-c.y,fz=t.z-c.z,d=Math.hypot(vx,vy,vz);return d<TV_SEEN_M&&vx*fx+vy*fy+vz*fz>d*Math.hypot(fx,fy,fz)*Math.cos(camera.fov);};
  // Only the landing travels over the wire. The visitor and spectators play
  // the same scoop and flight, each with their own motion preference.
  let toss=null,guestToss=null;
  const stageLive=()=>BL.net.state.room==="live"&&BL.net.state.studio?.onAir;
  const stageClosed=()=>stageLive()&&!BL.net.state.studio.stageOwner;
  const launchX=x=>Math.max(-9.6,Math.min(9.6,x));
  const poseToss=(body,flight,dt)=>{
    const t=flight.t=Math.min(1,flight.t+dt/1.45);
    if(t===1)return;
    const lift=Math.min(1,t/.15),u=Math.max(0,(t-.15)/.85),v=1-u;
    const p=body.root.position;
    p.x=flight.x*v+flight.to.x*u;
    p.z=-9.44*v+flight.to.z*u;
    p.y=body.baseY+(.6+.85*lift*lift)*v+flight.to.y*u+20*u*v;
    BL.crew.poseGait(body,BL.crew.GAIT.fall);
    body.root.rotation.y=Math.PI+2*Math.PI*u;
    const kick=.55*Math.sin(6*Math.PI*u);
    body.parts.legL.rotation.x+=kick;
    body.parts.legR.rotation.x-=kick;
  };
  // The last pose before a crossing can still be on the steps. Remember it
  // even before ON AIR, so a visitor already seated gets a throw too.
  // Override only the drawn body. The collision actor stays at the landing.
  const poseStudioGuest=(body,feet,rec,dt)=>{
    const room=studioRoom();
    if(!room||interiors.transitioning||!body.root.visible||rec.poseZone!==room.id||room.reducedMotion){
      if(body.stageX!=null||body.stageToss)body.stageX=body.stageToss=null;
      return;
    }
    const stage=BL.studioStage;
    if(stageLive()&&(body.stageX!=null||body.stageToss)&&stage.atLanding(rec.x,rec.y,rec.z)){
      const flight=body.stageToss??={x:launchX(body.stageX),to:rec,t:0};
      body.stageX=null;
      poseToss(body,flight,dt);
      if(flight.t===1)body.stageToss=null;
      else if(!guestToss||flight.t<guestToss.t)guestToss=flight;
    }else{
      body.stageToss=null;
      const near=stage.restricted(rec.x,rec.y,rec.z)||stage.restricted(rec.x,rec.y,rec.z-2);
      body.stageX=near?rec.x:null;
    }
  };
  const updateStage=(room,dt)=>{
    const p=avatar.root.position;
    if(!toss&&stageClosed()&&crew.player===avatar&&BL.studioStage.restricted(p.x,p.y-avatar.baseY,p.z)){
      const to=BL.studioStage.landing(BL.net.state.selfId,BL.net.remotes);
      const x=launchX(p.x);
      input.reset();pilot.controls.reset();pilot.exitClose();
      if(avatar.camp.seat)studioSession.seat(null);
      const still=room.reducedMotion;
      pilot.navigate({position:still?to:{x,y:.6,z:-9.44},yaw:0,pitch:.22,dist:room.followDistance});
      BL.net.poseNow();
      hud.toast("ON AIR · Gorilla express to the back row!");
      if(!still)toss={x,to,t:0};
    }
    if(!toss)return false;
    poseToss(avatar,toss,dt);
    if(toss.t===1||!stageLive()||room.reducedMotion){
      pilot.navigate({position:toss.to,yaw:0,pitch:.22,dist:room.followDistance});
      toss=null;
    }else pilot.update(dt);
    return true;
  };
  const studioRoom=()=>interiors?.active?.room.id==="dsb-studio"?interiors.active.room:null;
  // Keep a third-person eye on the player's side of the walls, even when
  // the orbit ends beyond a whole house. Never move a detached or overhead view.
  const doorwayEye=p=>{
    if(!collision||!avatar||pilot?.player!==avatar||pilot.looking||pilot.birdsEye)return;
    const at=avatar.root.position,maxis=interiors.registry.get("maxis-club")?.entry,farm=interiors.registry.get("farmer-bills")?.entry;
    if(!maxis||!farm||Math.abs(at.y-maxis.y)>7&&Math.abs(at.y-farm.y)>7)return;
    if((at.x-maxis.x)**2+(at.z-maxis.z)**2>64&&(at.x-farm.x)**2+(at.z-farm.z)**2>64)return;
    const x=at.x,y=at.y-avatar.baseY+avatar.bodyHeight*.78,z=at.z,dx=p.x-x,dy=p.y-y,dz=p.z-z;
    if(dx*dx+dz*dz<.25)return;
    const walls=collision.solids;
    if(walls.segmentClear(x,y-.16,z,p.x,p.y-.16,p.z,.24,.36))return;
    let lo=0,hi=1;
    for(let i=0;i<7;i++){
      const t=(lo+hi)*.5;
      if(walls.segmentClear(x,y-.16,z,x+dx*t,y+dy*t-.16,z+dz*t,.24,.36))lo=t;
      else hi=t;
    }
    // During a step up against a wall even the starting volume can be
    // blocked. Keep the pilot's view instead of putting the eye on its target.
    if(!lo)return;
    p.x=x+dx*lo;p.y=y+dy*lo;p.z=z+dz*lo;
  };
  const maxisRoom=()=>interiors?.active?.room.id==="maxis-club"?interiors.active.room:null;
  const shopRoom=()=>interiors?.active?.room.id==="without-rulers"?interiors.active.room:null;
  const inkRoom=()=>interiors?.active?.room.id==="proof-of-ink"?interiors.active.room:null;
  const bigRoom=()=>interiors?.active?.room.id==="big-bitcoin"?interiors.active.room:null;
  const nearBig=()=>{const q=bigRoom()?.mediaAt,p=avatar.root.position;return !!q&&Math.hypot(p.x-q.x,p.z-q.z)<2;};
  const nearInk=()=>{const q=inkRoom()?.mediaAt,p=avatar.root.position;return !!q&&Math.hypot(p.x-q.x,p.z-q.z)<2;};
  const memeRoom=()=>interiors?.active?.room.id==="meme-factory"?interiors.active.room:null;
  const stackchainRoom=()=>interiors?.active?.room.id==="stackchain-magazine"?interiors.active.room:null;
  const farmerRoom=()=>interiors?.active?.room.id==="farmer-bills"||interiors?.active?.room.id==="farmer-ranch"?interiors.active.room:null;
  const clearFarmer=()=>{if(farmerPick)for(const pick of farmerPick)input.remove(pick.node);farmerPick=null;};
  const svrnRoom=()=>interiors?.active?.room.id==="svrn-society"?interiors.active.room:null;
  const walletsRoom=()=>interiors?.active?.room.id==="free-wallets"?interiors.active.room:null;
  const nearBlacklight=()=>!!walletsRoom()&&avatar.hop===0&&walletsRoom().nearBlacklight(avatar.root.position,avatar.root.position.y-avatar.baseY);
  const toggleWalletLights=()=>hud.toast(walletsRoom().toggleBlacklight()?"Blacklights on":"Blacklights off");
  // Free Hardware Wallets: the machine hands the chosen device to the driven Ooga; a tap on open ground walks it there
  // and sets the device down, a tap on one lying out walks over and picks it up, Y or the Throw button throws it.
  const WALLET={bodyRadius:.15},walletWalk={on:false,x:0,z:0,slot:-1,stuck:0,lastX:0,lastZ:0},walletAt={x:0,y:0,z:0};
  const takeWallet=look=>{if(pilot.player!==avatar)pilot.possess(avatar);const i=wallets.take(look);if(i>=0)hud.toast(matchMedia("(pointer: coarse)").matches?`A free ${BL.walletBombs.LOOKS[look].name}!`:"Press Y to throw · Click the ground to place");return i;};
  const walkWallet=(x,z,slot)=>{if(crew.player!==avatar)return false;const p=avatar.root.position;Object.assign(walletWalk,{on:true,x,z,slot,stuck:0,lastX:p.x,lastZ:p.z});return true;};
  const steerWallet=dt=>{
    if(!walletWalk.on)return;
    if(crew.player!==avatar||pilot.moving){walletWalk.on=false;return;}
    const p=avatar.root.position,dx=walletWalk.x-p.x,dz=walletWalk.z-p.z,d=Math.hypot(dx,dz);
    if(d<(walletWalk.slot>=0?1.2:.55)){walletWalk.on=false;crew.steer(0,0,0,0,0);if(walletWalk.slot>=0)wallets.tap(walletWalk.slot);else wallets.setDown(walletWalk.x,walletWalk.z);return;}
    const moved=Math.hypot(p.x-walletWalk.lastX,p.z-walletWalk.lastZ);walletWalk.lastX=p.x;walletWalk.lastZ=p.z;
    walletWalk.stuck=moved<.5*dt?walletWalk.stuck+dt:0;
    if(walletWalk.stuck>1.2){walletWalk.on=false;crew.steer(0,0,0,0,0);hud.toast("Ooga can not get there. Tap somewhere else.");return;}
    crew.steer(dx/d,dz/d,0,1,0,1);
  };
  // The carry line over the view: its text from the prebuilt lines, rewritten only when the second changes.
  const showWalletLine=()=>{
    const i=wallets.held(),line=i<0?null:walletLines[wallets.lookAt(i)][Math.min(BL.walletBombs.FUSE,wallets.secondsLeft(i))];
    if(line===walletLine)return;walletLine=line;walletTools.hidden=!line;if(line)walletText.textContent=line;
  };
  const seatRoom=()=>studioRoom()||maxisRoom()||shopRoom()||inkRoom()||bigRoom()||memeRoom()||stackchainRoom()||svrnRoom()||farmerRoom();
  const venueMenu=()=>farmerRoom()?farmerMenu:rescue?.menuForRoom(interiors?.active?.room)||(walletsRoom()?walletsMenu:svrnRoom()?svrnMenu:stackchainRoom()?stackchainMenu:memeRoom()?memeMenu:shopRoom()?shopMenu:inkRoom()?inkMenu:bigRoom()?bigMenu:null);
  const menuZone=()=>{const room=interiors?.active?.room;if(room?.id==="free-wallets"&&(avatar.hop>0||avatar.root.position.y-avatar.baseY>.3))return null;return room&&venueMenu()?BL.dsbMenuZones.resolve(room,avatar.root.position):null;};
  const openVenue=()=>{const menu=venueMenu(),zone=menuZone();return menu&&zone?menu.open(zone.route):false;};
  const menuOpen=()=>show?.open||farmerMenu?.isOpen||tv?.isOpen||studioSession?.isOpen||shopMenu?.isOpen||inkMenu?.isOpen||bigMenu?.isOpen||memeMenu?.isOpen||stackchainMenu?.isOpen||svrnMenu?.isOpen||rescue?.isOpen||walletsMenu?.isOpen;
  const nearShop=()=>{const q=shopRoom()?.mediaAt,p=avatar.root.position;return !!q&&Math.hypot(p.x-q.x,p.z-q.z)<2;};
  const nearMaxis=()=>{const q=maxisRoom()?.mediaAt,p=avatar.root.position;return !!q&&Math.hypot(p.x-q.x,p.z-q.z)<2;};
  const privateFurnitureNear=(room,seat,p,feet)=>Math.hypot(p.x-seat.walkAt.x,p.z-seat.walkAt.z)<1.25&&Math.abs(feet-seat.floor)<.45&&room.walkable(p.x,p.z,seat.walkAt.x,seat.walkAt.z,seat.floor,avatar.bodyHeight,avatar);
  const seatNear=()=>{
    const room=seatRoom();if(!room||avatar.camp.seat||crew.sleeping)return null;
    const p=avatar.root.position,feet=p.y-avatar.baseY;
    for(const seat of room.seats)if(!seat.sitter&&Math.hypot(p.x-seat.walkAt.x,p.z-seat.walkAt.z)<1.25&&Math.abs(feet-seat.floor)<.45)return seat;
    // Private furniture uses the same floor checks as public seats, but must
    // be reached on foot from this side of the partition. No new wire IDs.
    if(room.privateSeats)for(const seat of room.privateSeats)if(!seat.sitter&&privateFurnitureNear(room,seat,p,feet))return seat;
    const bed=room.privateBed;if(bed&&!bed.sleeper&&privateFurnitureNear(room,bed,p,feet))return bed;
    return null;
  };
  const sit=seat=>{
    if(!seat||toss||lift?.busy)return false;
    if(studioRoom()&&stageClosed()&&seat.studioId>=36){hud.toast("ON AIR · Stage reserved for Yellow");return false;}
    if(pilot.player!==avatar)pilot.possess(avatar);
    input.reset();
    if(seat===studioRoom()?.privateBed){
      // The headquarters mattress' real sleeping/rest contract: the body
      // eases onto the pillow, rolls on movement keys and Space wakes it.
      if(!studioRoom().walkable(seat.walkAt.x,seat.walkAt.z,seat.standAt.x,seat.standAt.z,seat.floor,avatar.bodyHeight,avatar))return false;
      pilot.navigate({position:{x:seat.walkAt.x,y:seat.floor,z:seat.walkAt.z},yaw:seat.viewYaw??Math.PI/2,pitch:.23,dist:3.8});
      const rested=crew.sleepPlayer(seat);if(rested)pilot.showAct();return rested;
    }
    pilot.navigate({position:{x:seat.walkAt.x,y:seat.floor,z:seat.walkAt.z},yaw:seat.viewYaw??Math.atan2(seat.x,seat.z+13),pitch:.12,dist:3});
    if(!crew.sitPlayer(seat))return false;
    pilot.enterClose();pilot.showAct();
    if(studioRoom()&&Number.isInteger(seat.studioId)){
      // The room checks the latest pose when it receives the claim. The
      // approach is still on the flat floor and may be outside that radius.
      BL.net.poseNow();sharePresence();
      studioSession.seat(seat.studioId);
    }
    show?.centerSeat();
    return true;
  };
  const studioAct=()=>{
    if(show?.ticket)return true;
    if(!seatRoom()&&!venueMenu())return false;
    if(crew.sleeping&&avatar.bedroll===studioRoom()?.privateBed){input.reset();const woke=crew.wakePlayer();if(woke){pilot.exitClose();pilot.showAct();}return woke;}
    if(avatar.camp.seat){const shared=Number.isInteger(avatar.camp.seat.studioId);input.reset();const stood=crew.standPlayer();if(stood){pilot.exitClose();pilot.showAct();if(studioRoom()&&shared){studioSession.seat(null);BL.net.poseNow();sharePresence();}}return stood;}
    if(snacks?.take())return true;
    const seat=seatNear();if(seat)return sit(seat);
    if(nearBlacklight()){toggleWalletLights();return true;}
    if(interiors.target(avatar.root.position))return false;
    if(menuZone()){openVenue();return true;}return false;
  };
  // Keep the map label tied to the walker, even while looking at a distant preset.
  // Slightly wider exits keep the label from repeating at a district boundary.
  let district="CHORA";
  const districtAt=(p,cove)=>{
    if(cove)return "Apollo's Cove";
    const x=p.x,z=p.z;
    const quay=district==="Harbor"?2:0,ruins=district==="Aegean ruins"?2:0,mills=district==="Windmills"?2:0;
    if(x< -23+quay&&x> -75-quay&&z>28-quay)return "Harbor";
    if(x>68-ruins&&z> -1-ruins&&z<20+ruins)return "Aegean ruins";
    if(Math.hypot(x+19,z+62)<12+mills)return "Windmills";
    if(z> -36&&nearPath(land.trail,x,z,district==="Sacred Way"?16:7))return "Sacred Way";
    return "CHORA";
  };
  const atBeach=()=>!slide.active&&!held&&!interiors.active&&!interiors.transitioning&&crew.player===avatar&&beach.contains(avatar.root.position);
  // Dancers keep Jump. The context button and screen tap still open the TV.
  const canSlide=()=>!held&&!leaving&&!interiors.active&&!interiors.transitioning&&!gate.isOpen&&!menuOpen()&&
    crew.player===avatar&&wallets.held()<0&&!slide.active;
  const canPickSlide=()=>slide&&canSlide();
  let press=null;
  const boardPointer=e=>{
    if(e.pointerType!=="mouse")return;
    if(e.type==="pointerdown"){
      press=null;
      if(e.button!==0||e.buttons!==1||document.pointerLockElement||!pilot.aiming||!canPickSlide())return;
      const r=e.currentTarget.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
      if(input.pick(x,y,avatar)||!slide.hitTest(x,y,collision.solids))return;
      press={id:e.pointerId,x,y,time:e.timeStamp};
      e.currentTarget.setPointerCapture(e.pointerId);
    }else{
      if(press?.id!==e.pointerId)return;
      const start=press;press=null;
      if(e.type==="pointerup"&&e.button===0&&e.timeStamp-start.time<420&&canPickSlide()){
        const r=e.currentTarget.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
        if(Math.hypot(x-start.x,y-start.y)<7)slide.invite(slide.hitTest(x,y,collision.solids));
      }
    }
    e.preventDefault();e.stopImmediatePropagation();
  };
  const nearSlide=()=>!pilot.looking&&!avatar.camp.seat&&slide.atDock();
  const startSlide=()=>{
    if(!canSlide())return;
    pilot.endLook();
    if(avatar.camp.seat){
      if(!crew.standPlayer()){hud.toast("Stand up to ride the slide.");return;}
      pilot.exitClose();beach.releaseSeat();
    }
    walletWalk.on=false;
    setDancing(false);noderunner.releasePose();slide.begin();
  };
  const act=(playerPress=false)=>{if(lift?.busy||toss||menuOpen()||slide?.active)return true;slide.dismiss();if(canSlide()&&nearSlide()){startSlide();return true;}if(!interiors?.transitioning&&studioAct())return true;if(atBeach()&&beach.act())return true;if(nearTv()){if(playerPress&&dancing)return false;tv.open();return true;}if(!held&&interiors?.request(avatar.root.position,avatar.root.rotation.y))return true;if(interiors?.active)return false;if(!held&&islandLife.path.act(avatar.root.position))return true;if(nearGate()&&!held){gate.open();return true;}return false;};
  const mute=()=>{const on=weather.toggleMuted();interiors?.audio.update(on);};
  const modeAction=name=>!leaving&&!gate?.isOpen&&!interiors?.transitioning&&pilot.modeAction(name);
  const setDancing=on=>{
    dancing=on;danceButton.textContent=on?"Stop dancing":"Join the Dance";
    danceButton.classList.toggle("dancing",on);
    if(on&&!matchMedia("(pointer: coarse)").matches)hud.toast("Move or jump to stop dancing");
  };
  const action=(name,value)=>{
    if(slide?.active){if(name==="dsb-stop-slide")slide.finish();else if(name==="dsb-skip-lift")slide.skipLift();else if(name==="dsb-mute")mute();return;}
    if(name==="dsb-dismiss"){slide.dismiss();return;}
    if(name==="dsb-board"&&slide.offered){startSlide();return;}
    if(name!=="dsb-mute")slide.dismiss();
    if(entrance?.action(name))return;if(menuOpen())return;if(modeAction(name))return;if(name==="dsb-mute")mute();else if(name==="jetpack-toggle")toggleJetpack();else if(interiors?.transitioning)return;else if(name==="mode-preset")return presetView(value);else if(name==="reset-view")pilot.resetCamera();else if(name==="dsb-dance"&&!danceButton.hidden){setDancing(!dancing);danceButton.blur();}else if(name==="dsb-context")act();else if(name==="act")pilot.action();else if(name==="leave")exitHint();};
  const shore={x:0,z:0,nx:0,nz:0};
  const deepWaterReturn=()=>{
    if(held||crew.player!==avatar)return false;
    const p=avatar.root.position,C=BL.dsbCoast;
    if(p.y-avatar.baseY>C.LEVEL+.05||C.LEVEL-land.heightAt(p.x,p.z)<=C.maxDepth(avatar))return false;
    C.nearest(land.coast,p.x,p.z,shore);
    const bearing=Math.atan2(shore.x-p.x,shore.z-p.z),r=avatar.bodyRadius;
    let safe=null;
    for(let radius=.75;radius<=80&&!safe;radius+=.75)for(let i=0;i<24&&!safe;i++){
      const a=bearing+i*Math.PI/12,x=p.x+Math.sin(a)*radius,z=p.z+Math.cos(a)*radius,y=land.heightAt(x,z);
      if(y<C.LEVEL+.4||land.heightAt(x+r+1,z)<C.LEVEL+.2||land.heightAt(x-r-1,z)<C.LEVEL+.2||land.heightAt(x,z+r+1)<C.LEVEL+.2||land.heightAt(x,z-r-1)<C.LEVEL+.2)continue;
      if(collision.solids.clearAt(x,y+.03,z,r,avatar.bodyHeight-.03))safe={x,y,z};
    }
    if(!safe){const q=land.marks.clearing;safe={x:q.x,y:q.y,z:q.z};}
    waterInteraction.clear();pilot.navigate({position:safe,yaw:bearing,pitch:.22,dist:7});hud.toast("Back on shore");return true;
  };
  const enter = (ctx) => { const steps = enterSteps(ctx); while (!steps.next().done); };
  const enterSteps = function* (ctx) {
    const slice = { until: performance.now() + 20, budget: 20, work: 0 };
    ({game,world,go}=ctx);leaving=false;held=false;jetpackBeforeInterior=false;
    root=S.createNode();exterior=S.createNode();S.addChild(root,exterior);land=yield* BL.dsbGeography.buildSteps(slice);S.addChild(exterior,land.root);
    const structures=[];
    water=BL.dsbWater.create(land);S.removeChild(land.root,land.sea);S.addChild(exterior,water.node);renderOpts.dsbWater=water;
    // Only the exterior uses this sky. The tunnel and every venue supply their own lighting.
    renderOpts.blockSky=ctx.pulse;
    yield* BL.buildTasks.pause(slice);
    Object.assign(renderOpts,BL.dsbAtmosphere.OPTS);atmosphere=BL.dsbAtmosphere.create({root:exterior,land,renderer:ctx.renderer});
    clock=daylight.createClock({hour:DEBUG?parseFloat(params.get("hour")):NaN,daylen:DEBUG?parseFloat(params.get("daylen")):NaN,day:DEBUG?parseFloat(params.get("day")):NaN,time:DEBUG?params.get("time"):null,now:new Date()});
    const lampGeometry=BL.dsbAtmosphere.lantern();
    for(const [x,z] of LAMP_SPOTS){
      const y=land.heightAt(x,z);
      const post=S.createNode({geometry:BL.models.box({w:.18,h:2,d:.18,color:"#8b8170"}),position:{x,y:y+1,z}});
      S.addChild(exterior,post);structures.push(post);
      const lamp=S.createNode({geometry:lampGeometry,position:{x,y:y+2.16,z}});
      lamps.push(lamp);S.addChild(exterior,lamp);structures.push(lamp);
    }
    sampleDaylight();
    camera=S.createCamera({fov:55,near:.1,far:750});overlayCanvas=ctx.overlay;atmosphere.setCamera(camera);
    const asked=new URLSearchParams(location.search).get("character");
    const own=BL.net.ownCharacter(),carried=world.pilot||asked;
    const allowed=c=>!BL.net.mayDrive(c.name);
    // The visitor's own Ooga, else the one they walked in with or asked for, else their assigned one (`preferredCharacter`).
    // A page that prepared none (debug) keeps its old default.
    const assigned=BL.net.preferredCharacter()?.handle;
    const name=own?.handle||BL.contributors.roster.find(c=>c.name===carried&&allowed(c))?.name||assigned||(!BL.net.state.backend?"YellowBrokeIt":BL.contributors.roster.find(allowed)?.name||"YellowBrokeIt");world.pilot=null;
    yield* BL.buildTasks.pause(slice);
    hud=BL.hud.create({signal:ctx.signal,roster:BL.contributors.roster});
    hud.setDestinations(Object.keys(VIEW_NAMES),VIEW_NAMES);
    hud.setAreaLabel("CHORA");
    hud.el.modeDestination.title="DSB island · choose a viewpoint";
    hud.el.modeDestinationLabel.textContent="DSB island. Open Map to choose a viewpoint";
    // In shoulder view the pilot captures the first mouse press for aiming.
    // Give a visible boarding point priority only under an unlocked, deliberate click.
    ctx.canvas.addEventListener("pointerdown",boardPointer,true);
    ctx.canvas.addEventListener("pointerup",boardPointer,true);
    ctx.canvas.addEventListener("pointercancel",boardPointer,true);
    const hooks={};input=BL.interact.create({canvas:ctx.canvas,renderer:ctx.renderer,camera,hooks});
    const STEP=BL.pilot.WALK.step;
    const groundAt=(x,z,feet,_top,actor)=>{
      if(interiors?.active)return interiors.groundAt(x,z,feet,_top,actor);
      const ground=land.groundAt(x,z),at=Number.isFinite(feet)?feet:ground;
      // A falling body's edge can meet a roof or stair while its centre is still outside the top face.
      // As in the hub, a flyer cannot step up onto a ledge above their feet under a low roof.
      const rise=actor?.jet&&(actor.hop>0||actor.hopV>0)?0:STEP;
      return collision?Math.max(ground,collision.solids.supportAt(x,z,at,rise,actor?.bodyRadius||0)):ground;
    };
    pilot=BL.pilot.create({carry:true,fixedFollow:()=>!!toss,renderer:ctx.renderer,canvas:ctx.canvas,camera,hud,mayPossess,jetpackStatus,presets:(navigationViews={...BL.dsbIslandLife.VIEWS,...BL.dsbEnrichment.REVIEWS,...BL.dsbVacancies.REVIEWS,...BL.rescueRoom.VIEWS,...BL.walletsRoom.VIEWS,portara:{yaw:0,pitch:.08,dist:17,target:{x:-45,y:land.heightAt(-45,-48)+BL.dsbAtmosphere.portaraAperture.height/2,z:-48}},"water-falls":{yaw:.16,pitch:.56,dist:23,target:{x:-37,y:24,z:-16}},"water-pool":{yaw:-.9,pitch:.75,dist:22,target:{x:-45,y:14,z:0}},overview:OVERVIEW,chora:{yaw:.62,pitch:.12,dist:18,target:{x:31,y:7,z:33}}}),landing:"overview",pitch:[.1,1.45],dist:[3,270],follow:{y:1,min:3,max:9,pitch:[.1,.8]},clampCamera:(p,close)=>{if(interiors){interiors.clampCamera(p,avatar?.root.position,avatar?avatar.root.position.y-avatar.baseY:undefined,avatar);if(!interiors.active&&!close)doorwayEye(p);}else p.y=Math.max(p.y,land.heightAt(p.x,p.z)+1);if(!interiors?.active&&land.heightAt(p.x,p.z)<BL.dsbCoast.LEVEL)p.y=Math.max(p.y,BL.dsbCoast.LEVEL+.12);},coarse:matchMedia("(pointer: coarse)").matches,onPlayerAction:()=>act(true),close:{eyeHeight:1.7,eyeRatio:.95,eyeForward:.16,maxStep:.6,pitch:[-1.2,1.2],orbitDist:12,trailingDist:6,groundAt:(x,z)=>groundAt(x,z,avatar?avatar.root.position.y-avatar.baseY:undefined)}});
    fx=BL.fx.create({root,renderer:ctx.renderer,camera,overlay:ctx.overlay,hud,tickerAt:{x:-45,y:42,z:-44}});
    const splatGeometry=BL.models.particleGeometry("#e34d32",.12,0);
    const walkable=(ax,az,bx,bz,y,h=1.5,a)=>{
      if(interiors?.active)return interiors.walkable(ax,az,bx,bz,y,h,a);
      // Grounded walkers keep the geography's depth, deck-edge and slope gates; elevated bodies use solid collision.
      if(Math.hypot(bx,bz)>125)return false;
      const solids=collision?.solids,r=a?.bodyRadius||.4;
      const terrain=land.groundAt(bx,bz),support=solids?solids.supportAt(bx,bz,y,STEP,r):-Infinity;
      const raised=support>terrain+1e-7&&Math.abs(support-y)<=STEP+1e-7;
      // Once roof support ends, allow the step into open air so the crew's ledge fall can take over.
      // Include the starting ground height so walking off a harbor deck still respects its edge gate.
      const elevated=y>Math.max(land.groundAt(ax,az),terrain)+STEP+1e-7;
      if(!raised&&!elevated&&!land.walkable(ax,az,bx,bz,y,h,a))return false;
      const floor=groundAt(bx,bz,y,undefined,a),feet=Math.max(y,floor);
      if(floor-y>STEP+1e-7)return false;
      return !solids||solids.segmentClear(ax,feet+STEP,az,bx,feet+STEP,bz,r,Math.max(0,h-STEP))
        || solids.escapeSegmentClear(ax,feet+STEP,az,bx,feet+STEP,bz,r,Math.max(0,h-STEP));
    };
    const flyable=(ax,az,bx,bz,y,h=1.5,a)=>{
      if(interiors?.active)return interiors.active.room.flyable?interiors.active.room.flyable(ax,az,bx,bz,y,h,a):walkable(ax,az,bx,bz,y,h,a);
      if(Math.hypot(bx,bz)>125||land.heightAt(bx,bz)>y+1e-7)return false;
      const r=a?.bodyRadius||.4;
      const solids=collision?.solids;
      return !solids||solids.segmentClear(ax,y+1e-5,az,bx,y+1e-5,bz,r,h-1e-5)||solids.escapeSegmentClear(ax,y+1e-5,az,bx,y+1e-5,bz,r,h-1e-5);
    };
    const shared={
      headCeiling:(x,z,feet)=>{const room=interiors?.active?.room;return room?.ceilingAt?.(x,z,feet)??room?.ceiling??Infinity;},
      tomatoContact:(x,y,z,p)=>seatRoom()?.tomatoContact(x,y,z,p,avatar.camp.seat),
      onTomatoImpact:p=>{if(!seatRoom())return;for(let i=0;i<7;i++){const a=i*Math.PI*2/7;fx.spawnParticle(splatGeometry,p.x,p.y,p.z,Math.cos(a)*1.8,.8+(i%3)*.3,Math.sin(a)*1.8,.4,3,5,interiors.groundAt(p.x,p.z,interiors.active.room.layered?p.y:undefined)+.06);}},
      outsideActors:()=>remotes?remotes.actors():[],outsideActorHeight:BL.remotePlayers.BODY_HEIGHT,
      root,input,hud,game:ctx.game,world:{level:0,weapons:ctx.world.weapons||(ctx.world.weapons=new Map()),magazine:ctx.world.magazine||(ctx.world.magazine={owned:false,count:0,ammo:0,carrier:null})},playerName:name,weaponsEnabled:true,reloadPolicy:{near:()=>false,available:()=>false},fx,viewYaw:Math.PI,groundAt,walkable,flyable,jetpackAllowed,
      ceilingAt:(x,z,y,a)=>interiors?.active?(interiors.active.room.ceilingAt?.(x,z,y,a)??Infinity):collision?.solids.ceilingAt(x,z,y,a?.bodyRadius||.4)??Infinity};
    yield* BL.buildTasks.pause(slice);
    crew=shared.crew=BL.crew.create(shared);pilot.bind(shared);avatar=crew.cavemen.get(name);
    crew.setJetpackOwnership(avatar,true,BL.hubModels.jetpack(),BL.hubModels.jetFlame());
    crew.wearJetpack(avatar,BL.hubModels.jetpack(),BL.hubModels.jetFlame());
    const localOffset=rec=>{
      const room=studioRoom(),assigned=BL.net.state.studio?.seats;
      if(!room||rec.zone!==room.id)return null;
      if(rec===BL.net.state.self)return crew.player?.camp?.seat?.roomOffset;
      if(!assigned||rec.poseZone&&rec.poseZone!==room.id)return null;
      // A pose can arrive before the next occupancy snapshot, in either direction.
      const gait=rec.visual?.[17];
      if(gait&&gait!==1002&&!(gait>=1100&&gait<=1199))return null;
      for(let i=0;i<assigned.length;i++)if(assigned[i].id===rec.id)return room.seats[assigned[i].seat]?.roomOffset;
      return null;
    };
    BL.net.state.localOffset=localOffset;
    remotes=BL.remotePlayers.create({root,crew,fx,unarmed:true,localOffset,posed:poseStudioGuest,visible:rec=>rec.zone===voiceZone()&&(!entrance||entrance.phase==="done")});
    footsteps=BL.footsteps.create(null, footSurface);
    document.addEventListener("focusin",sheetFocus,{signal:ctx.signal});
    Object.assign(avatar.root.position,{x:-45,y:land.heightAt(-45,-43)+avatar.baseY,z:-43});avatar.root.rotation.y=0;
    Object.assign(hooks,pilot.hooks);hud.onAction(action);
    // Shared timing/input/transport; DSB alone uses the marble's rectangular clear aperture.
    const floor=land.heightAt(-45,-48),aperture=BL.dsbAtmosphere.portaraAperture;
    yield* BL.buildTasks.pause(slice);
    gate=BL.oogaPortal.create({radius:2.5,outerRadius:2.8,aperture,position:{x:-45,y:floor+aperture.height/2,z:-48},rotation:{x:Math.PI/2,y:0,z:0},destinations:[{id:"bifrost",label:"OogaBoogaLand Bifrost",enabled:true}],menuHint:"Activate, then walk through the Portara to Bifrost.",onMenu:open=>{pilot.setActive(!open);pilot.controls.reset();input.reset();},onTraverse:()=>{if(leaving)return;world.pilot=avatar.traits.name;leaving=go("bifrost");}});
    gate.ring.visible=false;S.addChild(exterior,gate.root);
    const portara=S.createNode({geometry:BL.dsbAtmosphere.portara(),position:{x:-45,y:floor,z:-48}});
    S.addChild(exterior,portara);structures.push(portara);
    Object.assign(gate.dialer.position,{x:-40,y:land.heightAt(-40,-43),z:-43});S.addChild(exterior,gate.dialer);structures.push(gate.dialer);
    panel=document.getElementById("dsb-panel");panel.hidden=true;
    danceButton=document.getElementById("dsb-dance");setDancing(false);
    context=document.getElementById("dsb-context");context.textContent="Dial Portara → Bifrost";
    document.body.classList.add("dsb-active");
    yield* BL.buildTasks.pause(slice);
    noderunner=BL.dsbNoderunner.create({root:exterior,land,camera});
    weather=BL.dsbWeather.create({root:exterior,renderer:ctx.renderer,camera,land,water,params,audioFactory:(ctx,master)=>{slide?.connect(ctx,master);islandSound=BL.dsbIslandAudio.connect(ctx,master,noderunner.createAudio(ctx,master));return islandSound;}});
    input.add(noderunner.screenFace,{kind:"dsb-tv"});
    // A ground tap while carrying: the first point down the pointer's ray that meets the floor, if a device fits there.
    // The ray is walked down in quarter metres and the crossing halved eight times, since a slope or a step (the beach
    // and the stoop at VAC 2's door) throws a plane at the Ooga's feet metres off the point clicked.
    const walletFloor=(x,z)=>interiors.active?interiors.walkable(x,z,x,z,0,1,WALLET):land.groundAt(x,z)>BL.dsbCoast.LEVEL&&walkable(x-.15,z,x+.15,z,groundAt(x,z),.5,WALLET);
    const placeWallet=p=>{
      const feet=avatar.root.position.y-avatar.baseY;let above=null,under=null;
      for(let y=feet+3,low=Math.min(feet,BL.dsbCoast.LEVEL)-2;y>=low;y-=.25){if(!input.groundPoint(p.x,p.y,y,walletAt))continue;if(groundAt(walletAt.x,walletAt.z,y)>=y){under=y;break;}above=y;}
      if(under===null)return;
      if(above!==null)for(let k=0;k<8;k++){const y=(above+under)/2;input.groundPoint(p.x,p.y,y,walletAt);if(groundAt(walletAt.x,walletAt.z,y)>=y)under=y;else above=y;}
      input.groundPoint(p.x,p.y,under,walletAt);
      if(walletFloor(walletAt.x,walletAt.z))walkWallet(walletAt.x,walletAt.z,-1);else hud.toast("No room there. Tap open ground.");
    };
    // A tap on the carrying Ooga or the device it holds sets the device down at its feet, half a step ahead (or right
    // under it): the ground under the pointer there is behind the Ooga, often in a wall.
    const placeAtFeet=()=>{
      const p=avatar.root.position,h=avatar.root.rotation.y;
      for(const d of [.5,0]){const x=p.x+Math.sin(h)*d,z=p.z+Math.cos(h)*d;if(walletFloor(x,z)){walkWallet(x,z,-1);return;}}
      hud.toast("No room there. Tap open ground.");
    };
    const tap=hooks.onTap,double=hooks.onDoubleTap;
    const pickSlide=(hit,p)=>!hit&&canPickSlide()&&slide.invite(slide.hitTest(p.x,p.y,collision.solids));
    hooks.onDoubleTap=(hit,p)=>{if(!slide.active&&!pickSlide(hit,p))double(hit,p);};
    hooks.onTap=(hit,p)=>{
      if(slide.active||pickSlide(hit,p))return;
      slide.dismiss();
      if(hit?.owner?.kind==="popper"&&snacks&&!interiors.transitioning){
        if(!snacks.take())hud.toast("Walk up to the popcorn machine.");
        return;
      }
      if(hit?.owner?.kind==="provisions"&&farmerPick&&!interiors.transitioning&&!avatar.camp.seat){farmerMenu.open(hit.owner.route);return;}if(hit?.owner?.kind==="dsb-exit"&&interiors.active){exitHint();return;}if(rescue.onTap(hit))return;if(hit?.owner?.kind==="wallet-blacklight"&&walletsRoom()){toggleWalletLights();return;}if(hit?.owner?.kind==="studio-screen"&&studioRoom()){studioSession.open();return;}const held=wallets.held();if(held>=0&&!hit){placeWallet(p);return;}if(held>=0&&(hit.owner?.kind==="caveman"&&hit.owner.cave===crew.player||hit.owner?.kind==="wallet"&&hit.owner.wallet===held)){placeAtFeet();return;}if(hit?.owner?.kind==="wallet"){if(!wallets.tap(hit.owner.wallet)&&wallets.where(hit.owner.wallet,walletAt))walkWallet(walletAt.x,walletAt.z,hit.owner.wallet);return;}if(hit?.owner?.kind==="wallet-vendor"&&walletsRoom()){openVenue();return;}if(hit?.owner?.kind==="svrn-kiosk"&&svrnRoom()){openVenue();return;}if(hit?.owner?.kind==="big-terminal"&&bigRoom()){openVenue();return;}if(hit?.owner?.kind==="ink-kiosk"&&inkRoom()){openVenue();return;}if(hit?.owner?.kind==="rulers-kiosk"&&shopRoom()){openVenue();return;}if(hit?.owner?.kind==="dsb-tv"){if(nearTv())act();return;}tap?.(hit,p);};
    yield* BL.buildTasks.pause(slice);
    tv=BL.dsbTv.create(noderunner.screen,ctx.renderer,{onTrack:noderunner.onTrack,play:()=>noderunner.audio?.play(),radioStatus:()=>noderunner.audio?.status||"Press Play radio to enable sound",onOpen:open=>{pilot.setActive(!open);pilot.controls.reset();input.reset();}});
    yield* BL.buildTasks.pause(slice);
    nature=yield* BL.dsbNature.createSteps({root:exterior,land,renderer:ctx.renderer,camera,weather},slice);
    yield* BL.buildTasks.pause(slice);
    detail=BL.dsbExterior.create({root:exterior,land,nature});
    yield* BL.buildTasks.pause(slice);
    enrichment=BL.dsbEnrichment.create({root:exterior,land,nature,detail,renderer:ctx.renderer,camera});
    yield* BL.buildTasks.pause(slice);
    town=BL.dsbTown.create({root:exterior,land,nature,detail,enrichment});
    yield* BL.buildTasks.pause(slice);
    olympus=BL.dsbOlympus.create({root:exterior,land,nature,detail,enrichment,renderer:ctx.renderer});
    vacancies=BL.dsbVacancies.create({root:exterior,land,olympus});
    const cove=BL.dsbBeach.build({root:exterior,land,enrichment,nature,structures});
    const slideModels=BL.dsbSlideModels.create({root:exterior,land,structures});
    const dock=slideModels.lift;
    nature.rehome((x,z,r)=>Math.hypot(x-dock.x,z-dock.z)<3.1+r,(x,z,r)=>!enrichment.reserved(x,z,r));
    waterInteraction=BL.dsbWaterInteraction.create({root:exterior,land,water,olympus,enrichment,renderer:ctx.renderer,camera,fx});
    yield* BL.buildTasks.pause(slice);
    beach=BL.dsbBeach.create(cove,{avatar,crew,pilot,hud,fx,camera});
    LANDINGS["coastal-beach"][0]=beach.ball.x;LANDINGS["coastal-beach"][1]=beach.ball.z;
    atmosphere.dress(enrichment,beach.shops);
    yield* BL.buildTasks.pause(slice);
    islandLife=BL.dsbIslandLife.create({root:exterior,land,structures,nature,enrichment,waterInteraction,hud,renderer:ctx.renderer});
    yield* BL.buildTasks.pause(slice);
    slide=BL.dsbSlide.create({models:slideModels,land,noderunner,avatar,pilot,crew,camera,input,fx,waterInteraction,renderer:ctx.renderer});
    collision=BL.dsbCollision.create({land,nature,detail,enrichment,town,olympus,noderunner,vacancies,structures});
    shared.shoulderObstacleActive=collision.solids.isActive;
    shared.shoulderObstacle=(cave,fx,fz,reach,out)=>{
      if(interiors?.active)return false;
      const p=cave.root.position,feet=p.y-cave.baseY;
      if(!collision.solids.shoulderAt(p.x,feet+STEP,p.z,fx,fz,cave.bodyRadius,Math.max(0,cave.bodyHeight-STEP),reach,out,feet+1e-7))return false;
      // Stair treads and low roofs are approached head-on when each short step has support.
      const steps=Math.max(1,Math.ceil(reach/.125));let x=p.x,z=p.z,y=feet;
      for(let i=1;i<=steps;i++){
        const nx=p.x+fx*reach*i/steps,nz=p.z+fz*reach*i/steps;
        if(!walkable(x,z,nx,nz,y,cave.bodyHeight,cave))return true;
        x=nx;z=nz;y=groundAt(x,z,y);
      }
      return false;
    };
    shared.shoulderPropClear=(cave,x,z)=>{
      if(interiors?.active)return true;
      const p=cave.root.position,y=p.y-cave.baseY+1e-5;
      return collision.solids.escapeSegmentClear(p.x,y,p.z,x,y,z,cave.bodyRadius,cave.bodyHeight-1e-5);
    };
    pilot.bind({...shared,crew:waterInteraction.steering(crew,()=>!interiors?.active&&!interiors?.transitioning)});
    yield* BL.buildTasks.pause(slice);
    if(DEBUG&&params.get("net")==="0"&&params.get("screening")==="1")program=BL.maxisEvents.create();
    interiors=BL.dsbInteriors.create({root,exterior,land,weather,
      relocate:(position,yaw,dist)=>{
        pilot.setActive(true);
        if(pilot.player!==avatar)pilot.possess(avatar);
        const doorstep=position===interiors.registry.get("farmer-bills")?.entry;
        // The vacant house across the lane is only a couple of metres away.
        // Look past its eastern corner on arrival, with room for the whole entrance.
        const theater=position===interiors.registry.get("maxis-club")?.entry;
        if((theater||doorstep)&&(!interiorView||interiorView.view==="orbit"||theater&&params.get("view")==="maxis-ticket")){
          // At the shop stay in front of the olive canopy on the west path.
          const distance=theater?7.6:5.35,pitch=theater?.105:.115;
          pilot.navigate({position,yaw:theater?yaw+.74:yaw,pitch,dist:distance,framed:true});
          if(interiorView)pilot.adopt({...interiorView,view:"orbit",relYaw:-Math.PI,distance,pitch},false);
          pilot.setActive(!interiors.transitioning);
          return;
        }
        const first=interiorView?.view==="first-person";
        const pitch=first?interiorView.pitch:doorstep ? .18 : farmerRoom() ? .12 : interiorView?.pitch??.22;
        pilot.navigate({position,target:{x:position.x,y:position.y+1.7,z:position.z},yaw:first?yaw+Math.PI+interiorView.relYaw:yaw,pitch,
          dist:doorstep?5.35:farmerRoom()?dist:interiorView?.distance??dist});
        if(interiorView)pilot.adopt(interiorView, false);
        pilot.setActive(!interiors?.transitioning);
      },
      // An entry or exit leaves the outdoor scope from its request, before the fade or the room's swap.
      lock:on=>{
        if(on){interiorView=pilot.viewState();interiorFocused=pilot.captureControl({}).focused;shareScope();}
        pilot.setActive(!on);pilot.controls.reset();input.reset();hud.el.modeDestination.disabled=on;
        if(!on){if(interiorFocused)pilot.focusAim();pilot.controls.takeMovement();interiorView=null;interiorFocused=false;}
      },
      onChange:(lighting,label)=>{
        toss=null;
        if(exitPick){input.remove(exitPick);exitPick=null;}
        if(interiors.active?.room.exitDoor){exitPick=interiors.active.room.exitDoor;input.add(exitPick,{kind:"dsb-exit"});}
        document.body.classList.toggle("dsb-studio-active",!!studioRoom());document.body.classList.toggle("maxis-club-active",!!maxisRoom());
        if(interiors.active&&avatar.jet){jetpackBeforeInterior=true;crew.removeJetpack(avatar);}
        else if(!interiors.active&&jetpackBeforeInterior){jetpackBeforeInterior=false;crew.wearJetpack(avatar,BL.hubModels.jetpack(),BL.hubModels.jetFlame());}
        crew.clearProjectiles();crew.setWeaponTrigger(false);if(studioScreen){input.remove(studioScreen);studioScreen=null;}
        if(studioRoom()){studioSession?.enter(studioRoom());studioScreen=studioRoom().screen;input.add(studioScreen,{kind:"studio-screen"});}else {studioSession?.leave();}
        leaveSnacks();
        if(maxisRoom()){
          // An isolated rehearsal never joins the room or claims hosting rights.
          if(program){
            const tickets=params.get("view")==="maxis-ticket"&&["127.0.0.1","localhost"].includes(location.hostname);
            show=BL.maxisShow.create({camera,renderer:ctx.renderer,plan:program.plan,
              collect:()=>snacks.take(true),release:()=>{pilot.endLook();if(avatar.camp.seat)crew.standPlayer();},
              exit:tickets?()=>{
                pilot.endLook();
                if(avatar.camp.seat)crew.standPlayer();
                interiors.request(maxisRoom().exit);
              }:null,select:seat=>{
              if(avatar.camp.seat&&!crew.standPlayer())return false;
              return sit(seat);
            },room:maxisRoom(),audio:interiors.audio,reels:BL.maxisReels,pilot,avatar,
              onOpen:on=>{pilot.setActive(!on&&!interiors.transitioning);pilot.controls.reset();input.reset();}});
          }
          if(!show?.ticket)lift=BL.maxisGallery.create({room:maxisRoom(),avatar,pilot,camera,input,
            preview:DEBUG&&!program&&params.get("net")==="0"&&params.get("view")==="maxis-gallery"});
          snacks=BL.maxisSnacks.create({room:maxisRoom(),renderer:ctx.renderer,avatar,camera,crew,wallets,hud,fx,audio:interiors.audio,remotes,show});
          input.add(snacks.popper,{kind:"popper"});
          aimButton.hidden=false;aimButton.disabled=false;aimButton.setAttribute("aria-pressed","false");aimButton.textContent="Aim tomatoes";
        }
        studioProgram.hidden=!!snacks;
        if(shopPick){input.remove(shopPick.screen);shopPick=null;}
        if(shopRoom()){shopMenu?.enter();shopPick=shopRoom();input.add(shopPick.screen,{kind:"rulers-kiosk"});}else shopMenu?.leave();
        if(inkPick){input.remove(inkPick.screen);inkPick=null;}
        requestInkLayout();
        if(inkRoom()){inkMenu?.enter();inkPick=inkRoom();input.add(inkPick.screen,{kind:"ink-kiosk"});}else inkMenu?.leave();
        if(bigPick){input.remove(bigPick.screen);bigPick=null;}
        if(bigRoom()){bigMenu?.enter();bigPick=bigRoom();input.add(bigPick.screen,{kind:"big-terminal"});}else bigMenu?.leave();
        if(memeRoom())memeMenu?.enter();else memeMenu?.leave();
        if(stackchainRoom())stackchainMenu?.enter();else stackchainMenu?.leave();
        clearFarmer();
        const farmer=farmerRoom();
        if(farmer){
          farmerMenu.enter(farmer);farmerPick=farmer.picks;
          if(farmerPick)for(const pick of farmerPick)input.add(pick.node,pick);
        }else farmerMenu.leave();
        document.body.classList.toggle("farmer-active",!!farmer);
        if(farmer)hud.hint(farmer.portal?"Pack at the table or take the red doors to Florida.":"Follow the path to the wind pump and pasture gate.");
        if(svrnPick){input.remove(svrnPick.screen);svrnPick=null;}
        if(svrnRoom()){svrnMenu?.enter();svrnPick=svrnRoom();input.add(svrnPick.screen,{kind:"svrn-kiosk"});}else svrnMenu?.leave();
        if(walletsPick){input.remove(walletsPick.screen);input.remove(walletsPick.blacklightSwitch);walletsPick=null;}
        if(walletsRoom()){walletsPick=walletsRoom();input.add(walletsPick.screen,{kind:"wallet-vendor"});input.add(walletsPick.blacklightSwitch,{kind:"wallet-blacklight"});}
        walletSpace=interiors.active?.definition.parent?BL.dsbInteriors.definitions.length+1:interiors.active?1+BL.dsbInteriors.definitions.findIndex(d=>d.id===interiors.active.room.id):0;walletWalk.on=false;
        if(interiors.active)tv?.close();
        scene.renderOpts=lighting||renderOpts;
        if(interiors.active)hud.setAreaLabel(label);
        else district=""; // Relocation follows this callback. Read the landing once the fade clears.
        hud.setMapViews(interiors.active?{outside:{target:interiors.active.room.exit}}:navigationViews);
        hud.setDestinations(interiors.active?["outside"]:Object.keys(VIEW_NAMES),interiors.active?{outside:"Exit to Chora"}:VIEW_NAMES);
        hud.el.modeDestination.disabled=interiors.transitioning;
        hud.el.modeDestination.title=interiors.active?"Return outside to CHORA":"DSB island · choose a viewpoint";
        hud.el.modeDestinationLabel.textContent=interiors.active?"Map. Return outside to CHORA":"DSB island. Open Map to choose a viewpoint";
        BL.net.setZone(voiceZone());
      }
    });
    yield* BL.buildTasks.pause(slice);
    memeMenu=BL.memeFactoryMenu.create({onOpen:on=>{pilot.setActive(!on&&!interiors.transitioning);pilot.controls.reset();input.reset();crew.setWeaponTrigger(false);}});
    farmerMenu=BL.farmerMenu.create({cue:interiors.audio.cue,onOpen:on=>{pilot.setActive(!on&&!interiors.transitioning);pilot.controls.reset();input.reset();},camera,avatar});
    svrnMenu=BL.svrnMenu.create({onOpen:on=>{pilot.setActive(!on&&!interiors.transitioning);pilot.controls.reset();input.reset();crew.setWeaponTrigger(false);}});
    rescue=yield* BL.rescueDsb.attachSteps({root,crew,input,hud,fx,pilot,interiors,vacancies,land,groundAt,walkable,flyable,camera,renderer:ctx.renderer,world},slice);
    walletsMenu=BL.walletsMenu.create({onTake:takeWallet,onOpen:on=>{pilot.setActive(!on&&!interiors.transitioning);pilot.controls.reset();input.reset();crew.setWeaponTrigger(false);}});
    wallets=BL.walletBombs.create({root,crew,fx,hud,groundAt:(x,z,feet)=>groundAt(x,z,feet,undefined,WALLET),bounds:()=>interiors.active?.room.bounds||null,addTarget:(node,owner,opts)=>input.add(node,owner,opts),removeTarget:node=>input.remove(node),pickGeometry:BL.walletsRoom.PICK,muted:()=>weather.shared.state.muted,
      // Signed in, the devices are shared with the players in the same zone (net.js sendWallet, subscribeWallets).
      send:m=>BL.net.sendWallet(m),now:()=>BL.net.serverNow(),
      remoteAt:id=>{const list=remotes.actors();for(let k=0;k<list.length;k++)if(list[k].id===id)return list[k];return null;}});
    unheardWallets=BL.net.subscribeWallets(m=>wallets.heard(m));
    // The carry line names the device and its seconds; the Throw button beside it is the phone's way to throw.
    const touch=matchMedia("(pointer: coarse)").matches;walletLines=BL.walletBombs.LOOKS.map(l=>Array.from({length:BL.walletBombs.FUSE+1},(_,s)=>`Carrying ${l.name} · ${s} s · ${touch?"Tap":"Click"} the ground to place ·`));
    walletTools=document.createElement("p");walletTools.className="wallet-carry";walletTools.hidden=true;walletText=document.createElement("span");
    const throwButton=document.createElement("button");throwButton.type="button";throwButton.className="wallet-throw";throwButton.textContent="Throw";throwButton.title="Throw it (Y)";throwButton.onclick=()=>{throwButton.blur();wallets.throwCarried();};
    walletTools.append(walletText," ",throwButton);document.body.appendChild(walletTools);walletLine=null;walletSpace=0;walletWalk.on=false;
    stackchainMenu=BL.stackchainMenu.create({onOpen:on=>{pilot.setActive(!on&&!interiors.transitioning);pilot.controls.reset();input.reset();crew.setWeaponTrigger(false);}});
    studioSession=BL.studioSession.create({onSeatRejected:()=>{if(studioRoom()&&Number.isInteger(avatar.camp.seat?.studioId)){crew.standPlayer();pilot.exitClose();pilot.showAct();BL.net.poseNow();sharePresence();hud.toast("That Studio seat is unavailable. Choose another.");}},onOpen:on=>{pilot.setActive(!on&&!interiors.transitioning);pilot.controls.reset();input.reset();crew.setWeaponTrigger(false);}});
    shopMenu=BL.withoutRulersMenu.create({onOpen:on=>{pilot.setActive(!on&&!interiors.transitioning);pilot.controls.reset();input.reset();crew.setWeaponTrigger(false);}});
    shopTools=document.createElement("div");shopTools.className="rulers-tools";shopTools.hidden=true;
    const shopButton=document.createElement("button");shopButton.type="button";shopButton.textContent="Browse Without Rulers";shopButton.onclick=openVenue;shopTools.appendChild(shopButton);document.body.appendChild(shopTools);
    inkMenu=BL.proofOfInkMenu.create({onOpen:on=>{pilot.setActive(!on&&!interiors.transitioning);pilot.controls.reset();input.reset();crew.setWeaponTrigger(false);}});
    bigMenu=BL.bigBitcoinMenu.create({action:context,onOpen:on=>{pilot.setActive(!on&&!interiors.transitioning);pilot.controls.reset();input.reset();crew.setWeaponTrigger(false);}});
    inkTools=document.createElement("div");inkTools.className="ink-tools";inkTools.hidden=true;
    const inkButton=document.createElement("button");inkButton.type="button";inkButton.textContent="Browse Proof of Ink";inkButton.onclick=openVenue;inkTools.appendChild(inkButton);document.body.appendChild(inkTools);
    inkLayoutObserver=new ResizeObserver(requestInkLayout);
    yield* BL.buildTasks.pause(slice);
    for(const el of [document.getElementById("act"),document.querySelector(".bottom-hud"),document.documentElement])inkLayoutObserver.observe(el);
    window.addEventListener("resize",requestInkLayout,{signal:ctx.signal});requestInkLayout();
    studioTools=document.createElement("div");studioTools.className="dsb-studio-tools";studioTools.hidden=true;
    const tomato=document.createElement("button");tomato.type="button";tomato.textContent=matchMedia("(pointer: coarse)").matches?"Throw tomato":"Throw tomato · T";tomato.onclick=()=>{tomato.blur();throwTomato();};studioTools.appendChild(tomato);
    aimButton=document.createElement("button");aimButton.type="button";aimButton.hidden=true;
    aimButton.onclick=()=>{aimButton.blur();if(snacks&&!interiors.transitioning)snacks.toggle();};
    studioTools.appendChild(aimButton);
    studioProgram=document.createElement("button");studioProgram.type="button";studioProgram.textContent="Studio screen / audio";studioProgram.onclick=()=>{if(studioRoom())studioSession.open();};studioTools.appendChild(studioProgram);
    document.body.appendChild(studioTools);
    studioReview=false;maxisReview=false;shopReview=false;shopMenuReview=0;inkReview=false;inkMenuReview=0;
    bigReview=false;bigMenuReview=0;memeReview=false;contextReview=false;stackchainReview=false;svrnReview=false;walletsReview=false;
    scene.renderOpts=renderOpts;
    Object.assign(scene,{root,camera,input,setInterior:weather.setInterior,debug:{get audio(){return entrance?.audio;},weather:weather.shared,renderOpts,daylight:clock,camera,pilot,crew,controls:pilot.controls,hud,dsb:{get screening(){return show?.stats();},get snacks(){return snacks?.stats();},get presence(){return {zone:BL.net.state.zone,body:crew.player?.traits.name||null,...remotes.stats()};},land,vacancies,islandLife,get islandSound(){return islandSound;},beach,slide,water,waterInteraction,weather,nature,detail,enrichment,groundAt:(x,z,feet)=>groundAt(x,z,feet,undefined,avatar),get town(){return town;},get atmosphere(){return atmosphere;},get entrance(){return entrance;},get olympus(){return olympus;},noderunner,tv,studioSession,remotes,shopMenu,inkMenu,bigMenu,memeMenu,stackchainMenu,svrnMenu,farmerMenu,get wallets(){return wallets?.debug;},walletsMenu,takeWallet,get walletLine(){return walletLine;},get walletWalk(){return walletWalk.on?[walletWalk.x,walletWalk.z,walletWalk.slot]:null;},get rescue(){return rescue?.debug;},menuZone,openVenue,interiors,exterior,setInterior:weather.setInterior,gate,avatar,get phase(){return interiors?.active?"interior":"land";},overview:OVERVIEW}}});
    walk();
    // A reload of this tab stands where the Ooga stood, in the venue it stood in (visit-spot.js), while the floor is
    // still there to walk on from; a venue whose floor is not is entered at its door. A venue's own address (routes.js,
    // its id as the place) opens inside it, at the spot its door lets a visitor in.
    const stood=ctx.from===null?BL.visitSpot.take("dsb",ctx.place||""):null;
    if(DEBUG&&params.get("view")==="slide")pilot.navigate(slide.padView);
    else if(ctx.place==="farmer-bills"&&params.get("view")==="farmer-door")interiors.review("farmer-bills",false);
    else if(stood&&(!stood.place||interiors.restore(stood.place))&&Math.abs(groundAt(stood.x,stood.z,stood.y,stood.y,avatar)-stood.y)<.05&&BL.visitSpot.holds(stood,walkable,avatar))
      pilot.navigate({position:stood,yaw:stood.yaw-Math.PI,pitch:.22,dist:interiors.active?interiors.active.room.followDistance:7});
    else if(ctx.place)interiors.restore(ctx.place);
    unsubscribeAccount=BL.net.subscribe(accountChanged);accountChanged();
    yield* BL.buildTasks.pause(slice);
    if(ctx.from==="bifrost"||DEBUG&&params.has("entrance"))entrance=BL.dsbEntrance.create({root,camera,avatar,pilot,fx,exterior,scene,renderOpts,land,gate,hold:on=>{held=on;},muted:()=>weather.shared.state.muted,onArrive:walk,onLeave:exitHint});
    if(DEBUG&&params.get("view")==="clearing") {
      const p=land.marks.clearing;
      pilot.navigate({position:{x:p.x,y:p.y,z:p.z},yaw:-2.4,pitch:.22,dist:7});
    }
    if(DEBUG&&params.get("view")==="noderunner")pilot.navigate({position:noderunner.review,yaw:noderunner.building.yaw,pitch:-.105,dist:7.18});
    if(DEBUG&&params.get("view")==="chora")pilot.goPreset("chora");
    if(DEBUG&&params.get("view")==="portara"){
      pilot.goPreset("portara");
      if(params.get("portal")==="active")gate.activate();
    }
    if(DEBUG&&(BL.dsbIslandLife.VIEWS[params.get("view")]||BL.dsbEnrichment.REVIEWS[params.get("view")]||BL.dsbVacancies.REVIEWS[params.get("view")]||BL.walletsRoom.VIEWS[params.get("view")]||BL.rescueRoom.VIEWS[params.get("view")]))pilot.goPreset(params.get("view"));
    if(DEBUG&&params.get("view")?.startsWith("water-")){
      const view=params.get("view"),depths={"water-dry":-.65,"water-ankle":avatar.bodyHeight*.12,"water-knee":avatar.bodyHeight*.3,"water-waist":avatar.bodyHeight*.5,"water-chest":avatar.bodyHeight*.7,"water-head":BL.dsbCoast.maxDepth(avatar)-.15,"water-swash":0};
      if(Object.hasOwn(depths,view)){
        let lo=69,hi=97;for(let i=0;i<28;i++){const z=(lo+hi)/2;if(BL.dsbCoast.LEVEL-land.heightAt(20,z)<depths[view])lo=z;else hi=z;}
        const z=(lo+hi)/2;pilot.navigate({position:{x:20,y:land.heightAt(20,z),z},yaw:Math.PI,pitch:.16,dist:view==="water-swash"?10:5});
      }else if(view==="water-rocks")pilot.navigate({position:{x:72,y:land.heightAt(72,45),z:45},yaw:Math.PI/2,pitch:.25,dist:13});
      else if(view==="water-pier-west"||view==="water-pier-east"){
        const d=land.harborDecks.find(p=>p.id===view.slice(11));
        pilot.navigate({position:{x:d.x,y:land.groundAt(d.x,42),z:42},yaw:Math.PI,pitch:.16,dist:5});
      }
      else if(view==="water-harbor")pilot.goPreset("coastal-harbor");
      else if(view==="water-falls"||view==="water-pool")pilot.goPreset(view);
    }
    if(params.get("overview")==="1")overviewView();
    if(!entrance&&params.get("shop")==="farmer-bills")interiors.review("farmer-bills",params.get("view")!=="farmer-door");
    if(DEBUG&&(params.get("view")==="svrn-door"||params.get("interior")==="svrn-society"))interiors.review("svrn-society",params.get("interior")==="svrn-society");
    if(DEBUG&&(params.get("view")==="rescue-door"||params.get("interior")==="puppy-rescue"))interiors.review("puppy-rescue",params.get("interior")==="puppy-rescue");
    if(DEBUG&&(params.get("view")==="wallets-door"||params.get("interior")==="free-wallets"))interiors.review("free-wallets",params.get("interior")==="free-wallets");
    if(DEBUG&&(params.get("view")==="stackchain-door"||params.get("interior")==="stackchain-magazine"))interiors.review("stackchain-magazine",params.get("interior")==="stackchain-magazine");
    if(DEBUG&&(params.get("view")==="meme-factory"||params.get("interior")==="meme-factory"))interiors.review("meme-factory",params.get("interior")==="meme-factory");
    if(DEBUG&&(params.get("view")==="maxis-door"||params.get("interior")==="maxis-club"))interiors.review("maxis-club",params.get("interior")==="maxis-club");
    if(DEBUG&&(params.get("view")==="rulers-door"||params.get("interior")==="without-rulers"))interiors.review("without-rulers",params.get("interior")==="without-rulers");
    if(DEBUG&&(params.get("view")==="ink-door"||params.get("interior")==="proof-of-ink"))interiors.review("proof-of-ink",params.get("interior")==="proof-of-ink");
    if(DEBUG&&(params.get("view")==="big-door"||params.get("interior")==="big-bitcoin"))interiors.review("big-bitcoin",params.get("interior")==="big-bitcoin");
    if(DEBUG&&(params.get("view")==="studio-door"||params.get("interior")==="dsb-studio"))interiors.review("dsb-studio",params.get("interior")==="dsb-studio");
  };
  const update=(dt,time)=>{
    if(leaving)return;
    if(entrance?.update(dt,time)){sharePresence();remotes.update(dt);return;}sampleDaylight();renderOpts.time=time;if(!interiors.active){water.update(time);gate.update();}interiors.update(dt);interiors.active?.room.updateNeon?.(time);
    const cat=interiors.rooms.get("dsb-studio")?.zuzu;if(cat)cat.update(time,studioRoom()&&!interiors.transitioning&&crew.player===avatar&&avatar.root.visible?avatar.root.position:null,weather.shared.state.muted);
    collision.sync();
    if((DEBUG||studioTour)&&!studioReview&&studioRoom()&&!interiors.transitioning){
      studioReview=true;const room=studioRoom(),view=params.get("view");
      if(view==="studio-seat")sit(room.seats[19]);
      if(view==="studio-host")sit(room.hostSeat);
      if(view==="studio-toilet")sit(room.privateSeats[0]);
      else if(view==="studio-rest")sit(room.privateBed);
      else if(Object.hasOwn(room.reviews,view)){
        pilot.navigate(room.reviews[view]);
        if(studioTour&&(view==="studio-reveal"||view==="studio-records"||view==="studio-harbour"||view==="studio-private-bed"))pilot.enterClose();
      }
      else if(view==="studio-mic")pilot.navigate({position:{x:8,y:.6,z:-10.9},yaw:0,pitch:.12,dist:3});
      else if(view==="studio-jukebox")pilot.navigate({position:room.jukeboxAt,yaw:Math.PI,pitch:.12,dist:3});
      else if(view==="studio-reveal")pilot.navigate({position:{x:0,y:3,z:8.5},yaw:0,pitch:.24,dist:4});
      else if(view==="studio-balcony")pilot.navigate({position:{x:13.5,y:3,z:7.5},yaw:.45,pitch:.12,dist:3});
      else if(view==="studio-stage")pilot.navigate({position:{x:-1,y:0,z:-5.8},yaw:0,pitch:-.1,dist:5});
    }
    if(DEBUG&&!maxisReview&&maxisRoom()&&!interiors.transitioning){
      maxisReview=true;const room=maxisRoom(),view=params.get("view");
      if(room.gallery.standing){
        pilot.navigate({position:{x:-11.47,y:7.15,z:11.79},yaw:-.78,pitch:.14,dist:3,framed:true});
        pilot.enterClose();
      }else if(view==="maxis-seat")sit(room.seats[show?32:34]);
      else if(show&&view==="maxis-host"){
        pilot.navigate({position:{x:-1.6,y:2.4,z:6.25},yaw:0,pitch:.13,dist:3});
        show.screenView();
      }
      else if(room.reviews[view]){pilot.navigate(room.reviews[view]);if(view==="maxis-popcorn")pilot.enterClose();}
    }
    if(DEBUG&&!shopReview&&shopRoom()&&!interiors.transitioning){
      shopReview=true;const room=shopRoom(),view=params.get("view");
      if(view==="rulers-seat")sit(room.seats[0]);else if(room.reviews[view])pilot.navigate(room.reviews[view]);
      if(view==="rulers-menu"){pilot.navigate(room.reviews["rulers-kiosk"]);shopMenuReview=1;}
    }
    if(DEBUG&&!inkReview&&inkRoom()&&!interiors.transitioning){
      inkReview=true;const room=inkRoom(),view=params.get("view");
      if(view==="ink-seat")sit(room.seats[1]);else if(room.reviews[view])pilot.navigate(room.reviews[view]);
      if(view==="ink-catalog"){pilot.navigate(room.reviews["ink-kiosk"]);inkMenuReview=1;}
    }
    if(DEBUG&&!bigReview&&bigRoom()&&!interiors.transitioning){
      bigReview=true;const room=bigRoom(),view=params.get("view");
      if(view==="big-seat")sit(room.seats[0]);else if(room.reviews[view])pilot.navigate(room.reviews[view]);
      if(view==="big-info"){pilot.navigate(room.reviews["big-terminal"]);bigMenuReview=1;}
    }
    if(DEBUG&&!memeReview&&memeRoom()&&!interiors.transitioning){
      memeReview=true;const room=memeRoom(),view=params.get("view");
      if(view==="meme-seat")sit(room.seats[0]);else if(room.reviews[view])pilot.navigate(room.reviews[view]);
    }
    if(DEBUG&&!svrnReview&&svrnRoom()&&!interiors.transitioning){
      svrnReview=true;const room=svrnRoom(),view=params.get("view");
      if(view==="svrn-seat")sit(room.seats[0]);else if(room.reviews[view])pilot.navigate(room.reviews[view]);
    }
    if(DEBUG&&!walletsReview&&walletsRoom()&&!interiors.transitioning){
      walletsReview=true;const room=walletsRoom(),view=params.get("view");
      if(room.reviews[view])pilot.navigate(room.reviews[view]);
      if(view==="wallets-dialog"){pilot.navigate(room.reviews["wallets-machine"]);walletsMenu.open();}
    }
    if(DEBUG&&!stackchainReview&&stackchainRoom()&&!interiors.transitioning){
      stackchainReview=true;const room=stackchainRoom(),view=params.get("view");
      if(view==="stackchain-seat")sit(room.seats[0]);else if(room.reviews[view])pilot.navigate(room.reviews[view]);
    }
    if(DEBUG&&!contextReview&&!interiors.transitioning&&params.has("menu")){
      const room=interiors.active?.room,review=params.get("menu"),zone=room?.menuZones.find(z=>z.route===review);
      if(room&&venueMenu()){
        contextReview=true;
        if(zone){
          // Review links stand on a walkable part of the semantic zone, never inside its display.
          let position=null;
          for(let radius=0;radius<6&&!position;radius+=.5)for(let a=0;a<16&&!position;a++){
            const x=zone.x+Math.cos(a*Math.PI/8)*radius,z=zone.z+Math.sin(a*Math.PI/8)*radius,y=room.groundAt(x,z);
            if(interiors.walkable(x,z,x,z,y,avatar.bodyHeight,avatar)&&BL.dsbMenuZones.resolve(room,{x,z}).route===review)position={x,y,z};
          }
          if(position)pilot.navigate({position,yaw:0,pitch:.12,dist:3});
        }
        openVenue();
      }else if(!room&&nearTv()){contextReview=true;tv.open(["radio","jukebox"].includes(review)?review:"main");}
    }
    bigMenu.layout();
    inkTools.hidden=true;
    shopTools.hidden=true;
    studioTools.hidden=!(studioRoom()||maxisRoom())||interiors.transitioning;
    studioSession.setMuted(weather.shared.state.muted);studioSession.update(dt);
    Object.assign(before,avatar.root.position);before.y+=avatar.bodyHeight/2-avatar.baseY;
    noderunner.releasePose();snacks?.releasePose();wallets.releasePose();
    const studio=studioRoom(),throwing=studio&&!interiors.transitioning&&updateStage(studio,dt);
    if(!interiors.active)slide.update(dt,time);
    lift?.update(dt,!interiors.transitioning&&!gate.isOpen&&!menuOpen()&&!leaving);
    if(!lift?.busy&&!slide.active&&!throwing&&!gate.isOpen&&!menuOpen()&&!interiors.transitioning){if(!show?.ticket)pilot.readInput(dt);steerWallet(dt);if(crew.player===avatar&&!interiors.transitioning)crew.update(dt,time);if(!interiors.active&&deepWaterReturn()){Object.assign(before,avatar.root.position);before.y+=avatar.bodyHeight/2-avatar.baseY;}pilot.update(dt);}
    wallets.update(dt,time,walletSpace);showWalletLine();
    // A blast's flash leads the Chora's point lights for its moment (the lamp it displaces goes last); the store keeps
    // a slot for it after its own lamps.
    if(!interiors.active&&renderOpts.lightCount<BL.glRenderer.POINT_LIGHT_CAPACITY&&wallets.flashing){renderOpts.lights.copyWithin(renderOpts.lightCount*8,0,8);wallets.flashLight(renderOpts.lights,0);renderOpts.lightCount++;}
    const store=walletsRoom();if(store){const watched=crew.player||avatar;store.flicker(time,watched.root.position,watched.bodyHeight*.75-watched.baseY,interiors.transitioning?null:watched);store.lighting.lightCount=store.lamps+(wallets.flashLight(store.lighting.lights,store.lamps)?1:0);}
    // Pose the Oogas first so adopted dogs draw this frame's jetpack gauges.
    slide.releaseGuests();
    remotes.update(dt);
    slide.showGuests(!interiors.active&&!interiors.transitioning?remotes:null,dt);
    if(studio&&!interiors.transitioning)studio.security(dt,time,stageLive(),toss||guestToss);
    guestToss=null;
    rescue.update(dt,time,renderOpts.day);
    if(bigMenuReview>0){bigMenuReview=Math.max(0,bigMenuReview-dt);if(bigMenuReview===0&&bigRoom())bigMenu.open();}
    if(inkMenuReview>0){inkMenuReview=Math.max(0,inkMenuReview-dt);if(inkMenuReview===0&&inkRoom())inkMenu.open();}
    if(shopMenuReview>0){shopMenuReview=Math.max(0,shopMenuReview-dt);if(shopMenuReview===0&&shopRoom())shopMenu.open();}
    if(studioRoom()&&!interiors.transitioning)interiors.audio.setDucked(studioSession.playing);
    Object.assign(after,avatar.root.position);after.y+=avatar.bodyHeight/2-avatar.baseY;
    if(!interiors.active&&!interiors.transitioning&&!slide.active&&crew.player===avatar&&gate.traverse(before,after,avatar.bodyRadius,1,avatar.bodyHeight))return;
    detail.update(renderOpts.lampFactor);olympus.update(dt,renderOpts.lampFactor);weather.update(dt,renderOpts);waterInteraction.update(dt,time,!slide.active&&crew.player===avatar?avatar:null,!interiors.active&&!interiors.transitioning);atmosphere.update(time,renderOpts,!interiors.active);tv.update(tvSeen());if(!interiors.active){nature.update(dt,time);enrichment.update(time,renderOpts.lampFactor,weather.state.wind.strength,reduced.matches,renderOpts.blockSky);}
    const farmer=farmerRoom();
    if(farmer){farmer.update(dt,time,avatar.root.position);farmerMenu.update();}
    const nearDoor=interiors.target(avatar.root.position),door=interiors.target(avatar.root.position,avatar.root.rotation.y);
    program?.outside(!interiors.active&&!interiors.transitioning&&nearDoor?.id==="maxis-club");
    const nearbySeat=seatRoom()?seatNear():null,zone=menuZone();
    const here=atBeach();
    if(inCove!==here){
      inCove=here;document.body.classList.toggle("dsb-cove",here);
    }
    if(!interiors.active&&!interiors.transitioning&&!held&&!slide.active&&crew.player===avatar){
      const next=districtAt(avatar.root.position,here);
      if(next!==district){district=next;hud.setAreaLabel(next);}
    }
    beach.update(dt,time,here);
    if(!interiors.active){
      islandLife.update(time,clock.hour,clock.dayOfYear,renderOpts,reduced.matches);
      islandSound?.update(avatar.root.position,renderOpts.day,weather.state.precipitation);
    }
    const outsideLabel=here?beach.near()?.label:!interiors.active?islandLife.path.label(avatar.root.position):null;
    const studioLabel=crew.sleeping?"Wake up":avatar.camp.seat?"Stand up":snacks?.near()?(snacks.full?"Return popcorn":"Get popcorn"):nearbySeat?(nearbySeat===studioRoom()?.privateBed?"Rest on bed":nearbySeat.kind==="chair"&&studioRoom()?.privateSeats?.includes(nearbySeat)?"Sit at Yellow's desk":"Sit"):nearBlacklight()?(walletsRoom().blacklightMode?"Turn blacklights off":"Turn blacklights on"):!nearDoor&&zone?zone.label:outsideLabel;
    const available=canSlide(),atSlide=available&&nearSlide();
    if(!available&&slide.offered)slide.dismiss();
    context.classList.toggle("slide-board",atSlide);
    document.body.classList.toggle("dsb-boarding",available&&!pilot.looking&&slide.atDock(7));
    const label=atSlide?slide.label:studioLabel||(door&&door===farmer?.portal?door.label:door?.parent?"Return to shop":nearTv()?"Open DSB TV":door?`${interiors.active?"Exit":"Enter"} ${door.label||door.building.name}`:"Dial Portara → Bifrost");
    if(context.textContent!==label){
      context.textContent=label;
      context.classList.toggle("sea-rose-action",!here&&label===outsideLabel);
      context.classList.toggle("farmer-entry",!interiors.active&&door?.id==="farmer-bills");
    }
    context.classList.toggle("maxis-entry",!interiors.active&&door?.id==="maxis-club");
    context.classList.toggle("ink-context-browse",!!inkRoom()&&!!zone&&!nearbySeat&&!door);
    if(inkLayoutPending&&inkRoom()){inkLayoutPending=false;layoutInkBrowse();}
    footsteps.update(crew.player);
    // Resolve Maxis impacts against this frame's remote poses before adding local recoil.
    if(snacks&&!interiors.transitioning){
      show?.update(dt,weather.shared.state.muted||BL.sound.muted);
      snacks.update(dt);
      const disabled=show?.policy.tomatoes===false;
      if(aimButton.disabled!==disabled)aimButton.disabled=disabled;
      const title=aimButton.disabled?"Tomatoes off":snacks.aiming?"Stop aiming":"Aim tomatoes";
      if(aimButton.textContent!==title){aimButton.textContent=title;aimButton.setAttribute("aria-pressed",String(snacks.aiming));}
    }
    if(!lift?.busy&&crew.player===avatar&&!leaving&&!interiors.transitioning&&!gate.isOpen&&!slide.active)BL.visitSpot.note("dsb",interiors.active?interiors.active.definition.id:"",avatar);
    context.hidden=!!avatar.camp.seat||slide.offered||slide.active||!!show?.ticket||crew.player!==avatar||pilot.looking||interiors.transitioning||gate.isOpen||menuOpen()||(!atSlide&&!studioLabel&&!nearTv()&&!door&&(interiors.active||!nearGate()));
    const danceFloor=!slide.active&&nearTv()&&crew.player===avatar&&!gate.isOpen&&!leaving&&!avatar.camp.seat&&wallets.held()<0&&!avatar.jet?.thrust&&!avatar.hop;
    danceButton.hidden=context.hidden||!danceFloor;
    if(dancing&&(!danceFloor||pilot.moving))setDancing(false);
    sharePresence();
    const circle=noderunner.update(dt,avatar.root.position,weather.state,renderOpts.lampFactor,dancing?avatar:null,danceMove(),!interiors.active&&!interiors.transitioning?remotes:null);
    if(!danceButton.hidden&&!dancing){
      const invite=circle||tv.requested?"Join the circle":"Join the Dance";
      if(danceButton.textContent!==invite)danceButton.textContent=invite;
    }
    fx.update(dt);
  };
  const leave=()=>{
    islandLife.dispose();islandLife=islandSound=null;
    const canvas=document.getElementById("scene");
    canvas.removeEventListener("pointerdown",boardPointer,true);
    canvas.removeEventListener("pointerup",boardPointer,true);
    canvas.removeEventListener("pointercancel",boardPointer,true);press=null;
    document.body.classList.remove("dsb-boarding");
    slide.dispose();slide=null;context.classList.remove("slide-board");
    world.pilot=pilot.player?pilot.player.traits.name:null;
    BL.net.state.localOffset=null;
    unsubscribeAccount();unsubscribeAccount=null;BL.net.setBody(null);BL.net.setZone("scene-transition");
    leaveSnacks();program?.dispose();program=null;aimButton=studioProgram=null;
    document.removeEventListener("focusin",sheetFocus);remotes.dispose();remotes=null;footsteps.dispose();footsteps=null;
    inkLayoutObserver.disconnect();inkLayoutObserver=null;window.removeEventListener("resize",requestInkLayout);
    context.classList.remove("ink-context-browse","maxis-entry","sea-rose-action");
    memeMenu.dispose();memeMenu=null;
    clearFarmer();farmerMenu.dispose();farmerMenu=null;context.classList.remove("farmer-entry");
    svrnMenu.dispose();svrnMenu=null;if(svrnPick){input.remove(svrnPick.screen);svrnPick=null;}
    rescue.dispose();rescue=null;
    walletsMenu.dispose();walletsMenu=null;if(walletsPick){input.remove(walletsPick.screen);input.remove(walletsPick.blacklightSwitch);walletsPick=null;}unheardWallets();unheardWallets=null;wallets.dispose();wallets=null;walletTools.remove();walletTools=walletText=walletLines=walletLine=null;walletWalk.on=false;
    stackchainMenu.dispose();stackchainMenu=null;
    bigMenu.dispose();bigMenu=null;if(bigPick){input.remove(bigPick.screen);bigPick=null;}
    inkMenu.dispose();inkMenu=null;inkTools.remove();inkTools=null;if(inkPick){input.remove(inkPick.screen);inkPick=null;}
    shopMenu.dispose();shopMenu=null;shopTools.remove();shopTools=null;if(shopPick){input.remove(shopPick.screen);shopPick=null;}
    if(studioScreen){input.remove(studioScreen);studioScreen=null;}toss=null;studioSession.dispose();studioSession=null;studioTools.remove();studioTools=null;
    if(exitPick){input.remove(exitPick);exitPick=null;}
    danceButton.hidden=true;danceButton=null;dancing=false;
    input.remove(noderunner.screenFace);tv.dispose();tv=null;interiors.dispose();interiors=null;collision.dispose();collision=null;beach.dispose();beach=null;exterior=null;scene.renderOpts=renderOpts;
    noderunner.dispose();noderunner=null;
    entrance?.dispose();entrance=null;waterInteraction.dispose();waterInteraction=null;vacancies.dispose();vacancies=null;olympus.dispose();olympus=null;town.dispose();town=null;atmosphere.dispose();atmosphere=null;enrichment.dispose();enrichment=null;detail.dispose();detail=null;nature.dispose();nature=null;weather.dispose();weather=null;gate.dispose();crew.unparkWeapons(avatar);pilot.dispose();crew.dispose();fx.dispose();const targets=input.targetCount;input.dispose();hud.dispose();context.hidden=true;
    district="CHORA";inCove=false;document.body.classList.remove("dsb-active","dsb-cove","farmer-active","dsb-studio-active","maxis-club-active");while(root.children.length)S.removeChild(root,root.children[root.children.length-1]);
    lamps.length=0;renderOpts.lightCount=0;clock=null;water=renderOpts.dsbWater=renderOpts.blockSky=null;
    navigationViews=interiorView=null;interiorFocused=false;scene.setInterior=scene.debug=scene.input=null;land=avatar=crew=pilot=gate=fx=hud=input=game=null;return {targets};
  };
  // ₿IFRÖST's deferred code (the poker room's, for its window) did not arrive: DSB Land stays, and its ways home work again.
  Object.assign(scene,{enter,enterSteps,update,stay:()=>{leaving=false;},leave,onKey:e=>{
    if(lift?.onKey(e))return true;
    if(slide?.offered&&e.key==="Escape"){slide.dismiss();return true;}
    if(slide?.active){if(e.key==="Escape")slide.finish();else if(e.key==="Enter"&&e.target?.tagName!=="BUTTON")slide.skipLift();else if(e.key.toLowerCase()==="m")mute();return true;}
    if(show?.open){if(e.key==="Escape")show.close();return true;}if(farmerMenu?.isOpen){if(e.key==="Escape")farmerMenu.close();return true;}if(studioSession?.isOpen){if(e.key==="Escape")studioSession.close();return true;}if(entrance?.onKey(e))return true;if(rescue?.onKey(e))return true;if(walletsMenu?.isOpen){if(e.key==="Escape")walletsMenu.close();return true;}if(BL.controls.matches(e,"throwWallet")&&!e.repeat&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&wallets.throwCarried()){e.preventDefault();return true;}if(svrnMenu?.isOpen){if(e.key==="Escape")svrnMenu.close();return true;}if(stackchainMenu?.isOpen){if(e.key==="Escape")stackchainMenu.close();return true;}if(memeMenu?.isOpen){if(e.key==="Escape")memeMenu.close();return true;}if(tv?.isOpen){if(e.key==="Escape")tv.close();return true;}if(bigMenu?.isOpen){if(e.key==="Escape")bigMenu.close();return true;}if(inkMenu?.isOpen){if(e.key==="Escape")inkMenu.close();return true;}if(shopMenu?.isOpen){if(e.key==="Escape")shopMenu.close();return true;}if(e.key==="0"&&!e.repeat&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&!leaving&&!gate.isOpen&&!interiors.transitioning)return pilot.resetCamera();if(BL.controls.matches(e, "view")&&!e.repeat&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&modeAction("mode-toggle")){e.preventDefault();return true;}if(BL.controls.matches(e,"tomato")&&seatRoom()){throwTomato();return true;}if(tv?.isOpen){if(e.key==="Escape")tv.close();return true;}if(e.key.toLowerCase()==="m"){mute();return true;}if(BL.controls.matches(e, "jetpack")&&!e.repeat)return toggleJetpack();if(e.key==="Escape"&&!gate.isOpen)return escapeView();return !leaving&&!gate.isOpen&&!interiors.transitioning&&BL.crew.signatureKeyDown(e,crew);},overlay:dt=>{const dpr=Math.min(devicePixelRatio||1,2),w=Math.round(overlayCanvas.parentElement.clientWidth*dpr),h=Math.round(overlayCanvas.parentElement.clientHeight*dpr);if(overlayCanvas.width!==w||overlayCanvas.height!==h){overlayCanvas.width=w;overlayCanvas.height=h;BL.fx.fitOverlay(overlayCanvas,w/dpr,h/dpr);}overlayCanvas.getContext("2d").setTransform(dpr,0,0,dpr,0,0);fx.drawOverlay(dt,drawExtra);},stats:()=>({targets:input.targetCount,tweens:0,...remotes.stats(),...rescue.stats(),...wallets.stats()}),liveGeometry:set=>{remotes.liveGeometry(set);if(avatar)set.add(avatar.headOpen).add(avatar.headClosed);},onDonation:(donation,counted=null)=>{game.recordDonation(donation,counted&&counted.exact);world.level=Math.min(BL.pile.MAX_BANANAS,world.level+(counted?counted.exact:BL.game.bananasFor(donation.sats)));},onLootCleared:()=>{}});
  // The menu's Leave (game-menu.js): the HUD's own `leave`, named for where it goes.
  scene.wayOut=()=>null;
  scene.controlsHelp = touch => {
    const H = BL.controlsHelp, help = BL.crew.signatureHelp(pilot.controlsHelp(touch, ["jetpack"]), pilot.player, touch);
    if (seatRoom()) help.rows.push(H.row(touch ? [] : BL.controls.shortcutKeys("tomato"), "Throw tomato", touch ? "Throw tomato button" : ""));
    if (walletTools && !walletTools.hidden) help.rows.push(H.row(touch ? [] : BL.controls.shortcutKeys("throwWallet"), "Throw carried wallet", touch ? "Throw button" : ""), H.row([], "Place carried wallet", touch ? "Tap ground" : "Click ground"));
    help.title = "DSB Land · " + help.title; return help;
  };
  scene.navigationLooking = () => !!pilot?.looking;
  scene.navigationReturn = () => pilot?.endLook();
  scene.navigationStatus = () => scene.navigationReady ? "" : "Finish the current interaction first.";
  // Bearings end on the path, not at a camera target above a roof or open
  // water. These use the existing map arrow and never steer the visitor.
  const LANDINGS={
    "evening-gate":[-35.85,-43,"Face west toward the marble gate"],
    fishers:[-43,64,"Watch the catch arrive in late afternoon"],
    panigyri:[-57.47,35.82,"Join the dance at the booth"],
    "sea-rose":[74.7,15.4,"Read the sea rose"],
    portara:[-43,-43,"Use the dialer beside the gate"],
    "olympus-slide":[-52.8,-49.1,"Step onto the pad to ride"],
    "coastal-beach":[0,0,"Play keep-ups on the sand"],
    "coastal-chora":[22,41,"Follow the lanes to the shops"],
    "coastal-harbor":[-43,42,"Walk out to the beacon"],
    "coastal-ruins":[73,16,"Follow the stones to the columns"],
    "coastal-trail":[-30,12,"Follow the switchbacks uphill"],
    "vac-lower":[19,61,"Follow the waterfront"],
    "vac-central":[25,11,"Explore the village lanes"],
    "vac-upper":[17,-5,"Follow the hillside lane"]
  };
  scene.navigationWaypoint=(name,out)=>{
    if(!land||!avatar||interiors?.active||slide?.active||held||!Object.hasOwn(LANDINGS,name))return false;
    const spot=LANDINGS[name];
    const find=name==="sea-rose"?islandLife.path.finds[islandLife.path.step]:null;
    // The mosaic remains a camera view after the final clue, with no action left to guide to.
    if(name==="sea-rose"&&!find)return false;
    out.x=find?find.position.x:spot[0];out.z=find?find.position.z:spot[1];out.y=land.groundAt(out.x,out.z)+avatar.baseY;
    out.note=find?islandLife.path.label(find.position):spot[2];out.inZone=out.vineBridge=false;
    return true;
  };
  scene.navigationMap = () => {
    if (!land || !navigationViews || interiors?.active) return null;
    const bounds = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity };
    for (const [x, z] of land.coast) { bounds.minX = Math.min(bounds.minX, x); bounds.maxX = Math.max(bounds.maxX, x); bounds.minZ = Math.min(bounds.minZ, z); bounds.maxZ = Math.max(bounds.maxZ, z); }
    const points = [];
    for (const name of Object.keys(VIEW_NAMES)) {
      const target = navigationViews[name]?.target;
      const spot = LANDINGS[name];
      if (spot) points.push({ name, x: spot[0], z: spot[1] });
      else if (target) points.push({ name, x: target.x, z: target.z });
    }
    const paths = [land.trail, land.waterfront, ...land.lanes, enrichment.beachRoute, enrichment.ruinRoute];
    for (const deck of land.harborDecks) {
      bounds.minX = Math.min(bounds.minX, deck.x - deck.w / 2);
      bounds.maxZ = Math.max(bounds.maxZ, deck.z + deck.d / 2);
    }
    return { title: "DSB Land", bounds, points, origin: { x: pilot.orbit.target.x, z: pilot.orbit.target.z },
      surfaceAt: (x, z) => { if (!land) return NaN; const h = land.groundAt(x, z); return h >= BL.dsbCoast.LEVEL ? h : NaN; },
      isPath: (x, z) => {
        for (const path of paths) if (nearPath(path, x, z, 1.5)) return true;
        return false;
      }
    };
  };
  scene.broadcast = {
    ready: () => BL.outdoorScope.state.scope === "dsb" && !!crew?.player && !interiors.active && !interiors.transitioning && !held && !leaving && !!collision,
    ground: (x,z) => land.heightAt(x,z),
    // Interiors are separate from the exterior and gated by ready(). Only the scene edge limits flight here.
    clear: (a,b) => Math.hypot(b.x,b.z) < 124
  };
  scene.controlsHelpHold = on => { if (on) { walletWalk.on = false; crew.steer(0, 0, 0, 0, 0); } pilot.controls.reset(); pilot.setMenuOpen(on, false); };
  Object.defineProperty(scene,"navigationReady",{get:()=>!slide?.active&&!leaving&&!gate?.isOpen&&!interiors?.transitioning&&!menuOpen()&&(!entrance||entrance.phase==="done")});
})();
