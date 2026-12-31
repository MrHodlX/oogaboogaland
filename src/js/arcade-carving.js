// Carved fittings for the arcade. Builder coordinates are relative to the
// object being dressed. Bake the parts once into its mesh, never into the rig.
(() => {
  "use strict";
  const BL = window.BL;
  const { box, bevelBox, prism, turnedX, turnedY, turnedZ, moved, lathe, torus, beam, merge, along } = BL.models;
  const gold = "#efae4c", bark = "#673634", coal = "#271829", bone = "#fff0be", jade = "#48c7ac",
    brick = "#d74732", brass = "#ad632f", oak = "#b9623c", leaf = "#559348";
  const kit = out => {
    const put = (geo, x, y, z) => out.push(moved(geo, x, y, z));
    const plank = (x, y, z, w, h, d, color, a = 0, bevel = 0) => {
      const g = bevel ? bevelBox({ w,h,d,color,bevel }) : box({ w,h,d,color });
      put(a ? turnedZ(g, a) : g, x,y,z);
    };
    const spar = (x,y,z, X,Y,Z, w, color) => out.push(beam(x,y,z, X,Y,Z,w,color));
    const cone = (x,y,z, X,Y,Z, r,s, color, n = 6) => {
      const h = Math.hypot(X-x,Y-y,Z-z);
      const profile = s ? [[0,0],[r,0],[s,h],[0,h]] : [[0,0],[r,0],[0,h]];
      out.push(along(lathe({ profile, segments: n, color }), x,y,z, X-x,Y-y,Z-z));
    };
    const bead = (x,y,z,r,color,h = r,n = 6) => put(lathe({
      profile: [[0,-h],[r,-h*0.25],[r*0.84,h*0.62],[0,h]], segments: n, color
    }),x,y,z);
    const hoop = (x,y,z,r,w,color,vertical = false,n = 10) => {
      const g = torus(r,w,color,0,n,4);
      put(vertical ? turnedX(g,Math.PI/2) : g,x,y,z);
    };
    const panel = (points,z,d,color) => {
      let area = 0;
      for (let i=0; i<points.length; i++) {
        const a=points[i], b=points[(i+1)%points.length];
        area += a[0]*b[1]-b[0]*a[1];
      }
      put(prism(area < 0 ? points.reverse() : points, d, color),0,0,z);
    };
    // A feather with a bent tip, contrasting barb and a raised shaft.
    const plume = (x,y,z,l,w,a,color,tip = bone) => {
      const c = Math.cos(a), s = Math.sin(a), p = (u,v) => [x+c*u+s*v,y-s*u+c*v];
      panel([p(0,0),p(-w*0.55,l*0.46),p(-w*0.36,l*0.77),p(w*0.44,l*0.77),p(w*0.5,l*0.32)],z,w*0.23,color);
      panel([p(-w*0.36,l*0.77),p(w*0.44,l*0.77),p(w*0.24,l)],z,w*0.23,tip);
      spar(x,y,z+w*0.13,x+s*l*0.7,y+c*l*0.7,z+w*0.13,w*0.09,brass);
    };
    return { put, plank, spar, cone, bead, hoop, panel, plume };
  };
  // Two planes of the lintel and the hinged hardware share a coordinate frame
  // when shut. Keep the pull, straps and knuckles on the moving part.
  const gate = (posts, iron) => {
    const frame = [], leaf = [];
    const { plank, cone, bead, panel, plume } = kit(frame), fittings = kit(leaf);
    for (const s of [-1,1]) {
      const x = s*1.91;
      for (const y of [0.2,2.95]) {
        plank(x,y,0.18,0.55,0.39,0.28,bark,0,0.045);
        plank(x,y+0.11,0.24,0.59,0.07,0.23,gold);
      }
      for(let k=0;k<5;k++) {
        const h=0.57+k*0.48;
        panel([[x-0.18,h+0.17],[x,h+0.075],[x,h-0.13],[x-0.18,h-0.02]],0.236,0.07,k%2?gold:jade);
        panel([[x+0.18,h+0.17],[x,h+0.075],[x,h-0.13],[x+0.18,h-0.02]],0.236,0.07,k%2?brass:"#23765e");
        bead(x,h+0.18,0.238,0.047,bone);
      }
      // A pair of swept ivory horns anchored at the carved brow.
      cone(s*0.4,3.36,0.44,s*0.89,3.39,0.41,0.16,0.106,bone);
      cone(s*0.89,3.39,0.41,s*1.24,3.72,0.32,0.11,0,bone);
      for (let k=0;k<3;k++) plume(s*(1.35+k*0.18),3.17,0.31,0.64-k*0.065,0.18,s*0.44,[jade,brick,gold][k]);
      plank(s*0.23,3.43,0.46,0.45,0.109,0.17,oak,s*0.2,0.022);
      bead(s*0.23,3.36,0.47,0.08,gold);
      cone(s*0.24,3.26,0.51,s*0.27,3,0.53,0.074,0,bone);
    }
    plank(0,3.42,0.29,0.98,0.65,0.28,coal,0,0.11);
    plank(0,3.21,0.46,0.42,0.225,0.18,brick,0,0.055);
    for (const s of [-1,1]) bead(0.086*s,3.2,0.55,0.041,coal);
    for(let k=-2;k<=2;k++) plank(k*0.156,3.642-Math.abs(k)*0.018,0.457,0.107,0.107,0.08,k?gold:jade,Math.PI/4);
    for (const y of [0.44,2.59]) {
      fittings.cone(0.09,y-0.196,0.057,0.09,y+0.196,0.057,0.067,0.067,brass,8);
      for (const dy of [-0.18,0.18]) fittings.bead(0.09,y+dy,0.057,0.082,gold,0.046);
      fittings.panel([[0.15,y-0.12],[0.15,y+0.12],[0.73,y]],0.063,0.05,coal);
      for(let i=0;i<3;i++) fittings.bead(0.235+i*0.119,y,0.09,0.039,gold);
    }
    for (const y of [0.91,2.07]) {
      fittings.plank(0.5,y,0.046,0.72,0.059,0.05,brass,y>1?-0.68:0.68);
      fittings.plank(0.5,y+0.076,0.045,0.72,0.03,0.037,coal,y>1?-0.68:0.68);
    }
    for(let k=0;k<6;k++) for(const y of [0.17,2.87]) fittings.plank(0.14+k*0.282,y,0.05,0.135,0.135,0.039,k%2?brass:oak,Math.PI/4);
    fittings.plank(1.42,1.48,0.1,0.22,0.22,0.06,brass,Math.PI/4);
    fittings.hoop(1.42,1.346,0.17,0.123,0.03,gold,true);
    fittings.bead(1.42,1.48,0.175,0.066,jade);
    for (const side of [1,-1]) {
      const face = merge(...frame), handle = merge(...leaf);
      if (side<0) {
        turnedY(face,Math.PI);
        // The other side must still run from the pivot to the seam.
        const v=handle.verts;
        for(let i=2;i<v.length;i+=3) v[i]=-v[i];
        for (const f of handle.faces) f.i.reverse();
      }
      posts.push(face); iron.push(handle);
    }
  };
  const form = make => {
    const out = [];
    make(kit(out));
    return merge(...out);
  };
  // A series of stone ribs shared by the island and the inside view of the cave.
  const bays = parts => {
    const { plank, cone, spar, bead } = kit(parts);
    for (const side of [-1,1]) {
      const x = side*3.14;
      for (const z of [-0.34,-1.9,-3.46,-5.18]) {
        for (let k=0;k<5;k++) plank(x,k*0.52+0.26,z,0.23,0.506,0.164,k%2?"#714047":"#95503a",0,0.029);
        plank(x,2.7,z,0.34,0.18,0.25,brass);
        spar(x,2.77,z,side*2.27,3.52,z,0.21,oak);
        spar(side*2.29,3.52,z,0,3.79,z,0.18,bark);
        bead(side*2.29,3.52,z,0.13,gold);
      }
      for (const z of [-1.15,-2.65]) {
        plank(x,2.76,z,0.24,0.16,1.44,bark);
        for(const i of [-1,0,1]) cone(x,2.73,z+i*0.39,x-side*0.14,2.51+Math.abs(i)*0.1,z+i*0.39,0.082,0,bone);
        plank(side*2.93,0.034,z,0.69,0.048,1.35,brass,0,0.017);
      }
    }
  };
  // A different three-dimensional sign on every machine. The marquee and
  // joystick keep their original anchors. None of these parts cross the glass.
  const crest = (id, paint) => form(({ plank, panel, spar, cone, bead, hoop, plume }) => {
    const sides=[-1,1];
    const eye=(x,y,z)=>{ bead(x,y,z,0.041,bone); bead(x,y,z+0.023,0.023,coal); };
    plank(0,0,0,0.79,0.061,0.21,brass,0,0.02);
    switch(id) {
      case "cloud-hopper":
        for(let i=-2;i<=2;i++)bead(i*0.141,0.124,0,0.172,bone,0.204-0.04*Math.abs(i),9);
        for(const x of [-0.13,0.13])eye(x,0.145,0.137);
        break;
      case "drop":
        for(const s of sides)spar(s*0.081,0.05,0,s*0.351,0.246,0,0.016,bone);
        for(let i=-2;i<=2;i++)bead(i*0.139,0.354-i*i*0.016,0.025,0.116,i%2?bone:paint,0.096);
        plank(0,0.064,0.058,0.185,0.127,0.142,oak);
        break;
      case "orbit":
        bead(0,0.209,0,0.212,paint,0.205,12);
        for(let i=0;i<16;i++) {
          const a=i*Math.PI/8, b=a+Math.PI/8;
          spar(0.391*Math.cos(a),0.201+0.096*Math.cos(a),0.285*Math.sin(a),0.391*Math.cos(b),0.201+0.096*Math.cos(b),0.285*Math.sin(b),0.032,gold);
        }
        bead(0.336,0.38,0.03,0.053,bone);
        break;
      case "mine":
        for(const s of sides) {
          spar(s*0.19,0.033,0,-s*0.21,0.364,0,0.046,oak);
          for(const d of sides)cone(-s*0.21,0.364,0,-s*0.18+d*0.154,0.334+d*s*0.105,0,0.056,0,"#9abdc2");
        }
        cone(0,0.043,0.082,0,0.29,0.082,0.125,0,jade,5);
        break;
      case "invaders":
        for(const s of sides) {
          spar(s*0.15,0.266,0,s*0.26,0.388,0,0.032,paint);
          plank(s*0.293,0.13,0,0.071,0.181,0.107,paint);
          plank(s*0.148,0.049,0,0.146,0.046,0.103,paint);
          plank(s*0.123,0.21,0.094,0.097,0.073,0.022,coal);
        }
        plank(0,0.184,0,0.49,0.195,0.168,paint);
        plank(0,0.297,0,0.291,0.064,0.152,paint);
        break;
      case "stampede":
        bead(0,0.216,0,0.245,oak);
        for(const s of sides) {
          bead(s*0.239,0.202,0,0.133,bark,0.169);
          eye(s*0.102,0.234,0.193);
          cone(s*0.124,0.124,0.154,s*0.31,0.061,0.229,0.045,0.024,bone);
          cone(s*0.31,0.061,0.229,s*0.355,0.178,0.24,0.029,0,bone);
        }
        cone(0,0.174,0.191,0.016,0.022,0.293,0.082,0.045,oak);
        break;
      case "pong":
        for(const s of sides) {
          spar(-s*0.071,0.019,0,s*0.222,0.263,0,0.05,oak);
          cone(s*0.213,0.272,-0.04,s*0.213,0.272,0.041,0.142,0.142,s===1?brick:jade,10);
        }
        bead(0,0.227,0.077,0.066,bone);
        break;
      case "snake":
        for(let i=0;i<8;i++)bead(-0.312+i*0.072,0.137+0.063*Math.sin(i),0,0.076,i%2?leaf:paint);
        bead(0.234,0.273,0,0.142,paint,0.102);
        for(const s of sides)eye(0.234+s*0.071,0.302,0.102);
        for(const s of sides)spar(0.31,0.25,0.124,0.429,0.23+s*0.036,0.153,0.018,brick);
        break;
      case "flap":
        for(const s of sides)panel([[s*0.028,0.105],[s*0.291,0.133],[s*0.504,0.37],[s*0.174,0.282]],0,0.078,paint);
        bead(0,0.176,0,0.133,brick,0.167);
        cone(0,0.222,0.098,0,0.131,0.365,0.084,0,gold);
        for(const s of sides)eye(s*0.063,0.266,0.103);
        break;
      case "breaker":
        for(let j=0;j<3;j++) for(let i=0;i<4-j;i++)
          plank((i-(3-j)/2)*0.179,0.084+j*0.108,0,0.163,0.091,0.118,[brick,gold,jade][j],0,0.014);
        bead(-0.167,0.302,0.135,0.087,bone);
        break;
      case "dash":
        plank(0.088,0.268,0,0.398,0.201,0.191,leaf,0,0.045);
        plank(-0.064,0.14,0,0.221,0.239,0.174,leaf);
        cone(-0.124,0.097,0,-0.392,0.256,0,0.08,0,leaf);
        eye(0.004,0.31,0.096);
        for(let k=0;k<3;k++)cone(0.094+k*0.07,0.17,0.062,0.09+k*0.07,0.105,0.068,0.033,0,bone,4);
        break;
      case "stacker":
        for(const [x,y,i] of [[-2,0,0],[-1,0,0],[0,0,0],[0,1,0],[1,0,1],[2,0,1],[1,1,1],[-1,2,2],[0,2,2],[1,2,2]])
          plank(0.146*x,0.086+0.143*y,0,0.142,0.14,0.158,[jade,brick,gold][i],0,0.016);
        break;
      case "race":
        for(const s of sides) {
          spar(-s*0.175,0,0,s*0.193,0.378,0,0.021,bone);
          for(let i=0;i<3;i++)for(let j=0;j<2;j++)plank(s*(0.235+i*0.081),0.327-j*0.08,0,0.081,0.08,0.037,(i+j)%2?coal:bone);
        }
        break;
    }
  });
  const cabinet = (id,c) => form(({ put, plank, bead }) => {
    put(crest(id,c.trim),0,2.434,0.125);
    for(const s of [-1,1]) {
      plank(s*0.517,0.937,0.414,0.111,0.087,0.159,brass,0,0.022);
      plank(s*0.483,1.864,0.273,0.151,0.115,0.206,oak,0,0.022);
      for(let i=0;i<4;i++)plank(s*0.387,1.902+i*0.046,0.358,0.077,0.021,0.034,coal);
      if(!c.service) {
        plank(s*0.333,0.138,1.398,0.074,0.181,0.035,brass);
        for(let j=0;j<3;j++)plank(s*0.165,0.253,1.003+0.106*j,0.189,0.012,0.04,bark,s*0.011);
      }
    }
    if(c.service)return;
    // A coin plate above the existing carved payout mouth.
    plank(0,0.723,0.489,0.433,0.21,0.045,coal,0,0.017);
    for(const s of [-1,1]) {
      const x=0.103*s;
      plank(x,0.722,0.523,0.164,0.17,0.031,brass,0,0.01);
      plank(x,0.739,0.548,0.021,0.087,0.022,coal);
      plank(x,0.667,0.55,0.093,0.028,0.042,c.trim);
      for(let j=0;j<3;j++)plank(s*0.321,0.357+0.056*j,0.471,0.172,0.023,0.046,coal);
      bead(s*0.44,0.246,0.488,0.023,bone);
    }
  });
  BL.arcadeCarving = { cabinet, form, bays, kit, gate, gold, bark, coal, bone, jade, brick, brass, oak, leaf };
})();
