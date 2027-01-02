// The forecourt and the procession of lights outside the island. All positions are in the garden frame.
(() => {
  "use strict";
  const BL=window.BL,M=BL.models,S=BL.scene,H=BL.hubModels,rgb=BL.math.hexToRgb;
  const tau=2*Math.PI,ivory="#ffe6ad";
  const place=(parent,g,x=0,y=0,z=0)=>{
    g.castShadow=false;
    const n=S.createNode({geometry:g,position:{x,y,z},sightHidden:true});
    S.addChild(parent,n);return n;
  };
  // A single four-point glint in the plane of its branch or lancet.
  const star=(g,x,y,z,size,c)=>{
    const v=M.pushVert(g,x,y+size*1.6,z);
    M.pushVert(g,x-size*.3,y,z);M.pushVert(g,x,y-size*1.6,z);M.pushVert(g,x+size*.3,y,z);
    M.pushVert(g,x-size,y,z);M.pushVert(g,x,y-size*.27,z);M.pushVert(g,x+size,y,z);M.pushVert(g,x,y+size*.27,z);
    M.face(g,[v,v+1,v+2,v+3],c,{emissive:1});
    M.face(g,[v+4,v+5,v+6,v+7],c,{emissive:1});
    g.twoSided=true;
  };
  const box=(x,y,z,w,h,d,color,emissive=0)=>M.box({w,h,d,color,emissive,offset:{x,y,z}});
  // One uninterrupted row on each bank. The same stations seed the planting.
  const border=Object.freeze({first:19.1,spacing:1.27,count:17});
  // One soft-edged texture for both candle rows, built on first use.
  const smokeImage=()=>{
    const tile=document.createElement("canvas");
    tile.width=64;tile.height=128;
    const ctx=tile.getContext("2d");
    for(let j=0;j<96;j++){
      const f=j/96,x=30+f*(6+12*Math.sin(f*8)),y=121-102*f,r=2+13*f;
      const puff=ctx.createRadialGradient(x,y,0,x,y,r);
      puff.addColorStop(0,"#dad1bc");puff.addColorStop(1,"rgba(218,209,188,0)");
      ctx.globalAlpha=.046*Math.sin(Math.PI*f)*(1-f);
      ctx.fillStyle=puff;ctx.fillRect(x-r,y-r,2*r,2*r);
    }
    return tile;
  };
  const court=(parent,r,lite)=>{
    const frame=Array.from({length:6},()=>[]),candles=[],flames=[[],[],[]],door=BL.pokerLoungeDoor;
    const front=r.d/2,{SILL,APPROACH}=BL.pokerCrossingModels;
    place(parent,box(0,.04,front+SILL,2*APPROACH,.024,.04,"#c89246",.5));
    const {first,count,spacing}=border;
    for(const s of [-1,1]){
      for(let i=0;i<count;i++){
        const x=s*(APPROACH+.045),z=first+i*spacing;
        candles.push(box(x,.076,z,.32,.152,.32,"#785028"),box(x,.236,z,.195,.235,.195,"#ffbd59",.83),
          box(x,.35,z,.22,.025,.22,"#e18e32",.6));
        const h=.21+.027*Math.sin(i*3.7+s);
        const tip=M.lathe({profile:[[.023,0],[.058,h*.27],[.031,h*.61],[.002,h]],
          color:t=>t<.3?"#ffb04d":t<.6?"#fff9d4":"#ffdc82",segments:6,emissive:1});
        for(let j=0;j<tip.verts.length;j+=3)tip.verts[j]+=.68*tip.verts[j+1]**2;
        flames[(i+1+s)%3].push(M.moved(tip,x,0,z));
      }
      for(const [extra,color] of [[.09,"#fff1c2"],[.46,"#829aff"]]){
        const z=front+.985;
        let prev=door.point(s,0,extra);
        for(let j=0;j<2;j++)frame[j].push(M.beam(prev[0],j*door.spring/2,z,prev[0],(j+1)*door.spring/2,z,.069,color,1));
        for(let i=1;i<=door.course;i++){
          const next=door.point(s,i,extra);
          frame[2+Math.floor((i-1)*4/door.course)].push(M.beam(...prev,z,...next,z,.069,color,1));prev=next;
        }
      }
    }
    const bases=place(parent,M.merge(...candles));
    const flame=flames.map(parts=>place(parent,M.merge(...parts),0,.36,0)),arch=frame.map(parts=>place(parent,M.merge(...parts)));
    // Keep the overhanging candles in front of the channel and low ground cover on Canvas.
    if(lite)for(const n of flame)bases.depthBias=n.depthBias=-BL.pokerCrossingModels.LITE_BIAS-.65;
    const wisps=[];
    if(!lite){
      const g=BL.pokerTimelineGlass.hazePanel(1,1);
      g.imageSurface={rect:[-.5,-.5,1,1],blend:"alpha",cutout:true,soft:true,featherEdge:true,bright:0,fallback:smokeImage};
      for(const s of [-1,1])for(let i=0;i<count;i+=4){
        const n=place(parent,g,s*(APPROACH+.045),.57,first+i*spacing);
        n.visible=false;wisps.push(n);
      }
    }
    return {arch,flame,wisps};
  };
  // The lower limbs stay outside the gable. Each pair meets on the centreline,
  // with the final arch reaching back to the copper cap at the front of the ridge.
  const canopy=(lite,seed,r,reach)=>{
    const rand=BL.math.mulberry32(seed),wood=M.geometry(),leaves=M.geometry(),stars=[M.geometry(),M.geometry(),M.geometry()];
    leaves.normals=[];leaves.smooth=true;
    const bark=["#39252a","#442d2b","#4a3330"].map(rgb),tones=["#0b1531","#132959","#234684","#3f61ad"].map(rgb);
    const white=rgb(ivory),ice=rgb("#91caff"),roof=BL.pokerLoungeExterior.ROOF;
    const base=BL.pokerCrossing.GROVE.x,peak=r.h-roof.eaveDrop+roof.rise;
    const points=[[base-.17,5,.95],[base+.19,10,.82],[base+.34,15.4,.76],[base+.15,20.8,.69],
      [base-.18,25.1,.62],[base-1.04,peak-6.5,.56],[base-2.86,peak-3.92,.49],
      [base-5.47,peak-2,.42],[base-8.62,peak-.68,.36],[base-12.51,peak+.12,.3],[0,peak+.42,.23]];
    for(const s of [-1,1]){
      let p=[s*base,0,0],radius=BL.pokerCrossing.GROVE.radius;
      for(let i=0;i<points.length;i++){
        const [x,y,w]=points[i],top=i===points.length-1,bend=Math.max(0,1-x/base);
        const q=[s*x,y,top?-reach:(rand()-.5)*.64-reach*bend*bend];
        H.limb(wood,...p,...q,radius,w,8,bark[i%3]);
        H.puff(wood,...q,w*1.04,w*1.16,w*1.04,bark,rand,3,8);
        if(i>0)for(const side of [-1,1]){
          // Keep the lower foliage outboard, then spread the crowns along the walk
          // so their edges overlap between successive pairs without dipping over the glass.
          const high=i>=5,dx=high?(top?.92:rand()*1.35):2.85+rand()*1.64;
          const tip=[s*(x+dx),y+2.12+rand()*1.32,q[2]+side*(high?2.34:1.25)+rand()*.47];
          // Elbows turn towards the light without moving the paired trunks.
          const elbow=[p[0]*.58+tip[0]*.42+s*.31,p[1]*.65+tip[1]*.35,p[2]*.45+tip[2]*.55];
          H.limb(wood,...p,...elbow,w*.66,w*.37,6,bark[(i+1)%3]);
          H.limb(wood,...elbow,...tip,w*.37,.065,5,bark[(i+1)%3]);
          const depth=high?3.28:2.32;
          H.leafy(leaves,...tip,2.87,2.08,depth,tones,rand,lite?3:9,.66);
          if(!lite){
            const fork=[tip[0]-s*1.88,tip[1]-1.75,tip[2]+side*1.23];
            H.limb(wood,...elbow,...fork,w*.26,.032,4,bark[i%3]);
            H.leafy(leaves,...fork,1.36,1.21,1.53,tones,rand,5,.46);
          }
          for(let j=0;j<(lite?5:24);j++){
            const a=tau*rand(),d=Math.sqrt(rand());
            star(stars[j%3],tip[0]+2.78*d*Math.cos(a),tip[1]-2.18*Math.sqrt(1-d*d)-rand()*.54,
              tip[2]+depth*d*Math.sin(a),.047+rand()**3*.18,rand()<.46?white:ice);
          }
        }
        p=q;radius=w;
      }
    }
    leaves.twoSided=true;leaves.sway=.000075;
    for(const f of leaves.faces)f.emissive=.86;
    return {wood,leaves,stars};
  };
  // The trees by the casino grow in metres, with local +x towards the path.
  // Each stem tapers along one curve, and each fork starts on the parent curve.
  const entryTrees=M.scopedMap();
  const entryTree=(lite,side)=>{
    const key=side+":"+lite;
    if(entryTrees.has(key))return entryTrees.get(key);
    const rand=BL.math.mulberry32(side>0?1901:732),limbs=[],leaves=M.geometry(),stars=M.geometry();
    const point=(x,y,z)=>({x,y,z});
    const shift=(p,x,y,z)=>point(p.x+x,p.y+y,p.z+z);
    const stem=(a,b,c,d,r0,r1,rings,sides)=>{
      const curve=t=>{
        const u=1-t,i=u*u*u,j=3*u*u*t,k=3*u*t*t,l=t*t*t;
        return point(i*a.x+j*b.x+k*c.x+l*d.x,i*a.y+j*b.y+k*c.y+l*d.y,i*a.z+j*b.z+k*c.z+l*d.z);
      };
      BL.pokerShrineTrees.grow(limbs,curve,r0,r1,rings,sides,rand()*tau);
      return curve;
    };
    const lean=side>0?.85:.48,turn=side>0?1:-1;
    const bole=stem(point(0,-.03,0),point(-.44,1.08,.12*turn),point(.46,2.24,-.18*turn),
      point(lean,3.08,.1*turn),.37,.12,14,12);
    for(let i=0;i<5;i++){
      const a=i*tau/5+.35*rand(),x=Math.cos(a)*.55,z=Math.sin(a)*.55;
      stem(bole(.14),point(x*.46,.22,z*.46),point(x*.67,.07,z*.67),point(x,-.012,z),.135,.016,6,6);
    }
    // Light catches the silver underside of a blade when a shoot turns.
    const tones=["#334838","#45604b","#617957","#819469","#abc08c","#d1d6b4"].map(rgb);
    const sprig=(p,a,length,rise)=>{
      const dx=Math.cos(a)*length,dz=Math.sin(a)*length*.77;
      const twig=stem(p,shift(p,dx*.28,rise*.4+.08,dz*.28),shift(p,dx*.76,rise+.13,dz*.76),
        shift(p,dx,rise,dz),.012,.002,2,3);
      const pairs=lite?4:6;
      for(let n=1;n<=pairs;n++){
        const at=twig((n-.25)/pairs);
        for(const hand of [-1,1]){
          const yaw=a+hand*(.65+.63*rand()),c=Math.cos(yaw),s=Math.sin(yaw);
          const span=(lite?.29:.255)*(.82+.55*rand()),lift=.34-.92*rand(),width=span*(.108+.058*rand());
          const x=at.x,y=at.y,z=at.z,mid=span*.46;
          const ids=[M.pushVert(leaves,x,y,z),M.pushVert(leaves,x+c*mid-s*width,y+lift*mid+.024,z+s*mid+c*width),
            M.pushVert(leaves,x+c*span,y+lift*span,z+s*span),M.pushVert(leaves,x+c*mid+s*width,y+lift*mid-.009,z+s*mid-c*width)];
          const tint=Math.min(4,Math.max(0,Math.floor((y-1.7)*.95+rand()*2)));
          M.face(leaves,ids,tones[tint],{emissive:.34});
          M.face(leaves,ids.slice().reverse(),tones[Math.min(5,tint+1)],{emissive:.36});
        }
      }
    };
    // Each pair hangs off the fork itself. Keep the shoot seed independent of fruit detail.
    const fruit=(p,sign,ripe)=>{
      const x=p.x+sign*.041,y=p.y-.084,z=p.z;
      const spike=(dx,dy,dz)=>M.pushVert(leaves,x+dx,y+dy,z+dz);
      const top=spike(0,.052,0),bottom=spike(0,-.052,0),stem=M.pushVert(leaves,p.x,p.y,p.z);
      const dark=rgb(ripe?"#382338":"#7a722b"),light=rgb(ripe?"#80607a":"#c5bb63");
      for(let i=0;i<5;i++)spike(.033*Math.cos(i*tau/5),0,.033*Math.sin(i*tau/5));
      for(let i=0;i<5;i++){
        const a=bottom+1+i,b=bottom+1+(i+1)%5;
        M.face(leaves,[top,b,a],i===2?light:dark,{emissive:.39});
        M.face(leaves,[bottom,a,b],dark,{emissive:.29});
      }
      M.face(leaves,[stem,top,bottom+1],tones[1],{emissive:.3});
    };
    // A broad lateral and a taller leader fork at different heights on each tree.
    // Staggered secondary fans leave openings through which the sky is visible.
    const tips=side>0?[
      [-1.42,2.85,.10],[-.86,4.07,-.24],[.19,4.83,.18],[1.08,4.36,-.08],[2.64,3.68,.13],[1.94,3.06,-.19]
    ]:[
      [-1.54,3.58,-.06],[-.48,4.51,.18],[.46,4.16,-.22],[1.42,4.63,.1],[2.96,3.45,-.11],[1.04,2.95,.28]
    ];
    for(let i=0;i<tips.length;i++){
      const end=point(...tips[i]),start=bole([.39,.55,.82,1,.72,.52][i]),run=end.x-start.x;
      const branch=stem(start,shift(start,.16*run,.58,turn*.11),shift(end,-.55*run,-.18,-turn*.15),
        end,.105+.065*(1-Math.abs(i-2)/4),.018,lite?6:10,7);
      for(let k=0;k<5;k++){
        const base=branch(.32+.155*k),angle=(k*2.4+rand()*.8)+i;
        const dx=.43*Math.cos(angle)+.12*run,dz=.36*Math.sin(angle);
        const tip=shift(base,dx,.28+rand()*.33+.13*Math.sin(angle),dz);
        const fork=stem(base,shift(base,dx*.16,.14,dz*.2),shift(tip,-dx*.3,-.03,-dz*.27),tip,.049,.008,5,5);
        // Some shoots hang below the branch while others fill its sunward edge.
        // Distribute them down the fork, leaving the junction with the trunk visible.
        const shoots=lite?5:10;
        for(let j=0;j<shoots;j++){
          const heading=angle+j*2.4+rand()*.52;
          const rise=j%3===1?-.18-rand()*.28:.12+rand()*.34;
          sprig(fork(.19+.81*j/(shoots-1)),heading,.26+.37*rand(),rise);
        }
        if(!lite && k%2===0){
          fruit(fork(.68),-1,(i+k)%3===0);
          fruit(fork(.74),1,i%2===0);
        }
        if(k===3)star(stars,tip.x,tip.y+.03,tip.z,.021,rgb("#c3d8cf"));
      }
    }
    const wood=M.merge(...limbs);
    // (as poker-shrine-trees.js: the bark's picture keeps this scope)
    limbs.length=0;
    wood.smooth=true;
    if(!lite && typeof document!=="undefined"){
      const bounds=S.boundsOf(wood);
      wood.imageSurface={get canvas(){return BL.pokerShrineTrees.barkAtlas();},version:1,rests:true,
        atlas:true,atlasMin:bounds.min,atlasMax:bounds.max,rect:[0,0,1,1],smooth:true};
    }
    leaves.sway=.0018;leaves.castShadow=stars.castShadow=false;
    const parts=[wood,leaves,stars].map(BL.pokerMarble.staticMesh);
    entryTrees.set(key,parts);
    return parts;
  };
  // One painted sheet shared by the whole arcade. Draw in metres with the same origin as
  // the ribs. The boundary of the glass is cut by the mesh, so the opening needs no alpha.
  const paintGlass=lite=>{
    const canvas=document.createElement("canvas"),size=lite?512:1024;
    canvas.width=canvas.height=size;
    const c=canvas.getContext("2d"),ink="#190f30",brass="#ffc75c",cream="#fff0ae";
    c.setTransform(size/14,0,0,-size/14,size/2,23*size/14);
    c.lineJoin="round";
    const line=(color,width)=>{c.strokeStyle=color;c.lineWidth=width;c.stroke();};
    const fill=(color,w=.035)=>{c.fillStyle=color;c.fill();line(ink,w);};
    const circle=(x,y,r,color,w)=>{
      c.beginPath();c.arc(x,y,r,0,tau);if(w)line(color,w);else fill(color);
    };
    const petal=(start,end,width,color)=>{
      c.beginPath();c.moveTo(0,start);
      const mid=(start+end)/2;
      c.bezierCurveTo(-width,mid,-width,mid,0,end);
      c.bezierCurveTo(width,mid,width,mid,0,start);fill(color,.024);
    };
    const rose=(x,y,r,count)=>{
      c.save();c.translate(x,y);c.scale(r,r);
      circle(0,0,1,"#0b1852");circle(0,0,.98,brass,.045);circle(0,0,.865,cream,.018);
      for(let k=0;k<count;k++){
        c.rotate(tau/count);
        petal(.12,.89,1.76/count,brass);
        petal(.24,.823,1.32/count,k%2?"#ad1840":"#348ce1");
        petal(.28,.68,.77/count,k%2?"#ff6339":"#79eee8");
        circle(0,.927,.037,cream);
        c.save();c.rotate(Math.PI/count);
        petal(.36,.86,.85/count,"#8972ed");circle(0,.75,.035,cream);c.restore();
      }
      circle(0,0,.27,brass);circle(0,0,.216,"#b62632");
      for(let k=0;k<8;k++){c.rotate(tau/8);petal(0,.203,.057,cream);}
      circle(0,0,.079,"#fff5cb");c.restore();
    };
    // Mirrored facets and curling acanthus leaves around the rose windows.
    for(const side of [-1,1]){
      c.save();c.scale(side,1);c.beginPath();c.rect(0,9,7,14);c.clip();
      const rand=BL.math.mulberry32(722);
      for(let j=0;j<30;j++)for(let i=0;i<17;i++){
        const x=i*.44,y=9+j*.46;
        c.beginPath();c.moveTo(x,y+.47);c.lineTo(x+.45,y);c.lineTo(x,y-.47);c.lineTo(x-.45,y);
        c.closePath();fill(["#0b164b","#1b318e","#101d6a","#351e62","#114078"][Math.floor(rand()*5)],.023);
      }
      for(let j=0;j<3;j++){
        c.beginPath();c.moveTo(6.58-j*.17,9);
        c.bezierCurveTo(6.34-j*.17,15.7,3.25-j*.2,19.98-j*.25,0,22.06-j*.2);
        line(ink,.13);line(j===1?cream:brass,.068);
      }
      for(let i=0;i<24;i++){
        const t=i/23,x=5.95*(1-t*t),y=10.35+10.9*(1.57*t-.57*t*t);
        c.save();c.translate(x,y);c.rotate(.26+t*.84);
        petal(-.39,.39,.19,i%2?"#36b79e":"#e1a938");circle(0,0,.065,cream);c.restore();
      }
      for(let j=0;j<4;j++){
        c.save();c.translate(5.34-j*1.12,12.1+j*1.05);c.rotate(.56+j*.14);
        c.beginPath();c.moveTo(0,-1.35);c.bezierCurveTo(-1.16,-.25,.88,1.13,.48,1.86);
        line(ink,.14);line(brass,.079);
        for(let k=0;k<7;k++){
          c.save();c.translate(.38*Math.sin(k*.72-2),k*.39-.95);c.rotate(k%2?1.05:-.8);
          petal(0,.73,.215,"#16a181");petal(.06,.57,.085,"#b1d768");c.restore();
        }
        c.restore();
      }
      rose(3.55,14.65,1.24,8);rose(5.28,12.22,.62,6);c.restore();
    }
    rose(0,17.15,2.64,12);rose(0,20.55,.54,6);
    return {canvas,rect:[-7,9,14,14],smooth:true,version:1,rests:true};
  };
  const gold="#efb953",pearl="#fff0c4",lapis="#233c92",azure="#769cff";
  // Fluted piers shared by neighbouring bays. Each terminates in a faceted hanging jewel.
  const pier=lite=>{
    const parts=[],turn=(profile,color,e)=>parts.push(M.lathe({profile,color,emissive:e,segments:lite?6:12}));
    turn([[.23,-3.87],[.56,-3.35],[.36,-2.75],[.36,9.54],
      [.69,10.08],[.52,10.52],[.46,11.14],[.02,15.2]],lapis,.85);
    turn([[.02,-5.83],[.44,-4.38],[.2,-3.87]],"#54dafa",1);
    for(const y of [-3.46,-2.87,.36,5.72,9.42,10.22,10.84]){
      const r=y>9.7?.78:.55;
      turn([[.34,y-.28],[r,y-.08],[r,y+.06],[.35,y+.22]],gold,.94);
      turn([[r+.014,y-.033],[r+.014,y+.03]],pearl,1);
    }
    for(let i=0;i<(lite?4:8);i++){
      const a=i*tau/(lite?4:8),x=Math.sin(a),z=Math.cos(a);
      parts.push(M.beam(.38*x,-2.82,.38*z,.38*x,9.52,.38*z,.115,i%2?azure:pearl,.84),
        M.beam(.47*x,9.6,.47*z,.82*x,10.47,.82*z,.14,gold,.91),
        M.beam(.46*x,10.97,.46*z,0,15.2,0,.078,ivory,1));
    }
    // Gilded lozenges wrap the shaft around an alternating ruby and turquoise centre.
    for(let side=0;side<4;side++){
      const a=side*tau/4,x=Math.sin(a),z=Math.cos(a);
      for(let j=0;j<6;j++){
        const y=-1.96+j*1.84;
        for(const hand of [-1,1]){
          const mid=[x*.43+hand*z*.26,y,z*.43-hand*x*.26];
          for(const end of [-1,1])parts.push(M.beam(...mid,x*.46,y+.84*end,z*.46,.052,gold,.98));
        }
        parts.push(M.moved(M.lathe({profile:[[.01,-.37],[.145,0],[.01,.37]],segments:4,
          color:j%2?"#55e3ea":"#ff5470",emissive:1}),x*.48,y,z*.48));
      }
    }
    turn([[.01,14.56],[.23,15.05],[.01,15.99]],gold,1);
    return M.merge(...parts);
  };
  const lancet=lite=>{
    const parts=[],dust=M.geometry(),glass=M.geometry(),rand=BL.math.mulberry32(617),silver=rgb("#c4deff");
    const rail=(a,b,w,c,e=1)=>parts.push(M.beam(...a,...b,w,c,e));
    const ring=(x,y,r,w,c)=>parts.push(M.moved(M.turnedX(M.torus(r,w,c,.96,lite?12:r<.3?8:32,r<.3?3:5),Math.PI/2),x,y,0));
    const count=lite?10:20;
    for(const s of [-1,1]){
      // Each voussoir follows both edges of the glass, with raised gold piping on both faces.
      const at=(t,outer)=>[s*(outer?6.56:6.19)*(1-t*t),10+(outer?12.2:4.08)*(1.55*t-.55*t*t),0];
      let a=at(0,true),b=at(0,false);
      for(let j=1;j<=count;j++){
        const t=j/count,p=at(t,true),q=at(t,false);
        const ids=[b,a,p,q].map(v=>M.pushVert(glass,...v));
        M.face(glass,s>0?ids:ids.reverse(),[255,255,255],{emissive:.96});
        rail(a,p,.42,lapis,.84);rail(b,q,.34,"#4659af",.86);
        for(const z of [-1,1]){
          rail([a[0],a[1],z*.23],[p[0],p[1],z*.23],.115,gold);
          rail([b[0],b[1],z*.18],[q[0],q[1],z*.18],.083,pearl);
        }
        if(j%(lite?2:4)===0 && j<count){
          const x=p[0]+s*.21,y=p[1]+.16;
          rail(p,[x,y+.65,0],.145,gold);
          star(dust,x,y+.65,0,.19,silver);
        }
        a=p;b=q;
      }
      ring(s*3.55,14.65,1.24,.092,gold);
      ring(s*5.28,12.22,.62,.065,ivory);
      // Pendant tracery springs from the column capital and returns into the inner rib.
      const soffit=x=>{const t=Math.sqrt(Math.max(0,1-x/6.19));return 10+4.08*(1.55*t-.55*t*t);};
      for(const [x,w] of [[5.13,1.06],[3.1,.97],[1.065,1.065]]){
        const y=soffit(x);
        let last=[s*(x+w),soffit(x+w),0];
        for(let j=1;j<=8;j++){
          const a=j*Math.PI/8,u=x+w*Math.cos(a),next=[s*u,soffit(u)-1.22*w*Math.sin(a),0];
          rail(last,next,.085,azure);last=next;
        }
        // Suspended sapphire drops alternate with the smaller gold points.
        const low=y-1.22*w;
        rail([s*x,low,0],[s*x,low-.47,0],.047,gold);
        const length=x>4?.76:x>2?.44:.65;
        parts.push(M.moved(M.lathe({profile:[[.008,-length],[.154,-.2],[.084,0],[.008,.1]],
          segments:6,color:"#59cbff",emissive:1}),s*x,low-.42,0));
        star(dust,s*x,low-.27,0,.19,rgb(ivory));
        if(!lite){
          const cy=y-.65*w;
          for(let k=0;k<4;k++){
            const a=k*tau/4;
            ring(s*x+.215*w*Math.cos(a),cy+.215*w*Math.sin(a),.177*w,.032,gold);
          }
          star(dust,s*x,cy,0,.15,silver);
        }
      }
      for(let i=0;i<(lite?14:62);i++)star(dust,s*(6.45+rand()*.84-.42),-4.3-rand()**2*11,rand()-.5,.04+.13*rand(),silver);
    }
    // A gilt sunburst stands proud of the central rose on either face.
    for(let i=0;i<12;i++){
      const a=tau*i/12,x=Math.sin(a),y=Math.cos(a);
      for(const sign of [-1,1]){
        const p=[2.58*x,17.15+2.58*y,sign*.11];
        for(const hand of [-1,1])rail(p,[2.29*x+hand*.145*y,17.15+2.29*y-hand*.145*x,sign*.07],.058,pearl);
      }
    }
    ring(0,17.15,2.64,.13,gold);ring(0,17.15,2.45,.06,pearl);
    parts.push(M.moved(M.lathe({profile:[[.32,0],[.19,.43],[.31,.72],[.035,2.2]],color:gold,emissive:1,segments:8}),0,22,0));
    star(dust,0,24.13,0,.45,rgb(ivory));
    for(let j=0;j<(lite?16:76);j++)star(dust,(rand()-.5)*11.5,rand()*13-2,rand()-.5,.035+rand()*.085,silver);
    // WebGL culls back faces. The island looks out through the same panes seen from the bridge.
    for(const g of [glass,dust]){
      if(lite)g.twoSided=true;
      else{
        g.twoSided=false;
        for(const f of g.faces.slice())M.face(g,f.i.slice().reverse(),f.color,{emissive:f.emissive});
      }
    }
    if(typeof CanvasRenderingContext2D!=="undefined")glass.imageSurface=paintGlass(lite);
    return {stone:M.merge(...parts),glass,dust,pier:pier(lite)};
  };
  // The bridge passes under a single openwork span. Both ribs spring from the same
  // capitals as the side arches, leaving the view up to the chapel roof clear.
  const gateway=(half,lite)=>{
    const parts=[],count=lite?12:24;
    const beam=(a,b,w,c)=>parts.push(M.beam(...a,...b,w,c,.96));
    for(const side of [-1,1]){
      const at=(i,k,z=0)=>{
        const t=i/count,a=t*Math.PI/2;
        return [side*half*Math.cos(a),10+(21+2*k)*Math.sin(a)+(2+k)*t*t*t,z];
      };
      for(let i=0;i<count;i++){
        for(const k of [0,1]){
          beam(at(i,k),at(i+1,k),.38,lapis);
          for(const z of [-.2,.2])beam(at(i,k,z),at(i+1,k,z),.095,k?gold:pearl);
        }
        if(i%(count/12)===0){
          const mid=i+count/24,end=i+count/12;
          for(const k of [0,1]){
            beam(at(i,.5),at(mid,k),.105,azure);
            beam(at(mid,k),at(end,.5),.105,azure);
          }
          beam(at(mid,0),at(mid,1),.065,gold);
          const [x,y]=at(mid,.5);
          parts.push(M.moved(M.lathe({profile:[[.01,-.42],[.19,0],[.01,.42]],
            segments:6,color:i%(count/6)?gold:"#69e1ee",emissive:1}),x,y,0));
        }
      }
    }
    parts.push(M.lathe({profile:[[.04,32.6],[.54,34.5],[.24,36],[.01,37.6]],
      segments:8,color:gold,emissive:1}));
    return M.merge(...parts);
  };
  const pulse=t=>{const k=Math.min(1,Math.abs(t));return 1-k*k*(3-2*k);};
  const rowsZ=BL.pokerCrossing.GROVE.rows;
  // While the nave is hidden, its lamps can light the trees and the low candle borders.
  // Restore the interior set as soon as the doors part. The sill light follows the opening.
  const illuminate=(lights,r,time,calm,opening,fill,age)=>{
    const t=calm?0:time;
    if(opening===0){
      for(let i=0;i<4;i++){
        const sweep=calm?0:pulse((t%12-4+i*.91)/1.9),wave=calm?0:pulse((age-i*.38-.8)/1.1);
        for(let j=0;j<2;j++){
          const k=16*i+8*j;
          lights[k]=r.z+rowsZ[i];lights[k+1]=r.y+1;lights[k+2]=(j?1:-1)*2.35;lights[k+3]=4.4;
          const flicker=calm?1:1+.074*Math.sin(4.8*t+i*2+j)+.036*Math.sin(7.9*t-i+j*3);
          lights[k+4]=1.54*flicker+wave;lights[k+5]=.68*flicker+.5*wave;lights[k+6]=.16*flicker;lights[k+7]=0;
          const u=k+64;
          lights[u]=lights[k];lights[u+1]=r.y+12;lights[u+2]=(j?1:-1)*(BL.pokerCrossing.GROVE.x-2.7);lights[u+3]=12;
          lights[u+4]=.16+wave*2;lights[u+5]=.24+.55*sweep+wave;lights[u+6]=.84+2.7*sweep;lights[u+7]=0;
        }
      }
    }
    const k=18*8,power=(.23+.92*opening)*(1-fill);
    lights[k]=r.z+r.d/2+1;lights[k+1]=r.y+2;lights[k+2]=-r.x;lights[k+3]=6;
    lights[k+4]=2.6*power;lights[k+5]=1.13*power;lights[k+6]=.24*power;lights[k+7]=0;
  };
  // One folded petal mesh per colour. Each fall ends at zero scale so the
  // next one can start in the canopy without a visible return stroke.
  const drift=(parent,r,lite)=>{
    const rand=BL.math.mulberry32(36141),pool=[];
    const blooms=["#ffd4b2","#ff8a82","#adcaff"].map(color=>{
      const g=M.geometry(),c=rgb(color);
      M.pushVert(g,0,0,-.108);M.pushVert(g,-.06,.029,.045);
      M.pushVert(g,0,0,.087);M.pushVert(g,.06,.035,.045);
      M.face(g,[0,1,2],c,{emissive:.63});M.face(g,[0,2,3],c,{emissive:.47});
      g.twoSided=true;return g;
    });
    for(let i=0;i<(lite?18:96);i++){
      const side=i%2?1:-1,n=place(parent,blooms[i%3]);
      n.visible=false;
      pool.push({n,x:side*(1.9+12*rand()),z:rowsZ[(i>>1)%4]+2.7*rand()-1.35,
        phase:rand(),speed:.046+.05*rand(),size:.53+.66*rand()});
    }
    let shown=0;
    return (time,calm,distance,tier,walker)=>{
      const count=calm || distance>51 ? 0 : Math.min(pool.length,tier==="low"?24:tier==="medium"?54:96);
      for(let i=count;i<shown;i++)pool[i].n.visible=false;
      shown=count;
      for(let i=0;i<count;i++){
        const p=pool[i],n=p.n,f=(time*p.speed+p.phase)%1,a=f*tau*3+p.phase*17;
        const x=p.x+1.17*Math.sin(a*.5)+.48*Math.sin(a);
        const z=p.z+.74*Math.cos(a*.74),y=.16+19*(1-f)+.12*Math.sin(a*2);
        const dx=walker?x+r.x-walker.x:0,dz=walker?z+r.z-walker.z:0;
        const wake=walker?Math.max(0,1-(dx*dx+dz*dz+y*y)*.16):0;
        n.visible=true;
        n.position.x=x+dx*wake;n.position.z=z+dz*wake;n.position.y=y+.64*wake;
        n.rotation.x=a*1.54;n.rotation.y=a;n.rotation.z=.68*Math.sin(a)+wake;
        n.scale.x=n.scale.y=n.scale.z=p.size*Math.min(1,9*f,9*(1-f));
      }
    };
  };
  const build=function* (parent,r,lite,slice){
    const {arch,flame,wisps}=court(parent,r,lite),rows=[],bays=[],trees=[];
    yield* BL.buildTasks.pause(slice);
    for(let i=0;i<4;i++){
      const z=rowsZ[i],last=i===rowsZ.length-1;
      if(i<2)trees.push(canopy(lite,501+i,r,0));
      const tree=last?canopy(lite,504,r,z-r.d/2-BL.pokerLoungeExterior.ROOF.hangZ):trees[i%2];
      place(parent,tree.wood,0,0,z);
      rows.push({leaves:place(parent,tree.leaves,0,0,z),stars:tree.stars.map(g=>place(parent,g,0,0,z))});
      yield* BL.buildTasks.pause(slice);
    }
    const bay=lancet(lite),radius=55,step=tau/26,corner=radius/Math.cos(step/2);
    yield* BL.buildTasks.pause(slice);
    // Leave three sectors for the gateway. Every other joint has one shared pier.
    const station=(geo,angle,d)=>{
      const n=place(parent,geo,d*Math.sin(angle),0,d*Math.cos(angle));
      n.rotation.y=angle;return n;
    };
    const end=1.5*step,gate=station(gateway(corner*Math.sin(end),lite),0,corner*Math.cos(end));
    let left=station(bay.pier,end,corner);
    for(let j=-11;j<=11;j++){
      const angle=Math.PI+j*step,right=station(bay.pier,angle+step/2,corner);
      bays.push({n:station(bay.stone,angle,radius),glass:station(bay.glass,angle,radius),
        stars:station(bay.dust,angle,radius),left,right});
      left=right;
    }
    const petals=drift(parent,r,lite);
    return (time,calm,distance,opening,age,tier,walker)=>{
      petals(time,calm,distance,tier,walker);
      const t=calm?0:time,approach=Math.min(1,Math.max(0,(54-distance)/30));
      // Three interleaved batches pivot at wick height.
      for(let i=0;i<flame.length;i++){
        const phase=i*2.1,n=flame[i];
        const flicker=calm?0:.065*Math.sin(t*4.8+.51*Math.sin(t*1.2)+phase)+.035*Math.sin(t*8.7-phase)+.016*Math.sin(t*15.1+i);
        n.glow=.91+flicker;
        n.scale.y=1+flicker;
      }
      for(let i=0;i<wisps.length;i++){
        const n=wisps[i],p=n.position;
        const dx=walker?walker.x-r.x-p.x:0,dz=walker?walker.z-r.z-p.z:0;
        const fade=Math.min(1,(16-Math.hypot(dx,dz))/6);
        n.visible=!calm && tier==="high" && fade>0 && !!walker;
        if(!n.visible)continue;
        const f=(t*.43+i*.382)%1;
        n.scale.x=.21+.26*f;n.scale.y=.38+.48*f;
        p.y=.52+n.scale.y*.5+.44*f*f;
        n.rotation.y=Math.atan2(dx,dz);n.rotation.z=.17*Math.sin(3*f+i*2);
        n.smokeOpacity=.72*fade*Math.sin(Math.PI*f);
      }
      for(let i=0;i<arch.length;i++){
        const trace=calm?0:pulse((distance-18+i*1.7)/3.7);
        arch[i].glow=.48+.32*approach+.45*trace+.13*Math.cos(t*1.2-i*.42);
        arch[i].highlight=Math.max(trace,opening);
      }
      for(let i=0;i<rows.length;i++){
        const row=rows[i],sweep=calm?0:pulse((t%12-4+i*.91)/1.9);
        const wave=calm?0:pulse((age-i*.38-.8)/1.1);
        // A gust travels between rows as the doors swing. The lights follow
        // their own branches while the trunks and all eight roots stay put.
        const bend=calm?0:(.048+.083*opening+.052*approach)*(.82*Math.sin(t*1.36-i*.69)+.32*Math.sin(t*.83+i*1.27));
        row.leaves.position.x=bend;
        row.leaves.glow=.12+.46*approach+.58*sweep;
        row.leaves.highlight=wave;
        for(let j=0;j<3;j++){
          const n=row.stars[j];
          n.position.x=bend;
          n.glow=.65+.33*Math.sin(t*(1.6+j*.28)+i*1.7+j*2)+sweep;
          n.highlight=Math.max(wave,(1-approach)*.75);
        }
      }
      for(let i=0;i<bays.length;i++){
        const {n,glass,stars,left,right}=bays[i],delay=Math.min(i,bays.length-1-i);
        const wave=calm?0:pulse((age-1.9-delay*.49)/1.44);
        n.glow=.69+.18*approach+.13*Math.cos(.78*t-delay*.74);
        n.highlight=Math.max(wave*2.35,opening*.65);
        glass.glow=.92+.08*Math.cos(.78*t-delay*.74);
        glass.highlight=n.highlight*.48;
        if(i===0){left.glow=n.glow;left.highlight=n.highlight;}
        else{left.glow=(left.glow+n.glow)*.5;left.highlight=Math.max(left.highlight,n.highlight);}
        right.glow=n.glow;right.highlight=n.highlight;
        stars.position.y=.12*Math.sin(t*.56+delay);
        stars.glow=.76+.24*Math.cos(t*1.6+delay);
        stars.highlight=n.highlight;
      }
      gate.glow=bays[0].n.glow;gate.highlight=bays[0].n.highlight;
    };
  };
  BL.pokerChapelLights={build,illuminate,border,entryTree};
})();
