// A lunge-feeding school, a side-slap splash, and the pressure wave that overtops Whale Watch's front weir.
(() => {
  "use strict";
  const BL=window.BL, M=BL.models, S=BL.scene, TAU=Math.PI*2;
  const smooth=(a,b,t)=>{const u=Math.max(0,Math.min(1,(t-a)/(b-a)));return u*u*(3-2*u);};
  const vertexRow=(g,points)=>points.map(p=>M.pushVert(g,...p));
  const patch=(g,a,b,c,d,color,glow)=>{
    const ids=[a,b,c,d];
    M.face(g,ids,color,{emissive:glow});M.face(g,ids.slice().reverse(),color,{emissive:glow});
  };
  const cache=M.scopedMap();
  const feedX=42,feedZ=-50.5,cloudHeight=13;
  const onyx = BL.pokerMarble.mineralAtlas(() => BL.pokerOnyxMap, 192);
  // Cut mineral bands follow each billow around to its underside, where the terrace sees them best.
  const stormGeometry=lite=>{
    const random=BL.math.mulberry32(9275),stone=M.geometry(),filaments=[[],[],[]],segments=lite?12:24;
    const usePhoto=!lite && typeof CanvasRenderingContext2D!=="undefined";
    const layers=[-1,-.88,-.865,-.83,-.68,-.64,-.60,-.38,-.30,-.285,-.09,-.065,-.052,.12,.15,.19,.43,.52,.54,.71,.86,1];
    const swatch=BL.pokerOnyxSwatch;
    let index=0;
    const billow=(x,y,z,w,h,d)=>{
      const seed=random()*TAU,fold=.13+random()*.10;
      const point=(a,v,lift=0)=>{
        const crimp=fold*Math.sin(2*a+seed+v*2)+.09*Math.sin(4*a-seed*.7+v)+.042*Math.cos(7*a+v*3);
        const lat=(v+(1-v*v)*crimp)*Math.PI*.5,rad=Math.cos(lat)*(1+.058*Math.sin(3*a+seed));
        return [x+(w+lift)*rad*Math.cos(a),y+(h+lift)*Math.sin(lat),z+(d+lift)*rad*Math.sin(a)];
      };
      let prev;
      for(let j=0;j<layers.length;j++){
        const row=[];
        for(let k=0;k<segments;k++)row.push(M.pushVert(stone,...point(k*TAU/segments,layers[j])));
        // Sample the specimen around each billow on the texture-free tier; its raw colours
        // are baked into faces once. The rotated billows expose different parts of the cut.
        const latitude=j ? (layers[j-1]+layers[j])*.5 : -1;
        const swatchRow=!usePhoto ? Math.min(swatch.height-1, Math.floor((.5-.5*Math.sin(latitude*Math.PI*.5))*swatch.height))*swatch.width : 0;
        if(prev)for(let k=0;k<segments;k++){
          const angle=(k+.5)*TAU/segments,next=(k+1)%segments;
          const glint=Math.max(0,Math.cos(angle-1.12+.24*layers[j]))**18;
          const v=Math.round(122+15*layers[j]+17*Math.cos(angle+seed)+glint*(10+12*(1+layers[j])));
          const color=[v,v+3,v+10];
          if(!usePhoto){
            const col=Math.floor((.5+.49*Math.sin(angle+seed))*swatch.width);
            const rgb=swatch.palette[swatch.texels.charCodeAt(swatchRow+col)-65];
            color[0]=Math.round(color[0]*(rgb>>16)/255);
            color[1]=Math.round(color[1]*(rgb>>8&255)/255);
            color[2]=Math.round(color[2]*(rgb&255)/255);
          }
          M.face(stone,[prev[k],row[k],row[next],prev[next]],color,{emissive:.60});
        }
        prev=row;
      }
      // Short branching cracks just outside the polished skin can light up independently.
      const group=filaments[index%3],side=index*2.4;
      let last=point(side,-.84,.08);
      for(let k=1;k<=8;k++){
        const a=side+k*.16+.13*Math.sin(k*3+seed),v=-.84+k*.13;
        const end=point(a,v,.08);
        group.push(M.beam(...last,...end,.066,"#cadcff",1));
        if(k===3 || k===6)group.push(M.beam(...end,...point(a+.36,v-.13,.09),.045,"#9eaaff",1));
        last=end;
      }
      index++;
    };
    billow(0,2,0,7.7,2.2,4.2);
    for(let i=0;i<12;i++){
      const a=i*TAU/12;
      billow(6.7*Math.cos(a),2.1+.7*random(),3*Math.sin(a),2.7+1.4*random(),1.9+random(),2+random());
    }
    billow(-2,4.4,-.7,4.7,3.6,3.5);billow(2.3,4,-1,4,2.9,3.2);
    stone.smooth=true;stone.chrome=.12;
    if(usePhoto){
      const bounds=S.boundsOf(stone);
      onyx(stone,bounds.min,bounds.max);
    }
    return {stone,arcs:filaments.map(parts=>M.merge(...parts))};
  };
  // The channel is anchored at the point of impact, with a thicker violet corona around its white core.
  const boltGeometry=()=>{
    const core=[],halo=[];
    const channel=(points,width)=>{
      for(let i=1;i<points.length;i++){
        const a=points[i-1],b=points[i],w=width*(1-.35*i/points.length);
        core.push(M.beam(...a,...b,w,"#effaff",1));
        halo.push(M.beam(...a,...b,w*3.2,"#927cff",1));
      }
    };
    const trunk=[[-1.3,cloudHeight+1.5,.2],[-.6,11.9,0],[-1.65,10,.35],[-.52,9.25,.28],
      [-.95,7.6,.50],[.84,6.4,.26],[.58,5.15,.52],[1.55,4.55,.23],[-.37,2.65,-.05],[.31,1.62,.18],[0,0,0]];
    channel(trunk,.21);
    channel([trunk[2],[-2.9,9.15,.42],[-3.1,8.06,.60],[-4.5,6.95,.42]],.11);
    channel([trunk[4],[.42,7.9,-.60],[1.64,7.45,-1.20],[2.8,7.62,-1.54]],.09);
    channel([trunk[6],[2.50,4.80,.75],[2.26,3.70,.8],[3.46,2.75,1.19]],.10);
    const glow=M.merge(...halo);glow.glassOpacity=.29;
    return {core:M.merge(...core),halo:glow};
  };
  // The temporary surge has its own soft, aerated edges. Bake a single tear
  // pattern per material on first use. Both tracks share these images.
  const aerated=kind=>M.cached(()=>{
    const c=document.createElement("canvas"),stream=kind===0,plume=kind===1;
    const width=c.width=stream?80:160,height=c.height=stream?256:112;
    const ctx=c.getContext("2d"),img=ctx.createImageData(width,height),pixels=img.data;
    const rand=BL.math.mulberry32(3475+kind),field=new Float32Array(4096);
    for(let i=0;i<field.length;i++)field[i]=rand();
    const noise=(x,y)=>{
      const i=Math.floor(x),j=Math.floor(y),s=x-i,t=y-j;
      const a=s*s*(3-2*s),b=t*t*(3-2*t),l=i&63,r=(i+1)&63,u=(j&63)*64,v=((j+1)&63)*64;
      return (field[u+l]*(1-a)+field[u+r]*a)*(1-b)+(field[v+l]*(1-a)+field[v+r]*a)*b;
    };
    for(let y=0,k=0;y<height;y++)for(let x=0;x<width;x++){
      const u=x/width,v=y/height;
      const eddy=noise(u*4,v*7),bend=u+.14*(eddy-.5)*(.25+v);
      const thread=noise(bend*(stream?23:17),v*(stream?6:15)+eddy);
      const small=noise(bend*53+thread,v*(stream?17:41)+eddy);
      const air=.27*eddy+.33*thread+.24*small+.16*rand();
      let opacity,white;
      if(stream){
        const edge=1-smooth(.14,.49,Math.abs(bend-.5)+v*.15);
        opacity=edge*(1-smooth(.21,1,v))*smooth(.14+.45*v,.6+.28*v,air);
        white=smooth(.28,.78,air)*(.89-.31*v);
      }else if(plume){
        const r=Math.hypot((u-.5)*2,(v-.54)*2);
        const f=1-smooth(.17,.95,r+.54*(.52-air));
        opacity=f*(.19+.79*smooth(.32,.68,air));
        white=.43+.57*smooth(.28,.73,air);
      }else{
        const edge=1-smooth(.28,.50,Math.abs(u-.5));
        const boil=1-smooth(.07,.58,v);
        opacity=edge*(.26+.69*air)*smooth(0,.07,v)*smooth(0,.24,1-v);
        white=smooth(.36,.69,air)*(.16+.84*boil);
      }
      pixels[k++]=28+192*white;pixels[k++]=81+161*white;pixels[k++]=115+137*white;pixels[k++]=255*opacity;
    }
    ctx.putImageData(img,0,0);return c;
  });
  const streaks=aerated(0),haze=aerated(1),breaker=aerated(2);
  const droplets=M.cached(()=>{
    const c=document.createElement("canvas");c.width=c.height=128;
    const ctx=c.getContext("2d"),rand=BL.math.mulberry32(8021);
    for(let j=0;j<104;j++){
      const a=j*2.4,r=Math.sqrt(rand())*60,w=(.36+1.57*rand()**3)*(1-r*.006);
      ctx.fillStyle=j%3?"#d6f3ff":"#89c1db";
      ctx.globalAlpha=.35+.6*rand();ctx.beginPath();
      ctx.ellipse(64+r*Math.sin(a),64+r*Math.cos(a),w,w*(1.1+rand()),0,0,TAU);
      ctx.fill();
    }
    return c;
  });
  const waterSkin=(g,image,rect)=>{
    g.imageSurface={rect,blend:"alpha",soft:true,cutout:true,featherEdge:true,fallback:image};
    g.twoSided=true;g.castShadow=false;
    return g;
  };
  const streamCount=lite=>lite?13:29;
  const runHeight=x=>(1-x*x)*(.74+.147*Math.cos(8*x)+.11*Math.sin(21*x)+.065*Math.cos(37*x));
  const runOut=x=>(1-x*x)*(.75+.24*Math.sin(10*x)+.09*Math.cos(19*x));
  // Phase zero brings the drifting storm over the feeding site once per minute.
  const geometry=lite=>{
    if(cache.has(lite))return cache.get(lite);
    const fish=M.geometry(), crown=M.geometry(), wave=M.geometry(), lip=M.geometry(), pour=M.geometry();
    const orange=[247,147,26], gold=[255,177,62], copper=[226,110,13];
    const rings=[[-.22,.05,.045],[-.07,.115,.068],[.095,.105,.065],[.22,.024,.026]];
    let prev;
    for(const [x,h,w] of rings){
      const row=[];
      for(let k=0;k<6;k++){const a=k*TAU/6;row.push(M.pushVert(fish,x,h*Math.cos(a),w*Math.sin(a)));}
      if(prev)for(let k=0;k<6;k++){const j=(k+1)%6;M.face(fish,[prev[k],prev[j],row[j],row[k]],k===0||k===5?gold:orange,{emissive:.85});}
      prev=row;
    }
    patch(fish,...vertexRow(fish,[[-.20,.03,0],[-.37,.14,0],[-.35,-.12,0],[-.20,-.03,0]]),copper,.85);
    const foam=[201,239,234], pale=[127,207,217], blue=[51,139,161];
    // A continuous low skirt follows the rolled flank. The higher spray
    // travels separately so the water has no sharp, saw-toothed edge.
    const random=BL.math.mulberry32(70739),segments=lite?26:52,ripple=M.geometry();
    let last;
    for(let i=0;i<=segments;i++){
      const a=i*TAU/segments,c=Math.cos(a),s=Math.sin(a);
      const high=(.044+.12*s*s+.053*s)*(.96+.13*Math.cos(7*a)+.08*Math.sin(13*a));
      const r=.81+.08*Math.cos(a*5)+.045*Math.sin(a*9);
      const row=vertexRow(crown,[[.53*c,-.02,.53*s],[r*c,high*.49,r*s],
        [(r+.16)*c,high*.9,(r+.16)*s],[(r+.22)*c,high,(r+.22)*s],[(r+.36)*c,-.013,(r+.36)*s]]);
      if(last)for(let j=0;j<4;j++)patch(crown,last[j],row[j],row[j+1],last[j+1],j===2?pale:blue,.44);
      last=row;
    }
    // A shallow, aerated patch stays behind when the sheet collapses.
    // Cluster the froth along the breaking edges rather than filling a disc.
    const froth=M.geometry(),bubbles=BL.math.mulberry32(7482);
    for(let i=0;i<(lite?72:270);i++){
      const a=i*2.4,r=.28+.7*Math.sqrt(bubbles()),x=r*Math.cos(a),z=r*Math.sin(a);
      const w=.01+.046*bubbles(),d=w*(.3+.48*bubbles()),y=.015+.09*bubbles();
      patch(froth,...vertexRow(froth,[[x-w,y,z],[x-w*.2,y+.04,z+d],[x+w,y,z+.3*d],[x+w*.1,0,z-d]]),
        i%5===0?foam:i%3?pale:blue,.61);
    }
    // Trailing foam breaks up in two staggered bands. Their widths taper
    // independently as the displacement wave spreads and flattens.
    for(let j=0;j<2;j++){
      last=null;
      for(let i=0;i<=segments;i++){
        const a=(i+.5*j)*TAU/segments,c=Math.cos(a),s=Math.sin(a);
        const r=1-.16*j+.025*Math.sin(7*a+j)+.018*Math.sin(11*a),w=.019+.016*Math.sin(5*a+j);
        const row=[M.pushVert(ripple,r*c,0,r*s),M.pushVert(ripple,(r-w)*c,.018,(r-w)*s)];
        if(last && (i+3*j)%5)patch(ripple,last[0],last[1],row[1],row[0],j?blue:pale,.53);
        last=row;
      }
    }
    // A pressure front rolls over the weir. Taper the shoulders all the
    // way into the sea and break up the skyline along the advancing lip.
    last=null;
    for(let i=0;i<=segments;i++){
      const x=2*i/segments-1,edge=1-x*x;
      const crest=.41*edge*(.89+.09*Math.cos(11*x)+.048*Math.sin(25*x)+.06*random());
      const z=-1.74*x*x+.14*Math.sin(7*x);
      const row=[[-3.8,-.032],[-2.1,crest*.26],[-.76,crest*.73],[-.19,crest],[.31,crest*.88],[.21,crest*.55],[.68,-.032]]
        .map(([d,y])=>M.pushVert(wave,x,y,z+d));
      if(last)for(let j=0;j<row.length-1;j++)patch(wave,last[j],row[j],row[j+1],last[j+1],j===3?foam:blue,.48);
      last=row;
    }
    waterSkin(wave,breaker,[-1,-.04,2,.49]);
    // The top and the falling ribbons use the same irregular line of
    // separation. There is no vertical face between neighbouring falls.
    const count=streamCount(lite);
    let prior;
    for(let i=0;i<=count*2;i++){
      const x=i/count-1,h=runHeight(x),z=runOut(x);
      const row=[[-2.4,-.13],[-1.4,h*.29],[-.65,h*.71],[-.32,h*.94],[-.12,h],[.11,h*.87],[.23,h*.42],[.3,-.11]]
        .map(([d,y])=>M.pushVert(lip,x,y,z+d));
      if(prior)for(let j=0;j<row.length-1;j++)patch(lip,prior[j],row[j],row[j+1],prior[j+1],j===4?foam:blue,.57);
      prior=row;
    }
    waterSkin(lip,breaker,[-1,-.16,2,1.24]);
    // One arcing stream in normalised flight time. Equal time steps
    // lengthen under gravity and stretch the bubbles as the stream falls.
    last=null;
    for(let i=0;i<=12;i++){
      const t=i/12,y=-(.12*t+.88*t*t),w=.48-.17*t+.036*Math.sin(21*t);
      const row=[];
      for(let j=-1;j<=1;j++)row.push(M.pushVert(pour,j*w+.05*Math.sin(14*t),y,t+.04*(1-j*j)));
      if(last)for(let j=0;j<2;j++)patch(pour,last[j],row[j],row[j+1],last[j+1],pale,.61);
      last=row;
    }
    waterSkin(pour,streaks,[-.55,-1,1.1,1.02]);
    const tuft=waterSkin(M.panel({w:1,h:1,color:"#b1d6da",tilesX:1,tilesY:1}),haze,[-.5,-.5,1,1]);
    // Crossed sprays share a trajectory but stay visible in profile.
    const drop=M.geometry();
    for(const side of [-1,1]){
      const row=vertexRow(drop,[[-.62,-.63,-.44*side],[.62,-.63,.44*side],[.62,.63,.44*side],[-.62,.63,-.44*side]]);
      M.face(drop,row,foam,{emissive:.8});
    }
    waterSkin(drop,droplets,[-.62,-.63,1.24,1.26]);
    const pack=g=>{g.castShadow=false;g.fogPierce=.55;return BL.pokerMarble.exactMesh(g);};
    waterSkin(crown,haze,[-1.28,-.16,2.56,.43]);
    const storm=stormGeometry(lite),bolt=boltGeometry();
    const kit={cloud:pack(storm.stone),arcs:storm.arcs.map(pack),bolt:pack(bolt.core),halo:pack(bolt.halo),ripple:pack(ripple),froth:pack(froth),fish:pack(fish),crown:pack(crown),wave:pack(wave),lip:pack(lip),pour:pack(pour),tuft:pack(tuft),drop:pack(drop)};
    cache.set(lite,kit);return kit;
  };
  const build=(parent,lite,top,weirX)=>{
    const g=geometry(lite),random=BL.math.mulberry32(4971);
    const add=(p,geo=null)=>{const n=S.createNode({geometry:geo});S.addChild(p,n);return n;};
    const event=add(parent),school=add(event),spray=add(event),crown=add(event,g.crown),crest=add(event,g.wave),lip=add(event,g.lip),spill=add(event),white=add(event);
    const cloud=add(parent,g.cloud),arcs=g.arcs.map(geo=>add(cloud,geo)),bolt=add(event),ring=add(event,g.ripple),foam=add(event,g.froth);
    add(bolt,g.bolt);add(bolt,g.halo);
    bolt.position.x=ring.position.x=feedX;bolt.position.y=top;ring.position.y=top+.10;bolt.position.z=ring.position.z=feedZ;
    const fish=[],drops=[],mouth=new Float64Array(3);
    const count=lite?30:60;
    for(let i=0;i<count;i++){
      const a=random()*TAU,r=Math.sqrt(random()),x=3.5*r*Math.cos(a),z=2.1*r*Math.sin(a);
      const depth=i%3===0?.055+random()*.09:.30+random()*.67;
      const delay=i/count*.26,heading=a-delay*.62,wag=a-delay*8;
      fish.push({node:add(school,g.fish),x,z,depth,delay,heading,size:1.0+.55*random(),
        sinHeading:Math.sin(heading),cosHeading:Math.cos(heading),sinWag:Math.sin(wag),cosWag:Math.cos(wag)});
    }
    for(let i=0;i<(lite?16:42);i++){
      const along=random()*2-1,side=i%3?1:-1;
      drops.push({n:add(spray,g.drop),along,side,vx:.8+along*(1+random()*2),
        vy:(.75+random()*.95)*(side>0?1:.71),vz:side*(1.7+random()*3.3),
        delay:.13*(1-along)+.21*random(),size:.78+.87*random()});
    }
    const drain=add(event),streams=[],plumes=[],ribbons=streamCount(lite),bursts=lite?13:34,front=lite?11:26;
    for(let i=0;i<ribbons;i++){
      const x=(i+.2+.6*random())*2/ribbons-1;
      streams.push({node:add(spill,g.pour),drift:random()-.5,
        spray:lite?null:add(drain,g.tuft),x,h:runHeight(x),z:runOut(x),
        width:(2.8+2.9*random())/ribbons,delay:x*x*.53+.18*random(),
        end:4.45+5.47*random()-2.9*x*x,phase:random()*TAU,rate:2+random()*3,power:.48+.52*random()});
    }
    for(let i=0;i<bursts+front;i++){
      const node=add(white,g.tuft),burst=i<bursts;
      node.rotation.y=(random()-.5)*1.63;
      plumes.push({node,burst,x:burst?random()*2-1:(i-bursts+.5)*2/front-1,
        side:i%3?1:-1,delay:random()*.38,drift:random()*2-1,phase:random()*TAU,
        rate:2.2+random()*3,power:.16+.84*random()});
    }
    const update=(t,w,calm,stormX,stormZ)=>{
      const since=t+10,phase=since*TAU/60;
      event.position.x=w?w.offsetX:0;event.position.z=w?w.offsetZ:0;
      cloud.position.x=feedX+stormX;cloud.position.z=feedZ+stormZ;
      cloud.position.y=top+cloudHeight+.35*Math.sin(phase);
      const charging=since>=57.8 && since<60;
      for(let i=0;i<arcs.length;i++){
        const arc=arcs[i],tick=Math.floor((since-57.8)*18);
        arc.visible=charging && (calm?i===1:(tick+i*7)%5<2 || (since>59.45 && (tick+i)%3===0));
        if(arc.visible)arc.glow=calm?.50:1.65;
      }
      bolt.visible=!!w && since>=0 && since<(calm?.22:.42);
      if(bolt.visible){
        bolt.children[0].glow=calm?.62:1.8;
        bolt.children[1].visible=!calm;
        const fading=1-smooth(.17,.42,since);
        bolt.children[0].smokeOpacity=(calm?.65:1)*fading;
        bolt.children[1].smokeOpacity=fading;
      }
      // Reuse the strike ripple for the spreading wake after the breach.
      const hit=w?t-w.contact:-Infinity,wake=hit-.22,size=w?w.body.scale.x:1;
      ring.visible=!!w && ((since>=0 && since<1.5) || (!calm && wake>=0 && wake<4.6));
      if(ring.visible){
        if(wake<0){
          ring.position.x=feedX;ring.position.z=feedZ;
          ring.scale.x=ring.scale.z=.22+3.5*since;ring.smokeOpacity=1-smooth(.52,1.5,since);
        }else{
          const radius=3+4.3*wake-.34*wake*wake;
          ring.position.x=w.hitX;ring.position.z=-50;
          ring.scale.x=radius+2.5*size;ring.scale.z=radius*.85;
          ring.smokeOpacity=.46*smooth(0,.35,wake)*(1-smooth(1.3,4.6,wake));
        }
      }
      school.visible=!!w && since>=0 && t<1.35;
      if(school.visible){
        const b=w.body;
        BL.pokerBlueWhale.mouthAt(mouth,w);
        const mx=b.position.x-w.offsetX+mouth[0],my=b.position.y+mouth[1],mz=b.position.z-w.offsetZ+mouth[2];
        // Every swimmer shares both frequencies. Rotate its baked phase by the school clock.
        const heading=since*.62,sh=Math.sin(heading),ch=Math.cos(heading),sw=Math.sin(since*8),cw=Math.cos(since*8);
        for(const f of fish){
          const n=f.node,age=since-f.delay;
          n.visible=age>=0;
          if(!n.visible)continue;
          // Fish break the water at the contact point and spread into a shoal in the upper metre.
          const fan=smooth(0,1.6,age),sinAngle=f.sinHeading*ch+f.cosHeading*sh,cosAngle=f.cosHeading*ch-f.sinHeading*sh;
          const x=feedX+f.x*(.09+.91*fan)+fan*1.1*cosAngle;
          const z=feedZ+f.z*(.09+.91*fan)+fan*.63*sinAngle;
          const y=top-f.depth*smooth(0,.8,age)-.045*fan*(1+2*sinAngle*cosAngle);
          n.scale.x=n.scale.y=n.scale.z=f.size*(.3+.7*smooth(0,.18,age));
          const into=t>-2?smooth(y-1.05,y+.08,my):0;
          n.visible=into<1;
          n.position.x=x+(mx-x)*into;n.position.z=z+(mz-z)*into;n.position.y=y+(my-y)*into;
          n.rotation.y=-f.heading-heading-Math.PI*.5+.12*(f.sinWag*cw+f.cosWag*sw);
          n.rotation.z=.08*cosAngle;
        }
      }
      const weir=w?.spillZ!=null,lipZ=weir?w.spillZ-w.offsetZ:null;
      const intensity=calm?.72:1, direction=!weir || lipZ>-50?1:-1;
      // Reuse the same pool for the smaller bow spray on ascent. All ages
      // are absolute so a slow frame cannot detach the splash from the body.
      // Carry the churn from the feeding patch to the trailing flukes.
      // On re-entry, entrained air drifts forward and dissipates more slowly than spray.
      const rising=hit<0,age=rising && w?t-w.emerge:hit;
      foam.visible=!!w && age>=0 && (rising || hit<7);
      if(foam.visible){
        const spread=rising?smooth(0,3.8,age):smooth(0,4,hit);
        const surge=smooth(0,.85,hit);
        foam.position.x=rising?feedX+spread:feedX+1+surge*(w.hitX-feedX-1)+1.4*spread;
        foam.position.z=rising?feedZ+.5*spread:-50;
        foam.position.y=top+.06;
        foam.scale.x=rising?1.6+3*spread:4.6+4.6*(size-1)*surge+3.6*spread;
        foam.scale.z=rising?1.3+spread:2.3+2.3*(size-1)*surge+4.8*spread;
        foam.smokeOpacity=intensity*(rising?.62*smooth(0,.5,age):(.62+.3*surge)*(1-smooth(1,7,hit)));
      }
      crown.visible=!!w && age>=0 && age<(rising?2.1:2.65);
      spray.visible=!!w && !calm && age>=0 && age<(rising?1.75:2.8);
      if(crown.visible || spray.visible){
        const u=age/(rising?2.1:2.65),r=1.6*size+4.7*u;
        const speed=rising?3.1:w.hitSpeed;
        crown.position.x=spray.position.x=rising?feedX:w.hitX;
        crown.position.z=spray.position.z=rising?feedZ:-50;
        crown.position.y=spray.position.y=top+.045;
        crown.scale.x=r+(rising?0:3.6*size);crown.scale.z=r*.86*w.side;
        crown.scale.y=.02+1.42*speed*4*u*Math.max(0,1-u)*intensity;
        crown.smokeOpacity=.65*smooth(0,.055,u)*(1-smooth(.45,1,u));
        if(spray.visible)for(const d of drops){
          const a=age-d.delay*(rising?.5:1),n=d.n,vy=d.vy*speed,y=a*(vy-4.9*a);
          n.visible=a>0 && y>0;
          if(!n.visible)continue;
          const vx=d.vx,vz=d.vz*w.side,up=vy-9.8*a;
          n.position.x=d.along*(rising?1.6:4.4)*size+vx*a;
          n.position.y=y;n.position.z=w.side*d.side*size+vz*a;
          n.rotation.z=-Math.atan2(vx,Math.hypot(vz,up));n.rotation.x=Math.atan2(vz,up);
          n.scale.x=n.scale.z=d.size*(rising?.56:1)*(.61+.55*a);n.scale.y=n.scale.x*(1+.095*Math.abs(up));
          n.smokeOpacity=smooth(0,.18,y)*(1-smooth(1.53,2.77,age));
        }
      }
      // At a weir the front slows and feeds the falling sheet. In open
      // water it travels on with its foam until both dissipate.
      crest.visible=!!w && hit>=.18 && hit<5.4;
      if(crest.visible){
        const u=Math.min(1,(hit-.18)/3.45), swell=smooth(.18,1.15,hit)*(1-smooth(3.65,5.4,hit));
        crest.position.x=w.hitX+(weirX-w.hitX)*u;crest.position.y=top+.10;
        crest.position.z=-50+(weir?(lipZ+50)*u:6*(hit-.18));
        crest.scale.x=3+(w.spillSpan*.79-3)*u;crest.scale.z=direction*(.55+.64*u);
        crest.scale.y=.02+(.86+4.15*u*u*u)*swell*intensity;crest.smokeOpacity=1-smooth(4.4,5.4,hit);
      }
      spill.visible=weir && hit>=3.34 && hit<13.5;
      drain.visible=lip.visible=spill.visible;
      if(spill.visible){
        const strength=smooth(3.34,4.09,hit)*(1-smooth(4.34,12.6,hit));
        const rise=(.25+1.52*(1-smooth(3.88,6.3,hit)))*strength*intensity;
        spill.position.x=weirX;spill.position.z=lipZ+.10*direction;
        spill.position.y=top+.045;
        spill.scale.x=w.spillSpan*(.66+.32*strength);spill.scale.z=direction;
        lip.position.x=spill.position.x;lip.position.y=spill.position.y;lip.position.z=spill.position.z;
        lip.scale.x=spill.scale.x;lip.scale.z=direction;lip.scale.y=Math.max(.001,rise);
        lip.smokeOpacity=strength;
        const fall=hit-3.34;
        spill.scale.y=.03+Math.min(55,2.8*fall+4.9*fall*fall);
        for(const f of streams){
          const n=f.node,age=fall-f.delay,flow=smooth(0,.33,age)*(1-smooth(f.end-3,f.end,age));
          n.visible=flow>0;
          if(f.spray)f.spray.visible=n.visible && !calm;
          if(!n.visible)continue;
          const pulse=calm?0:Math.sin(f.phase+age*f.rate);
          const drop=Math.min(55,age*(2.8+4.9*age))*f.power;
          const head=rise*f.h*.91,fan=Math.sqrt(drop)*(.42+.24*f.power+.054*pulse);
          n.position.x=f.x+.012*pulse;n.position.y=head/spill.scale.y;n.position.z=f.z+.07;
          n.scale.y=(drop+head)/spill.scale.y;
          n.rotation.y=.17*f.drift;
          n.scale.z=.26+fan;
          n.scale.x=f.width*(.51+.36*flow+.18*pulse);
          n.smokeOpacity=flow*(.51+.14*pulse)*intensity;
          // A faster parcel peels off each stream and accelerates through
          // the near field. Fade the tail before recycling below the camera.
          if(f.spray && !calm){
            const m=f.spray,flight=(age+f.phase)%1.68;
            const d=flight*(1.74+4.9*flight),span=1+flight;
            m.visible=d<drop;
            m.position.x=weirX+spill.scale.x*f.x+f.drift*flight;
            m.position.y=top+head-d;
            m.position.z=lipZ+direction*(f.z+.26+flight*(1.23+f.power));
            m.scale.x=span*(.36+f.power*.58);m.scale.y=span*(1.09+2.07*flight);
            m.rotation.z=f.drift*.27;
            m.smokeOpacity=.57*flow*smooth(0,.22,flight)*(1-smooth(.8,1.68,flight))*smooth(0,1,drop-d);
          }
        }
      }
      // The heave travels with the wave. Tufts break free ahead of it and
      // the wind carries spray back over the edge as the surge subsides.
      white.visible=!!w && hit>=0 && hit<(weir?10:5.4);
      if(white.visible){
        const u=Math.min(1,Math.max(0,(hit-.18)/3.45)),arrival=weir?smooth(2.8,3.89,hit):0;
        const push=1-smooth(4.06,weir?9.9:5.4,hit);
        for(const f of plumes){
          const n=f.node,impact=f.burst,a=hit-f.delay;
          n.visible=impact?a>=0 && a<2.87:hit>.45;
          if(!n.visible)continue;
          const pulse=calm?0:Math.sin(hit*f.rate+f.phase);
          if(impact){
            const b=Math.min(1,a/2.87),launch=(.73+.68*f.power)*w.hitSpeed;
            const lift=Math.max(0,a*(launch-4.9*a));
            n.position.x=w.hitX+f.x*(4.7*size+1.5*b)+a*f.drift;
            n.position.z=-50+f.side*w.side*(1.41*size+2.24*a);
            n.position.y=top+.14+intensity*(.48*lift+.26*b);
            n.scale.x=(1.35+2.55*b)*size;n.scale.y=intensity*(.68+lift+.57*b);
            n.rotation.z=-f.drift*.42;
            n.smokeOpacity=intensity*smooth(0,.14,a)*(1-smooth(.83,2.87,a))*.95;
          }else{
            const x=f.x,edge=1-x*x,flare=f.power*(.78+.22*pulse);
            const surge=crest.visible?crest.scale.y*.38:0;
            const height=surge*(1-arrival)+(spill.visible?lip.scale.y*runHeight(x):0)*arrival;
            n.position.x=w.hitX+(weirX-w.hitX)*u+x*((1-arrival)*crest.scale.x+arrival*spill.scale.x);
            n.position.y=top+height*(arrival+(1-arrival)*edge)+(.04+.24*flare)*push;
            n.position.z=(weir?-50+(lipZ+50)*u:crest.position.z)+direction*((1-arrival)*(-1.74*x*x)+arrival*(runOut(x)+.13)+f.drift*.33);
            n.scale.x=(.95+1.48*flare)*(.76+.3*u);
            n.scale.y=(.34+flare*(.41+1.37*arrival))*push*intensity+.03;
            n.smokeOpacity=smooth(.45,1.68,hit)*push*intensity*edge*(.56+.39*flare);
          }
        }
      }
    };
    return {update,cloud,arcs,bolt,ring,school,crown,spray,foam,crest,spill};
  };
  BL.pokerWhaleBreach=Object.freeze({build,smooth});
})();
