// The gallery sees the underside of the casino stream. Turn the channel
// lining, glass and lake towards the viewer, but keep gravity and the
// working parts of the press in the hall's upright coordinate system.
(()=>{
  "use strict";
  const BL=window.BL,M=BL.models,S=BL.scene,F=BL.pokerFloor,I=BL.pokerIce;
  const tau=2*Math.PI,mesh=BL.pokerMarble.staticMesh;
  const {CHANNEL_HALF,CODE_BED,PANE_Y,spans,bankAt}=F.gallery,LAKE=F.MEDALLIONS[1];
  // The lock stays wide all the way to the pickup under the vault.
  const {near,half,depth}=F.LOCK_WELL,REAR=BL.pokerGlacier.hatchFar;
  const LIP=.42,RISE=PANE_Y-CODE_BED-LIP;
  const TURN=PANE_Y-LIP,LID=TURN-LAKE.bedY+.39+.03;
  // Step the glass down at the mouth by the same amount the hall bed drops.
  const DROP=depth+CODE_BED;
  // The last eight metres roll down to the foot of the Genesis ice.
  // Both the exposed ceiling and its banks finish on the same course.
  const shelf=z=>{
    const {rear,top}=BL.pokerGalleryLifts;
    const t=Math.max(0,Math.min(1,1-(z-rear)/8));
    return (BL.pokerGlacier.footY-top)*t*t*(3-2*t);
  };
  // Half the opening at z with the lake's rim at radius r, and the inner bank.
  const opening=(z,r)=>{
    const d=z-LAKE.z,lake=Math.abs(d)<r?Math.sqrt(r*r-d*d):0;
    return z<near?half:Math.max(lake,d<0?bankAt(z)+CHANNEL_HALF:0);
  };
  const bank=z=>Math.max(0,bankAt(z)-.12);
  // Cut the circle finely, and the straight runs on the hall's own sections.
  const cuts=(r,rear)=>{
    const rows=[rear,rear+2,rear+4,rear+6,rear+8,near-.01,...spans.filter(s=>s.side>0 && s.za<LAKE.z-r).map(s=>s.za)];
    for(let k=0;k<=24;k++)rows.push(LAKE.z-r*Math.cos(Math.PI*k/24));
    return rows;
  };
  // Only the outer margin and end rows disappear into the slab.
  const glacier=function* (add,lite,slice,cx,top,rear,front,indexRoof){
    const random=BL.math.mulberry32(4186);
    const blue=["#345c78","#527e9a","#6997ae","#93bbce","#b3d7e7","#dff7ff"].map(BL.math.hexToRgb);
    const ice=g=>BL.pokerGlacier.galleryIce(g,lite,cx,top);
    for(const side of [-1,1]){
      // Follow the lake's rim closely and turn square corners at the rear end.
      const count=lite?52:108,m=lite?8:18,skin=M.geometry(),parts=[skin],R=LAKE.r,zs=[near-.01,near];
      for(let i=0;i<=count;i++){
        const z=rear+(front-rear)*i/count;
        if(Math.abs(z-LAKE.z)>R+.2 && Math.abs(z-near)>.2)zs.push(z);
      }
      for(let k=0;k<=16;k++)zs.push(LAKE.z-R*Math.cos(Math.PI*k/16));
      zs.sort((a,b)=>a-b);
      const n=zs.length-1;
      let last;
      for(let i=0;i<=n;i++){
        const z=zs[i],t=(z-rear)/(front-rear),open=opening(z,R);
        // Start the ice against the rim, so it never covers the channel. Past
        // either end the two sides overlap down the middle.
        const edgeX=open?open+.02+.08*random():-.12;
        // Keep the outer facets inside the gallery walls at both suites.
        const limit=10.96+.4*Math.cos(z*.72)+.24*random();
        const width=(limit-edgeX)*Math.pow(Math.sin(t*Math.PI),.45)*
          (.78+.075*Math.sin(t*31)+.06*Math.cos(t*49)+random()*.085)+.4;
        const row=[];
        for(let j=0;j<=m;j++){
          const u=j/m,v=u+(j>0&&j<m?(random()-.5)*.68/m:0);
          const x=side*(edgeX+v*width),Z=z+(i&&i<n&&j?(random()-.5)*.61:0);
          const mount=Math.max(0,1-Math.hypot(x,Z)/8);
          const edge=Math.min(1,m-j,i,n-i);
          const deep=.63+.4*random()+.28*Math.sin(v*21+t*12)+mount*.91+.42*(1-t);
          // Shelve up to the glass, so the banks never hide the narrow river.
          const d=open?LIP+(deep-LIP)*Math.min(1,v*width/3):deep;
          const h=j?-d:-LIP-.02-.16*random();
          const blend=Math.min(1,(z-rear)/7);
          row.push(M.pushVert(skin,x,edge?shelf(Z)+h*blend:.09,Z));
          if(!j){
            // The frame hides this face above the lip. Canvas would sort it in front.
            row.back=M.pushVert(skin,x,lite?-LIP:.09,Z);
            if(i){
              const a=last[0],b=row[0];
              const wall=[a,b,row.back,last.back];
              M.face(skin,side>0?wall:wall.reverse(),blue[3],{emissive:.37});
            }
          }
          if(!i || !j)continue;
          const a=last[j-1],b=last[j],c=row[j],e=row[j-1];
          const shade=Math.min(4,Math.floor(random()*3)+((j+i)%5===0?1:0)+(mount>.4?1:0));
          M.face(skin,side>0?[a,b,c]:[a,c,b],blue[shade],{emissive:.31});
          M.face(skin,side>0?[a,c,e]:[a,e,c],blue[shade+1],{emissive:.31});
        }
        if(last && i>2 && i<n-1 && Math.abs(z-LAKE.z)>R+.2){
          const at=k=>skin.verts.slice(k*3,k*3+3);
          if(z>rear+6 && (i%3===1 || Math.abs(z)<6))parts.push(I.icicles([at(last[1]),at(row[1])],7,.44+random()*.86,179+i,lite));
          if(i%5===0 && !lite)parts.push(I.rimeCrust(row.slice(1,m-1).map(at)));
        }
        last=row;
      }
      indexRoof(skin,cx,top);
      add(ice(M.merge(...parts)),cx,top);
      yield* BL.buildTasks.pause(slice);
    }
    // Break up the ice jacket into flutes that narrow towards the shaft.
    // Keep the top tucked inside the copper ring and the bottom clear of the rotor.
    const segments=lite?24:72;
    const jacket=M.lathe({segments,profile:[[1.36,-2.48],[1.61,-2.18],[1.73,-1.69],
      [1.76,-1.24],[1.81,-.72],[1.78,-.39],[1.4,0]],color:"#83b0c7",emissive:.31});
    const collar=[jacket],v=jacket.verts;
    for(let i=0;i<segments;i++){
      const a=tau*i/segments,flute=.05*Math.sin(7*a)+.04*Math.cos(13*a)+.1*(random()-.5);
      for(let k=3*(segments+i);k<v.length;k+=3*segments){
        if(v[k+1]>-.5)break;
        const swell=flute+.08*(random()-.5);
        v[k]+=Math.cos(a)*swell;
        v[k+1]+=.13*Math.sin(5*a)+.14*(random()-.5);
        v[k+2]+=Math.sin(a)*swell;
      }
    }
    for(let i=0;i<24;i++){
      const p=t=>{
        const a=t*tau/24;
        return [1.6*Math.cos(a),-1.69+.13*Math.sin(5*a),1.6*Math.sin(a)];
      };
      collar.push(I.icicles([p(i),p(i+1)],6,1.04+random()*.79,330+i,lite));
    }
    // Match every vertex on the inside of the split. The ice thickens
    // between the channel's edge and the recessed lip of the flange.
    const inset=M.geometry(),inner=spans.filter(s=>s.side>0 && (s.ia || s.ib)),rows=inner.length,cols=lite?4:8;
    for(const side of [-1,1]){
      const noise=BL.math.mulberry32(4189);
      let last,root;
      for(let i=0;i<=rows;i++){
        const z=i<rows?inner[i].za:inner[rows-1].zb,x=bank(z),r=Math.hypot(x,z),row=[];
        const start=(BL.pokerQuantum.rimRadius-.12)/r;
        const a=Math.atan2(z,side*x),lobes=Math.sin(4*a)**2;
        const ridge=.37+.31*lobes+.09*Math.cos(15*a)+.11*(r-BL.pokerQuantum.rimRadius-.8);
        for(let j=0;j<=cols;j++){
          const t=j/cols,k=start+(1-start)*t;
          const relief=Math.min(1,(1-start)*r/.8)*Math.sin(Math.PI*t)**2*(ridge+.15*(noise()-.5));
          const h=.11*(1-t)+LIP*t+relief;
          row.push(M.pushVert(inset,side*x*k,-h,z*k));
          if(!i || !j)continue;
          const a=last[j-1],b=last[j],c=row[j],d=row[j-1];
          const shade=j<=cols/2?2:1;
          M.face(inset,side>0?[a,b,c]:[a,c,b],blue[shade],{emissive:.3});
          M.face(inset,side>0?[a,c,d]:[a,d,c],blue[shade+1],{emissive:.34});
        }
        // Plant clusters just inside the crest. Leave the axes open so the
        // mounting bolts read through the gaps from either gallery rail.
        if(i%2===0){
          const k=row[cols/2]*3,point=inset.verts.slice(k,k+3);
          point[1]+=.15;
          if(root && Math.abs(z-.25)<4.5){
            const mid=Math.atan2(z-.25,bank(z-.25));
            const growth=Math.sin(4*mid)**2;
            if(growth>.12){
              const length=.45+growth*(.83+.65*random());
              collar.push(I.icicles([root,point],5,length,450+i+side,lite));
            }
          }
          root=point;
        }
        last=row;
      }
    }
    indexRoof(inset,cx,top);
    add(ice(M.merge(...collar,inset)),cx,top);
  };
  // The underside of the slab with the channel and lake cut out of it, about the
  // gallery's centreline. Short faces keep Canvas sorting the opening.
  const underside=(west,east,rear,front,lite)=>{
    const g=M.geometry(),margin=4.2,tints=["#86b4c7","#6596b0","#b2d9e7","#487996"].map(BL.math.hexToRgb);
    const tile=(a,b,c,d)=>{
      const [x,z]=a,ids=[a,b,c,d].map(([x,z])=>M.pushVert(g,x,shelf(z),z));
      const tint=lite?Math.sin(x*.47+z*.23)+Math.cos(z*.51-x*.12):0;
      M.face(g,[ids[0],ids[1],ids[2]],tints[tint>0?0:1],{emissive:.29});
      M.face(g,[ids[0],ids[2],ids[3]],tints[tint>.6?2:tint<-.6?3:1],{emissive:.29});
    };
    // The lake's rings cover the edge of its cut.
    const R=LAKE.ro+.2,rows=cuts(R,rear);
    for(const [x0,x1,z0,z1] of [[west,-margin,rear,front],[margin,east,rear,front],
      [-margin,margin,LAKE.z+R,front]])
      for(let x=x0;x<x1;x+=4)for(let z=z0;z<z1;){
        const X=Math.min(x+4,x1),Z=Math.min(z+(z<rear+8?2:4),z1);
        tile([x,z],[X,z],[X,Z],[x,Z]);z=Z;
      }
    for(let i=1;i<rows.length;i++){
      const z=rows[i-1],Z=rows[i],a=opening(z,R),b=opening(Z,R),c=bank(z),d=bank(Z);
      tile([-margin,z],[-a,z],[-b,Z],[-margin,Z]);
      tile([a,z],[margin,z],[margin,Z],[b,Z]);
      if(c || d)tile([-c,z],[c,z],[d,Z],[-d,Z]);
    }
    // Fold the edge of the sloping ceiling up to the vault. The return
    // meets the first and last courses of the fractured pickup opening.
    for(const x of [-half,half]){
      for(let i=1;i<rows.length && rows[i]<=near;i++){
        const a=rows[i-1],b=rows[i];
        const wall=[[x,shelf(a),a],[x,shelf(b),b],[x,1.44,b],[x,1.44,a]];
        if(x<0)wall.reverse();
        M.face(g,wall.map(p=>M.pushVert(g,...p)),tints[0],{emissive:.53});
      }
    }
    // Continue the hidden roof above the rollers to the end of the recess.
    const [l,r,end]=BL.pokerGlacier.lowerCuts.at(-1),cx=BL.pokerTreasuryLayout.deck.centerX;
    M.face(g,[[l-cx,end],[r-cx,end],[r-cx,rear],[l-cx,rear]]
      .map(([x,z])=>M.pushVert(g,x,1.17,z)),tints[1],{emissive:.53});
    return g;
  };
  // The lake's dark and frosted rings, open where the channel leaves it, and the ice
  // cheeks that close the step from the glass up to the slab.
  const surround=lite=>{
    const g=M.geometry(),n=F.lakeSectors(lite),frost=BL.math.hexToRgb("#83bfde");
    const mouth=r=>Math.asin(CHANNEL_HALF/r);
    const point=(r,i,y)=>{
      const a=mouth(r)-Math.PI+(tau-2*mouth(r))*i/n;
      return M.pushVert(g,r*Math.sin(a),y,LAKE.z+r*Math.cos(a));
    };
    const top=PANE_Y+.001,foot=PANE_Y-LIP-.02;
    LAKE.rings.forEach(([r0,r1,hex],k)=>{
      // The middle ring is the black one.
      const color=k===1?BL.math.hexToRgb(hex):frost,emissive=k===1?.2:.62;
      for(let i=0;i<n;i++)M.face(g,[point(r1,i,top),point(r1,i+1,top),point(r0,i+1,top),point(r0,i,top)],color,{emissive});
    });
    g.castShadow=false;
    // The ice alone hides the step on Canvas, which would sort the cheeks over it.
    if(lite)return mesh(g);
    for(let i=0;i<n;i++)
      M.face(g,[point(LAKE.r,i,foot),point(LAKE.r,i+1,foot),point(LAKE.r,i+1,top),point(LAKE.r,i,top)],frost,{emissive:.4});
    const cheek=(x,z,X,Z)=>M.face(g,[[x,foot,z],[x,top,z],[X,top,Z],[X,foot,Z]]
      .map(p=>M.pushVert(g,...p)),frost,{emissive:.4});
    const last=LAKE.z-LAKE.r*Math.cos(mouth(LAKE.r));
    for(const {za,zb,side,ia,ib,oa,ob} of spans){
      const end=Math.min(zb,last);
      if(side>0)cheek(oa,za,ob,end);else cheek(-ob,end,-oa,za);
      if(!ia && !ib)continue;
      if(side>0)cheek(ib,zb,ia,za);else cheek(-ia,za,-ib,zb);
    }
    // Set the lip inside the cut, away from the return at the same x.
    const rim=half-.018;
    cheek(rim,REAR,rim,near);cheek(-rim,near,-rim,REAR);
    // The code return closes the pickup end. A second cap here would
    // occupy the same plane as the moving glyphs.
    cheek(-half,near,-CHANNEL_HALF,near);cheek(CHANNEL_HALF,near,half,near);
    return mesh(g);
  };
  // In both renderers instance matrices already contain world positions.
  // Only translate them. Keep the orientation of every falling cell intact.
  const ceilingBatch=(cargo,source)=>{
    const {geometry,instanceData:data,cullSphere:s}=source,{x,y}=cargo.position;
    const node=S.createNode({geometry,instanceData:new Float32Array(data.length),instanceCount:0,instanceVersion:-1,
      fixedInstanceCapacity:true,sightHidden:true,cullSphere:[x+s[0],y+s[1],s[2],s[3]]});
    S.addChild(cargo,node);
    return node;
  };
  const syncBatch=(cargo,source,node)=>{
    const count=source.instanceCount,version=source.instanceVersion;
    const first=node.instanceVersion===version?node.instanceCount:0;
    node.instanceCount=count;node.instanceVersion=version;
    if(first>=count)return;
    const data=source.instanceData,out=node.instanceData,{x,y}=cargo.position;
    for(let k=first*20;k<count*20;k+=20){
      for(let i=k;i<k+20;i++)out[i]=data[i];
      out[k+12]+=x;out[k+13]+=y;
    }
  };
  // Glaze the exposed edge of the step, including the open pickup hatch
  // where the upstairs pane ends. The rollers sit just above this glass.
  const wellGlass=()=>{
    const g=M.geometry(),tint=BL.math.hexToRgb("#a7ced9"),y=PANE_Y+DROP;
    const face=(...points)=>M.face(g,points.map(p=>M.pushVert(g,...p)),tint,{emissive:.47});
    const wall=(a,z,b,Z)=>face([a,PANE_Y,z],[b,PANE_Y,Z],[b,y,Z],[a,y,z]);
    wall(-half,near,half,near);
    wall(half,REAR,-half,REAR);
    const far=BL.pokerGlacier.hatchNear;
    face([-half,y,REAR],[-half,y,far],[half,y,far],[half,y,REAR]);
    g.glassOpacity=.065;g.glassGrazing=.32;g.castShadow=false;
    return g;
  };
  const buildSteps=function* (add,lite,slice,cx,top,rear,front,indexRoof){
    yield* glacier(add,lite,slice,cx,top,rear,front,indexRoof);
    const bed=add(null,cx,top+TURN,0),packets=[];
    bed.rotation.z=Math.PI;
    const cargo=add(null,cx,top-LIP-CODE_BED,0);
    BL.pokerGlacier.lowerPress(cargo,lite);
    // Keep the hall's floor, just over the bed, behind it on Canvas.
    const lay=(geometry,x,z,bias)=>{
      const node=S.createNode({geometry,position:{x,y:0,z}});
      if(lite)node.depthBias=bias;
      S.addChild(bed,node);return node;
    };
    lay(surround(lite),0,0,-1.8);
    const basin=F.poolBed(M.geometry(),LAKE,F.lakeSectors(lite));
    basin.castShadow=false;
    lay(mesh(basin),0,0,-1.5);
    // Share the fixed tree's local poses. The two frames own separate
    // world matrices, visibility and drawing order.
    const moving=[];
    const reflect=(parent,source,bias)=>{
      const {position,rotation,scale,geometry}=source;
      const node=S.createNode({position,rotation,scale,geometry});
      if(lite)node.depthBias=bias;
      S.addChild(parent,node);
      if(source.trackFrame)node.geometry=mesh(BL.pokerGalleryLifts.iceTrim(geometry));
      moving.push({source,node});
      for(const child of source.children)reflect(node,child,bias);
      return node;
    };
    let waves=null,pile,overflow;
    const bind=channel=>{
      for(const {start,skin} of channel.lining)lay(skin,0,start,-1.5).quaternion=BL.pokerHall.codeRotation();
      for(const end of channel.ends)reflect(bed,end,-1.5);
      // Use the exact floor outlines, cut from the same ice as the piers.
      const lock=lay(null,0,channel.lock.position.z,-1.8);
      lock.position.y=channel.lock.position.y+DROP;
      const rim=S.createNode({geometry:BL.pokerGlacier.galleryIce(BL.pokerGalleryLifts.iceTrim(channel.lock.children[0].geometry),lite)});
      S.addChild(lock,rim);
      reflect(lock,channel.lock.children[1],-1.8);
      lay(wellGlass(),0,0,-1.8);
      reflect(cargo,channel.rail,-2);
      pile=ceilingBatch(cargo,channel.pile);
      overflow=ceilingBatch(cargo,channel.overflow);
      lay(BL.pokerGlacier.galleryIce(BL.pokerGalleryLifts.iceTrim(channel.frame),lite),0,0,-1.8);lay(channel.pane,0,0,-1.8);
      // The same ripples run on this lake, about its own centre.
      const source=channel.waves;
      waves={...source,data:new Float32Array(source.data.length),surface:new Float32Array(source.surface)};
      waves.surface[0]=cx;
      lay({...channel.pool,lakeWaves:waves,lakeClear:new Float32Array([cx,...channel.clear])},LAKE.x,LAKE.z,-1.6);
      lay(channel.cover,LAKE.x,LAKE.z,-1.8);
      for(const p of channel.packets){
        const node=reflect(cargo,p.n,-2.1);
        node.position={x:0,y:0,z:0};
        packets.push(node);
      }
    };
    const update=(channel,time,calm,painted)=>{
      if(!painted)channel.paint(time,calm);
      const source=channel.waves;
      waves.count=source.count;waves.surface[3]=source.surface[3];
      for(let i=0;i<source.count*4;i+=4){
        waves.data[i]=cx+source.data[i];
        for(let k=1;k<4;k++)waves.data[i+k]=source.data[i+k];
      }
      for(let i=0;i<moving.length;i++){
        const {source,node}=moving[i];
        node.visible=source.visible;node.glow=source.glow;
        if(!source.trackFrame)node.geometry=source.geometry;
      }
      for(let i=0;i<packets.length;i++){
        const node=packets[i],p=channel.packets[i].n,{x,y,z}=p.position;
        // The inverted lake still launches from its molten surface. Settle
        // onto the upright lane before reaching the first straight section.
        const lake=Math.min(1,Math.max(0,(z-F.gallery.OUTLET)/(LAKE.z-F.gallery.OUTLET)));
        node.position.x=x;node.position.z=z;
        node.position.y=y+lake*(PANE_Y+CODE_BED-2*y);
        // Stop drawing a full well’s submerged packets at the clear bottom.
        if(z<near && y-p.scale.y/2< -depth)node.visible=false;
      }
      syncBatch(cargo,channel.pile,pile);
      syncBatch(cargo,channel.overflow,overflow);
    };
    return {bind,update,bed,cargo,packets,get pile(){return pile;},get overflow(){return overflow;},ripples:()=>waves};
  };
  BL.pokerCeiling=Object.freeze({buildSteps,underside,shelf,RISE,LIP,LID,REAR});
})();
