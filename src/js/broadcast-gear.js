// Presentation only. No colliders, pick targets, listener or view transforms.
// Borrow arms after simulation, restore them before the next simulation.
(() => {
  "use strict";
  const BL=window.BL, {createNode,addChild,removeChild}=BL.scene, Q=BL.math.quat;
  const dark="#222936", rubber="#101724", gold="#eda33a", steel="#708395", cyan="#62e6ef", red="#ff2718";
  const cubes=new Map();
  const part=(parent,x,y,z,w,h,d,color)=>{
    let geometry=cubes.get(color);
    if(!geometry) {
      geometry=BL.models.box({w:1,h:1,d:1,color,emissive:color===red?1:color===cyan?.65:0});
      cubes.set(color,geometry);
    }
    const n=createNode({geometry,position:{x,y,z},scale:{x:w,y:h,z:d},sightHidden:true});
    addChild(parent,n);
    return n;
  };
  const group=parent=>{
    const n=createNode({sightHidden:true});
    if(parent) addChild(parent,n);
    return n;
  };
  const {box,bevelBox,beam,lathe,prism,merge,moved,turnedX,turnedZ,cached}=BL.models;
  const alloy="#a5b5c5", carbon="#323f51", amber="#ffb52e";
  const block=(x,y,z,w,h,d,color,emissive=0)=>box({offset:{x,y,z},w,h,d,color,emissive});
  // Leave both sides of each vertical handle open for the fingers. All rigid
  // trim shares one mesh. The artificial horizon is paint, never a video feed.
  const GRIP=.285, THUMB=.309, STICK=.184, LIFT=.065, DECK=.122+LIFT, TIP=.076;
  const transmitter=cached(()=>{
    const pieces=[
      bevelBox({w:.314,h:.143,d:.267,bevel:.024,offset:{y:.027},color:dark}),
      bevelBox({w:.346,h:.073,d:.284,bevel:.018,offset:{y:.062},color:gold}),
      bevelBox({w:.291,h:.05,d:.27,bevel:.013,offset:{y:.097},color:carbon}),
      block(0,.12,.01,.234,.017,.172,rubber),
      block(0,.13,.044,.208,.005,.068,"#2884ae",.16),
      block(0,.13,-.024,.208,.005,.068,"#123657",.12),
      block(0,.134,.01,.208,.004,.005,cyan,.45),
      block(0,.136,.01,.008,.004,.042,"#f0fffa",.7),
      block(0,.058,.142,.183,.066,.014,rubber),
      moved(prism([[-.021,-.004],[.003,-.004],[.015,.026],[-.004,.026]],.006,amber),0,.058,.152),
      moved(prism([[-.016,-.027],[.021,.004],[-.003,.004]],.006,amber),0,.058,.152),
      block(0,-.042,0,.218,.029,.18,rubber)
    ];
    for(let i=0;i<3;i++){
      pieces.push(block(-.089+i*.012,.134,.064,.007,.004,.007+i*.006,cyan,.6),
        block(.064+i*.012,.134,.064,.008,.004,.013,"#acffd1",.55));
    }
    for(const s of [-1,1]){
      const x=s*GRIP;
      pieces.push(
        block(s*.024,.136,.01,.026,.004,.006,amber,.4),
        block(s*.056,.058,.151,.034,.009,.006,cyan,.38),
        block(s*.122,-.004,.134,.016,.016,.008,alloy),
        bevelBox({w:.225,h:.057,d:.189,bevel:.016,offset:{x:s*.207,y:.084},color:dark}),
        block(s*.224,.086,.096,.149,.022,.008,gold),
        bevelBox({w:.057,h:.122,d:.066,bevel:.012,offset:{x:s*THUMB,y:.063},color:carbon}),
        moved(lathe({profile:[[.048,.106],[.048,.122],[.04,.13],[.034,.13],[.03,.119],[0,.119]],color:t=>t<.2?carbon:t<.6?amber:rubber}),s*STICK,0,0),
        moved(lathe({profile:[[0,-.14-LIFT],[.055,-.14-LIFT],[.055,-.122-LIFT],[.041,-.114-LIFT],[.041,.08]],color:t=>t<.25?carbon:t<.5?gold:rubber}),x,0,0),
        block(s*.117,.104,.114,.045,.052,.045,rubber),
        beam(s*.117,.108,.114,s*.146,.241,.158,.023,carbon),
        beam(s*.142,.22,.151,s*.148,.248,.16,.026,gold));
    }
    return moved(merge(...pieces),0,LIFT,0);
  });
  const stick=cached(()=>lathe({
    profile:[[.019,-.009],[.012,.034],[.032,.046],[.032,.061],[.026,.067],[0,.067]],
    color:t=>t<.2?steel:t<.6?rubber:gold
  }));
  const pad=cached(()=>bevelBox({w:.048,h:.042,d:.049,bevel:.009,color:carbon}));
  const hand=(parent,side)=>{
    const pivot=group(parent), q=Q.create(), wrist=Q.create();
    pivot.position.x=side*STICK; pivot.position.y=DECK;
    pivot.geometry=stick();
    const thumb=group(parent), tip=group(pivot);
    thumb.position.x=side*THUMB; thumb.position.y=.112+LIFT;
    part(thumb,-side*.5,0,0,1,.038,.044,carbon);
    tip.position.y=TIP; tip.geometry=pad();
    part(tip,0,.021,0,.028,.005,.027,amber);
    const trigger=part(parent,side*.212,.038+LIFT,.091,.062,.034,.036,steel);
    let arm,fore,fingers,prior,bend,roll,mesh,fx,fy,fz,held;
    const reach=(cave,sx,gripY,gripZ,u,v,extra)=>{
      const p=cave.parts;
      arm=side>0?p.armL:p.armR;
      fore=side>0?p.forearmL:p.forearmR;
      prior=arm.quaternion;
      if (fore) {
        fingers=side>0?p.fingersL:p.fingersR;
        mesh=fingers.geometry; wrist.set(fingers.quaternion);
        // Hand-carried props are separate from accessories worn on the arm.
        for(let i=0;i<fingers.children.length;i++) {
          const node=fingers.children[i];
          if(node.hand && node.visible) { held=node; held.visible=false; break; }
        }
        fx=fingers.position.x; fy=fingers.position.y; fz=fingers.position.z;
        bend=fore.rotation.x; roll=fore.rotation.z;
        // In the hand's frame X runs along the handle, thumb at the top.
        if (fore.studyElbow) BL.oogaRig.grasp(cave,side,side*sx,gripY,gripZ,0,side,0);
        else {
          BL.crew.reachArm(cave,arm,fore,q,side*sx,gripY,gripZ,side*.65,-1,-.2);
          fore.rotation.z=0;
          fingers.position.x=fingers.position.z=0;
          fingers.position.y=-cave.elbow.length;
          const mate=side>0?p.fingersR:p.fingersL;
          fingers.geometry=fingers.skins?.fist || (mesh.otherFist ? mesh : mate.geometry.otherFist?.() || mesh);
          BL.crew.alignGrip(fingers,fore,arm,0,side,0);
        }
      } else {
        Q.fromEuler(q,-1.16,0,-side*.22);
        arm.quaternion=q;
      }
      pivot.rotation.x=v*.54; pivot.rotation.z=u*.54;
      // Follow the actual YXZ stick tip, including diagonal deflections.
      const rise=TIP*Math.cos(pivot.rotation.z);
      const x=side*(STICK-THUMB)-TIP*Math.sin(pivot.rotation.z);
      const y=rise*Math.cos(pivot.rotation.x)+DECK-thumb.position.y, z=rise*Math.sin(pivot.rotation.x);
      thumb.scale.x=Math.hypot(x,y,z);
      thumb.rotation.z=-side*Math.atan2(y,Math.hypot(x,z));
      thumb.rotation.y=Math.atan2(side*z,-side*x);
      trigger.position.y=.038+LIFT+extra*.017;
    };
    const restore=()=>{
      arm.quaternion=prior;
      if(fore) {
        fore.rotation.x=bend; fore.rotation.z=roll;
        fingers.position.x=fx; fingers.position.y=fy; fingers.position.z=fz;
        fingers.quaternion.set(wrist); fingers.geometry=mesh;
        if(held) { held.visible=true; held=null; }
      }
      arm=fore=fingers=prior=mesh=null;
    };
    return {reach,restore};
  };
  const remote=()=>{
    const root=group(), left=hand(root,1), right=hand(root,-1);
    const gaze=BL.operatorGaze.create();
    root.broadcastProp=true;
    root.geometry=transmitter();
    const hidden=["club","gun","snack"], saved=[];
    let parts=null,drawPose;
    const restore=()=>{
      gaze.restore();
      if(!parts) return;
      left.restore(); right.restore();
      root.parent.drawPose=drawPose; drawPose=null;
      for(let i=0;i<hidden.length;i++) if(parts[hidden[i]]) parts[hidden[i]].visible=saved[i];
      parts=null; root.visible=false;
    };
    const release=()=>{ restore(); gaze.clear(); };
    const dispose=()=>{ release(); if(root.parent) removeChild(root.parent,root); };
    const pose=(cave,a,point,dt,sample)=>{
      if(root.parent!==cave.root) { dispose(); addChild(cave.root,root); }
      gaze.pose(cave,point,dt,sample);
      parts=cave.parts;
      // Authored idle swings run at draw time, after both wrists have been solved.
      drawPose=cave.root.drawPose; cave.root.drawPose=null;
      const shoulder=parts.armL;
      root.poseYaw=shoulder.poseYaw; root.poseLean=shoulder.poseLean;
      root.poseLeanY=shoulder.poseLeanY; root.poseTip=shoulder.poseTip;
      const l=parts.armL.position,r=parts.armR.position,e=cave.elbow;
      const reach=e ? (Math.hypot(e.y,e.z)+e.length)*cave.armScale : Math.abs(parts.fingersR.position.y);
      const size=cave.fist ? cave.fist.palm/.056 : reach/.57;
      const sx=Math.max(.255*size,(l.x-r.x)*.5-.045*reach);
      const shell=BL.crew.shellRig(cave) && cave.traits.shell.controls;
      const y=(l.y+r.y)*.5-reach*(shell ? shell.camera : .39);
      const z=(l.z+r.z)*.5+reach*(shell ? shell.camera : e ? .73 : .89);
      root.visible=true; root.position.y=y; root.position.z=z;
      root.scale.x=sx/GRIP; root.scale.y=root.scale.z=size;
      left.reach(cave,sx,y,z,a[0],a[1],a[2]);
      right.reach(cave,sx,y,z,a[3],a[4],a[5]);
      for(let i=0;i<hidden.length;i++) {
        const node=parts[hidden[i]];
        if(node) { saved[i]=node.visible; node.visible=false; }
      }
    };
    return {pose,restore,release,dispose,gaze};
  };
  let local=null, scene=null;
  const sampleData=new Array(15), view={position:{},target:{}};
  const sample=()=>{
    const controller=BL.broadcastCamera;
    if(!controller.active || !scene || document.hidden && !controller.hovering) return null;
    const scope=BL.outdoorScope.state.scope;
    if(scene.id==="hub" ? scope!=="main" : scene.id==="dsb" ? scope!=="dsb" : !scene.gameplayPublic) return null;
    const camera=controller.lens || BL.broadcastFlight.read(view,scene.camera), p=camera.position;
    const pilot=scene.debug.pilot, a=controller.actions;
    let x=p.x,y=p.y,z=p.z;
    if(!controller.lens && pilot?.view==="first-person" && pilot.player) {
      const feet=pilot.player.root.position, radius=scene.id==="hub"?4:3;
      x=feet.x-radius*Math.sin(camera.yaw); z=feet.z+radius*Math.cos(camera.yaw);
      y=feet.y-pilot.player.baseY+2.1;
    }
    const out=sampleData;
    out.length=a?15:7;
    out[0]=Math.round(100*x); out[1]=Math.round(100*y); out[2]=Math.round(100*z);
    out[3]=Math.round(camera.yaw*100); out[4]=Math.round(camera.pitch*100);
    // The last two are the mount and its length: always a hovering drone (4 behind a first-person host), no length.
    out[5]=controller.lens ? 0 : 4;
    out[6]=0;
    if(a) {
      if(!local?.gaze.active) { out.length=7; return out; }
      for(let i=0;i<6;i++) out[i+7]=Math.round(a[i]*100);
      out[13]=Math.round(local.gaze.yaw*100);
      out[14]=Math.round(BL.math.clamp(local.gaze.pitch,-1.2,1.2)*100);
    }
    return out;
  };
  // Bake the stationary hardware once. Only the gimbal, tally and four
  // propellers move independently. The optical axis points down local -Z.
  const motorX=.385, motorZ=.24, clearance=.067;
  const rotor=cached(()=>merge(
    block(0,0,0,.308,.014,.046,carbon),
    block(-.17,0,0,.032,.014,.046,amber),block(.17,0,0,.032,.014,.046,amber),
    lathe({profile:[[.036,0],[.036,.014],[.024,.023],[0,.023]],color:alloy})
  ));
  const airframe=cached(()=>{
    // Keep the rotating barrel clear of the belly even when aimed straight up.
    const yoke=[];
    const bolt=points=>moved(turnedX(prism(points,.006,amber),-Math.PI/2),0,.36,-.061);
    const parts=[
      bolt([[-.042,-.009],[.006,-.009],[.03,.053],[-.008,.053]]),
      bolt([[-.032,-.055],[.042,.009],[-.006,.009]]),
      bevelBox({w:.332,h:.106,d:.446,bevel:.034,offset:{y:.218},color:dark}),
      bevelBox({w:.352,h:.104,d:.46,bevel:.036,offset:{y:.285},color:gold}),
      bevelBox({w:.165,h:.04,d:.305,bevel:.013,offset:{y:.338},color:carbon}),
      block(0,.286,-.229,.246,.047,.012,rubber),
      block(0,.284,.228,.212,.04,.014,rubber)
    ];
    for(let i=-1;i<=1;i++) {
      parts.push(block(i*.047,.286,-.236,.021,.032,.008,steel),
        block(i*.034,.286,.237,.018,.021,.008,cyan,.35),
        block(0,.359,.058+i*.037,.111,.006,.018,rubber));
    }
    for(const side of [-1,1]) {
      parts.push(block(side*.095,.286,-.237,.053,.019,.01,cyan,.5));
      yoke.push(block(side*.164,.14,0,.038,.28,.073,carbon),
        moved(turnedZ(lathe({profile:[[.059,-.04],[.059,.02],[.044,.035],[0,.035]],color:gold}),-side*Math.PI/2),side*.172,0,0),
        block(side*.209,0,0,.012,.044,.044,steel));
      for(const end of [-1,1]) {
        const x=side*motorX,z=end*motorZ;
        parts.push(beam(side*.12,.224,end*.116,x,.255,z,.061,carbon),
          beam(side*.12,.254,end*.116,x,.285,z,.022,gold),
          beam(x-.2,.296,z,x,.24,z,.02,carbon),
          beam(x+.2,.296,z,x,.24,z,.02,carbon),
          moved(lathe({profile:[[0,.203],[.045,.203],[.063,.224],[.063,.277],[.051,.3],[.028,.3],[.028,.328]],color:t=>t<.45?dark:t<.8?gold:steel}),x,0,z),
          moved(lathe({segments:12,profile:[[.197,.29],[.217,.29],[.217,.329],[.207,.339],[.197,.339],[.197,.29]],color:t=>t<.4?dark:t<.8?amber:carbon}),x,0,z));
      }
    }
    return merge(moved(merge(...parts),0,clearance,0),...yoke);
  });
  const cameraHead=cached(()=>{
    const barrel=(profile,color,emissive=0)=>turnedX(lathe({profile,color,emissive,segments:12}),-Math.PI/2);
    return merge(
      bevelBox({w:.302,h:.224,d:.212,bevel:.039,color:carbon}),
      block(0,0,.106,.19,.072,.012,rubber),
      block(.115,.078,-.1,.073,.062,.032,rubber),
      barrel([[.114,.082],[.114,.132],[.103,.143],[.103,.196],[.091,.208],[.077,.208],[.077,.192]],t=>t<.3?dark:t<.5?rubber:t<.8?alloy:rubber),
      barrel([[.104,.15],[.104,.166]],gold),
      barrel([[.077,.195],[.064,.195],[.057,.193],[.04,.197],[0,.197]],t=>t<.25?cyan:t<.5?"#168bad":t<.75?"#13537d":"#081832",.22),
      block(.033,.034,-.2,.026,.018,.008,"#defbff",.65),
      block(.011,.017,-.2,.011,.01,.008,cyan,.4)
    );
  });
  const observer=parent=>{
    const root=group(parent), air=group(root), lens=group(root);
    const arms=remote(), actions=new Float32Array(6), rotors=[];
    air.geometry=airframe();
    lens.geometry=cameraHead();
    const tally=part(lens,.115,.078,-.12,.056,.043,.023,red);
    const tail=part(lens,0,0,.116,.14,.038,.015,red);
    for(const side of [-1,1]) for(const end of [-1,1]) {
      const blade=group(air);
      blade.geometry=rotor();
      Object.assign(blade.position,{x:side*motorX,y:.327+clearance,z:side*end*motorZ});
      rotors.push(blade);
    }
    const update=(cave,rec,dt,gorilla)=>{
      const now=BL.net.serverNow(), a=rec.camera, age=now-rec.cameraAt;
      if(!a || age>800 || age< -200 || rec.zone!==rec.cameraZone || !cave.root.visible) {
        root.visible=false; arms.release(); actions.fill(0); return;
      }
      const p=root.position;
      // A long return can end with a cut to My View. Snap position and
      // rotation together if the observer would spend over a second chasing.
      const dx=a[0]/100-p.x, dy=a[1]/100-p.y, dz=a[2]/100-p.z;
      const gap=Math.hypot(dx,dy,dz), speed=18;
      const k=root.visible && gap<=speed ? 1-Math.exp(-16*dt) : 1;
      root.visible=true;
      const travel=k<1 ? Math.min(k,speed*dt/(gap||1)) : 1;
      p.x+=dx*travel; p.y+=dy*travel; p.z+=dz*travel;
      const turn=-a[3]/100-root.rotation.y;
      root.rotation.y+=Math.atan2(Math.sin(turn),Math.cos(turn))*k;
      lens.rotation.x+=(a[4]/100-lens.rotation.x)*k;
      tally.visible=tail.visible=now%1000<650;
      for(let i=0;i<4;i++) rotors[i].rotation.y+=dt*(i%2?32:-32);
      if(a.length===15 && !gorilla && cave.parts?.armL) {
        for(let i=0;i<6;i++) actions[i]+=((age<320?a[7+i]/100:0)-actions[i])*k;
        arms.pose(cave,actions,p,dt,a);
      } else { arms.release(); actions.fill(0); }
    };
    root.visible=false;
    return {update,restore:arms.restore,dispose(){arms.dispose(); removeChild(parent,root);}};
  };
  BL.broadcastGear={sample,observer,track(s){scene=s;},pose(cave,a,p,dt){ (local ||= remote()).pose(cave,a,p,dt); },
    restore(){local?.restore();},
    release(){local?.release();}, stop(){local?.dispose(); local=null; scene=null;}};
})();
