// Maxis only. The club owns its popcorn, projectiles and marks for one visit.
(() => {
  "use strict";
  const BL=window.BL,{createNode,addChild,removeChild}=BL.scene,{lerp,clamp,quat}=BL.math;
  const ease=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
  const set=(p,x,y,z)=>{p.x=x;p.y=y;p.z=z;};
  const node=(parent,kind)=>{
    const n=createNode({geometry:kind?BL.dressing.maxis(kind):null});
    addChild(parent,n);return n;
  };
  const pose=()=>({arm:null,q:quat.create(),prior:null,bend:0,lean:0,yaw:0,fore:null});
  const reach=(a,s,left,x,y,z)=>{
    const arm=left?a.parts.armL:a.parts.armR,fore=left?a.parts.forearmL:a.parts.forearmR;
    s.arm=arm;s.fore=fore;s.prior=arm.quaternion;s.lean=arm.poseLean;s.yaw=arm.poseYaw;
    arm.poseLean=arm.poseYaw=0;
    if(fore){
      s.bend=fore.rotation.x;
      BL.crew.reachArm(a,arm,fore,s.q,x,y,z,left?.65:-.65,-1,-.1);
    }else{
      // Straight voxel arm. Rotate its downward axis toward the grip.
      const dx=x-arm.position.x,dy=y-arm.position.y,dz=z-arm.position.z;
      quat.fromEuler(s.q,-Math.atan2(dz,-dy),0,Math.atan2(dx,Math.hypot(dy,dz)));
      arm.quaternion=s.q;
    }
  };
  const restore=s=>{
    if(!s.arm)return;
    s.arm.quaternion=s.prior;s.arm.poseLean=s.lean;s.arm.poseYaw=s.yaw;
    if(s.fore)s.fore.rotation.x=s.bend;
    s.arm=null;
  };
  // Nine volleys in three simulation seconds. Measure wall time separately from the
  // simulation clock so dropped frames cannot make a slow machine look fast.
  const trial=()=>{
    let prepare,available;
    let wave=0,elapsed=0,frames=0,startTime=0,launched=0,impacts=0,peak=0,running=false,report="";
    const stop=()=>{
      if(!running)return;
      running=false;
      const fps=Math.round(frames*1000/Math.max(1,performance.now()-startTime));
      report=launched+" thrown · "+impacts+" hits · "+peak+" in flight at peak · "+fps+" fps";
    };
    const update=(dt,actors,fire,active)=>{
      if(!running)return;
      if(!actors.length){stop();return;}
      frames++;
      if(wave<9&&elapsed+1e-6>=wave/3){
        for(const actor of actors)if(fire(actor,wave)){launched++;active++;}
        wave++;peak=Math.max(peak,active);
        report=wave+" / 9 volleys · "+launched+" thrown";
      }else if(wave===9&&!active)stop();
      elapsed+=dt;
    };
    return {update,stop,setup:(fn,canRun)=>{prepare=fn;available=canRun;},get available(){return available();},hit:()=>{if(running)impacts++;},
      start:()=>{prepare();wave=elapsed=frames=launched=impacts=peak=0;startTime=performance.now();running=true;report="Ready";},
      get running(){return running;},get report(){return report;},stats:()=>({running,wave,launched,impacts,peak,report})};
  };
  const create=({room,renderer,avatar:a,camera,crew,wallets,hud,fx,audio,remotes,show})=>{
    const layer=node(room.root),counter=node(room.popper),hands=node(a.root),people=show||remotes;
    const glass=BL.models.box({w:1.33,h:.89,d:.685,color:"#cdf5f5",offset:{x:0,y:1.29,z:0}});
    glass.glassOpacity=.095;glass.castShadow=false;
    addChild(counter,createNode({geometry:glass}));
    const pops=Array.from({length:8},()=>node(counter,"kernel"));
    const bucket=node(hands,"bucket"),serving=node(bucket,"serving"),bite=node(hands,"kernel"),held=node(hands,"tomato");
    const remote=show&&node(hands,"remote"),signal=remote&&node(remote,"signal");
    if(remote){remote.visible=false;set(signal.position,0,.004,.164);}
    // A prop already in a hand would travel right through the face on a bite.
    const worn=[...a.parts.fingersL.children,...a.parts.fingersR.children].filter(n=>n.hand);
    worn.push(a.parts.club);
    let packed=false;
    const stow=on=>{
      if(on===packed)return;
      packed=on;
      for(const item of worn)BL.scene.hideFromCamera(item,hands,on);
    };
    const right=pose(),left=pose(),corn=BL.dressing.maxis("kernel");
    bucket.visible=bite.visible=held.visible=false;
    const ready=()=>crew.player===a&&!a.grabbedBy&&!a.health.stunned;
    const near=()=>{
      const p=a.root.position,m=room.popper.position;
      return !a.camp.seat&&p.x<m.x&&Math.abs(p.y-a.baseY-m.y)<.6&&Math.hypot(p.x-m.x,p.z-m.z)<2.25;
    };
    const capacity=12;
    let full=false,clock=0,cycle=0,portions=0,wind=0,cooldown=0,aiming=false;
    const take=(ticket=false)=>{
      if(!ready()||(!ticket&&!near())||ticket&&full)return false;
      if(wallets.held()>=0){hud.toast("Set down the wallet first.");return true;}
      full=!full;cycle=0;portions=full?capacity:0;
      audio.cue("bell");
      if(full&&!ticket)hud.toast("Popcorn ready · Take a seat to eat.");
      return true;
    };
    const releasePose=()=>{restore(right);restore(left);};
    const animate=(dt,free)=>{
      const h=a.traits.height,seat=a.camp.seat,shoulder=a.parts.armR.position.y;
      const pointing=show?.pointing||0,usingRemote=free&&show?.host&&(!full||pointing>0);
      const carrying=free&&full&&!usingRemote,throwing=free&&wind>0;
      stow(carrying||throwing||!!usingRemote);
      if(remote)remote.visible=!!usingRemote;
      if(usingRemote){
        const p=a.root.position,screen=room.screen.position;
        const angle=Math.atan2(screen.x-p.x,screen.z-p.z)-a.root.rotation.y;
        const yaw=Math.atan2(Math.sin(angle),Math.cos(angle));
        const pitch=Math.atan2(screen.y-p.y-shoulder,Math.hypot(screen.x-p.x,screen.z-p.z));
        const x=h*(-.32+.19*Math.sin(yaw)*pointing),y=shoulder+h*(-.27+(.27+.4*Math.sin(pitch))*pointing);
        const z=h*lerp(.29,.53-.1*Math.abs(Math.sin(yaw)),pointing);
        reach(a,right,false,x,y,z);
        set(remote.position,x,y+.091*h,z+.044*h);
        set(remote.rotation,lerp(-.42,-pitch,pointing),yaw*pointing,-.07);
        set(remote.scale,h,h,h);signal.visible=pointing>.92;
      }
      bucket.visible=carrying;bite.visible=false;held.visible=throwing&&wind>.22;
      if(carrying){
        const old=cycle;
        cycle=seat&&!throwing?(cycle+dt)%3.8:0;
        const scoop=ease((cycle-.28)/.45)-ease((cycle-.89)/.47);
        const lift=ease((cycle-.87)/.48)-ease((cycle-1.64)/.54);
        const depth=1-(portions+(cycle>=1.42?1-ease((cycle-1.42)/.35):0))/capacity;
        serving.visible=portions>0;
        serving.position.y=.135-.211*depth;
        serving.scale.x=serving.scale.z=1-.25*depth;
        const x=h*(-.218+.086*scoop),y=shoulder+h*((seat?-.182:-.254)+(.023+.057*depth)*scoop+.009*Math.sin(clock*3)),z=h*(.399+.02*scoop);
        set(bucket.position,x,y,z);set(bucket.scale,h,h,h);
        reach(a,right,false,x-.139*h,y,z);
        if(seat&&!throwing){
          const head=a.parts.head,turn=head.rotation.y;
          const hx=lerp(lerp(.286,-.052,scoop)*h,head.position.x+(.04+.31*Math.sin(turn))*h,lift);
          const hy=lerp(shoulder+(-.245+(.266-.154*depth)*scoop+.08*Math.sin(scoop*Math.PI))*h,head.position.y+(a.parts.head.cameraHidden?-.079:.053)*h,lift);
          const hz=lerp((.335+.079*scoop)*h,head.position.z+.326*h*Math.cos(turn),lift);
          reach(a,left,true,hx,hy,hz);
          bite.visible=cycle>.86&&cycle<1.42;
          set(bite.position,hx-.042*h,hy+.035*h,hz-.024*h);
          if(old<1.42&&cycle>=1.42){
            audio.cue("crunch");portions--;
            if(portions%3===0){
              const p=a.root.position,yaw=a.root.rotation.y;
              fx.spawnParticle(corn,p.x+Math.sin(yaw)*.38,p.y+hy,p.z+Math.cos(yaw)*.38,.18,.27,.1,.45,5,3,seat.floor+.03);
            }
          }
        }
        if(!portions&&(!seat||throwing||cycle>=2.18)){
          full=false;hud.toast("Back to the lobby for more popcorn.");
        }
      }else cycle=0;
      if(throwing){
        const u=1-wind/.32,t=ease(u/.38),end=ease((u-.42)/.58);
        const x=h*(.37-.146*t+.06*end),y=shoulder+h*(.149-.18*t-.19*end),z=h*(.17+.36*t-.22*end);
        reach(a,left,true,x,y,z);
        set(held.position,x,y+.091,z);
      }
    };
    // A three-per-second cadence, with room for the longest diagonal flight and three seconds of splats.
    const makeShot=()=>{
      const body=node(layer,"tomato");body.visible=false;
      return {body,vx:0,vy:0,vz:0,age:0,seat:null,owner:null};
    };
    const makeMark=()=>{
      const body=node(layer,"pulp");body.visible=false;
      const drops=Array.from({length:3},(_,i)=>{
        const d=node(body,"juice");set(d.position,(i-1)*.092,-.058,.026);return d;
      });
      return {body,drops,age:0,y:0,slide:0,width:1,height:1,seed:0,target:null,id:null,push:{x:0,y:0,z:0},dx:0,dz:0,angle:0,radius:0};
    };
    const shots=Array.from({length:6},makeShot),marks=Array.from({length:10},makeMark);
    const volley=[];
    // Allocate on the first test button press, outside the frame loop.
    if(show)show.stress.setup(()=>{
      if(volley.length)return;
      for(let i=0;i<200;i++)volley.push(makeShot());
      for(let i=0;i<96;i++)marks.push(makeMark());
    },()=>show.actors().length>0);
    let active=0,splash=0,lastSound=-1,lens=0,lensSide=1,spills=0,lensHits=0;
    const viewer={id:-1,x:0,y:0,z:0,radius:.32,height:1.4};
    const spill=(x,y,z,floor)=>{
      spills++;
      for(let i=0;i<7;i++)fx.spawnParticle(corn,x,y,z,Math.sin(i*2.4)*1.5,1.2+i*.22,Math.cos(i*2.4)*1.5,.72,7,9,floor+.04);
    };
    const mist=BL.dressing.maxis("droplet"),normal={x:0,y:0,z:0,base:0,actor:null};
    let shot=0,mark=0,hits=0;
    // A short recoil on the displayed body only. Never move a seat, a collider or a network pose.
    const unstick=m=>{
      if(m.target&&m.target.poseOffset===m.push)m.target.poseOffset=null;
      m.target=null;m.body.visible=false;
    };
    const impact=(p,s)=>{
      if(!s.owner)audio.cue("splat");
      else{
        show.stress.hit();
        if(!show.policy.muted&&clock-lastSound>.1){audio.cue("splat");lastSound=clock;}
      }
      const floor=room.groundAt(p.x,p.z),actor=normal.actor;
      if(actor===viewer){
        if(!show.policy.lite&&lens<=0){lens=1.65;lensSide=normal.x<0?-1:1;lensHits++;}
        if(full&&portions>0){spill(p.x,p.y,p.z,floor);portions--;if(!portions)full=false;}
        return;
      }
      if(show&&actor?.bucket&&!show.policy.lite)spill(p.x,p.y,p.z,floor);
      for(let i=0;i<(s.owner?show.policy.lite?0:1:8);i++){
        const t=i*2.4;
        fx.spawnParticle(mist,p.x,p.y,p.z,1.8*Math.cos(t)+normal.x,.75+i*.19,1.8*Math.sin(t)+normal.z,.38,4,7,floor+.04);
      }
      // Bound the display cost even when the entire audience hits together.
      const index=s.owner?10+splash++%96:mark++%10;
      const m=marks[index],n=m.body;
      unstick(m);
      // A grazing throw flattens along the surface. Give each run of juice
      // a different start and length while leaving gravity in local -Y.
      const speed=Math.max(.01,Math.hypot(s.vx,s.vy,s.vz));
      const tangent=(s.vx*normal.z-s.vz*normal.x)/speed;
      m.seed=Math.sin(p.x*17+p.y*31+p.z*5+s.age*47);
      m.width=1+.46*Math.abs(tangent)+.13*m.seed;
      m.height=.95+.28*Math.abs(s.vy)/speed-.12*m.seed;
      m.age=0;m.y=p.y;m.slide=normal.y?0:Math.max(0,Math.min(.74+.19*m.seed,p.y-normal.base-.22));
      if(actor){
        const body=people.body(actor.id),target=body?.root;
        if(!target)return;
        // Actor slots are reused. Track the actual body and let a new hit replace its previous mark.
        for(const prior of marks)if(prior.target===target)unstick(prior);
        hits++;m.target=target;m.id=actor.id;
        m.y=p.y-target.position.y;m.slide=Math.min(.33,m.slide);
        m.angle=Math.atan2(normal.x,normal.z)-target.rotation.y;
        m.radius=actor.radius*(m.y>=(body.parts?.head?.position.y??Infinity)?1.13:.85);
        const speed=Math.max(.001,Math.hypot(s.vx,s.vz));
        m.dx=s.vx/speed;m.dz=s.vz/speed;
      }
      n.visible=true;set(n.position,p.x,p.y,p.z);
      set(n.rotation,-normal.y*Math.PI/2,normal.y?m.seed*3:Math.atan2(normal.x,normal.z),0);
      for(let i=0;i<3;i++){
        const d=m.drops[i];
        d.position.x=(i-1)*.092+.024*m.seed;
        d.rotation.z=tangent*.15;
      }
    };
    // The launch direction comes from the camera, including first-person free look.
    // Use the same parabola for the dotted sight and the thrown fruit.
    const gravity=12;
    // Predict head-height passes once on release. Aiming alone never triggers a reaction.
    const warn=(s,p)=>{
      if(!show||show.policy.lite)return;
      const speed2=s.vx*s.vx+s.vz*s.vz;
      if(speed2<1)return;
      for(const other of people.actors()){
        if(other===s.owner||other.duck>0)continue;
        const dx=other.x-p.x,dz=other.z-p.z,t=(s.vx*dx+s.vz*dz)/speed2;
        if(t<.03||t>.9)continue;
        const offset=dx-t*s.vx;
        if(Math.hypot(offset,dz-t*s.vz)>.55)continue;
        const above=p.y+(s.vy-gravity*.5*t)*t-other.y-other.height;
        if(above>-.38&&above<.29){
          other.duck=t+.24;other.lean=offset<0?-.28:.28;
        }
      }
    };
    const launch=(s,p)=>{
      const eye=camera.position,at=camera.target,from=a.root.position,yaw=a.root.rotation.y;
      const dx=at.x-eye.x,dy=at.y-eye.y,dz=at.z-eye.z;
      const k=22/Math.max(.001,Math.hypot(dx,dy,dz));
      const h=a.traits.height,x=.24*h,z=.48*h;
      set(p,from.x+z*Math.sin(yaw)+x*Math.cos(yaw),from.y+a.parts.armL.position.y+.09,from.z+z*Math.cos(yaw)-x*Math.sin(yaw));
      s.vx=dx*k;s.vy=dy*k+4.8;s.vz=dz*k;s.seat=a.camp.seat;
    };
    // Sweep the same short arc segments against the visible players for both the sight and the fruit.
    // Stop at the nearest cylinder first so a wall in front of it can still intercept the throw.
    const step=(s,p,dt,actors)=>{
      const x=p.x,y=p.y,z=p.z;
      const dx=s.vx*dt,dz=s.vz*dt,dy=(s.vy-gravity*.5*dt)*dt,len2=dx*dx+dz*dz;
      s.vy-=gravity*dt;
      let first=1,actor=null;
      for(let i=0;i<actors.length+(s.owner?1:0);i++){
        const other=i===actors.length?viewer:actors[i];
        if(other===s.owner)continue;
        const ox=x-other.x,oz=z-other.z,r=other.radius+.12;
        if(Math.abs(ox)>r+Math.abs(dx)||Math.abs(oz)>r+Math.abs(dz))continue;
        const b=ox*dx+oz*dz,c=ox*ox+oz*oz-r*r,d=b*b-len2*c;
        if(d<0||len2<1e-12&&c>0)continue;
        const root=Math.sqrt(d);
        let enter=len2<1e-12?0:Math.max(0,(-b-root)/len2),exit=len2<1e-12?first:Math.min(first,(root-b)/len2);
        if(dy){
          const bottom=(other.y-y)/dy,top=(other.y+other.height-y)/dy;
          enter=Math.max(enter,Math.min(bottom,top));exit=Math.min(exit,Math.max(bottom,top));
        }else if(y<other.y||y>other.y+other.height)continue;
        if(enter<=exit){first=enter;actor=other;}
      }
      set(p,x+dx*first,y+dy*first,z+dz*first);
      normal.actor=null;
      if(room.tomatoContact(x,y,z,p,s.seat,normal))return true;
      if(!actor)return false;
      normal.actor=actor;normal.base=actor.y;
      const distance=Math.hypot(p.x-actor.x,p.z-actor.z);
      if(distance>.001)set(normal,(p.x-actor.x)/distance,0,(p.z-actor.z)/distance);
      else set(normal,0,0,1);
      return true;
    };
    // Reserve the player's original pool. Extras reuse a dense set of active
    // shots, with a free tail, so a quiet rehearsal pays no per-shot cost.
    const fire=(actor,wave)=>{
      if(active>=volley.length)return false;
      const s=volley[active++],p=s.body.position,id=actor.id;
      s.body.visible=true;s.age=0;s.owner=actor;s.seat=room.seats[id];
      set(p,actor.x+.23,actor.y+actor.height*.82,actor.z-.44);
      // Reserve one lane for a close pass and one for the bucket in the row ahead.
      const dx=viewer.x-p.x,dz=viewer.z-p.z;
      const aim=wave===2&&Math.abs(dx)<.85&&Math.abs(dz)<4&&Math.abs(dz)>1.2;
      const bucket=wave===5&&id===9?room.seats[1]:null;
      const x=aim?viewer.x:bucket?bucket.x:((id*31+wave*17)%101-50)*.119;
      const y=aim?viewer.y+viewer.height*.87:bucket?bucket.y+.65:1.7+(id*13+wave*7)%41*.1;
      const z=aim?viewer.z:bucket?bucket.z:-14.25;
      const duration=Math.hypot(x-p.x,z-p.z)/23;
      s.vx=(x-p.x)/duration;s.vz=(z-p.z)/duration;
      s.vy=(y-p.y)/duration+gravity*duration*.5;warn(s,p);
      return true;
    };
    const toss=()=>{
      if(show&&!show.policy.tomatoes)return;
      if(!ready()||cooldown>1e-6)return;
      if(wallets.held()>=0){hud.toast("Set down the wallet first.");return;}
      cooldown=1/3;wind=.32;
    };
    const update=dt=>{
      if(show&&near()&&Math.floor((clock+dt)*2.4)!==Math.floor(clock*2.4))audio.cue("pop");
      clock+=dt;cooldown=Math.max(0,cooldown-dt);
      for(let i=0;i<pops.length;i++){
        const n=pops[i],t=(clock*(1.12+i*.043)+i*.39)%1;
        n.visible=t<.68;
        if(n.visible){
          const u=t/.68;
          set(n.position,(i%2?1:-1)*(.11+.43*u),.935+u*(1-u)*(1.05+i*.14),.245*Math.sin(i*5));
          n.rotation.z=u*8;
        }
      }
      if(show&&!show.policy.tomatoes){aiming=false;wind=0;}
      const free=ready()&&wallets.held()<0;
      if(!free){wind=0;aiming=false;}
      const last=wind;
      wind=Math.max(0,wind-dt);
      animate(dt,free);
      if(last>.22&&wind<=.22){
        const s=shots[shot++%shots.length];
        launch(s,s.body.position);warn(s,s.body.position);s.age=0;s.body.visible=true;
      }
      const actors=people.actors();
      if(show){
        lens=Math.max(0,lens-dt);
        const p=a.root.position;
        set(viewer,p.x,p.y-a.baseY,p.z);viewer.height=a.camp.seat?1.25:a.bodyHeight;
        const run=show.stress;
        run.update(dt,actors,fire,active);
        if(!run.running)while(active)volley[--active].body.visible=false;
      }
      for(let i=0;i<shots.length+active;i++){
        const s=i<shots.length?shots[i]:volley[i-shots.length];
        const n=s.body;if(!n.visible)continue;
        const p=n.position;s.age+=dt;n.rotation.x=s.age*11;n.rotation.z=s.age*4;
        const slice=s.owner?1/60:1/120;
        for(let remaining=dt;remaining>0&&n.visible;remaining-=slice){
          if(step(s,p,Math.min(remaining,slice),actors)){impact(p,s);n.visible=false;}
        }
        if(s.age>3)n.visible=false;
        if(s.owner&&!n.visible){
          volley[i-shots.length]=volley[--active];volley[active]=s;i--;
        }
      }
      for(const m of marks){
        const n=m.body;if(!n.visible)continue;
        m.age+=dt;const target=m.target,t=m.age*(target?2.5:1);
        if(t>=3||target&&(!target.visible||people.body(m.id)?.root!==target)){unstick(m);continue;}
        const k=(target?.7:1)*(1+.29*Math.sin(Math.min(1,t*5)*Math.PI))*(1-ease((t-2.45)/.55));
        set(n.scale,k*m.width,k*m.height,k);
        const run=clamp((t-.32)/2.4,0,1);
        n.position.y=m.y-m.slide*run*run;
        if(target){
          const push=ease(m.age/.09)-ease((m.age-.09)/.24);
          if(target.poseOffset===m.push)target.poseOffset=null;
          if(push&&!target.poseOffset){
            set(m.push,m.dx*.095*push,.029*push,m.dz*.095*push);
            target.poseOffset=m.push;
          }
          const offset=target.poseOffset;
          n.rotation.y=target.rotation.y+m.angle;
          n.position.x=target.position.x+Math.sin(n.rotation.y)*m.radius+(offset?.x||0);
          n.position.z=target.position.z+Math.cos(n.rotation.y)*m.radius+(offset?.z||0);
          n.position.y+=target.position.y+(offset?.y||0);
        }
        for(let i=0;i<3;i++){
          const d=m.drops[i];d.visible=m.slide>0;
          const length=(i===0?.23:i===1?.37:.16)*(1+.36*m.seed*(i===1?1:-1));
          const u=clamp((t-i*.08)/(.65+i*.21+.14*m.seed),0,1);
          d.scale.y=Math.min(m.slide*.63,length)*u*u*(1-.68*run);
          d.scale.x=1-.45*u;
        }
      }
    };
    const sight={vx:0,vy:0,vz:0,seat:null},point={x:0,y:0,z:0};
    const draw=(ctx,project)=>{
      if(lens>0&&show&&!show.policy.lite){
        const w=ctx.canvas.parentElement.clientWidth,h=ctx.canvas.parentElement.clientHeight,k=Math.min(w,h)*.11;
        ctx.save();ctx.globalAlpha=ease(lens/.7)*.84;
        const age=(1.65-lens)/1.65;
        ctx.translate(w*(.5+lensSide*.22),h*.34+age*age*k*.72);ctx.scale(lensSide*k,k);
        ctx.fillStyle="#ac2416";
        for(let i=0;i<17;i++){
          const x=Math.sin(i*2.4)*i*.105,y=Math.cos(i*2.4)*i*.078,r=.65/(i+1)+.065;
          ctx.beginPath();ctx.arc(x,y,r,0,6.29);ctx.fill();
          if(i%3===0){
            const end=y+age*age*(.6+r*1.2),width=.04+r*.1;
            ctx.beginPath();ctx.moveTo(x-width,y);ctx.quadraticCurveTo(x,y+.2,x-width*.45,end);
            ctx.arc(x,end,width*.45,Math.PI,0,true);ctx.lineTo(x+width,y);ctx.fill();
          }
        }
        ctx.fillStyle="#ffac48";
        for(let i=0;i<6;i++)ctx.fillRect(.52*Math.sin(i*2.4),.36*Math.cos(i*2.4),.09,.043);
        ctx.restore();
      }
      if(!aiming||!ready())return;
      launch(sight,point);ctx.save();ctx.lineWidth=2;ctx.fillStyle="#ffdd9c";ctx.strokeStyle="#431912";
      const actors=people.actors();
      for(let i=1;i<=360;i++){
        const hit=step(sight,point,1/120,actors);
        if(!hit&&i%6)continue;
        const pos=project(point.x,point.y,point.z);
        if(pos){
          ctx.beginPath();ctx.arc(pos.x,pos.y,hit?10:2,0,Math.PI*2);ctx.stroke();
          if(hit){
            ctx.strokeStyle=normal.actor?"#57ffdb":"#ff6849";ctx.lineWidth=3;ctx.stroke();
            ctx.beginPath();ctx.arc(pos.x,pos.y,3,0,Math.PI*2);
          }
          ctx.fill();
        }
        if(hit)break;
      }
      ctx.restore();
    };
    const dispose=()=>{
      for(const m of marks)unstick(m);
      renderer?.releaseGeometry(glass);
      releasePose();stow(false);removeChild(a.root,hands);removeChild(room.root,layer);removeChild(room.popper,counter);
    };
    return {popper:room.popper,near,take,toss,update,releasePose,draw,dispose,get full(){return full;},
      toggle:()=>aiming=(!show||show.policy.tomatoes)&&!aiming,get aiming(){return aiming;},
      stats:()=>({portions,cycle,shot,mark,hits,aiming,lens,lensHits,spills,flight:shots.filter(s=>s.body.visible).length,splats:marks.filter(m=>m.body.visible).length})};
  };
  BL.maxisSnacks={create,trial};
})();
