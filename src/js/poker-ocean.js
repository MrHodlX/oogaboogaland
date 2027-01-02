// Den-local interpretation of the existing mempool and block feeds. The block
// rehearsal has its own clock and never publishes an event to the island.
(() => {
  "use strict";
  const BL=window.BL,M=BL.models,pi=Math.PI;
  // Refract a grid of rays through crossing swells once. Where the rays
  // converge, their footprints pile up to produce the fine lines on the stone.
  // The slow counter-drift of two projections breaks up their repetition.
  const sunlight=M.cachedSteps(function* (slice){
    const size=256,n=2*size,flux=new Float32Array(size*size);
    const canvas=document.createElement("canvas");canvas.width=canvas.height=size;
    const ctx=canvas.getContext("2d"),pixels=ctx.createImageData(size,size);
    const rand=BL.math.mulberry32(1709),waves=[];
    for(let i=0;i<9;i++){
      const a=i*2.4,k=.083+i*.031;
      waves.push([Math.cos(a),Math.sin(a),k,rand()*6.28,1.55/k/Math.sqrt(2+i)]);
    }
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){
      if(!i && !(j&7))yield* BL.buildTasks.pause(slice);
      const x=i*.5,y=j*.5;
      let u=x,v=y;
      for(let k=0;k<waves.length;k++){
        const w=waves[k],s=w[4]*Math.sin((x*w[0]+y*w[1])*w[2]+w[3]);
        u+=w[0]*s;v+=w[1]*s;
      }
      const a=Math.floor(u),b=Math.floor(v),h=u-a,l=v-b;
      const p=(b&255)*size,q=((b+1)&255)*size,c=a&255,d=(a+1)&255;
      flux[p+c]+=(1-h)*(1-l);flux[p+d]+=h*(1-l);
      flux[q+c]+=(1-h)*l;flux[q+d]+=h*l;
    }
    for(let i=0;i<flux.length;i++){
      if(!(i&4095))yield* BL.buildTasks.pause(slice);
      const x=(i%size)/128-1,y=Math.floor(i/size)/128-1;
      const fade=Math.max(0,1-x*x-y*y);
      const data=pixels.data,j=i*4;
      data[j]=81;data[j+1]=222;data[j+2]=248;
      data[j+3]=Math.min(196,11+3.6*flux[i]**1.33)*fade;
    }
    ctx.putImageData(pixels,0,0);
    return projection(canvas);
  });
  const projection=canvas=>{
    const g=M.panel({w:1,h:1,tilesX:1,tilesY:1,color:"#ffffff",emissive:1});
    g.castShadow=false;
    g.imageSurface={rect:[-.5,-.5,1,1],fallback:()=>canvas,blend:"add",soft:true,cutout:true,bright:.09};
    return g;
  };
  // Angled light shafts taper independently, fading away before the seafloor.
  const shafts=M.cached(()=>{
    const canvas=document.createElement("canvas");canvas.width=256;canvas.height=256;
    const c=canvas.getContext("2d"),rand=BL.math.mulberry32(3052);
    for(let j=0;j<45;j++){
      const x=94+rand()*149,w=1+rand()**3*27;
      const ramp=c.createLinearGradient(x,0,x-75,222);
      const strength=rand()*.085;
      for(const [u,v] of [[0,0],[.18,1],[.51,.65],[1,0]])ramp.addColorStop(u,"rgba(122,244,247,"+v*strength+")");
      c.fillStyle=ramp;c.beginPath();c.moveTo(x,0);c.lineTo(x+w,0);
      c.lineTo(x+w-65,241);c.lineTo(x-95,241);c.fill();
    }
    return projection(canvas);
  });
  const school=lite=>{
    const rand=BL.math.mulberry32(210000),g=M.geometry();
    for(let j=0;j<(lite?16:80);j++){
      const x=rand()*7-3.5,y=rand()*2.8-1.4,z=rand()*2-1,r=.054+rand()*.11;
      const a=M.pushVert(g,x-r,y,z),b=M.pushVert(g,x+r,y,z),c=M.pushVert(g,x,y+.46*r,z),d=M.pushVert(g,x,y-.46*r,z);
      M.face(g,[a,c,b,d],j%3?[253,184,60]:[255,244,154],{emissive:1});
      M.face(g,[a,b,M.pushVert(g,x,y,z+r*.6)],[255,222,142],{emissive:1});
    }
    g.fogPierce=1;g.castShadow=false;return BL.pokerMarble.exactMesh(g);
  };
  // The bay stays live upstairs while the gallery reef is still unloaded.
  const create=(crossing,volcano)=>{
    const updateBay=(now,calm)=>{
      const t=calm?0:now%86400;
      crossing.update(t,now%900,calm);
      volcano.update(t);
      return t;
    };
    const current={age:Infinity,height:0,rehearsal:false,fresh:false,inflow:0,visitor:false,scatter:0,
      cues:0,dim:1};
    let when=-Infinity,latest=-1,sample=-Infinity,guest=-Infinity,seen="";
    const stats=(e,now)=>{
      if(!Number.isFinite(e.inflow) || e.inflow<0)return;
      current.inflow=e.inflow;sample=now;
      if(e.recent)for(const tx of e.recent){
        if(tx && tx.value>=1e10 && tx.txid && tx.txid!==seen){
          guest=now;seen=tx.txid;break;
        }
      }
    };
    const block=(height,now)=>{
      if(!Number.isSafeInteger(height) || height<=latest || height<1)return;
      latest=height;current.height=height;current.rehearsal=false;when=now;
    };
    const replay=(height,now)=>{
      if(!current.rehearsal && now-when<25)return;
      current.height=height;current.age=0;current.rehearsal=true;when=now;
    };
    const sampleAt=now=>{
      current.age=Math.max(0,now-when);
      current.fresh=now-sample<90;
      current.visitor=now-guest<36;
    };
    return Object.assign(current,{stats,block,replay,sampleAt,crossing,volcano,updateBay});
  };
  const buildSteps=function* (add,root,lite,slice,current,outlets){
    const models=yield* BL.pokerOceanModels.buildSteps(add,lite,slice,outlets,current.volcano);
    const life=yield* BL.pokerOceanLife.buildSteps(add,root,lite,slice,current.crossing);
    const group=school(lite),schools=[];
    for(let j=0;j<25;j++)schools.push(add(group));
    const pools=[],curtains=[];
    if(!lite){
      const light=yield* sunlight.steps(slice),rays=shafts();
      yield* BL.buildTasks.pause(slice);
      for(const y of [-14.4,-27.6]){
        for(const s of [-1,1])for(let j=0;j<4;j++){
          const n=add(light,-6+s*21,y+.046,-24+j*20);
          n.rotation.x=-pi/2;n.scale.y=24;
          pools.push(n);
        }
        for(const z of [-26,34,40]){
          const n=add(light,-6,y+.044,z);
          n.rotation.x=-pi/2;n.scale.y=17;
          pools.push(n);
        }
      }
      const water=add(light,-6,models.basin.level+.018,1);
      water.rotation.x=-pi/2;water.scale.y=22;
      pools.push(water);
      for(let i=0;i<4;i++){
        // Keep the moving light sheets beyond the glass, including the landings.
        const a=i*pi*.5,d=i%2?42:i===2?57:49,z=i%2?16:6;
        for(const s of [-1,1]){
          const n=add(rays,-6+Math.sin(a)*d+Math.cos(a)*s*16,-14,z+Math.cos(a)*d-Math.sin(a)*s*16,a);
          n.scale.x=32;n.scale.y=36;
          curtains.push(n);
        }
      }
    }
    let approach=0,rate=0,distance=0;
    const update=(dt,now,calm,sky)=>{
      current.sampleAt(now);
      const age=current.age,t=current.updateBay(now,calm);
      approach+=((current.visitor?1:0)-approach)*Math.min(1,dt*.46);
      life.update(t,calm,calm?0:approach);
      const whale=life.leviathan.body;
      const shadow=whale.visible && !calm ? Math.max(0,1-Math.abs(whale.position.x+6)/65) : 0;
      models.update(t,age,calm);
      current.scatter=!calm && age>3 && age<12?Math.sin(pi*.5*Math.min(1,(age-3)/1.5,(12-age)/6)):0;
      current.dim=(1-.53*current.scatter)*(1-.27*shadow);
      const storm=calm?0:Math.max(0,Math.cos(t*.103))**36;
      for(let i=0;i<pools.length;i++){
        const p=pools[i],k=t*.28+i;
        p.scale.x=24+1.7*Math.sin(k);p.rotation.y=.41*i+.12*Math.sin(k*.6);
        p.smokeOpacity=(.68+.22*Math.cos(k)+storm*.18)*current.dim*(1-BL.math.clamp((p.position.z-3)/14,0,1));
        p.glow=1+(sky?.power?sky.power*(calm?.4:1+.62*Math.cos(i*.67-sky.age)):0);
      }
      for(let i=0;i<curtains.length;i++){
        const shaft=curtains[i];
        shaft.rotation.z=.12*Math.cos(t*.14+i);
        shaft.smokeOpacity=(.64+.18*Math.sin(t*.33+i)+.17*storm)*(1-BL.math.clamp((shaft.position.z-4)/22,0,1));
      }
      const demand=current.fresh?Math.min(1,current.inflow/3000):.23;
      rate+=(demand-rate)*Math.min(1,dt*.64);
      if(!calm)distance+=dt*(1.1+4*rate);
      const burst=age>=15 && age<20,fold=burst && !calm?Math.sin((age-15)*pi/5):0;
      for(let i=0;i<schools.length;i++){
        const n=schools[i],p=n.position;
        n.visible=burst || i<4+Math.round(rate*15);
        if(!n.visible)continue;
        const a=i*2.4+t*.21,arc=i*.48+age*.43;
        p.x=-6+((calm?0:distance)+i*27)%69-34.5;
        p.y=-6-(i*7%24)+Math.sin(a);p.z=54+4*Math.sin(2*a);
        if(shadow){
          const gap=p.x-whale.position.x;
          p.y+=Math.tanh(p.y+16)*shadow*5.5*Math.max(0,1-Math.abs(gap)/28);
        }
        if(fold){
          p.x+=(Math.cos(arc)*11-6-p.x)*fold;
          p.y+=(-16+7*Math.sin(arc)-p.y)*fold;
        }
        // The entire formation has to clear the rock, even during a block.
        p.y=BL.pokerOceanModels.channelY(p.y,p.z);
        n.glow=burst?1.7:.79+.16*Math.cos(a);
        if(sky?.power)n.glow+=sky.power*(calm?.32:.88+.71*Math.sin(i*.96-sky.age*1.9));
      }
    };
    return Object.assign(current,{life,models,schools,pools,update});
  };
  BL.pokerOcean=Object.freeze({create,buildSteps});
})();
