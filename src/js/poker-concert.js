// Concert stage and compass for the High Rollers ice.
(() => {
 "use strict";
 const BL=window.BL;
 const M=BL.models,pi=Math.PI;
 const unit=v=>{const n=Math.hypot(...v);return v.map(c=>c/n);};
 const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
 const skin="#1a191a",finger="#2b2929";
 // Broad, faceted pads follow the local axes of the neck or the bow.
 // The ridge spans all four knuckles so the fingers emerge from one palm.
 const bolster=(place,x,y,z,w,h,d,color)=>{
   const g=M.lathe({profile:[[0,-.5],[.32,-.45],[.47,-.29],[.5,.05],[.45,.31],[.3,.46],[0,.5]],color,emissive:.43,segments:10});
   const v=g.verts;
   for(let j=0;j<v.length;j+=3){
     const pt=place(x+v[j]*w,y+v[j+1]*h,z+v[j+2]*d);
     v[j]=pt[0];v[j+1]=pt[1];v[j+2]=pt[2];
   }
   return g;
 };
 // A continuous faceted finger leaves a rounded knuckle and a narrow fingertip
 // even in a close shot. Each ring lies across its local finger segment.
 const curvedFinger=(joints,color,place,axis=[1,0,0])=>{
   const g=M.geometry(),rgb=BL.math.hexToRgb(color),rings=[];
   const rim=BL.math.hexToRgb("#413935");
   for(let j=0;j<joints.length;j++){
     const joint=joints[j],a=joints[Math.max(0,j-1)],b=joints[Math.min(joints.length-1,j+1)];
     const tangent=unit([b[0]-a[0],b[1]-a[1],b[2]-a[2]]);
     const across=unit(cross(tangent,axis)),along=cross(tangent,across),ring=[];
     for(let k=0;k<8;k++){
       const radius=joint[3]*1.13,c=Math.cos(k*pi/4)*radius,d=Math.sin(k*pi/4)*radius;
       ring.push(M.pushVert(g,...place(...[0,1,2].map(i=>joint[i]+c*across[i]+d*along[i]))));
     }
     if(j)for(let k=0;k<8;k++){
       const n=(k+1)%8,last=rings[j-1];
       const lit=(k===1 || k===2) && j<4;
       M.face(g,[last[k],last[n],ring[n],ring[k]],lit?rim:rgb,{emissive:lit?.64:j===2?.55:.48});
     }
     rings.push(ring);
   }
   M.face(g,rings[0].slice().reverse(),rgb,{emissive:.50});
   M.face(g,rings[rings.length-1],rgb,{emissive:.50});
   return g;
 };
 // The cello and upright share the thumb under the neck and the arch
 // between knuckle and string. Only the reach along local -x stretches.
 function celloHeel(neck){
   return [bolster(neck,.14,.636,.028,.217,.326,.217,skin),
     bolster(neck,.047,.629,-.053,.182,.206,.131,skin),
     curvedFinger([[.075,.617,-.05,.053],[-.014,.641,-.068,.043],
       [-.077,.662,-.019,.034],[-.068,.673,.027,.023]],finger,neck,[0,1,0])];
 }
 const stopArch=arch=>curvedFinger([[0,0,0,.027],[-.018,0,.048,.038],
   [-.059,0,.079,.035],[-.103,0,.073,.031],[-.136,0,.045,.026],
   [-.151,0,.018,.022],[-.155,0,0,.014]],finger,arch,[0,1,0]);
 function aimStop(n,fingerTurn,dx,dy,dz){
   const distance=Math.hypot(dx,dy);
   n.scale.x=Math.hypot(distance,dz)/.155;
   BL.math.quat.fromAxisAngle(fingerTurn,0,0,1,Math.atan2(dy,dx));
   BL.math.quat.fromAxisAngle(n.quaternion,0,1,0,Math.atan2(dz,distance));
   BL.math.quat.multiply(n.quaternion,fingerTurn,n.quaternion);
 }
 const build=(deck,z,posts,lite,rug)=>{
 const sc=BL.scene,TAU=2*pi;
 const board=BL.pokerPerformance.board;
 // Rows follow the index through little finger. The middle and ring
 // fingers share more of a bend than the independently reaching index.
 const coupling=[
   [0,.35,.13,.05],
   [.43,0,.56,.22],
   [.16,.61,0,.52],
   [.06,.24,.57,0]
 ];

 const brass="#d49b48",ink="#20232b",gold="#ffda87",wood="#572823",green="#103d36",red="#79233b",opal="#ffdf9a";
 function put(parent,g,x=0,y=0,z=0,yaw=0){
  const n=sc.createNode({geometry:g,position:{x,y,z}});n.rotation.y=yaw;sc.addChild(parent,n);return n;
 }
 const box=(x,y,z,w,h,d,c,e=.28)=>M.box({w,h,d,color:c,offset:{x,y,z},emissive:e});
 const lat=(x,y,z,profile,color,emissive=.3,segments=12)=>M.moved(M.lathe({profile,color,emissive,segments}),x,y,z);
 const beam=(a,b,w,c,e=.35)=>M.beam(...a,...b,w,c,e);
 const rot=(g,a,x,y,z)=>M.moved(M.turnedZ(g,a),x,y,z);
 function oval(x,y,z,w,h,d,c,e=.3){const g=lat(0,0,0,[[0,-h/2],[w*.42,-h/2],[w/2,-h*.32],[w/2,h*.32],[w*.42,h/2],[0,h/2]],c,e,32);for(let i=2;i<g.verts.length;i+=3)g.verts[i]*=d/w;return M.moved(g,x,y,z)}
 function lantern(rail=false){
  const patina="#184241",bronze="#633921",honey="#eeaf4a",v=[];
  // Put a flat face of each octagon along the rail, with the cage
  // uprights at its corners.
  const course=(profile,c,e=.49)=>{
    const g=lat(0,0,0,profile,c,e,8);
    v.push(rail?M.turnedY(g,pi/8):g);
  };
  course([[0,0],[.249,0],[.246,.046],[.194,.089],[.145,.11],[.104,.172],[.125,.213],[.229,.289],[.251,.33],[0,.33]],bronze);
  course([[.202,.36],[.217,.42],[.246,.808],[.237,.894]],"#ffce77",1.08);
  course([[.218,.426],[.228,.49],[.243,.757],[.247,.822]],"#ffe6af",1.26);
  course([[0,.865],[.28,.882],[.309,.931],[.299,.976],[.245,.999],[.206,1.061],[.132,1.13],[.048,1.151],[0,1.151]],patina,.44);
  for(const [y,r,d] of [[.047,.237,.025],[.122,.149,.028],[.201,.143,.026],[.296,.255,.029],[.34,.267,.044],[.394,.226,.016],[.834,.263,.017],[.872,.284,.048],[.947,.313,.022],[1.132,.119,.028],[1.185,.07,.028]])
    course([[r*.70,y],[r,y],[r,y+d*.58],[r*.91,y+d],[0,y+d]],y===.34||y===.872?honey:brass,.62);
  for(let j=0;j<8;j++){
    const a=(j+.5)*pi/4;
    const at=(r,y,a0=a)=>[r*Math.sin(a0),y,r*Math.cos(a0)];
    v.push(beam(at(.218,.363),at(.26,.88),.027,bronze,.53),
      beam(at(.222,.375),at(.25,.489,a+pi/8),.015,brass,.52),
      beam(at(.222,.375),at(.25,.489,a-pi/8),.015,brass,.52),
      beam(at(.266,.861),at(.258,.749,a+pi/8),.017,brass),
      beam(at(.266,.861),at(.258,.749,a-pi/8),.017,brass),
      beam(at(.293,.955),at(.147,1.123),.022,honey,.68),
      beam(at(.147,1.123),at(.063,1.148),.021,honey,.65));
  }
  course([[0,1.145],[.05,1.155],[.045,1.198],[.074,1.25],[.04,1.283],[0,1.361]],honey,.64);
  return M.merge(...v)
 }
 const lamp=lantern();
 const railTop=BL.pokerTreasuryLayout.rail.top;
 // The pier's gilt cage: a moulded plinth and cornice, turned colonettes at the corners, and on all four faces a
 // framed panel with a snowflake medallion, a domed boss and small drops above and below it.
 const pierTrim=[box(0,1.125,0,.581,.084,.581,"#704120",.55),box(0,1.174,0,.53,.025,.53,gold,.73),box(0,1.078,0,.556,.016,.556,gold,.72),
   box(0,.922,0,.54,.057,.54,brass,.5),box(0,.888,0,.512,.014,.512,gold,.72),box(0,.956,0,.512,.012,.512,gold,.7),
   box(0,.223,0,.535,.046,.535,brass,.49),box(0,.254,0,.508,.016,.508,gold,.72),box(0,.196,0,.55,.012,.55,gold,.66)];
 for(const sx of [-1,1])for(const sz of [-1,1])
   pierTrim.push(lat(.192*sx,.262,.192*sz,[[0,0],[.03,0],[.034,.012],[.024,.03],[.019,.05],[.017,.56],[.024,.584],[.031,.6],[.028,.618],[0,.618]],gold,.66,8),
     lat(.192*sx,.88,.192*sz,[[0,0],[.022,0],[.03,.018],[.02,.036],[0,.05]],gold,.72,8));
 const panel=[box(0,.335,.218,.27,.022,.02,gold,.7),box(0,.835,.218,.27,.022,.02,gold,.7),
   box(-.125,.585,.218,.02,.5,.02,gold,.7),box(.125,.585,.218,.02,.5,.02,gold,.7),
   box(0,.585,.212,.23,.48,.008,"#8a5a26",.4),
   M.moved(M.merge(BL.pokerIce.snowflake(.111,6,lite,gold)),0,.585,.225),
   M.forward(M.lathe({profile:[[0,0],[.034,0],[.03,.016],[.018,.027],[0,.031]],color:"#fff0c0",emissive:.9,segments:10}),{y:.585,z:.226})];
 for(const s of [-1,1])panel.push(rot(box(0,0,0,.05,.05,.018,gold,.72),pi/4,0,.585+s*.175,.222),
   lat(0,.585+s*.21-.012,.226,[[0,0],[.012,0],[.016,.012],[.008,.024],[0,.024]],gold,.72,6));
 const face=M.merge(...panel);
 for(let k=0;k<4;k++)pierTrim.push(M.turnedY(M.merge(face),k*pi/2));
 const standard=M.merge(...pierTrim,M.moved(lantern(true),0,railTop+.073,0));
 for(const [x,pz,yaw] of posts)put(deck,standard,x,0,pz,yaw);
 // Engraving sits in the slab. Thin glacial edges catch the moon along the incisions.
 const rose=M.geometry(),pt=(a,r,h=.003)=>[Math.sin(a)*r,h,-Math.cos(a)*r];
 const cut=(pts,c,e)=>{
   const f=pts.map(p=>M.pushVert(rose,...p));M.face(rose,f,BL.math.hexToRgb(c),{emissive:e});
   M.face(rose,f.slice().reverse(),BL.math.hexToRgb(c),{emissive:e});
 };
 const stroke=(a,b,w,c,e)=>{
   const x=b[0]-a[0],z=b[2]-a[2],d=Math.hypot(x,z),i=z*w/d,j=-x*w/d;
   cut([[a[0]-i,a[1],a[2]-j],[b[0]-i,b[1],b[2]-j],[b[0]+i,b[1],b[2]+j],[a[0]+i,a[1],a[2]+j]],c,e);
 };
 for(let k=0;k<128;k++){
   const a=k*TAU/128;
   if(k%32===0||k%32===1||k%32===31)continue;
   stroke(pt(a,k%4===0?5.048:5.185),pt(a,5.309),k%4===0?.018:.011,k%4===0?"#ecffff":"#8bdaef",.91);
 }
 const glyphs=[[[0,4],[0,0],[3,4],[3,0]],[[3,0],[0,0],[0,2],[2.5,2],null,[0,2],[0,4],[3,4]],[[3,0],[0,0],[0,2],[3,2],[3,4],[0,4]],[[0,0],[.25,4],[1.5,2],[2.75,4],[3,0]]];
 for(let k=0;k<4;k++){
   const a=k*pi/2;
   let prev=null;
   for(const p of glyphs[k]){
     if(!p){prev=null;continue;}
     const p0=pt(a+(p[0]-1.5)*.016,5.329-p[1]*.073,.004);
     if(prev)stroke(prev,p0,.023,"#c0faff",1.08);prev=p0;
   }
 }
 put(deck,rose,0,0,z);
 // The apron, footlights and carpet share one oval. Use short, faceted
 // lenses instead of a full lathed sphere for every bulb.
 const stageZ=BL.pokerTreasuryLayout.outline.stageZ,band=put(deck,null,0,0,stageZ),v=[];
 const bronze="#84512d",pine="#082927",bulbs=[];
 const lens=(x,y,z,r,c=opal,e=1.15)=>lat(x,y,z,[[0,-r],[r,0],[0,r]],c,e,8);
 const stageRing=(profile,c,e)=>{
   const g=lat(0,0,0,profile,c,e,64);
   for(let j=2;j<g.verts.length;j+=3)g.verts[j]*=2.71/6.15;
   v.push(g);
 };
 stageRing([[0,.018],[6.1,.018],[6.15,.068],[6.12,.12],[6,.16],[6,.345],[5.91,.414],[0,.414]],wood,.38);
 stageRing([[6.15,.074],[6.15,.109],[6.08,.146],[5.99,.16]],brass,.57);
 stageRing([[6.02,.16],[6.02,.335]],"#281520",.37);
 stageRing([[6,.309],[6.05,.34],[6.04,.367],[5.93,.387]],brass,.57);
 stageRing([[5.98,.37],[5.96,.396],[5.9,.414]],gold,.71);
 stageRing([[5.92,.411],[5.86,.435],[5.63,.438],[5.59,.445],[0,.445]],"#661931",.45);
 stageRing([[5.78,.439],[5.74,.439]],brass,.52);
 stageRing([[5.36,.448],[5.324,.448]],"#d09260",.44);
 const edge=(a,r,y)=>[r*Math.sin(a),y,r*2.71/6.15*Math.cos(a)];
 for(let k=0;k<48;k++){
   const a=TAU*k/48,x=6.026*Math.sin(a),z=2.66*Math.cos(a);
   v.push(lens(x,.237,z,.083,bronze,.52));
   bulbs.push(lens(x*1.009,.237,z*1.022,.061));
   const angle=a+pi/48;
   v.push(rot(box(0,0,0,.072,.072,.072,brass,.53),pi/4,...edge(angle,6.03,.236)));
 }
 // Interlocking diamonds woven into the velvet border.
 const embroidery=M.geometry(),silks=["#b24654","#ba7756","#903045","#733044"].map(BL.math.hexToRgb);
 for(let k=0;k<72;k++){
   const a=k*TAU/72,d=pi/72;
   const corners=[edge(a-d,5.55,.448),edge(a,5.713,.448),edge(a+d,5.55,.448),edge(a,5.392,.448)];
   const ids=corners.map(p=>M.pushVert(embroidery,...p)),mid=M.pushVert(embroidery,...edge(a,5.55,.449));
   for(let j=0;j<4;j++)M.face(embroidery,[ids[j],ids[(j+1)%4],mid],
     silks[j],{emissive:.39});
 }
 // A smaller echo of the compass fills the space between the inner desks.
 const petal=(a,r)=>M.pushVert(embroidery,1.02*r*Math.sin(a),.448,1.35+.612*r*Math.cos(a));
 for(let k=0;k<16;k++){
   const a=k*pi/8,tip=petal(a,k%2?.74:1),root=petal(a,.157);
   for(const s of [-1,1]){
     const shoulder=petal(a+s*pi/16,.396);
     M.face(embroidery,s<0?[root,shoulder,tip]:[root,tip,shoulder],silks[s<0?2:0],{emissive:.38});
   }
 }
 v.push(embroidery);
 // A single arched soundboard behind the quartet. The fan leaves step
 // down in colour behind the players, keeping their silhouettes distinct.
 const crown=x=>3.31+1.17*Math.cos(x*pi/6.4);
 const arc=Array.from({length:25},(_,j)=>[(12-j)*.265,crown((12-j)*.265)]);
 v.push(M.moved(M.prism([[-3.18,.41],[3.18,.41],...arc],.224,pine,.42),0,0,-1.58));
 for(let j=0;j<24;j++){
   const [x,h]=arc[j],[u,w]=arc[j+1];
   v.push(M.moved(M.prism([[0,1.08],[x,h-.19],[u,w-.19]],.022,
     j%2?"#10433d":"#153a35",.44),0,0,-1.45));
   for(const [dy,width,color] of [[0,.118,bronze],[-.047,.044,gold],[-.193,.041,brass]])
     v.push(beam([x,h+dy,-1.393],[u,w+dy,-1.393],width,color,.62));
   v.push(lens((x+u)*.5,(h+w)*.5-.12,-1.381,.031));
 }
 for(let j=0;j<arc.length;j+=2){
   const [x,h]=arc[j];
   v.push(beam([0,1.08,-1.407],[x,h-.19,-1.407],.024,brass,.54));
 }
 // A scalloped fan crowns the sounding board. Flush amber cabochons
 // follow the rise of the arch and share a single dimmer with the footlights.
 for(let i=-8;i<=8;i++){
   const x=i*.29,y=crown(x),h=.16+.73*(1-Math.abs(i)/9)**2;
   const u=x*1.12,tip=y+h;
   const blade=(w,base,peak,z,c,e)=>M.moved(M.prism([[x-w,y+base],[x+w,y+base],
     [u+w,tip+peak-.114],[u,tip+peak],[u-w,tip+peak-.114]],.047,c,e),0,0,z);
   v.push(blade(.15,-.14,0,-1.56,brass,.58),blade(.119,-.063,-.046,-1.524,pine,.51),
     beam([x,y,-1.49],[u,tip-.085,-1.49],.022,gold,.66));
   if(i%2===0)bulbs.push(lens(u,tip-.082,-1.463,i?.036:.06,"#ffe7af",.93));
 }
 // The lyre is repeated in miniature on the audience side of each desk.
 function lyre(scale,y,z){
   const parts=[];
   for(const s of [-1,1]){
     const arm=[[0,-.46],[.27,-.4],[.415,-.19],[.387,.015],[.292,.235],[.343,.39],[.451,.43]];
     for(let j=1;j<arm.length;j++){
       const [x0,y0]=arm[j-1],[x1,y1]=arm[j];
       parts.push(beam([x0*s,y0,0],[x1*s,y1,0],j<3?.091:.063,gold,.70));
     }
     parts.push(lens(.448*s,.43,0,.058,gold,.75));
   }
   parts.push(box(0,.254,0,.643,.065,.066,brass,.66),box(0,-.48,0,.48,.072,.081,brass,.65));
   for(let k=-3;k<=3;k++)parts.push(box(k*.075,-.102+.012*Math.abs(k),0,.018,.689-.025*Math.abs(k),.018,gold,.68));
   const g=M.merge(...parts);
   for(let j=0;j<g.verts.length;j++)g.verts[j]*=scale;
   return M.moved(g,0,y,z);
 }
 // Paired sprays of gilded leaves pick up the lyre on the wing curtains.
 for(const side of [-1,1]){
   for(let j=0;j<5;j++){
     const a=side*(.76+j*.139),r=1.16+.135*j;
     const x=Math.sin(a),y=Math.cos(a)*.62;
     v.push(M.moved(M.prism([[x*.81,3.39+y*.81],[x*r-.058,3.39+y*r-.068],
       [x*(r+.21),3.39+y*(r+.21)],[x*r+.058,3.39+y*r+.068]],.028,j%2?brass:gold,.61),0,0,-1.36));
   }
 }
 const crestY=3.39;
 const medal=(r,z,c,e)=>M.moved(M.turnedX(lat(0,0,0,[[r,-.049],[r,0],[r*.966,.017],[0,.017]],c,e,32),pi/2),0,crestY,z);
 v.push(medal(.81,-1.33,bronze,.56),medal(.767,-1.306,gold,.65),medal(.728,-1.277,pine,.51),
   medal(.659,-1.25,brass,.62),medal(.641,-1.225,"#0b302d",.46),lyre(1.01,crestY,-1.15));
 for(let k=0;k<24;k++){
   const a=TAU*k/24;
   v.push(lens(.697*Math.sin(a),crestY+.697*Math.cos(a),-1.251,k%6?.019:.035));
 }
 for(const side of [-1,1]){
   // A brass pair of downlights below the arch on either side.
   for(const xx of [1.37,2.53]){
     const x=side*xx,y=crown(x)-.31;
     v.push(beam([x,y+.146,-1.4],[x,y,-1.16],.041,brass,.58),
       lat(x,y-.095,-1.155,[[.141,0],[.141,.029],[.102,.057],[.072,.148],[0,.148]],bronze,.55,10),
       lat(x,y-.098,-1.155,[[.137,0],[.15,.012],[.145,.035]],gold,.75,10),
       lens(x,y-.082,-1.155,.096,"#ffe5ac",1.14));
   }
   // Gather the velvet at the tieback. Adjacent pleats share the same
   // hem, waist and header, so the folds stay closed from both sides.
   v.push(box(side*4.09,2.145,-1.487,2.03,3.45,.136,"#481426",.41));
   const cloth=M.geometry(),folds=[];
   for(let k=0;k<=24;k++){
     const t=k/24,z=-1.192+.119*Math.cos(k*pi/2);
     const column=[[3.14+1.86*t,.411,z],[3.74+1.23*t,1.29,z-.025],
       [4.26+.59*t,1.94,z-.072],[3.65+1.32*t,2.59,z],[3.11+1.92*t,3.92,z]];
     folds.push(column.map(([x,y,d])=>M.pushVert(cloth,side*x,y,d)));
     if(k)for(let j=0;j<4;j++){
       const a=folds[k-1],b=folds[k],ids=[a[j],b[j],b[j+1],a[j+1]];
       const c=BL.math.hexToRgb(["#a32f48","#742039","#57122c","#881c35"][k%4]);
       M.face(cloth,ids,c,{emissive:.44});
       M.face(cloth,ids.slice().reverse(),c,{emissive:.41});
     }
   }
   // Swept gold piping along the drawn edge and a cord above the tassel.
   for(const [x,y,u,h] of [[3.14,.411,3.74,1.29],[3.74,1.29,4.26,1.94],
     [4.26,1.94,3.65,2.59],[3.65,2.59,3.11,3.92]]){
     v.push(beam([side*x,y,-1.052],[side*u,h,-1.052],.033,brass,.56));
   }
   v.push(cloth,box(side*4.56,1.942,-1.189,.693,.15,.239,brass,.63),
     rot(box(0,0,0,.192,.192,.065,gold,.73),pi/4,side*4.32,1.942,-1.043),
     beam([side*4.3,1.94,-1.01],[side*4.19,1.56,-.991],.032,gold,.55),
     lat(side*4.19,1.29,-.99,[[.099,0],[.043,.173],[.058,.228],[0,.296]],brass,.63,8));
   for(const x of [side*3.12,side*5.06]){
     v.push(lat(x,0,-1.236,[[.197,.404],[.199,.586],[.112,.756],[.106,3.65],[.205,3.79],[.2,4.004],[0,4.02]],bronze,.48,10),
       lat(x,4.01,-1.236,[[.108,0],[.144,.103],[0,.318]],gold,.67,8));
     for(const y of [.59,.716,3.701,3.96])v.push(lat(x,y,-1.236,[[.179,0],[.179,.047],[.086,.065]],gold,.61,10));
     for(const dx of [-.052,.052])v.push(box(x+dx,2.204,-1.137,.022,2.944,.027,brass,.64));
   }
   v.push(box(side*4.09,3.92,-1.194,2.18,.143,.255,brass,.67));
   for(let j=0;j<12;j++){
     const t=(j+.5)/12,x=side*(3.1+1.98*t),h=.223+.325*Math.sin(pi*t);
     v.push(box(x,3.858-h/2,-.998,.169,h,.185,j%2?"#71142d":"#972741",.46),
       box(x,3.862-h,-.998,.172,.047,.2,brass,.64),
       beam([x,3.86-h,-.91],[x,3.762-h,-.91],.015,gold,.6),
       lens(x,3.76-h,-.91,.032,gold,.69));
   }
   for(let j=0;j<2;j++){
     const x=side*(4.48+j*.77),z=.69-j*.75,h=1.55+j*.58;
     v.push(lat(x,0,z,[[0,.219],[.255,.357],[.235,.483],[.124,.572],[.09,h-.209],[.223,h],[0,h]],pine,.46),
       lat(x,h,z,[[.134,-.132],[.227,-.054],[.247,0],[0,0]],brass,.63),
       lat(x,.49,z,[[.246,0],[.222,.043],[.113,.112]],brass,.58));
     put(band,lamp,x,h,z);
   }
 }
 // The water side is visible from the rail and from the air. Frame the
 // back of the arch as a set of stepped inlaid panels with a matching seal.
 v.push(box(0,.564,-1.718,6.38,.243,.13,wood),
   box(0,.693,-1.741,6.39,.047,.102,brass,.64),lyre(1.14,2.63,-1.752));
 for(let j=1;j<arc.length;j++){
   const [x,h]=arc[j-1],[u,w]=arc[j];
   v.push(beam([x,h,-1.702],[u,w,-1.702],.081,brass,.57),
     beam([x,h-.132,-1.709],[u,w-.132,-1.709],.032,gold,.55));
 }
 for(const side of [-1,1]){
   for(let j=0;j<6;j++){
     const x=side*(1.15+j*.35),top=4.03-j*.166;
     v.push(box(x,(.753+top)/2,-1.712,.324,top-.753,.04,j%2?green:"#133934",.42),
       box(x,(.766+top)/2,-1.745,.024,top-.766,.028,bronze,.51),
       rot(box(0,0,0,.122,.122,.031,brass,.57),pi/4,x,top-.138,-1.758));
   }
   for(const dir of [-1,1]){
     v.push(beam([0,2.63+dir*1.345,-1.72],[side*1.07,2.63,-1.72],.066,brass,.61),
       beam([0,2.63+dir*1.183,-1.704],[side*.925,2.63,-1.704],.024,gold,.58));
   }
   const x=4.09*side;
   for(const dir of [-1,1]){
     v.push(box(x+dir*.883,2.168,-1.589,.074,3.454,.081,bronze,.6),
       box(x,2.17+dir*1.575,-1.59,1.768,.069,.077,brass,.57));
     for(const s of [-1,1]){
       v.push(beam([x,2.17+dir*1.301,-1.58],[x+s*.602,2.17,-1.58],.034,brass,.55),
         beam([x+s*.852,2.17+dir*.963,-1.58],[x+s*.38,2.17+dir*1.543,-1.58],.037,brass,.59));
     }
   }
   v.push(rot(box(0,0,0,.415,.415,.051,bronze,.58),pi/4,x,2.17,-1.585),
     rot(box(0,0,0,.251,.251,.04,gold,.68),pi/4,x,2.17,-1.622));
 }
 const lamps=put(band,M.merge(...bulbs));
 put(band,M.merge(...v));
 // The show keeps this scope for the visit: none of the pieces merged into the stage stays in it.
 bulbs.length=v.length=0;
 const {wings,lounges,couches,coffee}=BL.pokerTreasuryLayout.outline,visitors=[];
 const floor=BL.pokerTreasuryLayout.bounds.deck;
 const [bar,booth]=wings;
 // Fan the seats toward the nearer poker row before turning the whole booth inward.
 const rowZ=z-BL.pokerTreasuryLayout.deck.rowGap/2;
 const seatYaw=(wing,x,dz)=>Math.atan2(Math.sign(wing.x)*BL.pokerTreasuryLayout.deck.pokerX-wing.x-x,rowZ-wing.z-dz);
 const counter=put(deck,null,bar.x,0,bar.z),salon=put(deck,null,booth.x,0,booth.z,booth.yaw);
 const plush="#a03950",lacquer="#371f28",jade="#175447";
 // Give all six rugs one woven surface. Keep them outside the stage's
 // Canvas depth layer so both renderers can use the pile texture.
 const layRug=(x,z,yaw,span=1)=>{
   const mat=put(deck,rug,x,.076,z,yaw);
   mat.rotation.x=-pi/2;mat.scale.x=span;
 };
 layRug(bar.x,bar.z,0);layRug(booth.x,booth.z,booth.yaw);
 const parts=[box(0,1.51,-1.56,4.77,2.94,.26,wood),box(0,1.67,-1.4,4.52,2.49,.12,green)];
 for(const h of [.89,1.64,2.39,2.98]){
   parts.push(box(0,h,-1.32,4.88,.112,.61,wood),box(0,h,-1,4.92,.043,.035,brass,.66),
     box(0,h-.064,-1.19,4.62,.025,.07,opal,.94));
 }
 for(let i=-2;i<=2;i++)parts.push(box(i*1.15,1.68,-1.28,.075,2.61,.19,brass));
 const stem=BL.pokerTerrace.cocktail(2);
 for(const side of [-1,1]){
   parts.push(box(side*2.41,1.54,-1.34,.2,3.01,.45,green),box(side*2.41,2.92,-1.34,.27,.1,.51,gold,.54));
   put(counter,lamp,side*2.41,2.98,-1.34);
   for(let i=0;i<3;i++){
     const x=side*(1.36+i*.33);
     put(counter,stem,x,2.446,-1.16);
     put(counter,stem.glassShell,x,2.446,-1.16);
   }
 }
 // A raised brass-framed nameplate clears the working bartender.
 parts.push(box(0,3.41,-1.25,2.87,.72,.2,brass),box(0,3.41,-1.13,2.73,.58,.08,green),
   box(-1.02,3.06,-1.25,.14,.23,.18,brass),box(1.02,3.06,-1.25,.14,.23,.18,brass));
 put(counter,BL.pokerIce.line("MINUET",.078,gold,true).geometry,0,3.41,-1.08);
 // Short chords form a continuous bowed walnut counter. Pair each fluted
 // front panel with the foot rail at the same angle.
 const front=x=>.59-.085*x*x;
 for(let i=-7;i<=7;i++){
   const x=i*.35,z=front(x),yaw=Math.atan(.17*x),width=.35/Math.cos(yaw);
   const part=(y,d,w,h,depth,c,e,dx=0)=>parts.push(M.moved(M.turnedY(box(dx,0,d,w,h,depth,c,e),yaw),x,y,z));
   part(.66,0,width+.025,1.17,.66,jade);
   for(let j=-1;j<=1;j++)part(.69,.336,.075,.82,.035,j?"#20534a":"#29655a",.32,j*.108);
   part(.66,.356,.028,1.08,.044,brass);
   part(.19,0,width+.064,.14,.81,wood);
   part(1.17,0,width+.064,.092,.88,brass,.63);
   part(1.27,0,width+.064,.136,.96,lacquer);
   part(1.337,0,width+.064,.026,.97,"#29504b",.36);
   part(1.316,.484,width+.03,.027,.014,gold,.57);
   part(1.123,.403,width+.03,.025,.026,opal,.86);
   if(i%3===0)part(.31,.44,.04,.04,.18,brass);
   part(.31,.53,width+.056,.054,.054,gold,.53);
 }
 put(counter,M.merge(...parts));parts.length=0;
 BL.pokerTerrace.minuetStock(counter,put,lite,1.91,front(1.91));
 const stool=M.merge(lat(0,0,0,[[0,.07],[.42,.07],[.405,.14],[.14,.22],[.096,.58],[.33,.67],[0,.67]],brass,.48),
   lat(0,0,0,[[.23,.28],[.25,.305],[.25,.34],[.23,.36]],gold,.53),
   oval(0,.685,0,.85,.1,.85,wood),oval(0,.74,0,.88,.07,.88,gold,.54),oval(0,.815,0,.86,.14,.86,plush,.44));
 // Leave the tray a clear approach to the centre of the counter.
 for(const x of [-2.32,-1.2,1.2,2.32]){
   const z=front(x)+1.17,node=put(counter,stool,x,0,z);
   visitors.push({node,label:"Minuet bar",x:bar.x+x,z:bar.z+z,floor,top:.885,yaw:seatYaw(bar,x,z)});
 }
 // The booth and both heights of couch use the same walnut frame, piped
 // velvet and rolled arms. Each cushion stays a separate selection target.
 const padded=(x,y,z,w,h,d,tone,bevel)=>M.bevelBox({w,h,d,color:tone,bevel,emissive:.37,offset:{x,y,z}});
 const velvet="#116063",welt="#52938b",walnut="#452124";
 const cushionParts=[
   padded(0,.31,0,1.335,.46,1.1,walnut,.045),box(0,.174,0,1.34,.034,1.116,brass,.5),
   box(0,.452,0,1.34,.022,1.11,brass,.5),padded(0,.319,.55,1.2,.169,.034,wood,.015),
   rot(box(0,0,0,.081,.081,.026,brass,.53),pi/4,0,.316,.577),
   padded(0,.536,0,1.31,.12,1.1,"#092f35",.046),padded(0,.674,0,1.30,.232,1.12,velvet,.083),
   padded(0,.678,0,1.307,.018,1.129,welt,.008),
   padded(0,1.28,-.53,1.37,1.65,.28,walnut,.045),box(0,1.95,-.526,1.33,.26,.29,pine),
   box(0,2.095,-.53,1.35,.042,.30,brass,.51),box(0,1.803,-.515,1.31,.032,.32,brass,.5),
   padded(0,1.285,-.352,1.315,1.003,.145,"#0a4145",.055),
   padded(0,1.125,-.67,1.205,1.12,.028,brass,.013),padded(0,1.125,-.686,1.167,1.082,.021,wood,.01)];
 // Pull the fabric into the diagonal seams and set a button at each crossing.
 const quilt=M.geometry(),steps=lite?4:6,cols=3*steps,rows=2*steps;
 const cloth=["#0a4045","#115557","#176567","#1d7371"].map(BL.math.hexToRgb);
 for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
   const loft=Math.abs(Math.sin(pi*(i+j)/steps)*Math.sin(pi*(i-j)/steps));
   const x=1.26*(i/cols-.5),y=.81+.95*j/rows;
   const n=M.pushVert(quilt,x,y,-.27+.077*Math.sqrt(loft));
   if(i && j){
     const shade=cloth[Math.min(3,Math.floor(4*Math.abs(Math.sin(pi*(i+j-1)/steps)*Math.sin(pi*(i-j)/steps))))];
     M.face(quilt,[n-cols-2,n-cols-1,n,n-1],shade,{emissive:.37});
   }
   if(i && j && i<cols && j<rows && (i+j)%steps===0 && (i-j)%steps===0)
     cushionParts.push(lens(x,y,-.24,.032,brass,.64));
 }
 cushionParts.push(quilt);
 for(const side of [-1,1]){
   cushionParts.push(box(side*.656,1.27,-.373,.025,1.04,.044,brass),
     box(side*.36,.316,.572,.42,.014,.014,brass,.5));
   for(let k=1;k<=3;k++)cushionParts.push(beam([0,1.836,-.369],[side*(.135*k),2.041-.022*k,-.369],.016,gold,.56));
   cushionParts.push(beam([0,.66,-.703],[side*.47,1.12,-.703],.018,brass,.5),
     beam([side*.47,1.12,-.703],[0,1.59,-.703],.018,brass,.5));
 }
 const roll=(profile,tone,e)=>M.moved(M.turnedX(lat(0,0,0,profile,tone,e),pi/2),0,1.01,0);
 const cushion=M.merge(...cushionParts),armrest=M.merge(
   padded(0,.806,.02,.188,.37,1.04,walnut,.042),box(0,.89,.02,.206,.026,1.05,brass,.55),
   roll([[0,-.48],[.125,-.43],[.145,-.32],[.145,.46],[.13,.545],[0,.545]],velvet,.39),
   roll([[.143,.445],[.15,.45],[.15,.475],[.143,.48],[.134,.541],[.12,.56],[0,.56]],brass,.53),
   roll([[0,.56],[.102,.56],[.096,.576],[0,.576]],pine,.4),lens(0,1.01,.577,.046,gold,.62));
 const boothCos=Math.cos(booth.yaw),boothSin=Math.sin(booth.yaw);
 for(const x of [-1.98,-.66,.66,1.98]){
   const z=-1.13+.045*x*x,yaw=seatYaw(booth,x,z);
   const node=put(salon,cushion,x,0,z,yaw);
   if(Math.abs(x)>1)put(node,armrest,Math.sign(x)*.61,0,0);
   visitors.push({node,label:"Listening booth",x:booth.x+x*boothCos+z*boothSin,
     z:booth.z+z*boothCos-x*boothSin,floor,top:.79,yaw:booth.yaw+yaw});
 }
 const {tableZ,tableW,tableD}=booth;
 // Turn the walnut apron, two brass fillets and recessed teal field in
 // one profile. The outer lip follows the collision ellipse exactly.
 function salonTop(w,d,y){
   const profile=[[0,-.183],[.90,-.183],[.95,-.16],[.95,-.14],[.936,-.132],
     [.936,-.069],[.98,-.058],[1,-.044],[1,-.019],[.981,0],[.953,0],
     [.92,0],[.906,0],[.891,0],[.88,0],[0,0]];
   const tones=[walnut,wood,brass,walnut,walnut,wood,brass,bronze,brass,gold,pine,brass,pine,brass,"#103f43"];
   const g=M.lathe({profile,segments:lite?24:48,color:t=>tones[Math.round(t*tones.length)],emissive:.41});
   for(let i=0;i<g.verts.length;i+=3){g.verts[i]*=w;g.verts[i+2]*=d;}
   // Split each ray down its spine so the inlay catches light like the
   // compass engraved in the ice. Leave both ends free for glasses.
   const shades=[brass,gold,"#287170","#1a5557"].map(BL.math.hexToRgb);
   const point=(a,r)=>M.pushVert(g,.46*r*Math.sin(a),.003,.31*r*Math.cos(a));
   for(let i=0;i<16;i++){
     const a=TAU*i/16,k=i%2?2:0;
     const base=point(a,.23),l=point(a-.18,.55),tip=point(a,i%2?.82:1),r=point(a+.18,.55);
     M.face(g,[base,l,tip],shades[k],{emissive:.51});
     M.face(g,[base,tip,r],shades[k+1],{emissive:.51});
   }
   return M.moved(g,0,y,0);
 }
 const coaster=M.merge(lat(0,0,0,[[0,0],[.158,0],[.167,.013],[.155,.025],[0,.025]],brass,.5,16),
   lat(0,.025,0,[[0,0],[.139,0],[.134,.005],[0,.005]],lacquer,.35,16));
 const setGlass=(parent,x,y,z,kind)=>{
   put(parent,coaster,x,y,z);
   if(kind===null)return;
   const glass=BL.pokerTerrace.makeCocktail(kind,{x,y:y+.03,z});
   glass.rotation.y=(kind-1)*.45;
   sc.addChild(parent,glass);
 };
 const top=.924,bucketZ=-.21;
 const table=[salonTop(tableW,tableD,top),
   lat(0,.077,0,[[0,0],[.49,0],[.50,.055],[.47,.079],[.27,.12],[.14,.21],
   [.13,.46],[.18,.51],[.24,.54],[.32,.62],[.53,.69]],walnut,.38),
   lat(0,.077,0,[[.5,.049],[.5,.065],[.473,.08]],brass,.52),
   lat(0,.077,0,[[.185,.51],[.252,.54],[.25,.55]],brass,.5)];
 for(let i=0;i<12;i++){
   const a=TAU*i/12,x=Math.cos(a),z=Math.sin(a);
   table.push(beam([.16*x,.265,.16*z],[.16*x,.55,.16*z],.031,brass,.43));
 }
 // A rolled silver rim and a dark inner wall leave the cubes visible
 // around the tilted neck of the bottle.
 const bucket=lat(0,top,bucketZ,[[0,0],[.147,0],[.153,.025],[.137,.044],[.154,.12],[.199,.31],
   [.206,.321],[.206,.34],[.191,.345],[.183,.33],[.173,.277],[0,.261]],"#9caeb0",.32,24);
 bucket.chrome=.32;
 put(salon,bucket,0,0,tableZ);
 table.push(lat(0,top,bucketZ,[[.195,.294],[.201,.30],[.20,.306]],"#d2d8d3",.44,24),
   lat(0,top,bucketZ,[[.153,.106],[.158,.115],[.159,.127]],brass,.47,24));
 for(const side of [-1,1]){
   const handle=M.ring({r:.054,thickness:.012,color:brass,emissive:.43,segments:12});
   table.push(M.moved(M.turnedZ(handle,pi/2),side*.202,top+.245,bucketZ));
 }
 const wine=M.merge(lat(0,0,0,[[0,0],[.078,0],[.08,.21],[.071,.24],[.033,.29],[.03,.43],[0,.43]],jade,.32),
   lat(0,0,0,[[.035,.299],[.033,.393],[.04,.399],[.04,.438],[0,.438]],brass,.49));
 table.push(M.moved(M.turnedZ(wine,-.24),-.048,top+.205,bucketZ));
 for(let i=0;i<7;i++){
   const a=TAU*i/7,d=.117,ice=padded(0,0,0,.082,.068,.085,i%2?"#b7e5e7":"#81b9c6",.012);
   table.push(M.moved(M.turnedY(M.turnedZ(ice,.19*(i%3)),a),d*Math.cos(a),top+.304+.012*(i%2),bucketZ+d*Math.sin(a)));
 }
 // The four recipes share their glass, garnish and liquid with the casino bar.
 const drinks=[[-.69,-.08,2],[-.40,.235,0],[.40,.21,1],[.71,-.085,3]];
 for(const [x,z,kind] of drinks)setGlass(salon,x,top,tableZ+z,kind);
 put(salon,M.merge(...table),0,0,tableZ);
 // The listeners keep their hands free. Only the seats on a service route take drinks.
 const guestAt=(spot,id)=>{
   const cast=BL.pokerCrowdModels.CAST.find(c=>c.id===id);
   const r=BL.pokerCrowd.barGuest(deck,spot,cast.traits);
   if(r.parts.cigar)r.parts.cigar.visible=false;
   r.parts.armR.rotation.x=r.parts.armL.rotation.x;
   r.parts.forearmR.rotation.x=r.parts.forearmL.rotation.x;
   return r;
 };
 const patrons=[guestAt(visitors[1],"lady-1"),guestAt(visitors[2],"highroller-7"),
   guestAt(visitors[4],"suit-2"),guestAt(visitors[7],"lounge-6")];
 // The booth listeners have free hands. Let them applaud after all four
 // parts release, and leave the bar guests available for tray service.
 const listeners=patrons.slice(2).map(r=>({r,left:BL.math.quat.create(),right:BL.math.quat.create(),
   elbow:r.parts.forearmL.rotation.x}));
 function applaud(t,amount){
   for(let i=0;i<listeners.length;i++){
     const {r,left,right,elbow}=listeners[i],p=r.parts,h=r.traits.height;
     if(!amount){
       p.armL.quaternion=p.armR.quaternion=null;
       p.forearmL.rotation.x=p.forearmR.rotation.x=elbow;
       continue;
     }
     const gap=.087+.088*(1-Math.cos(t*(i?17:19)+i*1.7));
     const x=h*lerp(.32,gap,amount),y=h*lerp(.21,.48,amount),z=h*lerp(.32,.405,amount);
     BL.crew.reachArm(r,p.armL,p.forearmL,left,x,y,z,.76,-1,-.2);
     BL.crew.reachArm(r,p.armR,p.forearmR,right,-x,y,z,-.76,-1,-.2);
   }
 }
 // A matching pair of fluted pedestals sits inside the ends of each top.
 const regulars=[],coffeeY=1.11,lowTable=[salonTop(coffee.w,coffee.d,coffeeY)];
 for(const x of [-.81,.81]){
   lowTable.push(lat(x,.076,0,[[0,0],[.251,0],[.26,.051],[.228,.084],[.153,.109],[.115,.18],
     [.098,.24],[.098,.65],[.133,.7],[.149,.764],[.253,.818],[.26,.856],[0,.856]],walnut,.39),
     lat(x,.076,0,[[.26,.042],[.265,.058],[.227,.089]],brass,.5),
     lat(x,.076,0,[[.114,.18],[.126,.19],[.126,.218],[.098,.235]],brass,.49),
     lat(x,.076,0,[[.098,.64],[.129,.663],[.129,.69],[.138,.704]],brass,.49),
     lat(x,.076,0,[[.25,.815],[.267,.832],[.267,.85]],brass,.49));
   for(let j=0;j<8;j++){
     const a=j*pi/4,u=x+.1*Math.cos(a),v=.1*Math.sin(a);
     lowTable.push(beam([u,.303,v],[u,.737,v],.016,brass,.46));
   }
 }
 const coffeeMesh=BL.pokerMarble.staticMesh(M.merge(...lowTable));
 // A low octagonal lantern keeps the view across the table clear.
 const votive=[lat(0,0,0,[[0,0],[.137,0],[.144,.025],[.122,.045],[.089,.059],[.081,.092],[.118,.113]],brass,.52,16),
   lat(0,0,0,[[.119,.114],[.142,.143],[.11,.313],[.078,.336],[0,.336]],"#ffce78",1.12,8),
   lat(0,0,0,[[.111,.099],[.148,.139],[.144,.154]],bronze,.56,8),
   lat(0,0,0,[[.113,.302],[.117,.318],[.075,.347],[0,.347]],brass,.52,8),
   lens(0,.349,0,.031,opal,1)];
 for(let i=0;i<8;i++){
   const a=i*pi/4,x=Math.cos(a),z=Math.sin(a);
   votive.push(beam([.144*x,.145,.144*z],[.11*x,.319,.11*z],.012,brass,.55));
 }
 const tableLamp=BL.pokerMarble.staticMesh(M.merge(...votive));
 // Fill the joints where the curved backrests meet.
 const joint=(x,z)=>M.merge(box(x,1.27,z,.24,1.62,.28,walnut),
   box(x,1.96,z,.24,.24,.29,pine),box(x,2.088,z,.24,.046,.30,brass,.52),
   padded(x,1.26,z+.16,.22,1.04,.17,velvet,.04));
 // Keep listeners visible from the bear. Lower only the back above the
 // seat seam and echo the music stands on the exposed centre panel.
 const lowBack=g=>{
   for(let i=1;i<g.verts.length;i+=3)if(g.verts[i]>.79)g.verts[i]=.79+.62*(g.verts[i]-.79);
   return g;
 };
 const lowSeat=lowBack(M.merge(cushion));
 const frontTrim=BL.pokerMarble.staticMesh(M.merge(lowBack(M.merge(joint(0,-2.45),joint(-1.42,-2.33),joint(1.42,-2.33)))));
 const trim=BL.pokerMarble.staticMesh(M.merge(joint(-.74,-2.39),joint(.74,-2.39)));
 const parties=[["highroller-4","lady-7","suit-8"],["lady-2","highroller-6","lady-10"],["highroller-14","lady-3","highroller-10"]];
 for(let i=0;i<couches.length;i++){
   const place=couches[i],bay=put(deck,null,place.x,0,place.z,place.yaw);
   const span=place.front?1.26:1;
   layRug(place.x-.79*Math.sin(place.yaw),place.z-.79*Math.cos(place.yaw),place.yaw,span);
   put(bay,place.front?frontTrim:trim);
   // Only the furniture stretches on the four-seater. Keep the lamp,
   // glasses and coasters round, with a free coaster on each service route.
   const scale=place.front?coffee.frontScale:1;
   put(bay,coffeeMesh,0,0,coffee.z).scale.x=scale;
   put(bay,tableLamp,0,coffeeY+.004,coffee.z);
   setGlass(bay,-.76*scale,coffeeY,coffee.z-.035,i%2);
   setGlass(bay,.76*scale,coffeeY,coffee.z+.035,i<lounges.length?null:2);
   const c=Math.cos(place.yaw),s=Math.sin(place.yaw);
   const end=place.front?1.5:1;
   for(let j=-end;j<=end;j++){
     const x=j*1.34,z=-1.91+j*j*(place.front?.11:.19),yaw=-j*(place.front?.16:.25);
     const node=put(bay,place.front?lowSeat:cushion,x,0,z,yaw);
     if(Math.abs(j)===end)put(node,armrest,Math.sign(j)*.61,0,0);
     // Sit toward the piped edge so the bent knees clear the deep cushion.
     const facing=place.yaw+yaw;
     const spot={node,couch:place,label:place.front?"Quartet couch":"Lounge couch",floor,
       x:place.x+x*c+z*s+.37*Math.sin(facing),z:place.z+z*c-x*s+.37*Math.cos(facing),top:.79,yaw:facing};
     visitors.push(spot);
     if(!place.front)regulars.push(guestAt(spot,parties[i][j+1]));
   }
 }
 // Each trio takes turns talking. The other two follow the speaker
 // with their eyes and occasionally nod, hands resting at the knee.
 function converse(clock,calm,local,taken){
   const now=calm?2:clock;
   for(let i=0;i<regulars.length;i++){
     const r=regulars[i],p=r.parts,seat=i%3;
     r.root.visible=r.spot!==local && !taken(r.spot);
     const t=(now+Math.floor(i/3)*6.8)%15,beat=t%5,speaker=Math.floor(t/5);
     const turn=Math.min(1,beat/.74),blend=turn*turn*(3-2*turn);
     const before=(speaker+2)%3;
     const glance=(before-seat)*(1-blend)+(speaker-seat)*blend;
     const talk=calm || seat!==speaker?0:Math.min(1,beat,5-beat);
     p.head.rotation.y=.38*glance+.13*Math.sin(now*1.3+i);
     p.head.rotation.x=calm?0:.08*Math.sin(now*2.7+i)*Math.max(0,Math.sin(now*.92+i));
     p.armL.rotation.x=-.58-talk*(.33+.12*Math.sin(now*4.3));
     p.forearmL.rotation.x=-.55-talk*(.65+.17*Math.cos(now*4.3));
     p.armR.rotation.x=-.51-.1*seat;
   }
 }
 const smooth=(t,a,b)=>{
   const k=BL.math.clamp((t-a)/(b-a),0,1);
   return k*k*(3-2*k);
 };
 const {lerp}=BL.math;
 // Seats and their occupants stay registered while the deck is out of sight.
 // Only the performers, instruments and bar service come and go together.
 const players=[],staff=[],stands=[];
 let work=null,bay=null,carrier=null,lastTrip=null;
 if(lite){
   // The stage, bar and listening booth share one depth buffer in Canvas.
   // Their original local transforms still refer to the deck.
   bay=sc.createNode({});
   for(const part of [band,counter,salon,...patrons.map(guest=>guest.root)]){
     sc.removeChild(deck,part);
     sc.addChild(bay,part);
   }
   carrier=put(deck,box(0,2.2,0,BL.pokerTreasuryLayout.deck.width+14,5,32,wood),BL.pokerTreasuryLayout.deck.centerX,0,stageZ+9);
   carrier.visible=false;
 }
 function releaseGrips(){
   if(lastTrip)for(let i=0;i<2;i++){
     const p=lastTrip.guests[i].parts;
     p.armR.quaternion=null;p.forearmR.rotation.x=-.55;p.head.rotation.x=0;
   }
   lastTrip=null;
 }
 function dispose(){
   releaseGrips();
   if(carrier){carrier.canvasLayer=null;carrier.visible=false;}
   for(const rig of players)rig.dispose();
   for(const agent of staff)agent.dispose();
   for(const seat of stands)sc.removeChild(band,seat);
   if(work)sc.removeChild(counter,work);
   work=null;
   players.length=staff.length=stands.length=0;
   concert.play=concert.serve=null;
 }
 const concert={stageZ,posts,visitors,get players(){return players.length;},setup,dispose,play:null,serve:null};
 return concert;

 function* setup(slice,collect){
 yield* BL.clankerDress.outfitSteps("waiter",slice);
 // The counter is 33 cm higher than downstairs. Keep the tray, hands and
 // pouring tools in one frame, with the waiter's feet back on the deck.
 const rise=.33,lip=.73;
 work=put(counter,null,0,rise,0);
 work.visible=false;
 const server=BL.agent.create({groundAt:()=>0,x:0,z:0,managed:true,form:"ape",scale:1});
 server.poseManaged(1,0,-rise,0,pi,0,false,true);
 const waiter={agent:server,root:server.root,parts:server.parts,type:"waiter"};
 BL.pokerCrowd.dressStaff(waiter);
 sc.addChild(work,server.root);
 staff.push(server);
 yield* BL.buildTasks.pause(slice);
 const keeper=BL.pokerTerrace.minuetService(work,put,lip,waiter);
 staff.push(keeper.agent);
 collect(work);
 yield* BL.buildTasks.pause(slice);
 // Walk backwards clear of the stools, offer the tray at each right hand
 // and pass the same seats in reverse for the empties. Times are seconds
 // from the last handoff. Both legs end square to the counter.
 const pickup=-.46,collectZ=lip+1.96,offerZ=visitors[1].z-bar.z+1.86;
 const leftX=visitors[1].x-bar.x-.67,rightX=visitors[2].x-bar.x-.92;
 // A fifth entry on a step is the curve it walks, in hall metres: the waiter faces along it, turning out of his last
 // pose and into the next as he goes.
 const barWalk=(x,z,u,v)=>BL.rollerMotion.curve([[x+bar.x,z+bar.z],[u+bar.x,v+bar.z]]);
 const barRoute=[
   [0,pickup,collectZ,pi],[.32,pickup,collectZ,pi],[1.3,pickup,offerZ,pi],
   [2.3,rightX,offerZ,pi],[4,rightX,offerZ,pi],[6.3,leftX,offerZ,pi],
   [8,leftX,offerZ,pi],[10.4,-3.77,3.15,1.58*pi,barWalk(leftX,offerZ,-3.77,3.15)],
   [11.4,-3.77,3.15,2.25*pi],[12.2,-3.77,3.15,2.25*pi],
   [14.5,leftX,offerZ,3*pi,barWalk(-3.77,3.15,leftX,offerZ)],[16.2,leftX,offerZ,3*pi],[18.5,rightX,offerZ,3*pi],
   [20.2,rightX,offerZ,3*pi],[21.1,pickup,offerZ,3*pi],[22.1,pickup,collectZ,3*pi],
   [keeper.ready,pickup,collectZ,3*pi]
 ];
 // Map the shared aisles into the counter frame once. Walk out on one curve
 // and retrace it after both empties are on the tray.
 const loungeTrip=function* (bay,index){
   const {west,east,back,gap,behind}=BL.rollerMotion.aisles;
   const inward=Math.sin(bay.yaw),face=-bay.yaw;
   const stop=bay.x-bar.x+inward*(coffee.z-coffee.d-.51),mid=bay.z-bar.z;
   // Face the couch squarely. Offset each stop by the distance from the
   // waiter's centre to that glass on the tray in his right hand.
   const right=mid-inward*.2,centre=mid+inward*.70;
   const route=[[0,pickup,collectZ,pi],[.32,pickup,collectZ,pi],[1.3,pickup,offerZ,pi]];
   let t=1.3;
   const add=(seconds,x,z,yaw)=>route.push([t+=seconds,x,z,yaw]);
   const walk=(path,yaw)=>{
     const curve=BL.rollerMotion.curve(path),[x,z]=path.at(-1);
     route.push([t+=.43+curve.length/3.35,x-bar.x,z-bar.z,yaw,curve]);
   };
   // Round the tables' carpets, to behind the quartet couch on the way east, never between it and the stage. Then come straight
   // down the cushion aisle.
   const path=[[pickup+bar.x,offerZ+bar.z]];
   if(index)path.push([-gap-1.6,back],[-gap,-65],[1.6-gap,behind],[gap-1.6,behind],[gap,-65],[gap+1.6,back],[east,back],[east,bay.z-4]);
   else path.push([west,back],[west,bay.z-4]);
   path.push([stop+bar.x,bay.z-4],[stop+bar.x,right+bar.z]);
   yield* BL.buildTasks.pause(slice);
   walk(path,face);
   const arrival=t;
   add(1.82,stop,right,face);
   add(.95,stop,centre,face);
   add(1.82,stop,centre,face);
   // Stand aside for the conversation, then collect in reverse order.
   add(1.55,stop,mid+inward*3.45,face+1.04);
   add(2.5,stop,mid+inward*3.45,face+1.04);
   add(1.55,stop,centre,face);
   const collect=t;
   add(1.82,stop,centre,face);
   add(.95,stop,right,face);
   add(1.82,stop,right,face);
   yield* BL.buildTasks.pause(slice);
   walk(path.reverse(),pi);
   add(.98,pickup,collectZ,pi);
   add(.5,pickup,collectZ,pi);
   return {route,ready:t,guests:[regulars[index*3+1],regulars[index*3+2]],
     take:[arrival+2.87,arrival+.1],give:[collect+.1,collect+2.87]};
 };
 const trips=[{route:barRoute,ready:keeper.ready,guests:[patrons[0],patrons[1]],take:[6.4,2.4],give:[14.6,18.6]}];
 for(let i=0;i<lounges.length;i++)trips.push(yield* loungeTrip(lounges[i],i));
 yield* BL.buildTasks.pause(slice);
 let cycle=0;
 for(const trip of trips){
   trip.duration=trip.ready+keeper.exchange;
   cycle+=trip.duration;
   for(const r of trip.guests){
     r.grip=BL.math.quat.create();
     r.skipped=-1;
   }
 }
 const stride={x:0,z:0,moving:false,face:0};
 function carry(dt,trip,t,calm){
   const route=trip.route;
   let j=1;
   while(t>route[j][0])j++;
   const a=route[j-1],b=route[j],duration=b[0]-a[0],u=(t-a[0])/duration;
   // Ease at the corners, but keep a steady stride down long aisles.
   const ramp=Math.min(.5,.43/duration),v=Math.min(u,1-u);
   const d=(v<ramp?.5*v*v/ramp:v-.5*ramp)/(1-ramp),k=u<.5?d:1-d;
   const path=b[4],turn=b[3]-a[3];
   let dx=b[1]-a[1],dz=b[2]-a[2],x=lerp(a[1],b[1],k),z=lerp(a[2],b[2],k),yaw=a[3]+Math.atan2(Math.sin(turn),Math.cos(turn))*smooth(u,0,1);
   if(path){
     const d=k*path.length;
     BL.rollerMotion.along(path,d,stride);
     x=stride.x-bar.x;z=stride.z-bar.z;yaw=stride.face;dx=Math.sin(yaw);dz=Math.cos(yaw);
     const off=a[3]-yaw,on=b[3]-yaw,swing=Math.min(1.8,path.length/2);
     yaw+=Math.atan2(Math.sin(off),Math.cos(off))*(1-smooth(d,0,swing))+
       Math.atan2(Math.sin(on),Math.cos(on))*smooth(d,path.length-swing,path.length);
   }
   const speed=(path?path.length:Math.hypot(dx,dz))*Math.min(1,v/ramp)/(duration*(1-ramp));
   server.poseManaged(dt,x,-rise,z,yaw,
     calm?0:dx*Math.sin(yaw)+dz*Math.cos(yaw)<0?-speed:speed,false,true);
   // With the table behind him the waiter only needs a small lean.
   // Counterbalance the shoulder pitch so the tray stays level.
   let lean=0;
   if(trip!==trips[0]){
     for(let i=0;i<2;i++){
       const elapsed=t-(t<trip.give[0]-1?trip.take[i]:trip.give[i]);
       lean+=(i?.06:.14)*(smooth(elapsed,-.26,.16)-smooth(elapsed,1.21,1.75));
     }
   }
   server.chest.rotation.x=Math.min(.23,server.chest.rotation.x)+lean;
   server.parts.head.rotation.x-=lean*.82;
   server.parts.armR.rotation.x=BL.pokerCrowdModels.TRAY_ARM-.12-.27*lean-server.chest.rotation.x;
 }
 const trayPoint=new Float64Array(3);
 function receive(r,glass,slot,t,take,give,ready,roundId,calm){
   const h=r.traits.height,p=r.parts,spot=r.spot,yaw=spot.yaw,c=Math.cos(yaw),s=Math.sin(yaw);
   // A visitor takes the seat, never the drink. Leave that glass on the
   // tray for this round even if the regular comes back partway through.
   if(!calm && !r.root.visible && t>=take && t<give+1.52)r.skipped=roundId;
   const served=r.root.visible && r.skipped!==roundId;
   const held=served?smooth(t,take+.48,take+1.33)-smooth(t,give+.19,give+1.04):0;
   const reach=served?smooth(t,take,take+.48)-smooth(t,give+1.04,give+1.52):0;
   const first=t-take-1.9,last=t-give+3.05;
   const sip=calm || !served?0:smooth(first,0,.85)-smooth(first,1.36,2.21)+smooth(last,0,.85)-smooth(last,1.36,2.21);
   const level=calm || !served?1:1-.46*smooth(first,.72,1.43)-.54*smooth(last,.72,1.43);
   BL.pokerTerrace.fillGlass(glass,level);
   if(t>=ready){
     BL.crew.reachArm(r,p.armR,p.forearmR,r.grip,-.32*h,.21*h,.32*h,-.72,-1,-.2);
     p.head.rotation.x=0;
     return;
   }
   const mat=slot.parent.world,at=slot.position;
   BL.math.mat4.transformPoint(trayPoint,mat,at.x,at.y,at.z);
   const size=lerp(Math.hypot(mat[0],mat[1],mat[2]),1,held);
   const grip=glass.kind===2?.135:glass.kind===3?.19:.102;
   const rim=glass.kind===2?.437:glass.kind===3?.403:glass.kind?.214:.235;
   // Tilt about the grip. The rim of a tall glass reaches the lips with
   // less lift than a tumbler. Solve the seated elbow to that same grip.
   const tip=.61*sip,up=Math.cos(tip),forward=Math.sin(tip);
   const x=lerp(-.30,-.055,sip)*h, y=lerp(.375*h,.66*h-(rim-grip)*up,sip);
   const z=lerp(.425*h,.30*h+(rim-grip)*forward,sip);
   const seatX=spot.x-bar.x,seatY=r.root.position.y-rise,seatZ=spot.z-bar.z;
   const pos=glass.position;
   glass.visible=true;
   glass.scale.x=glass.scale.y=glass.scale.z=size;
   glass.rotation.x=-tip;
   const turn=server.root.rotation.y-pi-yaw;
   glass.rotation.y=yaw+Math.atan2(Math.sin(turn),Math.cos(turn))*(1-held);
   pos.x=lerp(trayPoint[0],seatX+x*c+(z+grip*forward)*s,held);
   pos.y=lerp(trayPoint[1],seatY+y-grip*up,held)+.11*Math.sin(pi*held);
   pos.z=lerp(trayPoint[2],seatZ-x*s+(z+grip*forward)*c,held);
   if(!r.root.visible)return;
   const dx=pos.x-seatX,dz=pos.z-seatZ;
   BL.crew.reachArm(r,p.armR,p.forearmR,r.grip,
     lerp(-.32*h,dx*c-dz*s-.066,reach),lerp(.21*h,pos.y-seatY+grip*up*size,reach),
     lerp(.32*h,dx*s+dz*c-grip*forward*size,reach),-.72,-1,-.2);
   p.head.rotation.x=.18*(reach-held)-.18*sip;
   p.head.rotation.y*=1-reach+.54*held*(1-sip);
 }
 const serve=(dt,clock,calm,local,taken)=>{
   // With three destinations each gets the opposite recipe next lap.
   const lap=calm?0:Math.floor(clock/cycle);
   let t=calm?11.6:clock%cycle,index=0;
   while(index<trips.length-1 && t>=trips[index].duration)t-=trips[index++].duration;
   const trip=trips[index],roundId=lap*trips.length+index;
   // Returning to the deck can skip the end of a round. Release both
   // grips before the conversational poses resume.
   if(trip!==lastTrip){
     releaseGrips();
     lastTrip=trip;
   }
   for(let i=0;i<patrons.length;i++){
     const r=patrons[i];
     r.root.visible=r.spot!==local && !taken(r.spot);
     r.parts.head.rotation.y=(i%2?-1:1)*(.25+.36*Math.sin((calm?0:clock)*.73+i*.4));
   }
   converse(clock,calm,local,taken);
   carry(dt,trip,Math.min(t,trip.ready),calm);
   const round=keeper.sample(t,roundId%2===1,trip.ready,calm);
   for(let i=0;i<2;i++)receive(trip.guests[i],round[i],waiter.drinks[i],t,trip.take[i],trip.give[i],trip.ready,roundId,calm);
 };
 yield* BL.clankerDress.outfitSteps("quartet",slice);
 const musicians=[],moving=[];
 // Both sides of all four desks share this hardware. The hinge is
 // below the crest and the shade opens toward the player (+Z) only.
 const pedestal=M.merge(
   lat(0,0,0,[[0,-.003],[.258,0],[.26,.032],[.217,.066],[.16,.079],[.121,.113],[.086,.164],[.066,.216],[.051,.253],[.051,.599],[0,.599]],pine,.46,16),
   lat(0,0,0,[[.259,.021],[.266,.031],[.259,.047],[.214,.058]],brass,.62,16),
   lat(0,0,0,[[.16,.078],[.154,.098],[.102,.13],[.092,.18],[.055,.202]],bronze,.53),
   lat(0,0,0,[[.083,.188],[.086,.211],[.056,.244],[.054,.258]],gold,.62),
   lat(0,0,0,[[.054,.512],[.077,.526],[.077,.587],[.039,.607],[.039,.745],[.078,.776],[0,.801]],brass,.65),
   box(.086,.554,0,.08,.028,.028,bronze),box(.129,.554,0,.018,.066,.056,gold,.58));
 const axle=(x,y,z,r,w,c,e)=>rot(lat(0,0,0,[[0,-w/2],[r,-w/2],[r,w/2],[0,w/2]],c,e,10),pi/2,x,y,z);
 const deskParts=[M.bevelBox({w:.893,h:.582,d:.058,color:wood,bevel:.016,emissive:.38}),
   box(0,0,-.036,.851,.543,.019,pine,.48),box(0,0,-.05,.791,.474,.014,"#15473d",.52),
   axle(0,-.211,-.114,.053,.236,bronze,.57),box(0,-.202,-.084,.118,.078,.073,bronze),
   box(0,-.269,.06,.923,.045,.195,wood,.47),box(0,-.242,.141,.916,.024,.034,brass,.64),
   box(0,0,.031,.8,.505,.014,"#59182b"),box(0,0,.047,.017,.478,.017,brass,.55),
   axle(0,.302,.119,.056,.529,pine,.51),
   box(0,.258,.13,.491,.022,.063,"#fff1ba",1.22),box(0,.272,.166,.526,.018,.017,brass,.72)];
 for(const s of [-1,1]){
   deskParts.push(axle(.122*s,-.211,-.114,.041,.02,gold,.68),
     box(0,s*.253,-.051,.844,.019,.02,brass,.72),box(s*.412,0,-.051,.017,.51,.02,brass,.72),
     box(.195*s,0,.04,.369,.464,.009,"#c49a65",.48),box(.195*s,.002,.045,.365,.456,.005,"#ffe6ba",.61),
     beam([.242*s,.263,0],[.242*s,.303,.115],.022,bronze,.53),
     axle(.266*s,.302,.119,.06,.034,brass,.62),axle(.295*s,.302,.119,.034,.031,gold,.64));
   for(const t of [-1,1]){
     const x=s*.387,y=t*.224;
     deskParts.push(beam([x,y,-.064],[x-s*.094,y,-.064],.012,gold,.7),
       beam([x,y,-.064],[x,y-t*.083,-.064],.012,gold,.7),
       rot(box(0,0,0,.026,.026,.013,brass,.67),pi/4,x-s*.032,y-t*.032,-.066));
   }
   for(let j=-2;j<=2;j++)deskParts.push(beam([s*.176,.028+j*.012,-.065],
     [s*(.338-.023*Math.abs(j)),.028+j*.064,-.065],.009,brass,.58));
 }
 deskParts.push(lyre(.237,.029,-.081));
 const scoreLines=M.geometry(),turnRules=M.geometry(),sepia=BL.math.hexToRgb("#703f2e");
 // Thin rules lie on the paper, without building a box for every line.
 function rule(x,y,w,h){
   const z=x>0?.0035:-.0035;
   const k=M.pushVert(turnRules,Math.abs(x),y,z);
   M.pushVert(turnRules,Math.abs(x+w),y,z);M.pushVert(turnRules,Math.abs(x+w),y+h,z);M.pushVert(turnRules,Math.abs(x),y+h,z);
   M.face(turnRules,[k,k+1,k+2,k+3],sepia,{emissive:.34});
   const j=M.pushVert(scoreLines,x,y,.049);
   M.pushVert(scoreLines,x+w,y,.049);M.pushVert(scoreLines,x+w,y+h,.049);M.pushVert(scoreLines,x,y+h,.049);
   M.face(scoreLines,[j,j+1,j+2,j+3],sepia,{emissive:.34});
 }
 for(const x of [-.195,.195]){
   for(const side of [-1,1]){
     rule(x+side*.088-.055,.2,.11,.003);
     rule(x+side*.021-.002,.196,.004,.011);
   }
   rule(x-.008,.195,.016,.012);
   for(let j=0;j<4;j++){
     const y=.122-j*.099;
     for(let l=0;l<5;l++)rule(x-.163,y+l*.012,.326,.0025);
     for(const dx of [-.163,.015,.154,.161])rule(x+dx,y,dx===.161?.004:.002,.05);
   }
 }
 deskParts.push(scoreLines);
 const musicDesk=M.merge(...deskParts);
 yield* BL.buildTasks.pause(slice);
 const paper=M.merge(turnRules,box(.194,0,0,.366,.455,.005,"#ffe6ba",.62),
   box(.375,0,0,.004,.452,.006,"#e1b474",.55));
 const tuning=BL.pokerMusicStream.tuning,pegY=j=>.869+j*.034;
 function instrument(tone,cello,turningPeg){
   // Local +y runs from the end button to the scroll. Both plates and
   // the ribs share the same outline so the corners meet without cracks.
   const pieces=[],shape=[[0,-.56],[.106,-.553],[.203,-.521],[.281,-.468],[.323,-.401],
     [.337,-.326],[.324,-.247],[.282,-.186],[.232,-.15],[.246,-.124],[.207,-.119],
     [.177,-.085],[.161,-.039],[.159,.008],[.174,.066],[.204,.103],[.237,.113],
     [.219,.136],[.248,.201],[.253,.26],[.233,.329],[.194,.379],[.138,.414],[.071,.432],[0,.44]];
   const outline=shape.concat(shape.slice(1,-1).reverse().map(([x,y])=>[-x,y]));
   const shell=M.geometry(),rib=cello?.102:.079;
   // Warm glints on the curved ribs and purfling, baked into the
   // existing facets. No transparent second shell or reflection pass.
   const amber=BL.math.hexToRgb("#bd5826"),glint=BL.math.hexToRgb("#ffd08b");
   let last;
   function course(radius,z,color,glow=.5){
     const ring=outline.map(([x,y])=>M.pushVert(shell,x*radius,y*radius,z));
     if(last){
       const rgb=BL.math.hexToRgb(color);
       for(let j=0;j<ring.length;j++){
         const n=(j+1)%ring.length;
         const shine=j===3 || j===4 || j===18 || j===29 || j===43;
         const c=shine && z===.074 ? amber : shine && z===.098 && radius===.948 ? glint : rgb;
         M.face(shell,[last[j],last[n],ring[n],ring[j]],c,{emissive:c===rgb?glow:.73});
       }
     }
     last=ring;
   }
   course(.965,-rib-.014);
   M.face(shell,last.slice().reverse(),BL.math.hexToRgb("#873b1b"),{emissive:.46});
   course(1.01,-rib-.005,"#ce7532");
   course(1.01,-rib,"#e89b52");
   course(.974,-rib+.006,"#682810");
   course(.974,.074,"#723019",.46);
   course(1.015,.079,"#51200e");
   course(1.015,.091,"#f0aa57",.63);
   course(.984,.099,"#d57831");
   course(.963,.098,"#54210f");
   course(.948,.098,"#efae60");
   course(.928,.098,"#4d1e0d");
   course(.847,.108,"#9b401b");
   course(.66,.124,tone,.57);
   const crown=M.pushVert(shell,0,0,.139),top=BL.math.hexToRgb(tone);
   for(let j=0;j<last.length;j++)M.face(shell,[last[j],last[(j+1)%last.length],crown],top,{emissive:.57});
   pieces.push(shell);
   const ebony="#201820",maple="#f2bd78";
   const plate=(points,z,d,c,e=.5)=>M.moved(M.prism(points,d,c,e),0,0,z);
   const dot=(x,y,z,r,c)=>M.turnedX(lat(x,z,-y,[[0,0],[r,0],[r,.004],[0,.004]],c,.5,9),pi/2);
   // Slightly flared ebony fingerboard, tailpiece and the maple bridge.
   pieces.push(box(0,.635,.059,.083,.69,.106,"#8a431f"),
     plate([[-.063,.052],[.063,.052],[.039,.848],[-.039,.848]],.141,.036,ebony),
     box(0,board.nut,.163,.084,.015,.012,"#e2ba7e"),
     plate([[-.026,-.517],[.026,-.517],[.056,-.262],[0,-.249],[-.056,-.262]],.142,.034,ebony),
     beam([0,-.542,.116],[0,-.498,.141],.021,"#34221d"),
     box(0,-.274,.163,.106,.011,.008,maple),
     box(0,board.bridge,.161,.158,.019,.016,maple));
   for(const side of [-1,1]){
     pieces.push(box(.064*side,-.116,.144,.022,.022,.036,maple),
       box(.064*side,-.116,.128,.044,.027,.009,"#d59048"),
       beam([side*.054,-.116,.139],[side*.023,-.116,.162],.012,maple));
     // The eyes and notches of each f-hole follow the arch of the top.
     const f=[[.111,.043],[.131,.046],[.145,.023],[.14,-.027],[.127,-.079],
       [.115,-.12],[.116,-.154],[.128,-.175],[.155,-.173]];
     for(let j=1;j<f.length;j++){
       const a=f[j-1],b=f[j];
       pieces.push(beam([a[0]*side,a[1],.129],[b[0]*side,b[1],.129],j===1 || j===8?.009:.014,ebony,.28));
     }
     pieces.push(dot(.111*side,.043,.132,.015,ebony),dot(.155*side,-.173,.132,.021,ebony),
       beam([.111*side,-.093,.131],[.142*side,-.079,.132],.008,ebony));
   }
   // Fine tuners, nut, and four individual pegs set into a hollow pegbox.
   pieces.push(box(0,.916,.056,.085,.155,.106,"#9e4820"),
     box(0,.916,.111,.052,.137,.014,"#411b13"));
   for(let j=0;j<4;j++){
     const x=(j-1.5)*board.spacing,side=j%2?1:-1,y=pegY(j);
     pieces.push(beam([x,-.278,.17],[x,.841,.171],.0056-j*.0006,"#ffe4b8",.88),
       beam([x,.841,.171],[x,y,.128],.0035,"#e0c295",.64),
       dot(x,-.294,.162,.008,brass),
       box(0,y,.112,.105,.013,.016,"#c37a40"));
     if(turningPeg && j===2)continue;
     pieces.push(beam([side*.038,y,.065],[side*.087,y,.065],.022,ebony),
       box(side*.068,y,.065,.01,.033,.033,brass,.54),
       box(side*.099,y,.065,.037,.048,.05,ebony));
   }
   // The volute is visible from the side and from the audience.
   pieces.push(box(0,1.011,.063,.113,.089,.105,"#a24921"),
     dot(0,1.019,.118,.062,"#ca6c2b"),dot(0,1.019,.123,.045,"#8f3819"));
   let prev;
   for(let k=0;k<=14;k++){
     const a=k*.57,r=.053-k*.0034,pt=[r*Math.sin(a),1.019-r*Math.cos(a),.13];
     if(prev)pieces.push(beam(prev,pt,.009,maple,.58));
     prev=pt;
   }
   for(const side of [-1,1])pieces.push(M.turnedZ(lat(1.014*side,.048,.061,
     [[0,0],[.05,0],[.047,.018],[.03,.026],[0,.026*side]],"#c56729",.54,10),side*pi/2));
   return M.merge(...pieces);
 }
 // The rings stay static so Canvas can reuse the amber wash on the velvet.
 const pool=M.merge(oval(0,-.001,0,2.15,.002,1.59,"#731d32",.48),
   oval(0,0,0,1.92,.002,1.38,"#822437",.49),oval(0,.001,0,1.71,.002,1.17,"#922937",.51));
 const footShade=M.merge(pool,oval(0,0,0,1.41,.003,.82,"#58142a",.4),oval(0,.002,0,1.12,.003,.60,"#46112a",.37));
 for(let i=0;i<4;i++){
 const cello=i===3, x=[-3.37,-1.19,1.15,3.36][i],dz=[.05,-.51,-.51,.05][i],turn=[.49,.16,-.18,-.5][i];
 yield* BL.buildTasks.pause(slice);
 const seat=put(band,null,x,.448,dz,turn);
 stands.push(seat);
 seat.visible=false;
 // Ground the players on the velvet without a live shadow pass.
 put(seat,footShade,0,0,.09);
 const rig=BL.pokerCrowdModels.houseAgent(seat,0,0,0,false,"quartet");
 if(cello)rig.poseManaged(1,0,.58,0,0,0,false,false,"sit",{stool:true});
 players.push(rig);
 yield* BL.buildTasks.pause(slice);
 // Use the house clanker's own stance and waist joint. Only the sleeves
 // and hands need bespoke articulation. Neither foot follows the sway.
 sc.updateWorld(rig.root);
 const quat=BL.math.quat,spine=rig.body ? rig.drawn("abdomen") : rig.chest,head=rig.drawn("head");
 const spineBase=spine.quaternion?.slice(),headBase=head.quaternion?.slice();
 const waist=cello?.99:1.06,pivot=put(seat,null,0,waist,0),body=put(pivot,null,0,-waist,0);
 pivot.quaternion=quat.create();
 const turnPose=quat.create(),nod=quat.create(),sync=rig.root.beforeWorld;
 rig.root.beforeWorld=parent=>{
   if(sync)sync(parent);
   rig.drawn("armL").visible=rig.drawn("armR").visible=false;
   if(!rig.body)return;
   quat.copy(spine.quaternion,quat.multiply(turnPose,pivot.quaternion,spineBase));
   quat.copy(head.quaternion,quat.multiply(turnPose,headBase,nod));
 };
 moving.push(spine,pivot);
 const chair=[];
 if(cello){
   chair.push(oval(0,.525,0,1.04,.142,.82,red),oval(0,.443,0,1.066,.048,.84,brass),
     box(0,.98,-.398,.928,.713,.1,wood),box(0,1,-.345,.805,.55,.086,red));
   for(const side of [-1,1]){
     for(const z of [-.3,.3])chair.push(beam([side*.42,.012,z],[side*.376,.45,z],.082,wood));
     chair.push(beam([side*.378,.44,-.3],[side*.423,1.36,-.418],.067,brass),
       beam([side*.278,.317,.318],[side*.278,.317,.664],.05,wood));
   }
   chair.push(beam([-.407,.316,.601],[.407,.316,.601],.058,brass));
 }
 // The reader looks down onto the lit pages. A brass lyre faces the tables.
 // Set the cello desk farther forward to clear the bow on a downstroke.
 const sx=[-.68,-.66,.66,.4][i],sz=cello?1.76:1.61;
 const stand=put(seat,pedestal,sx,0,sz,Math.atan2(-sx,.44-sz));
 const desk=put(stand,musicDesk,0,.965,0);
 desk.rotation.x=-Math.atan2(2.04-.965,Math.hypot(sx,sz-.44));
 // A miniature part on each stand. Group the attacks into spreads of at
 // most forty, preferring a written rest near the end for a page turn.
 const leftPage=put(desk,null),rightPage=put(desk,null);
 const leaf=put(desk,paper,0,0,.057);
 const front=put(leaf,null,0,0,-.046),verso=put(leaf,null,0,0,.046,pi);
 leaf.visible=false;
 moving.push(leaf);
 const books=new WeakMap();
 function book(part){
   const pages=[];
   let first=0;
   while(first<part.length){
     let end=Math.min(first+40,part.length),pause=0;
     if(end<part.length)for(let k=end;k>=first+30;k--){
       const gap=part[k][0]-part[k-1][1];
       if(gap>pause){pause=gap;end=k;}
     }
     pages.push({first,end,turn:Math.min(.58,Math.max(.29,pause*.01)),left:null,right:null});
     first=end;
   }
   books.set(part,pages);
   return pages;
 }
 // Print once per side. A spread follows the pitches and rhythms of its
 // player's part. During a turn the old recto and new verso travel together.
 function printNotes(part,first,end,side){
   const g=M.geometry(),color=BL.math.hexToRgb(ink),paperX=side*.195;
   const mark=(x,y,w,h,slant=0)=>{
     const j=M.pushVert(g,x,y,.051);
     M.pushVert(g,x+w,y+slant,.051);M.pushVert(g,x+w,y+h+slant,.051);M.pushVert(g,x,y+h,.051);
     M.face(g,[j,j+1,j+2,j+3],color);
   };
   const head=(x,y)=>{
     const j=M.pushVert(g,x-.011,y-.003,.051);
     M.pushVert(g,x-.004,y-.007,.051);M.pushVert(g,x+.011,y-.002,.051);
     M.pushVert(g,x+.011,y+.003,.051);M.pushVert(g,x+.004,y+.007,.051);M.pushVert(g,x-.011,y+.002,.051);
     M.face(g,[j,j+1,j+2,j+3],color);M.face(g,[j,j+3,j+4,j+5],color);
   };
   const center=[72,69,60,51][i];
   const pitch=n=>.006*Math.max(-5,Math.min(5,Math.round((n-center)*.58)));
   for(let n=first;n<end;n++){
     const k=n-first,x=paperX-.122+.062*(k%5);
     const y=.146-Math.floor(k/5)*.099;
     const row=part && part[n],top=row ? pitch(row[2]) : Math.sin(k*5+i)*.018;
     const low=row && row[3] ? Math.min(top-.012,pitch(row[3])) : top;
     const duration=row ? row[1]-row[0] : 38;
     head(x,y+top);
     if(low!==top)head(x,y+low);
     const up=top<=0 || low!==top;
     const stem=up ? x+.007 : x-.011;
     mark(stem,y+low-(up?0:.031),.004,.031+top-low);
     if(duration<36)mark(stem,y+top+(up?.026:-.031),.016,.005,up?-.011:.011);
     else if(duration>95)mark(x+.014,y+top-.003,.005,.005);
     if(row && row[4]&2)mark(x-.002,y+.036,.005,.005);
   }
   return g;
 }
 function printSpread(part,page){
   if(page.left)return;
   const mid=Math.min(page.first+20,page.end);
   page.left=printNotes(part,page.first,mid,-1);
   page.right=printNotes(part,mid,page.end,1);
 }
 const minuet={first:0,end:40};
 printSpread(null,minuet);
 // Between pieces the part on the stand changes for the next one: the last spread turns over onto the next part's
 // first, `change` 0 to 1 through the turn (negative before it).
 function changeParts(part,next,change){
   const pages=books.get(part) || book(part),last=pages.at(-1);
   const coming=(books.get(next) || book(next))[0];
   printSpread(part,last);printSpread(next,coming);
   if(change>=1){leftPage.geometry=coming.left;rightPage.geometry=coming.right;leaf.visible=false;return;}
   leftPage.geometry=last.left;
   rightPage.geometry=change>0?coming.right:last.right;
   leaf.visible=change>0;
   if(change<=0)return;
   front.geometry=last.right;verso.geometry=coming.left;
   leaf.rotation.y=-pi*change*change*(3-2*change);
   leaf.rotation.z=.09*Math.sin(pi*change);
 }
 function read(part,index,t){
   const pages=part && (books.get(part) || book(part));
   let j=0;
   if(pages)while(j+1<pages.length && pages[j].end<=index)j++;
   const page=pages ? pages[j] : minuet;
   printSpread(part,page);
   leftPage.geometry=page.left;
   rightPage.geometry=page.right;
   leaf.visible=false;
   if(!pages || j+1===pages.length)return;
   const remaining=part[page.end][0]*.01-t;
   if(remaining<=0 || remaining>=page.turn)return;
   const next=pages[j+1];
   printSpread(part,next);
   rightPage.geometry=next.right;
   front.geometry=page.right;
   verso.geometry=next.left;
   leaf.visible=true;
   const u=1-remaining/page.turn;
   leaf.rotation.y=-pi*u*u*(3-2*u);
   leaf.rotation.z=.068*Math.sin(pi*u);
 }
 // One orthonormal frame per instrument. +Y runs from tailpiece to scroll,
 // +Z points out of the soundboard and X is perpendicular to all four strings.
 const scale=board.scale[i];
 // Plant the endpin between the knees and run the neck outside the
 // cellist's left cheek, including the peg ends during a forward nod.
 const Y=unit(cello?[.438,.864,-.25]:[[.71,.078,.698],[.775,.105,.631],[.728,.081,.681]][i]);
 // Roll the treble instruments about their strings from a level top plate.
 const roll=(i===2?23:20)*pi/180,flat=unit(cross(Y,[0,1,0])),up=cross(flat,Y);
 const X=cello?unit(cross(Y,[.017,.28,1])):flat.map((v,k)=>v*Math.cos(roll)-up[k]*Math.sin(roll)),Z=cross(X,Y);
 yield* BL.buildTasks.pause(slice);
 const rest=cello?[-.112,.214,.93]:[.208,1.661,.466];
 const map=(x,y,z)=>rest.map((c,j)=>c+scale*(x*X[j]+(y+(cello?.56:.445))*Y[j]+z*Z[j]));
 // Either violinist may tune between pieces, turning the A peg on its own axle.
 const tunes=i<2;
 const tone=["#a74721","#bf662e","#86341c","#9c391e"][i],vi=instrument(tone,cello,tunes);
 const vv=vi.verts;
 for(let j=0;j<vv.length;j+=3){
   const p=map(vv[j],vv[j+1],vv[j+2]);vv[j]=p[0];vv[j+1]=p[1];vv[j+2]=p[2];
 }
 // Cellist and cello move in separate frames. The endpin stays planted.
 const chin=cello ? null : put(body,null,0,rest[1],rest[2]);
 const frame=cello ? seat : put(chin,null,0,-rest[1],-rest[2]);
 // For long rests tip the violin and its supporting hand together
 // about the chin rest. Keep the sleeves in the player's frame.
 const violin=i<2,held=violin ? put(frame,null) : frame;
 if(violin)held.quaternion=quat.create();
 put(held,vi);
 if(cello){
   const foot=map(0,-.56,0);chair.push(beam([foot[0],.008,foot[2]],foot,.029,brass),oval(foot[0],.018,foot[2],.115,.035,.115,ink));
 }else{
   const pad=map(.06,-.417,.154);
   put(held,M.merge(oval(...pad,.239,.07,.16,"#261918",.4),beam([.228,1.47,.192],map(0,-.28,-.086),.136,ink)));
 }
 // The two sleeves share an elbow. Aim the long axis of each cuff along
 // its forearm and round the ends where the jacket bends.
 const sleeve=(profile,color,e=.32)=>M.turnedX(lat(0,0,0,profile,color,e,10),pi/2);
 const cloth=BL.clankerDress.jacketColor("quartet");
 const jacket=sleeve([[0,-.31],[.151,-.235],[.212,-.108],[.237,.105],[.221,.41],[.19,.874],[.17,1.04],[.114,1.18],[0,1.21]],cloth,0);
 const cuff=M.merge(
   sleeve([[0,-.24],[.147,-.15],[.184,.02],[.196,.196],[.179,.46],[.139,.804],[.129,.818],[0,.818]],cloth,0),
   sleeve([[.142,.772],[.144,.778],[.139,.802]],cloth,0),
   sleeve([[0,.803],[.132,.803],[.122,.885],[.111,.906],[0,.906]],"#ece9de",.12));
 // Close the wrist inside the heel even when the bow turns across the lap.
 const bowCuff=M.merge(cuff,sleeve([[.094,.89],[.092,.94],[.08,1],[0,1.045]],skin,.45));
 const point=(n,x,y,z,u,v,w)=>{
   const dx=u-x,dy=v-y,dz=w-z;
   n.position.x=x;n.position.y=y;n.position.z=z;
   n.rotation.y=Math.atan2(dx,dz);n.rotation.x=-Math.atan2(dy,Math.hypot(dx,dz));
   n.scale.z=Math.hypot(dx,dy,dz);
 };
 const rotated=new Float64Array(3);
 let shoulderLift=0;
 const arm=side=>{
   const shoulder=put(frame,jacket),wrist=put(frame,side<0?bowCuff:cuff);
   if(cello)moving.push(shoulder,wrist);
   // Solve the elbow along the shoulder-to-hand line, then bend it down
   // and out. The wrist follows the frog throughout the stroke.
   return (x,y,z,resting=0,pluck=0)=>{
     let sx=.465*side,sy=1.63,sz=.168;
     if(cello){
       quat.rotateVec(rotated,pivot.quaternion,sx,1.55-waist,.104);
       sx=rotated[0];sy=waist+rotated[1];sz=rotated[2];
     }else sy+=rest[1]-chin.position.y;
     sy+=shoulderLift*(side>0?.6:1);
     const dx=x-sx,dy=y-sy,dz=z-sz,d=Math.hypot(dx,dy,dz);
     const ux=dx/d,uy=dy/d,uz=dz/d;
     const px=side>0?.39:cello?-.64-.19*resting:-.91+.08*resting,py=side>0?-1:cello?-.82+.35*Math.max(resting,pluck):-.76-.88*pluck;
     const pz=-.85*resting+2.12*pluck,dot=px*ux+py*uy+pz*uz;
     const vx=px-ux*dot,vy=py-uy*dot,vz=pz-uz*dot;
     const reach=d*.5+.014/d;
     const bend=Math.sqrt(Math.max(.004,.572*.572-reach*reach))/Math.hypot(vx,vy,vz);
     const ex=sx+ux*reach+vx*bend,ey=sy+uy*reach+vy*bend,ez=sz+uz*reach+vz*bend;
     point(shoulder,sx,sy,sz,ex,ey,ez);point(wrist,ex,ey,ez,x,y,z);
     // Let the heel show beyond the shirt when the bow hangs at the side.
     if(resting)wrist.scale.z*=1-.087*resting;
   };
 };
 // The thumb and heel follow the neck. The palm can lean independently.
 const hand=put(held,null), palmMesh=[], fingers=[], leftArm=arm(1);
 if(cello)moving.push(hand);
 // Size the grip around the string contact plane. The cello's larger
 // instrument scale should not give its player a much larger hand.
 const size=board.size[i];
 // Work in fingerboard coordinates. Align the hand's normal with Z
 // once, then turn its length along the neck. The wrist stays underneath.
 const span=size*scale;
 const plane=height=>(x,y,z)=>[x*span,(y-.634)*span,(z-height)*span];
 const pivotZ=violin?.09:.18,neck=plane(pivotZ);
 const origin=map(0,.634,.18);
 const wrist=cello ? neck(.135,.592,-.028) : neck(.09,.54,-.19);
 const fingerTurn=quat.create();
 hand.quaternion=quat.create();
 hand.quaternion.set([-Z[1],Z[0],0,1+Z[2]]);
 quat.normalize(hand.quaternion);
 quat.rotateVec(rotated,hand.quaternion,1,0,0);
 const dot=v=>rotated[0]*v[0]+rotated[1]*v[1]+rotated[2]*v[2];
 quat.fromAxisAngle(fingerTurn,Z[0],Z[1],Z[2],Math.atan2(-dot(Y),dot(X)));
 quat.multiply(hand.quaternion,fingerTurn,hand.quaternion);
 // Give each violin's A peg its own axle. The brass stripe across
 // the ebony paddle makes the turn visible between the finger pads.
 const neckFrame=tunes ? hand.quaternion.slice() : null;
 const peg=tunes ? put(held,M.merge(
   box(.049,0,0,.102,.015,.015,ink),
   box(.063,0,0,.01,.026,.026,brass,.54),
   box(0,0,0,.035,.053,.028,"#301e1b",.56),
   box(-.001,0,0,.037,.012,.03,brass,.76)),...map(-.165,pegY(2),.065)) : null;
 if(peg)peg.quaternion=quat.create();
 // Centre the pinch on the axle in hand coordinates, relative to the thumb pad.
 const pinch=tunes ? [-.067*span+.009,.046*span+.038,-.043*span+.008] : null;
 const pegYaw=tunes ? Math.atan2(peg.position.x,peg.position.z) : 0;
 const pegPitch=tunes ? Math.atan2(2.12-peg.position.y,Math.hypot(peg.position.x,peg.position.z)) : 0;
 const fingerMesh=(joints,color,place=neck)=>curvedFinger(joints,color,place,place===neck ? [0,1,0] : [1,0,0]);
 const heelX=cello?.14:.129;
 if(cello){
   palmMesh.push(...celloHeel(neck));
 }else{
   // The thumb opposes the knuckle ridge from underneath the neck.
   palmMesh.push(bolster(neck,heelX,.614,-.053,.244,.407,.291,skin),
     bolster(neck,.034,.626,-.107,.238,.276,.155,skin),
     fingerMesh([[.098,.619,-.078,.067],[.013,.654,-.09,.057],[-.068,.652,-.054,.05],
       [-.087,.659,.024,.044],[-.082,.669,.094,.038],[-.067,.68,.137,.022]],finger));
 }
 // Lean the palm from the heel toward the bridge. Each finger pivots
 // inside its own knuckle, rigidly attached to the same rounded ridge.
 const reachX=cello?.151:.16, rootZ=.14, heelZ=cello?.015:-.055;
 const depth=(rootZ-heelZ)*span,atRoot=plane(rootZ);
 const palm=put(hand,null,0,0,(heelZ-.18)*span);
 // Keep the finger widths in world units across the quartet. The strings
 // determine the reach, while the knuckles keep their own spacing.
 const {widths,tipRadius}=board;
 const spacing=Math.max(board.stride[i]*span,.069);
 const midY=board.pad[i]-1.5*board.stride[i],width=(3*spacing+.066)/span;
 const back=put(palm,bolster(plane(heelZ),reachX+.012,midY,(rootZ+heelZ)*.5,
   .183,width,rootZ-heelZ+.095,"#242224"));
 const knuckles=put(palm,bolster(atRoot,reachX+.007,midY,rootZ-.017,
   .162,width+.012,.155,"#292526"),0,0,depth);
 // Normalize only the axis that point() stretches between joints.
 const phalanx=(rings,length)=>{
   const mesh=fingerMesh(rings,"#392f2c",(x,y,z)=>[x,y,z]);
   for(let j=2;j<mesh.verts.length;j+=3)mesh.verts[j]/=length;
   return mesh;
 };
 const upperMesh=phalanx([[0,0,0,.011],[0,0,.023,.024],[0,0,.048,.031],
   [0,0,.074,.029],[0,0,.098,.027],[0,0,.109,.024],[0,0,.12,.01]],.104);
 const middleMesh=phalanx([[0,0,-.015,.016],[0,0,0,.027],[0,0,.018,.026],
   [0,0,.05,.024],[0,0,.067,.025],[0,0,.078,.02],[0,0,.084,.009]],.072);
 // The last bone ends in a single rounded surface. Aim its centre at
 // the stop, one radius above the string, through every change of angle.
 const tipLength=.024;
 const tipMesh=phalanx([[0,0,-.013,.016],[0,0,.002,.025],[0,0,tipLength,.027],
   [0,0,.036,.025],[0,0,.046,.019],[0,0,.052,.01],[0,0,.054,.004]],tipLength);
 for(let f=0;f<4;f++){
   const thickness=widths[f],size=thickness*span;
   const spread=(1.5-f)*(spacing-board.stride[i]*span);
   const along=midY+(1.5-f)*spacing/span;
   const joint=put(knuckles,null,...atRoot(reachX+[0,.007,.002,-.012][f],along,rootZ+[.001,.012,.006,-.008][f]));
   const upper=put(joint,upperMesh),middle=put(joint,middleMesh),tip=put(joint,tipMesh);
   upper.scale.x=upper.scale.y=middle.scale.x=middle.scale.y=tip.scale.x=tip.scale.y=thickness;
   fingers.push({joint,upper,middle,tip,thickness,size,spread});
 }
 const heel=put(hand,M.merge(...palmMesh),0,0,(pivotZ-.18)*span);
 const bowArm=arm(-1);
 const axis=X.map(n=>cello?n:-n),contact=map(0,-.026,.181);
 const at=(d,lift=0,along=0)=>axis.map((n,k)=>d*n+Z[k]*lift+Y[k]*along);
 // Right-handed overhand grip on both instruments. The cello stick
 // runs across the chest. Its knuckles sit above the wood along the
 // neck axis and the fingertips curl down on the audience side.
 const inHand=cello ? (d,lift,along)=>at(d,.053+along,lift-.053) : at;
 const grasp=(d,lift,along)=>inHand(d*.91,.053+(lift-.053)*.91,along*.91);
 const L=cello?1.48:1.364;
 // Pivot the heel around the bent thumb at the front edge of the frog.
 // The cellist's wrist comes in lower and the fingers hang farther down.
 const thumbY=cello?.043:.032,thumbZ=cello?-.022:-.014;
 const support=grasp(.038,thumbY,thumbZ);
 const fromThumb=(x,y,z)=>grasp(x,y,z).map((v,k)=>v-support[k]);
 const archHeight=x=>(cello?.12:.14)+(cello?.14:-.14)*x;
 // Shape the whole back as one surface. Broaden the crown at the
 // knuckles so the outer finger sockets sit inside it through a bow change.
 const bowPalm=M.lathe({profile:[[0,-.211],[.077,-.195],[.105,-.158],[.128,-.113],
   [.153,-.077],[.156,-.049],[.146,-.024],[.114,-.007],[0,.004]],color:"#222123",emissive:.49,segments:20});
 for(let j=0;j<bowPalm.verts.length;j+=3){
   const v=bowPalm.verts,x=v[j],along=v[j+1];
   const lift=archHeight(x)-(.61+12*x*x)*v[j+2];
   const p=fromThumb(x-.015+.11*along,lift+.05*along,along-.42*x*x+.055*x);
   v[j]=p[0];v[j+1]=p[1];v[j+2]=p[2];
 }
 const thumb=curvedFinger([[-.057,.117,-.147,.032],[-.038,.083,-.134,.052],
   [-.007,.046,-.109,.046],[.021,.016,-.087,.038],[.035,.009,-.065,.032],
   [.038,cello?.024:.018,-.042,.028],[.038,thumbY,thumbZ,.016]],finger,fromThumb);
 const frog=[beam(at(-.196,.053),at(L,.053),.026,"#73381e",.53),
   beam(at(-.13),at(L),.014,"#fff5da",1),beam(at(L),at(L,.065),.038,"#b47b47",.67),
   beam(at(-.147,.022),at(.015,.022),.058,"#271e24"),
   beam(at(-.203,.053),at(-.157,.053),.038,brass,.72),
   beam(at(-.152,.021),at(-.14,.021),.059,"#f1d592",.58),
   beam(at(.124,.053),at(.207,.053),.03,"#ba965e",.53)];
 const bow=put(frame,M.merge(...frog));
 yield* BL.buildTasks.pause(slice);
 bow.quaternion=quat.create();
 const bowHeel=put(bow,M.merge(bowPalm,thumb),...support);
 bowHeel.quaternion=quat.create();
 // The middle finger opposes the thumb. Drape the cello little finger
 // on the frog, but arch the violin and viola little finger over the stick.
 const bowDigits=[];
 for(let f=0;f<3;f++){
   const d=.015-.071*f,top=f===2 && !cello;
   const shift=cello?.018-.011*f:.032-.012*f;
   const root=[d*.9,archHeight(d*.9),-.072];
   const end=[d+shift,top?.069:cello?-.026+.021*f:.004+.016*f,top?.002:cello?.015:.038];
   const contact=grasp(...end),socket=fromThumb(...root);
   // Bind the curved finger along local +Z, from the stationary tip to
   // the socket. Invert point() once, preserving the transverse radii.
   const digit=put(bow,null,...contact);
   point(digit,...contact,...grasp(...root));
   quat.fromEuler(fingerTurn,digit.rotation.x,digit.rotation.y,0);
   for(let k=0;k<3;k++)fingerTurn[k]*=-1;
   const place=(x,y,z)=>{
     const p=grasp(x,y,z).map((v,k)=>v-contact[k]);
     quat.rotateVecIn(p,fingerTurn,p);
     p[2]/=digit.scale.z;
     return p;
   };
   // Compensate for the scale of the bow grip when forming the rings.
   const high=cello?.144-.012*f:.163-.006*f;
   const rings=[[...root,.012],[d*.95,high-.012,-.035,.023],[d+.003,high+.003,.005,.031],
     [d+.006,high-.012,top?.026:.036,.029],
     [d+shift*.62,high-.036,top?.031:.054,.026],
     [d+shift*.82,top?.111:.063+.004*f,top?.026:.054,.027],
     [d+shift,end[1]+.026,top?.017:cello?.042:.053,.025],
     [d+shift,end[1]+.011,top?.01:end[2]+.015,.021],[...end,.012]];
   for(const ring of rings)ring[3]*=widths[f+1]/.91;
   digit.geometry=fingerMesh(rings,"#392f2c",place);
   bowDigits.push({digit,socket,contact});
 }
 // Point the entire bow from its frog. During pizzicato the remaining
 // fingers keep the stick angled out, well clear of the stage and strings.
 const aim=(direction,roll=0)=>{
   const v=unit(direction),q=quat.create();
   q.set(cross(axis,v));
   q[3]=1+axis[0]*v[0]+axis[1]*v[1]+axis[2]*v[2];
   if(roll){
     const twist=quat.create();
     quat.fromAxisAngle(twist,v[0],v[1],v[2],roll);
     quat.multiply(q,twist,q);
   }
   return quat.normalize(q);
 };
 // Keep the knuckle line facing out from the forearm through each
 // wrist turn. The seated player rests across the lap, clear of the
 // soundboard. The violins relax on a diagonal or across the waist, and
 // the viola on the same diagonal, the tip down across the body.
 const park=(p,direction,roll)=>({p,q:aim(direction,roll)});
 const parked=cello ? park([-.60,.864,1.085],[.94,-.20,.29],1.86) :
   park([-.62,.96,.72],[.88,-.39,.19],[.489,.524,.51][i]);
 const acrossWaist=violin ? park([-.54,1.08,.86],[.995,-.04,.14],.279) : null;
 const celloPluck=cello ? aim([.89,.43,.09],2.03) : null;
 const fromHeel=(out,point)=>{
   quat.rotateVecIn(out,bowHeel.quaternion,point);
   for(let j=0;j<3;j++)out[j]+=support[j];
   quat.rotateVecIn(out,bow.quaternion,out);
 };
 const palmCenter=fromThumb(-.034,cello?.112:.141,-.125);
 const grip=fromThumb(.075,archHeight(.075),-.069);
 // Lay the side of the index across the winding, clear of the middle finger.
 const curl=grasp(.109,cello?.117:.121,.026),pad=grasp(.132,.054,.044);
 const tip=grasp(.143,cello?.003:.023,cello?.018:.029);
 const bowTip=phalanx([[0,0,-.012,.021],[0,0,.006,.027],[0,0,.022,.026],
   [0,0,.033,.024],[0,0,.041,.02],[0,0,.045,.012]],.045);
 const proximal=put(frame,upperMesh),middleBone=put(frame,middleMesh),distal=put(frame,bowTip);
 for(const bone of [proximal,middleBone,distal])bone.scale.x=bone.scale.y=widths[0];
 if(cello)moving.push(bow,proximal,middleBone,distal);
 const base=new Float64Array(3),middle=new Float64Array(3),last=new Float64Array(3),end=new Float64Array(3);
 // The treble players pluck near the bridge end of the fingerboard.
 // The cello has a longer speaking length and a more upright right hand.
 // Pose every joint in the same frame as the curled fingers. Positive
 // distance along the stick is the index side, even halfway through a
 // wrist turn. Place the wrist from the extended pad's string contact.
 const reach=cello ? inHand(.147,-.028,.04) : inHand(.123,-.027,.087);
 const pluckAlong=scale*(cello?.324:.132);
 const pluckPoint=contact.map((n,j)=>n+Y[j]*pluckAlong+Z[j]*.018);
 const extend=inHand(.117,.087,.047);
 const bend=cello ? inHand(.14,.026,.066) : inHand(.124,.03,.085);
 const delta=cello ? (d,lift,along)=>at(d,along,lift) : at;
 const drag=delta(.004,-.004,.001),catchString=delta(.012,-.011,.002);
 const flex=delta(-.006,.008,.009),hook=delta(-.011,.013,.019);
 const tuck=cello ? delta(-.021,.024,.032) : delta(-.013,.04,.018);
 const relax=delta(.017,.024,-.012);
 const pose={press:new Float32Array(4),along:new Float32Array(4),across:new Float32Array(4)};
 const tension=new Float32Array(4);
 // The pause after a piece, worked out once a frame: how far in, how settled the player is, and what their bow arm
 // does meanwhile, each player in their own way on each pause (`settle`, the same on every page).
 const rest_={idle:0,at:0,length:0,change:-1,reach:0,check:0,knee:0,tune:0,grip:0,gaze:0,twist:0};
 function pause(t,part,movement,stageTime){
   const R=rest_,music=BL.pokerPerformance,end=part.at(-1)[1]*.01;
   const clock=BL.pokerMusicStream,plan=clock.tuningPlan(stageTime);
   R.at=t-end;R.length=clock.movementDuration(movement)+music.attackLead[movement]-end;
   // When the room's plan has this player tune in this break, raise the bow, follow the recording's strokes
   // across the strings and settle. A violinist grips and turns the A peg while drawing the open A.
   const at=cello ? plan.celloAt : plan.violin===i ? plan.violinAt : -1;
   const take=cello ? tuning.cello : tuning.violin,strokes=take.strokes,last=strokes[strokes.length-1][1];
   const dt=stageTime-at,tuned=at>=0;
   R.tune=tuned ? smooth(dt,-.64,0)*(1-smooth(dt,last,last+.61)) : 0;
   R.gaze=tuned && tunes ? smooth(dt,-1.08,-.55)*(1-smooth(dt,1.18,1.73)) : 0;
   R.grip=tuned && tunes ? BL.math.clamp(Math.min((dt+1.03)/.97,(take.twist+1.12-dt)/.96),0,1) : 0;
   R.twist=R.grip ? .58*Math.sin(pi*BL.math.clamp(dt/take.twist,0,1)) : 0;
   if(R.tune){
     let k=0;
     while(k<strokes.length-1 && dt>=strokes[k][1])k++;
     // Down-bows and up-bows alternate; cross to the next string in the gap between strokes.
     const s=strokes[k],prev=k ? strokes[k-1] : s,draw=smooth(dt,s[0],s[1]);
     pose.lower*=1-R.tune;
     pose.pizz*=1-R.tune;
     pose.lift*=1-smooth(dt,-.18,0)*(1-smooth(dt,last,last+.18));
     pose.string+=R.tune*(prev[2]+(s[2]-prev[2])*smooth(dt,prev[1],s[0])-pose.string);
     pose.bow=R.tune*(k%2 ? 29-58*draw : 58*draw-29);
   }
   R.idle=pose.finish*pose.lower;
   const {settle}=music;
   // Stagger the stands on the shared pause, even when one part ended early. A player who tunes turns first.
   const turnAt=R.length-clock.PAUSE+(tuned ? .6 : 3.9+((i+movement)%4))+.22*settle(movement,i,4),turn=1.08;
   R.change=R.idle>0 || R.at>turnAt ? (R.at-turnAt)/turn : -1;
   // The bow hand goes toward the stand for the turn and comes back.
   const u=Math.max(0,Math.min(1,(R.at-turnAt+.55)/(turn+1.1)));
   R.reach=R.idle*Math.sin(pi*u)**2;
   // Looks the bow over, early or late, or rests it across the knee a while.
   const timing=settle(movement,i,6);
   const checkAt=R.length*(settle(movement,i,5)<.5?.16+.1*timing:.66+.08*timing),v=Math.max(0,Math.min(1,(R.at-checkAt)/2.3));
   R.check=R.idle*Math.sin(pi*v)**2*(1-R.reach);
   const w=Math.max(0,Math.min(1,(R.at-R.length*.12)/(R.length*.32)));
   R.knee=settle(movement,i,7)<.45 ? R.idle*Math.sin(pi*w)**2 : 0;
   return R;
 }
 function perform(t,part,detail,calm,movement,look,accent,next,stageTime){
   const scored=part && !calm;
   if(scored)BL.pokerPerformance.sample(part,i,t,pose,movement);
   const R=scored && pose.finish>0 ? pause(t,part,movement,stageTime) : null;
   if(detail>0 && R && next && R.change>-1)changeParts(part,next,R.change);
   else if(detail>0 && scored)read(part,pose.index,t);
   else leaf.visible=false;
   // Between performances use the same parked bow and relaxed grip as a long written rest.
   const stroke=scored ? pose.bow*.006 : 0;
   const lift=scored ? pose.lift : 0, pizz=scored ? pose.pizz : 0;
   const crossing=scored ? pose.string-1.5 : 0;
   const pressure=scored ? pose.energy : 0;
   const lower=scored ? pose.lower : 1;
   const waistHold=lower && (scored ? pose.waist : violin);
   const settle=pizz*(1-lower);
   if(chin){
     // Lower the instrument slightly, without pitching the strings.
     chin.position.y=rest[1]-.14*settle;
   }
   const swell=scored ? pose.swell : 0,phrase=scored ? pose.phrase : 0;
   const phase=t*1.58+i*.73;
   const finish=scored ? pose.finish : 1;
   // A preparatory breath travels down the stands before the shared accent.
   // Keep bow contact on the existing score clock.
   const inhale=scored && detail ? detail*BL.pokerPerformance.phrase(movement,t*100+32-i*4)*(1-finish) : 0;
   const breath=calm ? 0 : Math.sin(t*1.77+i*.84)+1.25*inhale;
   const cue=look*(1-.86*finish)*(1-(scored?pose.close:0));
   const weight=(calm ? 0 : scored ? .23+pressure+.25*accent : .61)*(1-.86*finish);
   const sway=weight*(.078*Math.sin(phase)+.043*Math.sin(phase*.49))+.073*stroke+.056*phrase-(cello?.055:0);
   const lean=weight*(.038+.044*Math.cos(phase*.73))+.069*swell+.059*phrase+.024*accent+(R?.14*R.reach:0);
   shoulderLift=.014*breath+.024*accent+.014*swell-.022*finish;
   pivot.position.y=waist+.009*breath+.015*accent-.015*finish;
   quat.fromEuler(pivot.quaternion,lean,.42*sway,-sway);
   // The leader looks across the ensemble and dips into the new line.
   // The seated player turns less to keep the cheek clear of the scroll.
   const glance=lift*(.5+.5*Math.cos(t*.97+i));
   const idle=R ? R.idle : 0,drift=R ? R.at : 0,seed=i*1.9+(movement||0)*2.3;
   // Resting, a player looks about the room and the other stands, and down to the part while it changes.
   const about=idle*(.2*Math.sin(drift*.37+seed)+.09*Math.sin(drift*.83+seed*2.1));
   const yaw=(cello?1:-1)*(.083+glance*.121)+cue*(i===0?.43:cello?-.21:-.36)+about+(R?R.reach*.8*Math.atan2(sx,sz):0);
   const pitch=.059+lean*.68-.076*inhale-.094*swell-.125*phrase+cue*(i===0?.11:-.037)+.078*finish+(R?.12*R.reach+.05*R.check-.04*idle+.09*R.tune:0);
   const gaze=R ? R.gaze : 0;
   const facePitch=lerp(pitch,pegPitch,gaze),faceYaw=lerp(yaw,pegYaw,gaze);
   quat.fromEuler(nod,facePitch,faceYaw,.41*sway-.042*swell-.078*phrase);
   if(rig.body)rig.body.setEyeClosure(BL.pokerPerformance.eyeClosure(t,i,scored ? pose.close : 0,calm));
   else{
     spine.rotation.z=-sway;
     head.rotation.x=facePitch;
     head.rotation.y=faceYaw;
   }

   // Start in the bowed pose, then move the grip and rotate independently.
   // This avoids sweeping the tip through the floor during the handoff.
   const travel=(cello?.625:.742)+stroke;
   const tilt=crossing*.093+lift*.12;
   quat.fromAxisAngle(bow.quaternion,Y[0],Y[1],Y[2],tilt);
   quat.rotateVecIn(rotated,bow.quaternion,axis);
   // Roll about the hair itself, leaving the contact line on the string.
   if(scored && pose.flex && pizz<1){
     quat.fromAxisAngle(fingerTurn,axis[0],axis[1],axis[2],.084*pose.flex*(1-pizz));
     quat.multiply(bow.quaternion,bow.quaternion,fingerTurn);
   }
   const height=lift*.126-pressure*.003;
   const offset=crossing*board.spacing*scale;
   const p=bow.position;
   p.x=contact[0]+X[0]*offset+Z[0]*height-travel*rotated[0];
   p.y=contact[1]+X[1]*offset+Z[1]*height-travel*rotated[1];
   p.z=contact[2]+X[2]*offset+Z[2]*height-travel*rotated[2];
   if(pizz){
     // Treble keeps the ordinary bowed grip and string angle. Translate
     // the frog to put the extended pad on the string without a wrist flip.
     if(cello)quat.slerpTo(bow.quaternion,celloPluck,pizz);
     quat.rotateVecIn(rotated,bow.quaternion,reach);
     // A small follow-through at the wrist after the index lets go.
     const across=offset+(cello?-1:1)*(.011*pose.pull+.014*pose.recoil);
     const rise=.008*pose.recoil;
     p.x+=pizz*(pluckPoint[0]-rotated[0]+X[0]*across+Z[0]*rise-p.x);
     p.y+=pizz*(pluckPoint[1]-rotated[1]+X[1]*across+Z[1]*rise-p.y);
     p.z+=pizz*(pluckPoint[2]-rotated[2]+X[2]*across+Z[2]*rise-p.z);
   }
   if(lower){
     // Sweep the tip clear of the instrument before dropping the wrist.
     const target=waistHold ? acrossWaist : parked;
     const arc=cello ? 0 : lower*(1-lower);
     quat.slerpTo(bow.quaternion,target.q,lower+arc);
     if(arc){
       quat.fromAxisAngle(fingerTurn,0,1,0,-3.3*arc);
       quat.multiply(bow.quaternion,fingerTurn,bow.quaternion);
     }
     p.x+=lower*(target.p[0]-p.x)-.86*arc;
     p.y+=lower*(target.p[1]-p.y)+.96*arc;
     p.z+=lower*(target.p[2]-p.z)+.34*arc;
   }
   if(R && R.idle>0){
     // The resting bow is never still: it drifts with the player's breathing and shifting, is lifted and turned to
     // look over its hair, laid lower across the knee, and the hand goes up toward the stand while the part changes.
     const a=R.at,seed=i*1.7+movement*2.9,k=R.idle;
     // The stand faces the player, so its right page starts at negative seat X.
     const sweep=-.18*Math.cos(pi*smooth(R.change,0,1));
     p.x+=k*(.022*Math.sin(a*.83+seed)+.012*Math.sin(a*1.9+seed*3))+R.check*.07*Math.sign(-p.x)+R.reach*.69*(sx+sweep-p.x);
     p.y+=k*(.016*Math.sin(a*.61+seed*2)+.008*Math.sin(a*1.4+seed))+R.check*.11-R.knee*.07+R.reach*.72*(1.15-p.y);
     p.z+=k*.018*Math.sin(a*.71+seed*4)+R.check*.05+R.reach*.76*(sz-.3-p.z);
     quat.fromAxisAngle(fingerTurn,0,1,0,k*.1*Math.sin(a*.47+seed)+R.check*.45*(cello?-1:1));
     quat.multiply(bow.quaternion,fingerTurn,bow.quaternion);
     quat.fromAxisAngle(fingerTurn,1,0,0,-.4*R.check+.22*R.knee-.25*R.reach);
     quat.multiply(bow.quaternion,fingerTurn,bow.quaternion);
   }
   const bowFlex=scored ? pose.flex*(1-pizz)*(1-lower) : 0;
   // Lean into the index towards the tip and yield at each reversal.
   // Rotate about the planted thumb, leaving the hair on the string.
   const weightShift=stroke*(1-pizz)*(1-lower);
   const pronation=-(cello?.22:.29)*weightShift-.034*bowFlex;
   const normal=cello?Z:Y;
   quat.fromAxisAngle(bowHeel.quaternion,normal[0],normal[1],normal[2],pronation);
   const yieldAngle=(cello?.052:.075)*bowFlex-.12*weightShift;
   quat.fromAxisAngle(fingerTurn,axis[0],axis[1],axis[2],yieldAngle);
   quat.multiply(bowHeel.quaternion,bowHeel.quaternion,fingerTurn);
   for(let f=0;f<bowDigits.length;f++){
     const {digit,socket,contact}=bowDigits[f];
     quat.rotateVecIn(rotated,bowHeel.quaternion,socket);
     point(digit,contact[0],contact[1],contact[2],
       support[0]+rotated[0],support[1]+rotated[1],support[2]+rotated[2]);
     // Roll only around the tip-to-socket line, keeping both ends seated.
     digit.rotation.z=(.14-.029*f)*bowFlex-.06*lower+settle*(.11+.024*f);
   }
   // Align the cuff with the heel of the hand as the grip rotates.
   fromHeel(rotated,palmCenter);
   bowArm(p.x+rotated[0],p.y+rotated[1],p.z+rotated[2],lower,cello ? 0 : settle);
   // Articulate the index separately. The pad meets the selected string
   // at the end of the fingerboard, draws it sideways and curls away.
   fromHeel(base,grip);
   // Let the index rest along the winding while the middle and ring
   // fingers carry the weight. Keep the tip hooked over the wood.
   const curlBack=settle ? .76*pose.release+.24*pose.recoil : 0;
   for(let j=0;j<3;j++){
     middle[j]=curl[j]+(lower*.007-.006*bowFlex)*axis[j];
     last[j]=pad[j]+lower*.012*axis[j];
     end[j]=tip[j]+lower*relax[j];
     if(settle){
       middle[j]+=settle*(extend[j]+flex[j]*curlBack-middle[j]);
       last[j]+=settle*(bend[j]+hook[j]*curlBack+drag[j]*pose.pull-last[j]);
       end[j]+=settle*(reach[j]+tuck[j]*curlBack+catchString[j]*pose.pull-end[j]);
     }
   }
   quat.rotateVecIn(middle,bow.quaternion,middle);
   quat.rotateVecIn(last,bow.quaternion,last);
   quat.rotateVecIn(end,bow.quaternion,end);
   const mx=p.x+middle[0],my=p.y+middle[1],mz=p.z+middle[2];
   const lx=p.x+last[0],ly=p.y+last[1],lz=p.z+last[2];
   point(proximal,p.x+base[0],p.y+base[1],p.z+base[2],mx,my,mz);
   point(middleBone,mx,my,mz,lx,ly,lz);
   point(distal,lx,ly,lz,p.x+end[0],p.y+end[1],p.z+end[2]);

   // Slide to the neck joint, then roll the violinist's heel up around
   // the neck. At the top of the range the thumb clears the side first,
   // then its pad slides in under the neck. Carry the cuff with the heel.
   const shift=scored ? pose.shift : 0;
   const slide=Math.min(shift,cello?.054:.033),extra=(shift-slide)*scale;
   const h=hand.position;
   h.x=origin[0]-Y[0]*slide*scale;
   h.y=origin[1]-Y[1]*slide*scale;
   h.z=origin[2]-Y[2]*slide*scale;
   const gripPeg=R ? R.grip : 0;
   let open=0,close=0;
   if(peg){
     quat.fromAxisAngle(fingerTurn,1,0,0,R ? R.twist : 0);
     quat.multiply(peg.quaternion,neckFrame,fingerTurn);
     if(gripPeg){
       // Unhook the fingers first. Drop straight down, pass under the neck
       // and come up outside the pegbox. Release along the same path.
       open=smooth(gripPeg,0,.22);
       const drop=smooth(gripPeg,.17,.50),under=smooth(gripPeg,.44,.82);
       const rise=smooth(gripPeg,.73,1),roll=smooth(gripPeg,.46,.83);
       close=smooth(gripPeg,.51,.86);
       quat.fromAxisAngle(fingerTurn,0,1,0,1.18);
       quat.multiply(hand.quaternion,peg.quaternion,fingerTurn);
       quat.rotateVecIn(rotated,hand.quaternion,pinch);
       quat.slerpTo(hand.quaternion,neckFrame,1-roll);
       const side=.011*open*(1-under)+.06*under*(1-rise);
       const below=.316*drop*(1-under)+.19*under*(1-rise);
       h.x+=under*(peg.position.x-rotated[0]-h.x)-side*X[0]-below*Z[0];
       h.y+=under*(peg.position.y-rotated[1]-h.y)-side*X[1]-below*Z[1];
       h.z+=under*(peg.position.z-rotated[2]-h.z)-side*X[2]-below*Z[2];
     }else quat.copy(hand.quaternion,neckFrame);
   }
   const turn=violin ? smooth(extra,0,.37*span) : 0;
   // Lead with the heel mid-shift. Once the pad is underneath, stop
   // lowering it so the hand pivots on the pad instead of just the tip.
   const wrap=violin ? Math.min(1.33,3.64*extra/span+.32*turn*(1-turn)) : 0;
   const drop=.06*smooth(wrap,0,.94)*span;
   heel.rotation.y=-wrap;
   heel.position.x=.014*smooth(wrap,.98,1.32)*span;
   heel.position.y=-.059*turn*span;
   heel.position.z=(pivotZ-.18)*span-drop;
   const s=Math.sin(heel.rotation.y),c=Math.cos(heel.rotation.y);
   quat.rotateVec(rotated,hand.quaternion,c*wrist[0]+s*wrist[2]+heel.position.x,wrist[1]+heel.position.y,
     c*wrist[2]-s*wrist[0]+heel.position.z);
   const wx=h.x+rotated[0],wy=h.y+rotated[1],wz=h.z+rotated[2];
   if(waistHold){
     const u=lower, q=held.quaternion, pos=held.position;
     // Both scrolls settle at the same angle from different playing angles.
     quat.fromEuler(q,(i?.280:.286)*u,(i?-.124:-.025)*u,(i?-.269:-.222)*u);
     quat.rotateVecIn(rotated,q,rest);
     pos.x=rest[0]+.032*u-rotated[0];
     pos.y=rest[1]-.001*u-rotated[1];
     pos.z=rest[2]+.047*u-rotated[2];
     quat.rotateVec(rotated,q,wx,wy,wz);
     leftArm(rotated[0]+pos.x,rotated[1]+pos.y,rotated[2]+pos.z);
   }else{
     if(violin){
       quat.identity(held.quaternion);
       held.position.x=held.position.y=held.position.z=0;
     }
     leftArm(wx,wy,wz);
   }
   // Lean from the leading edge of the rolled heel. Subtract its travel
   // from the reach so the ridge still lands at the same place.
   // On a long fourth-finger reach, carry the palm a little farther
   // and level the knuckles so the index does not hook back over them.
   // The neighbouring knuckles follow just behind a press or release.
   // Shape the delay inside the scored transition so a seek gives the
   // same grip. Keep actual string contacts separate from this motion.
   for(let f=0;f<4;f++){
     if(!scored){tension[f]=0;continue;}
     const bit=2<<f,press=pose.press[f];
     const releasing=(pose.a.mask&bit ? 1 : 0)-(pose.b.mask&bit ? 1 : 0);
     tension[f]=press+.62*releasing*press*(1-press);
   }
   const pinky=scored ? pose.press[3] : 0, stretch=pinky*extra;
   const rock=scored ? pose.vibrato*detail*span : 0;
   const advance=.58*extra+.1*stretch+.006*rock,rise=.4*extra-.08*stretch;
   const heelRise=((pivotZ-heelZ)*(1-c)-heelX*s)*span-drop;
   palm.position.y=heel.position.y-.048*turn*span;
   palm.position.z=(heelZ-.18)*span+heelRise;
   const forward=advance+palm.position.y,upward=depth+rise-heelRise;
   const length=Math.hypot(forward,upward);
   palm.rotation.x=Math.atan2(forward,upward);
   // Roll the common knuckle line toward the loaded side of the hand.
   const rollToStop=.045*(tension[3]-tension[0])+.019*(tension[2]-tension[1]);
   knuckles.rotation.x=-.65*pinky*palm.rotation.x+rollToStop;
   const knuckleTilt=palm.rotation.x+knuckles.rotation.x;
   const sin=Math.sin(knuckleTilt),cos=Math.cos(knuckleTilt);
   back.scale.z=length/depth;
   knuckles.position.z=length;
   for(let f=0;f<4;f++){
     const down=scored ? pose.press[f] : 0;
     const {joint,upper,middle,tip,thickness,size,spread}=fingers[f],base=joint.position;
     // Work from the string towards the knuckle. The pitch sets the
     // vibrating length; finger length and palm tilt only affect the bend.
     // Combine the pulls without letting a double stop drag another
     // fingertip all the way onto the string. A planted finger stays put.
     const weights=coupling[f];
     let free=1;
     for(let j=0;j<4;j++)free*=1-weights[j]*tension[j];
     const loose=1-down,liftFinger=loose*free;
     let x=offset+(scored ? pose.across[f]*scale : 0)-base.x+liftFinger*(.014+.006*Math.abs(f-1))*size;
     const follow=.5+.18*pinky*(f-1);
     const along=(board.pad[i]-f*board.stride[i]-.634)*span
       -(extra-advance)*(follow+(1-follow)*down)-(scored ? pose.along[f]*scale : 0)+loose*spread;
     const hover=(.048+.008*f)*scale+.025*Math.max(0,2-f)*stretch;
     const stopY=.634+(along-advance)/scale-slide;
     const stringZ=board.stringHeight(stopY);
     const high=(stringZ-.18)*scale+(.18-rootZ)*span-rise+hover*liftFinger
       +tipRadius*thickness-.002;
     let y=cos*along+sin*high-base.y,z=cos*high-sin*along-base.z;
     if(gripPeg){
       // Keep the fingertips on their own side while sliding off the neck.
       // The index then opposes the thumb across the paddle, the others curl clear.
       x=lerp(x,-.024,open);
       z=lerp(z,.127,open);
       x=lerp(x,(f ? .04 : pinch[0]+.016)-base.x,close);
       if(!f)y=lerp(y,pinch[1]+.053-base.y,close);
       z=lerp(z,(f ? -.059 : pinch[2]+.009)-(rootZ-.18)*span-base.z,close);
     }
     // Choose a downward approach for the last joint, then solve the
     // proximal and middle bones to its hinge. As a finger extends, limit
     // the curl to the angle the two bones can still reach.
     const distance=Math.hypot(x,y,z),flat=Math.hypot(x,y);
     const ux=flat ? x/flat : -1,uy=flat ? y/flat : 0;
     const radial=flat/distance,vertical=z/distance;
     const l1=.104*size,l2=.073*size,l3=tipLength*thickness;
     const limit=(distance*distance+l3*l3-(l1+l2)*(l1+l2))/(2*distance*l3);
     const cosine=Math.min(1,Math.max(Math.cos(1.02-.18*liftFinger),limit));
     const sine=Math.sqrt(1-cosine*cosine);
     const run=l3*(radial*cosine+vertical*sine),tipRise=l3*(vertical*cosine-radial*sine);
     const lx=x-ux*run,ly=y-uy*run,lz=z-tipRise;
     const reach=Math.hypot(lx,ly,lz),plane=Math.hypot(lx,ly);
     const alongBone=Math.min(reach,(reach*reach+l1*l1-l2*l2)/(2*reach));
     const bend=Math.sqrt(Math.max(0,l1*l1-alongBone*alongBone));
     const blend=alongBone/reach-(plane ? lz*bend/(reach*plane) : 0);
     const mx=lx*blend,my=ly*blend,mz=lz*alongBone/reach+plane*bend/reach;
     point(upper,0,0,0,mx,my,mz);
     point(middle,mx,my,mz,lx,ly,lz);
     point(tip,lx,ly,lz,x,y,z);
   }
   return finish;
 }
 musicians.push(perform);
 if(cello)put(seat,M.merge(...chair));
 collect(seat);
 yield* BL.buildTasks.pause(slice);
 }
 const play=(t,calm,eye,score)=>{
   const clock=BL.pokerMusicStream;
   const movement=score && clock.slot(t),parts=score && score[movement];
   const time=parts ? clock.movementTime(t)+BL.pokerPerformance.attackLead[movement] : t;
   const distance=eye ? Math.hypot(eye.x,eye.z-stageZ) : 0;
   const detail=Math.max(0,Math.min(1,(11-distance)/4));
   const music=BL.pokerPerformance,active=parts && !calm;
   const lead=active ? music.cue(movement,time*100) : 0;
   const answer=active && detail ? detail*music.cue(movement,time*100-23) : 0;
   const accent=active ? music.phrase(movement,time*100) : 0;
   let release=active?1:0;
   for(let i=0;i<4;i++){
     const finish=musicians[i](time,parts && parts[i],detail,calm,movement,i ? answer : lead*detail,accent,parts && score[(movement+1)%score.length]?.[i],t);
     release=Math.min(release,finish);
   }
   lamps.glow=active?.93+.18*accent:.75;
   const remaining=active?clock.movementDuration(movement)-clock.movementTime(t):0;
   applaud(time,release*smooth(remaining,0,.46));
 };
 if(lite){
   // The bulbs pulse with each phrase. Keep their glow out of the cached stage.
   moving.push(lamps,work,...patrons.map(guest=>guest.root));
   // The layer also carries the waiter and the two glasses on his tray.
   carrier.visible=true;
   carrier.canvasLayer={root:bay,draw:BL.pokerConcertCanvas.layer(moving)};
 }
 concert.play=play;
 concert.serve=serve;
 }
 };
 BL.pokerConcert={build,bolster,curvedFinger,celloHeel,stopArch,aimStop};
})();
