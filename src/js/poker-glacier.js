// The public Genesis Vault. All coordinates are metres in the hall. The deck,
// front spindle and door are still the treasury's. Only the interior is hollowed.
(() => {
  "use strict";
  const BL=window.BL,M=BL.models,S=BL.scene,K=BL.pokerIce,{sin,cos,PI,abs}=Math;
  const rgb=BL.math.hexToRgb,pack=BL.pokerMarble.staticMesh,tau=2*PI;
  const bronze="#a56732",edge="#f0b968",iron="#293546",wood="#693f26",lamp="#ffcf78";
  const add=(root,geometry,x=0,y=0,z=0,turn=0)=>{
    const n=S.createNode({geometry,position:{x,y,z},rotation:{x:0,y:turn,z:0}});
    n.glow=1;S.addChild(root,n);return n;
  };
  const slab=(x,y,z,w,h,d,color,bevel=.05,emissive=.32)=>
    M.bevelBox({w,h,d,color,bevel:Math.min(bevel,w*.4,d*.4,h*.4),emissive,offset:{x,y,z}});
  const box=(x,y,z,w,h,d,color,emissive=.35)=>M.box({w,h,d,color,emissive,offset:{x,y,z}});
  const freeze=(g,lite)=>{g.castShadow=false;return pack(K.material(g,lite));};
  // Keep the atlas in hall metres so the folds cross the floor joints,
  // the shoulders of the door, and the first arch without restarting.
  const rockLayers=[-37,1/17,.94],floorLayers=[-37,1/12,.48];
  const layered=(g,lite,flat=false,keep=pack)=>{
    K.material(g,lite);g.castShadow=false;
    if(g.imageSurface){
      g.imageSurface.atlasMin=[-38,-1.5,-81];g.imageSurface.atlasMax=[26,9.9,-37];
      g.frostSkin=1;g.frostLayers=flat?floorLayers:rockLayers;
    }else if(lite){
      // The painter has no frost shader. Echo the folds in the facet colours.
      const layers=flat?floorLayers:rockLayers;
      for(const f of g.faces){
        const i=f.i[0]*3,x=g.verts[i],y=g.verts[i+1],z=g.verts[i+2];
        const wave=.5+.5*cos(.65*x+1.94*y+.88*z+1.65*sin(.37*z-.18*x+.55*y));
        const t=layers[2]*(.39*wave**3+.38*(1-smooth((layers[0]-z)*layers[1])));
        f.color=f.color.map((a,j)=>a+(blues[6][j]-a)*t);
      }
    }
    return keep(g);
  };
  // A single projection runs from the submerged vault across both ceilings.
  // Keep the atlas in world coordinates even on the channel's local meshes.
  const galleryIce=(g,lite,x=0,y=0,keep=pack)=>{
    const blue=rgb("#284e72");
    for(const f of g.faces)if(f.color[2]>f.color[0]){
      f.color=blue;f.emissive=.53;
    }
    const stone=layered(g,lite,true,keep);
    if(stone.imageSurface){
      stone.imageSurface.atlasMin=[-60-x,-29-y,-81];
      stone.imageSurface.atlasMax=[55-x,1-y,46];
    }
    return stone;
  };
  const tint=(c,k)=>[c[0]*k,c[1]*k,c[2]*k];
  const blues=["#0e2548","#143761","#1c4979","#276196","#387fb3","#56a2ca","#8bd6ec","#ccf4fa"].map(rgb);
  const cut=(g,p,q,r,c,e=.48)=>M.face(g,[p,q,r],c,{emissive:e});
  const ice=(g,x,y,z)=>M.pushVert(g,x,y,z);
  // Unmatched strata and asymmetrical taper keep neighbouring splinters distinct.
  const tooth=(g,rng,x,y,z,w,h,d,lean=0,shade=3)=>{
    const angle=rng()*tau,n=5,bright=blues[Math.min(7,shade+2)];
    let last;
    for(let k=0;k<3;k++){
      const t=k===0?0:k===1?.35:.81,row=[];
      for(let i=0;i<n;i++){
        const a=angle+i*tau/n,u=(k===0?.81:k===1?1:.32)*(.82+.3*rng());
        row.push(ice(g,x+lean*t+w*cos(a)*u,y+h*(t+.09*(rng()-.5)),z+d*sin(a)*u));
      }
      if(last)for(let j=0;j<n;j++){
        const a=j,b=(j+1)%n,c=blues[Math.min(7,shade+((j+2)%3))];
        const f=[last[a],row[a],row[b],last[b]];
        M.face(g,h<0?f.reverse():f,tint(c,.68+rng()*.43),{emissive:.55});
      }
      last=row;
    }
    const tip=ice(g,x+lean+.11*w,y+h,z+.19*d);
    for(let i=0;i<n;i++)cut(g,last[i],h>0?tip:last[(i+1)%n],h>0?last[(i+1)%n]:tip,i%2?bright:blues[shade]);
  };
  // The low roof is a continuous folded sheet. A second, fractured lip on
  // selected seams carries the hanging ice. Supports break up the broad wings.
  const pillars=[[-21.65,-44.55,2.3],[21.65,-44.55,2.3],[-21.65,-57.65,2.3],[21.65,-57.65,2.3],
    [-17.5,-68.3,2.4],[17.5,-68.3,2.4],[-27,-52,1.6],[-28,-65,2.3],[-7,-71,1.7],[7,-71,1.7]];
  const originZ=-69.65,lampX=5.32,lampZ=originZ+3.05;
  const roofY=(x,z)=>7.47+.35*sin(.48*x+.42*z)+.23*cos(x*.82-.84*z)-.31*sin(.95*z+.28*x)
    -.95*Math.pow(Math.max(0,cos(.38*x+.21*z+sin(x*.28))),4)-.9*Math.min(1,abs(x)*.062)
    +1.18*Math.exp(-x*x/24-((z-originZ-.79)**2)/17);
  // Index faces before packing the render mesh. Both use hall coordinates
  // and the static index survives the camera hiding the furnishings.
  const rock=(root,collision,mesh,lite,finish=layered)=>{
    const n=add(root,mesh);
    collision.add(n);
    n.geometry=finish(mesh,lite);
  };
  const cavern=(root,lite,rng,collision)=>{
    const {inner}=BL.pokerTreasuryLayout.outline;
    const g=M.geometry(),peaks=M.geometry(),step=lite?3:1.48;
    // Scan the actual wall, so rock never protrudes into the upper deck or casino.
    const span=z=>{
      let a=Infinity,b=-Infinity;
      for(let i=1;i<inner.length;i++){
        const [x,v]=inner[i-1],[u,w]=inner[i];
        if((z>v)===(z>w))continue;
        const p=x+(u-x)*(z-v)/(w-v);
        a=Math.min(a,p);b=Math.max(b,p);
      }
      return [a,b];
    };
    let prev;
    const cols=lite?27:54,rows=lite?20:43;
    for(let j=0;j<=rows;j++){
      const z=-38.51-j*38.94/rows,[a,b]=span(z),row=[];
      for(let i=0;i<=cols;i++){
        const x=a+(b-a)*(i+(i && i<cols?rng()*.5-.25:0))/cols;
        const q=z+(j && j<rows?rng()*.48-.24:0),y=roofY(x,q)+rng()*.19;
        const v=ice(g,x,y,q);row.push(v);
        if(i && j){
          const wave=sin(q*.92+sin(x*.29)*2+x*.28)+.46*cos(q*1.9-.21*x);
          const k=Math.max(0,Math.min(5,Math.floor(2.4+1.55*wave)));
          cut(g,prev[i-1],row[i-1],v,tint(blues[k],.73+rng()*.42));
          cut(g,prev[i-1],v,prev[i],tint(blues[k+(rng()>.72?1:0)],.83+rng()*.23));
          if(rng()<.095 && y>5.9 && abs(x)<18 && (q> -68 || abs(x)>3.2)){
            for(let l=0;l<(lite?1:4);l++)tooth(peaks,rng,x+.27*l,y+.12,q+.17*rng(),.07+.13*rng(),-.45-rng()*.96,.14,.08,4);
          }
        }
      }
      prev=row;
    }
    const roofEnd=g.verts.length;
    // Shell on the inside of the curved perimeter, with a shadow cleft at the foot.
    const wall=(x,z,u,w,nx,nz,jamb=false)=>{
      const len=Math.hypot(u-x,w-z),n=Math.max(1,Math.ceil(len/step));
      let before;
      for(let i=0;i<=n;i++){
        const a=x+(u-x)*i/n,b=z+(w-z)*i/n,p=[];
        for(let j=0;j<9;j++){
          const y=j*1.02-.18,s=sin(a*.64+b*.4+y*.9);
          const r=.17+.33*(1+s)+.17*cos(a*3+b*2+j)+Math.max(0,y-3.6)*.48;
          // Bury the straight end of each wall in the uneven shoulder.
          const inset=jamb?(1-smooth((abs(a)-4)/2.6))*(r+.71):0;
          p.push(ice(g,a+r*nx,y+.16*sin(a+b+j),b+r*nz+inset));
          if(before && j){
            const k=Math.floor(2.7+1.45*s);
            cut(g,before[j-1],p[j],before[j],blues[k]);
            cut(g,before[j-1],p[j-1],p[j],blues[k+1]);
          }
        }
        before=p;
      }
    };
    for(let i=1;i<inner.length;i++){
      const [x,z]=inner[i-1],[u,w]=inner[i],l=Math.hypot(u-x,w-z);
      if(l<.0001)continue;
      wall(x,z,u,w,(z-w)/l,(u-x)/l);
    }
    wall(23,-38.52,4,-38.52,0,-1,true);wall(-4,-38.52,-34,-38.52,0,-1,true);
    for(const [x,z,r] of pillars){
      // The upper flare can be wider than the gap to the terrace.
      // Roll it into the inner wall before it pierces the outer skin.
      let prev;
      const n=lite?9:17;
      for(let j=0;j<10;j++){
        const y=j*.89-.18,p=[];
        for(let i=0;i<n;i++){
          const a=tau*i/n+.044*j;
          const rad=r*(.75+.14*cos(5*a+y*.3)+.18*rng()+.18*Math.max(0,1-y))+.19*Math.max(0,y-2.6)**2;
          const q=Math.min(-38.51,z+sin(a)*rad*.88),[left,right]=span(q);
          const u=x+cos(a)*rad+.48*sin(y*.89);
          p.push(ice(g,Math.max(left-.16,Math.min(right+.16,u)),y+.34*rng(),q));
        }
        if(prev)for(let i=0;i<n;i++){
          const b=(i+1)%n,k=Math.max(0,Math.floor(2.4+1.8*cos(3*i+.88*j)));
          cut(g,prev[i],p[i],p[b],blues[k]);cut(g,prev[i],p[b],prev[b],blues[k+1]);
        }
        prev=p;
      }
      for(let j=0;j<(lite?4:13);j++){
        const a=tau*rng();tooth(peaks,rng,x+.82*r*cos(a),-.15,z+.82*r*sin(a),.12+.36*rng(),.48+rng()*1.65,.37,.49*cos(a),2);
      }
    }
    // Three arching lips sweep out of the side pillars over the procession.
    for(const [cz,r,tilt] of [[-44.55,21.65,0],[-57.65,21.65,0],[-70.2,7,-.06]]){
      const n=lite?28:58;
      let last;
      for(let i=0;i<=n;i++){
        const a=PI*i/n,x=-cos(a)*r,z=cz+tilt*x+1.1*sin(4*a);
        // Both gallery arches clear the headers all the way to their posts.
        const rise=cz< -65?1.86*Math.exp(-x*x/15):2.88*smooth((r-abs(x))/2.65);
        const y=1.05+5.33*sin(a)+.36*sin(7*a)+.25*cos(13*a)+rise;
        const q=[];
        for(let j=0;j<=6;j++){
          const k=PI*j/6,rr=.85+.27*rng()+.42*abs(cos(a));
          q.push(ice(g,x-rr*cos(a)*cos(k),y+1.07-rr*sin(k)*1.49,z+cos(k)*rr*1.37));
        }
        if(last)for(let j=1;j<=6;j++){
          const c=[0,1,2,5,3,2,1][j];
          cut(g,last[j-1],last[j],q[j],blues[c]);cut(g,last[j-1],q[j],q[j-1],blues[c+1]);
        }
        if(i%4===2 && y>4.5 && cz< -45 && (cz< -65?abs(x)>3.2:abs(x)<5)){
          for(let j=0;j<(lite?1:4);j++)tooth(peaks,rng,x+.21*j,y-.16,z+.09,.1+.1*rng(),-.48-rng()*.94,.11,.075,4);
        }
        last=q;
      }
    }
    shoulders(g,peaks,lite);
    // Blend the carved opening into the roof. Allow for the wider
    // triangles on the coarse mesh and tuck hanging ice behind the seat.
    const seat=muralRadius+(lite?3.5:2);
    for(const v of [g.verts,peaks.verts])for(let i=0;i<v.length;i+=3){
      const d=Math.hypot(v[i],v[i+2]-muralZ);
      if(d>=seat+3)continue;
      const y=v===g.verts && i<roofEnd?muralY+.12:Math.max(v[i+1],muralY+.36);
      v[i+1]+=smooth((seat+3-d)/3)*(y-v[i+1]);
    }
    muralIce(g,lite,muralRadius,muralY,1);
    muralIce(g,lite,sealRadius,muralY-.1,.25);
    rock(root,collision,g,lite);
    rock(root,collision,peaks,lite);
  };
  // Overlapping fracture planes grow behind the jambs. The leading edge
  // follows the bronze arch, with the outer cut buried in the folded wall.
  const shoulders=(rock,shards,lite)=>{
    const random=BL.math.mulberry32(1849);
    const rows=lite?12:24,cols=lite?6:12;
    for(const side of [-1,1]){
      let last;
      for(let j=0;j<=rows;j++){
        const y=-.26+8.37*j/rows;
        const shoulder=Math.max(0,y-3.7);
        const edge=3.78+.12*sin(2.8*y+side)+.09*sin(4*y)-.46*shoulder;
        const row=[];
        for(let i=0;i<=cols;i++){
          const t=i/cols,dy=j&&j<rows?.29*(random()-.5):0;
          const x=edge+t*(5.7+sin(y*1.6))+(i?.28*random():0);
          const w=sin(y*1.4+x*1.12+side)+.53*cos(2.5*y-x);
          const z=-37.09-.22*random()-.16*shoulder-Math.min(1,t*4.5)*(1.48+.48*w+.38*random()+.18*shoulder);
          row.push(ice(rock,x*side,y+dy,z));
          if(i && j){
            const k=Math.floor(2.9+w*.9);
            const a=side>0?row[i-1]:last[i],b=side>0?last[i]:row[i-1];
            cut(rock,last[i-1],a,row[i],blues[k]);
            cut(rock,last[i-1],row[i],b,blues[k+1]);
          }
        }
        last=row;
      }
      for(let i=0;i<(lite?7:19);i++){
        const x=side*(3.15+1.75*random()),z=-37.49-(abs(x)-3.15)*.99;
        tooth(shards,random,x,-.14,z,.13+.29*random(),.51+random()*1.46,.33,side*.32,2+i%3);
      }
    }
    // A broken overhang bridges the side cuts and hides the square lintel.
    let prev;
    for(let i=0;i<=rows;i++){
      const x=9*(i/rows-.5),rise=5.32-.063*x*x+.19*sin(x*2)+random()*.32;
      const row=[];
      for(const [z,y] of [[-37.03,rise+.23],[-37.69,rise],[-38.55,rise+.31],[-39.6,rise+1.08],[-40.21,8.16]]){
        row.push(ice(rock,x+.2*random(),y+.18*random(),z-.24*random()));
        const j=row.length-1;
        if(prev && j){
          cut(rock,prev[j-1],row[j],row[j-1],blues[1+j%3]);
          cut(rock,prev[j-1],prev[j],row[j],blues[2+j%4]);
        }
      }
      prev=row;
    }
    for(let i=0;i<(lite?10:27);i++){
      const x=(random()-.5)*7.2;
      tooth(shards,random,x,5.86-.063*x*x,-37.56-random()*.91,.088+random()*.17,
        -.28-random()*.79,.22,.12*sin(x),4);
    }
  };
  const painted=(w,h,width,height,paint,blend=null,emissive=.84,share=.5)=>{
    const g=M.panel({w,h,tilesX:1,tilesY:1,color:"#ffffff",emissive});
    // Painted when a renderer or a sign writer first asks for it: most visits never come down to these halls.
    let canvas=null;
    const draw=()=>{
      if(canvas)return canvas;
      canvas=BL.pokerMarble.picture(width,height,share);
      paint(canvas.getContext("2d"),width,height);
      return canvas;
    };
    g.castShadow=false;
    g.imageSurface={get canvas(){return draw();},version:1,smooth:true,rect:[-w/2,-h/2,w,h]};
    if(blend)Object.assign(g.imageSurface,{blend,soft:true,cutout:true,fallback:draw});
    return g;
  };
  const bloom=(c,x,y,r,color)=>{
    const wash=c.createRadialGradient(x,y,0,x,y,r);
    wash.addColorStop(0,color);wash.addColorStop(1,"transparent");
    c.fillStyle=wash;c.fillRect(x-r,y-r,2*r,2*r);
  };
  const veins=(c,rng,x,y,dir,size,depth)=>{
    for(let k=0;k<7;k++){
      const a=dir+rng()-.5,u=x+size*cos(a),v=y+size*sin(a);
      c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.stroke();
      if(depth && (k===2 || k===5))veins(c,rng,u,v,a+1.4,size*.46,depth-1);
      x=u;y=v;
    }
  };
  const frost=(c,rng,w,h,count,light,dark)=>{
    for(let i=0;i<count;i++){
      const x=rng()*w,y=rng()*h,s=(.12+rng())*w*.16;
      c.beginPath();c.moveTo(x,y);c.lineTo(x+s*.76,y+rng()*s);
      c.lineTo(x+rng()*s,y-s*.56);c.closePath();
      c.fillStyle=rng()<.45?light:dark;c.fill();
    }
  };
  // The bear on the roof turns above a matching clock in the ice.
  // Each moving ring and the fixed centre are painted once.
  const muralZ=BL.pokerTreasuryLayout.deck.centerZ,muralY=BL.pokerTreasuryLayout.bounds.ceiling-.72;
  const muralRadius=4.5,sealRadius=1.2;
  // Stationary broken ice crosses the moving picture only at the edge.
  // Bury both ends of each cut in the face and the surrounding ice.
  const muralIce=(g,lite,radius,y,scale)=>{
    const outer=radius===muralRadius,rng=BL.math.mulberry32(outer?811:129);
    const count=(lite?48:96)*(outer?1:.5);
    let first,prev;
    for(let i=0;i<=count;i++){
      let row=first;
      if(i<count){
        const a=(i+.45*(rng()-.5))*tau/count;
        const ridge=Math.max(0,.56*sin(5*a+.7)+.34*cos(9*a)+.45*sin(3*a-1));
        const bite=.085+.055*rng()+ridge*(.16+.22*rng());
        const point=(r,h,t=0)=>ice(g,(radius+r*scale)*cos(a+t),y+h*scale,muralZ+(radius+r*scale)*sin(a+t));
        const tip=-.06-.07*rng()-.08*ridge;
        row=[point(-bite+.045,.05),point(-bite,tip*.48),point(-bite+.08+.11*rng(),tip),
          point(.08+.2*rng(),-.065-.04*rng(),.024),point(outer?.75+rng()*.85:.37,.19)];
        if(!first)first=row;
      }
      if(prev)for(let j=1;j<row.length;j++){
        const tone=j===2?4:j===3?3:1;
        cut(g,prev[j-1],prev[j],row[j],blues[tone+(rng()<.4?1:0)],.5);
        cut(g,prev[j-1],row[j],row[j-1],blues[tone+1],.53);
      }
      prev=row;
    }
  };
  const muralPicture=(radius,pixels,segments,paint,extent=512)=>{
    const g=M.geometry(),rim=[],scale=pixels/(2*extent);
    const draw=()=>{
      const canvas=document.createElement("canvas");
      canvas.width=canvas.height=pixels;
      const c=canvas.getContext("2d");
      c.translate(pixels/2,pixels/2);c.scale(scale,scale);
      c.lineJoin="round";
      const shard=(color,...xy)=>{
        c.fillStyle=color;c.beginPath();c.moveTo(xy[0],xy[1]);
        for(let i=2;i<xy.length;i+=2)c.lineTo(xy[i],xy[i+1]);
        c.closePath();c.fill();
      };
      const ring=(r,color,w)=>{
        c.beginPath();c.arc(0,0,r,0,tau);c.lineWidth=w;c.strokeStyle=color;c.stroke();
      };
      paint(c,shard,ring);
      c.setTransform(pixels/1024,0,0,pixels/1024,0,0);
      frost(c,BL.math.mulberry32(2109),1024,1024,1250,"#b4efff0c","#01182c0e");
      return canvas;
    };
    let canvas=null;
    const hub=ice(g,0,0,0);
    for(let i=0;i<segments;i++)rim.push(ice(g,radius*cos(i*tau/segments),radius*sin(i*tau/segments),0));
    for(let i=0;i<segments;i++)M.face(g,[hub,rim[i],rim[(i+1)%segments]],[255,255,255],{emissive:1});
    // Static pictures use the mipmapped image pass, including at grazing angles.
    g.imageSurface={rect:[-radius,-radius,2*radius,2*radius],fallback:()=>canvas ||= draw(),dropPicture:()=>{canvas=null;}};
    g.castShadow=false;return g;
  };
  const bitcoinSun=(c,shard,ring)=>{
    const gold="#ffca6c",light="#fff2b6";
    c.fillStyle="#061932";c.fillRect(-512,-512,1024,1024);
    bloom(c,0,0,510,"#178ac9");
    // Split each ray along its ridge like the bevels on the vault dial.
    for(let i=0;i<48;i++){
      c.rotate(tau/48);
      const tip=i%2?355:i%4?414:467;
      shard(light,-15,-282,0,-tip,0,-293);
      shard("#e89a3c",15,-282,0,-tip,0,-293);
      if(!(i%2)){
        c.save();c.rotate(tau/48);
        shard("#77e4f6",0,-383,-9,-425,0,-471,9,-425);
        shard("#2680af",0,-383,0,-471,9,-425);
        c.restore();
      }
    }
    ring(481,"#9beefa",2);
  };
  // Guilloche in blue enamel with twelve cut ice inlays.
  const bitcoinSeal=(c,shard,ring)=>{
    const blue=c.createRadialGradient(-52,-63,10,0,0,224);
    blue.addColorStop(0,"#1578a8");blue.addColorStop(.68,"#093e65");blue.addColorStop(1,"#03132a");
    c.fillStyle=blue;c.fillRect(-256,-256,512,512);
    for(let i=0;i<36;i++){
      c.rotate(tau/36);
      c.beginPath();c.ellipse(0,-112,48,96,.29,0,tau);
      c.lineWidth=1.6;c.strokeStyle="#5ddfff5a";c.stroke();
    }
    // Contact shadow from the raised die on the engraved face.
    c.save();c.translate(4,6);c.scale(143,143);c.beginPath();
    for(const path of BL.factoryModels.bitcoinOutline()){
      c.moveTo(path[0][0],-path[0][1]);
      for(const [x,y] of path)c.lineTo(x,-y);
      c.closePath();
    }
    c.shadowColor="#010a19";c.shadowBlur=14;c.fillStyle="#031224";c.fill("evenodd");c.restore();
    ring(211,"#317eab",3);ring(207,"#76deff",2);
    for(let i=0;i<96;i++){
      c.rotate(tau/96);
      if(i%8){
        c.fillStyle=i%4?"#469cc9":"#95e9ff";c.fillRect(-2,-235,4,i%4?10:15);
      }else{
        shard("#30709c",-16,-230,0,-244,16,-230,0,-216);
        shard("#7beaff",-11,-230,0,-239,11,-230,0,-221);
        shard("#1670a4",-11,-230,11,-230,0,-221);
        shard("#ebffff",-11,-230,0,-239,0,-230);
      }
    }
  };
  // Turn the floor's open-counter Bitcoin die over to face the room. The
  // front, bevel and side walls are also the jetpack collision surface.
  const raisedBitcoin=radius=>{
    const g=M.geometry(),front=-.197,paths=BL.factoryModels.bitcoinOutline();
    const scale=radius/Math.max(...paths[0].map(([x,y])=>Math.hypot(x,y)));
    BL.pokerFloor.coinMark(g,0,0,front,radius,lamp);
    for(let i=2;i<g.verts.length;i+=3)g.verts[i]*=-1;
    // Two broad bands of reflected light across the burnished gold.
    for(const f of g.faces){
      let z=0;
      for(const i of f.i)z+=g.verts[3*i+2];
      const h=z/(f.i.length*radius);
      const k=.24+.54*Math.exp(-((h-.41)**2)/.095)+.49*Math.exp(-((h+.77)**2)/.072);
      f.color=[255,108+158*k,12+163*k];f.emissive=.57;
    }
    for(const path of paths){
      const n=path.length,start=g.verts.length/3;
      for(let i=0;i<n;i++){
        const [x,y]=path[i],[a,b]=path[(i+n-1)%n],[u,v]=path[(i+1)%n];
        const l=Math.hypot(x-a,y-b),r=Math.hypot(u-x,v-y);
        const nx=(b-y)/l,nz=(x-a)/l,mx=(y-v)/r,mz=(u-x)/r;
        const d=.026/(1+nx*mx+nz*mz),px=x*scale+(nx+mx)*d,pz=y*scale+(nz+mz)*d;
        ice(g,x*scale,front,y*scale);ice(g,px,front+.028,pz);ice(g,px,-.099,pz);
      }
      for(let i=0;i<n;i++){
        const a=start+i*3,b=start+(i+1)%n*3;
        const dx=g.verts[3*b]-g.verts[3*a],dz=g.verts[3*b+2]-g.verts[3*a+2];
        const light=(.8*dx+.6*dz)/Math.hypot(dx,dz);
        M.face(g,[a,b,b+1,a+1],rgb(light>.22?"#fff5c0":light>-.28?"#ffcf61":"#aa4610"),{emissive:.74});
        M.face(g,[a+1,b+1,b+2,a+2],rgb(light>0?"#a25318":"#59290e"),{emissive:.58});
      }
    }
    return g;
  };
  // The outer wheel's glass, one tile a block: its place in the painting, and in hall space for the glints, which need
  // it whether or not the wheel has been painted.
  const epochTiles=()=>{
    const gold="#ffcf7a",angle=tau/pages,pitch=(angle-.028)/24,tiles=[];
    const rng=BL.math.mulberry32(2016),glass=["#164575","#2675a1","#65d8e5","#218eab","#345795","#578adc"];
    const tilt=BL.math.mulberry32(481);
    for(let i=0;i<pages;i++)for(let j=0;j<pageSize;j++){
      const a=(j%24-12)*pitch,r=398+15*Math.floor(j/24);
      const shade=Math.floor(rng()*glass.length);
      const amber=rng()<.065;
      // Keep the reflection inside the grout, in the same polar coordinates.
      const theta=angle*i+a+pitch/2,radius=(r+6.5)*muralRadius/512;
      tiles.push({a,r,pitch,color:amber?gold:glass[shade],s:sin(theta),c:cos(theta),radius,width:(pitch-.0044)*radius,
        phase:5*theta+.48*Math.floor(j/24)+(tilt()-.5)*3.4,
        tilt:tilt()*tau,strength:amber?.26:.46+.48*tilt()});
    }
    return tiles;
  };
  const epochWheel=(c,shard,ring,tiles)=>{
    const ink="#051932",gold="#ffcf7a",angle=tau/pages;
    c.fillStyle=ink;c.fillRect(-512,-512,1024,1024);
    // Fourteen days at the ten-minute target. Six courses of 24 glass
    // tiles per panel give exactly one piece for each block in an epoch.
    const wedge=(r,d,a,b,color)=>shard(color,r*sin(a),-r*cos(a),r*sin(b),-r*cos(b),
      (r+d)*sin(b),-(r+d)*cos(b),(r+d)*sin(a),-(r+d)*cos(a));
    for(let i=0;i<pages;i++){
      c.save();c.rotate(angle*i);
      for(let j=0;j<pageSize;j++){
        const {a,r,pitch,color}=tiles[i*pageSize+j];
        wedge(r,13,a+.0018,a+pitch-.0018,color);
      }
      c.rotate(angle/2);
      shard(gold,-5,-490,0,-504,5,-490,3,-395,-3,-395);
      c.restore();
    }
    ring(395,gold,3);
  };
  // The blocks turn with the bear, opposite the outer tiles and sun rays.
  // End the gold dividers on either side of the moving seam.
  const epochBlocks=(c,shard,ring)=>{
    const ink="#051932",gold="#ffcf7a",pale="#e2ffff",angle=tau/pages;
    c.fillStyle=ink;c.fillRect(-394,-394,788,788);
    for(let i=0;i<pages;i++){
      c.save();c.rotate(angle*i);
      for(const s of [-1,1]){
        c.save();c.scale(s,1);
        shard("#0c3965",0,-394,84,-383,59,-263,0,-267);
        shard("#186688",0,-378,78,-381,62,-306,0,-280);
        shard("#20a4b8",78,-381,62,-306,44,-325);
        shard("#78ecf1",75,-372,65,-330,53,-326);
        shard("#063055",62,-291,61,-263,27,-266,0,-321);
        shard(gold,3,-268,65,-302,21,-269);
        shard("#3693b2",0,-281,0,-390,48,-332);
        shard(ink,-1,-390,50,-357,50,-307,0,-276);
        shard(gold,0,-383,45,-354,45,-310,0,-282);
        shard(s<0?"#2883ae":"#18578d",2,-328,41,-350,41,-312,2,-288);
        shard(s<0?pale:"#7ee8f7",0,-378,39,-354,0,-332);
        shard("#feb74b",0,-361,27,-345,27,-299,20,-295,20,-341,-1,-354);
        shard("#ffe6a2",0,-354,25,-369,18,-373,0,-362);
        c.restore();
      }
      c.rotate(angle/2);
      shard(gold,-3,-390,3,-390,0,-362);
      shard("#071d34",-14,-340,0,-382,14,-340,0,-281);
      shard(gold,-10,-340,0,-374,10,-340,0,-290);
      shard("#79eff8",-6,-340,0,-364,6,-340,0,-310);
      shard(pale,0,-364,6,-340,0,-310);
      c.restore();
    }
    ring(390,gold,3);
    ring(384,"#9de9f6",2);
  };
  const mural=(root,lite,collision)=>{
    const small=lite || BL.pokerMarble.compact(),segments=lite?56:112,outer=muralRadius,hub=sealRadius*2;
    const mount=add(root,null,0,muralY,muralZ);
    const wheel=add(mount,null),blocks=add(mount,null);
    const tiles=epochTiles();
    add(wheel,muralPicture(outer,small?1024:2048,segments,(c,shard,ring)=>epochWheel(c,shard,ring,tiles))).rotation.x=PI/2;
    add(blocks,muralPicture(outer*394/512,small?768:1536,segments,epochBlocks,394),0,-.014).rotation.x=PI/2;
    add(wheel,muralPicture(hub,small?512:1024,segments,bitcoinSun),0,-.085).rotation.x=PI/2;
    add(mount,muralPicture(hub/2,small?512:1024,segments,bitcoinSeal,256),0,-.1).rotation.x=PI/2;
    const mark=raisedBitcoin(hub*.37);
    collision.add(S.createNode({geometry:mark,position:{x:0,y:muralY,z:muralZ}}));
    // The flat stops follow each face. The irregular edges use the roof mesh.
    const profile=[[0,-.1],[sealRadius,-.1],[sealRadius,-.085],[hub-.06,-.085],
      [hub,-.113],[hub+.055,-.086],[hub+.11,-.014],[outer*394/512,-.014],[outer*394/512,0],[outer,0]];
    const stop=M.lathe({segments,profile,color:iron});
    collision.add(S.createNode({geometry:stop,position:{x:0,y:muralY,z:muralZ}}));
    const seam=M.lathe({segments,profile:profile.slice(3,7),color:"#1b5174",emissive:.54});
    const frame=M.merge(mark,seam);frame.castShadow=false;add(mount,pack(frame));
    // One shared, bevelled tile. Only the facets catching light this frame
    // enter the draw. Their matrices are in hall space, like the stream.
    const facet=painted(1,1,32,64,c=>{
      const wash=c.createLinearGradient(0,0,22,64);
      wash.addColorStop(0,"#c7ffff");wash.addColorStop(.47,"#70dfffb0");wash.addColorStop(1,"#279eef3a");
      c.fillStyle=wash;c.fillRect(0,0,32,64);
      c.fillStyle="#c3faffaa";c.fillRect(0,0,32,5);c.fillRect(0,5,3,59);
    },"add");
    // The static picture pass mipmaps the bevel and blends the instance alpha.
    delete facet.imageSurface.canvas;
    const data=new Float32Array(tiles.length*20),height=12*muralRadius/512;
    const batch=S.createNode({geometry:facet,instanceData:data,instanceCount:0,instanceVersion:0,
      fixedInstanceCapacity:true,sightHidden:true,cullSphere:[0,muralY,muralZ,outer]});
    S.addChild(root,batch);
    return (time,calm,eye)=>{
      blocks.rotation.y=BL.pokerBull.pose.yaw;
      const yaw=wheel.rotation.y=-blocks.rotation.y;
      const dx=eye.x,dz=eye.z-muralZ;
      batch.visible=dx*dx+dz*dz<32*32 && eye.y<muralY;
      if(!batch.visible)return;
      const c=cos(yaw),s=sin(yaw),t=calm?0:time;
      let n=0;
      for(let i=0;i<tiles.length;i++){
        const tile=tiles[i],x=s*tile.c+c*tile.s,z=c*tile.c-s*tile.s;
        // A broad moving reflection breaks up across differently tilted faces.
        const view=calm?0:.09*(x*dx+z*dz);
        const light=cos(tile.phase+view+1.48*t+.92*sin(tile.tilt+.86*t));
        if(light<=.35)continue;
        const opacity=tile.strength*light**5;
        const k=n++*20;
        data[k]=z*tile.width;data[k+2]=-x*tile.width;
        data[k+4]=x*height;data[k+6]=z*height;data[k+9]=-1;
        data[k+12]=x*tile.radius;data[k+13]=muralY-.006;data[k+14]=muralZ+z*tile.radius;
        data[k+15]=data[k+16]=1;data[k+18]=-1-opacity;
      }
      batch.instanceCount=n;batch.instanceVersion++;
    };
  };
  const genesis=(root,lite,rng,collision)=>{
    const bits=M.geometry(),base=[],z=originZ;
    // A broken crescent, one shoulder sweeping right across the rear of the block.
    for(let i=0;i<30;i++){
      const a=-.37+i*.082,x=-4.48*cos(a),y=1.58+4.84*sin(a);
      tooth(bits,rng,x,y,z+.25-1.31*sin(a),.63+rng()*.39,1.25*cos(a)+.8,.7,1.59*sin(a),i%3===0?4:2);
    }
    for(let i=0;i<73;i++){
      const a=rng()*tau,x=4.1*cos(a),q=z+2.45*sin(a);
      if(abs(x)<3.45 && q>z)continue;
      tooth(bits,rng,x,-.15,q,.27+rng()*.61,.6+rng()*1.72,.52,x*.21,2+i%3);
    }
    for(let i=0;i<38;i++){
      const s=rng()*tau,r=4.4+rng();
      if(abs(r*cos(s))<3.15 && sin(s)>0)continue;
      tooth(bits,rng,r*cos(s),-.08,z+sin(s)*3.18,.21+rng()*.33,.29+rng()*.55,.33,.25,3);
    }
    rock(root,collision,bits,lite,freeze);
    base.push(slab(0,.58,z,6.4,1.18,5.44,"#21476a",.45),slab(0,1.08,z,5.98,.45,5.26,"#6eaeca",.18),
      slab(0,1.29,z,5.07,.1,4.9,"#ffc159",.04,1.32));
    add(root,freeze(M.merge(...base),lite));
    const kit=BL.pokerIceChain,parcel=kit.origin(root,lite),block=parcel.node;
    const scale=2.87,y=1.73+.77*scale,centerZ=z+.79;
    block.position.y=y;block.position.z=centerZ;
    block.scale.x=block.scale.y=block.scale.z=scale;
    add(root,pack(M.merge(slab(0,1.51,z,5.62,.34,5.18,iron,.091),
      slab(0,1.68,z,5.45,.1,5.09,bronze,.034,.71),
      slab(0,1.55,z+2.596,5.18,.054,.034,"#ffce72",.015,1.13))));
    const halo=painted(12,9,512,384,c=>{
      bloom(c,256,190,183,"#ffa820a8");bloom(c,256,270,147,"#ffbc2f77");
    },"add");
    add(root,halo,0,y,z-.22);
    // Each value sits in the same recessed stamp as an ordinary delivery.
    // The null previous block is encoded as 32 zero bytes in the header.
    const field=(slot,value)=>{
      const digits=painted(.52,.14,832,224,(c,w,h)=>{
        c.fillStyle="#071d30";c.fillRect(0,0,w,h);
        c.textAlign="center";c.fillStyle=iceBlue;c.font="bold 61px monospace";
        for(let i=0;i<4;i++){
          const row=value.slice(i*16,i*16+16).toUpperCase();
          c.fillText(row.match(/.{4}/g).join(" "),w/2,49+55*i);
        }
      });
      add(slot,digits,0,0,.002);
    };
    field(parcel.parent,"0".repeat(64));
    field(parcel.own,kit.genesis.id);
    // Leave the package serial exposed through the middle of the title.
    const title=painted(.833*scale,.218*scale,1250,328,(c,w,h)=>{
      c.fillStyle="#071d30";c.fillRect(0,0,w,h);
      c.textAlign="center";c.fillStyle=trackGold;c.font="bold 111px monospace";
      c.fillText("GENESIS",248,202,414);c.fillText("03 JAN",1002,151,414);
      c.font="bold 93px monospace";c.fillStyle=iceBlue;c.fillText("2009",1002,256);
      for(const x of [485,765])c.fillRect(x,59,4,210);
    });
    const seal=add(root,title,0,y,centerZ+.2995*scale);
    add(root,slab(0,.66,z+2.72,4.98,.91,.28,"#a27036",.1));
    const paper=painted(4.73,.73,1536,240,(c,w,h)=>{
      c.fillStyle="#efce8d";c.fillRect(0,0,w,h);
      frost(c,rng,w,h,360,"#fffac614","#6132050e");bloom(c,737,131,750,"#fff3c39a");
      c.fillStyle="#40281b";c.font="bold 82px Georgia,serif";
      c.fillText("The Times     03/Jan/2009",42,95);
      c.fillRect(42,114,w-84,3);c.font="bold 68px Georgia,serif";
      c.fillText("Chancellor on brink of second bailout for banks",42,202,w-84);
    });
    add(root,paper,0,.661,z+2.866);
    return {plaque:block,seal};
  };

  // Only the sealed block rides the rollers from socket (-1) to pickup.
  // Loose cubes upstream of the press stay outside the archive.
  const clamp=t=>Math.max(0,Math.min(1,t));
  const smooth=t=>{t=clamp(t);return t*t*(3-2*t);};
  const well=BL.pokerFloor.LOCK_WELL,top=BL.pokerFloor.gallery.PANE_Y;
  // The press sits beneath the arch. Four roller bays keep the pickup
  // in the hall while the extra bay outside holds loose mempool chunks.
  const {front,back}=BL.pokerTreasuryLayout.doorFrame;
  const slots=4,depthY=-.67,pitch=1.85,pressZ=(front+back)/2;
  const pickX=0,pickZ=pressZ-slots*pitch,mastX=6.32;
  const freezeAt=3.6,departTime=freezeAt+3.11,lowerTime=departTime+4.2,gripTime=lowerTime+.96,shiftTime=gripTime+1.76;
  // Only the live bay is under the working section of the rail.
  const placeTime=shiftTime+1.7,landTime=placeTime+1.15,resetTime=landTime+2.43;
  const route=(n,k)=>{
    n.position.x=pickX;n.position.z=pressZ-(k+1)*pitch;
    n.position.y=depthY;n.rotation.y=0;
  };
  // The metal border sits inside the missing course of square tiles. The
  // glass and the code walls keep this width from the press to the hatch.
  const streamHalf=well.half-well.trim,hatchHalf=1.14,hatchDepth=1.125;
  const hatchNear=pickZ+hatchDepth,hatchFar=pickZ-hatchDepth;
  const pickup={x:pickX,z:pickZ,hx:hatchHalf,hz:hatchDepth};
  const onHatch=actor=>{
    const p=actor.root.position,r=actor.bodyRadius,y=p.y-actor.baseY;
    return y>=-.06 && y<BL.pokerTreasury.bounds.ceiling && BL.pokerModels.crosses(p.x,p.z,p.x,p.z,r,pickup);
  };
  // Mirrored cuts look under the two receiving bays. The wider pane
  // follows the shared swim lane just beyond the last pair of shafts.
  const windowZ=originZ+7.42;
  const panes=[[-9.9,-1.3,-55.68,-46.52],[1.3,9.9,-55.68,-46.52],
    [-8.45,8.45,windowZ-4.16,windowZ+4.16]];
  const windows=[[-well.half,well.half,hatchFar,-38.5],...panes];
  const baseWindows=[...windows,[-well.half,well.half,-38.5,well.far]];
  // Three metres of ice below the water. Leave the full roller bed open
  // along the gallery axis, which is offset from the upstairs hoist.
  const footY=BL.pokerGalleryLifts.soffit-3;
  const axis=BL.pokerTreasuryLayout.deck.centerX;
  // Leave room for the broken ice lip behind the pickup and along both rails.
  const recessHalf=well.half+1.24;
  const lowerCuts=[...panes,[axis-recessHalf,axis+recessHalf,hatchFar-1.18,BL.pokerGalleryLifts.rear]];
  // The Vault and B1 use the same fractured cut. Each caller sets the
  // thickness of its slab and batches the clear ice separately from the rim.
  const viewingPane=(p,rimIce,channels,[a,b,z,q],lite,base)=>{
    const x=(a+b)/2,v=(z+q)/2,w=(b-a)/2,d=(q-z)/2;
    const centre=ice(p,x,0,v),steps=lite?32:64;
    // The glass ends exactly at the inner lip. A broken blue bevel
    // flares out to meet the rectangular floor cut on all four sides.
    let last;
    for(let i=0;i<=steps;i++){
      const t=(i%steps)*tau/steps,c=cos(t),s=sin(t);
      const outer=1/Math.max(abs(c),abs(s)),r=(.84+.023*sin(7*t+x)+.029*cos(4*t+v))/
        Math.pow(c**4+s**4,.25);
      const point=(g,k,y)=>ice(g,x+w*c*k,y,v+d*s*k);
      const ring=[point(channels,r,0),point(channels,r+.035,.016),
        point(channels,r+.092,.008),point(channels,outer,0)];
      const thin=r-.092-.036*sin(t*9+v)-.024*cos(t*6+x);
      const glass=point(p,thin,0),lip=point(rimIce,thin,0),edge=point(rimIce,r,0);
      const bottom=point(channels,r,base);
      if(last){
        M.face(p,[centre,glass,last.glass],blues[3],{emissive:.35});
        M.face(rimIce,[last.lip,lip,edge,last.edge],blues[5],{emissive:.57});
        const prev=last.ring;
        for(let j=1;j<4;j++)M.face(channels,[prev[j-1],ring[j-1],ring[j],prev[j]],
          blues[j===1?5:j===2?3:2],{emissive:.48});
        M.face(channels,[ring[0],prev[0],last.bottom,bottom],blues[3],{emissive:.42});
      }
      last={ring,glass,lip,edge,bottom};
    }
  };
  // Both floors have a frosty walking surface and a clearer view up.
  const paneIce=(g,lite,part,below=false)=>{
    if(part==="bevel")return layered(g,lite,true);
    const rim=part==="rim";
    g.glassOpacity=below?(rim?.77:.23):(rim?.97:.9);
    g.glassGrazing=below?.18:.14;
    return layered(g,lite);
  };
  const floor=(root,lite,rng,underside)=>{
    const channels=M.geometry();
    // Keep the solid backing behind the scrolling face at hatchFar.
    add(root,box(pickX,-well.depth/2,hatchFar-.04,streamHalf*2,well.depth,.06,"#143058"));
    // Turn the same fractured lips and translucent centres over for
    // the view from the aquarium, with a clearer view into the vault.
    const below=(source,part)=>{
      const g=M.merge(source);
      // Extend the cut walls up through the full thickness of the ice.
      for(let i=1;i<g.verts.length;i+=3)g.verts[i]=g.verts[i]<0?-footY:-g.verts[i];
      for(const f of g.faces)f.i.reverse();
      add(underside,paneIce(g,lite,part,true),0,footY);
    };
    const rimIce=M.geometry();
    for(const pane of panes){
      const p=M.geometry();
      viewingPane(p,rimIce,channels,pane,lite,BL.pokerGalleryLifts.soffit);
      below(p,"glass");
      add(root,paneIce(p,lite,"glass"));
    }
    below(rimIce,"rim");below(channels,"bevel");
    add(root,paneIce(rimIce,lite,"rim"));
    add(root,paneIce(channels,lite,"bevel"));
    // Hairline fractures and the broken amber glint on the last few metres.
    const shimmer=painted(19,16,1024,1024,(c,w,h)=>{
      c.strokeStyle="#8cecff70";c.lineWidth=1.3;
      for(let i=0;i<29;i++)veins(c,rng,rng()*w,rng()*h,rng()*tau,41,1);
      bloom(c,512,256,297,"#ff8a1938");bloom(c,512,176,155,"#ffce6566");
      for(let i=0;i<1600;i++){
        const y=rng()*945,t=y/945,x=512+(rng()+rng()-1)*(68+128*t);
        c.fillStyle="rgba(255,187,80,"+(.21*rng()*(1-t))+")";c.fillRect(x,y,4+33*rng(),.3+2*rng());
      }
      c.strokeStyle="#ffb83fbd";veins(c,rng,511,125,1.27,41,2);
    },"add");
    add(root,shimmer,0,.038,windowZ).rotation.x=-PI/2;
    const reflection=painted(7.6,21,512,1024,(c,w,h)=>{
      const ri=BL.math.mulberry32(8877);
      for(let j=0;j<1380;j++){
        const u=ri(),y=h*u,f=1-u,x=256+(ri()+ri()-1)*(109+80*u);
        c.fillStyle="rgba(255,176,66,"+(.24*ri()*f*f)+")";
        c.fillRect(x,y,3+31*ri(),1+ri()*3.31);
      }
    },"add");
    add(root,reflection,0,.052,originZ+12.95).rotation.x=-PI/2;
    const patina=painted(34,31,1536,1536,(c,w,h)=>{
      frost(c,rng,w,h,920,"#8aceff0a","#689ec905");
      c.strokeStyle="#89d8ff51";c.lineWidth=.91;
      for(let i=0;i<39;i++)veins(c,rng,rng()*w,rng()*h,rng()*tau,31,1);
      for(let i=0;i<140;i++)bloom(c,rng()*w,rng()*h,90*rng(),"#67c6ff19");
      for(let i=0;i<1900;i++){
        const y=rng()*h,k=1-y/h;
        c.fillStyle="rgba(255,176,69,"+(.27*rng()*k*k)+")";
        c.fillRect(w*.5+(rng()+rng()-1)*152,y,4+27*rng(),1+rng()*2.5);
      }
      // Fade the edge of the surface scratches into the ice on all sides.
      c.globalCompositeOperation="destination-in";
      for(const end of [[w,0],[0,h]]){
        const fade=c.createLinearGradient(0,0,...end);
        fade.addColorStop(0,"transparent");fade.addColorStop(.12,"white");
        fade.addColorStop(.88,"white");fade.addColorStop(1,"transparent");
        c.fillStyle=fade;c.fillRect(0,0,w,h);
      }
      // End the ice sheen at the brass frame, clear of the sliding leaves.
      c.clearRect(w*(.5-2.36/34),h*(hatchFar+69.8)/31,w*4.72/34,h);
    },"add");
    add(root,patina,0,.041,-54.3).rotation.x=-PI/2;
    add(underside,patina,0,footY-.041,-54.3).rotation.x=PI/2;
  };
  // Four packages stand above the rim. Looking down the gap reveals
  // the next one in the shaft. Each tick on the plaque marks 144 blocks.
  const columnSize=2016,period=columnSize,pageSize=144,pages=period/pageSize,exposed=4,collar=.73;
  const recess=.225,plinth=collar-recess-.042;
  const catalogue=BL.pokerEpochs,perWing=5,recent=perWing+1,spacing=2.79;
  const iceBlue="#8de6ef",trackGold="#ffcc72",ahead="#62f5a1",behind="#ff7777";
  // The receiver stays at the hoist. The other twenty bays face a
  // common centre, with clear approaches from the door and Genesis.
  const innerX=4.06,dockX=pickX+innerX;
  const bays=[],wings=[],radius=16.5,centreZ=-54.9;
  const bay=(x,z,yaw,rank=0)=>bays.push({x,z,yaw,rank,c:cos(yaw),s:sin(yaw)});
  bay(dockX,pickZ,0);
  const corner=(side,rear,title,color,order=1)=>{
    const yaw=-side*(PI/2+(rear?-.6:.6));
    const ranked=color===ahead || color===behind;
    wings.push({x:-radius*sin(yaw),z:centreZ-radius*cos(yaw),yaw,first:bays.length,count:perWing,title,color,rear});
    for(let i=0;i<perWing;i++){
      const angle=yaw-order*(i-(perWing-1)/2)*spacing/radius;
      bay(-radius*sin(angle),centreZ-radius*cos(angle),angle,ranked?i+1:0);
    }
  };
  // Keep the catalogue order independent of compass position.
  corner(1,false,"RECENT EPOCHS",iceBlue,-1);
  corner(-1,true,"FIRST EPOCHS",trackGold);
  corner(1,true,"LARGEST INCREASES",ahead);
  corner(-1,false,"LARGEST DECREASES",behind);
  const footprint={x:0,z:.27,hx:1.12,hz:1.48};
  const bankActions=Array.from({length:bays.length},(_,rack)=>({rack}));
  const countAt=(start,stored,size=period)=>Math.max(0,Math.min(size,stored-start+1));
  const number=h=>h.toLocaleString("en-US");
  const date=t=>new Date(t*1000).toISOString().slice(0,10);
  const panelInk=(panel,w,h)=>{
    const c=panel.canvas.getContext("2d");
    c.fillStyle="#091d30";c.fillRect(0,0,w,h);
    c.strokeStyle="#bb7841";c.lineWidth=6;c.strokeRect(3,3,w-6,h-6);
    c.textAlign="center";panel.version++;return c;
  };
  // The clock spans a difficulty period. Each boundary page contains
  // the opening block and the final block of the preceding period.
  const archiveTimes=()=>{
    const edges=new Map(),changes=new Map();
    let tip=null,request=null,due=0,revision=0,reading=null;
    const lookup=(chain,h)=>{
      const stamp=chain.headers[chain.headers[0].height-h]?.time ?? edges.get(h);
      if(stamp!==undefined)return stamp;
      const i=Math.floor(h/period);
      if(h%period===0)return i===catalogue.periods.length?catalogue.opening:catalogue.periods[i]?.[0];
      if(h%period===period-1)return catalogue.periods[i]?.[1];
    };
    // Rank the applied change at the next boundary before rounding for display.
    // A projected change is never eligible. Rebuild only at a retarget.
    const leaders=[],declines=[];
    let rankedTo=-1,dirty=true;
    const rank=epoch=>{
      if(!dirty && rankedTo===epoch)return;
      dirty=false;rankedTo=epoch;
      leaders.length=declines.length=0;
      for(let i=0;i<epoch;i++){
        const value=changes.get((i+1)*period) ?? catalogue.periods[i]?.[2];
        if(!value)continue;
        const list=value>0?leaders:declines;
        let j=0;
        while(j<list.length && Math.abs(list[j].value)>=Math.abs(value))j++;
        if(j<perWing){list.splice(j,0,{i,value});if(list.length>perWing)list.pop();}
      }
    };
    const group=(i,epoch)=>{
      if(i<recent)return epoch-i;
      if(i<recent+perWing)return i-recent;
      const j=i-recent-perWing;
      return (j<perWing?leaders:declines)[j%perWing]?.i ?? -1;
    };
    const valid=b=>b && Number.isSafeInteger(b.timestamp) && b.timestamp>0 && b.timestamp<1e11 &&
      typeof b.id==="string" && /^[0-9a-f]{64}$/.test(b.id);
    const load=async h=>{
      const controller=request=new AbortController();
      let wait=550;
      try{
        const rows=await BL.chain.blockPage(h,controller);
        if(request!==controller)return;
        const a=rows?.[0],b=rows?.[1];
        if(!valid(a) || !valid(b) || a.height!==h || b.height!==h-1 || a.previousblockhash!==b.id)
          throw new Error("Invalid archive boundary");
        edges.set(h,a.timestamp);edges.set(h-1,b.timestamp);
        if(h%period===0){
          const usable=Number.isFinite(a.difficulty) && a.difficulty>0 && Number.isFinite(b.difficulty) && b.difficulty>0;
          changes.set(h,usable?(a.difficulty/b.difficulty-1)*100:null);
        }
        dirty=true;revision++;
      }catch(error){
        wait=Math.max(30000,error.retryAfter||0);
      }finally{
        if(request===controller){request=null;due=Date.now()+wait;}
      }
    };
    const clear=()=>{
      if(request)request.abort();
      request=null;edges.clear();changes.clear();dirty=true;revision++;
    };
    const update=(chain,nearby)=>{
      const head=chain.headers[0],next=BL.chain.snapshot.retarget;
      if(tip!==head){
        // A linked retarget adds a boundary. Only a replacement or gap
        // invalidates the completed epochs in this visit's archive.
        if(tip && head.id!==tip.id && head.parent!==tip.id)clear();
        // Keep only period boundaries across arrivals.
        for(const h of edges.keys())if(h%period!==0 && (h+1)%period!==0)edges.delete(h);
        tip=head;
      }
      if(next!==reading){
        if(next?.next!==reading?.next || next?.estimate.toFixed(2)!==reading?.estimate.toFixed(2) ||
          next?.previous!==reading?.previous)revision++;
        reading=next;
      }
      if(!nearby || chain.historical || document.hidden || request || Date.now()<due || BL.chain.backoff)return;
      const end=chain.heightAt(chain.archiveStart),first=Math.floor(chain.heightAt(0)/period)*period;
      if(first && !lookup(chain,first))load(first);
      else if(end>0 && !lookup(chain,end))load(end);
      else {
        // One page supplies the new opening, the prior close and the actual change.
        // Work back to the snapshot, one page at a time. Earlier epochs
        // remain eligible for the record columns after leaving the recent five.
        for(let h=first;h>catalogue.periods.length*period;h-=period){
          if(!changes.has(h)){load(h);return;}
        }
        due=Date.now()+5000;
      }
    };
    const elapsed=(chain,first)=>{
      const last=Math.min(first+period-1,chain.heightAt(chain.archiveStart));
      if(first<0 || last<first)return "—";
      const seconds=lookup(chain,last)-lookup(chain,first);
      if(!Number.isFinite(seconds))return "—";
      if(seconds<0)return "Clock skew";
      if(seconds<60)return seconds+"s";
      const days=Math.floor(seconds/86400),hours=Math.floor(seconds/3600)%24;
      return (days?days+"d ":"")+hours+"h "+String(Math.floor(seconds/60)%60).padStart(2,"0")+"m";
    };
    // Compare the latest stored block with the schedule at its timestamp.
    const scheduled=(chain,first,stored)=>{
      if(stored<first || stored>=first+period-1)return stored;
      const seconds=lookup(chain,stored)-lookup(chain,first);
      return seconds>=0?first+Math.floor(seconds/BL.chain.TARGET_BLOCK):stored;
    };
    const adjustment=(chain,first)=>{
      const boundary=first+period;
      if(first<0)return "—";
      const estimate=chain.heightAt(0)<boundary;
      let change=changes.get(boundary) ?? catalogue.periods[first/period]?.[2];
      if(estimate){
        const last=chain.heightAt(chain.archiveStart),seconds=lookup(chain,last)-lookup(chain,first);
        change=!chain.historical && reading?.next===boundary && last===chain.heightAt(0)?reading.estimate:
          last>first && seconds>0?100*((last-first)*BL.chain.TARGET_BLOCK/seconds-1):undefined;
      }else if(change===undefined && reading?.next===boundary+period)change=reading.previous;
      if(!Number.isFinite(change))return estimate?"Pending":"—";
      // Keep changes that round to zero neutral.
      return Number(change.toFixed(2));
    };
    return {elapsed,scheduled,adjustment,update,lookup,rank,group,dispose:clear,get revision(){return revision;}};
  };
  const changeInk=(value,count)=>!count?"#8ba8bd":
    value>0?ahead:value<0?behind:"#c3d7e6";
  const changeText=value=>Number.isFinite(value)?(value>0?"+":"")+value.toFixed(2)+"%":value;
  // The two ends of the coloured section are the actual and target
  // block positions on a single scale. Completed columns freeze solid blue.
  const columnTrack=(c,x,y,w,h,count,target,segmented=true,size=period)=>{
    const full=count===size;
    c.fillStyle=full?iceBlue:"#31526b";c.fillRect(x,y,w,h);
    if(full || !count)return;
    const joint=w*Math.min(count,target)/size;
    c.fillStyle=trackGold;c.fillRect(x,y,joint,h);
    if(count!==target){
      c.fillStyle=count>target?ahead:behind;
      c.fillRect(x+joint,y,w*abs(count-target)/size,h);
    }
    if(segmented){
      const tick=w/354;
      c.fillStyle="#122e42";
      for(let i=1;i<pages;i++)c.fillRect(x+i*w/pages-tick/2,y,tick,h);
    }
  };
  const rackPlate=(surface,group,rank,count,target,duration,adjustment,estimate,opened)=>{
    const c=panelInk(surface,800,332),accent=estimate?trackGold:rank?changeInk(adjustment,count):iceBlue;
    const finish=c.createLinearGradient(0,6,0,326);
    finish.addColorStop(0,"#214258");finish.addColorStop(.4,"#102a40");finish.addColorStop(1,"#081827");
    c.fillStyle=finish;c.fillRect(8,8,784,316);
    const text=(value,x,y,size,color,limit)=>{
      c.fillStyle=color;c.font="bold "+size+"px monospace";c.fillText(value,x,y,limit);
    };
    for(const x of [23,777])for(const y of [23,309]){
      c.fillStyle="#d7a363";c.beginPath();c.arc(x,y,6,0,tau);c.fill();
    }
    const heading=group<0?"RESERVE":estimate?"CURRENT":opened?date(opened):"EPOCH "+group;
    text(heading,400,62,55,accent,508);
    for(const s of [-1,1]){
      c.fillStyle=accent;c.fillRect(400+s*214,40,s*116,4);
      c.beginPath();c.moveTo(400+s*194,42);c.lineTo(400+s*207,33);
      c.lineTo(400+s*207,51);c.closePath();c.fill();
    }
    c.textAlign="left";text(group<0?"UNASSIGNED":"EPOCH "+group+(rank?"  #"+rank:""),46,127,45,"#c1e2f5",364);
    c.textAlign="right";text(number(count)+" / 2,016",753,127,45,"#f1fbff",324);
    columnTrack(c,46,145,708,23,count,target);
    c.fillStyle="#416078";c.fillRect(398,187,3,109);
    c.textAlign="center";
    text("EPOCH TIME",206,217,35,"#a9c8dc",325);
    text(estimate?"EST. DIFF CHANGE":"DIFF CHANGE",590,217,34,"#a9c8dc",333);
    text(duration,206,285,54,"#e9faff",321);
    text(changeText(adjustment),590,285,54,changeInk(adjustment,count),332);
  };
  // Both faces belong to the same console, set back clear of the open jaws.
  const consoleX=pickX-innerX,consoleZ=pickZ,consoleYaw=.29;
  const stages=["REPLAY LIFT","PACKING","IN TRANSIT","GRIPPING","LIFTING","PLACING","STORED"];
  const bearings=lite=>(x,y,z,r,d,color,light=.57)=>M.moved(M.turnedX(M.lathe({
    segments:lite?8:12,profile:[[0,-d/2],[r,-d/2],[r,d*.29],[r*.85,d/2],[0,d/2]],color,emissive:light
  }),PI/2),x,y,z);
  // The broad pick spheres overlap. Intersect the front of each tilted
  // control in its own unscaled frame, including the moving button cap.
  const stationTarget=(node,action)=>{
    const {min,max}=S.boundsOf(node.geometry);
    return {node,action,pickRay(ray){
      const m=node.world,d=m[8]*ray.dx+m[9]*ray.dy+m[10]*ray.dz;
      if(d>=-1e-6)return Infinity;
      const x=ray.ox-m[12],y=ray.oy-m[13],z=ray.oz-m[14];
      const t=(max[2]-m[8]*x-m[9]*y-m[10]*z)/d;
      const a=x+t*ray.dx,b=y+t*ray.dy,c=z+t*ray.dz;
      const u=a*m[0]+b*m[1]+c*m[2],v=a*m[4]+b*m[5]+c*m[6];
      return u>=min[0] && u<=max[0] && v>=min[1] && v<=max[1]?t:Infinity;
    }};
  };
  // Both views use the same nine press cells and bronze perimeter. The
  // aquarium looks through the die at the underside of the forming block.
  const pressPad=(root,lite,below)=>{
    const deck=depthY-BL.pokerIceChain.tier/2;
    const press=add(root,below?null:pack(slab(0,0,0,1.65,pitch,.09,iron,.032)),pickX,deck-.143,pressZ);
    press.rotation.x=-PI/2;
    // Keep the forming surface fixed. The lower face of the glass die
    // meets the bottom of the drums, 19 cm below the track surface.
    const cells=[],fittings=[],foot=below?.143-.19:.0295,thickness=.0985-foot;
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)
      cells.push(slab(i*.506,j*.576,foot+thickness/2,.498,.568,thickness,"#437ea9",.021,.38));
    const tiles=M.merge(...cells);
    if(below){
      tiles.glassOpacity=.26;tiles.glassGrazing=.36;tiles.castShadow=false;
      for(const s of [-1,1]){
        fittings.push(slab(s*.782,0,foot+.04,.064,1.79,.08,bronze,.012,.56),
          slab(0,s*.875,foot+.04,1.52,.049,.08,bronze,.01,.56),
          box(s*.253,0,foot+.003,.013,1.72,.012,iceBlue,.83),
          box(0,s*.288,foot+.003,1.51,.013,.012,iceBlue,.83));
      }
      add(press,tiles);
    }else add(press,pack(K.frosted(K.material(tiles,lite))));
    for(const s of [-1,1]){
      fittings.push(slab(s*.775,0,.079,.061,1.76,.093,bronze,.014),
        slab(0,s*.866,.084,1.53,.055,.082,bronze,.012));
      for(const end of [-1,1]){
        fittings.push(box(s*.616,end*.771,.114,.267,.045,.036,edge,.74),
          box(s*.726,end*.652,.114,.047,.191,.036,edge,.74));
      }
    }
    return {press,fittings};
  };
  const lowerPress=(root,lite)=>{
    const {press,fittings}=pressPad(root,lite,true);
    add(press,galleryIce(BL.pokerGalleryLifts.iceTrim(M.merge(...fittings)),lite));
  };
  // The brass serial plate follows the header bound to this delivery.
  const blockPress=(root,lite,key,cap,controls)=>{
    const {press,fittings}=pressPad(root,lite,false),bearing=bearings(lite);
    controls.push(stationTarget(press,"replay"));
    fittings.push(slab(0,.335,.101,1.38,.532,.058,bronze,.019),
      slab(0,-.197,.094,1.33,.33,.055,iron,.018),
      slab(-.141,-.197,.118,.956,.235,.032,bronze,.013),
      bearing(.453,-.197,.108,.143,.046,bronze),bearing(.453,-.197,.129,.113,.019,"#081626"));
    add(press,pack(M.merge(...fittings)));
    const serial=painted(1.318,.467,656,232,()=>{});
    add(press,serial,0,.335,.136);
    const label=add(press,key,-.141,-.197,.138);
    label.scale.x=.84;label.scale.y=.9;
    const button=add(press,cap,.453,-.197,.153);
    button.scale.z=.38;
    const c=serial.imageSurface.canvas.getContext("2d");
    c.textAlign="center";
    let last=null,pressed=false;
    return (header,active)=>{
      // Drop below the rollers before any cubes reach the die.
      if(pressed!==active){
        pressed=active;
        button.position.z=pressed?.122:.153;button.glow=pressed?.43:1;
      }
      if(last===header)return;
      last=header;
      c.fillStyle="#081c30";c.fillRect(0,0,656,232);
      c.fillStyle="#ffda95";c.font="bold 78px monospace";
      c.fillText("BLOCK "+number(header.height),328,99,610);
      c.fillStyle=iceBlue;c.font="bold 53px monospace";
      c.fillText(number(header.txCount)+" TXS",328,183);
      for(const x of [44,508])c.fillRect(x,161,104,5);
      serial.imageSurface.version++;
    };
  };
  const station=(root,lite)=>{
    const stand=add(root,null,consoleX,0,consoleZ,consoleYaw);
    const bearing=bearings(lite),steel="#476178",metal="#26384c",dark="#0a1828",copper="#985126";
    const block=slab(0,.714,0,2.116,1.002,.938,"#437ea9",.115,.38);
    add(stand,pack(K.frosted(K.material(block,lite))));
    const frame=[
      slab(0,.085,0,2.4,.17,1.18,metal,.058),slab(0,.185,0,2.285,.045,1.09,copper),
      slab(0,.218,0,2.22,.036,1.03,steel),slab(0,1.125,0,2.185,.106,1.029,copper),
      slab(0,1.238,0,2.36,.16,1.12,metal),slab(0,1.302,0,2.32,.058,1.098,bronze),
      slab(0,1.475,0,2.165,.39,.485,dark),slab(0,1.969,0,2.34,.059,.36,copper)
    ];
    for(const s of [-1,1]){
      const cheek=M.prism([[-.52,1.132],[.52,1.132],[.123,1.91],[-.123,1.91]],.105,metal,.38);
      frame.push(slab(s*.895,.693,0,.061,.965,.98,copper),
        M.moved(M.turnedY(cheek,PI/2),s*1.046,0,0),
        M.turnedY(bearing(0,1.46,1.1,.161,.045,copper),s*PI/2),
        M.turnedY(bearing(0,1.46,1.135,.116,.041,steel),s*PI/2),
        M.turnedY(bearing(0,1.46,1.166,.053,.052,edge),s*PI/2));
      for(const end of [-1,1])frame.push(box(s*.895,.675,end*.496,.023,.763,.017,edge,.77));
    }
    add(stand,pack(M.merge(...frame)));
    // The press shares the desk's replay status and illuminated cap.
    const trim=pack(M.merge(slab(0,0,0,2.42,1.164,.175,metal,.064),
      slab(0,0,.079,2.34,1.077,.051,copper),slab(0,-.612,.078,2.19,.092,.134,copper),
      box(0,-.609,.146,1.69,.027,.018,iceBlue,.78),
      slab(0,-.798,.005,1.665,.346,.19,metal,.06),slab(-.153,-.791,.113,1.164,.282,.06,copper),
      bearing(.59,-.79,.115,.145,.085,copper),bearing(.59,-.79,.167,.114,.052,dark)));
    const face=painted(2.22,1.022,984,520,()=>{}),key=painted(1.094,.218,525,105,()=>{},null,.76);
    const cap=pack(bearing(0,0,0,.095,.092,"#80edff",.78));
    const controls=[],buttons=[],archive={rack:0,level:0};
    for(const s of [-1,1]){
      const panel=add(stand,trim,0,1.425,s*.382,s<0?PI:0);
      panel.rotation.x=-.475;
      const button=add(panel,cap,.59,-.79,.219);
      buttons.push(button);
      controls.push(stationTarget(add(panel,face,0,0,.109),archive),
        stationTarget(add(panel,key,-.153,-.791,.148),"replay"),stationTarget(button,"replay"));
    }
    const updatePress=blockPress(root,lite,key,cap,controls);
    const ink=key.imageSurface.canvas.getContext("2d");
    ink.textAlign="center";ink.textBaseline="middle";ink.font="bold 71px monospace";
    let phase=-1;
    const indicate=chain=>{
      const age=chain.deliveryTime;
      const next=age===Infinity?0:age<departTime?1:age<lowerTime?2:age<gripTime?3:age<placeTime?4:age<landTime?5:6;
      updatePress(chain.headers[0],next!==0);
      if(phase===next)return;
      phase=next;
      ink.fillStyle="#081626";ink.fillRect(0,0,525,105);
      ink.fillStyle=phase?iceBlue:"#ffda95";ink.fillText(stages[phase],262.5,56,441);
      ink.fillStyle="#b57d45";
      for(const x of [24,501]){ink.beginPath();ink.arc(x,52.5,6,0,tau);ink.fill();}
      key.imageSurface.version++;
      for(const button of buttons){
        button.position.z=phase?.165:.219;
        button.glow=phase?.43:1;
      }
    };
    return {controls,face,indicate};
  };
  const epochPlate=(surface,epoch,rack,historical)=>{
    const c=panelInk(surface,984,520),count=rack.size;
    const enamel=c.createLinearGradient(0,0,0,520);
    enamel.addColorStop(0,"#1a415d");enamel.addColorStop(.53,"#0c253b");enamel.addColorStop(1,"#061727");
    c.fillStyle=enamel;c.fillRect(6,6,972,508);
    const text=(value,x,y,size,color,limit)=>{
      c.font="bold "+size+"px monospace";c.fillStyle=color;c.fillText(value,x,y,limit);
    };
    c.textAlign="left";text("EPOCH "+epoch,46,92,73,trackGold,470);
    c.textAlign="right";text(historical?"SNAPSHOT":"VIEW BLOCKS  ↗",938,86,40,iceBlue,383);
    columnTrack(c,46,130,892,54,count,rack.target);
    c.textAlign="left";text(number(rack.start),46,236,36,"#c7e0ef",294);
    c.textAlign="right";text(number(rack.start+period-1),938,236,36,"#c7e0ef",294);
    c.fillStyle="#41647e";c.fillRect(46,270,892,3);c.fillRect(589,302,3,168);
    c.textAlign="center";
    text("BLOCKS STORED",309,351,43,iceBlue,489);
    text(number(count)+" / 2,016",309,449,69,"#f0faff",500);
    text("REMAINING",770,351,43,trackGold,320);
    text(count===period?"COMPLETE":number(period-count),770,449,71,count===period?iceBlue:"#f0faff",325);
  };
  // The two end seals identify the section on both faces of the sign.
  const bankTitle=(root,trim,span,title,color,gantry=false)=>{
    const x=0,w=span-.16,y=gantry?5.14:4.12,facing=gantry?pickZ+.69:-.56,trend=color===ahead?1:color===behind?-1:0;
    for(const s of [-1,1]){
      const u=x+s*(span/2-.18);
      if(!gantry)trim.push(slab(u,y/2,facing,.16,y,.19,bronze));
      trim.push(slab(u,y,facing,.33,1.32,.38,bronze),
        slab(u,y,facing+.19,.21,1.05,.07,iron,.03),box(u,y,facing+.23,.069,.81,.025,color,.84));
      for(const dy of [-.54,.54])trim.push(slab(u,y+dy,facing,.37,.088,.41,edge,.025));
    }
    trim.push(slab(x,y,facing,w,1.19,.22,iron,.085),
      slab(x,y,facing+.109,w-.45,1.075,.09,bronze,.035));
    for(const s of [-1,1])trim.push(box(x,y+s*.509,facing+.159,w-.64,.024,.016,edge,.72));
    const panel=painted(w-.57,.953,Math.round((w-.57)*170/.953),170,(c,width,h)=>{
      const middle=width/2,finish=c.createLinearGradient(0,0,0,h);
      finish.addColorStop(0,"#183b56");finish.addColorStop(.48,"#082138");finish.addColorStop(1,"#031326");
      c.fillStyle=finish;c.fillRect(0,0,width,h);
      const poly=(ink,...v)=>{
        c.fillStyle=ink;c.beginPath();c.moveTo(v[0],v[1]);
        for(let i=2;i<v.length;i+=2)c.lineTo(v[i],v[i+1]);
        c.closePath();c.fill();
      };
      c.textAlign="center";c.font="bold 92px monospace";
      c.fillStyle="#041121";c.fillText(title,middle,91);
      c.fillStyle="#f3fbff";c.fillText(title,middle,86);
      const space=middle-c.measureText(title).width/2-45;
      const subtitle=gantry?"2,016 BLOCKS PER EPOCH":trend?"TOP 5 BY DIFFICULTY CHANGE":
        color===trackGold?"BLOCKS 0 – 10,079":"LAST 5 COMPLETED EPOCHS";
      c.fillStyle=color;c.font="bold 45px monospace";
      c.fillText(subtitle,middle,146);
      for(const side of [-1,1]){
        c.save();c.translate(middle+side*middle,0);c.scale(-side,1);
        // Frosted insets and a pair of guides end just short of the lettering.
        poly("#154363",0,0,270,0,185,85,270,h,0,h);
        poly("#0a2e49",0,0,90,85,0,h);
        poly("#428198",0,0,132,0,57,49);
        poly("#287295",110,0,254,0,184,37);
        poly("#19597b",0,h,55,110,159,h);
        poly("#296885",159,h,193,118,251,h);
        poly("#0b1d31",0,70,98,70,98,100,0,100);
        c.fillStyle=color;c.fillRect(0,81,68,8);
        poly("#a87745",205,82,space,82,space+8,85,space,88,205,88);
        c.fillStyle="#50748a";c.fillRect(229,69,space-265,3);c.fillRect(229,98,space-265,3);
        poly(color,space-11,85,space,74,space+11,85,space,96);
        c.translate(138,85);
        poly("#f7c47b",-85,0,0,-84,85,0,0,84);
        poly("#a36333",-85,0,0,76,85,0,0,84);
        poly("#041429",-76,0,0,-76,76,0,0,76);
        c.shadowColor=color;c.shadowBlur=10;
        if(gantry){
          poly(color,0,-38,39,-18,0,1,-39,-18);
          for(const d of [10,29])poly(color,-34,d-16,0,d,34,d-16,34,d-5,0,d+12,-34,d-5);
        }else if(trend){
          c.scale(1,trend);
          for(const d of [-12,13])poly(color,-36,d+4,0,d-20,36,d+4,36,d+20,0,d-4,-36,d+20);
        }else if(color===trackGold){
          c.fillStyle=color;c.beginPath();c.arc(0,11,21,PI,tau);c.fill();
          c.fillRect(-32,17,64,7);
          for(let i=-2;i<=2;i++){
            c.save();c.translate(0,11);c.rotate(i*.65);c.fillRect(-4,-49,8,17);c.restore();
          }
        }else{
          c.fillStyle=color;
          for(let i=-1;i<=1;i++)c.fillRect(i*21-6,-31,12,62);
        }
        c.restore();
      }
    });
    add(root,panel,x,y,facing+.166);
    const back=gantry?pickZ-.69:facing;
    if(gantry)trim.push(slab(x,y,back,w,1.19,.22,iron,.085));
    trim.push(slab(x,y,back-.109,w-.45,1.075,.09,bronze,.035));
    add(root,panel,x,y,back-.166,PI);
  };
  // Six fully modelled parcels span the rim and moving handoff. Deeper
  // down, four fluted faces share a strip of stamped package fronts. Keep
  // the pitch and height numbers exact without a scene node per block.
  // Carry the folded roof of the Genesis cavern into the outer bays.
  // Feather both ends into the slab and stop short of the stream.
  const galleryRoof=(g,lite,x0,x1,z0,z1,y)=>{
    const step=lite?3:1.54,cols=Math.ceil((x1-x0)/step),rows=Math.ceil((z1-z0)/step);
    let last;
    for(let j=0;j<=rows;j++){
      const z=z0+(z1-z0)*j/rows,row=[];
      // Include the neighbouring row so no sloping facet cuts through a suite lid.
      const clearance=abs(z)<=12+step?BL.pokerGalleryLifts.upper+BL.pokerSuiteArt.lid+.05:-Infinity;
      for(let i=0;i<=cols;i++){
        const x=x0+(x1-x0)*i/cols,dist=Math.min(i,j,cols-i,rows-j);
        const q=y===BL.pokerGalleryLifts.top?BL.pokerCeiling.shelf(z):0;
        const fold=Math.max(.1,8.03-roofY(x,z-54))*.79;
        const h=Math.max(clearance,y+q+.12-Math.min(1,dist*.61)*fold);
        const v=ice(g,x,h,z);row.push(v);
        if(i && j){
          cut(g,last[i-1],v,row[i-1],blues[2]);
          cut(g,last[i-1],last[i],v,blues[3]);
        }
      }
      last=row;
    }
  };
  // Each cut starts as a full wall rectangle. Fractured courses turn
  // into the ice and end at the very same vertices as the thin centre.
  // Each irregular aperture follows the rounded cuts of the Genesis floor.
  const carveGallery=lite=>{
    const lift=BL.pokerGalleryLifts,{upper,lower,top,hall,rear,front,far}=lift;
    const rock=M.geometry(),pane=M.geometry(),n=lite?24:64;
    const rng=BL.math.mulberry32(418318),cutBack=(a,b,c)=>cut(rock,a,b,c,blues[2]);
    const walls=[];
    const bay=(x,z,X,Z,y,lid,shaft=false,north=false)=>{
      const dx=X-x,dz=Z-z,length=Math.hypot(dx,dz),seed=x+z+y;
      const point=(g,u,v,d)=>{
        // Splay just the high shoulder beneath the conveyor back to
        // its pickup. The glass at eye height stays south of the stacks.
        const along=x+dx*u,under=north && y===upper;
        const reach=under?Math.min(1,Math.max(0,(6-abs(along-axis))/2.5)):0;
        const q=z+dz*u+(rear-z-dz*u)*reach*v**4;
        const cap=under?top+BL.pokerCeiling.shelf(q):lid;
        return ice(g,x+dx*u+dz*d/length,y+(cap-y)*v,q-dx*d/length);
      };
      walls.push({x,z,y,lid,dx,dz,length,shaft,seed});
      // Full-depth rock behind the cars and across the submerged end of the chute.
      if(shaft){
        let prev;
        for(let j=0;j<=12;j++){
          const row=[];
          for(let i=0;i<=12;i++){
            const u=i/12,v=j/12,chip=sin(2*i+3*j+seed),k=sin(u*PI)*sin(v*PI);
            row.push([point(rock,u,v,k*(.19+.14*chip)),point(rock,u,v,k*(1.93+.52*chip+.32*cos(i-j)))]);
            if(!prev || !i)continue;
            for(let side=0;side<2;side++){
              const a=prev[i-1][side],b=prev[i][side],c=row[i][side],d=row[i-1][side];
              cutBack(a,side?c:b,side?b:c);cutBack(a,side?d:c,side?c:d);
            }
          }
          prev=row;
        }
        return;
      }
      // Recess the viewing bay beside the east chute into the outer shell.
      // Its return must stay beyond the rail all the way down to the lounge.
      const chute=x===far && X===far;
      const centre=point(pane,.5,.45,.72);
      // The outer face under the terrace backs the waterfall. Draw it with
      // the rock before the water, keeping the view from inside transparent.
      const outside=chute?point(rock,.5,.45,.72):0;
      let last;
      for(let i=0;i<=n;i++){
        const t=i%n*tau/n,c=cos(t),s=sin(t),edge=1/Math.max(abs(c),abs(s));
        const wave=.038*sin(5*t+seed)+.021*cos(9*t-seed)+.017*sin(15*t+z);
        const r=(.81+wave)/(abs(c)**3+abs(s)**3)**(1/3),chip=sin(19*t+seed)*.5+.5;
        const u=.5+.5*c*r,v=.45+.5*s*r;
        const U=Math.max(0,Math.min(1,.5+.5*c*edge)),V=Math.max(0,Math.min(1,.5+.5*s*edge));
        const cut=(g,k,d)=>point(g,u+k*(U-u),v+k*(V-v),d);
        const atTop=Math.max(0,s),atFoot=Math.max(0,-s);
        // The upper wall rolls into the roof several metres before
        // the perimeter. The return closes each course behind the fold.
        const landing=abs(x+6)>hall+6 || abs(X+6)>hall+6;
        const arch=chute?0:Math.min(1,4*U,4*(1-U))*(landing?.35:1);
        const shoulder=arch*(north?Math.min(1,Math.max(0,(abs(x+dx*U-axis)-2.8)/3)):1)*(atTop*(3.3+1.13*chip+.62*sin(6*t+seed))+atFoot*.36);
        // Bring both opaque slopes right up to the pane. A separate
        // translucent bevel outlines distant windows through nearer ones.
        const ring=[point(rock,u,v,.72),cut(rock,.35+.13*chip,.15-.08*shoulder),
          cut(rock,.66+.09*chip,chute?.08:-.09-.31*shoulder),cut(rock,.91,chute?.04:-.65*shoulder),
          cut(rock,1,-shoulder),cut(rock,1,0)];
        // Sink the last row into the slab to avoid coplanar triangles.
        // At the suite windows the lower arch must close inside the slab.
        // Its top return flares several metres inwards under the finish.
        const belowSuite=y===lower && abs(z+dz*U)<=12;
        if(shoulder)rock.verts[ring[4]*3+1]+=s>0 && !belowSuite?.18:-.08;
        const glass=point(pane,u,v,.72);
        // Outside, turn back from the same translucent lip to the
        // shared edge of the next bay. The back of the wall has its
        // own outward normals, independent of the camera and player.
        const depth=(north?1.26:1.82)+.46*chip+.24*sin(t*5+seed);
        const back=[ring[0],cut(rock,.43,depth*.86),cut(rock,.78,depth),ring[5]];
        if(shoulder>1.9 && rng()<.21){
          const j=ring[3]*3;
          for(let k=0;k<(lite?1:3);k++)tooth(rock,rng,rock.verts[j]+.15*k,rock.verts[j+1]+.19,
            rock.verts[j+2]+.14*k,.09+.07*rng(),-.46-rng()*.96,.12,.07,4);
        }
        if(last){
          M.face(pane,[centre,last.glass,glass],blues[3],{emissive:.35});
          if(chute)cutBack(outside,ring[0],last.ring[0]);
          else M.face(pane,[centre,glass,last.glass],blues[3],{emissive:.35});
          for(let j=1;j<back.length;j++){
            cutBack(last.back[j-1],back[j],last.back[j]);
            cutBack(last.back[j-1],back[j-1],back[j]);
          }
          for(let j=1;j<ring.length;j++){
            if(j===ring.length-1 && !shoulder && !last.shoulder)continue;
            const a=last.ring[j-1],b=last.ring[j],q=ring[j],p=ring[j-1];
            if(j<ring.length-1 || last.shoulder)M.face(rock,[a,b,q],blues[2],{emissive:.5});
            if(j<ring.length-1 || shoulder)M.face(rock,[a,q,p],blues[2],{emissive:.5});
          }
        }
        last={ring,glass,shoulder,back};
      }
    };
    const {shore}=BL.pokerBasement;
    for(const y of [upper,lower]){
      const lid=y===upper?top:upper,cap=y===upper?lift.soffit:upper;
      // The three sides of the lift core share the landing outline.
      bay(lift.edge,lift.back,far,lift.back,y,cap,true);
      bay(lift.edge,rear,lift.edge,lift.back,y,cap,true);
      bay(far,lift.back,far,rear,y,cap,true);
      for(const e of shore)bay(e.x,e.z,e.X,e.Z,y,lid,false,e.north);
      for(const side of [-1,1]){
        const at=q=>side<0?-12-q:q,h=at(hall),f=at(far);
        // Leave the lobby side open. The outer ice wraps the south
        // corner of the east well up to the underside of the terrace.
        bay(f,side>0?rear:front,f,side>0?front:rear,y,cap);
        if(side<0){
          bay(f,rear,h,rear,y,cap);
          bay(h,front,f,front,y,cap);
        }else{
          bay(h,rear,lift.edge,rear,y,cap);
          bay(f,front,lift.wellEdge,front,y,cap,true);
          bay(lift.wellEdge,front,h,front,y,cap);
        }
      }
    }
    // The outer corners and suite returns flare into the roof like
    // the buttresses of the vault. Keep their toes on the wall line.
    const spur=(x,z,y,lid,r,side=0)=>{
      let last;
      const n=lite?9:17;
      for(let j=0;j<=10;j++){
        const t=j/10,h=y-.1+(lid-y+.22)*t,row=[];
        for(let i=0;i<n;i++){
          const a=i*tau/n+.073*j;
          const w=(.26+r*(.08*sin(4*a+j)+.24*rng()+.27*t+3.48*t**3))*(1+.16*cos(3*a+z));
          let X=x+w*cos(a),Z=z+w*sin(a);
          if(side){
            // Keep the public flare, folding the inside back into the
            // two 15 cm skins before it can pierce the salon linings.
            const inset=Math.max(0,(side*(X-x)+.45+12-abs(Z))*.5-.12);
            X-=side*inset;Z+=Math.sign(z)*inset;
          }
          row.push(ice(rock,X,h+.28*sin(i+j)*sin(t*PI),Z));
          if(last){
            const k=(i+n-1)%n;
            if(i){cut(rock,last[k],row[k],row[i],blues[2]);cut(rock,last[k],row[i],last[i],blues[3]);}
          }
        }
        if(last){cut(rock,last[n-1],row[n-1],row[0],blues[2]);cut(rock,last[n-1],row[0],last[0],blues[3]);}
        last=row;
      }
    };
    for(const y of [upper,lower]){
      const lid=y===upper?top:lift.slab;
      for(const e of shore){
        if(e.north || e.len<8)continue;
        spur(e.x,e.z,y,lid,.72);
      }
      if(y===upper)for(const q of BL.pokerBasement.suites)if(q.dx)for(const z of [-11.86,11.86])spur(q.door+q.sign*.45,z,y,lid,.91,q.sign);
    }
    // Carry the full outer contour around both landings, including
    // the lift pit. The old shortcut along the hall left the underside
    // of each rectangular landing exposed outside the iceberg.
    const skirt=shore.slice();
    for(const path of [[[-12-hall,front],[-12-far,front],[-12-far,rear],[-12-hall,rear]],
      [[hall,rear],[lift.edge,rear],[lift.edge,lift.back],[far,lift.back],[far,rear],[far,front],[hall,front]]]){
      for(let i=1;i<path.length;i++){
        const [x,z]=path[i-1],[X,Z]=path[i];
        skirt.push({x,z,X,Z});
      }
    }
    // At the landings, taper each wing back to the main keel before
    // turning in towards the window. Sharing the edge samples all the
    // way round keeps every corner closed even at grazing angles.
    const heel=(x,z)=>{
      const wave=sin(.52*x+.72*z)+.52*sin(1.49*z-x);
      const wing=Math.max(0,abs(x+6)-hall-6),u=x-Math.sign(x+6)*wing;
      const v=Math.max(rear,z),k=Math.max(abs(u+6)/10,abs(v)/14);
      return [ice(rock,x,lower+.15,z),
        ice(rock,x+.048*(x+6)+.42*wave,lower-1.38-.55*wave,z*1.05-.57*wave),
        ice(rock,-6+.96*(x+6)+.91*wave,lower-3.76-.89*wave,z*.96),
        ice(rock,-6+.79*(x+6),lower-5.7-1.27*wave,z*.84+.77*wave),
        ice(rock,-6+(u+6)*.67,lower-7.34-.94*sin(.61*u+.52*v),v*.67),
        ice(rock,-6+(u+6)/k,lower-.54,v/k)];
    };
    for(const e of skirt){
      const dx=e.X-e.x,dz=e.Z-e.z,n=Math.ceil(Math.hypot(dx,dz)/(lite?2.6:1.04));
      let last=heel(e.x,e.z);
      for(let i=1;i<=n;i++){
        const row=heel(e.x+dx*i/n,e.z+dz*i/n);
        for(let j=1;j<row.length;j++){
          cutBack(last[j-1],row[j],last[j]);
          cutBack(last[j-1],row[j-1],row[j]);
        }
        last=row;
      }
    }
    // Round off exposed corners with broken vertical folds and cover
    // the floor seams from outside. Leave the two flight paths clear.
    for(const e of skirt){
      if(Math.max(abs(e.x+6),abs(e.X+6))<=hall+6)continue;
      const dx=e.X-e.x,dz=e.Z-e.z,len=Math.hypot(dx,dz),n=Math.ceil(len/(lite?2:1));
      for(const y of [lower,upper,lift.soffit]){
        let prev;
        for(let i=0;i<=n;i++){
          const u=i/n,x=e.x+dx*u,z=e.z+dz*u,chip=sin(x*4+z*3+y),fold=cos(.8*x+z*.63);
          const r=1.66+.32*chip+.44*fold;
          const row=[[-1.14-.35*chip,0],[-.78+.31*fold,r*.72],[-.25+.22*chip,r],
            [y===lift.soffit?.12:.68+.21*fold,0]].map(([h,d])=>ice(rock,x+d*dz/len,y+h,z-d*dx/len));
          if(prev)for(let j=1;j<row.length;j++){
            cutBack(prev[j-1],prev[j],row[j]);cutBack(prev[j-1],row[j],row[j-1]);
          }
          prev=row;
        }
      }
      if(abs(e.x+6)<far+6-.01 && e.z!==lift.back)continue;
      const m=lite?8:14;
      let last;
      for(let j=0;j<=23;j++){
        const t=j/23,row=[];
        for(let i=0;i<m;i++){
          const a=tau*i/m+.13*sin(j),r=(1.55+.42*cos(3*a+j*.54)+.54*sin(j*.53+e.x)+rng()*.39)*sin(PI*t)**.33;
          const dx=e.x===far && e.z===front ? .68+.64*cos(a) : cos(a);
          row.push(ice(rock,e.x+r*dx,lower-2.7+t*(lift.soffit-lower+2.68),e.z+r*sin(a)));
        }
        if(last)for(let i=0;i<m;i++){
          const k=(i+1)%m;
          cutBack(last[i],row[i],row[k]);cutBack(last[i],row[k],last[k]);
        }
        last=row;
      }
    }
    // Project the same grain across the rock and the thinner viewing ice.
    pane.glassOpacity=.57;pane.glassGrazing=.18;
    const windows=layered(pane,lite);
    if(windows.imageSurface){
      windows.imageSurface.atlasMin=[-60,-29,-81];windows.imageSurface.atlasMax=[55,1,46];
    }
    // Consecutive faces follow the individual bays, folds and buttresses.
    const wall=galleryIce(rock,lite,0,0,BL.pokerMarble.exactMesh);
    wall.visibilityOrdered=windows.visibilityOrdered=true;
    return {wall,windows,walls};
  };
  const lightWalls=M.cached(()=>carveGallery(true)),fullWalls=M.cached(()=>carveGallery(false));
  const galleryWalls=lite=>lite?lightWalls():fullWalls();
  // Seen down through the vault floor, the same cuts are backed by deep
  // blue ice so that this view need not draw the rooms and their contents.
  const galleryExterior=(root,lite)=>{
    const {wall,windows}=galleryWalls(lite);
    add(root,wall);
    add(root,{...windows,glassOpacity:0,glassGrazing:0});
  };
  // Cast a stepped ice socket around each real package shaft. Leave
  // the middle open so the active column can still rise through the ice.
  const socket=()=>{
    const pieces=[],y=footY;
    for(const [drop,w,h,color] of [[.08,.28,.18,iron],[.19,.24,.06,iceBlue],[.3,.17,.16,"#25516a"],[.41,.12,.065,iceBlue]]){
      for(const k of [-1,1]){
        pieces.push(slab(k*(.84+w/2),y-drop,0,w,h,1.96+2*w,color,.025,.8),
          slab(0,y-drop,k*(.98+w/2),1.68,h,w,color,.025,.8));
      }
    }
    const g=M.merge(...pieces);g.castShadow=false;
    return pack(g);
  };
  const submergedStack=(parent,x,z)=>{
    const {tier,grid}=BL.pokerIceChain,top=collar-2*tier;
    // One extra tier stays below the bed during the full stroke of the lift.
    const w=3*grid.x,d=3*grid.z,limit=Math.ceil((top+tier+52.19)/tier);
    const node=add(parent,null,x,top,z),faces=[];
    for(let i=0;i<4;i++){
      const side=i%2?1:0,sign=i<2?1:-1;
      const n=add(node,null,side*sign*w/2,0,(1-side)*sign*d/2,i*PI/2);
      n.scale.x=side?d:w;faces.push(n);
    }
    const foot=add(node,pack(M.merge(slab(0,-.104,0,w+.16,.208,d+.16,iron,.043),
      slab(0,-.064,0,w+.19,.045,d+.19,iceBlue,.012,.8),slab(0,-.227,0,w-.13,.046,d-.13,iceBlue,.012,.86))));
    let count=-1,last=-1,surface,picture=null;
    const row=47;
    const resize=n=>{
      count=n;picture=null;
      const g=M.geometry(),h=tier*n;
      for(let i=0;i<n;i++){
        let left,right;
        for(const [drop,relief] of [[0,-.024],[.042,0],[tier-.042,0],[tier,-.024]]){
          const y=-i*tier-drop,a=ice(g,-.5,y,relief),b=ice(g,.5,y,relief);
          if(left!==undefined)M.face(g,[left,a,b,right],[255,255,255],{emissive:.72});
          left=a;right=b;
        }
      }
      surface=g.imageSurface={get canvas(){return picture || draw();},version:0,rect:[-.5,-h,1,h],smooth:true};
      g.castShadow=false;g.fogPierce=.74;
      for(const face of faces)face.geometry=g;
    };
    // `last` is the top plate's height. Drawn when the stack first comes into view, then again as blocks arrive.
    const draw=()=>{
      const n=count,height=last;
      picture ||= BL.pokerMarble.picture(120,row*n,2/3);
      const c=picture.getContext("2d");
      const tones=["#579dbb","#8ad5e2","#4c91b0","#6dbbd3"];
      c.textAlign="center";c.font="bold 16px monospace";
      for(let i=0;i<n;i++){
        const y=i*row;
        c.fillStyle="#122d41";c.fillRect(0,y,120,row);
        for(let j=0;j<9;j++){
          const u=j%3*40,v=y+Math.floor(j/3)*15;
          c.fillStyle=tones[(j*3+Math.floor(j/3)*3)%4];c.fillRect(u+1,v+2,38,14);
          c.fillStyle="#c5f5ff";c.fillRect(u+1,v+2,38,1);
        }
        for(const u of [13,107]){
          c.fillStyle="#154059";c.fillRect(u-5,y,10,row);
          c.fillStyle="#69b9db";c.fillRect(u-4,y,8,row);
          c.fillStyle="#c5f5ff";c.fillRect(u-3,y,2,row);
          c.fillStyle="#16456a";c.fillRect(u-5,y+19,10,10);
          c.fillStyle="#91d9ee";c.fillRect(u-3,y+21,6,6);
        }
        c.fillStyle="#84badd";c.fillRect(19,y+11,82,26);
        c.fillStyle="#071d30";c.fillRect(21,y+13,78,22);
        c.fillStyle="#ddfbff";c.fillText(String(height-i),60,y+30,68);
      }
      return picture;
    };
    const stamp=(start,size)=>{
      // Only stored blocks count. With six packages the bottom plate
      // sits directly below the last full model, with no strip at all.
      const remaining=size-exposed-2,n=Math.min(limit,remaining);
      node.visible=remaining>=0;
      if(!node.visible)return;
      foot.position.y=-n*tier;
      for(const face of faces)face.visible=n>0;
      const height=start+remaining-1;
      if(!n || height===last && n===count)return;
      last=height;
      if(n!==count)resize(n);
      if(picture)draw();
      surface.version++;
    };
    return {node,stamp,get painted(){return !!picture || !node.visible || !count;},paint:draw};
  };
  const drawBanks=(hall,lite,rng,times)=>{
    const racks=[],submerged=S.createNode(),mount=socket();
    const {shipment,tier}=BL.pokerIceChain;
    const plateWidth=2.24,base=freeze(slab(0,0,0,plateWidth,plinth,2.42,"#305780",.12,.48),lite);
    const shelves=M.geometry();
    for(const wing of wings){
      const trim=[],root=add(hall,null,wing.x,0,wing.z,wing.yaw);
      bankTitle(root,trim,11.82,wing.title,wing.color);
      add(root,pack(M.merge(...trim)));
    }
    const title=[];
    bankTitle(hall,title,10.25,"CURRENT EPOCH",iceBlue,true);
    add(hall,pack(M.merge(...title)));
    let frame;
    for(const {x,z,yaw,rank,c,s} of bays){
      const root=add(hall,null,x,0,z,yaw),deepRoot=add(submerged,null,x,0,z,yaw);
      add(deepRoot,mount);
      const items=[];
      add(root,base,0,plinth/2,0);
      // The name and the summary are a single inclined instrument. Its
      // upper edge meets the rim without blocking the view into the shaft.
      const panel=painted(1.95,.809,800,332,()=>{rack.shown=true;rack.print?.();}),tilt=.61;
      const plaque=add(root,panel,0,.359,1.493);
      plaque.rotation.x=-tilt;
      if(!frame){
        const trim=[];
        trim.push(M.moved(M.turnedX(slab(0,0,0,2.036,.852,.088,bronze,.032),-tilt),
            0,.359-.052*sin(tilt),1.493-.052*cos(tilt)),
          slab(0,.197,1.301,1.93,.38,.32,iron,.035),
          slab(0,plinth+.021,0,2.14,.042,2.36,"#091b2d",.015,.12));
        // Leave room around the parcel to see the gold bands turn down
        // into the slot. The shadowed ledge occludes the rest of the shaft.
        for(const sign of [-1,1]){
          trim.push(box(sign*.994,collar-recess/2,0,.16,recess,2.36,iron),
            box(0,collar-recess/2,sign*1.13,1.828,recess,.10,iron),
            box(sign*.964,collar+.003,0,.049,.014,2.27,edge,.74),
            box(0,collar+.003,sign*1.13,1.879,.014,.04,bronze,.62),
            box(sign*.912,collar-.047,0,.009,.016,2.16,iceBlue,.65));
        }
        frame=pack(M.merge(...trim));
      }
      add(root,frame);
      // A new epoch rests on a moving base until it fills the opening.
      const piston=racks.length?null:add(root,pack(slab(0,-.035,0,1.79,.07,2.11,iron,.02)),0,collar,0);
      // The receiver keeps the outgoing parcel until it clears the ledge.
      const places=exposed+2,deep=submergedStack(deepRoot,0,0);
      for(let j=0;j<places;j++)items.push(shipment(j>exposed?deepRoot:root,lite));
      const rack={items,piston,deep,plaque,rank,opened:null,surface:panel.imageSurface,start:-1,size:0,duration:null,adjustment:null,shown:false,print:null};
      racks.push(rack);
      for(let j=-1;j<=1;j++){
        const q=j*.86+rng()*.18,h=.48+rng()*1.12;
        tooth(shelves,rng,x+q*c-1.52*s,0,z-q*s-1.52*c,.42,collar+h,.43,.25,3);
      }
    }
    add(hall,layered(shelves,lite));
    const {controls,face,indicate}=station(hall,lite);
    let previous=null,stored=-1,version=-1,lastSchedule=-1;
    const label=chain=>{
      indicate(chain);
      const end=chain.heightAt(chain.archiveStart);
      const moved=previous!==chain.headers || stored!==end;
      if(!moved && version===times.revision)return;
      previous=chain.headers;stored=end;version=times.revision;
      const arrival=chain.heightAt(0),epoch=Math.floor(arrival/period);
      const first=epoch*period,scheduled=times.scheduled(chain,first,end);
      times.rank(epoch);
      for(let i=0;i<racks.length;i++){
        const rack=racks[i],group=times.group(i,epoch),start=group*period;
        const count=group<0?0:countAt(start,end);
        if(moved || rack.start!==start || rack.size!==count){
          rack.deep.stamp(start,count);
          if(rack.piston){
            rack.piston.visible=count<=exposed;
            rack.piston.position.y=collar;
          }
          for(let j=0;j<rack.items.length;j++){
            const item=rack.items[j];
            item.node.visible=j<count;
            if(j>=count)continue;
            item.node.position.y=collar+(Math.min(exposed,count)-.5-j)*tier;
            item.stamp(chain,arrival-(start+count-1-j));
          }
        }
        const duration=times.elapsed(chain,start),adjustment=times.adjustment(chain,start);
        const target=i===0?countAt(start,scheduled):count,estimate=group===epoch;
        const opened=group<0?null:times.lookup(chain,start);
        if(start===rack.start && opened===rack.opened && count===rack.size && target===rack.target && duration===rack.duration &&
          adjustment===rack.adjustment && estimate===rack.estimate)continue;
        rack.start=start;rack.size=count;rack.target=target;rack.duration=duration;rack.adjustment=adjustment;rack.estimate=estimate;
        rack.opened=opened;
        rack.print=()=>rackPlate(rack.surface,group,rack.rank,count,target,duration,adjustment,estimate,opened);
        if(rack.shown)rack.print();
      }
      if(moved || lastSchedule!==scheduled)epochPlate(face.imageSurface,epoch,racks[0],chain.historical);
      lastSchedule=scheduled;
    };
    // One stack a frame on the way down, so the first view of all of them paints none.
    const ready=()=>{
      for(const rack of racks)if(!rack.deep.painted){rack.deep.paint();return;}
    };
    return {racks,label,controls,submerged,ready};
  };
  const directoryBoard=(chain,rack,level,times)=>BL.pokerVaultReader.archive(chain,rack,level,times,
    {period,exposed,countAt,changeInk,changeText,columnTrack,departTime,gripTime});
  // The trolley pays out two matched chains. Link centres stay a fixed
  // pitch from the lower shackles and disappear inside the guide housings.
  const liftingGear=(hoist,lite)=>{
    const steel="#56758b",enamel="#10263a",gold="#ffcd77",anchor=.445;
    const bearing=bearings(lite);
    const trolley=[slab(0,4.785,0,1.49,.22,.81,iron),slab(0,4.87,0,1.61,.067,.87,bronze),
      slab(0,4.715,0,.53,.21,.87,bronze),box(0,4.715,.442,.33,.066,.026,iceBlue,1.08)];
    const drum=[bearing(0,0,0,.176,.086,bronze),bearing(0,0,.048,.135,.033,enamel),
      bearing(0,0,.085,.052,.057,gold)];
    for(let i=0;i<6;i++){
      const a=tau*i/6;
      drum.push(M.beam(.045*cos(a),.045*sin(a),.069,.142*cos(a),.142*sin(a),.069,.023,edge,.79));
    }
    const sheave=pack(M.merge(...drum)),wheels=[];
    const frame=[],jaws=[],locks=[];
    for(const s of [-1,1]){
      const x=s*anchor,z=s*.69;
      trolley.push(slab(x,4.672,0,.42,.241,.79,steel),slab(x,4.553,0,.323,.083,.36,bronze),
        box(x,4.51,0,.21,.017,.205,enamel),slab(x,4.95,0,.218,.348,.83,iron),
        bearing(x,4.991,.435,.092,.066,edge));
      wheels.push(add(hoist,sheave,x,4.702,.439));
      // A longitudinal rail under each shackle carries both crossheads.
      frame.push(slab(x,.49,0,.143,.128,1.416,iron),box(x,.554,0,.049,.017,1.35,edge,.65),
        slab(x,.565,0,.274,.13,.29,bronze),bearing(x,.6,.146,.065,.045,gold),
        M.moved(M.turnedY(M.turnedX(M.torus(.082,.026,edge,.62,12,6),PI/2),.36-PI/2),x,.649,0),
        slab(0,.46,z,1.55,.185,.191,iron),slab(0,.469,z,.58,.235,.24,bronze),
        box(0,.46,s*.816,.46,.136,.018,enamel),
        M.moved(M.turnedZ(box(0,0,0,.093,.093,.024,iceBlue,1),PI/4),0,.46,s*.835));
      locks.push(M.moved(M.turnedZ(box(0,0,0,.095,.095,.018,gold,1.33),PI/4),0,.46,s*.855));
      for(const side of [-1,1]){
        frame.push(box(side*.492,.467,s*.79,.401,.049,.016,steel,.7),
          box(side*.143,.46,s*.831,.092,.024,.014,edge,.78));
        locks.push(box(side*.143,.46,s*.849,.099,.036,.016,gold,1.16));
      }
    }
    add(hoist,pack(M.merge(...trolley)));
    const grip=add(hoist,pack(M.merge(...frame))),locked=add(grip,pack(M.merge(...locks)));
    // Paired shoes slide in the crossheads. Their pads meet the package
    // directly on the two transverse ribbons, clear of the height plates.
    const shoe=[slab(0,.416,0,.111,.096,1.38,steel)];
    for(const s of [-1,1]){
      const z=s*.69;
      shoe.push(slab(-.185,.46,z,.431,.106,.122,steel),
        slab(0,.269,z,.134,.516,.171,bronze,.035,.55),slab(0,.46,z,.219,.246,.235,bronze),
        slab(0,.031,z,.162,.313,.231,iron),slab(-.087,.021,z,.038,.258,.127,enamel,.012),
        box(.081,.025,z,.023,.12,.152,edge,.76),
        bearing(0,.46,s*.819,.092,.044,enamel),bearing(0,.46,s*.856,.057,.038,gold,.81),
        bearing(0,.042,s*.814,.055,.036,edge),box(0,.254,s*.78,.049,.153,.014,gold,.71));
    }
    const jaw=pack(M.merge(...shoe));
    for(const s of [-1,1])jaws.push(add(grip,jaw,0,0,0,s<0?PI:0));
    const links=[],linkPitch=.174,segments=lite?8:12;
    const pair=angle=>{
      const ring=M.torus(.073,.021,"#e8b672",.66,segments,lite?4:6);
      M.turnedX(M.turnedY(ring,PI/segments),PI/2);
      // Straight sides between round ends keep the metal the same gauge.
      for(let i=1;i<ring.verts.length;i+=3)ring.verts[i]+=.035*Math.sign(ring.verts[i]);
      M.turnedY(ring,angle);
      return pack(M.merge(M.moved(M.merge(ring),-anchor,0,0),M.moved(ring,anchor,0,0)));
    };
    const even=pair(.36),odd=pair(.36-PI/2);
    for(let j=0;j*linkPitch<4.73-depthY-.79;j++)links.push(add(grip,j%2?odd:even,0,.79+j*linkPitch));
    return (y,age)=>{
      grip.position.y=y;
      for(let i=0;i<links.length;i++)links[i].visible=y+links[i].position.y<4.73;
      wheels[0].rotation.z=(y-depthY)/.176;wheels[1].rotation.z=-wheels[0].rotation.z;
      const close=smooth((age-gripTime+.22)/.22)-smooth((age-landTime)/.17);
      const gap=.87+.11*(1-close);
      jaws[0].position.x=-gap;jaws[1].position.x=gap;
      locked.visible=age>=gripTime && age<landTime;
    };
  };
  // Two glazed leaves run below the brass side covers. The jaws span
  // 2.15 m when open. Keep the whole 2.28 m clear until the load is above it.
  const hatch=(root,parts)=>{
    const w=hatchHalf,d=hatchDepth,pane=M.geometry(),leaves=[];
    M.face(pane,[[0,-d],[0,d],[w,d],[w,-d]].map(([x,z])=>ice(pane,x,top,z)),
      rgb("#a7ced9"),{emissive:.47});
    pane.glassOpacity=.15;pane.glassGrazing=.36;pane.castShadow=false;
    const bars=[box(.018,top,0,.036,.046,2*d-.096,bronze,.57),
      box(.024,top+.026,0,.012,.007,2*d-.106,"#95ecfc",.87)];
    for(const end of [-1,1]){
      bars.push(box(w/2,top,end*(d-.023),w,.047,.046,edge,.64));
      for(const side of [-1,1])bars.push(M.beam(.08,top+.005,end*.85,.29,top+.005,end*.85+.11*side,.027,lamp,.85));
    }
    const rim=pack(M.merge(...bars));
    for(const side of [-1,1]){
      const leaf=add(root,pane,pickX,0,pickZ,side<0?PI:0);
      add(leaf,rim);leaves.push(leaf);
      const x=pickX+side*(w*1.5+.03);
      parts.push(slab(x,.083,pickZ,w+.06,.068,2*d,iron,.027),
        slab(x,.119,pickZ,w-.046,.022,2*d-.096,bronze,.009),
        slab(x,.13,pickZ,w-.12,.016,2*d-.18,"#1c4051",.007),
        box(pickX+side*(w+.106),.142,pickZ,.035,.01,2*d-.29,"#93e5f5",.91));
      for(const end of [-1,1]){
        parts.push(box(x,.142,pickZ+end*.92,.67,.012,.032,edge,.68));
        for(const s of [-1,1])parts.push(slab(x+s*.36,.145,pickZ+end*.79,.066,.024,.066,edge,.01));
      }
      // Recessed vents either side of a brass lift insignia. The lower
      // slot stays clear for the moving pane and its raised centre seam.
      parts.push(slab(x+side*.52,.026,pickZ,.13,.12,2*d-.09,iron,.025),
        box(x+side*.448,.142,pickZ,.022,.01,1.68,bronze,.63));
      for(const end of [-1,1]){
        parts.push(slab(x,.145,pickZ+end*.589,.623,.018,.365,"#071929",.007));
        for(let i=-1;i<=1;i++)parts.push(slab(x,.158,pickZ+end*.589+i*.103,.531,.035,.048,bronze,.013,.59));
      }
      for(const [size,y,color] of [[.476,.146,edge],[.412,.159,iron]])
        parts.push(M.moved(M.turnedY(box(0,0,0,size,.02,size,color,.64),PI/4),x,y,pickZ));
      for(const s of [-1,1])for(const dz of [-.061,.061])
        parts.push(M.beam(x,.181,pickZ+dz-.047,x+s*.118,.181,pickZ+dz+.034,.035,iceBlue,.93));
    }
    return y=>{
      // The same height drives both strokes, including when a replay is interrupted.
      const travel=(w+.022)*smooth((3.26-y)/2.56);
      leaves[0].position.x=pickX-travel;leaves[1].position.x=pickX+travel;
      return travel>0;
    };
  };
  // One bed from the edge of the heap to the lift. Each drum has a dark
  // axle, brass end collars and two wear strips under the parcel straps.
  const conveyor=(rail,lite,deck)=>{
    const parts=[],shoes=[],bay=pitch/8,span=(slots+1)*pitch,mid=(pressZ+pickZ)/2;
    const profile=[[.052,-.89],[.052,-.817],[.095,-.797],[.095,-.747],[.087,-.734],
      [.087,-.64],[.095,-.636],[.095,-.54],[.087,-.536],[.087,.536],
      [.095,.54],[.095,.636],[.087,.64],[.087,.734],[.095,.747],[.095,.797],[.052,.817],[.052,.89]];
    const colors=["#263444",bronze,edge,bronze,"#2d4860","#293442","#6293a8","#263d52","#38576e"];
    const color=t=>{
      const band=Math.round(t*(profile.length-1));
      return colors[Math.min(band,profile.length-2-band)];
    };
    for(let j=0;j<slots*8;j++){
      const z=pressZ-pitch/2-bay*(j+.5);
      const drum=M.lathe({segments:lite?6:10,profile,color,emissive:.45});
      parts.push(M.moved(M.turnedZ(drum,PI/2),pickX,deck-.095,z));
    }
    for(const side of [-1,1]){
      const x=pickX+side*.94;
      parts.push(slab(x,deck-.05,mid,.18,.28,span,bronze,.026,.49),
        slab(x,deck+.088,mid,.14,.036,span-.04,"#142c42",.014),
        box(x-side*.074,deck+.091,mid,.015,.015,span-.07,edge,.78));
      for(let j=0;j<=slots;j++){
        const z=pressZ-j*pitch;
        for(const end of [-1,1]){
          parts.push(box(x,deck+.108,z+end*.47,.039,.012,.52,iceBlue,.92),
            slab(x,deck+.116,z+end*.828,.106,.027,.077,edge,.011,.74));
        }
        for(const dz of [-.065,.065])for(const s of [-1,1])
          parts.push(M.beam(x,deck+.118,z+dz-.038,x+s*.051,deck+.118,z+dz+.023,.026,trackGold,.95));
      }
      shoes.push(slab(x,deck+.16,0,.156,.058,1.47,bronze,.025,.61),
        slab(x,deck+.188,0,.12,.023,1.31,"#342538",.01));
      for(const end of [-1,1]){
        shoes.push(slab(x,deck+.201,end*.414,.065,.018,.425,trackGold,.007,1.1),
          slab(x-side*.122,deck+.152,end*.58,.14,.095,.185,edge,.028,.76));
      }
    }
    parts.push(slab(pickX,deck+.015,pickZ-pitch/2-.06,1.99,.202,.105,iron,.031));
    for(const side of [-1,1])parts.push(slab(pickX+side*.588,deck+.049,pickZ-pitch/2-.01,.265,.139,.06,bronze,.019));
    const bed=add(rail,pack(M.merge(...parts)));
    const carriage=add(rail,pack(M.merge(...shoes)));
    bed.trackFrame=carriage.trackFrame=true;
    return (parcel,age)=>{
      // The shoes ride with the load, then retract into the guides before
      // the empty carriage returns. A blocked hatch also holds the shoes.
      carriage.visible=age>departTime-.49 && age<gripTime+.42;
      if(carriage.visible){
        carriage.position.z=age<gripTime?parcel.position.z:pickZ;
        const raised=smooth((age-departTime+.49)/.49)-smooth((age-gripTime)/.42);
        carriage.position.y=-.15*(1-raised);
      }
    };
  };
  const crane=(root,lite,rack)=>{
    const parts=[],hoist=add(root,null,pickX,0,pickZ);
    const slide=hatch(root,parts);
    const z=pickZ,braces=Math.ceil(2*mastX/1.06);
    parts.push(slab(0,5.15,z,2*mastX+.78,.46,.56,wood),slab(0,4.88,z,2*mastX+.81,.14,.66,bronze));
    for(let j=0;j<15;j++)parts.push(box(0,4.97+j*.025,z+.282,2*mastX+.68,.012,.007,j%2?"#85562e":"#563321"));
    for(let j=0;j<=braces;j++)parts.push(slab(-mastX+j*2*mastX/braces,5.14,z,.2,.61,.68,bronze));
    for(const side of [-1,1]){
      const x=side*mastX;
      parts.push(slab(x,.21,z,1.64,.42,1.92,iron),slab(x,2.63,z,.72,4.94,.85,wood),
        M.beam(x,3.24,z,x-side*1.23,5.07,z,.29,wood,.42),
        M.beam(x,3.42,z,x,3.42,z+1.54,.36,iron,.4));
      for(const y of [.39,.59,2.63,4.94])parts.push(slab(x,y,z,1.07,.16,1.08,bronze));
      for(const s of [-1,1])parts.push(M.beam(side*5.06,5.28,z+s*.18,side*5.06,8.1,z+s*.18,.126,iron,.45));
    }
    const wheel=[];
    for(const [r,w,c] of [[1.32,.155,bronze],[1.17,.052,edge],[.36,.14,bronze]])
      wheel.push(M.turnedX(M.torus(r,w,c,.51,36,8),PI/2));
    for(let i=0;i<10;i++){
      const a=tau*i/10;
      wheel.push(M.beam(0,0,0,cos(a)*1.26,sin(a)*1.26,0,.115,bronze,.49),
        slab(cos(a)*1.32,sin(a)*1.32,.147,.109,.109,.056,edge));
    }
    for(let i=0;i<40;i++){
      const a=i*tau/40;
      wheel.push(M.moved(M.turnedZ(box(0,0,0,.12,.14,.24,wood),a),-sin(a)*1.475,cos(a)*1.475,0));
    }
    wheel.push(M.turnedX(M.lathe({segments:10,profile:[[.26,-.27],[.26,.29],[.21,.34],[0,.34]],color:edge,emissive:.44}),PI/2));
    const drum=pack(M.merge(...wheel));
    const fly=add(root,drum,-mastX,3.42,z+1.4),idler=add(root,drum,mastX,3.42,z+1.4);
    const wheelScale=.74;
    for(const n of [fly,idler])n.scale.x=n.scale.y=n.scale.z=wheelScale;
    const grip=liftingGear(hoist,lite);
    add(root,pack(M.merge(...parts)));
    // The mined parcel stays attached to the jaws. Exchange it
    // for the identical rack instance only on the frame of contact.
    const step=BL.pokerIceChain.tier;
    let beat=0,cycle=0;
    const advance=(chain,audio,fx,shards)=>{
      const age=chain.deliveryTime;
      if(age===Infinity && advance.deliveryTime===Infinity)return;
      if(cycle!==chain.cycle){cycle=chain.cycle;beat=0;}
      advance.deliveryTime=age;
      const rise=smooth((age-gripTime)/1.6),shift=smooth((age-shiftTime)/(placeTime-shiftTime));
      const land=smooth((age-placeTime)/(landTime-placeTime)),release=smooth((age-landTime-.17)/.46);
      // At half a tier of travel the top ribbon clears the open pads.
      const sink=landTime+.72,clear=sink+1.14/2,reset=smooth((age-clear)/(resetTime-clear));
      const level=chain.heightAt(0)%columnSize;
      const high=3.65,drop=collar+step*(.5+Math.min(exposed,level));
      // Release the jaws before advancing the whole shaft and its foot.
      if(age>=landTime && level>=exposed){
        const feed=smooth((age-sink)/1.14),travel=step*feed;
        rack.deep.node.position.y=collar-step-travel;
        rack.piston.visible=level===exposed && travel<recess;
        rack.piston.position.y=collar-travel;
        for(let i=0;i<rack.items.length;i++)rack.items[i].node.position.y=drop-step*i-travel;
      }
      const k=smooth((age-lowerTime)/.85);
      hoist.position.x=pickX+(dockX-pickX)*(shift-reset);
      const y=high-(high-depthY)*(k-rise)-(high-drop)*(land-release);
      grip(y,age);
      advance.open=slide(age<shiftTime?y:high) || age>lowerTime && age<gripTime;
      idler.rotation.z=fly.rotation.z=(high-y)/(1.32*wheelScale)-(shift-reset)*PI;
      if(age>=gripTime && age<landTime){
        const target=chain.parcel.node.position;
        target.x=hoist.position.x;target.y=y;
      }
      if(age<resetTime){
        const phase=age<lowerTime?0:age<gripTime?1:age<shiftTime?2:age<landTime?3:4;
        if(phase>beat){
          beat=phase;if(phase===1)audio.cue("snap",hoist.position.x,z);
          if(phase===4){audio.cue("wood",hoist.position.x,z);audio.cue("seal",dockX,z);fx.burst(dockX,drop+.31,z,7,shards(),.52);}
        }
      }
    };
    return advance;
  };
  // A pair of miner's lamps. Share the casting, glass and wick between
  // them. Only the flame moves, leaving the light on the ice steady.
  const lanterns=(root,lite,rng)=>{
    const metal=[],icework=M.geometry(),flames=[];
    const turned=(profile,colors,e=.54,segments=8)=>M.lathe({profile,segments,emissive:e,
      color:t=>colors[Math.round(t*(profile.length-1))]});
    const enamel="#122638",pale="#ffe498";
    const foot=turned([[.51,-.08],[.49,.12],[.41,.36],[.37,.44],[0,.44]],
      ["#255382","#427da2","#8ac5e3","#86d8ee"]);
    metal.push(turned([[0,.415],[.38,.415],[.38,.46],[.347,.49],[.31,.5],[.33,.58],[.36,.605],[.36,.64],[.3,.665],[0,.665]],
      [iron,enamel,bronze,edge,enamel,bronze,edge,lamp,bronze]),
      turned([[0,.65],[.162,.65],[.155,.71],[.085,.744],[.08,.782],[.052,.79],[0,.79]],
        [iron,iron,edge,bronze,enamel,lamp]),
      turned([[0,1.25],[.336,1.25],[.373,1.29],[.373,1.322],[.32,1.342],[.18,1.456],[.166,1.49],
        [.166,1.565],[.212,1.58],[.21,1.616],[.125,1.658],[0,1.658]],
        [bronze,edge,bronze,edge,iron,bronze,enamel,bronze,edge,iron,bronze]),
      M.moved(M.turnedX(M.torus(.135,.023,edge,.58,18,6),PI/2),0,1.784,0));
    for(let i=0;i<8;i++){
      const a=tau*i/8;
      metal.push(M.turnedY(box(0,1.526,.159,.071,.047,.021,lamp,1.04),a),
        M.turnedY(M.beam(0,1.334,.314,0,1.453,.178,.019,edge,.62),a),
        M.turnedY(M.moved(M.turnedZ(box(0,0,0,.062,.062,.028,"#83edff",1.05),PI/4),0,.543,.324),a));
    }
    for(let j=0;j<6;j++){
      const a=j*tau/6,x=.286*cos(a),z=.286*sin(a);
      metal.push(M.beam(x,.64,z,x,1.264,z,.038,bronze,.43));
      for(const y of [.69,1.222])metal.push(box(x,y,z,.058,.064,.058,edge,.76));
    }
    const frame=pack(M.merge(...metal));
    const chimney=turned([[.24,.655],[.269,.76],[.254,1.166],[.217,1.26]],
      ["#ffad47","#ffd991","#ffb744"],.81,12);
    chimney.glassOpacity=.24;chimney.glassGrazing=.51;chimney.castShadow=false;
    const fire=turned([[.041,0],[.094,.065],[.109,.152],[.071,.23],[.043,.32],[0,.426]],
      ["#ff811c","#ffe378","#fffcd5","#fff397","#ff9a26"],1.68);
    for(let i=0;i<fire.verts.length;i+=3){
      const h=fire.verts[i+1];
      fire.verts[i]+=.057*sin(h*14)*h*2.4;
    }
    fire.castShadow=false;
    const glow=painted(1.56,1.56,128,128,c=>{
      bloom(c,64,64,63,"#ff992855");bloom(c,64,64,34,"#ffac24b0");
    },"add");
    const spill=painted(3.9,3.9,192,192,c=>{
      bloom(c,96,96,95,"#ff9c336d");bloom(c,96,96,58,"#ffcb6b59");
    },"add");
    for(const side of [-1,1]){
      const x=side*lampX,z=lampZ;
      const plinth=M.moved(M.merge(foot),x,0,z);
      add(root,layered(plinth,lite));
      for(let j=0;j<8;j++){
        const a=j*tau/8;
        tooth(icework,rng,x+.42*cos(a),-.06,z+.4*sin(a),.15,.16+.34*rng(),.16,.08*cos(a),3+j%3);
      }
      add(root,frame,x,0,z);add(root,chimney,x,0,z);
      flames.push(add(root,fire,x,.782,z,side*.48));
      add(root,glow,x,.97,z);
      add(root,glow,x,.97,z,PI/2);
      add(root,spill,x,.062,z).rotation.x=-PI/2;
    }
    add(root,layered(icework,lite));
    return (time,calm)=>{
      for(let i=0;i<flames.length;i++){
        const f=flames[i],t=time*4.3+i*2.7;
        f.scale.y=calm?1:1+.045*sin(t)+.025*sin(2.3*t);
        f.rotation.z=calm?0:.075*sin(t*.72);
      }
    };
  };
  // Keep the side aisles clear around the two sloped control trays.
  const desk={x:0,z:0,hx:1.21,hz:.89},deskCos=cos(consoleYaw),deskSin=sin(consoleYaw);
  // Test both the walk segment and the inspection point in shelf space.
  const crossesBank=(ax,az,bx,bz,r)=>{
    const dx=ax-consoleX,dz=az-consoleZ,ex=bx-consoleX,ez=bz-consoleZ;
    if(BL.pokerModels.crosses(dx*deskCos-dz*deskSin,dx*deskSin+dz*deskCos,
      ex*deskCos-ez*deskSin,ex*deskSin+ez*deskCos,r,desk))return true;
    for(let i=0;i<bays.length;i++){
      const b=bays[i],u=ax-b.x,v=az-b.z,x=bx-b.x,z=bz-b.z;
      if(BL.pokerModels.crosses(u*b.c-v*b.s,u*b.s+v*b.c,x*b.c-z*b.s,x*b.s+z*b.c,r,footprint))return true;
    }
    return false;
  };
  const solids=rect=>{
    for(const side of [-1,1]){
      rect(side*mastX,pickZ,1.64,1.92);
      rect(side*lampX,lampZ,.78,.78);
    }
    rect(0,originZ,6.4,5.72);
  };
  const lights=new Float32Array([
    0,1.42,originZ+4.35,8,1.72,.79,.2,0, 0,4,originZ+2,7,1.5,.74,.32,0,
    -lampX,1.02,lampZ,3.35,1.9,.88,.25,0, lampX,1.02,lampZ,3.35,1.9,.88,.25,0,
    dockX-1.2,3.8,pickZ+2.8,7,1.42,.84,.39,0, 1,1.7,-61,10,.17,.72,1.26,0,
    -11.6,3,-62.9,8,.54,1.06,1.52,0, 11.6,3,-62.9,8,.54,1.06,1.52,0,
    -12,3,-46.3,8,.33,.94,1.68,0, 12,3,-46.3,8,.33,.94,1.68,0,
    consoleX+1.2,3,-43,7,1.42,.89,.32,0, 0,3,-39,8,.46,.84,1.4,0,
    -22,3,-55,12,.39,.93,1.54,0, -30,3,-61,10,.5,.95,1.7,0,
    16,4,-60,8,.4,.96,1.42,0,-16,2,-68,8,.28,.85,1.46,0
  ]);
  const sky=[.24,.37,.56],ground=[.19,.31,.48],fog=[.038,.102,.205];
  const light=o=>{
    o.sky=sky;o.ground=ground;o.ambientFloor=.29;o.directStrength=.23;
    o.lights=lights;o.lightCount=lights.length/8;o.bloomStrength=.48;
    if(o.fog){o.fog=fog;o.fogNear=11;o.fogFar=79;}
  };
  const near=(x,z)=>{
    if(abs(x)<4.9 && abs(z-originZ)<5.1)return "genesis";
    if(Math.hypot(x-pickX,z-pickZ)<2.55 || Math.hypot(x-consoleX,z-consoleZ)<2.07)return "replay";
    let nearest="",best=Infinity;
    for(let i=0;i<bays.length;i++){
      const b=bays[i],u=x-b.x,v=z-b.z,dx=u*b.c-v*b.s,dz=u*b.s+v*b.c;
      const d=dx*dx+dz*dz;
      if(abs(dx)<spacing*.56 && abs(dz)<2.68 && d<best){nearest=bankActions[i];best=d;}
    }
    return nearest;
  };
  function* build(root,lite,slice){
    const rng=BL.math.mulberry32(20090103);
    const collision=BL.solidProps.create();
    const vista=S.createNode(),underside=S.createNode();
    cavern(vista,lite,rng,collision);
    yield* BL.buildTasks.pause(slice);
    const {plaque,seal}=genesis(root,lite,rng,collision);
    floor(root,lite,rng,underside);
    yield* BL.buildTasks.pause(slice);
    const times=archiveTimes(),{racks,label,controls,submerged,ready}=drawBanks(root,lite,rng,times);
    // The gallery shell is a stand-in seen through the vault floor.
    // The numbered stacks themselves also belong to the aquarium view.
    const shell=add(root,null);
    galleryExterior(shell,lite);
    S.addChild(submerged,underside);
    const hoist=crane(root,lite,racks[0]);
    yield* BL.buildTasks.pause(slice);
    const turnMural=mural(vista,lite,collision);
    const illuminate=lanterns(root,lite,rng);
    // A rising Ooga can also meet the signs and the crane crossbar.
    const header=box(0,4.12,-.56,11.82,1.19,.34,iron);
    for(const wing of wings)collision.add(S.createNode({geometry:header,
      position:{x:wing.x,y:0,z:wing.z},rotation:{x:0,y:wing.yaw,z:0}}));
    collision.add(S.createNode({geometry:box(0,5.14,pickZ,mastX*2,.99,1.69,iron)}));
    collision.sync();
    const inspect=BL.pokerVaultInspectors.build(root,wings.filter(wing=>wing.rear),bays);
    let ring=false,next=0;
    const update=(dt,t,calm,chain,audio,fx,shards,eye)=>{
      times.update(chain,root.visible && eye.z< -28);
      label(chain);hoist(chain,audio,fx,shards);
      if(vista.visible)turnMural(t,calm,eye);
      if(!root.visible)return;
      inspect(dt,calm);illuminate(t,calm);
      const d=Math.hypot(eye.x,eye.z-originZ-3.25);
      if(d<5 && !ring){audio.cue("origin",0,originZ+3.25);ring=true;}
      if(d>8)ring=false;
      if(t>next && eye.z< -40){
        next=t+17+11*rng();audio.cue(eye.z< -55?"song":"creak",eye.x+6,eye.z-4);
      }
    };
    return {plaque,seal,racks,ready,submerged,shell,vista,underside,controls,label,update,dispose:times.dispose,
      inspect(chain,action){return directoryBoard(chain,racks[action.rack],action.level||0,times);},
      ceilingAt(x,z,r){
        return Math.min(BL.pokerTreasury.headroom(x,z,r),collision.ceilingAt(x,z,.15,r));
      },
      clear:collision.segmentClear,
      crossesHatch(ax,az,bx,bz,r){
        return hoist.open && BL.pokerModels.crosses(ax,az,bx,bz,r,pickup);
      },
      get deliveryTime(){return hoist.deliveryTime;}};
  }
  BL.pokerGlacier=Object.freeze({build,archiveTimes,layered,viewingPane,paneIce,galleryIce,galleryWalls,galleryRoof,windows,baseWindows,panes,lowerCuts,footY,windowZ,streamHalf,hatchNear,hatchFar,onHatch,route,conveyor,lowerPress,pressZ,slots,columnSize,pitch,depthY,freezeAt,departTime,lowerTime,gripTime,landTime,resetTime,solids,crossesBank,light,near});
})();
