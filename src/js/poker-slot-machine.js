// Three two-seat sections per wall, clear of the glass. Local +z faces
// the visitor. Feet, chairs and displays all use the same local coordinates.
(()=>{
  "use strict";
  const BL=window.BL,S=BL.scene,M=BL.models,R=BL.pokerSlotRules,floor=BL.pokerGalleryLifts.lower;
  const width=2.15,seatZ=BL.pokerSlotFloor.seatZ;
  const pad={x:.455,y:.945,reach:.41,travel:.038};
  // Fascia, line lights, marquee break, signature symbol and the free last-reel cue.
  const themes=[
    ["#7123ba","#ec9bff","Wen","Rocket","LAUNCH DELAYED","NEXT STOP   •   LOW EARTH ORBIT"],
    ["#804016","#ffce67","Exit","Train","LAST CALL","FOUNDERS BOARD FIRST"],
    ["#cf082b","#24e7ff","Bitcoin Is","Microphone","CORRECTION","SOURCES SAY “THIS TIME FOR REAL”"],
    ["#ba1228","#ff7064","Ban It","Stamp","APPEAL","STILL PRODUCING BLOCKS"],
    ["#006b86","#56ffec","Mostly","Scales","REBALANCE","ONE DOLLAR   •   GIVE OR TAKE"],
    ["#136432","#85ff65","Trust Me","Safe","SECOND AUDIT","RESERVES VERIFIED BY BRO"],
    ["#a21c87","#ff9af5","Persian Rug","Carpet","UNROLL","LIQUIDITY HAS LEFT THE PALACE"],
    ["#5625ab","#ad9cff","Dev Left","Laptop","RECONNECT","LAST SEEN   •   BEFORE THE SALE"],
    ["#346e0b","#d9ff44","Infinite","Windmill","NEW CROP","PAID IN MORE OF ITSELF"],
    ["#ba2213","#ffc340","Proof of","Steak","SECOND HELPING","MEDIUM RARE   •   WELL STAKED"],
    ["#0c45a7","#6cddff","One Whale,","Whale","RECOUNT","99% TURNOUT   •   ONE VOTER"],
    ["#493766","#e5bdff","Decentralized","Printer","PAPER JAM","ALL NODES REPORT TO FLOOR 3"],
    ["#b33e06","#ff973a","Out of","Pump","REFUEL","TRANSACTION FAILED   •   FEE PAID"],
    ["#915309","#ffe93e","Toll","Barrier","RETURN TRIP","RECEIPT FEE NOT INCLUDED"],
    ["#89392a","#ffad87","Boil the","Tea","MORE STEAM","ENOUGH ENERGY FOR ONE CUP"],
    ["#13576c","#69ff81","Quantum","Atom","SUPERPOSITION","2 + 2   •   STILL COMPUTING"],
    ["#ac0763","#ff75df","Bubble","Bubble","REINFLATE","NO BUBBLE   •   JUST PRICE DISCOVERY"],
    ["#005274","#4cffe4","Deep","Treasure chest","RESURFACE","LIQUIDITY LOCKED   •   ON THE SEABED"]
  ];
  const places=R.machines.map(game=>{
    const i=game.index,{x,z,yaw,sn,cs}=BL.pokerSlotFloor.seats[i];
    const point=(u,v)=>({x:x+cs*u+sn*v,y:floor,z:z-sn*u+cs*v});
    return {game,x,z,yaw,sn,cs,point,stool:{x:0,z:seatZ,hx:.36,hz:.37},rise:1.43+.06*((i*3)%4),theme:themes[i]};
  });
  const body={x:0,z:-.28,hx:.725*width,hz:.955};
  const walkHeight=(a,b)=>{
    for(let i=0;i<places.length;i++){
      const m=places[i],dx=a-m.x,dz=b-m.z;
      if(Math.abs(dx)>3 || Math.abs(dz)>3)continue;
      const u=m.cs*dx-m.sn*dz,v=m.sn*dx+m.cs*dz;
      if(Math.abs(u)<body.hx && Math.abs(v-body.z)<body.hz)return floor+1.1+2.9*m.rise;
      if(Math.abs(u)<m.stool.hx && Math.abs(v-m.stool.z)<m.stool.hz)return floor+1.12;
    }
    return floor;
  };
  const clear=(ax,az,bx,bz,y,r)=>{
    if(y<floor-.5 || y>floor+6)return true;
    for(let i=0;i<places.length;i++){
      const m=places[i],dx=ax-m.x,dz=az-m.z;
      if(Math.abs(dx)>5 || Math.abs(dz)>5 || y>=floor+1.1+2.9*m.rise)continue;
      const u=m.cs*dx-m.sn*dz,v=m.sn*dx+m.cs*dz,U=m.cs*(bx-m.x)-m.sn*(bz-m.z),V=m.sn*(bx-m.x)+m.cs*(bz-m.z);
      if(BL.pokerModels.crosses(u,v,U,V,r,body) || y<floor+1.12 && BL.pokerModels.crosses(u,v,U,V,r,m.stool))return false;
    }
    return true;
  };
  const black="#101526",gun="#283448",bronze="#a9541d",gold="#ffb741",white="#fff7ca";
  const format=new Intl.NumberFormat("en-US");
  const money=n=>format.format(n);
  const depth=y=>.08+.228*(y-2.15)**2;
  // Intersect the same 24 strips as the curved glass. Work in the
  // cabinet's unstretched frame so panning and portrait FOV need no offsets.
  const onGlass=(m,ray,out)=>{
    const {sn,cs,x,z,rise}=m.place,ox=ray.ox-x,oz=ray.oz-z;
    const v=sn*ox+cs*oz,dv=sn*ray.dx+cs*ray.dz;
    const y=1.1+(ray.oy-floor-1.1)/rise,dy=ray.dy/rise,h=2.1/24;
    for(let i=0;i<24;i++){
      const base=1.1+i*h,a=depth(base),slope=(depth(base+h)-a)/h;
      const t=(a-v+slope*(y-base))/(dv-slope*dy),at=y+t*dy;
      if(!(t>0 && at>=base && at<base+h))continue;
      const u=(cs*(ox+t*ray.dx)-sn*(oz+t*ray.dz))/width;
      if(Math.abs(u)>.608)continue;
      out.x=768*(.5+u/1.216);out.y=1300*(3.2-at)/2.1-m.display.boardY;
      return true;
    }
    return false;
  };
  // The first 16 portraits and tokens have separate 4×4 sheets. The north
  // pair shares a 2×2 sheet with portraits above the corresponding tokens.
  const tile=(c,art,index,token,x,y,size,pad=3)=>{
    const pair=index>=16,cols=pair?2:4;
    const sheet=pair?art.north:token?art.tokens:art.cast;
    if(!art.ready || !sheet.width)return false;
    const k=pair?index-16+(token?2:0):index,d=sheet.width/cols;
    c.drawImage(sheet,k%cols*d+pad,Math.floor(k/cols)*d+pad,d-2*pad,d-2*pad,x,y,size,size);
    return true;
  };
  // Eight interleaved circuits follow the curved bezel. The same eight
  // meshes and switch caps are instanced across all eighteen towers.
  // Outside edges leave the gap between the paired screens clear.
  const handles={obituary:"#fb2247",moon:"#ee50ff",stable:"#12e2cc",rug:"#ff2873",
    steak:"#e82318",gas:"#ff710a",boil:"#f82437"};
  const grip=.89;
  let switchCap;
  const circuits=[];
  const build=(place,art)=>{
    const {game,x,z,yaw,point,rise,theme}=place,[base,blue]=theme;
    const root=S.createNode({position:{x,y:floor,z},rotation:{x:0,y:yaw,z:0}});
    // The volcanic wash starts four metres south of the gallery centre.
    const dark=z>4;
    const mount=(geometry,u=0,y=0,v=0)=>{
      geometry.skipFirelight=true;
      const n=S.createNode({geometry,position:{x:u,y,z:v}});
      S.addChild(root,n);return n;
    };
    const parts=[];
    const box=(x,y,z,w,h,d,color,emissive=.38,bevel=.012)=>parts.push(M.bevelBox({w,h,d,color,emissive,bevel,offset:{x,y,z}}));
    const disc=(x,y,z,r,h,color,emissive=.4)=>parts.push(M.moved(M.lathe({segments:28,color,emissive,
      profile:[[0,0],[r*.94,0],[r,h*.25],[r,h*.8],[r*.93,h],[0,h]]}),x,y,z));
    const beam=(u,y,v,a,b,d,size,color,e)=>parts.push(M.beam(u,y,v,a,b,d,size,color,e));
    let lever=null;
    if(handles[game.id]){
      const side=game.index%2?1:-1,pivot=1.695*side;
      // Steel shaft, brass collars, a lit equator and a polished ball.
      disc(0,0,0,.062,.82,"#c7dcf1",.76);
      for(const h of [.08,.2,.67,.728])disc(0,h,0,.085,.042,gold,1);
      disc(0,.266,0,.067,.352,gun,.6);
      for(let j=0;j<6;j++)disc(0,.294+j*.055,0,.071,.014,bronze);
      parts.push(M.lathe({segments:28,color:handles[game.id],emissive:.87,
        profile:[[0,.728],[.095,.746],[.143,.789],[.169,.844],[.177,grip],[.169,.936],
          [.143,.991],[.095,1.035],[.04,1.056],[0,1.06]]}));
      disc(0,.88,0,.179,.022,white,1.28);
      box(-side*.06,.983,.122,.046,.039,.038,white,1.23);
      lever=mount(M.merge(...parts),pivot,1.32,.185);parts.length=0;
      box(side*.728,1.24,.175,.162,.293,.335,gun,.55,.042);
      box(side*.769,1.255,.185,.105,.232,.35,bronze,.7,.033);
      box(side*.769,1.255,.366,.095,.09,.026,blue,1.24);
    }
    // Plinth, cash door and projecting wrist rail.
    box(0,.08,-.28,1.44,.16,1.85,black,.45,.05);
    box(0,.118,-.28,1.45,.031,1.86,gold,1.4);
    if(dark){
      box(0,.045,-.28,1.45,.042,1.86,blue,1.35,.01);
      box(0,.839,.49,1.19,.036,.038,blue,1.35,.008);
      for(const s of [-1,1])box(s*.548,.50,.401,.023,.59,.026,blue,1.25,.006);
    }
    box(0,.53,-.365,1.24,.80,1.54,gun,.4,.09);
    box(0,.55,.407,.76,.6,.06,black);
    box(0,.58,.449,.65,.45,.04,bronze);
    box(0,.58,.476,.62,.42,.022,black);
    for(let j=0;j<7;j++)box(0,.44+j*.025,.491,.45,.009,.01,gun,.55,.002);
    box(0,.70,.50,.43,.035,.016,blue,1.3);
    box(0,.96,-.28,1.44,.19,1.89,black,.46,.055);
    box(0,.932,-.28,1.45,.024,1.91,gold,1.3,.006);
    box(0,1.036,.59,1.4,.088,.16,gun,.54,.04);
    for(const u of [-.45,-.17,.045]){
      box(u,1.067,.475,.188,.031,.125,bronze);
      box(u,1.088,.475,.175,.022,.113,blue,1.4);
      box(u,1.105,.475,.154,.02,.092,black);
    }
    disc(.377,1.05,.534,.161,.044,bronze);
    // Extend the housing 56 cm behind the glass within the walk block.
    // The rear hatch and illuminated side rails face the perimeter aisle.
    box(0,2.135,-.61,1.26,2.24,1.165,black,.42,.07);
    box(0,2.12,-1.194,1.04,1.85,.036,gun,.54);
    box(0,2.12,-1.215,.97,1.77,.017,black,.54,.004);
    for(let j=0;j<8;j++)box(0,2.58+j*.045,-1.225,.74,.019,.016,gun,.72,.004);
    for(const s of [-1,1]){
      box(s*.63,2.135,-.67,.064,2.14,.81,gun,.5,.03);
      box(s*.666,2.135,-.99,.019,2.045,.048,blue,1.35,.008);
      box(s*.666,2.135,-.39,.02,2.045,.039,bronze,.85,.008);
      box(s*.54,2.12,-1.195,.017,1.92,.021,blue,1.2,.006);
    }
    const display=BL.pokerSlotFaces.create(place,art,tile,themes),glass=M.panel({w:1.216,h:2.1,tilesX:1,tilesY:24,color:"#ffffff",emissive:.82});
    for(let k=0;k<glass.verts.length;k+=3){
      const y=glass.verts[k+1]+=2.15;
      glass.verts[k+2]=depth(y);
    }
    glass.imageSurface=display.surface;glass.castShadow=false;
    const face=mount(glass);
    for(let i=0;i<24;i++){
      const y=1.1+i*2.1/24,Y=y+2.1/24,v=depth(y),V=depth(Y);
      for(const s of [-1,1]){
        box(s*.659,(y+Y)/2,(v+V)/4-.12,.118,.095,.28+(v+V)/2,gun,.48,.006);
        beam(s*.629,y,v+.035,s*.629,Y,V+.035,.031,blue,1.24);
        beam(s*.697,y,v+.032,s*.697,Y,V+.032,.032,bronze,.85);
      }
    }
    if(!circuits.length)for(let j=0;j<8;j++){
      const lamps=[];
      for(let k=j;k<48;k+=8){
        const y=1.1+(k+.5)*2.1/48;
        for(const sign of [-1,1])lamps.push(M.box({w:.023,h:.021,d:.023,
          color:k%5===0?white:gold,emissive:1.23,offset:{x:sign*.667,y,z:depth(y)+.037}}));
      }
      circuits.push(M.merge(...lamps));
    }
    const bulbs=circuits.map(g=>{
      const lamp=mount(g,0,1.1*(1-rise),0);
      lamp.scale.x=width;lamp.scale.y=rise;
      return lamp;
    });
    for(const y of [1.076,3.215])box(0,y,depth(y)-.045,1.34,.038,.12,blue,1.38);
    for(let i=0;i<3;i++)box(0,3.26+i*.07,-.375,1.39-i*.18,.075,1.45-i*.12,i===1?blue:black,i===1?1.25:.5);
    // The nameplate is recessed in a metal headpiece bolted to the
    // stepped roof. Keep its fascia and the glass on the same local scale.
    const arch=display.kind==="orbit" || display.kind==="diner",rail=display.kind==="rail";
    box(0,3.62,-.15,1.16,.43,.54,gun,.52,.042);
    box(0,3.62,.12,1.13,.39,.09,bronze,.76,.03);
    box(0,3.62,.164,1.09,.345,.036,blue,1.04);
    box(0,3.62,.184,1.061,.309,.026,black,.54);
    for(const side of [-1,1]){
      for(let j=0;j<3;j++){
        const h=rail?.12:.39-j*.085,u=side*(.585+j*.046);
        box(u,3.43+h/2,-.096,.041,h,.40,bronze,.8);
        box(u,3.43+h/2,.109,.019,h-.035,.03,j===1?gold:blue,1.13);
      }
      if(arch){
        beam(.016*side,3.965,-.02,.546*side,3.81,-.02,.049,bronze,.88);
        beam(.016*side,3.948,.019,.51*side,3.804,.019,.02,blue,1.07);
      }
    }
    if(arch)box(0,3.88,-.02,.065,.19,.12,gold,1);
    else{
      const tiers=rail?1:3;
      for(let j=0;j<tiers;j++)box(0,3.843+j*.04,-.105,1.06-j*.22,.039,.27,
        j===1?blue:bronze,j===1?1.05:.77);
    }
    const sign=M.panel({w:1.035,h:.28,tilesX:1,tilesY:1,color:"#ffffff",emissive:.83});
    let crown=null;
    const paintCrown=()=>{
      if(crown)return crown;
      const canvas=document.createElement("canvas");canvas.width=576;canvas.height=112;
      const c=canvas.getContext("2d"),name=game.title.toUpperCase();
      const enamel=c.createLinearGradient(0,0,0,112);
      enamel.addColorStop(0,base);enamel.addColorStop(.42,"#120f25");enamel.addColorStop(1,"#060919");
      c.fillStyle=enamel;c.fillRect(0,0,576,112);
      // Keep both colours and the full title on the crown. Fit the words
      // together so a long second half cannot run into the trim.
      c.font=display.slant+" 900 76px "+display.family;c.textAlign="left";
      const metrics=c.measureText(name);
      const prefix=theme[2].toUpperCase(),suffix=name.slice(prefix.length+1);
      const offset=c.measureText(prefix+" ").width;
      const span=offset+c.measureText(suffix).width;
      c.save();c.translate(288,56);
      c.scale(Math.min(1,526/span),Math.min(1,79/(metrics.actualBoundingBoxAscent+metrics.actualBoundingBoxDescent)));
      const yText=(metrics.actualBoundingBoxAscent-metrics.actualBoundingBoxDescent)/2;
      c.lineJoin="round";c.lineWidth=8;c.strokeStyle=black;
      c.strokeText(prefix,-span/2,yText);c.strokeText(suffix,offset-span/2,yText);
      c.fillStyle="#fff9df";c.fillText(prefix,-span/2,yText);
      c.fillStyle=blue;c.fillText(suffix,offset-span/2,yText);
      c.restore();
      c.fillStyle=blue;c.fillRect(36,5,504,3);c.fillRect(36,104,504,3);
      return crown=canvas;
    };
    // Most visits never come down to the casino floor: painted beside its screen at the lift, or when first shown.
    sign.imageSurface={get canvas(){return paintCrown();},version:1,rect:[-.5175,-.14,1.035,.28],smooth:true,rests:true};
    const plaque=mount(sign,0,1.1+2.52*rise,.2);
    plaque.scale.x=width;plaque.scale.y=rise;
    const frame=mount(M.merge(...parts));parts.length=0;
    // Widen the deck and stretch the tower above it, keeping the controls at hand height.
    frame.scale.x=face.scale.x=width;
    const verts=frame.geometry.verts;
    for(let i=1;i<verts.length;i+=3)if(verts[i]>1.1)verts[i]=1.1+(verts[i]-1.1)*rise;
    face.scale.y=rise;face.position.y=1.1*(1-rise);
    disc(0,0,1.31,.352,.072,black);disc(0,.07,1.31,.319,.034,gold,1);
    disc(0,.10,1.31,.096,.4,gun);disc(0,.23,1.31,.18,.022,bronze);
    if(dark){
      disc(0,.057,1.31,.353,.027,blue,1.25);
      box(0,.46,1.31,.69,.035,.60,blue,1.25,.016);
      box(0,1.074,1.61,.64,.033,.133,blue,1.25,.015);
    }
    box(0,.48,1.31,.685,.085,.59,gold,.78,.04);
    box(0,.56,1.31,.69,.14,.605,black,.56,.063);
    box(0,.83,1.612,.678,.57,.104,bronze,.69,.043);
    box(0,.85,1.61,.653,.54,.132,black,.49,.053);
    for(let i=-2;i<=2;i++)box(i*.119,.88,1.543,.109,.397,.067,base,.49,.029);
    // A second spin switch on the stool. The broad deck button is well
    // beyond arm's reach from the normal first-person camera position.
    const keyZ=1.31-pad.reach;
    box(.386,.69,1.31,.11,.33,.13,bronze);
    box(pad.x,.855,1.14,.298,.09,.82,black,.6,.035);
    box(pad.x,.887,1.14,.303,.023,.814,blue,1.12,.009);
    disc(pad.x,.90,keyZ,.147,.045,bronze);
    const node=mount(M.merge(...parts),0,0,seatZ-1.31),seat={...point(0,seatZ),floor,top:.63,yaw:yaw+Math.PI,node,label:game.title,slot:game};
    // The sign's picture keeps this scope for the visit: leave none of the pieces merged above in it.
    parts.length=0;
    // A regular pulls the stool forward. Leave behind its fully extended
    // back even if the player walked into the gap before taking the seat.
    seat.walkAt=point(0,seatZ+1.2);
    if(!switchCap){
      disc(0,0,0,.131,.043,white,1.24);
      disc(0,.043,0,.125,.023,gold,1.12);
      switchCap=M.merge(...parts);parts.length=0;
      switchCap.skipFirelight=true;
    }
    const button=S.createNode({geometry:switchCap,position:{x:pad.x,y:pad.y,z:keyZ}});
    S.addChild(node,button);
    const deck=mount(switchCap,.377*width,1.094,.534);
    deck.scale.x=width*1.12;deck.scale.z=1.12;deck.scale.y=.54;
    // The tower has its final height. Motion moves the whole lever or
    // stool and the chase changes lamp glow, never a face on these parts.
    if(BL.compactGeometry?.enabled)for(const part of [frame,node,lever,deck,...bulbs]){
      if(part)BL.compactGeometry.pack(part.geometry,{immutable:true,renderOnly:true,precision:64});
    }
    return {root,face,frame,seat,lever,display,place,game,button,bulbs,deck,paintCrown};
  };
  // The WebP symbols sit on a navy matte. Key it out once on decode,
  // including the holes in the scales and atom. Despill the antialiased
  // edge before compositing over light reels. Keep the north portraits.
  const cutouts=(img,north)=>{
    const w=img.naturalWidth,h=img.naturalHeight,top=north?h/2:0;
    const canvas=document.createElement("canvas");
    canvas.width=w;canvas.height=h;
    const c=canvas.getContext("2d");
    c.drawImage(img,0,0);
    const pixels=c.getImageData(0,top,w,h-top),d=pixels.data;
    const navy=north?40:22;
    for(let i=0;i<d.length;i+=4){
      const r=d[i],g=d[i+1],b=d[i+2];
      if(b<r || b<g || b<10)continue;
      const diff=Math.max(r,g,Math.abs(b-navy));
      if(diff>=44)continue;
      const alpha=Math.max(0,(diff-11)/33);
      d[i+3]=255*alpha;
      if(!alpha)continue;
      d[i]=r/alpha;d[i+1]=g/alpha;d[i+2]=(b-navy*(1-alpha))/alpha;
    }
    c.putImageData(pixels,0,top);
    return canvas;
  };
  // Decoded only for a visitor on the way down to the machines (`load`): the sheets are 25 MB of a phone's memory.
  const artwork=()=>{
    const art={ready:false,load(){if(!asked){asked=true;read();}}};
    const sheets=["news","icons","cast","tokens","north"];
    let asked=false;
    const read=()=>{
      let pending=sheets.length;
      const loaded=()=>{if(--pending===0)art.ready=true;};
      for(const k of sheets){
        const img=art[k]=new Image();
        img.onload=()=>{
          if(k==="tokens" || k==="icons" || k==="north")art[k]=cutouts(img,k==="north");
          // Unlike the cutouts, the portraits have not yet been read. A
          // deferred decode would block the first cabinet texture upload.
          if(k==="cast" && img.decode)img.decode().then(loaded,loaded);
          else loaded();
        };
        img.onerror=loaded;img.src=BL.pokerSlotArt[k];
      }
    };
    return art;
  };
  BL.pokerSlotMachine=Object.freeze({build,artwork,places,clear,walkHeight,floor,money,pad,grip,onGlass});
})();
