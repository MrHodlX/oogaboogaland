// Whale Watch. The bar and the terrace look into the same basin, in hall metres.
(() => {
  "use strict";
  const BL = window.BL, M = BL.models, S = BL.scene;
  const TOP=BL.pokerFloor.TOP, BAY=-1.75, BED=TOP-26, G=BL.pokerGlazing;
  const rear=-G.END_Z, west=G.WEST_X, outerWest=west-1800, outerRear=rear-150, outerEast=G.SIDE_X+3*(82-G.SIDE_X);
  const {outer:rim,extents:vault}=BL.pokerTreasuryLayout.outline;
  const crossing=BL.pokerCrossing,stationBank=BL.pokerRailway.stationBank;
  // Keep the reef a full basin width past the bank.
  const south=80, shoulder=crossing.BANK.z0-south;
  // Extend only the volcanic bay beyond the headland.
  const summitZ=108,farBank=summitZ+72,volcanoWest=-60;
  // The basin surrounds the chapel. Its western edges meet open water,
  // so only the bar and rear feeding sites send waves over a weir.
  const outline=[[48,rear],[outerEast,rear],[outerEast,outerRear],[outerWest,outerRear],
    [outerWest,G.END_Z],[shoulder,G.END_Z],[shoulder,south],[volcanoWest,south],[volcanoWest,farBank],[48,farBank]];
  const shore=[[west,G.END_Z],[G.SIDE_X,G.END_Z],[G.SIDE_X,rear],[vault.x1,rear],
    [vault.x1,vault.z0],[vault.x0,vault.z0],[vault.x0,rear],[west,rear]];
  const shores=[outline,shore];
  const chapelCove={x0:shoulder,z0:-crossing.BANK.x1,z1:-crossing.BANK.x0};
  // The deep spill returns gradually beyond the chapel frontage.
  const spillHeight=(x,z)=>BL.pokerWhaleBreach.smooth(0,40,
    Math.max(chapelCove.x0-x,x-west,chapelCove.z0-20-z,z-chapelCove.z1-20));
  // Continue the two falls around the ice below the terrace rail. The last
  // six metres of the station lip climb the same slope as the bay surface.
  const lip=outline[0][0],spillX=54,spillWidth=12;
  const path=[[outerEast,stationBank],[spillX,stationBank],[lip,stationBank],...outline];
  const crest=(x,z)=>z===stationBank?TOP+(BAY-TOP)*Math.min(1,(x-lip)/(spillX-lip)):TOP;
  const normal=i=>{
    if(i<0 || i+1>=path.length)return [0,0];
    const a=path[i],b=path[i+1],n=Math.hypot(b[0]-a[0],b[1]-a[1]);
    return [(a[1]-b[1])/n,(b[0]-a[0])/n];
  };
  // Both renderers split the perimeter at the same changes in spill height.
  const spillRuns=[];
  for(let i=0;i<path.length-1;i++){
    const a=path[i],b=path[i+1],dx=b[0]-a[0],dz=b[1]-a[1];
    // The western sea and volcanic bay join the basin at water level.
    if(a[0]<=shoulder && a[1]>=G.END_Z || a[1]>=south && b[1]>=south)continue;
    const cuts=[0,1],bounds=dx?[chapelCove.x0-40,chapelCove.x0,west,west+40]:
      [chapelCove.z0-60,chapelCove.z0-20,chapelCove.z1+20,chapelCove.z1+60];
    for(const bound of bounds){
      const t=dx?(bound-a[0])/dx:(bound-a[1])/dz;
      if(t>0 && t<1)cuts.push(t);
    }
    cuts.sort((p,q)=>p-q);
    for(let j=1;j<cuts.length;j++){
      const start=cuts[j-1],end=cuts[j];
      const [nx,nz]=normal(i),first=normal(i-1),last=normal(i+1);
      // Signed mitres shorten the inside corners and extend the outside ones.
      const from=start===0?first[0]*nz-first[1]*nx:0,to=end===1?last[0]*nz-last[1]*nx:0;
      spillRuns.push({a:[a[0]+start*dx,a[1]+start*dz],b:[a[0]+end*dx,a[1]+end*dz],nx,nz,from,to});
    }
  }
  const cache = M.scopedMap();
  const face = (g, pts, color, glow) => M.face(g, pts.map(p => M.pushVert(g,...p)), color.map(Math.round), {emissive:glow});
  const add = (root, geometry, x=0, y=0, z=0) => {
    const n = S.createNode({geometry,position:{x,y,z}}); S.addChild(root,n); return n;
  };
  const pebble = (x,y,z,rx,ry,rz,color) => {
    const g=M.lathe({profile:[[0,-1],[.78,-.59],[1,0],[.78,.59],[0,1]],segments:8,color,emissive:.54});
    for(let k=0;k<g.verts.length;k+=3){
      g.verts[k]=x+rx*g.verts[k]; g.verts[k+1]=y+ry*g.verts[k+1]; g.verts[k+2]=z+rz*g.verts[k+2];
    }
    return g;
  };
  const scenery=lite=>{
    const reef=M.geometry(), surface=M.geometry(), bay=M.geometry(), insets=M.geometry(), cover=M.geometry(), bridgeWater=M.geometry(), falls=M.geometry();
    const random=BL.math.mulberry32(60138);
    // Clip the water sheet to the lift frames. Keep the existing Canvas tile grid and
    // the continuous bed below; only tiles crossed by an enclosure need shorter faces.
    // The crossing runs west. Leave open space under its truss and the floating island.
    const C=BL.pokerCrossing;
    // Where the deck displaces the surface, keep water below the solid base of the channel.
    const underBridge={x0:C.WATER_EDGE_Z,x1:C.HEAD_Z,z0:-C.X-C.HALF,z1:-C.X+C.HALF};
    const underY=C.DECK_UNDER-.02;
    // The fog bank controls visibility only. Keep the open span under the
    // truss dry, with one uninterrupted water sheet outside both kerbs.
    const truss={x0:C.LAND_Z,x1:C.WATER_EDGE_Z,z0:-C.X-G.BRIDGE_KERB,z1:-C.X+G.BRIDGE_KERB};
    const island={x0:C.ISLAND.z0,x1:C.ISLAND.z1,z0:-C.ISLAND.x1,z1:-C.ISLAND.x0};
    const lift=BL.pokerGalleryLifts,dry=[...lift.shells,island,truss,underBridge];
    // The basin extends beneath the landings. Keep scenery clear of the
    // carved shell, including the ice flaring out beyond the deck edges.
    const ice=[...lift.shells,{x0:west,x1:G.SIDE_X,z0:lift.rear,z1:46}];
    const hitsIce=(x,z,r)=>ice.some(b=>x+r>=b.x0-3 && x-r<=b.x1+3 && z+r>=b.z0-3 && z-r<=b.z1+3);
    const bayTile=(x,xx,z,zz,y=BAY,yy=y)=>{
      face(bay,[[x,y,z],[x,yy,zz],[xx,yy,zz],[xx,y,z]],[29,91,103],.50);
    };
    // Keep both sides of the volcanic bay at the same level. A step down
    // along its west edge showed as a black cut when seen from the chapel.
    const offshore=(x,xx,front)=>bayTile(x,xx,front,farBank,TOP);
    const waterTile=(x0,x1,z0,z1,at=0)=>{
      for(let i=at;i<dry.length;i++){
        const h=dry[i],a=Math.max(h.x0,x0),b=Math.min(h.x1,x1),c=Math.max(h.z0,z0),d=Math.min(h.z1,z1);
        if(a>=b || c>=d)continue;
        if(h===underBridge)face(bridgeWater,[[a,underY,c],[a,underY,d],[b,underY,d],[b,underY,c]],[29,91,103],.50);
        if(x0<a)waterTile(x0,a,z0,z1,i+1);
        if(b<x1)waterTile(b,x1,z0,z1,i+1);
        if(z0<c)waterTile(a,b,z0,c,i+1);
        if(d<z1)waterTile(a,b,d,z1,i+1);
        return;
      }
      face(surface,[[x0,TOP,z0],[x0,TOP,z1],[x1,TOP,z1],[x1,TOP,z0]],[29,91,103],.50);
    };
    // Slice the concave footprint between successive shoreline corners. Each strip is wholly wet
    // or dry, so the return has no diagonal crossing the hall or the ice cave.
    const levels=[...new Set([...outline.map(p=>p[1]),...shore.map(p=>p[1])])].sort((a,b)=>a-b), patches=[];
    for(let k=1;k<levels.length;k++){
      const back=levels[k-1],front=levels[k],mid=(back+front)/2,cuts=[];
      for(const ring of shores)for(let i=0;i<ring.length;i++){
        const a=ring[i],b=ring[(i+1)%ring.length];
        if((a[1]>mid)!==(b[1]>mid))cuts.push(a[0]);
      }
      cuts.sort((a,b)=>a-b);
      for(let j=0;j<cuts.length;j+=2){
        const left=cuts[j],right=cuts[j+1];
        patches.push({left,right,back,front,area:(right-left)*(front-back)});
        // Short faces keep the Canvas painter's depth local to the whale passing underneath.
        const cols=Math.ceil((right-left)/(right-left>600?(lite?64:44):right-left>150?(lite?26:16):9)),rows=Math.ceil((front-back)/9);
        const edge=front===G.END_Z?shoulder:front===south?volcanoWest:left;
        for(let ix=0;ix<cols;ix++)for(let iz=0;iz<rows;iz++){
          const x=left+(right-left)*ix/cols,xx=left+(right-left)*(ix+1)/cols;
          const z=back+(front-back)*iz/rows,zz=back+(front-back)*(iz+1)/rows;
          const quad=y=>[[x,y,z],[x,y,zz],[xx,y,zz],[xx,y,z]];
          waterTile(x,xx,z,zz);
          if(iz===rows-1 && x<edge)offshore(x,Math.min(xx,edge),front);
          face(reef,quad(BED),[24,71,83],.60);
        }
      }
    }
    // Ease the upper water down under Station 21. A separate curled lip here
    // drew a straight stripe across the waves. Taper the far end to the corner.
    const far=farBank+12,step=lite?9:24;
    const foot=z=>lip+Math.max(0,Math.min(spillX-lip,farBank-z));
    let z=stationBank;
    for(const stop of [farBank-(spillX-lip),farBank,far])while(z<stop){
      const zz=Math.min(z+step,stop);
      if(z<farBank)face(bay,[[lip,TOP,z],[lip,TOP,zz],[foot(zz),BAY,zz],[foot(z),BAY,z]],[29,91,103],.50);
      for(let x=lip;x<outerEast;x+=step){
        const xx=Math.min(outerEast,x+step);
        face(bay,[[Math.max(x,foot(z)),BAY,z],[Math.max(x,foot(zz)),BAY,zz],[xx,BAY,zz],[xx,BAY,z]],[29,91,103],.50);
        face(reef,[[x,BED,z],[x,BED,zz],[xx,BED,zz],[xx,BED,z]],[24,71,83],.60);
      }
      z=zz;
    }
    // Carry the lower water around the steps of the upper basin and out to the horizon.
    // Only the surface continues offshore, beyond the reef and feeding sites.
    const horizon=1250, tile=lite?96:384;
    const openWater=(left,right,back,front)=>{
      for(let x=left;x<right;x+=tile)for(let z=back;z<front;z+=tile){
        bayTile(x,Math.min(right,x+tile),z,Math.min(front,z+tile));
      }
    };
    openWater(outerWest,outerEast,-horizon,outerRear);
    openWater(outerEast,horizon,-horizon,horizon);
    for(let x=outerWest;x<lip;x+=tile)bayTile(x,Math.min(lip,x+tile),farBank,far,TOP,BAY);
    openWater(outerWest,lip,far,horizon);
    openWater(lip,outerEast,far,horizon);
    // From the island the viaduct is gone. Join the two sea levels across
    // its open drop with the same swell and the same edge as the station.
    const span=M.geometry();
    for(const [a,b] of [[lip,spillX],[spillX,outerEast]])
      face(span,[[a,TOP,rear],[a,crest(a,stationBank),stationBank],[b,crest(b,stationBank),stationBank],[b,TOP,rear]],[29,91,103],.50);
    // Fill the four corners of the rectangular cut up to the exact stone rim.
    // Each quadrant fans from its own outside corner. Share the inset water
    // batch with the ice slab so these triangles cost no extra draw call.
    const isleRim=BL.pokerLoungeExterior.rimPoints(lite).map(([x,z])=>[C.ISLE.cz+z,TOP,-C.ISLE.cx-x]);
    for(let i=0;i<isleRim.length;i++){
      const a=isleRim[i],b=isleRim[(i+1)%isleRim.length];
      const x=a[0]+b[0]>2*C.ISLE.cz?island.x1:island.x0;
      const z=a[2]+b[2]>-2*C.ISLE.cx?island.z1:island.z0;
      face(insets,[[x,TOP,z],b,a],[29,91,103],.50);
      // The island leaves the scene behind the bank. Close its exact footprint
      // with the same swell until the rock returns, two rim edges per quad.
      if(!(i&1))face(cover,[[C.ISLE.cz,TOP,-C.ISLE.cx],a,b,isleRim[(i+2)%isleRim.length]],[29,91,103],.50);
    }
    // Both the exposed crescents and the submerged channel meet the lift
    // enclosures. Clip the sloping facets at their actual water height.
    const liftCuts=lift.shells.map(h=>[h.x0,h.x1,h.z0,h.z1]);
    const channelCuts=[...liftCuts,...BL.pokerGlacier.baseWindows];
    const wet=(g,poly,holes,k=0)=>{
      if(poly.length<3)return;
      if(k===holes.length){face(g,poly,[29,91,103],.50);return;}
      const [left,right,back,front]=holes[k];
      if(poly.every(p=>p[0]<=left) || poly.every(p=>p[0]>=right) || poly.every(p=>p[2]<=back) || poly.every(p=>p[2]>=front)){
        wet(g,poly,holes,k+1);
        return;
      }
      for(const [axis,line,sign] of [[0,left,1],[0,right,-1],[2,back,1],[2,front,-1]]){
        if(!poly.length)return;
        const inside=[],outside=[];
        let last=poly.at(-1),d=sign*(last[axis]-line);
        for(const point of poly){
          const e=sign*(point[axis]-line);
          if((d<0)!==(e<0)){
            const t=d/(d-e),cut=[last[0]+(point[0]-last[0])*t,last[1],last[2]+(point[2]-last[2])*t];
            inside.push(cut);outside.push(cut);
          }
          (e<0?outside:inside).push(point);last=point;d=e;
        }
        wet(g,outside,holes,k+1);poly=inside;
      }
    };
    // Fill the two crescents between the rectangular basin cut and the
    // ice. Follow each actual facet right up to the waterline.
    for(let i=1;i<rim.length;i++){
      const [x,z]=rim[i-1],[u,v]=rim[i];
      if(Math.abs(v-z)<1e-8)continue;
      const edge=v<z?vault.x0:vault.x1;
      wet(surface,[[edge,TOP,v],[edge,TOP,z],[x,TOP,z],[u,TOP,v]],liftCuts);
      // Each side runs monotonically from the casino to the central apex.
      // End the lower water at that same facet so it never doubles up
      // with the exposed surface outside the curved wall.
      const cols=lite?Math.ceil(Math.max(Math.abs(x),Math.abs(u))/4):1;
      for(let j=0;j<cols;j++){
        const a=j/cols,b=(j+1)/cols;
        const row=[[x*a,-.52,z],[u*a,-.52,v],[u*b,-.52,v],[x*b,-.52,z]];
        if(Math.abs(x)<1e-8)row.pop();
        if(Math.abs(u)<1e-8)row.splice(2,1);
        // At this depth the channel passes under the whole door sill.
        // Cut to the outer wall, including the short reach below the arch.
        wet(insets,row,channelCuts);
      }
    }
    // The bed continues beneath the vault.
    {
      const left=vault.x0,right=vault.x1,back=vault.z0;
      for(let x=left;x<right;x+=4)for(let z=back;z<rear;z+=4){
        const xx=Math.min(right,x+4),zz=Math.min(rear,z+4);
        const quad=y=>[[x,y,z],[x,y,zz],[xx,y,zz],[xx,y,z]];
        face(reef,quad(BED),[24,71,83],.60);
      }
    }
    // Scatter only inside wet rectangles, weighted by area. Reeds can use an inset from the glass.
    const totalArea=patches.reduce((sum,r)=>sum+r.area,0);
    const bedPoint=()=>{
      let area=random()*totalArea,r=patches[0];
      for(const patch of patches){r=patch;if((area-=r.area)<=0)break;}
      const dx=Math.min(2,(r.right-r.left)/3),dz=Math.min(2,(r.front-r.back)/3);
      return [r.left+dx+random()*(r.right-r.left-2*dx),r.back+dz+random()*(r.front-r.back-2*dz)];
    };
    // Each outer corner shares a mitre with the following sheet. Near the top the roll is continuous;
    // farther down the curtain separates into translucent streams against open sky.
    for(const {a,b,nx,nz,from,to} of spillRuns){
      const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
      const beyondCove=a[1]>south || b[1]>south;
      const ice=a[0]===lip && b[0]===lip;
      const shallow=spillHeight(...a)===0 && spillHeight(...b)===0;
      const n=Math.ceil(len/(len>600?(lite?32:18):len>180?(lite?12:6):(lite?3.1:1.6)));
      const y0=crest(...a),y1=crest(...b);
      let prevWater;
      for(let j=0;j<=n;j++){
        const u=j/n,x=a[0]+dx*u,z=a[1]+dz*u;
        const level=y0+(y1-y0)*u;
        // Spread the turn over several columns so offset rows never fold back.
        const bend=from*Math.max(0,1-u*len/5)+to*Math.max(0,1-(1-u)*len/5);
        const edgeX=nx+nz*bend,edgeZ=nz-nx*bend;
        const deep=spillHeight(x,z),ripple=.5+.25*Math.sin(.54*x+.32*z)+.25*Math.sin(.17*x-.47*z);
        const at=(out,drop)=>{
          const lip=Math.min(out/1.36,1),reach=deep*out+(1-deep)*lip*(.35+.34*ripple);
          return [x+edgeX*reach,level-deep*drop-(1-deep)*lip*lip*(.17+.31*ripple),z+edgeZ*reach];
        };
        // Both lips under the viaduct dissolve into falling code at depth.
        const waterRow=[at(0,0),at(.27,.055),at(.65,.43),at(1.05,1.8),at(1.36,6.2)];
        if(!lite && !shallow && !beyondCove)waterRow.push(at(1.62,24),at(1.78,150));
        const vertices=waterRow.map(p=>M.pushVert(falls,...p));
        if(prevWater)for(let k=1;k<vertices.length;k++){
          const c=beyondCove?[29,91,103]:k===1?[169,221,216]:lite && ice?[21,67,87]:j%7===0?[124,200,207]:[75,158,181];
          M.face(falls,[prevWater[k-1],prevWater[k],vertices[k],vertices[k-1]],c,{emissive:k===1?.78:.64});
          falls.faces[falls.faces.length-1].water=shallow || beyondCove?"moonlit":lite?true:ice?"icefall":"codefall";
        }
        prevWater=vertices;
      }
    }
    // Rail lamps sit at the end of each span. Reuse the crossing layout
    // for both banks without adding point lights or a reflection capture.
    const lamps=new Float32Array([C.HEAD_Z-C.SPAN,C.LAND_Z,G.BRIDGE_HALF,C.SPAN]);
    // Centre and inverse radii in the basin frame for the fourth-power shoreline.
    const islandShore=new Float32Array([C.ISLE.cz,-C.ISLE.cx,1/C.ISLE.b,1/C.ISLE.a]);
    for(const [g,alpha] of [[surface,.53],[bay,.53],[insets,.53],[cover,.53],[bridgeWater,.53],[span,.53],[falls,.72]]){
      if(g!==falls)for(const f of g.faces)f.water="moonlit";
      g.waterLamps=lamps;g.waterShore=islandShore;g.glass=alpha;g.twoSided=true;g.castShadow=false;
    }
    // The terrace sees through a window in the waves towards the volcano.
    // Back it with the same moonlit surface when the eye is above the bay.
    const channel=M.geometry(), y=TOP-.12;
    face(channel,[[volcanoWest,y,G.END_Z],[volcanoWest,y,farBank],[lip,y,farBank],[lip,y,G.END_Z]],[29,91,103],.50);
    channel.faces[0].water="moonlit";
    channel.waterLamps=lamps;channel.waterShore=islandShore;channel.castShadow=false;
    // Keep the basin walls together, but cull the detailed bed by region. From the bar
    // most kelp is outside the view, and from the terrace the western ledge is behind the eye.
    const beds=Array.from({length:5},()=>({plants:M.geometry(),stones:[]}));
    for(let i=0;i<(lite?36:75);i++){
      const [x,z]=bedPoint(),y=BED-.42,h=1+random()*2.9;
      // Low outcrops on the sandy bed and ribbon kelp with a visible midrib.
      const wide=1.4+random()*2.1;
      if(hitsIce(x,z,Math.max(wide,3)))continue;
      const r=M.lathe({segments:6,profile:[[0,0],[1,0],[.85,h*.55],[.4,h],[0,h*.93]],color:i%2?"#345b63":"#42666a",emissive:.57});
      for(let j=0;j<r.verts.length;j+=3){r.verts[j]=x+r.verts[j]*wide;r.verts[j+1]+=y;r.verts[j+2]=z+r.verts[j+2]*wide*.71;}
      const bed=beds[(x>=west?1:0)+(z<rear?2:0)],plants=bed.plants;
      bed.stones.push(r);
      for(let blade=0;blade<3;blade++){
        let last;
        for(let k=0;k<5;k++){
          const t=k/4,xx=x+blade*.42+t*(blade-1)+Math.sin(t*5+i)*t*.8, yy=y+(4+h+blade*.68)*t,zz=z+.55*blade+t*.75;
          const w=(.15+.12*Math.sin(t*3))*(1-t*.94),row=[M.pushVert(plants,xx-w,yy,zz),M.pushVert(plants,xx+w,yy,zz)];
          if(last)M.face(plants,[last[0],last[1],row[1],row[0]],[29,94+i%19,89],{emissive:.67});
          last=row;
        }
      }
    }
    // Kelp on a submerged basalt ledge can be seen through the waterfront glazing.
    // Begin south of the west shaft, allowing for the full boulder
    // radius and the tips of the blades along the viewing windows.
    const start=lift.front+5;
    const ledge=beds[4],kelp=(x,y,z,h,phase)=>{
      let last;
      for(let k=0;k<=8;k++){
        const t=k/8,xx=x+.19*Math.sin(phase+6*t)+.29*t,zz=z+.40*Math.sin(phase+4*t),yy=y+h*t;
        const w=(.06+.14*Math.sin(Math.PI*t))*(1-.77*t);
        const row=[M.pushVert(ledge.plants,xx-w,yy,zz),M.pushVert(ledge.plants,xx,yy+.02,zz+.055),M.pushVert(ledge.plants,xx+w,yy,zz)];
        if(last)for(let q=0;q<2;q++){
          const f=[last[q],last[q+1],row[q+1],row[q]];
          const col=q?[38,109,98]:[48,136,112];
          M.face(ledge.plants,f,col,{emissive:.64});M.face(ledge.plants,[row[q],row[q+1],last[q+1],last[q]],col,{emissive:.64});
        }
        last=row;
      }
    };
    for(let i=0;i<(lite?18:38);i++){
      const z=start+random()*(G.END_Z-start-2), x=west-5.5-random()*3.9,y=TOP-6-random()*2.1;
      ledge.stones.push(pebble(x,y,z,1.1+random(),.6+random(),.8+random(),"#385c61"));
      for(let j=0;j<3;j++)kelp(x+j*.28,y+.77,z+.18*j,1.3+random()*3.2,i*.91+j);
    }
    // Submerged mineral seams pick up the moving surface light at the narrow western end.
    const shafts=M.geometry();
    for(let i=0;i<(lite?24:52);i++){
      const [x,z]=bedPoint(),h=7+random()*13,r=.20+random()*.80;
      if(hitsIce(x+1.5,z-1,1.5+2*r))continue;
      face(shafts,[[x-r,TOP-.2,z],[x+r,TOP-.2,z],[x+3+r*2,TOP-h,z-2],[x+3-r*2,TOP-h,z-2]],
        [99,177,179],.83);
    }
    // Draw the bed and mineral seams in the water pass. Late glass would
    // paint their outlines over the opaque horizon and the bridge mist.
    shafts.glass=.048;shafts.castShadow=false;
    // Most of the distant bed vanishes into the dark water. Leave just a wash of
    // colour under the solid reef outcrops so its perimeter cannot outline the falls.
    reef.glass=.13;reef.castShadow=false;
    const pack=g=>{g.fogPierce=.76;return BL.pokerMarble.exactMesh(g);};
    const bedMeshes=beds.map(bed=>{
      const mesh=M.merge(...bed.stones,bed.plants);mesh.castShadow=false;return pack(mesh);
    });
    const whale=BL.pokerBlueWhale.geometry(lite);
    return {bedMeshes,shafts:pack(shafts),reef:pack(reef),surface:pack(surface),bay:pack(bay),insets:pack(insets),cover:pack(cover),bridgeWater:pack(bridgeWater),falls:pack(falls),span:pack(span),channel:pack(channel),whale,offshoreWhale:lite?whale:BL.pokerBlueWhale.geometry(true)};
  };

  // One circuit per resident per three minutes. Timestamps keep the lunge, flight and return
  // continuous with ordinary swimming. The opening leg passes the bar and the return clears the dry vault.
  const PERIOD=180, INTERVAL=60;
  // The same arc drives the course, first flank contact and launch speed of the spray.
  const apex=64.08,height=3.74,apexX=47.75,drift=2.38,gravity=9.8;
  const fallPoint=dt=>[apex+dt,apexX+drift*dt,height-.5*gravity*dt*dt,-50];
  // This circuit fits the rear basin. Offshore pods follow the same lunge at their own feeding sites.
  const offshore=[[0,29,-6,-52],[11,37,-5.8,-52],[24,55,-9.8,-55],[36,47,-13.8,-58],[47,29,-17.8,-53],
    [52,28,-17.8,-53],[56,32,-16,-52.5],[58.5,35.9,-14,-51.4],[60,38.2,-8,-50.9],
    [61.7,41.6,-.1,-50.3],[63.1,45.2,3.45,-50],fallPoint(0),fallPoint(1),
    [65.5,51.8,-4.45,-50.1],[66.2,53.1,-7.35,-50.3],[68.5,57,-11.8,-51.4],[76,66,-13.8,-53],[85,67,-14.8,-53.5],
    [95,58,-13,-56],[110,47,-11,-57],[127,36,-10,-55],[143,30,-7,-52],
    [153,32,-11,-51.5],[165,38,-9,-51],[174,31,-7,-53]];
  // Hermite velocities are in metres per second, including across the loop seam.
  const velocities=course=>course.map((p,i)=>{
    const a=course[(i+course.length-1)%course.length],b=course[(i+1)%course.length];
    const dt=(b[0]-a[0]+PERIOD)%PERIOD;
    // The last thrust gives way to drag as the open mouth takes in water.
    if(p[0]===60)return [1.7,3.5,.33];
    if(p[0]===63.1)return [2.6,.64,0];
    // Match the ballistic arc from the apex through impact at both ends
    // of the Hermite segment. Drag takes over once the body is submerged.
    if(p[0]===apex || p[0]===apex+1)return [drift,-gravity*(p[0]-apex),0];
    return [(b[1]-a[1])/dt,(b[2]-a[2])/dt,(b[3]-a[3])/dt];
  });
  // Leave room for the largest whale's flukes on the shallow return beside the vault.
  // Only the bar pod rounds this corner. Its deep dive and timed feeding stay on the shared course.
  const bar=offshore.map(([t,x,y,z])=>[t,x+(t>=127 || t<=11 ? 13 : t===110 ? 6 : 0),y,z]);
  const barVel=velocities(bar),offshoreVel=velocities(offshore);
  const swim=(w,phase,time,turn,calm)=>{
    const course=w.offsetX===0?bar:offshore,tangents=w.offsetX===0?barVel:offshoreVel;
    let i=course.length-1;
    while(i && phase<course[i][0])i--;
    const j=(i+1)%course.length,a=course[i],b=course[j],duration=(b[0]-a[0]+PERIOD)%PERIOD;
    const u=(phase-a[0])/duration, vel=w.velocity, p=w.body.position;
    let ax=0,az=0;
    for(let axis=0;axis<3;axis++){
      const start=a[axis+1],delta=b[axis+1]-start,va=tangents[i][axis]*duration,vb=tangents[j][axis]*duration;
      const h=3*delta-2*va-vb,k=va+vb-2*delta,value=start+u*(va+u*(h+u*k));
      if(axis===0)p.x=value;else if(axis===1)p.y=TOP+value;else p.z=value;
      vel[axis]=(va+u*(2*h+3*u*k))/duration;
      const acceleration=(2*h+6*u*k)/(duration*duration);
      if(axis===0)ax=acceleration;else if(axis===2)az=acceleration;
    }
    // A new visit starts underwater throughout the first minute.
    const smooth=BL.pokerWhaleBreach.smooth;
    if(!turn && phase>=52 && phase<76){
      const u=(phase-52)/24;
      p.y=TOP-17.8+4*smooth(0,1,u);vel[1]=u*(1-u);
    }
    const cruise=1-smooth(45,52,phase)*(1-smooth(70,82,phase));
    p.y+=cruise*(w.lane*.64+.10*Math.sin(time*.94));
    p.z+=cruise*w.lane*.65;
    p.x+=w.offsetX;p.z+=w.offsetZ;
    const horizontal=Math.hypot(vel[0],vel[2]);
    const tilt=Math.atan2(vel[1],horizontal);
    const turnBank=Math.atan2(vel[0]*az-vel[2]*ax,Math.max(.2,horizontal)*2.4);
    const roll=turn?smooth(60.8,64.95,phase)*(1-smooth(64.85,68.7,phase)):0;
    const effort=.80+.23*Math.sin(time*.22)+.54*smooth(51,57,phase)*(1-smooth(59,61,phase));
    const lunge=turn?smooth(58.6,60.5,phase)*(1-smooth(65.8,69,phase)):0;
    const gape=turn?smooth(54.45,59.8,phase)*(1-smooth(60.25,61.68,phase)):0;
    const fill=turn?smooth(57.4,60.55,phase)*(1-smooth(60.95,64.2,phase)):0;
    const bank=.072*Math.sin(time*.17)+cruise*.30*turnBank+w.side*.94*roll;
    // The tail stays in the water as the head clears it. Rotate onto the
    // flank, then let the nose lead the recovery while the flukes follow.
    const angle=1.14-.45*smooth(60.5,64.05,phase)-.95*smooth(63.65,65.43,phase)-.37*smooth(65,66.6,phase);
    const pitch=tilt+lunge*(angle-tilt)+.15*gape;
    BL.pokerBlueWhale.pose(w,time,Math.atan2(-vel[2],vel[0]),pitch,bank,gape,effort*(1-lunge),calm,fill);
    w.fins[0].rotation.y=.52*roll;
    w.fins[1].rotation.y=-.52*roll;
    if(lunge){
      const arch=lunge*(1-smooth(65.35,66.65,phase));
      w.stock.rotation.z+=.30*arch;
      w.tail.rotation.z+=.17*arch-.12*roll;
    }
  };
  // A submerged blue whale passes both private-floor windows and the public gallery.
  // The gallery whale rounds the lift banks, crosses directly beneath the
  // ice window and returns along the suites. Measure the turns in metres so
  // the head stays tangent to the route throughout the 144 second circuit.
  const laneRadius=46,laneBack=-52,laneFront=21,laneLength=laneFront-laneBack;
  const arcLength=Math.PI*laneRadius,returnStart=2*laneLength+arcLength;
  const offset=16,windowZ=BL.pokerGlacier.windowZ,turnRadius=laneBack-windowZ;
  const halfRun=laneRadius+offset-turnRadius,turnLength=Math.PI*turnRadius/2;
  const loopLength=returnStart+2*(turnLength+halfRun);
  const gallerySwim=(w,time,calm)=>{
    const phase=(time%144)/144,dist=phase*loopLength,body=w.body.position;
    let x,z,yaw;
    if(dist<laneLength){x=40;z=laneBack+dist;yaw=-Math.PI/2;}
    else if(dist<laneLength+arcLength){
      const a=(dist-laneLength)/laneRadius;
      x=-6+laneRadius*Math.cos(a);z=laneFront+laneRadius*Math.sin(a);yaw=-Math.PI/2-a;
    }else if(dist<returnStart){x=-52;z=laneFront-(dist-laneLength-arcLength);yaw=Math.PI/2;}
    else{
      const d=dist-returnStart-turnLength-halfRun;
      if(Math.abs(d)<=halfRun){x=-6+d;z=windowZ;yaw=0;}
      else{
        const sign=Math.sign(d),angle=(Math.abs(d)-halfRun)/turnRadius;
        x=-6+sign*(halfRun+turnRadius*Math.sin(angle));
        z=windowZ+turnRadius*(1-Math.cos(angle));yaw=-sign*angle;
      }
    }
    // Bow the two side lanes around the dry lift shafts. The rear turns
    // already start at the full offset.
    const t=Math.max(0,Math.min(1,(11-z)/32)),bow=t*t*(3-2*t);
    if(dist<returnStart){
      const dx=x>-6?offset:-offset;
      if(t>0 && t<1)yaw-=Math.atan(dx*6*t*(1-t)/32);
      x+=dx*bow;
    }
    // Alternate the depth of successive passes so each window sees the whale
    // at both levels. The velocity sets the pitch on the descent and ascent.
    const dive=((time+32)%288)*Math.PI/144;
    body.x=x;body.z=z;body.y=TOP-9.2+4.1*Math.sin(dive)-3*bow*bow;
    BL.pokerBlueWhale.pose(w,time,yaw,Math.atan2(4.1*Math.PI*Math.cos(dive),loopLength),.035*Math.sin(phase*4*Math.PI),0,.73,calm);
  };
  // Canvas shares one lazily painted tile across the perimeter. Its height is in
  // metres so the streams accelerate down past the same depth bands as the GL sheet.
  const canvasTails=root=>{
    const width=32,height=144,g=M.geometry(),random=BL.math.mulberry32(33015);
    const chars="0123456789ABCDEF",smooth=BL.pokerWhaleBreach.smooth;
    const lanes=Array.from({length:32},()=>({speed:1.7+1.9*random(),phase:64*random(),end:74+72*random(),
      letters:Array.from({length:64},()=>chars[Math.floor(random()*chars.length)]).join("")}));
    let bitmap,ctx,last=-Infinity,time=0;
    M.face(g,[[0,0],[width,0],[width,-height],[0,-height]].map(([x,y])=>M.pushVert(g,x,y,0)),[76,160,176],{emissive:.7});
    g.castShadow=false;g.twoSided=true;
    g.imageSurface={rect:[0,-height,width,height],blend:"alpha",cutout:true,fallback(){
      if(!bitmap){
        bitmap=document.createElement("canvas");bitmap.width=256;bitmap.height=height*8;
        ctx=bitmap.getContext("2d");ctx.font="bold 8px monospace";ctx.textBaseline="top";
      }
      if(Math.abs(time-last)<.12)return bitmap;
      last=time;ctx.clearRect(0,0,bitmap.width,bitmap.height);
      for(let i=0;i<lanes.length;i++){
        const lane=lanes[i],phase=lane.phase+time*lane.speed;
        const water=ctx.createLinearGradient(0,0,0,184+(lane.phase%18)*8);
        water.addColorStop(0,"rgba(73,157,174,.93)");water.addColorStop(1,"rgba(58,145,167,0)");
        ctx.fillStyle=water;ctx.fillRect(i*8,0,8,360);
        for(let row=-Math.ceil(phase);row<lane.end-phase;row++){
          const y=row+phase,d=y+1.8,train=((row%24)+24)%24;
          const alpha=smooth(.5,3.4+lane.phase%2,d)*(1-smooth(36,lane.end,d))*smooth(0,4,train)*(1-smooth(18,19,train));
          if(alpha<=.006)continue;
          ctx.globalAlpha=alpha;ctx.fillStyle=train>14?"#dbfffb":"#68e2ef";
          ctx.fillText(lane.letters[row&63],i*8+1,y*8);ctx.globalAlpha=1;
        }
      }
      return bitmap;
    }};
    for(const {a,b,from,to} of spillRuns){
      if(!spillHeight(...a) && !spillHeight(...b))continue;
      const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
      const tx=dx/len,tz=dz/len,steps=Math.ceil(len/width),join=1.05;
      const offset=from*join,span=len-offset+to*join;
      for(let j=0;j<steps;j++){
        const along=offset+span*j/steps,mid=along+.5*span/steps;
        const deep=spillHeight(a[0]+tx*mid,a[1]+tz*mid);
        const tile=add(root,g,a[0]+tx*along-tz*join,Math.max(crest(...a),crest(...b))-1.8*deep,a[1]+tz*along+tx*join);
        tile.rotation.y=-Math.atan2(dz,dx);tile.scale.x=span/(steps*width);
        tile.scale.y=deep;tile.smokeOpacity=deep;
      }
    }
    return dt=>{time+=dt;};
  };
  // One shared shoal and two whales on a continuous circuit. Dive below the truss at either end.
  const lookoutPod=(root,g,lite)=>{
    const pod=S.createNode(), school=M.geometry(), wake=M.geometry();
    S.addChild(root,pod);
    const mother=BL.pokerBlueWhale.build(pod,g.offshoreWhale,1.25);
    const calf=BL.pokerBlueWhale.build(pod,g.offshoreWhale,.56);
    for(let i=0;i<(lite?12:46);i++){
      const x=4*Math.cos(i*2.4),y=.51*Math.sin(i*4),z=1.56*Math.sin(i*2.4)+.44*Math.sin(i*1.4);
      face(school,[[x-.22,y,z],[x,y+.076,z+.08],[x+.31,y,z],[x,y-.07,z-.08]],[147,221,242],.91);
      face(school,[[x-.2,y,z],[x-.34,y+.067,z+.07],[x-.34,y-.07,z-.07]],[85,180,208],.84);
    }
    for(let i=0;i<(lite?20:90);i++){
      const x=-i*.125,z=(i%2?1:-1)*(1.3-.25*x+.55*Math.sin(i*2.38));
      face(wake,[[x,0,z],[x+.5,0,z-.05],[x+.32,0,z+.057]],[65,208,201],.87);
    }
    school.twoSided=wake.twoSided=true;school.castShadow=wake.castShadow=false;
    const fish=add(pod,school), foam=add(pod,wake);
    const swimPair=(w,a,time,calm,small)=>{
      const s=Math.sin(a),c=Math.cos(a),p=w.body.position;
      const width=small?11:16;
      p.x=crossing.LOOKOUT.z+32*s;p.z=width*c;p.y=TOP-(small?1.72:2.47)-12*s**4;
      const yaw=Math.atan2(width*s,32*c);
      BL.pokerBlueWhale.pose(w,time,yaw,Math.atan2(-48*s*s*s*c,Math.hypot(width*s,32*c)),.06*c,0,.61,calm);
      if(small)return;
      fish.position.x=p.x+5*c;fish.position.z=p.z+2*c;fish.position.y=p.y+1.3;
      fish.rotation.y=foam.rotation.y=yaw;
      foam.position.x=p.x;foam.position.z=p.z;foam.position.y=TOP-.08-6*s**4;
      foam.visible=!calm;
    };
    return (camera,time,calm)=>{
      pod.visible=!!camera && Math.abs(camera.position.x-crossing.LOOKOUT.z)<66 && Math.abs(camera.position.z)<55;
      if(!pod.visible)return;
      const a=time*Math.PI/44;
      swimPair(mother,a,time,calm,false);
      swimPair(calf,a-.21,time+.86,calm,true);
    };
  };
  // Each cloud has its own clock, resident pod and effect pool. Both use the
  // same cached meshes and the same feeding, roll and re-entry animation.
  const stormTrack=(root,g,lite,sites,coastal)=>{
    const sizes=[1.43,1.32,1.01];
    const residents=sites.map(([x,z],i)=>{
      const w=BL.pokerBlueWhale.build(root,x < -200?g.offshoreWhale:g.whale,sizes[i%3]);
      // Keep the offshore pods the same distance from the extended waterfront.
      w.offsetX=x ? x-BL.pokerFloor.WEST_EXTENSION : 0;w.offsetZ=x===0?-10:z<40?z-60:z;
      w.spillZ=x===0?rear:z<40?outerRear:null;
      // The bar weir stops at the first corner of the basin.
      w.spillSpan=x===0?Math.min(spillWidth,spillX-outline[0][0]):spillWidth;
      w.lane=i%3-1;w.side=i%2?-1:1;
      // The rolled flank is about 1.54 body units below the centreline.
      const fall=Math.sqrt(2*(height-1.54*w.body.scale.x)/gravity);
      w.contact=apex-INTERVAL+fall;w.hitX=apexX+drift*fall;w.hitSpeed=gravity*fall;
      return w;
    });
    // Locate the first surface crossing of the snout once per size. The
    // long and short routes share this part of the course. No frame history.
    const nose=new Float64Array(3);
    for(let i=0;i<residents.length;i++){
      const w=residents[i];
      if(i<sizes.length){
        let lo=-1,hi=1;
        for(let j=0;j<10;j++){
          const t=(lo+hi)*.5;
          swim(w,INTERVAL+t,0,true,false);
          BL.math.quat.rotateVec(nose,w.body.quaternion,7.33*sizes[i],.12*sizes[i],0);
          if(w.body.position.y+nose[1]<TOP)lo=t;else hi=t;
        }
        w.emerge=hi;
      }else w.emerge=residents[i%sizes.length].emerge;
    }
    const breach=BL.pokerWhaleBreach.build(root,lite,TOP,spillX);
    let impactAge=Infinity;
    const update=(clock,calm)=>{
      // Lightning brings the school to the surface on the minute. The swim course reaches the surface ten seconds later.
      const turn=Math.floor(clock/INTERVAL)-1,active=turn<0?-1:turn%residents.length;
      for(let i=0;i<residents.length;i++){
        const phase=(clock+PERIOD-10-i%3*INTERVAL)%PERIOD;
        swim(residents[i],phase,clock+i*2.4,i===active,calm);
      }
      const since=clock-(turn+1)*INTERVAL,u=since/INTERVAL,blend=u*u*(3-2*u);
      const from=turn<0?residents[1]:residents[active],to=residents[(turn+1)%residents.length];
      let x,z;
      if((from.offsetX===0)!==(to.offsetX===0)){
        // At the bar, round the vault's east corner before crossing behind the rear rail.
        // Run the same curve backwards on the return, reaching each strike at rest.
        const leaving=from.offsetX===0,offshore=leaving?to:from,t=leaving?u:1-u,smooth=BL.pokerWhaleBreach.smooth;
        x=offshore.offsetX*smooth(.125,1,t);
        z=-10+(offshore.offsetZ+10)*smooth(0,.36,t);
      }else{
        const wind=Math.sin(Math.PI*u)**2;
        x=from.offsetX+(to.offsetX-from.offsetX)*blend+wind*2*Math.sin(2*Math.PI*u);
        // The long leg skirts the island. The coastal loop stays south of the lookout.
        const bow=coastal?(from===residents[2]?-6:4):from===residents[2]?46:-8;
        z=from.offsetZ+(to.offsetZ-from.offsetZ)*blend+wind*bow;
      }
      const w=residents[active];
      impactAge=w?since-10-w.contact:Infinity;
      breach.update(since-10,w,calm,x,z);
    };
    return {residents,breach,update,get impactAge(){return impactAge;}};
  };
  const build=lite=>{
    if(!cache.has(lite))cache.set(lite,scenery(lite));
    const g=cache.get(lite),root=S.createNode();
    // Glass does not write depth. Draw the lower water before the upper lip in grazing views.
    for(const geom of [g.reef,...g.bedMeshes])add(root,geom);
    const rays=add(root,g.shafts),channel=add(root,g.channel);
    for(const geom of [g.bay,g.surface,g.insets,g.bridgeWater])add(root,geom);
    const hall=G.distantHall(lite),rail=BL.pokerRailway;
    const falls=add(root,g.falls),distant=add(root,hall.frame);
    add(distant,hall.glass);
    add(distant,hall.ice);
    add(distant,rail.distantValley(),rail.edge,0,rail.origin);
    add(distant,g.span);
    distant.visible=false;
    const fromChapel=on=>{
      distant.visible=on && !deep;
      falls.visible=!on && !deep;
    };
    const cover=add(root,g.cover),tails=lite?canvasTails(falls):null;
    // Keep the storm, breach and wake with their pod. Their clocks continue
    // while the high view sees only the opaque surface.
    const wildlife=add(root,null);
    // Offsets from the bar feeding site. The original long route runs out
    // past the chapel, the second one turns back on the casino side.
    const main=stormTrack(wildlife,g,lite,[[0,0],[-127,3],[-170,70],[-350,71],[-430,69],[-595,65],
      [-550,8],[-417,4],[-288,7],[-151,4],[0,0],[0,0]],false);
    const coast=stormTrack(wildlife,g,lite,[[-103,96],[-191,101],[-146,110]],true);
    const pod=lookoutPod(wildlife,g,lite);
    const galleryWhale=BL.pokerBlueWhale.build(root,g.offshoreWhale,1);
    const guest=BL.pokerBlueWhale.build(wildlife,g.whale,.87);guest.body.visible=false;
    // Keep the public tank and the gallery whale intact. Restore transient
    // surface nodes (including the breaching pod) exactly as the visitor left them.
    const surface=root.children.filter(n=>n!==galleryWhale.body && n!==cover),shown=new Uint8Array(surface.length);
    let deep=false;
    const setDeep=on=>{
      if(deep===on)return;
      deep=on;
      for(let i=0;i<surface.length;i++){
        if(on)shown[i]=surface[i].visible;
        surface[i].visible=!on && !!shown[i];
      }
    };
    let age=12,peak=0,clock=0;
    const visit=value=>{
      if(value<1e9 || age<12 && value<=peak)return;
      age=0;peak=value;
      const scale=Math.min(1.10,.82+.09*Math.log10(value/1e9));
      guest.body.scale.x=guest.body.scale.y=guest.body.scale.z=scale;
    };
    const update=(dt,time,calm,camera)=>{
      clock+=dt;age=Math.min(12,age+dt);
      // Interior rooms hide the whole tank. Its poses are analytic on these clocks and resume on the first visible frame.
      if(!root.visible)return;
      const oceanTime=BL.net?.state?.room==="live"?BL.net.serverNow()/1000:clock;
      gallerySwim(galleryWhale,oceanTime,calm);
      // The submerged gallery has its own continuous canopy. From upstairs
      // the whale passes out of sight before it can enter the open span.
      const p=galleryWhale.body.position;
      const high=camera && camera.position.y>=crossing.CHAPEL.h;
      galleryWhale.body.visible=deep || !high && (p.x<outline[0][0]-10 || p.z<rear-10 || p.z>stationBank+10);
      if(deep){cover.visible=false;return;}
      if(tails && !calm)tails(dt);
      wildlife.visible=!high;
      const altitude=BL.pokerWhaleBreach.smooth(16,crossing.CHAPEL.h,camera?camera.position.y:0);
      channel.visible=altitude>0;
      channel.smokeOpacity=altitude;
      main.breach.cloud.smokeOpacity=coast.breach.cloud.smokeOpacity=1-altitude;
      pod(camera,oceanTime,calm);
      // Alternate strikes every half minute, including across hidden frames.
      main.update(clock,calm);
      coast.update(clock+INTERVAL/2,calm);
      rays.position.x=calm?0:.38*Math.sin(time*.16);
      guest.body.visible=age<12;
      if(guest.body.visible){
        const u=age/12,s=Math.sin(Math.PI*u),c=Math.cos(Math.PI*u),p=guest.body.position;
        p.x=29+32*u;p.y=TOP-21.6+4*s;p.z=-60+3*s;
        BL.pokerBlueWhale.pose(guest,time+.4,-Math.atan2(3*Math.PI*c,32),Math.atan2(4*Math.PI*c,32),.12*s,0,.8,calm);
      }
    };
    update(0,0,false);
    return {root,cover,fromChapel,visit,update,setDeep,residents:main.residents,galleryWhale,breach:main.breach,coast,get impactAge(){return main.impactAge;}};
  };
  BL.pokerAquarium=Object.freeze({build,BED,BAY,summitZ,farBank});
})();
