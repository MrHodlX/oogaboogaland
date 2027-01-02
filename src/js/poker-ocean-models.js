// Submerged scenery, the volcano and the meltwater pool beneath the viewing ice.
(() => {
  "use strict";
  const BL=window.BL,M=BL.models,pi=Math.PI,tau=pi*2;
  const pack=p=>{
    const g=M.merge(...p);g.fogPierce=1;g.castShadow=false;
    return BL.pokerMarble.exactMesh(g);
  };
  const box=(x,y,z,w,h,d,color,e=.66)=>M.box({w,h,d,color,emissive:e,offset:{x,y,z}});
  const dot=(x,y,z,r,c,e=1)=>M.moved(M.lathe({profile:[[0,-r],[r,0],[0,r]],segments:6,color:c,emissive:e}),x,y,z);
  // Six rivers meet the ice. Offsets measure distance round the shore,
  // so the outer two turn onto the flanks instead of ending at the corners.
  const drop=.16,mouths=[-38.8,-13.8,-3.1,3.7,12.1,37.6],widths=[.51,.62,.83,.69,.46,.57];
  // In the passage above the banks rising from B2, keep the
  // centres of the schools 9–17 m down. Ease into that channel before the
  // first flank, leaving room for the trailing tentacles and wing tips.
  const channelY=(y,z)=>{
    if(z<=0)return y;
    const u=Math.min(1,z/16),lane=-13+4*Math.tanh((y+13)/4);
    return y+(lane-y)*u*u*(3-2*u);
  };
  const crabLedges=[[28,3],[28.7,7],[28.2,11],[27,15]];
  const caldera=function* (add,cx,lite,slice){
    const rand=BL.math.mulberry32(210079),rock=M.geometry(),melt=M.geometry();
    const n=lite?35:110,steps=lite?6:16;
    const fire=["#6c211b","#bf3114","#fb490e","#ff8418","#ffbe43","#ffe898"].map(BL.math.hexToRgb);
    // Follow the same broken banks with the crust and incandescent core so no
    // ribbon floats off the surface when seen obliquely from a window seat.
    const courses=[-.82,-.45,-.23,-.067,.096,.29,.48,.78];
    const peaks=[.84,1.35,1.58,2.34,1.49,1.65,1.17,.83];
    const lower=BL.pokerGalleryLifts.lower,edge=BL.pokerBasement.volcanicEdge;
    const smooth=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
    // Store across-stream position, downhill travel and stream identity
    // in the melt. The banks interpolate their heat and exposed ridges.
    const hot=[],cold=[],contacts=[],sea=BL.pokerFloor.TOP;
    const vertex=(g,p)=>{
      if(g===melt){
        if(p.hot!==undefined)return p.hot;
        if(!lite)hot.push(Math.round((1+p.across)*127.5),Math.round(p.t*255),16+p.channel*32);
        return p.hot=M.pushVert(g,p.x,p.y,p.z);
      }
      if(p.cold!==undefined)return p.cold;
      if(!lite)cold.push(Math.min(255,Math.round(255*p.heat)),Math.round(255*p.exposure),0);
      return p.cold=M.pushVert(g,p.x,p.y,p.z);
    };
    const triangle=(a,b,c,band)=>{
      const lava=band>=0,g=lava?melt:rock;
      let color;
      if(lava){
        const k=band===1 || band===4?1:band===2 || band===3?3:0;
        color=fire[k+Math.floor(rand()*(k===3?3:2))];
      }else{
        const s=rand(),heat=(a.heat+b.heat+c.heat)/3;
        color=[9+14*s+108*heat,6+8*s+18*heat,11+9*s].map(Math.round);
      }
      M.face(g,[vertex(g,a),vertex(g,b),vertex(g,c)],color,{emissive:lava || !lite?1:.69});
      if(!lite)g.faces[g.faces.length-1].water=lava?"magmaFall":"basalt";
    };
    // The front semicircle opens out into the submerged banks. The back
    // follows the same two end vertices all the way round to the sea bed.
    // Lift the rim and pool together. The crown tapers away before the
    // submerged whale channel, leaving the gallery inlets at their old level.
    const centreZ=BL.pokerAquarium.summitZ,lift=1.08,poolY=2.04+lift,backSteps=lite?24:64;
    const crest=a=>.21*Math.sin(7*a)+.14*Math.cos(11*a)+.08*Math.sin(19*a);
    let last;
    for(let j=0;j<=n;j++){
      // Space the rows farther apart horizontally and closer in depth
      // towards B2. Both tessellations land exactly on the inlet row.
      const t=j/n,crown=1-smooth(t/.4),w=53+107*t-43*crown;
      const q=Math.min(1,t/.6),run=Math.max(0,(q-.2)/.8);
      const depth=-lower*(q+.6*q*q*(1-q))+65*Math.max(0,t-.6)-(2.35+lift)*crown;
      const join=smooth((depth-19)/7);
      const fan=smooth((t-.04)/.36),radius=5.7+1.48*Math.min(6,t*46);
      const rimPoint=(a,y,noise)=>{
        const r=radius+crest(a)+noise;
        return {x:r*Math.sin(a),y,z:centreZ-r*Math.cos(a),angle:a};
      };
      const row=[],lines=[],bend=1.71*Math.sin(8*t)+.61*Math.sin(21*t);
      const point=(x,heat,across=0,channel=-1)=>{
        const bed=channel>=0,u=x/w,a=29*u+.79*Math.sin(9*t+u*7);
        const rib=Math.sin(a)+.46*Math.sin(2.68*a)+.24*Math.cos(6.8*a);
        const rough=bed?.055:.19+Math.min(.55,2*t);
        const levee=bed?.12*(1-across*across):(.25+.58*Math.sin(pi*t))*rib+.21*heat;
        const s=x+bend,d=Math.abs(s),flank=smooth((d-4)/17);
        const wrap=1-smooth((d-42)/50);
        // Roll gradually under the whale. The side mouths are farther
        // inland, so put more of their run below the flukes.
        const slope=run**(2.6+.9*flank)*wrap;
        const [bx,bz]=edge(Math.sign(s)*Math.min(d,42));
        // The two side bays widen again between the corner and the
        // stream mouths. Take the whole slope around those shoulders
        // before turning in to the sill. Rock and lava share the bend.
        const contact=join*wrap,relief=1-contact*(bed?1:.89);
        const turn=smooth((d-19)/8);
        const setback=slope*(1-run);
        const angle=u*pi*.5;
        const y=-depth-drop*contact+relief*(levee+rough*(rand()-.5)-Math.abs(u)*(.97+3.2*t));
        const lip=-depth+Math.max(-.18,.37*(1-Math.cos(angle))+.53*crest(angle)+(bed?-.16:.14+.21*rib));
        const face=centreZ-17+6*u*u-9*t+.64*Math.sin(t*19)+rough*(rand()-.5)-(bed?.1:.55)*rib;
        // Beyond the side bays the buttresses fan back out into open water.
        const ridge=bed?0:(.55+.26*rib)*contact;
        const outside=Math.max(0,d-42);
        const X=s+(bx+Math.sign(s)*outside-s)*slope+Math.sign(s)*(ridge*flank+turn*setback*8);
        const z=face+(bz-face)*slope+ridge+(4-2.8*turn)*setback;
        const p=rimPoint(angle,lip,.14*rib);
        p.x+=(X-p.x)*fan;p.y+=(y-lip)*fan;p.z+=(z-p.z)*fan;
        row.push({...p,t,across,channel,exposure:.5+.24*rib,heat:heat*(1-.33*crown)+.11*Math.exp(-t*10),band:-1});
      };
      // Let the middle streams spread on two shelves, then bring each
      // pair of banks to its shared mouth at the foot of the slope.
      const high=(t-.43)/.105,low=(t-.74)/.12,shelf=Math.exp(-high*high)+.83*Math.exp(-low*low);
      let span=.04;
      for(let i=0;i<courses.length;i++){
        const phase=i*4.37;
        const fork=i===3?.105*Math.sin(t*8):.053*Math.sin(12*t+phase);
        // Small deviations around the ridges break up the straight radial runs.
        const bendAtRim=crown*(.014*Math.sin(97*t+phase)+.009*Math.sin(176*t-phase));
        const drift=w*(courses[i]+fork+bendAtRim)+Math.min(1,4*t)*(1.01*Math.sin(t*25+phase)+.29*Math.sin(77*t+phase));
        const wide=i===3?.68:i===2 || i===4?.4:.16;
        const r=peaks[i]*(.67+.16*Math.sin(26*t+phase)+rand()*.078+wide*shelf*.71)*(.78+t);
        const inlet=i>0 && i<=mouths.length;
        const radius=(inlet?r+(widths[i-1]-r)*join:r)*(1-crown*(.43+.09*Math.sin(123*t+phase)));
        lines.push({x:inlet?drift+(mouths[i-1]-bend-drift)*join:drift,r:radius});
        span+=2*radius+.04;
      }
      let bank=-w+.04;
      for(const line of lines){
        span-=line.r+.04;
        line.x=Math.max(bank+line.r,Math.min(w-span,line.x));
        bank=line.x+line.r+.04;
        span-=line.r;
      }
      let left=-w;
      for(let i=0;i<=lines.length;i++){
        const line=lines[i],right=line?line.x-line.r:w;
        for(let k=0;k<steps;k++){
          const f=(k+(k?.67*(rand()-.5):0))/steps;
          const glow=Math.exp(-Math.min(i?f:1,line?1-f:1)*(right-left)*.58);
          point(left+f*(right-left),glow);
        }
        if(!line){point(w,0);break;}
        let band=0;
        for(const d of [-1,-.72,-.37,0,.33,.68,1]){
          point(line.x+d*line.r,1,d,i);
          row[row.length-1].band=d===1?-1:band++;
        }
        left=line.x+line.r;
      }
      // Close the rear arc without a seam at either end of the semicircle.
      const east=row[row.length-1],west=row[0];
      for(let k=1;k<backSteps;k++){
        const a=pi*(.5+k/backSteps),v=-Math.cos(a);
        const p=rimPoint(a,-depth+.37*(1+v)+1.22*crest(a),.08*Math.sin(37*a));
        p.x+=(east.x*Math.sin(a)-p.x)*fan;
        p.y+=(-depth+.45*crest(a)-p.y)*fan;
        p.z+=(Math.max(east.z,west.z)+v*26-p.z)*fan;
        row.push({...p,heat:.08+.12*v,exposure:.57+.23*Math.sin(19*a),band:-1});
      }
      row.push(west);
      if(!last){
        // A closed, scalloped lip around a sunken lava lake. Each hot
        // channel crosses the lip at its own pair of bank vertices.
        let prev;
        for(const p of row){
          const a=p.angle,r=3.88+.41*crest(a);
          const q={x:r*Math.sin(a),y:poolY-.18,z:centreZ-r*Math.cos(a),
            heat:.94,exposure:.56,t:.02,across:Math.sin(a),channel:3};
          if(prev){
            const {outer,inner}=prev;
            triangle(outer,inner,q,outer.band);triangle(outer,q,p,outer.band);
          }
          prev={outer:p,inner:q};
        }
      }else{
        for(let k=1;k<row.length;k++){
          const a=last[k-1],b=last[k],c=row[k],d=row[k-1];
          triangle(a,b,c,a.band);triangle(a,c,d,a.band);
          // Intersect the actual centre seam with the upper sea, including
          // the coarser Canvas mesh. Measure the banks on this same row.
          if(a.channel>=0 && a.across===0 && a.y>sea && d.y<=sea){
            const f=(a.y-sea)/(a.y-d.y),left=row[k-4],right=row[k+2];
            contacts.push({x:cx+a.x+f*(d.x-a.x),z:a.z+f*(d.z-a.z),
              width:Math.hypot(right.x-left.x,right.z-left.z)});
          }
        }
      }
      last=row;
      if((j&7)===7)yield* BL.buildTasks.pause(slice);
    }
    if(!lite){
      rock.vertexPigment=new Uint8Array(cold);
      melt.vertexPigment=new Uint8Array(hot);
    }
    rock.castShadow=melt.castShadow=false;
    rock.fogPierce=melt.fogPierce=1;
    add(BL.pokerMarble.exactMesh(rock),cx);
    yield* BL.buildTasks.pause(slice);
    const core=add(BL.pokerMarble.exactMesh(melt),cx);
    yield* BL.buildTasks.pause(slice);
    const erupt=plume(add,cx,centreZ,poolY,contacts,lite);
    let view;
    const vents=[],spray=[];
    for(let i=0;i<(lite?16:70);i++){
      const a=rand()*tau,r=rand()**.5;
      spray.push(dot(4.87*Math.cos(a)*r,rand()*3.72,1.8*Math.sin(a)*r,.025+rand()**3*.094,
        i%3?"#ff8e34":"#ffe9a4",1));
    }
    const gas=pack(spray);
    for(let j=0;j<3;j++)vents.push(add(gas,cx,-5.8,centreZ-16,j*tau/3));
    const update=t=>{
      erupt(t,view?.position);
      core.glow=1+.06*Math.sin(t*1.31)+.035*Math.cos(t*2.57);
      for(let j=0;j<vents.length;j++){
        const v=vents[j],u=(t*.24+j/3)%1;
        v.position.y=-6+u*1.36;
        v.scale.y=.12+.88*Math.sin(pi*u);
        v.rotation.y=j*tau/3+t*.18;
        v.scale.x=.87+u*.61;
        v.glow=.6+.4*Math.sin(pi*u);
      }
    };
    return {rock,melt,vents,update,bind(root,channel,camera){
      view=camera;
      return BL.pokerHall.bindCrater(root,channel,cx,poolY,centreZ,5.08);
    }};
  };
  const projection=canvas=>{
    const g=M.panel({w:1,h:1,tilesX:1,tilesY:1,color:"#ffffff",emissive:1});
    g.castShadow=false;g.fogPierce=1;
    g.imageSurface={rect:[-.5,-.5,1,1],fallback:()=>canvas,blend:"add",soft:true,cutout:true,bright:.12};
    return g;
  };
  // Soft, uneven wisps rise through one another at each contact point.
  const vapour=M.cached(()=>{
    const canvas=document.createElement("canvas");canvas.width=canvas.height=128;
    const c=canvas.getContext("2d"),rand=BL.math.mulberry32(975);
    for(let i=0;i<25;i++){
      const a=rand()*tau,d=rand()*36,x=64+d*Math.cos(a),y=64+d*Math.sin(a),r=12+rand()*16;
      const grad=c.createRadialGradient(x,y,0,x,y,r);
      grad.addColorStop(0,"rgba(255,249,233,.36)");grad.addColorStop(1,"rgba(192,241,255,0)");
      c.fillStyle=grad;c.fillRect(x-r,y-r,r*2,r*2);
    }
    return projection(canvas);
  });
  // Advect soft folds of condensed water through finer wisps. Bake once
  // for all the outlets, with a warm underside lit by the exposed melt.
  const seaSteam=M.cached(()=>{
    const size=128,canvas=document.createElement("canvas");
    canvas.width=canvas.height=size;
    const ctx=canvas.getContext("2d"),pixels=ctx.createImageData(size,size),d=pixels.data;
    const noise=BL.pokerCrossingModels.makeNoise(19073);
    for(let j=0;j<size;j++)for(let i=0;i<size;i++){
      const u=(i+.5)/size,v=(j+.5)/size,k=(i+j*size)*4;
      const swirl=noise(4*u,4*v),curl=noise(7*u+2*swirl,6*v+swirl);
      const fold=noise(15*u+3*curl,12*v+2*swirl),fine=noise(33*u+4*fold,28*v+3*curl);
      const x=u-.5+.21*(curl-.5)+.10*(fold-.5),y=v-.5+.16*(swirl-.5);
      const edge=Math.max(0,1-4*(x*x+y*y))*Math.min(1,9*u,9*v,9*(1-u),9*(1-v));
      const body=Math.max(0,.70*swirl+.76*curl+.49*fold+.28*fine-.62);
      const warmth=Math.max(0,v*1.76-.85);
      d[k]=173+67*warmth+44*fold;d[k+1]=192-22*warmth+40*fold;d[k+2]=209-81*warmth+33*fold;
      d[k+3]=Math.min(240,462*body*edge*edge);
    }
    ctx.putImageData(pixels,0,0);
    const g=projection(canvas);
    Object.assign(g.imageSurface,{blend:"alpha",featherEdge:true,mistHeight:.13,bright:.035});
    return g;
  });
  const plume=(add,cx,centreZ,poolY,contacts,lite)=>{
    const rand=BL.math.mulberry32(7012),mist=[],waves=[],steam=seaSteam(),sea=BL.pokerFloor.TOP;
    // Stagger the rise within each plume. Larger channels feed taller
    // columns, while the first eddies spread low over the water.
    const source=(x,z,width,vent)=>{
      const size=vent?2.3:Math.min(1.52,.52+.52*width);
      const count=lite?3:vent?5:7,low=vent?0:lite?1:2;
      const phase=rand(),speed=vent?.135:.22+.075*rand();
      const angle=Math.atan2(x-cx,centreZ-z),dx=Math.sin(angle),dz=-Math.cos(angle);
      for(let i=0;i<count;i++){
        const n=add(steam,x,sea,z,pi),wash=i<low;
        const offset=wash?i/low:(i-low)/(count-low);
        mist.push({n,x,z,vent,size,wash,dx,dz,speed:wash?speed*1.62:speed,
          phase:phase+offset,spread:rand()-.5,turn:rand()*tau,rise:.74+.51*rand()});
      }
      if(!lite && !vent)for(let i=0;i<2;i++){
        const n=add(glints(),x,sea+.025,z);
        n.rotation.x=-pi/2;
        waves.push({n,size,phase:phase+i*.5});
      }
    };
    source(cx,centreZ,0,true);
    for(const p of contacts)source(p.x,p.z,p.width,false);
    return (t,eye)=>{
      const wind=1.95+.37*Math.sin(.47*t),air=eye?Math.max(0,Math.min(1,eye.y+.2)):1;
      // Keep the narrow shoreline plumes legible across the bay from the casino.
      const far=eye?Math.max(0,Math.min(1,(Math.hypot(eye.x-cx,eye.z-centreZ)-25)/35)):0;
      for(let j=0;j<mist.length;j++){
        const {n,x,z,vent,size,wash,dx,dz,speed,phase,spread,turn,rise}=mist[j];
        const u=(t*speed+phase)%1,swirl=turn+u*4.6;
        // Sample the heat pulse at emission. Nearby wisps travel together,
        // then entrain air, spread downwind and lose their warm glow.
        const born=t-u/speed,pulse=.79+.24*Math.sin(2.41*born+x)+.14*Math.sin(4.17*born+z);
        const drift=wind*u*u,reach=wash?.23+u*(4.6-1.15*u):.32+(vent?.49:1.45)*u;
        const w=size*(.29+1.24*u),p=n.position;
        p.x=x+dx*reach+size*drift*(wash?.23:1)+w*(spread+.33*Math.sin(swirl));
        p.z=z+dz*reach+w*.28*Math.cos(swirl)-size*drift*(vent?.23:.55);
        p.y=vent?poolY+.28+u*6.5:sea+.1+size*rise*(wash?.33*u:pulse*u*(5.8-1.62*u));
        n.rotation.y=eye?Math.atan2(eye.x-p.x,eye.z-p.z):pi;
        n.rotation.x=eye?-Math.atan2(eye.y-p.y,Math.hypot(eye.x-p.x,eye.z-p.z)):0;
        n.rotation.z=(wash?.11:.57)*Math.sin(swirl);
        const span=size*(vent?1:1+.10*far);
        n.scale.x=span*(wash?1.28+3.3*u:.96+3.36*u)*rise;
        n.scale.y=span*(wash?.77+1.11*u:1.12+3.21*u)*(.67+.44*pulse);
        const density=(vent?.067:(wash?.77:.61)*(1+.24*far))*pulse;
        n.smokeOpacity=air*Math.min(1,density*Math.min(1,12*u)*(1-u*u)*(1-(wash?.55:.78)*u));
      }
      for(let j=0;j<waves.length;j++){
        const {n,size,phase}=waves[j],u=(t*.68+phase)%1;
        n.scale.x=n.scale.y=size*(1.14+3.75*u);
        n.rotation.z=phase*8+.46*u;n.smokeOpacity=air*.76*Math.sin(pi*u)*(1-u);
      }
    };
  };
  // Broken reflections along the little waves travelling out of the spray.
  const glints=M.cached(()=>{
    const canvas=document.createElement("canvas");canvas.width=canvas.height=256;
    const c=canvas.getContext("2d"),rand=BL.math.mulberry32(9704);
    for(let i=0;i<350;i++){
      const a=rand()*tau,r=50+rand()*68,d=.04+rand()*.31;
      c.strokeStyle=i%3?"#ff9b46":"#a5f3ff";
      c.globalAlpha=(1-r/120)*(.26+rand()*.66);
      c.lineWidth=.55+rand()*1.9;
      c.beginPath();
      for(let j=0;j<=7;j++){
        const t=a+d*j/7,w=r+3*Math.sin(9*t)+rand()*1.5;
        c.lineTo(128+w*Math.cos(t),128+w*Math.sin(t));
      }
      c.stroke();
    }
    return projection(canvas);
  });
  // Continue the two river meshes over the carved lip. Turn the section
  // normal with the trajectory so even the falling core has a round back.
  const plunge=(g,pigment,outlet,i,depth,lite)=>{
    const {x,r,z,along}=outlet,steps=lite?15:36,bend=lite?5:10,radius=.73;
    const across=[1,.68,.33,0,-.37,-.72,-1,-.72,-.37,0,.33,.68];
    let last;
    for(let j=0;j<=steps;j++){
      // A short rounded lip turns into a vertical free fall. Space the
      // flow coordinates in elapsed time so the melt speeds up as it drops.
      const turn=Math.min(1,j/bend),a=turn*pi/2,fall=Math.max(0,(j-bend)/(steps-bend));
      const h=radius*(1-Math.cos(a))+(depth+.28-drop-radius)*fall;
      const t=Math.sqrt(h/(depth+.28-drop)),phase=h*4+i*3;
      const flare=Math.max(0,(fall-.9)/.1)**2;
      const width=(r+.1)*(1-turn)+turn*(.39-.11*fall+.018*Math.sin(phase)+.21*flare),row=[];
      for(let k=0;k<across.length;k++){
        const u=across[k],v=Math.sqrt(1-u*u)*(k>6?-1:1);
        const thick=(1-turn)*.075*v*Math.abs(v)+turn*v*(.29+.024*Math.sin(phase+5*u)+.18*flare);
        row.push(M.pushVert(g,x+width*u,-drop-h+thick*Math.cos(a),z-(radius+thick)*Math.sin(a)));
        if(!lite)pigment.push(Math.round((1+u)*127.5),Math.round(along+(248-along)*t),16+(i+3)*32);
      }
      if(last)for(let k=0;k<row.length;k++){
        const q=(k+1)%row.length,c=Math.abs(across[k])<.5?"#ffcb45":"#f54b0d";
        M.face(g,[last[k],row[k],row[q],last[q]],BL.math.hexToRgb(c),{emissive:1});
        if(!lite)g.faces[g.faces.length-1].water="magmaFall";
      }
      last=row;
    }
    return {x,z:z-radius};
  };
  const basinSteps=function* (add,cx,lite,slice,outlets){
    const lower=BL.pokerGalleryLifts.lower,depth=7.2,level=lower-depth;
    const rand=BL.math.mulberry32(87315),ice=M.geometry(),lake=M.geometry(),colors=[];
    const n=lite?40:88,shore=[],blue=BL.math.hexToRgb("#255076");
    // Fold the underside back towards the water in broken shelves. Continue
    // the wall below the wet edge to close the pool at shallow viewing angles.
    for(let j=0;j<n;j++){
      const a=tau*j/n,c=Math.cos(a),s=Math.sin(a),k=1/Math.max(Math.abs(c),Math.abs(s));
      // Hollow the south bank beyond the vertical drops and their spray.
      const shoreRadius=.84+.08*Math.sin(3*a)+.054*Math.cos(7*a)+.036*Math.sin(16*a)+rand()*.053;
      const r=Math.max(shoreRadius,.99+.35*(1-s)-3*(1-s)**2+.016*Math.sin(17*a));
      const cut=(w,h)=>M.pushVert(ice,c*10*w,h,s*14*w);
      const row=[cut(k*1.01,-.32),cut(k*(.94+rand()*.1),-1.22-rand()),
        cut(r+.2+rand()*.12,-3.6-rand()*1.45),cut(r+.04+rand()*.09,-depth+.41+rand()*.84),
        cut(r,-depth-.02),cut(r-.1,-depth-1.15)];
      shore.push({row,x:c*10*r,z:s*14*r});
    }
    const center=M.pushVert(lake,0,0,0);
    colors.push(6,56,102);
    for(let j=0;j<n;j++){
      const p=shore[j],q=shore[(j+1)%n];
      for(let k=1;k<p.row.length;k++){
        M.face(ice,[p.row[k-1],p.row[k],q.row[k]],blue,{emissive:.53});
        M.face(ice,[p.row[k-1],q.row[k],q.row[k-1]],blue,{emissive:.53});
      }
      p.wet=[center];
      for(const [r,red,green,blue] of [[.54,9,98,143],[.82,16,165,185],[.965,104,240,239],[1.02,41,144,172]]){
        const scale=.8+rand()*.2;
        p.wet.push(M.pushVert(lake,p.x*r,0,p.z*r));
        colors.push(red*scale,green*scale,blue*scale);
      }
    }
    for(let j=0;j<n;j++){
      const p=shore[j].wet,q=shore[(j+1)%n].wet;
      for(let k=1;k<p.length;k++){
        const ids=k===1?[center,q[k],p[k]]:[p[k-1],q[k-1],q[k],p[k]];
        M.face(lake,ids,BL.math.hexToRgb(k<3?"#097a9d":"#58ceda"),{emissive:.96});
        if(!lite)lake.faces[lake.faces.length-1].water=true;
      }
    }
    add(BL.pokerGlacier.galleryIce(ice,lite,cx,lower),cx,lower);
    if(!lite)lake.vertexPigment=new Uint8Array(colors);
    lake.fogPierce=1;lake.castShadow=false;
    add(BL.pokerMarble.exactMesh(lake),cx,level);
    yield* BL.buildTasks.pause(slice);
    const falls=M.geometry(),pigment=[],crust=[[],[],[]],hot=M.geometry(),embers=[],mist=[],waves=[];
    const steam=lite?dot(0,0,0,.31,"#caedf2"):vapour();
    if(lite)steam.glassOpacity=.18;
    for(let i=0;i<outlets.length;i++){
      const {x,z}=plunge(falls,pigment,outlets[i],i,depth,lite);
      if(!lite)for(let j=0;j<2;j++){
        const wave=add(glints(),cx+x,level+.009,z-.48);
        wave.rotation.x=-pi/2;wave.rotation.z=i+2.1*j;
        waves.push(wave);
      }
      // A splash rises around the foot of the fall and rolls out into
      // thinner, slower lobes. The cooled plates overlap their outer edges.
      const count=lite?20:46,fan=[];
      for(let j=0;j<count;j++){
        const a=tau*j/count,s=Math.sin(a),c=Math.cos(a),row=[];
        const reach=(1-.31*s)*(2.04+.24*Math.sin(5*a+i)+.15*Math.cos(11*a)+.23*rand());
        for(const [u,h] of [[.05,.12],[.29,.32+rand()*.24],[.47,.14],[.81,.07],[1,-.06]]){
          row.push(M.pushVert(hot,x+reach*u*c,h,z+reach*u*s));
          if(!lite)embers.push(Math.round(128+115*Math.sin(3*a+i)),Math.round(11+u*69),16+(i+3)*32);
        }
        fan.push(row);
      }
      for(let j=0;j<count;j++){
        const p=fan[j],q=fan[(j+1)%count];
        for(let k=1;k<p.length;k++){
          M.face(hot,[p[k-1],q[k-1],q[k],p[k]],BL.math.hexToRgb(k<3?"#ffbe42":"#f3520b"),{emissive:1});
          if(!lite)hot.faces[hot.faces.length-1].water="magmaFall";
        }
      }
      for(let j=0;j<(lite?36:96);j++){
        const a=j*2.4+rand()*.18,d=.48+Math.sqrt(rand())*2.28;
        const u=x+Math.cos(a)*d,v=z+Math.sin(a)*d-.32*d,w=(.13+rand()*.36)*(lite?1.42:1);
        const h=.03+rand()*.21;
        const rock=M.lathe({segments:5+j%3,profile:[[w,-.28],[w*.9,h],[w*.56,h+.054]],
          color:t=>t<.5?"#1a1522":j%3?"#37394a":"#455370",emissive:.77});
        const n=5+j%3;
        for(let k=0;k<n;k++){
          const r=.68+.59*rand();
          for(let m=k;m<3*n;m+=n){
            rock.verts[m*3]*=r;rock.verts[m*3+2]*=r;
            rock.verts[m*3+1]+=.08*rand();
          }
        }
        M.face(rock,Array.from({length:n},(_,k)=>3*n-1-k),BL.math.hexToRgb("#2b2f41"),{emissive:.78});
        crust[Math.min(2,Math.floor(d))].push(M.moved(rock,u,.04-.025*d,v));
      }
      for(let j=0;j<(lite?4:10);j++){
        const a=j*2.4+i,node=add(steam,cx+x,level,z);
        node.rotation.x=-pi/2;
        mist.push({node,x:cx+x,z,dx:Math.cos(a),dz:Math.sin(a),offset:rand(),speed:.27+rand()*.23});
      }
      yield* BL.buildTasks.pause(slice);
    }
    if(!lite)falls.vertexPigment=new Uint8Array(pigment);
    falls.castShadow=false;falls.fogPierce=1;
    const streams=add(BL.pokerMarble.exactMesh(falls),cx,lower);
    hot.castShadow=false;hot.fogPierce=1;
    if(!lite)hot.vertexPigment=new Uint8Array(embers);
    const melt=add(BL.pokerMarble.exactMesh(hot),cx,level);
    const plates=crust.map(parts=>add(pack(parts),cx,level));
    const update=(t,age,calm)=>{
      const surge=!calm && age>=6 && age<10?Math.sin((age-6)*pi/4):0;
      const burst=!calm && age>=10 && age<16?Math.sin((age-10)*pi/6):0;
      streams.glow=1+.1*surge;
      melt.scale.y=1+.62*burst;
      // Expose the hot core, then let the black skin close inwards.
      for(let j=0;j<plates.length;j++)
        plates[j].position.y=level+(.096-.032*j)*Math.sin(t*1.47+j*1.35)-.13*burst;
      for(let j=0;j<waves.length;j++){
        const node=waves[j],u=(t*.63+j*.5)%1;
        node.scale.x=node.scale.y=7.2+3.8*u;
        node.smokeOpacity=(.8+.2*burst)*Math.sin(pi*u);
      }
      for(let j=0;j<mist.length;j++){
        const {node,x,z,dx,dz,offset,speed}=mist[j],u=(t*speed+offset)%1;
        const reach=.61+u*1.37,w=(.75+u*2.36)*(1+.58*burst);
        node.position.x=x+dx*reach+.35*u*Math.sin(t+j);
        node.position.z=z+dz*reach-u*.91;
        node.position.y=level+.24+u*(2.84+burst);
        node.rotation.z=j+t*.36;
        node.scale.x=node.scale.y=node.scale.z=w;
        node.smokeOpacity=(.89+.1*burst)*Math.sin(pi*u);
      }
    };
    return {streams,level,melt,update};
  };
  const buildSteps=function* (add,lite,slice,outlets,volcano){
    const cx=-6;
    add(pack([box(cx,-52.5,6,224,.62,168,"#071938",.91)]));
    const basin=yield* basinSteps(add,cx,lite,slice,outlets);
    return {basin,update:basin.update,volcano};
  };
  BL.pokerOceanModels=Object.freeze({mouths,widths,drop,channelY,crabLedges,caldera,buildSteps});
})();
