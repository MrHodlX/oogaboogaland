// Two banks of three private suites above the open aquarium lounge. All extents are hall metres.
(() => {
  "use strict";
  const BL=window.BL,M=BL.models,S=BL.scene;
  const lift=BL.pokerGalleryLifts,{upper,lower,top}=lift;
  const east=lift.hall,west=-east-BL.pokerFloor.WEST_EXTENSION,rear=lift.rear,front=46,clearance=top-upper;
  // Walk the iceberg clockwise, leaving the mouths of the two landings
  // open. Each reach is a window. The north cut bows south of the two
  // nearest epoch sockets, keeping the channel and both landing axes fixed.
  const north=[[west,rear],[-21,-38.55],[-13,-34.7],[3,-34.1],[16,-38.2],[east,rear]];
  const starboard=[[east,lift.front],[21.65,-16],[east,-12],[22.84,-3],[east,8],[east,12],
    [16.3,21],[21.6,31],[18.8,41]];
  const south=[[18.8,41],[10.2,45.64],[1.9,43.35],[-8.6,46],[-21,44.9],[-30.8,41]];
  const port=[[-30.8,41],[-34.3,34],[-29.4,23],[-30.5,18],[west,12],[-34.72,1],[west,-12],
    [-33.62,-17],[west,lift.front]];
  const shore=[];
  for(const side of [north,starboard,south,port]){
    for(let i=1;i<side.length;i++){
      const [x,z]=side[i-1],[X,Z]=side[i],dx=X-x,dz=Z-z,len=Math.hypot(dx,dz);
      shore.push({x,z,X,Z,nx:-dz/len,nz:dx/len,len,north:side===north});
    }
  }
  // A horizontal slice has exactly two ends between the landing and
  // the southern lookout. The caps each have one depth per x.
  const bound=(side,p,k)=>{
    const end=side.length-1,forward=side[0][k]<side[end][k];
    for(let i=1;i<=end;i++){
      const a=side[i-1],b=side[i];
      if(i===end || (forward?p<=b[k]:p>=b[k]))
        return a[1-k]+(b[1-k]-a[1-k])*(p-a[k])/(b[k]-a[k]);
    }
  };
  // Distance along the south face from the gallery axis, turning north
  // on each flank. The basalt and the flowing channels use the same cut.
  const volcanicEdge=s=>{
    const side=Math.sign(s),d=Math.abs(s),corner=side>0?starboard[starboard.length-1]:port[0];
    const run=d-Math.abs(corner[0]-cx);
    if(run<=0)return [s+side*.93*Math.max(0,1+run/4),bound(south,cx+s,0)+.93];
    const z=corner[1]-run;
    return [bound(side>0?starboard:port,z,1)-cx+side*.93,z+.93*Math.max(0,1-run/4)];
  };
  const onDeck=(x,z)=>{
    if(z<rear || z>front)return false;
    if(z<=lift.front)return x> -12-lift.edge && x<lift.edge &&
      (x<=west || x>=east || z>=bound(north,x,0));
    if(z>=41)return x>=port[0][0] && x<=starboard[starboard.length-1][0] && z<=bound(south,x,0);
    return x>=bound(port,z,1) && x<=bound(starboard,z,1);
  };
  const clearShore=(x,z,r)=>{
    for(let i=0;i<shore.length;i++){
      const e=shore[i],dx=x-e.x,dz=z-e.z,d=dx*e.nx+dz*e.nz;
      if(Math.abs(d)>r)continue;
      const s=dx*e.nz-dz*e.nx;
      if(s>=-r && s<=e.len+r)return false;
    }
    return true;
  };
  // All six B1 thresholds meet their original network door elevation. Below
  // the slab, public space uses actual world heights. Interpolate through
  // the slab for a continuous lift ride or flight through the atrium.
  const doorY=-7.8,ratio=(doorY-lift.slab)/(upper-lift.slab);
  const inShaft=(x,z)=>onDeck(x,z) || lift.inBank(x,z);
  const wireY=(x,y,z)=>y>=-3.2 || y<=lift.slab || !inShaft(x,z)?y:
    y>=upper?-3.2+(y+3.2)*4.6/11.2:lift.slab+(y-lift.slab)*ratio;
  const worldY=(x,y,z)=>y>=-3.2 || y<=lift.slab || !inShaft(x,z)?y:
    y>=doorY?-3.2+(y+3.2)*11.2/4.6:lift.slab+(y-lift.slab)/ratio;
  const bays=[],suites=[],solids=[],lintels=[],rim=[],cx=-6,rx=7.5,rz=13.5,tau=2*Math.PI;
  // The railing, the edge of the stone and the floor query share the same facets.
  for(let i=0;i<64;i++){
    const a=i*tau/64,c=Math.cos(a),s=Math.sin(a),k=Math.max(Math.abs(c),Math.abs(s));
    // A broader southern shoulder narrows into the north screen.
    // Keep the collision contour convex and both control stations on axis.
    const reach=rx+1.14*s+.96*s*s;
    rim.push({x:cx+reach*c,z:rz*s,outerX:cx+10*c/k,outerZ:14*s/k});
  }
  for(let i=0;i<rim.length;i++){
    const p=rim[i],q=rim[(i+1)%rim.length],dx=q.x-p.x,dz=q.z-p.z,len=Math.hypot(dx,dz);
    p.nx=dz/len;p.nz=-dx/len;
  }
  const inside=(x,z)=>{
    if(Math.abs(x-cx)>=rx+1 || Math.abs(z)>=rz)return false;
    for(let i=0;i<rim.length;i++){
      const p=rim[i];
      if((x-p.x)*p.nx+(z-p.z)*p.nz>=0)return false;
    }
    return true;
  };
  // How far a point stands in from the atrium's edge, negative out on the deck.
  const rimDepth=(x,z)=>{
    let depth=Infinity;
    for(let i=0;i<rim.length;i++){const p=rim[i];depth=Math.min(depth,(p.x-x)*p.nx+(p.z-z)*p.nz);}
    return depth;
  };
  const crossesRim=(ax,az,bx,bz,r)=>{
    if(Math.min(ax,bx)>cx+rx+1+r || Math.max(ax,bx)<cx-rx-1-r ||
      Math.min(az,bz)>rz+r || Math.max(az,bz)<-rz-r)return false;
    let start=0,end=1;
    for(let i=0;i<rim.length;i++){
      const p=rim[i],a=(ax-p.x)*p.nx+(az-p.z)*p.nz-r,b=(bx-p.x)*p.nx+(bz-p.z)*p.nz-r;
      if(a>=0 && b>=0)return false;
      if(a>=0)start=Math.max(start,a/(a-b));
      if(b>=0)end=Math.min(end,a/(a-b));
      if(start>=end)return false;
    }
    return true;
  };
  const rect=(x0,x1,z0,z1,y)=>({x:(x0+x1)/2,z:(z0+z1)/2,hx:(x1-x0)/2,hz:(z1-z0)/2,y});
  for(const left of [true,false]){
    const y=upper,x0=left?west:6,x1=left?-18:east,door=left?x1:x0,sign=left?-1:1,x=(x0+x1)/2;
    bays.push({x0,x1,door,sign,x,y});
    const {aRail,bRail,seats}=BL.pokerSuiteArt;
    solids.push(rect(x-aRail,x+aRail,-bRail,bRail,y));
    for(const s of seats)solids.push(rect(x+s.x-.45,x+s.x+.45,s.z-.45,s.z+.45,y));
  }
  // Each bay has one shared shell. A door's inward normal also defines its
  // entry plane, sliding direction and the way back from its private table.
  const {width,height}=BL.pokerSuiteArt,doorHalf=width/2;
  for(const theme of BL.pokerSuiteArt.rooms)for(const bay of bays){
    const {dz}=theme;
    const {x,door,sign,y,x0,x1}=bay,dx=dz?0:sign,px=dz?x:door,pz=-12*dz;
    const id=suites.length;
    suites.push({...bay,id,dx,dz,px,pz,yaw:Math.atan2(-dx,-dz),theme,
      place:"p"+(id+1),zone:"emberden-p"+(id+1),name:theme.title+(sign<0?" West":" East"),label:"Poker Suite P"+(id+1)});
    const panel=(a,b)=>dz?rect(x+a,x+b,pz-.15,pz+.15,y):rect(door-.15,door+.15,a,b,y);
    const extent=dz?(x1-x0)/2:12;
    solids.push(panel(-extent,-doorHalf),panel(doorHalf,extent));
    lintels.push({...panel(-doorHalf,doorHalf),top:y+height,span:doorHalf});
  }
  // What a jumper or flyer keeps clear of in the atrium: the slab's edge and its rail, and the quantum computer hanging in
  // the middle (poker-quantum.js), with room to pass down every side of it.
  const SLAB=lift.slab, RAIL=upper+1, HEAD=2.2, EDGE=.07;
  const soffit=(x,z,r=0)=>{
    const d=Math.hypot(x-cx,z)-r;
    const machinery=d<5?BL.pokerQuantum.clearance(d):0;
    const ice=z<front+r && z>rear-r && Math.abs(x-cx)<12+r;
    return top-Math.max(machinery,ice?2.63:-BL.pokerCeiling.shelf(z-r));
  };
  // Two facing crescent sofas flank each pair of cocktail tables.
  // Walkers can cross the upholstery and step down on the other side.
  const furniture=[],lounges=[cx-15,cx+15],seatZ=33;
  const furnish=(kind,x,y,z,yaw,hx,hz)=>{
    const solid=rect(x-hx,x+hx,z-hz,z+hz,y);
    furniture.push({kind,x,y,z,yaw,solid,c:Math.cos(yaw),s:Math.sin(yaw)});
  };
  const {radius,spacing}=BL.pokerGalleryArt;
  for(const y of [upper,lower])for(const x of lounges){
    for(const side of [-1,1]){
      furnish("sofa",x+side*radius,y,seatZ,side<0?Math.PI:0,2.6,4.68);
      // Leave three aisles at either end of the circle. Each chair
      // faces the centre and sits on the arc of the sofa cushions.
      for(const k of [-1,1]){
        const yaw=side*Math.PI/2+k*spacing;
        furnish("armchair",x+radius*Math.cos(yaw),y,seatZ-radius*Math.sin(yaw),yaw,.93,.93);
      }
      furnish("lowTable",x,y,seatZ+side*1.87,0,.84,.84);
    }
  }
  const walkHeight=(x,z,y)=>{
    if(y===lower && z<24)return BL.pokerSlotMachine.walkHeight(x,z);
    if(Math.abs(z-seatZ)>radius+1.35)return y;
    let h=0;
    for(const f of furniture){
      if(f.y!==y || Math.abs(x-f.x)>f.solid.hx+.42 || Math.abs(z-f.z)>f.solid.hz+.42)continue;
      const dx=x-f.x,dz=z-f.z;
      if(f.kind==="lowTable"){
        if(dx*dx+dz*dz<.84*.84)h=Math.max(h,.45);
        continue;
      }
      const sofa=f.kind==="sofa",r=sofa?radius:0,u=dx*f.c-dz*f.s+r,v=dx*f.s+dz*f.c;
      const a=Math.abs(Math.atan2(v,u)),d=Math.hypot(u,v)-r,end=sofa?3*spacing:1.99;
      // Two narrow steps at the back keep a rear approach below
      // the normal walking step even at the tallest padded section.
      if(d>1.32 || sofa && (d<-.55 || a>end+.12) || !sofa && a>end && d>.76)continue;
      let top=.49;
      if(d>(sofa?.24:.48) && a<end+.08){
        const edge=Math.max(d-.93,(a-end)*(r+.7));
        const rise=1.34-(sofa?.13:.55)*(a/end)**4;
        top=edge>.19?.46:edge>0 || d<(sofa?.38:.57)?Math.min(.91,rise):rise;
      }else if(sofa && a>end-.032)top=.81;
      h=Math.max(h,top);
    }
    return y+h;
  };
  // Mounting and headroom use the same footprint. Both ends of the upper
  // centreline stay open for the transaction channel.
  const fixtures=[];
  const fixture=(x,y,z,scale)=>fixtures.push({x,y,z,scale,radius:5.08*scale,bottom:y+clearance-2.23*scale});
  for(const y of [upper,lower])for(const x of lounges)fixture(x,y,seatZ,1);
  for(const z of [-22,24])fixture(cx,lower,z,.88);
  for(const q of bays)fixture(q.x,q.y,0,.93);
  const lightCeiling=(x,z,y,r)=>{
    for(const f of fixtures){
      if(y===f.y && (x-f.x)**2+(z-f.z)**2<(r+f.radius)**2)return f.bottom;
    }
    return Infinity;
  };
  // The suites have table lamps. Below them the side windows cast
  // a broad, cool wash across the open ice.
  const floorLamps=[upper,lower].map(y=>new Float32Array([
    cx,y+6,0,21,1.48,2.04,2.36,0,
    y===upper?(west-18)/2:west+3,y+3.3,0,y===upper?12:17,1.14,1.9,2.35,0,
    y===upper?(east+6)/2:east-3,y+3.3,0,y===upper?12:17,1.14,1.9,2.35,0,
    cx,y+4.3,-22,16,1.14,1.9,2.35,0,
    // Only the lounge has floor channels. B1 catches the glow of the
    // overhead pool, with cool spill from the ice on either side.
    // The lounge's lamps over the lava are near white at head height: the lava
    // glows by itself, and a red lamp turns every Ooga beside it one flat red.
    ...(y===upper?[
      cx,top-1.2,29,8,4.38,.89,.13,0,
      cx-6,y+4,25,13,.63,1.1,1.55,0,
      cx+6,y+4,25,13,.63,1.1,1.55,0
    ]:[
      cx,y+3,17,18,2.6,3,3.2,0,
      cx-4.5,y+3,29,18,2.6,3,3.2,0,
      cx+5.9,y+3,29,18,2.6,3,3.2,0
    ]),
    cx,y+2.4,45.6,24,...(y===upper?[4.8,1.02,.16]:[2.5,2.5,2.4]),0,
    west+7,y+4,-24,14,1.2,1.44,1.56,0,
    east-7,y+4,-24,14,1.2,1.44,1.56,0
  ]));
  // Between the floors a flyer's lamps ease from one set to the other.
  const airLamps=new Float32Array(floorLamps[0].length);
  const between=feet=>(feet-lower-5)/(upper-lower-7);
  const lighting=feet=>{
    const t=between(feet);
    if(t<=0 || t>=1)return floorLamps[t<=0?1:0];
    for(let i=0;i<airLamps.length;i++)airLamps[i]=floorLamps[1][i]+(floorLamps[0][i]-floorLamps[1][i])*t;
    return airLamps;
  };
  // The least light on any side of an Ooga. The lounge's is higher, so one seen from its shaded side stays clear.
  const fillAt=feet=>.5-.15*Math.max(0,Math.min(1,between(feet)));
  // Select the supporting slab throughout the air above it. The center opens to the lower lounge.
  const levelAt=y=>y<lower-.40 || y>=top ? -Infinity : y<upper-.40 ? lower : upper;
  const floorAt=(x,z,y)=>{
    if(!onDeck(x,z))return -Infinity;
    const level=levelAt(y);
    return level===upper && inside(x,z) ? lower : level;
  };
  // The architectural ceiling is measured independently of the fitted lights.
  const ceilingAt=(x,z,feet)=>{
    const floor=floorAt(x,z,feet);
    if(floor===-Infinity)return Infinity;
    return floor===lower && !inside(x,z)?SLAB:soffit(x,z);
  };
  const overheadAt=(x,z,feet,r)=>Math.min(ceilingAt(x,z,feet),lightCeiling(x,z,floorAt(x,z,feet),r));
  // The ceiling over a body of radius r and height h: lower under a doorway's head, the slab's edge and the hanging machine.
  const headroomAt=(x,z,feet,r,h,room=-1)=>{
    let ceiling=overheadAt(x,z,feet,r);
    if(ceiling===Infinity)return ceiling;
    const floor=floorAt(x,z,feet);
    if(room>=0 && suites[room].theme.dz!==1 && floor===upper)
      ceiling=Math.min(ceiling,upper+BL.pokerSuiteArt.lid);
    for(const f of lintels)if(f.y===floor && feet<f.top && Math.abs(x-f.x)<f.hx+r && Math.abs(z-f.z)<f.hz+r)ceiling=Math.min(ceiling,f.top);
    if(floor===lower){
      // Only for a head coming up under the edge: one dropping past it from the balcony is never pulled down.
      if(feet+h<SLAB+.3 && ceiling>SLAB && rimDepth(x,z)<r+EDGE)ceiling=SLAB;
    }
    return Math.min(ceiling,soffit(x,z,r));
  };
  // Called on a supported gallery floor, with the walker's feet in hall coordinates.
  const areaAt=(x,z,y,room=-1)=>{
    y=floorAt(x,z,y);
    if(z>=26)return "Whale Gallery";
    if(room>=0 && y===upper)return suites[room].label;
    return y===lower?"Aquarium Lounge":"Upper Poker Gallery";
  };
  // Side windows stop at the landings. The glass turns out to sea here
  // instead of cutting the checkered landing off from the main floor.
  for(const y of [upper,lower]){
    solids.push(rect(-12-lift.edge,west,lift.front-.1,lift.front,y),rect(east,lift.edge,lift.front-.1,lift.front,y));
  }
  const clearRim=(ax,az,bx,bz,feet,y,r)=>{
    if(y>lower+1){
      // Anyone who came down against the rail can still step away from it.
      if(feet<RAIL && crossesRim(ax,az,bx,bz,r+EDGE)){
        const from=rimDepth(ax,az);
        if(from<=-r-EDGE || rimDepth(bx,bz)>=from || crossesRim(ax,az,bx,bz,0))return false;
      }
    } else if(feet+HEAD>SLAB && feet<RAIL && inside(ax,az)){
      const to=rimDepth(bx,bz);
      if(to<r+EDGE && to<rimDepth(ax,az))return false;
    }
    return true;
  };
  // The rail and refrigerator constrain the player alone. Leave the
  // horizontal orbit intact, including when it crosses the atrium.
  const galleryView=(p,feet)=>{
    const r=.22,roof=top+3*Math.max(0,feet-upper-2);
    let lid=lower+clearance+3*Math.max(0,feet-lower-2);
    // The central opening has no intermediate ceiling. Ease out the
    // height limit near its edge so an orbit never jumps a storey.
    if(lid<roof && p.y>lid-r){
      const k=Math.max(0,Math.min(1,(rimDepth(p.x,p.z)+2)/2));
      lid+=(roof-lid)*k*k*(3-2*k);
    }
    p.y=Math.max(lower+r,Math.min(p.y,Math.min(roof,lid)-r));
  };
  // A player still collides with the ice even when the camera passes through.
  const clear=(ax,az,bx,bz,y,r,occupied=null,head=r)=>{
    const feet=y;
    y=floorAt(ax,az,y)===lower?lower:levelAt(y);
    if(y===-Infinity)return false;
    if(!(onDeck(bx,bz) || lift.inBank(bx,bz)) || !clearShore(bx,bz,r+.14))return false;
    for(const f of lintels)if(f.y===y && feet+head>f.top-f.span && BL.pokerModels.crosses(ax,az,bx,bz,r,f)){
      const d=Math.min(f.span,r+Math.abs(f.hx>f.hz?bx-f.x:bz-f.z));
      if(feet+head>f.top-f.span+Math.sqrt(f.span*f.span-d*d))return false;
    }
    if(y===lower && !BL.pokerSlotMachine.clear(ax,az,bx,bz,feet,r))return false;
    if(!clearRim(ax,az,bx,bz,feet,y,r))return false;
    if(feet+head>y+clearance-2.23 && feet+head>lightCeiling(bx,bz,y,r))return false;
    if(feet+head>top-22.04){
      const to=soffit(bx,bz,r);
      if(feet+head>to && to<soffit(ax,az,r))return false;
    }
    for(const f of solids)if(f!==occupied && Math.abs(f.y-y)<.4 && BL.pokerModels.crosses(ax,az,bx,bz,r,f))return false;
    return true;
  };
  // The same lens medium as the Genesis Vault. Sample in each bay's
  // local frame so the mineral effect ends at the outside of the ice.
  const galleryMedium=(walls,roof,doors)=>{
    const m={min:[0,0,0],max:[0,0,0],strength:0,light:1,grain:null};
    return ({x,y,z},grain)=>{
      if(y<lower || y>lift.soffit)return null;
      let depth=0,lo=lower,hi=lift.soffit;
      if(onDeck(x,z) || lift.inBank(x,z) && z>=rear && !lift.inWell(x,z)){
        if(y>=SLAB && y<=upper && !inside(x,z)){
          lo=SLAB;hi=upper;depth=Math.min(y-lo,hi-y);
        }
      }
      // The eye can enter a hanging fold metres before it reaches the slab.
      // Look up from clear air at the rendered surface, including the near plane.
      if(y>top-5 && !lift.inWell(x,z)){
        const slab=onDeck(x,z)?top+BL.pokerCeiling.shelf(z):lift.inBank(x,z) && z>=rear?top:Infinity;
        lo=Math.min(slab,roof.ceilingAt(x,z,upper,.09))-.09;
        // The decorated ceiling encloses the same ice as the upper slab.
        if(doors.length===suites.length && Math.abs(z)<12 && onDeck(x,z))for(let i=0;i<bays.length;i++){
          const bay=bays[i];
          if(x>bay.x0 && x<bay.x1 && !doors[i].room.visible)lo=Math.min(lo,upper+BL.pokerSuiteArt.lid-.09);
        }
        depth=Math.min(y-lo,hi-y);
        if(depth<=0){lo=lower;depth=0;}
      }
      for(let i=0;i<walls.length;i++){
        const w=walls[i];
        if(y<w.y || y>w.lid)continue;
        const u=((x-w.x)*w.dx+(z-w.z)*w.dz)/(w.length*w.length);
        if(u<0 || u>1)continue;
        const d=((x-w.x)*w.dz-(z-w.z)*w.dx)/w.length;
        if(d<-.3 || d>2.4)continue;
        const a=2*u-1,b=2*((y-w.y)/(w.lid-w.y)-.45),t=Math.atan2(b,a);
        const edge=.81+.038*Math.sin(5*t+w.seed)+.021*Math.cos(9*t-w.seed)+.017*Math.sin(15*t+w.z);
        const k=w.shaft?1:Math.max(0,Math.min(1,5*(Math.cbrt(Math.abs(a**3)+Math.abs(b**3))-edge)));
        const thick=Math.min(d-.58+.7*k,.86+1.13*k-d,u*w.length,(1-u)*w.length);
        if(thick>depth){depth=thick;lo=w.y;hi=w.lid;}
      }
      if(Math.abs(z)<12.14 && y>upper && y<top){
        for(const f of solids){
          if(f.y!==upper || f.hx>.2 && f.hz>.2)continue;
          depth=Math.max(depth,Math.min(f.hx-Math.abs(x-f.x),f.hz-Math.abs(z-f.z)));
        }
      }
      if(depth<=0)return null;
      const k=Math.min(1,depth/.14),r=.47+depth*2.3,south=Math.max(0,Math.min(1,(z-4)/24));
      m.min[0]=x-r;m.min[1]=lo;m.min[2]=z-r;
      m.max[0]=x+r;m.max[1]=hi;m.max[2]=z+r;
      m.strength=k*k*(3-2*k);m.grain=grain;
      m.light=(.79+.17*(y-lower)/-lower)*(1-.67*south*south*(3-2*south));
      return m;
    };
  };
  // The Hangar's wrapping field, with two currents straddling the atrium.
  // Each spark carries its own soft halo in the same draw as its hot core.
  const airCurrent=(root,ice,lite)=>{
    const rand=BL.math.mulberry32(ice?911:2121),count=lite?120:740,span=38;
    const seed=new Float32Array(count*5),data=new Float32Array((count+2)*20);
    for(let i=0;i<seed.length;i++)seed[i]=rand();
    const node=S.createNode({geometry:BL.pokerIce.fleck(ice,lite),instanceData:data,instanceCount:count+2,
      drawInstanceCount:0,instanceVersion:0,fixedInstanceCapacity:true,sightHidden:true});
    S.addChild(root,node);
    const wrap=(x,c)=>x-span*Math.floor((x-c)/span+.5);
    const view=new Float32Array(16),up={x:0,y:1,z:0};
    let used=0;
    const put=(x,y,z,size,angle,alpha)=>{
      const o=20*used++,a=size*Math.cos(angle),b=size*Math.sin(angle);
      for(let j=0;j<3;j++){
        const r=view[4*j],u=view[4*j+1];
        data[o+j]=a*r+b*u;data[o+j+4]=a*u-b*r;data[o+j+8]=view[4*j+2];
      }
      data[o+12]=x;data[o+13]=y;data[o+14]=z;data[o+15]=data[o+16]=1;
      data[o+18]=-1-alpha;
    };
    // Keep the lights on the same paths as the two brightest drifting flecks.
    // They cast onto the stone without a lamp for every particle.
    const update=(camera,t,lights,offset,floor)=>{
      const eye=camera.position;
      node.visible=ice?eye.z<30:eye.z> -28;
      if(!node.visible)return offset;
      BL.math.mat4.lookAt(view,eye,camera.target,camera.up || up);
      used=0;
      for(let i=0;i<count;i++){
        const k=5*i,p=tau*seed[k],a=p+t*(.52+seed[k+1]*.72);
        const z=wrap(seed[k+2]*span+.65*Math.cos(.73*a),eye.z);
        const weight=Math.min(1,(ice?11-z:z+9)/20);
        if(weight<=0 || z<=rear+.6 || z>=front-.55)continue;
        const u=seed[k+3]+t*(ice?-.027:.043)*(.61+seed[k+1]);
        const age=u-Math.floor(u);
        const lift=ice?1-age:age;
        const x=wrap(seed[k+4]*span+.7*Math.sin(a)+.33*Math.sin(.52*z+.61*t),eye.x);
        if(x<=west+.4 || x>=east-.4 || Math.abs(z)<12.3 && Math.abs(x-cx)>11.8)continue;
        const y=floor+.25+10.95*age+.16*Math.sin(a*1.31);
        const dx=x-eye.x,dy=y-eye.y,dz=z-eye.z,d2=dx*dx+dy*dy+dz*dz;
        const fade=Math.min(1,(d2-.8)*.38,(360-d2)*.008,lift*11,(1-lift)*6);
        if(fade<=0)continue;
        const flash=.5+.5*Math.cos(2.38*a+p),size=((ice?.22:.15)+.36*seed[k+1]**3)*(.84+.35*flash);
        put(x,y,z,size,ice?a*.52:.56*Math.sin(a)+.31*Math.cos(2*a),weight*fade*(.49+.51*flash));
      }
      for(let j=0;j<2;j++){
        const a=t*.65+j*3.8,x=cx+(j?1:-1)*(2.8+1.07*Math.cos(a));
        const y=floor+1.27+.72*Math.sin(a*1.4),z=(ice?-17:20)+(ice?-9:15)*j+2*Math.sin(a*.7);
        const glow=.79+.19*Math.sin(2.3*a);
        const d2=(eye.x-x)**2+(eye.y-y)**2+(eye.z-z)**2;
        if(d2>=400)continue;
        const fade=Math.min(1,(400-d2)*.008);
        if(d2>1)put(x,y,z,.73,a,glow*fade*Math.min(1,d2-1));
        lights[offset]=x;lights[offset+1]=y;lights[offset+2]=z;lights[offset+3]=4.5;
        // Like the lamps over the lava, an ember in the lounge casts no red.
        const pale=floor===lower;
        lights[offset+4]=glow*fade*(ice?.43:pale?2.4:4.9);
        lights[offset+5]=glow*fade*(ice?2.17:pale?2.04:1.22);
        lights[offset+6]=glow*fade*(ice?3.1:pale?1.63:.15);
        offset+=8;
      }
      node.drawInstanceCount=used;node.instanceVersion++;
      return offset;
    };
    return update;
  };
  // Freeze the underside of the outdoor walks. Each outer row folds
  // back into the stone above it, sharing its jagged edge with the skirt.
  const promenade=(add,lite,indexRoof)=>{
    const T=BL.pokerGlazing.TERRACE,terrace=BL.pokerTerrace;
    const g=M.geometry(),blue=BL.math.hexToRgb("#284e72"),rand=BL.math.mulberry32(17361);
    const span=terrace.halfSpan,step=lite?2.3:1.13;
    for(const side of [-1,1]){
      const edge=side<0?west:east,cols=lite?3:5,extra=lite?9:18;
      const face=(a,b,c)=>M.face(g,side>0?[a,b,c]:[a,c,b],blue,{emissive:.53});
      const join=(a,b,c,d)=>{face(a,b,c);face(a,c,d);};
      // Trace the exposed perimeter, including the return where the east
      // loggia narrows to the single walk. Keep the shaft entrance clear.
      const rim=[];
      let last;
      for(const [a,b] of [[lift.front,span],[span,T.endOut]]){
        const wide=side>0 && a<0,rows=Math.ceil((b-a)/step);
        for(let i=last?1:0;i<=rows;i++){
          // The chute wall owns the plane at the terrace edge.
          const z=a+(b-a)*i/rows+(wide && !i?.09:0),n=cols+(wide?extra:0),row=[];
          for(let k=0;k<=n;k++){
            const q=k<=cols?(T.out-east)*k/cols:T.out-east+(terrace.outer(z)-T.out)*(k-cols)/extra;
            const x=edge+side*q,t=Math.min(1,q/3.6);
            const relief=.54+.23*Math.sin(z*.83+x*.41)+.18*Math.cos(x*1.93-z*.39)+.68*rand()**3;
            const y=top-t*relief;
            const at=M.pushVert(g,x,y,z);
            row.push(at);
            if(k && last)join(last[k-1],last[k],at,row[k-1]);
          }
          if(!last)for(let k=0;k<n;k++)rim.push([row[k],0,0]);
          const corner=i===rows && (wide || b===T.endOut);
          rim.push([row[n],1,corner?1:0]);
          if(corner)for(let k=n-1;k>=(wide?cols:0);k--)rim.push([row[k],0,1]);
          last=row;
        }
      }
      let prev;
      for(const [id,dx,dz] of rim){
        const x=g.verts[id*3],y=g.verts[id*3+1],z=g.verts[id*3+2];
        const depth=.24+rand()*.74+.21*Math.sin(z*1.38+x);
        const tip=dx || dz?rand()**3:0;
        const at=(out,h)=>M.pushVert(g,x+side*dx*depth*out,h,z+dz*depth*out);
        const row=[id,at(.48,y-.1-.86*tip),at(1.23,-1.5-.64*rand()),at(.47,-.32)];
        if(prev)for(let k=1;k<row.length;k++)join(prev[k-1],prev[k],row[k],row[k-1]);
        prev=row;
      }
    }
    indexRoof(g);
    return add(BL.pokerGlacier.galleryIce(g,lite));
  };
  const buildSteps=function* (renderer){
    const slice={budget:BL.buildTasks.SLICE_MS,until:0,work:0};
    const root=S.createNode(),parts=[];
    const addTo=parent=>(geo,x=0,y=0,z=0,ry=0,sx=1,sz=1)=>{
      const n=S.createNode({geometry:geo,position:{x,y,z},rotation:{x:0,y:ry,z:0}});
      n.scale.x=sx;n.scale.z=sz;S.addChild(parent,n);return n;
    };
    const add=addTo(root);
    const box=(x0,x1,y0,y1,z0,z1,color,list=parts)=>list.push(M.box({w:x1-x0,h:y1-y0,d:z1-z0,color,emissive:.29,offset:{x:(x0+x1)/2,y:(y0+y1)/2,z:(z0+z1)/2}}));
    const mesh=BL.pokerMarble.staticMesh,lite=renderer.kind==="canvas2d";
    const face=(geo,points,color,e=.29)=>M.face(geo,points.map(p=>M.pushVert(geo,...p)),BL.math.hexToRgb(color),{emissive:e});
    // Index just the roof surfaces before packing. The two banks wind in
    // opposite directions, so face every indexed triangle down into the room.
    // Packed, as only the ice's overhead query reads it: a face needs a colour for that, here the same for all.
    const roof=BL.solidProps.create(),unseen=[0,0,0];
    const indexRoof=(g,x=0,y=0,start=0)=>{
      const verts=g.verts,faces=[];
      for(let i=start;i<g.faces.length;i++){
        const f=g.faces[i].i,a=f[0]*3;
        for(let k=2;k<f.length;k++){
          const b=f[k-1]*3,c=f[k]*3;
          const down=(verts[b]-verts[a])*(verts[c+2]-verts[a+2])-(verts[c]-verts[a])*(verts[b+2]-verts[a+2]);
          faces.push({i:down>0?[f[0],f[k-1],f[k]]:[f[0],f[k],f[k-1]],color:unseen});
        }
      }
      roof.add(S.createNode({geometry:M.packed({verts,faces}),position:{x,y,z:0}}));
    };
    // Give each ceiling one continuous projection of the vault photograph.
    // The four wings share their grain with the underside of the oval lip.
    const glacier="#6596b0",lip=M.geometry();
    root.promenade=promenade(add,lite,indexRoof);
    const framework=g=>BL.pokerGlacier.galleryIce(g,lite);
    // The open shafts expose the gallery slabs even from the terrace.
    // Draw the ice with the shaft walls while the rooms are culled.
    root.iceDeck=S.createNode();
    const deck=addTo(root.iceDeck);
    // Leave the light mounts clear. The first pair overlooks the north
    // cabinets, the second the side aisles, the last the two lava streams.
    // Within a row the cuts run west to east, like the Vault floor.
    const pair=(offset,w,z,Z)=>[-1,1].map(side=>[cx+side*offset-w,cx+side*offset+w,z,Z]);
    const back=-32.5;
    const panes=[...pair(13.4,6.1,back,lift.front),...pair(15,5.5,14.5,25.8),[cx-8,cx+8,29.3,40.5]];
    const glass=M.geometry(),rimIce=M.geometry(),bevel=M.geometry();
    for(const pane of panes)BL.pokerGlacier.viewingPane(glass,rimIce,bevel,pane,lite,(SLAB-upper)/2);
    // Keep the two faces of the glass separate for the Vault's directional
    // opacity. Only the opaque bevel can share one mesh across the slab.
    const mountPane=ice=>{
      if(ice.imageSurface){
        ice.imageSurface.atlasMin=[-60,-29-upper,-81];
        ice.imageSurface.atlasMax=[55,1-upper,46];
      }
      deck(ice,0,upper);
    };
    const bothSides=(g,part)=>{
      const underside=M.merge(g);
      for(let i=1;i<underside.verts.length;i+=3)underside.verts[i]=SLAB-upper-underside.verts[i];
      for(const f of underside.faces)f.i.reverse();
      const {paneIce}=BL.pokerGlacier;
      if(part==="bevel")mountPane(paneIce(M.merge(g,underside),lite,part));
      else{
        mountPane(paneIce(g,lite,part));
        mountPane(paneIce(underside,lite,part,true));
      }
    };
    bothSides(bevel,"bevel");
    bothSides(rimIce,"rim");
    bothSides(glass,"glass");
    // Cut both faces of B1 without changing the walkable plane or the
    // headroom below it. Only the atrium remains open to flight.
    const strip=(a,b,c,d,y)=>{
      const loop=[a,b,c,d].filter((p,i,row)=>p[0]!==row[(i+1)%4][0] || p[1]!==row[(i+1)%4][1]);
      // Replace only the south face of B2 with the carved bed below.
      if(y!==lower || a[1]<14)face(lip,loop.map(([x,z])=>[x,y,z]),glacier);
      face(lip,loop.reverse().map(([x,z])=>[x,y-.6,z]),glacier);
    };
    for(const y of [lower,upper]){
      const end=y===upper?back:lift.front;
      for(const [path,z] of [[north,end],[south,41]]){
        for(let i=1;i<path.length;i++){
          const a=path[i-1],b=path[i];
          strip(a,[a[0],z],[b[0],z],b,y);
        }
      }
      const cuts=y===upper?panes:[];
      const rows=[...new Set([-14,14,...port.map(p=>p[1]),...starboard.map(p=>p[1]),
        ...cuts.flatMap(p=>p.slice(2))])].sort((a,b)=>a-b);
      for(let i=1;i<rows.length;i++){
        const z=rows[i-1],Z=rows[i],landing=Z<=lift.front;
        let a=[landing?west:bound(port,z,1),z],b=[landing?west:bound(port,Z,1),Z];
        const c=[landing?east:bound(starboard,Z,1),Z],d=[landing?east:bound(starboard,z,1),z];
        if(z>=-14 && Z<=14){
          strip(a,b,[cx-10,Z],[cx-10,z],y);
          strip([cx+10,z],[cx+10,Z],c,d,y);
          continue;
        }
        for(const [left,right,start,stop] of cuts){
          if(z<start || Z>stop)continue;
          strip(a,b,[left,Z],[left,z],y);
          a=[right,z];b=[right,Z];
        }
        strip(a,b,c,d,y);
      }
    }
    // Return the thick ice to a thin, walkable lens beneath the processor.
    // Each radial cut meets the surrounding slab at its true outside edge.
    const lens=M.geometry(),centre=[cx,lower,0],outlets=[-2.14,2.14].map(x=>({x,r:.435}));
    const {mouths,widths,drop}=BL.pokerOceanModels,scale=lite?3:5;
    const channelDepth=bank=>{
      const h=Math.max(0,Math.min(1,.4-bank*1.5));
      return 2*drop*h*(.6+.4*h*(3-2*h));
    };
    // Keep the grooves open across the last strip of ice. The outer
    // edge uses the very same samples as the first row of the river bed.
    const outletDepth=x=>channelDepth(Math.abs(Math.abs(x)-outlets[1].x)-outlets[1].r);
    const cuts=20*scale;
    let last;
    for(let i=0;i<=72+cuts;i++){
      const south=i>=12 && i<=12+cuts;
      const a=south?Math.atan2(10,10-(i-12)/scale):(i<12?i:i-cuts+24)*tau/96;
      const c=Math.cos(a),s=Math.sin(a),k=Math.max(Math.abs(c),Math.abs(s));
      const r=(.854+.037*Math.sin(5*a)+.023*Math.cos(11*a)+.012*Math.sin(23*a))/(c**4+s**4)**.25;
      const at=(t,h)=>[cx+10*c*t,lower+h,14*s*t];
      const edge=at(r,0),cut=south?outletDepth(edge[0]-cx):0;
      const row=[at(1/k,0),edge,at(r-.023,-.16-cut),at(r+.037,-.39-.14*Math.sin(15*a)-cut),at(1/k,-.6)];
      if(south)row[0][1]-=outletDepth(row[0][0]-cx);
      row[1][1]-=cut;
      if(last){
        // Intersect each fall with the actual south rim, not the
        // rectangular boundary between the lens mesh and the slab.
        const a=last[1],b=row[1];
        if(a[2]>0)for(const outlet of outlets){
          const x=cx+outlet.x;
          if(b[0]<=x && x<a[0])outlet.z=a[2]+(b[2]-a[2])*(x-a[0])/(b[0]-a[0])-.08;
        }
        const flat=p=>[p[0],lower,p[2]];
        face(lens,[centre,flat(row[1]),flat(last[1])],"#4b93b6",.46);
        face(lens,[centre,flat(last[1]),flat(row[1])],"#4b93b6",.46);
        if(south && i>12){
          const between=(line,t)=>{
            const x=line[0][0]+t*(line[1][0]-line[0][0]);
            return [x,lower-outletDepth(x-cx),14+t*(line[1][2]-14)];
          };
          let p=last[0],q=row[0];
          const steps=Math.abs(row[0][0]-cx)<4?6:1;
          for(let j=1;j<=steps;j++){
            const u=between(last,j/steps),v=between(row,j/steps);
            face(lip,[p,u,v,q],glacier);
            p=u;q=v;
          }
        }else face(lip,[last[0],last[1],row[1],row[0]],glacier);
        for(let j=2;j<row.length;j++)face(lip,[last[j-1],last[j],row[j],row[j-1]],glacier);
      }
      last=row;
    }
    lens.glassOpacity=.43;lens.glassGrazing=.18;
    deck(framework(lens));
    // The slab opens for the transaction channel and the lake at its head. A thin
    // lid over both beds keeps the sun out of the cut.
    const soffitIce=BL.pokerCeiling.underside(west-cx,east-cx,rear,front,lite);
    const roofIce=add(BL.pokerGlacier.galleryIce(lite?soffitIce:M.merge(soffitIce,
      M.box({w:east-west,h:.012,d:front-rear,color:glacier,emissive:.29,
        offset:{x:0,y:BL.pokerCeiling.LID,z:(rear+front)/2}})),lite,cx,top),cx,top);
    // Keep the backing behind the projected channel and glacier at grazing angles.
    if(lite)roofIce.depthBias=3;
    yield* BL.buildTasks.pause(slice);
    // Erode the exposed edge of the upper floor into a low parapet.
    // A continuous cap follows the collision contour through the two pads.
    const profile=(p,i)=>{
      const chip=Math.sin(37*i),fold=Math.cos(i*.73),h=.88+.12*fold+.07*chip;
      const at=(d,y)=>[p.x+p.nx*d,upper+y,p.z+p.nz*d];
      return [[p.outerX,upper,p.outerZ],at(.24+.07*fold,0),at(.18,h-.15),
        at(.09,h),at(-.056,h-.04),at(-.083+.047*chip,.28+.11*fold),
        at(-.041*chip,-.28),at(.17+.1*fold,-.64-.17*chip),[p.outerX,SLAB,p.outerZ]];
    };
    let prev=profile(rim[0],0);
    for(let i=1;i<=rim.length;i++){
      const j=i%rim.length,row=profile(rim[j],j);
      for(let k=1;k<row.length;k++){
        face(lip,[prev[k-1],prev[k],row[k]],glacier);
        face(lip,[prev[k-1],row[k],row[k-1]],glacier);
      }
      prev=row;
    }
    const firstFold=lip.faces.length;
    for(const [a,b] of [[west,cx-10],[cx+10,east]])
      BL.pokerGlacier.galleryRoof(lip,lite,a,b,rear,front,top);
    indexRoof(lip,0,0,firstFold);
    deck(framework(lip));
    yield* BL.buildTasks.pause(slice);
    // A single exposed molten surface. Canvas splits it into dark
    // crust and an irregular incandescent seam down the middle.
    const cracks=M.geometry(),noise=BL.math.mulberry32(20091);
    // Knots are local x, z and half-width. The small rivers turn round
    // the lounge circles and join the two trunks at shared bends.
    const pigment=[];
    // Stamp each reach into one height field. Taking the deeper cut
    // at a junction keeps ridges of ice out of the middle of a river.
    const half=30*scale,stride=2*half+1,rowsZ=(front-14)*scale;
    const depth=new Float32Array((rowsZ+1)*stride);
    const carve=(x,z,r,X,Z,R)=>{
      const dx=X-x,dz=Z-z,inv=1/(dx*dx+dz*dz),reach=Math.max(r,R)+.4;
      const start=Math.ceil((Math.min(x,X)-reach)*scale),end=Math.floor((Math.max(x,X)+reach)*scale);
      const first=Math.max(0,Math.ceil((Math.min(z,Z)-reach-14)*scale));
      const last=Math.min(rowsZ,Math.floor((Math.max(z,Z)+reach-14)*scale));
      for(let j=first;j<=last;j++)for(let i=start;i<=end;i++){
        const u=i/scale-x,v=14+j/scale-z,t=Math.max(0,Math.min(1,(u*dx+v*dz)*inv));
        const bank=Math.hypot(u-t*dx,v-t*dz)-r-t*(R-r);
        const k=j*stride+half+i;
        depth[k]=Math.max(depth[k],j?channelDepth(bank):outletDepth(i/scale));
      }
    };
    const westRun=[-5.7,35,.89],eastRun=[4.2,36.5,.77];
    const westFork=[-4.9,22.4,.79],eastFork=[5.1,23.8,.86];
    const rivers=[
      [[-23.4,26.1,.43],[-19,24.7,.63],[-15,25.2,.36],[-11,23.6,.52],[-8,23.9,.31],westFork],
      [[-12.7,42.2,.43],[-8.7,40.1,.57],[-7.5,37.6,.31],westRun],
      [[-2.5,42.7,.56],[-4.9,39.2,.44],westRun,[-3.1,30.7,.6],[-3.5,27.6,.41],westFork,
        [-4.2,19.5,.61],[-2.2,16.7,.35],[-2.14,14.3,.435]],
      [[4.9,41,.46],eastRun,[6.8,32,.54],[6.6,29.6,.33],eastFork,[2.4,21.4,.57],
        [1.3,18.2,.36],[2.14,16,.58],[2.14,14.4,.435]],
      [[10.5,42.7,.36],[7,40.9,.51],[6.6,38.5,.33],eastRun],
      [[23,27.4,.43],[20.1,25,.55],[16.7,24.8,.29],[12,22.5,.49],[9.2,23.7,.36],eastFork]
    ];
    for(let i=0;i<rivers.length;i++){
      const path=rivers[i],trunk=i===2 || i===3;
      path.unshift([...volcanicEdge(mouths[i]),widths[i]]);
      if(trunk){
        const outlet=outlets[i-2];
        path.push([outlet.x,outlet.z,outlet.r]);
      }
      const end=path.length-1,steps=lite?5:9;
      let last,length=0,px,pz,pr;
      for(let j=0;j<=end*steps;j++){
        const k=Math.min(end-1,Math.floor(j/steps)),t=j/steps-k;
        const a=path[Math.max(0,k-1)],b=path[k],c=path[k+1],d=path[Math.min(end,k+2)];
        // Catmull-Rom tangent turns the whole cross section, including
        // the flow coordinates. Pin both banks to the slope at the inlet.
        const curve=h=>b[h]+.5*t*(c[h]-a[h]+t*(2*a[h]-5*b[h]+4*c[h]-d[h]+t*(3*(b[h]-c[h])+d[h]-a[h])));
        const tangent=h=>c[h]-a[h]+t*(2*(2*a[h]-5*b[h]+4*c[h]-d[h])+3*t*(3*(b[h]-c[h])+d[h]-a[h]));
        const dx=tangent(0),dz=tangent(1),inv=1/Math.hypot(dx,dz);
        const outlet=trunk && j===end*steps;
        const nx=outlet?1:-dz*inv,nz=outlet?0:dx*inv,wave=j && j<end*steps && !(trunk && k===end-1)?.064*Math.sin(j*.97+i)+.066*(noise()-.5):0;
        const x=curve(0)+wave*nx,z=curve(1)+wave*nz,r=curve(2)+wave*.53;
        if(j){
          carve(px,pz,pr,x,z,r);
          length+=Math.hypot(x-px,z-pz);
        }
        px=x;pz=z;pr=r;
        // Let a tributary tuck just under its trunk at the confluence.
        const y=-drop-(trunk || !j?0:.009),row=[];
        const crown=.075*Math.min(1,j/steps,trunk?1:end-j/steps);
        // Reserve the last part of the flow coordinate for the plunge.
        const along=Math.round(64+length*(trunk?3.6:4.5));
        if(outlet)outlets[i-2].along=along;
        for(const u of [-1,-.72,-.37,0,.33,.68,1]){
          // Bury the mesh edge under the bevel, including on tight bends.
          const offset=u*(r+(j?.1:0));
          const [X,Z]=j?[x+offset*nx,z+offset*nz]:volcanicEdge(mouths[i]+offset);
          row.push(M.pushVert(cracks,X,y+crown*(1-u*u),Z));
          if(!lite)pigment.push(Math.round((1+u)*127.5),along,16+(i+1)*32);
        }
        if(last)for(let h=1;h<row.length;h++){
          const color=h===1 || h===6?"#601b12":h===3 || h===4?"#ffba35":"#f44109";
          M.face(cracks,[last[h-1],last[h],row[h],row[h-1]],BL.math.hexToRgb(color),{emissive:1});
          if(!lite)cracks.faces[cracks.faces.length-1].water="magmaFall";
        }
        last=row;
      }
    }
    // Follow the same perimeter as the slab. Collapse the flat parts
    // of each scanline to a single quad, retaining detail at the banks.
    const bed=M.geometry(),blue=BL.math.hexToRgb(glacier),indices=new Int32Array(depth.length);
    bed.smooth=true;
    const edgeAt=(side,z)=>bound(side<0?port:starboard,Math.min(41,z),1);
    const bedPoint=(i,j)=>{
      const k=j*stride+half+i;
      if(indices[k])return indices[k]-1;
      const z=14+j/scale,x=Math.min(edgeAt(1,z),Math.max(edgeAt(-1,z),cx+i/scale));
      const id=M.pushVert(bed,x,lower-depth[k],z>41?Math.min(z,bound(south,x,0)):z);
      indices[k]=id+1;
      return id;
    };
    for(let j=0;j<rowsZ;j++){
      const z=14+j/scale,Z=z+1/scale;
      const start=Math.floor((Math.min(edgeAt(-1,z),edgeAt(-1,Z))-cx)*scale);
      const end=Math.ceil((Math.max(edgeAt(1,z),edgeAt(1,Z))-cx)*scale);
      const flat=i=>!depth[j*stride+half+i] && !depth[(j+1)*stride+half+i];
      let a=bedPoint(start,j),b=bedPoint(start,j+1);
      for(let i=start+1;i<=end;i++){
        if(i<end && flat(i-1) && flat(i) && flat(i+1) &&
          (z<41 || bound(south,cx+i/scale,0)>Z+1/scale))continue;
        const c=bedPoint(i,j+1),d=bedPoint(i,j);
        const v=bed.verts;
        if(v[a*3+2]<v[b*3+2] && v[b*3]<v[c*3])M.face(bed,[a,b,c],blue,{emissive:.29});
        if(v[d*3+2]<v[c*3+2] && v[a*3]<v[d*3])M.face(bed,[a,c,d],blue,{emissive:.29});
        a=d;b=c;
      }
      if(j%24===0)yield* BL.buildTasks.pause(slice);
    }
    deck(framework(bed));
    if(!lite)cracks.vertexPigment=new Uint8Array(pigment);
    cracks.castShadow=false;
    const veins=add(mesh(cracks),cx,lower);
    // Keep the lava above the ice in the painter’s depth sort.
    if(lite)veins.depthBias=-1.9;
    yield* BL.buildTasks.pause(slice);
    const frames=[];
    const post=(x0,x1,y0,y1,z0,z1)=>box(x0,x1,y0,y1,z0,z1,glacier,frames);
    root.ceiling=yield* BL.pokerCeiling.buildSteps(add,lite,slice,cx,top,rear+.68,front-.68,indexRoof);
    roof.sync();
    yield* BL.buildTasks.pause(slice);
    root.lattice=yield* BL.pokerGalleryArt.latticeSteps(add,lite,slice);
    for(const f of fixtures)root.lattice.mount(f.x,f.y+clearance,f.z,f.scale);
    root.quantum=yield* BL.pokerQuantum.buildSteps(add,lite,slice,cx,top,upper,rz,root.lattice.light);
    // The lift can face the reef with both gallery interiors behind it.
    // Give the ocean its own visibility without moving the deck fittings.
    // One world-space volcano spans the surface, both galleries and
    // their windows. Only the surrounding reef is streamed on approach.
    root.volcanoRoot=S.createNode();
    root.volcano=yield* BL.pokerOceanModels.caldera(addTo(root.volcanoRoot),cx,lite,slice);
    root.exterior=S.createNode();
    const crossing=BL.pokerOceanLife.buildCrossing(root.volcanoRoot,lite);
    root.ocean=BL.pokerOcean.create(crossing,root.volcano);
    yield* BL.buildTasks.pause(slice);
    const waterSteps=function* (){
      const slice={budget:1,until:performance.now()+1,work:0},outside=addTo(root.exterior);
      root.reef=yield* BL.pokerReef.buildSteps(outside,lite,slice,{west,east,rear,front});
      yield* BL.pokerOcean.buildSteps(outside,root.exterior,lite,slice,root.ocean,outlets);
    };
    root.suiteDoors=[];
    // The chairs of each bay, west then east, in the table's seat order (the three rooms of a bay share them).
    root.iceAt=galleryMedium(BL.pokerGlacier.galleryWalls(lite).walls,roof,root.suiteDoors);
    root.suiteLight=q=>floorLamps[0].set(q.theme.lamp,q.sign<0?12:20);
    const roomSteps=function* (){
      const slice={budget:1,until:performance.now()+1,work:0};
      const styles=[];
      for(const q of suites){
        yield* BL.buildTasks.pause(slice);
        const {x,y,x0,x1,door,dx,dz,px,pz,yaw,id,theme}=q,v=y+clearance;
        // Two ice skins leave an 18 cm pocket for the 12 cm panel.
        // Both jambs extend past the full stroke, even on the shorter wall.
        const frame=(a,b,h,near,far)=>{
          if(dz)post(x+a,x+b,y+h,v,pz+near,pz+far);
          else post(door+near,door+far,y+h,v,a,b);
        };
        const extent=dz?(x1-x0)/2:12;
        for(const [near,far] of [[-.15,-.09],[.09,.15]]){
          frame(-extent,-doorHalf,0,near,far);
          frame(doorHalf,extent,0,near,far);
        }
        frame(-doorHalf,doorHalf,height,-.15,.15);
        // Break up the surrounding ice above and beside the cut. The folds
        // taper back into the opening and never cross the walking line.
        const rock=M.geometry(),fill=M.geometry(),n=lite?12:30;
        let last;
        for(let j=0;j<=n;j++){
          const u=extent*(2*j/n-1),fold=.5+.5*Math.sin(4*u+id),k=Math.min(1,Math.max(0,(Math.abs(u)-doorHalf-.8)/2));
          const row=[[0,.17],[.75+fold,.23],[3.4+fold,.16],[6.6+.39*fold,.16],[8.2+fold,.34],[clearance,1+fold]]
            .map(([h,d])=>{
              const relief=Math.max(k,1-Math.abs(u)/doorHalf);
              const r=d+relief*(.06+.34*Math.sin(h*4+u*6)**2);
              return [px-dz*u-dx*r,y+h,pz+dx*u-dz*r];
            });
          if(last)for(let i=1;i<row.length;i++){
            // Keep the missing faces of this same ice wall. The two unused
            // entrances can then close without a seam or a change of grain.
            const shell=i<4 && Math.abs(u-extent/n)<doorHalf+extent/n?fill:rock;
            const a=last[i-1],b=row[i-1],c=row[i],d=last[i];
            face(shell,[a,b,c],glacier);
            face(shell,[a,c,d],glacier);
          }
          last=row;
        }
        frames.push(rock);
        const iceWall=add(framework(fill));
        iceWall.visible=false;
        const art=styles[id>>1]??=yield* BL.pokerSuiteArt.buildSteps(lite,slice,theme);
        const portal=add(art.frame,px,y,pz,yaw),mount=addTo(portal);
        const leaves=[mount(art.leaf,-doorHalf/2),mount(art.leaf,doorHalf/2)];
        const badge=addTo(mount(art.keystone,0,height+1.11,dz===1?1.01:.67));
        badge(BL.pokerSuiteArt.number(id,theme));
        const signs=art.locks.map(lock=>badge(lock));
        if(art.fall)mount(art.fall);
        const room=S.createNode(),place=addTo(room);
        S.addChild(root,room);room.visible=false;
        // Line only the three partitions. The fourth side is the actual
        // carved shell and its viewing ice, continuous with the gallery.
        for(const other of suites)if(other.sign===q.sign){
          const lining=other===q?art.reveal:other.dx?art.side:art.wall;
          const X=other.px+other.dx*.21,Z=other.pz+other.dz*.21,turn=other.yaw+Math.PI;
          for(const mesh of lining)place(mesh,X,y,Z,turn);
        }
        if(theme.dz!==1){
          const flank=q.sign<0?port:starboard;
          const shoreAt=z=>bound(flank,z,1)-x;
          for(const surface of BL.pokerSuiteArt.surfaces(theme,door-x,shoreAt,lite))place(surface,x,y);
          place(art.crown,x,y+BL.pokerSuiteArt.lid);
          place(art.inlay,x,y);
        }
        const halo=place(art.halo,x,y);
        place(art.rug,x,y+(theme.dz===1?.009:.031),0,0,4.92,3.72);
        const table=place(art.table,x,y);
        // (the live table, in the room the visitor stands in, has chairs of its own: `chairs` hide there)
        const chairs=BL.pokerSuiteArt.seats.map(seat=>place(art.chair,x+seat.x,y,seat.z,seat.yaw));
        root.suiteDoors.push({portal,iceWall,room,leaves,signs,travel:0,table,halo,chairs,chair:art.chair});
      }
      yield* BL.buildTasks.pause(slice);
      add(framework(M.merge(...frames)));
      yield* BL.buildTasks.pause(slice);
      add(BL.pokerMarble.staticMesh(M.merge(...parts)));
      const embers=airCurrent(root,false,lite),iceDust=airCurrent(root,true,lite);
      root.air=(camera,elapsed,calm,lights,offset)=>{
        const t=calm?0:elapsed,level=camera.position.y<upper?lower:upper;
        return iceDust(camera,t,lights,embers(camera,t,lights,offset,level),level);
      };
    };
    root.balconySeats=[];root.loungeSeats=[];root.slots=[];
    const slotArt=BL.pokerSlotMachine.artwork();
    for(const place of BL.pokerSlotMachine.places){
      const tower=BL.pokerSlotMachine.build(place,slotArt);
      root.slots.push(tower);root.loungeSeats.push(tower.seat);
      S.addChild(root,tower.root);
      yield* BL.buildTasks.pause(slice);
    }
    root.seatsAt=y=>y<(upper+lower)/2?root.loungeSeats:root.balconySeats;
    const {upholstery,tray}=BL.pokerGalleryArt;
    const lounge={sofa:upholstery(true,lite),armchair:upholstery(false,lite),lowTable:tray()};
    for(const f of furniture){
      const node=add(lounge[f.kind],f.x,f.y,f.z,f.yaw);
      if(f.kind==="lowTable")continue;
      const sofa=f.kind==="sofa",count=sofa?6:1;
      for(let i=0;i<count;i++){
        const a=(i-(count-1)/2)*spacing,u=radius*(Math.cos(a)-1),v=radius*Math.sin(a);
        root.seatsAt(f.y).push({node,label:sofa?"Whale gallery sofa":"Ocean chair",floor:f.y,top:.49,
          x:f.x+u*f.c+v*f.s,z:f.z+v*f.c-u*f.s,yaw:f.yaw-a-Math.PI/2,solid:f.solid});
      }
    }
    // Separate the vault's sight line from the lift route. Each iterator belongs
    // to this visit and advances on approach or while its view is open.
    const waiting=root.waiting=new Set();
    const queue=(node,pending)=>{
      if(lite)return;
      const collect=n=>{
        if(n.geometry && !waiting.has(n.geometry) && !renderer.geometryReady(n.geometry)){
          waiting.add(n.geometry);
          pending.push(n.geometry);
        }
        for(const child of n.children)collect(child);
      };
      collect(node);
    };
    const uploads=function* (pending){
      const slice={budget:2,until:performance.now()+2,work:0};
      while(pending.length){
        const geometry=pending.pop();
        yield* renderer.prepareGeometrySteps(geometry,slice);
        waiting.delete(geometry);
        yield* BL.buildTasks.pause(slice);
      }
    };
    let water=waterSteps(),rooms=roomSteps();
    let seaUpload=null,roomUpload=null,core=null;
    let firstNew=0;
    const seaMeshes=[];
    root.pendingUploads=[];
    root.queueCore=glacier=>{
      queue(root,root.pendingUploads);
      queue(glacier.underside,root.pendingUploads);
      queue(glacier.vista,root.pendingUploads);
      root.pendingUploads.reverse();
      core=uploads(root.pendingUploads);
      firstNew=root.children.length;
    };
    const advance=steps=>steps.next().done;
    // The ground floor has no view of the B2 displays. Paint one, and its crown, per frame at the lift
    // and continue downstairs on a skip. Direct entry paints them before play.
    let nextScreen=0,started=false;
    const paintNext=()=>{
      const slot=root.slots[nextScreen++],display=slot.display;
      slot.paintCrown();
      if(!display.surface.version)display.paint(null,0,false,false);
    };
    // A direct gallery arrival has no lift ride to build during. Drain the same
    // builders in entry slices, before the renderer walks the visible meshes.
    root.prepareArrival=function* (slice){
      slotArt.load();
      while(nextScreen<root.slots.length){
        paintNext();
        if(slice)yield* BL.buildTasks.pause(slice);
      }
      while(water && !M.withScope("poker",advance,water))if(slice)yield* BL.buildTasks.pause(slice);
      while(rooms && !M.withScope("poker",advance,rooms))if(slice)yield* BL.buildTasks.pause(slice);
      water=rooms=core=seaUpload=roomUpload=root.pendingUploads=null;
      waiting.clear();
      seaMeshes.length=0;
      root.waterReady=true;
    };
    // A skipped ride still has a live frame to draw. Keep the glass covered
    // until the sea is resident and continue the dry rooms independently.
    const step=nearLift=>{
      if(nearLift && core){
        if(M.withScope("poker",advance,core))core=null;
      }else if(water){
        if(M.withScope("poker",advance,water)){
          water=null;
          queue(root.exterior,seaMeshes);
          seaUpload=uploads(seaMeshes);
        }
      }else if(seaUpload){
        if(M.withScope("poker",advance,seaUpload))seaUpload=null;
      }else if(nearLift && rooms){
        if(M.withScope("poker",advance,rooms))rooms=null;
        // Suite fixtures join the live graph during construction. Enrol
        // each addition before the renderer gets a chance to draw it.
        while(firstNew<root.children.length)queue(root.children[firstNew++],root.pendingUploads);
        if(!rooms){
          queue(root.iceDeck,root.pendingUploads);
          roomUpload=uploads(root.pendingUploads);
        }
      }else if(nearLift && roomUpload && M.withScope("poker",advance,roomUpload)){
        roomUpload=root.pendingUploads=null;
      }
    };
    root.waterReady=false;
    root.prepare=(lowerView,vaultView,nearLift,nearVault)=>{
      if(!lowerView && !vaultView && !nearLift && !nearVault)return;
      const lift=lowerView || nearLift;
      if(lift)slotArt.load();
      if(root.waterReady && (!lift || !root.pendingUploads && nextScreen===root.slots.length))return;
      const until=performance.now()+(lowerView || vaultView?5:3);
      // Give the landing and its visibility queries the first frame. The
      // machines are a floor below and still queued behind the landing.
      if(lift && !started){
        started=true;
        step(true);
        return;
      }
      if(lift && nextScreen<root.slots.length){
        paintNext();
        if(performance.now()>=until)return;
      }
      do{
        step(lift);
        root.waterReady=!water && !seaUpload;
      }while((!root.waterReady || lift && root.pendingUploads) && performance.now()<until);
    };
    return root;
  };
  BL.pokerBasement=Object.freeze({suites,shore,volcanicEdge,walkHeight,wireY,worldY,floorAt,ceilingAt,overheadAt,headroomAt,areaAt,clear,galleryView,lighting,fillAt,buildSteps});
})();
