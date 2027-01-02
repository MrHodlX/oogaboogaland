// Pelagic visitors swim parallel to the windows. The giant borrows the Den's
// articulated whale skeleton, with its own luminous skin and a shared UTC tide.
(() => {
  "use strict";
  const BL=window.BL,M=BL.models,S=BL.scene,pi=Math.PI,tau=2*pi;
  const oval=(x,y,z,w,h,d,c,e=.72)=>{
    const g=M.lathe({profile:[[0,-1],[.72,-.7],[1,0],[.72,.7],[0,1]],segments:10,color:c,emissive:e});
    for(let k=0;k<g.verts.length;k+=3){
      g.verts[k]=x+w*g.verts[k];g.verts[k+1]=y+h*g.verts[k+1];g.verts[k+2]=z+d*g.verts[k+2];
    }
    return g;
  };
  const pack=parts=>{
    const g=M.merge(...parts);g.castShadow=false;g.fogPierce=.96;
    return BL.pokerMarble.exactMesh(g);
  };
  const rod=(a,b,r,c,e=.74)=>M.beam(...a,...b,r,c,e);
  const skin=(lite)=>{
    const m=BL.pokerBlueWhale.geometry(lite),g=M.merge(m.body),p=[g],rand=BL.math.mulberry32(8621);
    for(const f of g.faces){
      const c=f.color;
      f.color=[Math.round(c[0]*.49),Math.round(c[1]*.7),Math.min(255,c[2]+15)];
    }
    for(const side of [-1,1]){
      // Skin points follow the actual cross sections of the whale hull.
      const ribs=[[-4.55,.12,.45,.44],[-3.65,.19,.77,.67],[-2.4,.22,1.08,.95],[-.9,.17,1.42,1.27],
        [.65,.10,1.36,1.33],[1.82,.07,1.4,1.46],[2.94,.05,1.39,1.54],[3.7,.06,1.29,1.53],[4.28,.07,1.08,1.52],[4.97,.085,.84,1.49],[5.78,.10,.63,1.44]];
      const at=(i,u,a)=>{
        const from=ribs[i],to=ribs[i+1],v=k=>from[k]+(to[k]-from[k])*u;
        return [v(0),v(1)+(v(2)+.023)*Math.cos(a),side*(v(3)+.026)*Math.sin(a)];
      };
      for(let i=0;i<10;i++)for(let j=0;j<(lite?3:9);j++){
        const u=rand(),a=.55+1.01*rand(),r=.005+rand()**3*.019;
        p.push(oval(...at(i,u,a),r*1.5,r,r,j%4?"#73ecd7":"#fff0a2",.97));
        if(i===6 && j<4)p.push(oval(...at(i,u,.53+rand()*.31),.04,.033,.04,"#86abb1"));
      }
      for(let k=0;k<3;k++){
        let prev;
        for(let i=0;i<8;i++)for(let j=0;j<4;j++){
          const a=.73+k*.22+.16*Math.sin((i+j/4)*2.4+k*.6),pt=at(i,j/4,a);
          if(prev)p.push(rod(prev,pt,.009,k===1?"#49c9ca":"#368993",.86));
          prev=pt;
        }
      }
      for(let i=0;i<3;i++)p.push(rod(at(4,.12+i*.14,.64),at(4,.45+i*.18,1.38),.046,"#cbbbaa"));
      // Set the eye inside a deep, elliptical brow. Small facets form
      // broken amber striations around the much darker pupil.
      const iris=M.geometry(),x=3.57,y=.15;
      const atEye=(a,r,z)=>[x+r*Math.cos(a),y+.75*r*Math.sin(a),side*z];
      const count=lite?24:56;
      const annulus=(a,b,r,R,z,Z,color,e)=>{
        const pts=[atEye(a,r,z),atEye(b,r,z),atEye(b,R,Z),atEye(a,R,Z)];
        M.face(iris,pts.map(v=>M.pushVert(iris,...v)),BL.math.hexToRgb(color),{emissive:e});
      };
      for(let i=0;i<count;i++){
        const a=tau*i/count,b=tau*(i+1)/count,d=.125+.025*rand();
        annulus(a,b,.226,.334,1.588,1.495,Math.sin(a)>0?"#183552":"#27506a",.54);
        annulus(a,b,.182,.226,1.601,1.588,"#06132b",.79);
        annulus(a,b,d,.182,1.62,1.601,rand()>.5?"#a75e2d":"#dda048",.88);
        annulus(a,b,.086,d,1.637,1.62,i%3?"#ffdf8d":"#e7a045",.97);
      }
      p.push(iris,oval(x,y,side*1.61,.094,.074,.039,"#021322",.88),
        oval(x+.042,y+.037,side*1.646,.026,.017,.01,"#cdffff",1),
        oval(x+.013,y+.055,side*1.644,.009,.008,.008,"#f5ffff",1));
    }
    return {...m,body:pack(p)};
  };
  const specimen=kind=>{
    const p=[],fin=[],dark="#154168",ivory="#bcefe8",gold="#ffd482",ink="#051729";
    const eye=(x,y,z)=>p.push(oval(x,y,z,.066,.068,.052,ink),oval(x+.018,y+.02,z*1.035,.022,.021,.024,"#ffffff",1));
    const wing=(x,y,z,a,b,c,w,h,color)=>fin.push(rod([x,y,z],[a,b,c],w,color),oval(a,b,c,w*1.3,h,w*1.13,color));
    if(kind==="turtle"){
      p.push(oval(0,0,0,.96,.39,.73,"#237660"),oval(0,-.15,0,.94,.22,.7,"#e4c681"),
        oval(1,.01,0,.4,.24,.24,"#70ba75"));
      for(let j=0;j<7;j++){
        const a=j*tau/6;
        p.push(oval(j?.59*Math.cos(a):0,j?.25:.36,j?.43*Math.sin(a):0,.31,.079,.221,j%2?"#41803b":"#95ab49"));
      }
      for(const s of [-1,1]){
        eye(1.16,.08,s*.22);wing(.54,-.03,s*.39,.02,-.19,s*1.16,.18,.078,"#449577");
        p.push(oval(-.82,-.115,s*.49,.32,.086,.15,"#65a675"));
      }
    }else if(kind==="hammerhead" || kind==="dolphin"){
      const shark=kind==="hammerhead",c=shark?"#386586":"#418eac";
      p.push(oval(.12,0,0,1.54,.42,.44,c),oval(.34,-.17,0,1.21,.29,.41,ivory),
        oval(-1.21,.015,0,.91,.21,.2,c),M.prism([[-.49,.26],[-.33,1],[.22,.34]],.1,c,.75));
      if(shark)p.push(oval(1.44,.01,0,.28,.15,1.06,c));
      else p.push(oval(1.6,-.09,0,.48,.092,.142,ivory));
      for(const s of [-1,1]){
        eye(shark?1.54:1.23,.045,s*(shark?1:.29));
        p.push(rod([.44,0,s*.22],[-.18,-.35,s*.91],.145,c));
        if(shark)for(let j=0;j<4;j++)p.push(rod([.7+j*.088,.16,s*.39],[.64+j*.088,-.06,s*.421],.025,dark));
        if(shark)fin.push(M.prism([[-1.68,0],[-2.36,s*(s>0?.84:.52)],[-2.15,0]],.105,c,.73));
        else fin.push(oval(-2.02,0,s*.4,.27,.08,.51,c));
      }
    }else if(kind==="squid"){
      const c="#bb3974";
      p.push(oval(.4,.08,0,1.28,.54,.53,c),oval(-.28,-.07,0,.45,.385,.38,"#fa915c"));
      for(const s of [-1,1]){
        eye(-.38,.02,s*.366);
        p.push(oval(1.14,.03,s*.38,.59,.12,.35,"#fb7591"));
      }
      for(let j=0;j<10;j++){
        const a=tau*j/8,d=j>7?3.7:2;
        let q=[-.36,-.16,0];
        for(let i=1;i<=9;i++){
          const u=i/9,r=.34+.42*u;
          const v=[-.38-d*u,r*Math.cos(a)+.21*Math.sin(u*8+a),r*Math.sin(a)];
          fin.push(rod(q,v,.165-.1*u,c));
          if(i%2)fin.push(oval(v[0],v[1]-.064,v[2],.04,.039,.04,gold,.98));
          q=v;
        }
      }
    }else if(kind==="crab"){
      p.push(oval(0,0,0,.59,.27,.54,"#ee582f"));
      for(const s of [-1,1]){
        eye(.39,.22,s*.24);
        for(let j=0;j<4;j++){
          const x=j*.24-.47;
          fin.push(rod([x,0,s*.27],[x,.12,s*.75],.095,"#f4722a"),rod([x,.12,s*.75],[x*1.52,-.4,s*.97],.08,"#e94237"));
        }
        p.push(rod([.3,0,s*.18],[.77,.18,s*.51],.1,"#dd4839"),oval(.86,.17,s*.55,.27,.17,.13,"#ff6343"));
      }
    }else{
      p.push(oval(0,0,0,.24,.48,.19,"#fe9633"),oval(.09,.52,0,.224,.25,.183,gold),
        rod([.17,.48,0],[.47,.39,0],.106,gold));eye(.19,.59,.15);eye(.19,.59,-.15);
      let q=[0,-.34,0];
      for(let j=1;j<=18;j++){
        const a=j*.336,r=.41-j*.018,v=[-.38+r*Math.cos(a),-.38-r*Math.sin(a),0];
        p.push(rod(q,v,.1-j*.004,gold));q=v;
      }
      fin.push(oval(-.21,.16,0,.144,.214,.04,"#ff7161"));
    }
    return {body:pack(p),fin:pack(fin)};
  };
  // Keep one articulated whale in the bay even before the reef streams in.
  const buildCrossing=(root,lite)=>{
    const hide=skin(lite),whale=BL.pokerBlueWhale;
    const leviathan=whale.build(root,hide,6.3);
    // Fold the pectorals back to cruise through the channel between the glass and caldera.
    leviathan.fins[0].rotation.y=.91;leviathan.fins[1].rotation.y=-.91;
    leviathan.tail.scale.z=.59;
    leviathan.body.visible=false;
    const update=(t,tide,calm)=>{
      leviathan.body.visible=tide>=0 && tide<141;
      if(leviathan.body.visible){
        const phase=calm?60:tide,p=leviathan.body.position;
        p.x=-6+(phase-70)*2.15;p.y=-11.5+.42*Math.sin(t*.13);p.z=60;
        whale.pose(leviathan,t*.46,0,.014*Math.cos(.13*t),.035,0,.7,calm);
      }
    };
    return {hide,leviathan,update};
  };
  const buildSteps=function* (add,root,lite,slice,crossing){
    const {channelY,crabLedges}=BL.pokerOceanModels;
    const shoal=[],species=["dolphin","hammerhead","turtle","squid","crab","seahorse"];
    for(const kind of species){
      const m=specimen(kind),n=lite?1:kind==="hammerhead"?5:kind==="squid"?2:4;
      for(let j=0;j<n;j++){
        const size=kind==="squid"?2.05:kind==="seahorse"?.42:kind==="crab"?.79:1.16;
        const body=add(m.body,0,0,0,0,size,size);body.scale.y=size;
        const fin=S.createNode({geometry:m.fin});S.addChild(body,fin);
        shoal.push({kind,j,body,fin});
      }
      yield* BL.buildTasks.pause(slice);
    }
    const {hide,leviathan}=crossing,whale=BL.pokerBlueWhale;
    // The west channel is deep enough for a pair to round the ends of the
    // reef. Their headings follow the tangent, even on the return pass.
    const pod=[whale.build(root,hide,1.33),whale.build(root,hide,.71)];
    const sharks=shoal.filter(v=>v.kind==="hammerhead");
    const giant=shoal.find(v=>v.kind==="squid");
    const visitorBody=add(giant.body.geometry,0,0,0,-pi/2,2.51,2.51);
    visitorBody.scale.y=2.51;
    const arms=S.createNode({geometry:giant.fin.geometry});S.addChild(visitorBody,arms);
    const update=(t,calm,visitor)=>{
      const pass=leviathan.body.visible;
      for(let i=0;i<pod.length;i++){
        const w=pod[i],pos=w.body.position,a=t*tau/96-i*.38;
        pos.x=-54+(10+3*i)*Math.cos(a);pos.z=10+(21-i*3)*Math.sin(a);
        pos.y=-9.85+2.36*i+.76*Math.sin(a*2);
        whale.pose(w,t*.92+i,Math.atan2(-(21-i*3)*Math.cos(a),-(10+3*i)*Math.sin(a)),
          .058*Math.cos(2*a),.087*Math.cos(a),0,.77,calm);
      }
      // A giant squid crosses the dark east channel once every four minutes.
      // Start and end its pass well beyond the suite's field of view.
      const passTime=t%240;
      visitorBody.visible=!calm && passTime<60;
      if(visitorBody.visible){
        visitorBody.position.z=passTime*1.24-36;
        // Round the east landing before turning towards the suite.
        const u=BL.math.clamp((-visitorBody.position.z-7)/12,0,1);
        visitorBody.position.x=35+1.3*Math.sin(passTime*.19)+21*u*u*(3-2*u)+.24*Math.max(0,12-passTime)**2;
        visitorBody.position.y=-8.3+1.52*Math.sin(passTime*.33);
        arms.rotation.z=.119*Math.sin(passTime*1.7);
      }
      for(let i=0;i<shoal.length;i++){
        const {kind,j,body,fin}=shoal[i],p=body.position,r=body.rotation,a=t*.054+j*.12;
        if(kind==="seahorse"){
          p.x=-10+2.6*j;p.y=-12.8+.48*Math.sin(t+j);p.z=48.2+j*.53;r.y=j%2?0:pi;
          fin.rotation.x=.41*Math.sin(7*t+j);
        }else if(kind==="crab"){
          const ledge=crabLedges[j];
          p.x=ledge[0]+.8*Math.sin(.4*t+j);p.z=ledge[1];
          p.y=-27.5;r.y=j%2?0:pi;
          fin.rotation.z=.107*Math.cos(2.1*t+j);
        }else{
          const dolphin=kind==="dolphin",shark=kind==="hammerhead",squid=kind==="squid";
          const w=shark?.047:dolphin?.082:.032,u=t*w+j*.42+.09*Math.sin(a+j)+(shark?1.3:squid?.7:0);
          const reach=shark?30-12*visitor:30,x=reach*Math.sin(u),z=3.3*Math.cos(u);
          p.x=-6+x;p.z=(shark?53:squid?52:dolphin?52:51)+z+.29*j;
          p.y=(dolphin?-6.7:shark?-17.8:squid?-18.4:-11.1)+1.46*Math.sin(2*a+j)+
            1.25*Math.sin(3*u+j*1.7)+(pass?1.7:0);
          p.y=channelY(p.y,p.z);
          r.y=Math.atan2(3.3*Math.sin(u),reach*Math.cos(u));
          r.z=.092*Math.cos(a*2+j);
          const stroke=Math.sin(t*(dolphin?3.62:shark?2.53:1.24)+j);
          if(shark)fin.rotation.y=.112*stroke;
          else if(kind==="turtle")fin.rotation.z=.35*stroke;
          else fin.rotation.z=stroke*(squid?.062:.083);
        }
      }
    };
    return {update,leviathan,shoal,sharks,pod,visitorBody};
  };
  BL.pokerOceanLife=Object.freeze({buildCrossing,buildSteps});
})();
