// Shared default Ooga meshes and poses. Load after LifeHash, Body Frame V2 and ooga-sculpt.js.
// The game owns the pose, weapon slots, grip, rifle and sling.
(function(scope){
  "use strict";
  const models=[],poses=new WeakMap(),elbows=new WeakMap();
  // Rigid turns from the club grip into the stock, handguard and pistol grip.
  const stockTurn=[0,Math.SQRT1_2,0,Math.SQRT1_2],guardTurn=[-.5,-.5,-.5,.5],pistolTurn=[-.5,.5,-.5,.5];
  // A sculpt's points, normals and faces are some 160,000 small lists, wanted only while an Ooga is being built.
  // Between builds it is kept as numbers, and `opened` lays out the same lists again.
  const folded=({v,n,faces,...part})=>{
    const mats=[...new Set(faces.map(f=>f[3]))],ids=new Uint16Array(faces.length*4);
    faces.forEach((f,i)=>{for(let k=0;k<3;k++)ids[4*i+k]=f[k];ids[4*i+3]=mats.indexOf(f[3]);});
    return {part,mats,ids,v:Float64Array.from(v.flat()),n:Float64Array.from(n.flat())};
  };
  const opened=({part,mats,ids,v,n})=>{
    const points=list=>Array.from({length:list.length/3},(_,i)=>[list[3*i],list[3*i+1],list[3*i+2]]);
    return {...part,v:points(v),n:points(n),
      faces:Array.from({length:ids.length/4},(_,i)=>[ids[4*i],ids[4*i+1],ids[4*i+2],mats[ids[4*i+3]]])};
  };
  const each=(byName,change)=>Object.fromEntries(Object.entries(byName).map(([key,p])=>[key,change(p)]));
  function sculpt(slim,detail){
    const {parts,...m}=scope.BL.oogaSculpt(slim,detail,false,false), byName=Object.fromEntries(parts.map(p=>[p.name,p]));
    const posed=scope.BL.oogaSculpt(slim,detail,true,true);
    byName.closed=posed.parts.find(p=>p.name==="head");
    byName.club=posed.parts.find(p=>p.name==="club");
    byName.hold=posed.parts.find(p=>p.name===byName.club.parent);
    byName.loose=posed.parts.find(p=>p.name.startsWith("fingers")&&p!==byName.hold);
    return {m,byName};
  }
  function template(slim,detail,{m,byName}){
    const sourceSide=slim?1:-1,colors={};
    for(const [key,c] of Object.entries(m.palette))colors[key]=c.match(/../g).map(x=>parseInt(x,16));
    // Never recolour an existing template in place when another owner or outfit is built.
    const original={...colors};
    function palette(traits){
      if(!traits.stoneIdentity){Object.assign(colors,original);return;}
      const skin=scope.BL.math.hexToRgb(traits.skin),hair=scope.BL.math.hexToRgb(traits.hair);
      const tint=(rgb,r,g,b)=>rgb.map((c,i)=>Math.min(255,Math.round(c*[r,g,b][i])));
      Object.assign(colors,{skin,hair,beard:hair,hide:scope.BL.math.hexToRgb(traits.fur),
        iris:scope.BL.math.hexToRgb(traits.iris),
        sheen:hair.map(c=>Math.min(255,c+24)),warm:tint(skin,1.04,.96,.97),
        crease:tint(skin,.65,.47,.51),lip:tint(skin,.74,.54,.62),
        areola:tint(skin,.83,.69,.76),bodyHair:tint(skin,.61,.51,.54)});
    }
    // A change of stature or colour can reuse all of the triangle indices.
    const topology=new Map();
    function mesh(key,unit,map,mirror=false){
      const p=byName[key],verts=[];
      const pivot=key==="hold"?byName.club.pivot:p.pivot;
      for(let i=0;i<p.v.length;i++){
        const pos=p.v[i],x=pos[0]-pivot[0],y=pos[1]-pivot[1],z=pos[2]-pivot[2];
        if(map){const at=map(x,y,z);verts.push(unit*at[0],unit*at[1],unit*at[2]);}
        else verts.push(unit*x,unit*y,unit*z);
      }
      const id=mirror?key+"-mirror":key;
      let indices=topology.get(id);
      if(!indices){
        indices=p.faces.map(([a,b,c])=>mirror?[a,c,b]:[a,b,c]);
        topology.set(id,indices);
      }
      return {verts,faces:p.faces.map((f,i)=>({i:indices[i],color:colors[f[3]],emissive:0})),lines:[]};
    }
    // Faces and torsos share a mesh with hair, eyes, hide and metal.
    // Supply the sculpt's normals only on skin. The renderer keeps its
    // ordinary face normals where the supplied vector is zero.
    function skinMesh(key,unit,build=0){
      const g=mesh(key,unit),p=byName[key];
      const normals=g.normals=new Float32Array(g.verts.length);
      for(const [a,b,c,mat] of p.faces){
        // Studio culls back faces. Give the mane, beard, highlights and
        // brows and lashes a matching inside on both head expressions.
        if(mat==="hair"||mat==="beard"||mat==="sheen"||mat==="ink"){
          g.faces.push({i:[a,c,b],color:colors[mat],emissive:0});
          continue;
        }
        if(mat!=="skin"&&mat!=="warm"&&mat!=="areola"&&mat!=="crease")continue;
        normals.set(p.n[a],3*a);normals.set(p.n[b],3*b);normals.set(p.n[c],3*c);
      }
      if(build)fitFace(g,unit,build);
      return key==="torso"?g:rigid(g);
    }
    // Project both the club and curled fingers into the SAME handle frame.
    // In OBL the wrist turns the thumb toward the tip, along local +/-X.
    const along=(a,x,y,z)=>x*a[0]+y*a[1]+z*a[2];
    const grip=(x,y,z)=>{const [a,b,c]=byName.club.gripAxes;return [along(a,x,y,z),along(b,x,y,z),along(c,x,y,z)];};
    function hand(side,unit){
      const hold=mesh("hold",unit,(x,y,z)=>{
        const [across,up,front]=grip(x,y,z);
        return [side*up,-front,-sourceSide*across];
      },side!==sourceSide);
      // Undo the portrait's wrist splay before the game rolls the hand inward.
      const yaw=-sourceSide*(.42-.15),c=Math.cos(yaw),s=Math.sin(yaw);
      const loose=mesh("loose",unit,(x,y,z)=>[side*(z*c-x*s),y,sourceSide*(x*c+z*s)],side===sourceSide);
      // Keep the same wrist anchor while the index reaches for the trigger.
      const size=m.scale*(slim?1:1.14)*unit;
      hold.heel=[-side*.12*size,.52*m.scale*unit+.60*size,-.16*size];
      const pair={hold,loose};
      if(side<0){
        const t=scope.BL.oogaSculpt.triggerHand(slim,detail),verts=[];
        for(const [a,b,d] of t.v)verts.push(a*size,-d*size,-b*size);
        pair.trigger={verts,lines:[],heel:hold.heel,roll:t.roll,reach:t.reach/16,drop:t.pitch*m.scale*(slim?1:1.14)/16,
          faces:t.faces.map(([a,b,c])=>({i:[a,c,b],color:colors.skin,emissive:0}))};
      }
      for(const g of Object.values(pair)){
        g.characterPart=g.smooth=true;
        poses.set(rigid(g),pair);
      }
      return side<0?hold:loose;
    }
    return {m,mesh,skinMesh,grip,hand,byName,palette};
  }
  function shape(traits){
    // The two close-up examples keep their original sampling. The cast
    // reuses a lighter surface of the same sculpt across every scene.
    const slim=!!traits.slim,cast=!!traits.stoneIdentity,index=+slim+(cast?2:0);
    const detail=cast?.46:.8,kept=models[index];
    let open=kept?.open.deref();
    if(open)return open;
    if(kept)open=template(slim,detail,{m:kept.m,byName:each(kept.byName,opened)});
    else{
      const made=sculpt(slim,detail);
      models[index]={m:made.m,byName:each(made.byName,folded),open:null};
      open=template(slim,detail,made);
    }
    models[index].open=new WeakRef(open);
    return open;
  }
  function club(k){
    const {mesh,grip}=shape(k.traits);
    return {default:mesh("club",k.u,grip),rest:{x:.36,z:0}};
  }
  // Keep the hide continuous around the waist. Its lining, trim and spots
  // use the same folds, whether the figure is moving or seated.
  const wraps=new WeakMap();
  const smooth=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
  // Work in hip space. The deep point floats below the knee rather than
  // extending the thigh's swing in a straight line to the tip.
  function skirtWeights(w,x,y,z,scale){
    // Measure below the hip in proportion to leg length. Both ties sit
    // at the same height above the hip, so the pinning band stays fixed.
    const depth=-y/scale,d=Math.max(0,.19+depth);
    const reach=scale*Math.min(3.14,Math.max(0,.72+depth))*smooth((1.17-y)/1.24);
    const face=smooth(Math.abs(z)/(1.95*scale)),middle=1-smooth(Math.abs(x)/(1.53*scale));
    const loose=smooth((d-.52)/2.6),fold=loose*(.085+.64*middle);
    w.push(smooth(.5+x/(2.76*scale)),face,reach,loose,Math.sign(z),z*fold,x*loose*.042,
      scale*middle*loose*Math.max(0,d-2.75),middle);
  }
  function shapeSkirt(out,rest,w,u,r,l,lagR,lagL,tuck,curled=false){
    const sr=Math.sin(r),sl=Math.sin(l);
    const trailR=Math.sin(lagR)-sr,trailL=Math.sin(lagL)-sl;
    for(let i=0,j=0;j<w.length;i+=3,j+=9){
      const left=w[j],face=w[j+1],reach=w[j+2],loose=w[j+3],side=w[j+4];
      // Pull the side seam along with its thigh. The far face is free to
      // trail back a little, with the leading thigh supporting the hide.
      const a=sr+loose*.31*trailR,b=sl+loose*.31*trailL;
      const ar=a*(side*a>0?.78:.22),bl=b*(side*b>0?.78:.22);
      const seam=.69*(a+(b-a)*left),edge=(ar+(bl-ar)*left)*(1-.25*w[j+8]);
      // Both thighs turn forward together in a side curl. Let the front
      // rest over both knees while the lining follows the lower fold.
      const sweep=curled?(a+(b-a)*left)*(.8+.19*side*face):seam+(edge-seam)*face;
      out[i]=rest[i]-u*tuck*w[j+6];
      out[i+1]=rest[i+1]+u*(reach*.48*sweep*sweep+tuck*.57*w[j+7]);
      out[i+2]=rest[i+2]+u*(reach*sweep-tuck*w[j+5]);
    }
  }
  // Prints sit on the outer face. The hide and leather underneath stay
  // opaque from both directions, including the seated and moving pieces.
  const lined=mat=>mat==="hide"||mat==="leather"||mat==="rim";
  function wrapPattern(torso,cut,u,pivot,m,indices){
    const verts=[],faces=[],weights=[];
    function vertex(j,inside){
      // Separate indices keep the lining's normals from cancelling the outside.
      const id=inside?~j:j;
      if(indices.has(id))return indices.get(id);
      const index=verts.length/3,v=torso.verts;
      const x=v[j*3],y=v[j*3+1],z=v[j*3+2];
      verts.push(x-pivot.x,y-pivot.y,z-pivot.z);
      skirtWeights(weights,x/u,y/u,z/u,m.hip/7);
      indices.set(id,index);
      return index;
    }
    for(let i=cut.skirt;i<cut.belt;i++){
      const f=torso.faces[i];
      faces.push({...f,i:f.i.map(j=>vertex(j,false))});
      if(i<cut.faces.length&&lined(cut.faces[i][3]))faces.push({...f,i:f.i.map(j=>vertex(j,true)).reverse()});
    }
    // Two unreferenced corners enclose the full stride for the cached bounds.
    verts.push(-5*u,-5*u-pivot.y,-6*u-pivot.z,5*u,2*u-pivot.y,6*u-pivot.z);
    return {faces,slim:m.female,u,rest:Float32Array.from(verts),weights:Float32Array.from(weights)};
  }
  // Keep the front on the lap and turn the back under both thighs.
  // A dress is one loop. The two hides each run from front to back,
  // with a narrow overlap over a continuous lining.
  function seatedSkirt(verts,pattern,pivot,ground,build,cut,indices){
    const {u,rest,slim}=pattern,{panels,cols,lining}=cut.wrap;
    const wide=(slim?(ground?3.97:4.14):(ground?4.55:4.71))+.17*build;
    function foldPanel(hem,rows,side,inside){
      const count=side?33:64;
      for(let col=0;col<count;col++){
        const a=col*Math.PI/32*(side||1),s=Math.sin(a),c=Math.cos(a);
        const front=Math.max(c,0),back=Math.max(-c,0);
        const over=smooth((front-.48)/.36),around=smooth(back/.7);
        const left=smooth(.5+s*1.65),high=ground?(.83+.81*left)*(slim?1:1.14):0;
        const rag=side?cut.pivot[1]+1.57-cut.v[hem+col][1]-3.65:
          .46*Math.cos(16*a)+.26*Math.sin(9*a)+.21*Math.cos(5*a);
        const reach=(slim?2.64:2.88)+.84*front-.64*back+.34*rag+.65*front**8;
        // A broad, nearly flat underside rolls up into the outer seam.
        const arc=Math.sqrt(1-s**(!slim&&c>0?4:6));
        for(let row=0;row<rows;row++){
          const i=3*indices.get(hem+row*count+col),t=(1-row/rows)*(inside?.8:1);
          const x=rest[i]/u,z=(rest[i+2]+pivot.z)/u;
          const roll=smooth((t-.315)/.685);
          const along=z+(reach-z)*(t+(roll-t)*around);
          const taper=slim?0:.10*smooth((along-2)/.9);
          const width=wide-.28*(1-smooth((along+.35)/1.95))-(inside?.12:0)-taper;
          const rise=high*smooth((along+.25)/3);
          const mid=.19+rise;
          // The underside rises sooner under the higher knee. Leave
          // space for the rim and print above the seat at -1.28.
          const bottom=-1.215+(inside?.12:side>0?.035:0);
          const liftFrom=(slim?1.7:2.28)-.85*left;
          const edge=c>0?(slim?1.59:1.81)+.09*build+rise-(inside?.12:0)
            :bottom+rise*smooth((along-liftFrom)/2);
          const h=mid+(edge-mid)*arc;
          const xx=x+(s*width-side*.22*back**6-x)*smooth(t/.55);
          const yy=1.57+(h-1.57)*smooth(t/.64);
          verts[i]+=(xx*u-verts[i])*(1-over);
          verts[i+1]+=(yy*u-pivot.y-verts[i+1])*(1-over);
          verts[i+2]+=(along*u-pivot.z-verts[i+2])*(1-over);
        }
      }
    }
    for(const panel of panels)foldPanel(panel.hem,panel.rows,panel.side,false);
    if(!slim)foldPanel(lining,6,0,true);
    const seam=slim?panels[0].hem+128:lining,end=slim?lining:lining+7*64;
    // Place the print on the folded triangles. Keep each ring of
    // trim centred on its matching hem vertex, including both slits.
    for(const [id,index] of indices){
      const i=3*index;
      if(id<0){
        const k=3*indices.get(~id);
        for(let n=0;n<3;n++)verts[i+n]=verts[k+n];
      }else if(id>=end){
        const j=id-end,w=Math.floor(j/64)/6,k=3*indices.get(seam+j%64);
        verts[i]=verts[k]*w;
        verts[i+1]=verts[k+1]*w+(.18*u-pivot.y)*(1-w);
        verts[i+2]=verts[k+2]*w-pivot.z*(1-w);
      }else if(id<lining){
        const {hem,rows,spots,trim,side,uv}=panels[!slim&&id>=panels[1].hem?1:0];
        if(id<Math.min(spots,trim))continue;
        if(side?id<spots:id>=trim){
          const ring=Math.floor((id-trim)/cols),col=ring-rows;
          const j=hem+(!side?ring%64:col<0?-col*33:col>32?(col-32)*33+32:col);
          const k=3*indices.get(j),edge=cut.v[j],p=cut.v[id];
          verts[i]=verts[k]+(p[0]-edge[0])*u;
          verts[i+1]=verts[k+1]+(p[2]-edge[2])*u;
          verts[i+2]=verts[k+2]-(p[1]-edge[1])*u;
        }else{
          const j=(id-spots)*2,x=uv[j],y=uv[j+1],col=Math.floor(x),row=Math.floor(y);
          const count=side?33:64,a=hem+row*count+col,b=col===63?a-63:a+1;
          const dx=x-col,dy=y-row,across=dx+dy>1;
          const p=3*indices.get(across?b+count:a),q=3*indices.get(b),r=3*indices.get(a+count);
          const w=Math.abs(1-dx-dy),v=Math.min(dx,1-dy);
          for(let n=0;n<3;n++)verts[i+n]=w*verts[p+n]+v*verts[q+n]+(1-w-v)*verts[r+n];
          const angle=x*Math.PI/32*(side||1),lift=.045*u*Math.cos(angle);
          verts[i]+=.045*u*Math.sin(angle);
          verts[i+1]+=lift*smooth(2-2*y/rows);
          verts[i+2]+=lift*smooth(2*y/rows);
        }
      }
    }
  }
  // Fold the whole wrap around the seated thighs at build time. Cutting a front
  // flap out of this curved mesh left the thighs poking through both side seams.
  // Work in sixteenths from the hip, pinned to the tie, with a higher left knee
  // on the ground. Ease the back under the hips just above the seat plane.
  function lapSkin(pattern,pivot,ground,build,cut,indices){
    const broad=build>0;
    const {slim,u,rest,faces}=pattern,verts=rest.slice(0,-6);
    for(let i=0;i<verts.length;i+=3){
      const x=verts[i]/u,y=(verts[i+1]+pivot.y)/u,z=(verts[i+2]+pivot.z)/u;
      const drop=Math.max(0,1.57-y),fold=smooth(drop/1.2),front=smooth((z+.18)/1.65);
      const under=1.57-drop/(1+.19*drop);
      const rise=ground?(.83+.91*smooth(.5+x/2))*(slim?.88:1):0;
      // Let the long point fall into the hollow between the knees.
      const middle=1-smooth(Math.abs(x)/1.6);
      const lap=1.57+fold*(rise+.39+.8*(z-2.22)-(slim?.12:0))-middle*smooth((drop-1.9)/2.25)*1.21;
      // Follow the rounded back of the hip under the belt. Allow width only
      // where the outside of the thigh turns forward past the seat edge.
      const thigh=smooth((z+1.5)/1.8),tuck=smooth((drop-1.45)/2.1);
      // V2 spreads the outer thigh below the waist. Ease just the side
      // seam over it, fading out at the belt, the front panel and the back.
      const side=smooth(1-Math.abs(z-.22)/1.58);
      const ease=slim?(ground?.075:.155):(ground?0:.04);
      // The rounder hip already fills the wrap. Tuck the outer seam
      // against the leg so the additional ease stays clear of the elbow.
      const out=x*(1+fold*((ground?.21:.24)*thigh-.12+side*ease)-tuck*.055);
      const extra=broad?Math.max(0,Math.abs(out)-(slim?3.88:4.25)):0;
      verts[i]=u*(out-Math.sign(out)*extra*.76*fold);
      const crest=slim?smooth((z-.2)/.95)*smooth((2.2-z)/.75)*smooth(drop/.52)*(1-smooth((drop-1.22)/1.18)):0;
      verts[i+1]=(under+(lap-under)*front+crest*(ground?.43:.32))*u-pivot.y;
      verts[i+2]=(z*(1-.31*tuck*(1-thigh))+drop*(ground?.41:.52)*thigh)*u-pivot.z;
    }
    seatedSkirt(verts,pattern,pivot,ground,build,cut,indices);
    return rigid({verts,faces,lines:[],characterPart:true});
  }
  // Weld the shared ring in one indexed skin so the lighting averages
  // across the joint. Keep the forearm node as the hand's moving parent.
  function fitElbow(arm,fore,hand){
    const pattern=elbows.get(fore.geometry);
    if(!pattern)return;
    const upper=arm.geometry,base=upper.verts.length/3;
    const {end,cols}=pattern.seam,first=end-cols;
    const index=i=>i>=first&&i<end?i-first:base+i;
    const compact=scope.BL.compactGeometry,verts=Float64Array.from(upper.verts.concat(pattern.rest));
    // Every clone of a body bends the same faces, so they are welded and packed once. Only the points are its own.
    let weld=pattern.welds.get(upper);
    if(!weld){
      weld=compact.packMoving({faces:upper.faces.concat(fore.geometry.faces.map(f=>({...f,i:f.i.map(index)}))),verts:verts.slice(),lines:[]});
      pattern.welds.set(upper,weld);
    }
    const geo=compact.moving({...upper,faces:weld.faces,verts,dynamic:true,revision:0},weld);
    arm.geometry=geo;
    const size=Math.max(geo.verts.length,poses.get(hand.geometry).loose.verts.length);
    if(size>contact.length)contact=new Float32Array(size);
    fore.geometry=null;
    const weights=new Float32Array(base);
    for(let i=0;i<base;i++)weights[i]=smooth((upper.verts[i*3+1]/pattern.unit+2.95)/4.25);
    fore.studyElbow={pattern,geo,base:base*3,upper:upper.verts,weights,turn:new Float32Array(4),grasp:new Float32Array(4),seated:false,
      x:NaN,z:NaN,dx:0,dy:0,dz:0,top:NaN,span:0,edge:0,yaw:0,bend:0,pitch:0};
    // A scene can bend the elbow after the crew (cards, rides, tools). The welded skin must
    // follow the final joints even on a figure without a crew. The unchanged pose costs two reads.
    fore.beforeWorld=()=>{
      const joint=fore.studyElbow;
      if(joint.x!==fore.rotation.x||joint.z!==fore.rotation.z)flexElbow(fore,hand);
    };
    flexElbow(fore);
  }
  // Keep the deltoid seated on the collar as the rifle turns the arm.
  // Move only the upper skin in the arm's local frame, fading to zero
  // before the shared elbow ring. The shoulder pivot and aim stay fixed.
  function seatShoulder(arm,fore,side){
    const joint=fore.studyElbow,v=joint.geo.verts,rest=joint.upper;
    if(!side){
      if(!joint.seated)return;
      for(let i=0;i<joint.base;i++)v[i]=rest[i];
      joint.seated=false;
      joint.geo.revision++;
      return;
    }
    const q=arm.quaternion,last=joint.turn,u=joint.pattern.unit;
    if(joint.seated&&last[0]===q[0]&&last[1]===q[1]&&last[2]===q[2]&&last[3]===q[3])return;
    joint.seated=true;
    last.set(q);
    const lift=smooth(2*(q[0]*q[0]+q[2]*q[2]));
    foreTurn[0]=-q[0];foreTurn[1]=-q[1];foreTurn[2]=-q[2];foreTurn[3]=q[3];
    scope.BL.math.quat.rotateVec(offset,foreTurn,-side*u*(.41+.33*lift),-u*.055,0);
    const x=offset[0],y=offset[1],z=offset[2];
    scope.BL.math.quat.rotateVec(offset,foreTurn,0,1,0);
    const ux=offset[0],uy=offset[1],uz=offset[2];
    for(let i=0;i<joint.base;i+=3){
      const w=joint.weights[i/3];
      // Ease the upper and lower bulges together as the arm approaches horizontal.
      const squeeze=.16*lift*(ux*rest[i]+uy*rest[i+1]+uz*rest[i+2]);
      v[i]=rest[i]+w*(x-ux*squeeze);
      v[i+1]=rest[i+1]+w*(y-uy*squeeze);
      v[i+2]=rest[i+2]+w*(z-uz*squeeze);
    }
    joint.geo.revision++;
  }
  function flexElbow(fore,hand){
    const joint=fore.studyElbow,x=fore.rotation.x,z=fore.rotation.z;
    const geo=joint.geo,v=geo.verts,p=joint.pattern;
    const heel=hand?.quaternion&&hand.geometry?.heel,rest=heel?p.straight:p.rest;
    let dx=0,dy=0,dz=0;
    if(heel){
      scope.BL.math.quat.rotateVec(offset,hand.quaternion,heel[0],heel[1],heel[2]);
      dx=hand.position.x+offset[0];
      dy=hand.position.y+offset[1];
      dz=hand.position.z+offset[2];
    }
    if(joint.x===x&&joint.z===z&&dx===joint.dx&&dy===joint.dy&&dz===joint.dz)return;
    joint.x=x;joint.z=z;joint.dx=dx;joint.dy=dy;joint.dz=dz;
    // Rotate each cross section perpendicular to the elbow-to-palm axis.
    // Only the distance between rings changes, never their thickness.
    const len=heel?Math.hypot(dx,dy,dz):1;
    const ax=-dx/len,az=-dz/len,k=1/(1-dy/len);
    for(let i=0;i<p.rings.length;i++){
      const ring=p.rings[i],a=x*ring.weight,b=z*ring.weight;
      const cx=Math.cos(a),sx=Math.sin(a),cz=Math.cos(b),sz=Math.sin(b);
      for(let j=ring.first;j<ring.end;j+=3){
        let u=rest[j],h=rest[j+1],d=rest[j+2];
        if(heel){
          const t=ring.weight,along=t*h/p.wrist,tilt=t*(ax*u+az*d);
          u+=dx*along-ax*tilt*k;
          d+=dz*along-az*tilt*k;
          h+=dy*along-h*t-tilt;
        }
        const y=u*sz+h*cz,at=joint.base+j;
        v[at]=fore.position.x+u*cz-h*sz;
        v[at+1]=fore.position.y+y*cx-d*sx;
        v[at+2]=fore.position.z+y*sx+d*cx;
      }
    }
    geo.revision++;
  }
  // Called only when the studio installs a body. Clones share the pattern but
  // each keeps its own vertex buffer and the last motion of each thigh.
  function fitSkirt(p){
    const pattern=wraps.get(p.torso.skins?.moving);
    if(!pattern)return;
    fitElbow(p.armR,p.forearmR,p.fingersR);fitElbow(p.armL,p.forearmL,p.fingersL);
    if(p.loin.studyWrap?.pattern===pattern)return;
    const geo=scope.BL.compactGeometry.moving({verts:pattern.rest.slice(),faces:pattern.cloth.faces,lines:[],characterPart:true,
      dynamic:true,smooth:true,revision:0},pattern.cloth);
    p.loin.studyWrap={pattern,geo,right:0,left:0,tuck:0,resting:restRig(pattern.slim)};
    // Walk-ons (poker, factory) can call poseGait without the crew's cloth
    // pass. Only fit a stride here if the V2 placeholder is still in use.
    p.loin.beforeWorld=()=>{
      if(!p.loin.visible||p.loin.geometry!==p.loin.skins.moving)return;
      const r=-p.legR.rotation.x,l=-p.legL.rotation.x;
      p.loin.geometry=geo;
      p.loin.rotation.x=0;
      shapeSkirt(geo.verts,pattern.rest,pattern.weights,pattern.u,r,l,r,l,0);
      geo.revision++;
    };
  }
  // Wardrobe swaps keep the live nodes. Reset private meshes before fitting
  // the new joints. A painted outfit uses the original knees and hem, so
  // park the V2 children until the sculpted body is worn again.
  function refit(p,target){
    for(const key of ["armR","armL","forearmR","forearmL","fingersR","fingersL","legR","legL","torso"]){
      p[key].geometry=target[key].geometry;
      p[key].skins=target[key].skins;
    }
    p.forearmR.beforeWorld=p.forearmL.beforeWorld=p.loin.beforeWorld=null;
    p.forearmR.studyElbow=p.forearmL.studyElbow=p.loin.studyWrap=null;
    for(const key of ["loin","fringeL","fringeR","fringeBack"]){
      p[key].visible=false;
      if(target[key]){
        p[key].geometry=target[key].geometry;
        p[key].skins=target[key].skins;
      }
    }
    for(const s of ["R","L"]){
      const key="shin"+s,leg=p["leg"+s],shin=p[key]||leg.parkedShin;
      scope.BL.bodyFrameV2.setStrideLift(leg,0);
      shin.visible=false;
      for(const node of p["knee"+s])node.visible=false;
      if(!target[key]){
        leg.parkedShin=shin;
        p[key]=null;
      }else{
        p[key]=shin;
        shin.skins=target[key].skins;
        for(const node of p["knee"+s])node.skins=target["knee"+s][0].skins;
        for(const part of ["foot"+s,"toes"+s])p[part].geometry=target[part].geometry;
      }
    }
    if(target.shinR)fitSkirt(p);
  }
  function drape(cave,dt){
    const p=cave.parts,cloth=p.loin.studyWrap;
    if(!cloth)return;
    const travel=cave.bedTravel;
    const lying=(travel.mode==="rest"||travel.mode==="lie"||cave.camp.seat?.lying);
    // A seated knee can be articulated too. Keep the fitted lap and its lining.
    if(!lying&&p.loin.visible&&(p.loin.geometry===p.loin.skins.seated||p.loin.geometry===p.loin.skins.ground)){
      cloth.left=cloth.right=cloth.tuck=0;
      return;
    }
    const curled=lying&&p.shinR.visible&&cloth.resting.pose!==null;
    const walking=p.shinR.visible&&!lying;
    const r=walking||curled?-p.legR.rotation.x:0,l=walking||curled?-p.legL.rotation.x:0;
    // Contact pushes the fabric immediately. Let the loose hem settle a little
    // later as the thigh retreats, including the last step before stopping.
    const follow=lying?1:1-Math.exp(-17*dt);
    const tuck=lying?(travel.mode==="lie"?smooth(travel.phase):1):0;
    const settled=cloth.tuck===1&&tuck===1&&cloth.left===l&&cloth.right===r;
    cloth.right+=(r-cloth.right)*follow;
    cloth.left+=(l-cloth.left)*follow;
    cloth.tuck=tuck;
    if(!walking&&!curled&&Math.abs(cloth.left)+Math.abs(cloth.right)<.003)cloth.left=cloth.right=0;
    if(!walking&&!lying&&cloth.left===0&&cloth.right===0){
      p.torso.geometry=p.torso.skins.rest;
      p.loin.visible=false;
      return;
    }
    const geo=cloth.geo,out=geo.verts,rest=cloth.pattern.rest,w=cloth.pattern.weights;
    p.torso.geometry=cloth.pattern.upper;
    p.loin.visible=true;
    p.loin.geometry=geo;
    p.loin.rotation.x=0;
    if(settled)return;
    shapeSkirt(out,rest,w,cloth.pattern.u,r,l,cloth.right,cloth.left,tuck,curled);
    geo.revision++;
  }
  // Fit the pillow to the head, allowing hair to overlap the bedding.
  // Fit the four poses once, in the same local units as the shoulder sockets.
  function sideLeg(slim,side,low){
    // Hip flexion, inward turn, lean, knee bend and ankle pitch.
    return low?[.32,0,-side*.043,.69,-.12]:
      [.51,side*(slim?.36:.38),side*(slim?.104:.114),.99,-.18];
  }
  function restRig(slim){
    const q=scope.BL.math.quat,tilt=q.create(),half=Math.PI/2;
    const rig={pose:null,from:new Float64Array(30),state:new Float64Array(30),offset:new Float64Array(3)};
    for(const pose of ["back","left","right","stomach"]){
      const side=pose==="left"?1:pose==="right"?-1:0,prone=pose==="stomach";
      const rot=q.create(),v=new Float64Array(30);
      q.fromEuler(rot,side?0:prone?half:-half,side?side*half:prone?Math.PI:0,-side*half);
      const pitch=side?.062:prone?.018:.058;
      q.fromEuler(tilt,pitch,0,0);
      q.multiply(rot,tilt,rot);
      // Face down, support the brow and cheeks so the nose sinks into the pillow.
      const h=side?(slim?3.29:3.82):prone?(slim?2.99:3.18):(slim?1.93:2.32);
      const radius=prone?(slim?1.88:2.18):side?(slim?2.73:3.06):(slim?2.55:2.86);
      const contact=h+11.7*Math.sin(pitch)-1.44-radius;
      v[0]=h;v[1]=side*contact;v[2]=side?0:prone?contact:-contact;
      v[3]=prone?0:side?-.09*side:.1;
      v[11]=prone&&!slim?.34:0;
      for(const s of [-1,1]){
        const i=s<0?4:12,low=s===side;
        // Shoulder X/Z, pitch, splay, elbow bend, forearm sweep and palm twist.
        const x=slim?4.02:5.02;
        if(side){
          // Draw the top knee forward a little farther, then fold its
          // calf back to meet the lower one. Mirror when rolling over.
          v.set(sideLeg(slim,side,low),s<0?20:25);
          // Bring the lower shoulder forward on the sheet. Let the upper
          // elbow drop toward the ribs and the wrist rest across the waist.
          if(low)v.set([s*(slim?2.8:3.28),1.96,-1.37,-s*.018,-.89,s*.08,-s*1.53],i);
          else v.set([s*x,slim?.43:.58,-.74,-s*(slim?.14:.17),slim?.11:.07,-s*1.08,-s*1.35],i);
        }else if(prone){
          // Mirror the wrist roll and account for the relaxed hand's .15 radian splay.
          v.set([s*x,.61,-.31,s*.39,.12,-s*.34,-s*(Math.PI-.15)],i);
        }else{
          v.set([s*x,-.17,.14,s*.23,-.13,-s*.17,Math.PI],i);
        }
      }
      rig[pose]={rot,v};
    }
    return rig;
  }
  function restArm(arm,fore,hand,v,i,u){
    arm.quaternion=null;
    arm.position.x=v[i]*u;arm.position.z=v[i+1]*u;
    arm.rotation.x=v[i+2];arm.rotation.y=0;arm.rotation.z=v[i+3];
    fore.rotation.x=v[i+4];fore.rotation.z=v[i+5];
    scope.BL.math.quat.fromEuler(hand.quaternion,0,v[i+6],0);
  }
  function restLeg(leg,knee,shin,foot,toes,v,i){
    const bend=v[i+3],bent=bend>1e-6;
    leg.rotation.x=-v[i];leg.rotation.y=v[i+1];leg.rotation.z=v[i+2];
    leg.geometry=bent?leg.skins.thigh:leg.skins.stand;
    shin.visible=bent;
    shin.geometry=shin.skins.calf;
    shin.rotation.x=bend;
    foot.rotation.x=v[i+4];
    // Leave the upper toes just above the lower foot as the knees settle.
    foot.rotation.y=-1.18*v[i+1];
    toes.rotation.x=0;
    // Close the V2 knee with the same three chords as the walking rig.
    const half=bend/(2*knee.length),h=Math.sin(half),d=Math.cos(half);
    for(let j=0;j<knee.length;j++){
      const strip=knee[j];
      strip.visible=bent;
      if(!bent)continue;
      strip.geometry=strip.skins.band;
      strip.rotation.x=(2*j+1)*half;
      strip.scale.y=h;strip.scale.z=d;
    }
  }
  function restPose(cave){
    const p=cave.parts,cloth=p.loin.studyWrap;
    if(!cloth)return;
    const t=cave.bedTravel,rig=cloth.resting,u=cloth.pattern.u,q=scope.BL.math.quat;
    if(t.mode!=="rest"&&t.mode!=="lie"){
      if(rig.pose){
        rig.pose=null;
        p.legR.rotation.y=p.legL.rotation.y=0;
        p.footR.rotation.y=p.footL.rotation.y=0;
        p.armL.position.z=p.armR.position.z=0;
        p.forearmL.rotation.z=p.forearmR.rotation.z=0;
      }
      const seat=cave.camp.seat;
      if(seat?.lying&&!seat.exit&&!seat.fall){
        const k=seat.entry?smooth(seat.entry.time/.9):1;
        p.armL.rotation.z=.12*k;p.armR.rotation.z=-.12*k;
        p.armL.rotation.x=p.armR.rotation.x=.11*k;
        p.forearmL.rotation.x=p.forearmR.rotation.x=-.14;
        q.fromEuler(p.fingersR.quaternion,0,Math.PI,0);
        q.fromEuler(p.fingersL.quaternion,0,Math.PI,0);
        flexElbow(p.forearmR);flexElbow(p.forearmL);
      }
      return;
    }
    // Outdoor bedrolls and remote presentations have no fitted pillow.
    const bed=cave.bedroll;
    if(!bed?.sleep||bed.outdoor)return;
    const target=rig[t.pose],v=rig.state,root=cave.root;
    const k=smooth(t.mode==="lie"?t.phase:t.roll);
    if(rig.pose!==t.pose){
      if(rig.pose)rig.from.set(v);
      else{
        rig.from.fill(0);
        rig.from[2]=cave.sleepParts.headZ/u;
        rig.from[4]=cave.sleepParts.armRX/u;rig.from[12]=cave.sleepParts.armLX/u;
        rig.from[8]=rig.from[16]=-.28;
      }
      rig.pose=t.pose;
    }
    for(let i=0;i<v.length;i++)v[i]=rig.from[i]+(target.v[i]-rig.from[i])*k;
    // Keep the native approach and roll timing. At rest hair may sink into
    // the sheet without the standard full-hair bounds lifting the shoulders.
    const pos=root.position;
    q.copy(cave.sleepRotation,cave.sleepFromRotation);
    const yaw=bed.node.rotation.y;
    q.fromEuler(foreTurn,0,yaw,0);
    q.multiply(foreTurn,foreTurn,target.rot);
    q.slerpTo(cave.sleepRotation,foreTurn,k);
    root.quaternion=cave.sleepRotation;
    const y=bed.y+bed.sleep.surface+target.v[0]*u;
    pos.y=t.fromY+(y-t.fromY)*k+(t.mode==="rest"?.085:.12)*Math.sin(Math.PI*k);
    const along=bed.sleep.pillowZ+cave.sleepParts.headY+3.05*u;
    pos.x=t.fromX+(bed.x+Math.sin(yaw)*along-t.fromX)*k;
    pos.z=t.fromZ+(bed.z+Math.cos(yaw)*along-t.fromZ)*k;
    const head=p.head;
    head.position.x=v[1]*u;head.position.y=cave.sleepParts.headY+v[11]*u;head.position.z=v[2]*u;
    head.rotation.y=v[3];
    restArm(p.armR,p.forearmR,p.fingersR,v,4,u);
    restArm(p.armL,p.forearmL,p.fingersL,v,12,u);
    flexElbow(p.forearmR);flexElbow(p.forearmL);
    restLeg(p.legR,p.kneeR,p.shinR,p.footR,p.toesR,v,20);
    restLeg(p.legL,p.kneeL,p.shinL,p.footL,p.toesL,v,25);
    q.rotateVec(rig.offset,cave.sleepRotation,head.position.x,head.position.y+3.5*u,head.position.z);
    cave.sleepHead.x=pos.x+rig.offset[0];cave.sleepHead.y=pos.y+rig.offset[1];cave.sleepHead.z=pos.z+rig.offset[2];
  }
  // At the pad floor the orbit loses its vertical reach. Keep the eye
  // outside the feet until there is room to look up from underneath.
  function clearFeet(cave,pilot,camera){
    if(!cave.parts.loin?.studyWrap||pilot.view!=="orbit"||pilot.closeMix>0)return;
    const p=camera.position,root=cave.root.position,h=cave.traits.height;
    if(p.y>=root.y||cave.camp.seat||cave.bedTravel.mode)return;
    const gap=root.y-cave.baseY-p.y-camera.near;
    const radius=1.35*h*(1-smooth(gap/(.38*h)));
    const dx=p.x-root.x,dz=p.z-root.z;
    if(dx*dx+dz*dz>=radius*radius)return;
    p.x=root.x+Math.sin(pilot.orbit.yaw)*radius;
    p.z=root.z+Math.cos(pilot.orbit.yaw)*radius;
  }
  const foreTurn=new Float32Array(4),offset=new Float64Array(3);
  // Leave OBL's rifle, shoulders and bent elbows where poseEquipment put them.
  // Express the centre of each wooden section in the forearm's own frame.
  function wrapRifle(cave,arm,fore,hand,turn,y,z){
    const q=scope.BL.math.quat,gun=cave.parts.gun,size=cave.traits.height*gun.scale.x;
    q.rotateVec(offset,gun.quaternion,0,y*size,z*size);
    const x=gun.position.x+offset[0]-arm.position.x;
    y=gun.position.y+offset[1]-arm.position.y;
    z=gun.position.z+offset[2]-arm.position.z;
    const a=arm.quaternion;
    q.rotateVec(offset,a,0,fore.position.y*cave.armScale,fore.position.z*cave.armScale);
    q.fromEuler(foreTurn,fore.rotation.x,0,0);
    q.multiply(foreTurn,a,foreTurn);
    foreTurn[0]*=-1;foreTurn[1]*=-1;foreTurn[2]*=-1;
    q.multiply(hand.quaternion,foreTurn,gun.quaternion);
    q.rotateVec(offset,foreTurn,x-offset[0],y-offset[1],z-offset[2]);
    hand.position.x=offset[0]/cave.armScale;
    hand.position.y=offset[1]/cave.armScale;
    hand.position.z=offset[2]/cave.armScale;
    // Roll around the handle until the palm faces back toward the elbow.
    // In grip coordinates X runs across the knuckles and +Y is the heel.
    q.multiply(hand.quaternion,hand.quaternion,turn);
    const h=hand.quaternion;
    foreTurn[0]=-h[0];foreTurn[1]=-h[1];foreTurn[2]=-h[2];foreTurn[3]=h[3];
    q.rotateVec(offset,foreTurn,-hand.position.x,-hand.position.y,-hand.position.z);
    // In combat keep the index aligned to the guard through recoil.
    q.fromEuler(foreTurn,turn===pistolTurn?hand.geometry.roll:Math.atan2(offset[2],offset[1]),0,0);
    q.multiply(h,h,foreTurn);
  }
  function releaseRifle(hand,length){
    hand.position.x=hand.position.z=0;
    hand.position.y=-length;
  }
  const slingTilt=new Float32Array(4);
  function seatGear(cave){
    const {club,gun}=cave.parts,jet=cave.jet,h=cave.traits.height;
    const packed=jet?.node?.parent===cave.root&&jet.side;
    const slung=club.visible&&club.parent===cave.root;
    if(!packed){
      if(!slung)return;
      // The head is thicker than the grip. Tip the handle in toward
      // the waist around the middle of the sling, preserving its roll.
      const tilt=cave.template.traits.slim?-.20:-.12,dy=club.position.y-.28*h;
      club.position.z=-cave.back-.034*h+dy*Math.sin(tilt);
      club.position.y+=dy*(Math.cos(tilt)-1);
      if(club.quaternion){
        const q=scope.BL.math.quat;
        q.fromEuler(slingTilt,tilt,0,0);
        q.multiply(club.quaternion,slingTilt,club.quaternion);
      }else club.rotation.x=tilt;
      return;
    }
    // Fit the receiver or club head against the side of the tank.
    const z=-cave.back-.45*jet.depth;
    if(cave.weapon.carry==="back"&&gun.visible){
      gun.position.x=jet.side+.046*h;
      gun.position.z=z;
    }
    if(slung&&cave.clubLeanPacked){
      const profile=cave.clubSlingProfile,middle=(profile[2]+profile[profile.length-3])/2;
      club.position.x=jet.side+.056*h+Math.sin(club.rotation.z)*middle;
      club.position.z=z;
    }
  }
  // Distances in the body's frame. Leave a little bend at full extension. A sliding
  // seat or handle uses this limit too, so the prop and the fist meet at the same point.
  function reach(cave){
    const e=cave.elbow;
    return .97*(Math.hypot(e.y,e.z)+e.length)*cave.armScale;
  }
  function barReach(cave,x,y,shift=0){
    const a=cave.parts.armL.position,dx=Math.abs(a.x-x)+Math.abs(shift),dy=a.y-y,r=reach(cave);
    return a.z+Math.sqrt(Math.max(0,r*r-dx*dx-dy*dy));
  }
  // The hand closes around local X. Express the handle axis in the bent forearm's
  // frame so the heel stays on the wrist as the shoulder turns. Each clone owns its solve.
  function grasp(cave,side,x,y,z,ax=1,ay=0,az=0,weight=1,overhand=false){
    const p=cave.parts,right=side<0,arm=right?p.armR:p.armL,fore=right?p.forearmR:p.forearmL;
    const hand=right?p.fingersR:p.fingersL,joint=fore.studyElbow,crew=scope.BL.crew;
    const high=y>arm.position.y;
    if(!crew.reachArm(cave,arm,fore,joint.grasp,x,y,z,side*.64,high?0:-1,high?.25:-.24))return;
    fore.rotation.z=0;
    if(overhand){
      // Overhand horizontal grip. Thumbs point inward and below the bar. Hold
      // that roll in body space as the elbows bend through the rowing stroke.
      const q=scope.BL.math.quat;
      q.fromEuler(foreTurn,fore.rotation.x,0,0);
      q.multiply(foreTurn,arm.quaternion,foreTurn);
      foreTurn[0]*=-1;foreTurn[1]*=-1;foreTurn[2]*=-1;
      q.fromEuler(hand.quaternion,1.19,Math.PI,0);
      q.multiply(hand.quaternion,foreTurn,hand.quaternion);
    }else crew.alignGrip(hand,fore,arm,ax,ay,az);
    if(weight<1){
      const q=scope.BL.math.quat;
      q.fromEuler(foreTurn,arm.rotation.x,0,arm.rotation.z);
      q.slerpTo(arm.quaternion,foreTurn,1-weight);
      fore.rotation.x=(fore.rotation.x+cave.elbow.relaxed)*weight-cave.elbow.relaxed;
      q.fromEuler(foreTurn,0,-side*Math.PI/2,0);
      q.slerpTo(hand.quaternion,foreTurn,1-weight);
    }
    releaseRifle(hand,cave.elbow.length);
    const skin=poses.get(hand.geometry);
    hand.geometry=weight>.7?skin.hold:skin.loose;
    flexElbow(fore,hand);
  }
  function bar(cave,x,y,z,grip){
    const shift=grip?.shift||0,ay=grip?.ay||0,az=grip?.az||0;
    const ax=ay||az?0:-1,overhand=!!grip?.overhand;
    grasp(cave,-1,shift-x,y,z,ax,-ay,-az,1,overhand);
    grasp(cave,1,shift+x,y,z,ax,ay,az,1,overhand);
  }
  // Fit a loose forearm to a support once, in the seated body's frame.
  // A hand can curl over the front of a chair arm or approach a desk
  // from below. Include both the welded sleeve and the actual fingertips.
  const wrist=new Float32Array(16),palm=new Float32Array(16);
  let contact=new Float32Array(0);
  function underside(g,m,edge,desk){
    const v=g.verts,packed=scope.BL.compactGeometry?.storageOf(g);
    let low=Infinity,near=Infinity,far=-Infinity;
    for(let i=0;i<v.length;i+=3){
      const x=v[i],y=v[i+1],z=v[i+2];
      const level=contact[i]=m[1]*x+m[5]*y+m[9]*z+m[13];
      const past=contact[i+1]=(m[2]*x+m[6]*y+m[10]*z+m[14]-edge)*(desk?-1:1);
      if(past<=0)low=Math.min(low,level);
      near=Math.min(near,past);far=Math.max(far,past);
    }
    if(near>0||far<=0)return low;
    // The lowest point on the pad may be inside an edge of a triangle
    // that crosses the lip. Walk the packed indices directly for the hand.
    for(let i=0;i<g.faces.length;i++){
      const ids=packed?packed.indices:g.faces[i].i;
      const start=packed?packed.offsets[i]:0,end=packed?packed.offsets[i+1]:ids.length;
      let a=3*ids[end-1];
      for(let j=start;j<end;j++){
        const b=3*ids[j],u=contact[a+1],w=contact[b+1];
        if((u<0)!==(w<0))low=Math.min(low,contact[a]+(contact[b]-contact[a])*u/(u-w));
        a=b;
      }
    }
    return low;
  }
  // Elbow bends measured against the fitted thigh and hem, right then left.
  // Each row gives chair then low seat for the male and female builds.
  // These angles scale with the wearer, including the raised left knee.
  const lapBend={
    lean:[1.482,1.391,1.630,1.978,1.330,1.185,1.503,1.740],
    normal:[1.482,1.391,1.694,1.978,1.334,1.192,1.568,1.755],
    big:[1.159,1.159,1.552,1.860,1.030,1.030,1.435,1.828]
  };
  function supportArm(cave,side,top,span=0,edge=.3,yaw=-.24){
    const p=cave.parts,right=side<0,arm=right?p.armR:p.armL,fore=right?p.forearmR:p.forearmL;
    const hand=right?p.fingersR:p.fingersL,joint=fore.studyElbow;
    const slim=p.loin.studyWrap.pattern.slim,rot=arm.rotation,BL=scope.BL;
    const build=cave.template.traits.bodyShape||"normal",broad=build==="big";
    hand.geometry=poses.get(hand.geometry).loose;
    BL.math.quat.fromEuler(hand.quaternion,0,-side*(span?1.79:2.93),0);
    if(top===undefined){
      // The fitted lap scales with the body. Rest the palms separately:
      // the left knee sits higher on low seats, and the wrap is asymmetric.
      const low=p.legR.geometry===p.legR.skins.ground;
      // Rest the wider arms farther forward, outside the belly.
      rot.x=(low?.03:-.13)-(broad?.13:0);
      const inward=slim&&(low?broad:build==="lean");
      rot.y=-side*(inward?.45:.43);
      rot.z=side*(low?.29:broad?.26:.18);
      fore.rotation.x=-lapBend[build][(slim?4:0)+(low?2:0)+(right?0:1)];
    }else{
      const spread=(span-Math.abs(arm.position.x))/cave.traits.height;
      const flare=broad?(slim?.265:.144):.01;
      rot.z=side*(span?BL.math.clamp(spread/.35,flare,.65):.08);
      rot.y=side*(span?.025+.55*spread-(broad&&!slim?.10:0):yaw);
      if(joint.top!==top||joint.span!==span||joint.edge!==edge||joint.yaw!==yaw){
        joint.top=top;joint.span=span;joint.edge=edge;joint.yaw=yaw;
        // Lower from above until the skin just touches. A counter lifts
        // the whole arm, an armrest supports a bent elbow.
        let lo=0,hi=span?2.35:1.87,clearance=Infinity;
        BL.scene.updateLocal(hand);
        for(let i=0;i<12;i++){
          const angle=(lo+hi)*.5;
          rot.x=span?.18:-angle;
          fore.rotation.x=span?-angle:-.42;
          flexElbow(fore,hand);
          BL.scene.updateLocal(arm);BL.scene.updateLocal(fore);
          BL.math.mat4.multiply(wrist,arm.local,fore.local);
          BL.math.mat4.multiply(palm,wrist,hand.local);
          const bottom=Math.min(underside(arm.geometry,arm.local,edge,!span),underside(hand.geometry,palm,edge,!span));
          if(bottom<top+.0008)lo=angle;
          else{hi=angle;clearance=bottom-top;}
        }
        // Beyond the fingertips (or too low for the elbow), use the lap.
        joint.pitch=clearance>.003?null:span?.18:-hi;
        joint.bend=span?-hi:-.42;
      }
      if(joint.pitch===null)return supportArm(cave,side);
      rot.x=joint.pitch;
      fore.rotation.x=joint.bend;
    }
    flexElbow(fore,hand);
  }
  // Standalone figures in the poker room and the Deep have no crew
  // resetting the arms and wrists on the first frame off the seat.
  function releaseSupport(cave){
    const p=cave.parts,base=cave.template.parts,q=scope.BL.math.quat;
    p.armL.rotation.y=p.armR.rotation.y=0;
    p.armL.rotation.z=base.armL.rotation.z;
    p.armR.rotation.z=base.armR.rotation.z;
    p.forearmL.rotation.x=p.forearmR.rotation.x=-cave.elbow.relaxed;
    q.fromEuler(p.fingersR.quaternion,0,Math.PI/2,0);
    q.fromEuler(p.fingersL.quaternion,0,-Math.PI/2,0);
  }
  // A grip, a gesture or an item has first claim on its hand. A remote
  // sitter can have the leg pose without this room's seat description.
  function finishArm(cave,arm,fore,hand,side,free){
    const seat=cave.camp.seat,p=cave.parts;
    if(free&&!arm.quaternion&&arm.rotation.x===scope.BL.bodyFrameV2.restArm&&
        !seat?.grip&&!seat?.lying&&!seat?.ground){
      if(seat?.armTop||seat?.counterHeight){
        const r=cave.root.position;
        const ahead=(r.x-seat.x)*Math.sin(seat.ry)+(r.z-seat.z)*Math.cos(seat.ry);
        if(seat.armTop)return supportArm(cave,side,seat.floor+seat.armTop-r.y,seat.armX,seat.armFront-ahead);
        const edge=seat.counterEdge===undefined?.3:seat.counterEdge-ahead;
        return supportArm(cave,side,seat.floor+seat.counterHeight-r.y,0,edge);
      }
      if(p.legR.geometry===p.legR.skins.seated||p.legR.geometry===p.legR.skins.ground)return supportArm(cave,side);
    }
    flexElbow(fore,hand);
  }
  // A tool mounted on the hand, with its own swing at the shoulder.
  function hold(cave){
    const p=cave.parts,hand=p.fingersR;
    releaseRifle(hand,cave.elbow.length);
    hand.geometry=poses.get(hand.geometry).hold;
    scope.BL.math.quat.fromEuler(hand.quaternion,0,Math.PI/2,0);
    flexElbow(p.forearmR,hand);
  }
  function poseGrip(cave){
    const p=cave.parts,r=poses.get(p.fingersR.geometry);
    if(!r||!p.loin?.studyWrap)return;
    const l=poses.get(p.fingersL.geometry),w=cave.weapon,gun=w.carry==="hands";
    seatGear(cave);
    const rifle=gun&&p.armR.quaternion&&p.gun.quaternion&&w.equipped&&p.gun.visible&&!cave.gunSkin&&p.gunBody.visible&&!w.reloading&&!w.reloadHandoff&&
      !w.swapTime&&!w.bashTime&&!cave.health.stunned&&!cave.grabbedBy;
    const carry=rifle&&p.armL.quaternion&&!w.aiming&&!w.recoil&&!w.burstRemaining;
    p.fingersR.geometry=rifle&&!carry?r.trigger:gun||p.club.visible&&p.club.parent===p.armR?r.hold:r.loose;
    p.fingersL.geometry=carry||p.snack.visible||p.club.visible&&p.club.parent===p.armL?l.hold:l.loose;
    if(carry){
      // Give the wider knuckles room beside the receiver.
      const slim=cave.template.traits.slim;
      wrapRifle(cave,p.armR,p.forearmR,p.fingersR,stockTurn,-.023,slim?-.315:-.342);
      wrapRifle(cave,p.armL,p.forearmL,p.fingersL,guardTurn,.004,slim?.242:.256);
    }else{
      if(rifle){
        // Centre the finger between the receiver and guard. The sights
        // resize the gun, so keep the same reach from the trigger face.
        const scale=p.gun.scale.x;
        wrapRifle(cave,p.armR,p.forearmR,p.fingersR,pistolTurn,-.0945-r.trigger.drop/scale,-.106-r.trigger.reach/scale);
      }else releaseRifle(p.fingersR,cave.elbow.length);
      releaseRifle(p.fingersL,cave.elbow.length);
    }
    seatShoulder(p.armR,p.forearmR,rifle?-1:0);
    seatShoulder(p.armL,p.forearmL,carry?1:0);
    finishArm(cave,p.armR,p.forearmR,p.fingersR,-1,p.fingersR.geometry===r.loose&&!cave.camp.seat?.handProp);
    finishArm(cave,p.armL,p.forearmL,p.fingersL,1,!gun&&p.fingersL.geometry===l.loose&&!cave.traits.cigarette);
  }
  // Only finished, rigid skins may be packed whole. Elbows and hems pack their faces
  // alone: each clone's vertex buffer stays editable during the animation.
  function rigid(g){
    if(scope.BL.compactGeometry?.enabled)scope.BL.compactGeometry.pack(g,{immutable:true,renderOnly:true});
    return g;
  }
  function pendant(k,identity,seat){
    const g=scope.BL.oogaSculpt.stone(identity,!!k.traits.slim,seat);
    for(let i=0;i<g.verts.length;i++)g.verts[i]*=k.u;
    return rigid(g);
  }
  // The stride builder splits triangles into separate corners. Restore
  // shared vertices within each rigid piece after its final fit, so the
  // renderer can average adjacent face normals without joining joints.
  function smoothPiece(g){
    const v=g.verts,indices=new Map(),verts=[];
    for(const face of g.faces){
      const ids=face.i;
      for(let i=0;i<ids.length;i++){
        const j=3*ids[i],x=v[j],y=v[j+1],z=v[j+2],key=x+","+y+","+z;
        let index=indices.get(key);
        if(index===undefined){
          index=verts.length/3;
          indices.set(key,index);
          verts.push(x,y,z);
        }
        ids[i]=index;
      }
    }
    g.verts=verts;
    g.smooth=true;
  }
  // Cross sections change around fixed pivots. Tilt the skin normals with
  // the contour so the light follows the cheeks, waist and belly.
  const slope=t=>t>0&&t<1?6*t*(1-t):0;
  function section(g,i,u,w,d,dw,dd){
    const v=g.verts,n=g.normals;
    n[i]/=w;n[i+2]/=d;
    n[i+1]-=(n[i]*v[i]*dw+n[i+2]*v[i+2]*dd)/u;
    const len=Math.hypot(n[i],n[i+1],n[i+2]);
    if(len){n[i]/=len;n[i+1]/=len;n[i+2]/=len;}
    v[i]*=w;v[i+2]*=d;
  }
  // Both expressions include the beard and ears. Taper the cheeks back to
  // the original brow and hairline so headwear stays on the same crown.
  function fitFace(g,u,build){
    for(let i=0;i<g.verts.length;i+=3){
      const y=g.verts[i+1]/u;
      if(y>=4.8)continue;
      const cheek=(4.8-y)/3.9,jaw=(y+3.9)/3;
      const fullness=smooth(cheek)*smooth(jaw);
      const change=smooth(cheek)*slope(jaw)/3-slope(cheek)*smooth(jaw)/3.9;
      const w=build<0?-.14:.21,d=build>0?.065:0;
      section(g,i,u,1+w*fullness,1+d*fullness,w*change,d*change);
    }
  }
  // Fit the hide, belt and strap with the torso before cutting out the lap.
  // Keep the back near the chair. The thin male loses depth at the stomach
  // while keeping his waist wide enough to follow the ribs.
  function fitTrunk(g,u,build,slim,seat,dress){
    const large=build>0,lean=build<0;
    const width=large?(slim?.51:.29):lean?(slim?-.11:-.16):0;
    // Keep the flared hem clear of the lean arms on the backswing.
    const hem=large?.10*width:lean&&slim?-.065:0,trim=lean?(slim?.18:.045):0;
    // Carry the fullness higher on the female chest. On lean builds,
    // taper the ribs up to the collar without pinching the waist.
    const front=large?.63:lean?(slim?-.24:-.215):0;
    const top=large?(slim?7.85:7.6):(slim?8.85:6.75);
    const fall=large?(slim?6.15:4.05):(slim?4:3.37);
    const spread=large?(slim?5.5:4.9):slim&&lean?3.25:2.85,collar=large?7.5:8.85;
    const start=large?1.95:.9,ramp=large?4.95:3.45,end=Math.max(collar,top);
    // A broad arc over the ribs rounds the front of the dress. Its
    // slope vanishes at both ends, below the neckline and above the belt.
    const bust=slim?(large?.145:lean?.105:.19):0;
    const centre=lean?6.12:large?5.42:5.16,radius=lean?1.68:large?2.4:1.96;
    const arc=y=>(y-centre)/radius;
    const lift=t=>bust*smooth(1-t*t);
    const tilt=t=>-2*bust*t*slope(1-t*t)/radius;
    // Lift just the neckline on the open side. Keep the printed cloth
    // over the fullest ribs in place so the skin stays behind the dress.
    if(slim&&lean)for(let i=3*dress.start;i<3*dress.end;i+=3){
      const side=Math.max(0,-g.verts[i]/(3.8*u));
      g.verts[i+1]+=.94*u*side*smooth(g.verts[i+1]/u-4.75);
    }
    for(let i=0;i<g.verts.length;i+=3){
      const y=g.verts[i+1]/u;
      if(y>=end)continue;
      const hip=(y+start)/ramp,rib=(collar-y)/spread,chest=(top-y)/fall;
      const waist=smooth(hip),rise=slope(hip)/ramp;
      const back=g.verts[i+2]<0;
      const depth=back?build*.095:front;
      const upper=(y-2.2)/3;
      const span=hem+(width-hem)*waist-trim*smooth(upper);
      const change=(width-hem)*rise-trim*slope(upper)/3;
      const w=1+span*smooth(rib);
      const dw=change*smooth(rib)-span*slope(rib)/spread;
      let d=1+depth*waist*smooth(chest);
      let dd=depth*(rise*smooth(chest)-waist*slope(chest)/fall);
      // Draw the lean back in with the sides, easing out at the
      // shoulder blades without moving the higher chest or waist.
      if(slim&&lean&&back){
        d-=.14*smooth(upper)*smooth(rib);
        dd-=.14*(slope(upper)*smooth(rib)/3-smooth(upper)*slope(rib)/spread);
      }
      if(slim&&!back){
        const t=arc(y);
        d+=lift(t);
        dd+=tilt(t);
        // Fill out the abdomen between the belt and the lower ribs.
        if(large){
          const belly=(y-3.05)/1.4;
          d+=.115*smooth(1-belly*belly);
          dd-=.23*belly*slope(1-belly*belly)/1.4;
        }
      }else if(large&&back===slim){
        // Round the female seat and take in the low male belly.
        const reach=back?3.25:1.48,centre=back?-.26:2.9,amount=back?.32:-.10;
        const t=(y-centre)/reach;
        d+=amount*smooth(1-Math.abs(t));
        dd-=amount*Math.sign(t)*slope(1-Math.abs(t))/reach;
      }
      section(g,i,u,w,d,dw,dd);
    }
    // The pendant is rigid. Seat it on the tangent of the new chest.
    const y=slim?6.08:5.24,t=(top-y)/fall,d=1+front*smooth(t)+lift(arc(y));
    const dd=tilt(arc(y))-front*slope(t)/fall;
    // Allow for the back bevel. Project the stone's height onto the
    // dress so the steeper slope cannot stretch its lower edge forward.
    const pitch=seat.slope*d+seat.base*dd,clearance=slim?(lean?.18:.098):.045;
    return {base:seat.base*d+clearance,slope:pitch,vertical:slim?1/Math.hypot(1,pitch):1};
  }
  function model(k,wear,identity){
    const slim=!!k.traits.slim,{m,mesh,skinMesh,hand,byName,palette}=shape(k.traits);
    palette(k.traits);
    const u=k.u,scale=m.scale;
    // Keep the wardrobe's existing shape keys and the fit of painted outfits.
    const build=k.traits.bodyShape==="lean"?-1:k.traits.bodyShape==="big"?1:0;
    if(k.traits.wardrobe?.paint||k.traits.bodyShape&&!build){
      const body=wear(),BL=scope.BL,profile=BL.heroBody.trunk(slim,k.traits.bodyShape);
      const y=slim?6.08:5.24,base=profile.front(y)+.12,slope=(profile.front(y+.82)-profile.front(y-.82))/1.64;
      const cord=BL.models.tube({rings:32,segments:6,radius:()=>.078*u,colorFn:()=>"#763e24",
        path:t=>{
          const a=2*t-1,h=y+.87+Math.abs(a)*(8.25-y);
          return {x:a*(slim?1.91:2.41)*u,y:h*u,z:(profile.front(h)+.12)*u};
        }});
      body.torso=BL.models.merge(body.torso,cord);
      BL.scene.addChild(k.parts.torso,BL.scene.createNode({geometry:pendant(k,identity,{base,slope}),fittedStone:true}));
      if(!k.traits.wardrobe?.head){
        body.portrait=body.headOpen=skinMesh("head",u);
        body.headClosed=skinMesh("closed",u);
      }
      return body;
    }
    const stock=scope.BL.heroBody.build(k,{skin:k.traits.skin,slim});
    // Match the game's hand target (10 down, 2.4 forward) in unscaled arm space.
    const reach=Math.hypot(10,2.4), ratio=Math.hypot(9.18,1.31)/reach;
    const armScale=scale*ratio,ey=-4.38/ratio,ez=-.39/ratio;
    const length=Math.hypot(10+ey,2.4-ez),rest=Math.atan2(2.4-ez,10+ey);
    const angle=Math.atan2(1.7,4.8),c=Math.cos(angle),s=Math.sin(angle);
    const elbow={...stock.elbow,y:ey*u,z:ez*u,length:length*u,rest,relaxed:angle,deltoid:.78*u/ratio};
    // Both halves share the elbow radius. Fade out at the wrist so the
    // original hand still meets the forearm around every grip.
    const armWidth=y=>1+(build<0?-.265:.24*build)*smooth((y+9.05)/3.2)*smooth((1.38-y)/2.35);
    // Follow the lean ribcage with one continuous inset through the
    // elbow. Ease back to the fixed wrist before the heel of the hand.
    const armInset=y=>build<0?.46*smooth((y+8.3)/6.65):0;
    function upper(side){
      const name=side<0?"armR":"armL";
      if(build<0)k.parts[name].rotation.z=side*(slim?.075:.055);
      const g=mesh(name,u/armScale,(x,y,z)=>{
        const width=armWidth(y/scale),inset=armInset(y/scale);
        return [(x+side*1.16*y/4.38)*width-side*inset,y,z*width];
      });
      g.smooth=true;
      return g;
    }
    function fore(side){
      const name=side<0?"forearmR":"forearmL",seam=byName[name].elbow,rings=[];
      const centres=[];
      let index=0;
      const g=mesh(name,u/armScale,(x,y,z)=>{
        const along=y*c-z*s,foreX=x+side*.21*along/Math.hypot(4.8,1.7);
        const foreY=along*(length*ratio-.64)/Math.hypot(4.8,1.7),foreZ=y*s+z*c;
        const i=index++,t=seam.weights[i],w=1-t;
        const last=rings.at(-1);
        if(last&&last.weight===t)last.end+=3;
        else rings.push({weight:t,first:3*i,end:3*i+3});
        const level=y/scale-4.38,width=armWidth(level),inset=armInset(level);
        if(!w)return [foreX*width-side*inset,foreY,foreZ*width];
        // Blend the two rig alignments in a common rest frame. The upper
        // edge uses exactly the same shear and scale as the upper arm.
        const h=w*y+t*(foreY*c+foreZ*s),d=w*z+t*(foreZ*c-foreY*s);
        const ct=Math.cos(t*angle),st=Math.sin(t*angle);
        return [(w*(x+side*1.16*y/4.38)+t*foreX)*width-side*inset,h*ct-d*st,(h*st+d*ct)*width];
      });
      g.smooth=true;
      // Remove the relaxed wrist curve for a grip. Use the same centre
      // line for the surface and its hairs, blending out around the elbow.
      for(let i=0;i<seam.end&&seam.weights[i]===1;i+=seam.cols){
        const row=[0,0,0];
        for(let j=0;j<3*seam.cols;j++)row[j%3]+=g.verts[i*3+j]/seam.cols;
        centres.push(row);
      }
      const straight=g.verts.slice(),wrist=centres[0][1];
      for(let i=0;i<straight.length;i+=3){
        const y=straight[i+1],w=smooth((y-centres.at(-1)[1])/(.34*wrist));
        if(!w)continue;
        let j=1;
        while(centres[j][1]<y)j++;
        const a=centres[j-1],b=centres[j],t=Math.max(0,(y-a[1])/(b[1]-a[1]));
        straight[i]-=w*(a[0]+t*(b[0]-a[0]));
        straight[i+2]-=w*(a[2]+t*(b[2]-a[2]));
      }
      elbows.set(g,{rest:g.verts,straight,rings,seam,wrist,unit:u/ratio,welds:new WeakMap()});
      return g;
    }
    // Keep the rifle's reach measurements in the same units as the custom hands.
    const size=slim?scale/.74:1;
    // The V2 builder adds a unit to a seven-unit leg and splits it at ring 3.4.
    // Fit that input profile to the study's hip height and original knee ring.
    const strideUnit=m.hip*u/8;
    function leg(key){
      const g=mesh(key,u,(x,y,z)=>{
        const d=-y*7.9/m.hip;
        const depth=d<=3.72?d*3.4/3.72:3.4+(d-3.72)*3.6/(7.9-3.72);
        // Ease the thigh and calf into the ankle above the foot.
        const fullness=smooth((d-.95)/2.12)*smooth((5.88-d)/1.23);
        const width=1+(build<0?-.225:.16*build)*fullness;
        const thick=1+(build<0?-.18:.145*build)*fullness;
        return [x*width,-depth*m.hip/8,z*(z>0?.91:1)*thick];
      });
      // The seated and ground poses inherit this flag from the standing mesh.
      g.smooth=true;
      g.foot=byName[key].foot;
      g.toes=byName[key].toes;
      return g;
    }
    const headOpen=k.traits.wardrobe?.head?null:skinMesh("head",u,build);
    const torso=skinMesh("torso",u);
    const seat=build||slim?fitTrunk(torso,u,build,slim,m.seat,byName.torso.top):m.seat;
    // Keep the translucent stone out of both opaque torso skins.
    const scene=scope.BL.scene;
    scene.addChild(k.parts.torso,scene.createNode({geometry:pendant(k,identity,seat),fittedStone:true}));
    // V2 selects the lap by pose. Each lap uses the entire wrap below the belt.
    const cut=byName.torso,source={...torso},upperFaces=[];
    torso.faces=source.faces.slice();
    source.faces.forEach((face,i)=>{
      const skirt=i>=cut.skirt&&i<cut.belt;
      if(!skirt)upperFaces.push(face);
      if(i<cut.faces.length&&lined(cut.faces[i][3])){
        const inside={...face,i:face.i.slice().reverse()};
        torso.faces.push(inside);
        if(!skirt)upperFaces.push(inside);
      }
    });
    torso.fringe=torso.belt=torso.flap=torso.buckle=0;
    const body={...stock,torso,headOpen,headClosed:headOpen&&skinMesh("closed",u,build),portrait:headOpen,
      arm:upper(-1),armL:upper(1),forearm:fore(-1),forearmL:fore(1),
      handR:hand(-1,u/armScale),handL:hand(1,u/armScale),
      fist:{palm:stock.fist.palm*size,span:stock.fist.span*size,tip:stock.fist.tip.map(v=>v*size)},
      leg:leg("legR"),legL:leg("legL"),legX:m.legX*u,armX:m.armX*u,
      armDrop:(8.36-m.shoulder+m.hip)*u,armScale,elbow,
      // Seat the flat mount just inside the curved back at the shoulder blades.
      back:(slim?2.17:2.35)*u};
    // Build once at this character's scale. Crew drives the shared walk/run cycle.
    scope.BL.bodyFrameV2.stride({parts:k.parts,u:strideUnit},body);
    const p=k.parts,skins=p.torso.skins;
    for(const side of ["R","L"]){
      const legs=p["leg"+side].skins;
      // Compress the underside of the thicker thighs against the hide.
      // Seated leg space points forward along -Y and up along Z.
      if(!slim)for(const skin of [legs.seated,legs.ground]){
        const v=skin.verts;
        for(let i=0;i<v.length;i+=3){
          if(v[i+1]>-3*u)v[i+2]=Math.max(v[i+2],-1.12*u);
        }
      }
      smoothPiece(legs.thigh);
      smoothPiece(p["shin"+side].skins.calf);
      smoothPiece(p["foot"+side].geometry);
      smoothPiece(p["toes"+side].geometry);
      p["knee"+side][0].skins.band.smooth=true;
    }
    const indices=new Map(),pattern=wrapPattern(source,cut,u,k.parts.loin.position,m,indices);
    pattern.upper={...source,faces:upperFaces,characterPart:true};
    skins.seated=skins.moving=pattern.upper;
    p.loin.skins.seated=lapSkin(pattern,p.loin.position,false,build,cut,indices);
    p.loin.skins.ground=lapSkin(pattern,p.loin.position,true,build,cut,indices);
    // The laps have read the faces. Each clone's stride draws by this one packed set.
    pattern.cloth=scope.BL.compactGeometry.packMoving({verts:pattern.rest,faces:pattern.faces,lines:[]});
    pattern.faces=null;
    wraps.set(skins.moving,pattern);
    rigid(torso);rigid(pattern.upper);
    return body;
  }
  const dress={model:(k,wear)=>model(k,wear,k.traits.stoneIdentity),club};
  // Whether each clone welds its own elbows from this body's arm meshes (`fitElbow`), which then stay plain lists.
  const jointed=p=>wraps.has(p.torso.skins?.moving);
  scope.BL.oogaRig={model,club,dress,fitSkirt,jointed,refit,restPose,drape,poseGrip,supportArm,releaseSupport,reach,barReach,grasp,bar,hold,clearFeet};
})(window);
