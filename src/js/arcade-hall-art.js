// Relief work baked into the hall. Horizontal inlays stay below a walker's sole.
(() => {
  "use strict";
  const BL = window.BL;
  const { kit, form, gold, bark, coal, bone, jade, brick, brass, oak, leaf } = BL.arcadeCarving;
  const { moved, turnedX, turnedY, prism, box } = BL.models;
  const { STAGE } = BL.arcadeModels;
  const TAU = 2 * Math.PI, sides = [-1, 1];
  const flooring = (parts, mats) => {
    const { put, spar, bead } = kit(parts);
    const seed = BL.math.mulberry32(4582);
    // Loose shale with split edges in the dirt outside the seven paths.
    for(const [x,z] of [[-12,-8.8],[14,-10],[-15.7,1],[5,4.4],[-9,-17],[16,-7],[9.7,2.8],[-3.9,4.6]]) {
      for(let i=0;i<11;i++) {
        const px=x+seed()*1.13, pz=z+seed()*0.88;
        bead(px,0.006,pz,0.036+seed()*0.08,i%2?brass:"#967360",0.018+seed()*0.038,5);
      }
    }
    // Compass points alternate between inset brass and raised turquoise.
    for(const [x,z,r,n,w] of [[0,1.9,1.65,32,0.32],[0,STAGE.z,5.03,48,0.34]]) {
      for(let k=0;k<n;k++) {
        const a=k*TAU/n, u=Math.cos(a), v=Math.sin(a);
        const p=(d,b)=>[x+u*d-v*b,-z-v*d-u*b];
        const tip=k%4 ? w*0.55 : w;
        put(turnedX(prism([p(r,-w*0.4),p(r, w*0.4),p(r-tip,0)].reverse(),0.012,k%4?brass:jade,0.26),-Math.PI/2),0,0.014,0);
        spar(x+u*r-v*w*0.4,0.021,z+v*r+u*w*0.4,x+u*r+v*w*0.4,0.021,z+v*r-u*w*0.4,0.019,gold);
      }
    }
    for (const s of sides) {
      for (let i=-3;i<=3;i++) {
        const x=i*0.183, z=1.9+s*(0.78+0.04*Math.abs(i));
        put(turnedY(box({w:0.1,h:0.02,d:0.1,color:i?bone:jade}),Math.PI/4),x,0.015,z);
      }
      for(let k=0;k<9;k++) {
        const x=0.45+s*0.17,z=9.3-0.6*k;
        if((k%2?1:-1)!==s)continue;
        for(let j=-2;j<=2;j++) bead(x+j*0.049,0.022,z-0.135+0.011*j*j,0.028,brass,0.012,5);
        spar(x-0.084,0.022,z+0.08,x+0.073,0.022,z+0.08,0.022,oak);
      }
    }
    for(const [x0,x1,z0,z1] of mats) {
      for(const z of [z0,z1]) {
        spar(x0,0.024,z,x1,0.024,z,0.035,bark);
        for(const x of [x0+0.08,x1-0.08]) {
          for(let k=-2;k<=2;k++) spar(x+k*0.026,0.028,z-0.064,x+0.01+k*0.026,0.028,z+0.064,0.02,k%2?gold:brick);
        }
      }
    }
    // Shape the head and curled paws above each flat hide, in its own frame.
    for (const [x,z,yaw,i] of [[-11.3,0.4,0.08,0],[-7.2,2.95,0.05,1],[0,-1.75,0,2]]) {
      const fur = [gold,"#ce6527","#93522d"][i];
      const mask = form(({ bead, cone, spar }) => {
        bead(1.09,0.037,0,0.29,fur,0.067,9);
        for(const s of sides) {
          bead(0.96,0.066,0.212*s,i===2?0.168:0.098,bark,0.068);
          bead(1.13,0.099,0.122*s,0.051,coal,0.027);
          cone(1.23,0.071,s*0.139,1.23+(i===2?0.38:0.113),0.033,s*(i===2?0.29:0.144),0.045,0,bone);
          for(let k=0;k<3;k++) {
            if(i===0) bead(0.71-k*0.27,0.025,s*0.21,0.085,bark,0.017);
            if(i===1) spar(0.76-k*0.3,0.03,s*0.37,0.67-k*0.3,0.023,s*0.081,0.037,coal);
            if(i===2) cone(0.69-k*0.25,0.035,s*0.29,0.48-k*0.25,0.032,s*0.37,0.057,0,brass);
          }
        }
        if(i===2) cone(1.22,0.067,0,1.68,0.023,0.106,0.11,0.048,bark);
        else bead(1.309,0.081,0,0.077,coal,0.042);
      });
      put(turnedY(mask,yaw),x,0.014,z);
    }
  };
  const stores = (parts, kind) => {
    const { cone, hoop, plank, bead, spar } = kit(parts);
    if(kind==="wood") {
      for(const x of [-0.285,0.285]) {
        plank(x,0.041,0,0.082,0.082,0.7,bark);
        for(const s of sides) spar(x,0.051,s*0.313,x,0.35,s*0.362,0.048,oak);
      }
      spar(-0.25,0.43,-0.164,0.12,0.77,0.08,0.044,oak);
      plank(0.09,0.711,0.07,0.103,0.205,0.083,"#9aa4b4",-0.87,0.024);
    } else {
      for(const s of sides) {
        hoop(s*0.232,0.436,0,0.086,0.015,bark,true);
        for(let k=0;k<4;k++) spar(s*0.215,0.11,-0.12+k*0.08,s*0.263,0.37,-0.12+k*0.08,0.02,bone);
      }
    }
  };
  const vessel = i => form(({ plank, bead, hoop, cone, spar }) => {
    if (i===0) {
      for(let k=0;k<12;k++) {
        const a=TAU*k/12,x=Math.sin(a),z=Math.cos(a);
        cone(x*0.48,0.38,z*0.48,x*0.55,0.03,z*0.55,0.039,0.093,oak);
        bead(x*0.484,0.403,z*0.484,0.045,gold);
      }
      hoop(0,0.105,0,0.526,0.026,bark,false,14);
    } else if (i===1) {
      for(const s of sides) {
        hoop(s*0.31,0.7,0,0.086,0.021,brass,true);
        for(const z of [-0.16,0.16]) spar(s*0.189,0.045,z,s*0.25,0.84,z,0.04,bark);
      }
      hoop(0,1.042,0,0.069,0.018,gold,true);
      plank(0,0.371,0.296,0.25,0.22,0.039,coal,0,0.019);
      for(const s of sides) plank(s*0.044,0.371,0.329,0.122,0.041,0.036,bone,s*0.79);
    } else {
      for(const s of sides) {
        spar(s*0.163,0.26,0,s*0.14,0.556,0,0.018,brass);
        bead(s*0.163,0.26,0,0.023,gold);
      }
      spar(-0.14,0.556,0,0.14,0.556,0,0.042,bark);
      plank(0,0.16,0.164,0.073,0.073,0.021,gold,Math.PI/4);
    }
  });
  // The picture sits behind a bas-relief. Each scene gets its own sculpted
  // token in the centre of the upper rail. Depth is forward from the wall.
  const frieze = (id,w,h) => form(({ plank, cone, spar, bead, hoop, plume }) => {
    const x=w/2-0.055, y=h/2-0.04;
    for(const s of sides) {
      plank(s*x,0,0.018,0.084,h,0.118,bark);
      plank(0,s*y,0.047,w,0.1,0.12,brass);
      for(const t of sides) {
        const a=s*(x-0.04), b=t*(y-0.04);
        plank(a,b,0.119,0.23,0.23,0.1,coal,Math.PI/4);
        bead(a,b,0.163,0.084,gold);
        cone(a,b,0.123,a-s*0.43,b,0.125,0.09,0,bone);
      }
      // Narrow weave on the upright. A broken edge around the stone lip.
      for(let j=0;j<3;j++) plank(s*x,(j-1)*0.14,0.088,0.19,0.064,0.066,j===1?jade:gold,s*0.22);
    }
    plank(0,y,0.096,0.78,0.38,0.13,coal,0,0.061);
    const z=0.213;
    if(id===0||id===6) {
      for(const s of sides) {
        spar(s*0.31,y-0.18,z,-s*0.27,y+0.17,z,0.042,oak);
        cone(-s*0.17,y+0.11,z,-s*0.4,y+0.26,z,0.093,0,bone);
      }
      if(!id)hoop(0,y,z+0.04,0.119,0.03,gold,true);
    } else if(id===1) {
      bead(0,y,z,0.169,bone,0.173);
      for(const s of sides)bead(s*0.065,y,z+0.15,0.039,coal);
      for(let k=-1;k<2;k++)cone(k*0.101,y-0.066,z,k*0.11,y-0.247,z,0.07,0,bone);
    } else if(id===2) {
      plank(0,y,z,0.54,0.13,0.144,brick);
      for(const s of sides)hoop(s*0.17,y-0.08,z+0.085,0.076,0.03,gold,true);
      plank(0,y+0.111,z,0.21,0.113,0.122,jade);
    } else if(id===3) {
      cone(-0.236,y,z,0.14,y,z,0.089,0.098,bone);
      cone(0.14,y,z,0.36,y,z,0.099,0,brick);
      for(const s of sides)cone(-0.14,y,z,-0.313,y+s*0.14,z,0.075,0,gold);
    } else if(id===4) {
      bead(0,y,z,0.17,oak);
      for(const s of sides)cone(s*0.12,y,z+0.09,s*0.28,y-0.15,z+0.18,0.062,0,bone);
      cone(0,y,z+0.143,0.03,y-0.233,z+0.227,0.074,0.034,oak);
    } else if(id===5) {
      hoop(0,y-0.05,z,0.174,0.024,brick);
      bead(0,y+0.105,z,0.123,gold);
      for(const s of sides) spar(s*0.165,y-0.061,z,s*0.074,y-0.221,z,0.023,bone);
    } else if(id===7||id===9) {
      for(let k=-1;k<=1;k++)bead(k*0.212,y+(id===9&&k===0?0.119:-0.03),z,0.112,k?oak:gold);
      if(id===7)for(const s of sides)plank(s*0.14,y-0.075,z+0.104,0.181,0.039,0.023,bone,s*0.61);
    } else if(id===8||id===13) {
      for(let i=-1;i<=1;i++) {
        const px=i*0.191, py=y+Math.abs(i)*0.036;
        cone(px,py,z,px+i*0.079,py+0.134,z,0.069,0.037,gold);
        cone(px,py,z,px-i*0.041,py-0.129,z,0.071,0.027,gold);
      }
      if(id===8)plank(0,y-0.146,z,0.69,0.04,0.147,leaf);
    } else if(id===10||id===11) {
      for(let k=0;k<10;k++) {
        const a=k*TAU/10;
        cone(0.118*Math.cos(a),y+0.118*Math.sin(a),z,0.28*Math.cos(a),y+0.25*Math.sin(a),z,0.042,0,gold);
      }
      bead(0,y,z,0.132,id===11?brick:jade);
    } else {
      // Handprints in relief. The pair below the deck mirrors left and right.
      bead(0,y-0.047,z,0.128,brick,0.092);
      for(let i=-2;i<3;i++) {
        const thumb=i===(id===15?2:-2);
        cone(i*0.045,y-0.036,z,i*0.078,y+(thumb?0.042:0.175)-i*i*0.012,z,0.033,0.024,bone);
      }
      if(id===12)for(const s of sides)plume(s*0.2,y-0.137,z,0.28,0.098,s*0.45,jade);
    }
  });
  const growth = (parts,posts,trunkAt,hooks,curtains,roots,beds,onWall) => {
    const { bead, cone, hoop, spar, put } = kit(parts);
    for(const s of sides) {
      // Corbel courses and split-rail battens across the bays.
      for(let i=0;i<12;i++) {
        const z=-22.78+2.39*i;
        spar(s*17.74,1.12,z-1.13,s*17.74,1.12,z+1.13,0.062,brass);
        for(const t of sides) spar(s*17.742,0.46,z+t*0.69,s*17.742,1.08,z,0.058,oak);
        cone(s*17.907,10.94,z,s*17.56,10.26,z,0.33,0.154,"#574465",5);
      }
    }
    for(let k=0;k<posts.length;k++) {
      for(const y of [1.52,3.27,5.74]) {
        const [x,,z]=trunkAt(k,y);
        hoop(x,y,z,0.253,0.039,brass);
        for(const s of sides)cone(x,y,z+s*0.19,x-posts[k][0]*0.22,y+0.35,z+s*0.26,0.072,0,bone);
      }
    }
    for(const [s,z] of hooks) {
      hoop(s*17.48,9.42,z,0.21,0.045,brass,true);
      for(let k=0;k<3;k++)bead(s*17.44,9.21-0.101*k,z,0.066,k===1?jade:gold);
    }
    for(const [wall,x,y] of roots) {
      const [u,v,w]=onWall(wall,x,10.65,0.24);
      for(let k=-1;k<=1;k++)cone(u,v,w,u+k*0.21,v-0.34-0.18*Math.abs(k),w+0.1*k,0.12,0.021,bark);
    }
    for(const [s,z,low] of curtains) {
      for(let i=0;i<5;i++) {
        const y=low+0.5+i*0.86, x=s*(17.56+0.078*Math.sin(i));
        spar(s*17.89,y+0.18,z,x,y,z,0.037,leaf);
        for(let j=0;j<5;j++)bead(x,y+0.102*Math.sin(j*1.257),z+0.106*Math.cos(j*1.257),0.076,i%2?brick:"#b366bc");
        bead(x-0.055*s,y,z,0.082,gold);
      }
    }
    for(const [wall,x,type] of beds) {
      for(let k=-2;k<=2;k++) {
        const [u,,w]=onWall(wall,x+k*0.14,0,0.49-0.04*k*k);
        bead(u,0.075,w,0.115,k%2?"#916050":"#625064",0.113,5);
      }
      const [u,,w]=onWall(wall,x,0,0.348);
      if(type.includes("moss")) for(let i=0;i<4;i++) bead(u+0.114*Math.cos(i*1.57),0.17,w+0.111*Math.sin(i*1.57),0.09,leaf,0.06);
      if(type.includes("shroom")) {
        cone(u,0.09,w,u,0.37,w,0.048,0.032,bone);
        bead(u,0.373,w,0.164,brick,0.11);
        for(const s of sides)bead(u+s*0.058,0.442,w,0.034,bone);
      }
      if(type.includes("fern"))for(const s of sides)cone(u,0.1,w,u+0.181*s,0.55,w+0.093*s,0.064,0,leaf);
      if(type.includes("crystal"))cone(u,0.13,w,u+0.044,0.59,w,0.11,0,jade,5);
    }
  };
  // Scalloped lip with a pair of tied bone drops.
  const trim = (x,y,z,scale) => form(({ plank, bead, cone, spar }) => {
    for (const s of sides) {
      const u=x*s;
      plank(u,y,z,0.19*scale,0.19*scale,0.105*scale,brass,Math.PI/4);
      bead(u,y,z+0.05*scale,0.066*scale,jade);
      for (let k=0;k<3;k++) {
        const v=u-s*k*0.111*scale;
        cone(v,-y,z,v,-y-(0.28-k*0.054)*scale,z,0.058*scale,0,k===1?gold:bone);
      }
      spar(u,-y,z,u-s*0.29*scale,-y,z,0.068*scale,bark);
    }
  });
  const fossil = (out, spineAt) => {
    const { spar, hoop, cone, bead, plank } = kit(out);
    // Tusks are separate from the grinding teeth. Bridge the jaw to the palate.
    for(const s of sides) {
      for (let k=0;k<4;k++) {
        const z=2.37+k*0.091;
        plank(s*0.209,-0.565,z,0.124,0.161,0.088,bone,s*0.26);
      }
      cone(s*0.19,-0.39,2.72,s*0.314,-0.22,3.03,0.096,0.07,bone);
      cone(s*0.29,0.47,2.73,s*0.52,0.29,2.49,0.098,0.051,bone);
      for(const z of [-1.9,0.35,2.42]) {
        const y=z>2?0.77:spineAt(z);
        spar(s*0.11,y,z,s*0.56,1.89,z,0.039,bark);
        hoop(s*0.56,1.86,z,0.173,0.037,brass);
        bead(s*0.234,y+(1.88-y)*0.27,z,0.075,jade);
      }
    }
    cone(0,-1.14,-0.92,0,-1.14,1.32,0.06,0.09,bone);
    for (const s of sides) {
      // Stone sockets under the tusk roots and a pair of articulated hyoid bones.
      hoop(s*0.16,-0.74,2.64,0.09,0.024,brass,true,8);
      cone(s*0.17,-0.73,2.65,s*0.27,-0.27,2.38,0.036,0.059,bone);
    }
    // Suspended backbone cradle with broad binding hoops.
    for(const z of [-1.9,0.35])hoop(0,spineAt(z),z,0.161,0.042,gold,true);
  };
  const lamps = (out,bowls,tikis) => {
    const { spar, cone, hoop, bead, put } = kit(out);
    for (const [x,y,z] of bowls) {
      for(let i=0;i<6;i++) {
        const a=i*TAU/6,c=Math.cos(a),s=Math.sin(a);
        spar(x+c*0.24,y+0.36,z+s*0.24,x+c*0.495,y+0.87,z+s*0.495,0.066,brass);
        cone(x+c*0.477,y+0.86,z+s*0.477,x+c*0.532,y+1.09,z+s*0.532,0.069,0,bone);
      }
      hoop(x,y+0.82,z,0.452,0.034,gold);
    }
    for(const [x,y,z,t,rise] of tikis) {
      const mask=form(({plume,bead,cone,plank})=>{
        for(const s of sides) {
          for(let i=0;i<3;i++)plume(s*0.11,1.98,0.016,0.45-i*0.047,0.122,s*(0.42+i*0.49),[brick,jade,gold][i]);
          cone(s*0.09,1.72,0.145,s*0.114,1.55,0.19,0.044,0,bone);
          bead(0.165*s,1.81,0,0.059,gold);
          plank(0.07*s,1.957,0.146,0.14,0.052,0.056,brass,s*0.29);
        }
      });
      put(turnedY(mask,t),x,y+rise,z);
    }
  };
  const crown = (x,y,z,r,n) => form(({ cone, hoop })=>{
    hoop(x,y,z,r*0.86,r*0.083,brass,false,n);
    for(let i=0;i<n;i++) {
      const u=Math.sin(i*TAU/n), v=Math.cos(i*TAU/n);
      cone(x+u*r*0.85,y,z+v*r*0.85,x+u*r*1.15,y+r*0.55,z+v*r*1.15,r*0.19,0,i%2?gold:bone,4);
    }
  });
  // Leave the playing surface and aiming guides clear. The ties sit on the outside of the rails.
  const lane = (rail, alley) => form(({ cone, bead, spar, hoop }) => {
    for (const s of sides) {
      const x = s*0.56;
      for (let j=0; j<=6; j++) {
        const z = -0.38-j*4.24/6, h = rail(z);
        cone(x,h-0.12,z,x,h+0.01,z,0.039,0.054,brass);
        if (!(j%3)) {
          bead(x,h+0.041,z,0.052,j ? jade : gold);
          hoop(x,h+0.01,z,0.052,0.01,bone);
        }
        if (j) {
          const m = z+4.24/12;
          for (const e of sides) spar(x,rail(m)-0.32,m,x,rail(m+e*0.35)-0.046,m+e*0.35,0.024,oak);
        }
      }
      for (let j=0; j<3; j++) {
        const z = -1.3-j;
        spar(0,alley(z)+0.002,z,0.12*s,alley(z+0.18)+0.002,z+0.18,0.012,gold);
      }
    }
  });
  const cupRim = (r,h) => form(({ hoop, cone }) => {
    hoop(0,h*0.28,0,r+0.018,0.009,brass);
    for (let k=0; k<8; k++) {
      const a = k*TAU/8, x = (r+0.012)*Math.sin(a), z = (r+0.012)*Math.cos(a);
      cone(x,0,z,x,h,z,0.016,0.009,k%2 ? bone : gold,4);
    }
  });
  const basket = (near,far,rampY) => form(({ cone, spar, bead, plume }) => {
    for (const s of sides) {
      const x = 0.69*s;
      for (let j=0; j<=6; j++) {
        const z = near+(far-near)*j/6, y = rampY(z);
        if (j<6) for (const e of sides) spar(x,y+0.22+0.16*e,z,x,y+0.27-0.16*e,z+(far-near)/6,0.018,bone);
        cone(x,y,z,x,y+0.48,z,0.023,0.022,bark);
        bead(x,y+0.48,z,0.038,brass);
      }
      for (let j=0; j<3; j++) plume(x,2.38,far+0.14,0.43-0.07*j,0.09,s*(0.18+j*0.32),[jade,brick,gold][j]);
      cone(x,2.46,far+0.14,x,1.92,far+0.14,0.071,0,bone);
    }
  });
  const shy = (x,z) => form(({ plank, cone, spar, hoop, bead, plume }) => {
    for (const s of sides) {
      for (const y of [1.26,2.58]) hoop(s*x,y,z,0.112,0.022,gold);
      const X = (x-0.16)*s;
      spar(s*x,2.07,z,X,2.07,z+0.1,0.08,oak);
      for (let j=0; j<3; j++) plume(X,2.16,z+0.1,0.38-j*0.06,0.093,(j-1)*0.57,[leaf,jade,leaf][j]);
      bead(X,2.05,z+0.12,0.146,bark,0.183,9);
      for (const e of sides) bead(X+e*0.049,2.073,z+0.244,0.03,bone);
      cone(X,1.98,z+0.245,X,1.79,z+0.27,0.052,0,gold);
      for (let j=0; j<4; j++) {
        const u = s*(0.89+j*0.21);
        plank(u,0.85,-0.389,0.145,0.145,0.032,j%2 ? jade : gold,Math.PI/4);
        plank(u,0.85,-0.365,0.067,0.067,0.03,bark,Math.PI/4);
      }
    }
  });
  const turntable = r => form(({ cone, hoop, bead, plank }) => {
    hoop(0,0.063,0,r+0.002,0.018,brass,false,24);
    for (let j=0; j<16; j++) {
      const a = j*TAU/16, x = Math.sin(a), z = Math.cos(a);
      cone(x*(r-0.015),0.153,z*(r-0.015),x*(r+0.021),0.153,z*(r+0.021),0.05,0.039,brass);
      bead(x*(r+0.017),0.153,z*(r+0.017),0.031,j%2 ? gold : bone);
    }
    cone(0,0.25,0,0,0.34,0,0.24,0.15,bark,12);
    hoop(0,0.34,0,0.16,0.025,gold);
    for (const s of sides) plank(s*0.38,0.28,-0.09,0.15,0.04,0.36,oak,0,0.015);
  });
  // Decorations that travel with the animal share the rocking body's pivot.
  const mount = i => form(({ cone, hoop, bead, spar, plank, plume }) => {
    if (!i) {
      for (let j=-2; j<=2; j++) plume(j*0.063,1.016,0.73,0.32-Math.abs(j)*0.042,0.115,j*0.37,j%2 ? jade : brick);
      for (const s of sides) {
        spar(0,1.027,0.8,0.2*s,1.001,0.69,0.055,gold);
        for (const y of [0.117,0.202]) hoop(s*0.36,y,0.51,0.101,0.019,brass);
        for (let k=0; k<3; k++) cone(s*(0.16+k*0.039),0.9,0.7,s*(0.17+k*0.06),0.61,0.75-k*0.04,0.066,0,"#726885");
      }
      plank(0,1.038,0.834,0.092,0.092,0.04,jade,Math.PI/4);
    } else if (i===1) {
      cone(0,0.753,0.71,0,0.894,0.71,0.172,0.074,brick,10);
      hoop(0,0.761,0.71,0.162,0.022,gold);
      plank(0,0.763,0.888,0.266,0.022,0.15,brick,0,0.009);
      bead(0,0.89,0.71,0.033,gold);
      for (const s of sides) {
        spar(0,0.815,0.86,s*0.051,0.859,0.81,0.022,bone);
        cone(s*0.47,0.14,-0.34,s*0.521,0.14,-0.34,0.114,0.052,brass);
        bead(s*0.525,0.14,-0.34,0.048,jade);
        for (let j=0; j<3; j++) plume(s*0.29,0.51,-0.54,0.37-j*0.055,0.083,s*(j-1)*0.35,j===1 ? brick : gold);
      }
    } else if (i===2) {
      for (let j=-3; j<=3; j++) {
        const a = j*0.51, x = Math.sin(a), y = Math.cos(a);
        cone(x*0.25,0.86+y*0.2,0.44-y*0.115,x*0.46,0.86+y*0.411,0.44-y*0.24,0.082,0,bone);
        bead(x*0.3,0.86+y*0.25,0.48-y*0.124,0.052,j%2 ? jade : brick);
      }
      for (const s of sides) for (let k=0; k<3; k++) {
        const z = -0.33+k*0.17;
        cone(0.29*s,0.53,z,0.432*s,0.63,z,0.069,0,gold,4);
      }
    } else {
      for (let j=-2; j<=2; j++) {
        const x = j*0.075;
        cone(x*0.71,1.025,0.57,x,1.244-Math.abs(j)*0.04,0.47,0.073,0,"#bb6333");
        bead(x,1.006-0.019*Math.abs(j),0.743-0.21*Math.abs(x),0.049,j ? gold : jade,0.052);
      }
      for (const s of sides) {
        hoop(s*0.295,0.816,0.542,0.063,0.013,gold,true);
        bead(s*0.295,0.738,0.542,0.038,jade,0.063);
        for (let j=0; j<4; j++) {
          const z = 0.057-j*0.103;
          cone(s*0.32,0.602,z,s*0.39,0.36,z,0.046,0,j%2 ? jade : brick);
        }
      }
    }
  });
  const rink = ({ w,d,y }) => form(({ cone, spar, bead, plank }) => {
    for (const s of sides) {
      const x = s*(w/2+0.105), z = s*(d/2+0.047), paint = s<0 ? "#1fdbdc" : "#ff5841";
      // Recess the back rail past the goal line. The uprights frame the scoring slot.
      spar(x,y+0.06,-0.205,x,y+0.06,0.205,0.015,paint);
      for (const e of sides) {
        spar(x,y+0.06,e*0.205,s*w/2,y+0.06,e*0.205,0.015,paint);
        cone(s*w/2,y-0.022,e*0.21,s*w/2,y+0.086,e*0.21,0.023,0.018,bone);
        const u = e*(w/2-0.1);
        plank(u,y+0.03,z,0.137,0.12,0.119,brass,0,0.015);
        bead(u,y+0.107,z,0.042,e<0 ? "#1fdbdc" : "#ff5841");
      }
      for (let j=-6; j<=6; j++) {
        const u = j*0.146;
        cone(u,y-0.063,z+s*0.054,u+0.035,y-0.302-0.06*Math.cos(j*2),z+s*0.084,0.069,0,j%2 ? "#a3d9df" : "#cde8ec",4);
      }
    }
  });
  const nets = ({ pockets,pocket:r,y,W,L }) => form(({ spar, hoop, cone, plank }) => {
    for (const [x,z] of pockets) {
      hoop(x,y+0.051,z,r+0.022,0.011,brass);
      const u = x+(x ? 0.056*Math.sign(x) : 0), v = z+0.071*Math.sign(z);
      for (let j=0; j<8; j++) {
        const a = j*TAU/8;
        for (const e of sides) spar(u+r*Math.cos(a),y+0.022,v+r*Math.sin(a),u+r*0.67*Math.cos(a+e),y-0.257,v+r*0.67*Math.sin(a+e),0.009,bone);
      }
      hoop(u,y-0.257,v,r*0.68,0.013,oak);
    }
    for (const s of sides) for (const e of sides) {
      const z = s*(W/2+0.134);
      for (let j=1; j<=3; j++) {
        const x = L*j*e/8;
        plank(x,y-0.079,z,0.081,0.081,0.037,brass,Math.PI/4);
        cone(x,y-0.079,z,x,y-0.079,z+s*0.032,0.029,0.024,j===2 ? jade : gold);
      }
    }
  });
  const catcher = i => form(({ cone, bead, spar, plank, plume }) => {
    const accent = [gold,brick,jade][i];
    for (const s of sides) {
      const x = 0.508*s;
      for (const y of [1.06,1.95]) {
        cone(x,y-0.049,0.448,x,y+0.049,0.448,0.063,0.063,brass);
        bead(x,y,0.503,0.029,accent);
      }
      spar(x,1.817,0.465,x*0.65,2.025,0.465,0.041,bark);
      for (let j=-1; j<=1; j++) plume(x*0.86,2.255,0.381,0.21-0.053*Math.abs(j),0.075,j*0.55,accent);
      // A tied little parcel on either side of the prizes.
      const u = s*0.362, z = s>0 ? 0.197 : 0.279;
      plank(u,1.13,z,0.158,0.168,0.145,accent,0,0.012);
      plank(u,1.13,z,0.032,0.181,0.148,bone);
      plank(u,1.13,z,0.161,0.023,0.148,bone);
      for (const e of sides) bead(u+e*0.031,1.223,z,0.033,bone,0.021);
    }
    for (let k=-4; k<=4; k++) plank(k*0.096,1.012,0.458,0.061,0.061,0.029,k%2 ? bone : accent,Math.PI/4);
  });
  const grab = () => form(({ cone, bead, hoop }) => {
    hoop(0,0.053,0,0.072,0.013,gold);
    cone(0,0.075,0,0,0.135,0,0.05,0.021,brass);
    for (let j=0; j<3; j++) {
      const a = TAU*j/3, u = Math.sin(a), v = Math.cos(a);
      bead(u*0.121,-0.099,v*0.121,0.025,brass);
      cone(u*0.058,0.052,v*0.058,u*0.123,-0.104,v*0.123,0.011,0.009,gold);
      bead(u*0.072,0.047,v*0.072,0.014,jade);
    }
  });
  const machine = (y,z,w,l) => form(({ cone, plank, spar, bead }) => {
    for (const s of sides) {
      const x = s*(w/2+0.035);
      for (const e of sides) {
        const u = s*(w/2-0.03), v = e*(l/2-0.1);
        cone(u,0,v,u,0.132,v,0.082,0.055,brass);
        spar(u,0.26,v,u,0.655,0.39*v,0.043,oak);
      }
      for (let j=0; j<5; j++) {
        plank(x,y-0.078-j*0.118,z+0.078,0.076,0.075,0.043,brass,Math.PI/4);
        bead(x,y-0.078-j*0.118,z+0.106,0.022,j%2 ? jade : gold);
      }
      cone(x,y-0.05,z,x*1.18,y+0.17,z,0.055,0,bone);
    }
  });
  const bumper = () => form(({ cone, hoop }) => {
    hoop(0,0.016,0,0.048,0.005,brass);
    for (let j=0; j<6; j++) {
      const a = j*TAU/6;
      cone(Math.cos(a)*0.045,0.012,Math.sin(a)*0.045,Math.cos(a)*0.029,0.037,Math.sin(a)*0.029,0.008,0.004,gold,4);
    }
  });
  const darts = () => form(({ cone, bead, hoop, plume, spar }) => {
    hoop(0,0,0.018,0.369,0.012,brass,true,32);
    for (let k=0; k<20; k++) {
      const a = k*TAU/20;
      bead(Math.sin(a)*0.344,Math.cos(a)*0.344,0.022,0.013,k%5 ? gold : jade);
    }
    for (const s of sides) {
      const x = s*0.911;
      for (const y of [-0.34,0.35]) spar(x,y,-0.014,x-s*0.178,y,0.047,0.038,brass);
      for (let j=0; j<3; j++) {
        const u = x-s*(0.026+j*0.062);
        cone(u,-0.312,0.054,u,0.341,0.054,0.012,0.012,oak);
        cone(u,-0.31,0.054,u,-0.445,0.054,0.028,0,bone);
        plume(u,0.246,0.061,0.157,0.059,0,j===1 ? jade : brick);
      }
    }
  });
  const stub = color => form(({ plank }) => {
    plank(0,0,0,0.051,0.068,0.004,color);
    for (const s of sides) {
      plank(s*0.027,0,0,0.006,0.049,0.004,color);
      plank(0,s*0.022,0.002,0.034,0.003,0.001,brass);
    }
    plank(0,0,0.002,0.018,0.018,0.002,bark,Math.PI/4);
  });
  const shopLamp = () => form(({ cone, hoop }) => {
    cone(0,0.046,0,0,-0.006,0,0.034,0.064,brass);
    hoop(0,-0.053,0,0.078,0.009,oak,false,6);
    cone(0,-0.127,0,0,-0.196,0,0.034,0,bone);
  });
  const exchange = i => form(({ hoop, cone, plank, bead, spar, plume }) => {
    for (const s of sides) {
      if (i) {
        hoop(s*0.123,1.4,0.324,0.072,0.013,gold,true);
        cone(s*0.189,1.225,0.337,s*0.15,1.012,0.378,0.055,0,bone);
        for (let j=0; j<3; j++) {
          const y = 0.69-0.132*j;
          plank(s*0.138,y,0.269,0.124,0.128,0.046,j%2 ? brick : bone,-s*0.14);
          plank(s*0.138,y,0.298,0.064,0.064,0.017,brass,Math.PI/4);
        }
        hoop(s*0.4,1.57,0.27,0.066,0.016,gold);
      } else {
        for (let j=0; j<3; j++) plume(s*0.392,1.859,0.127,0.375,0.111,s*(1.21+0.386*j),[brick,jade,gold][j]);
        spar(s*0.362,0.26,0.298,s*0.362,1.264,0.298,0.085,brass);
        for (let j=0; j<4; j++) {
          const y = 0.356+0.262*j;
          cone(s*0.363,y,0.318,s*0.363,y,0.38,0.074,0.062,gold,8);
          plank(s*0.363,y,0.385,0.057,0.057,0.02,bark,Math.PI/4);
        }
        cone(s*0.31,1.719,0.326,s*0.377,1.21,0.359,0.059,0,bone);
        hoop(s*0.414,1.855,0.327,0.086,0.017,brass,true);
      }
      bead(s*0.387,i ? 1.717 : 1.895,0.321,0.05,jade);
    }
  });
  const kitchen = (x,y,z,menu) => form(({ hoop, cone, bead, plank, spar, plume }) => {
    // Stools with padded seats and a continuous foot rail.
    for (const u of [-1.3,0,1.3]) {
      cone(u,0.675,1,u,0.748,1,0.247,0.228,brick,12);
      hoop(u,0.682,1,0.242,0.014,gold);
      spar(u,0.267,1,u,0.267,0.52,0.054,brass);
    }
    cone(-1.73,0.267,0.663,1.73,0.267,0.663,0.038,0.038,oak);
    for (const s of sides) {
      for (let j=0; j<3; j++) plume(s*2.14,1.89,0.719,0.447-j*0.064,0.126,s*(1.83+j*0.39),[leaf,jade,gold][j]);
      for (let j=0; j<4; j++) {
        const v = 3.97-j*0.24;
        plank(menu+s*1.151,v,-1.405,0.115,0.115,0.048,[gold,jade,bone,brick][j],Math.PI/4);
        bead(menu+s*1.151,v,-1.361,0.036,bark);
      }
      spar(menu+s*1.17,4.48,-1.485,menu+s*0.784,4.855,-1.498,0.052,brass);
    }
    for (let k=0; k<9; k++) {
      const u = -1.8+k*0.45, v = k%2 ? 1.66 : 2.16;
      hoop(u,v+0.089,-1.3,0.089,0.009,bone);
      cone(u,v+0.197,-1.3,u,v+0.243,-1.3,0.041,0.054,brass);
      bead(u,v+0.254,-1.3,0.033,k%2 ? jade : gold);
    }
    cone(1.4,1.53,-0.1,1.4,1.784,-0.1,0.024,0.024,oak);
    plank(1.4,1.774,-0.1,0.204,0.036,0.044,bone);
    for (let k=0; k<=8; k++) {
      const a = Math.PI*k/8;
      plank(x+Math.cos(a)*0.207,y+0.066+Math.sin(a)*0.201,z+0.319,0.097,0.081,0.122,k%2 ? "#915136" : oak,a,0.009);
    }
    for (const s of sides) plank(x+s*0.209,y+0.011,z+0.316,0.103,0.08,0.143,bark);
    cone(x,y+0.46,z,x,y+0.568,z,0.087,0.123,bark,9);
    hoop(x,y+0.565,z,0.117,0.018,brass);
    for (const u of [0.28,0.4,0.52]) {
      cone(u,1.3,0.106,u,1.4,0.106,0.016,0.012,brass);
      bead(u,1.413,0.106,0.031,u===0.4 ? jade : brick,0.055);
      cone(u,1.3,0.115,u,1.259,0.123,0.017,0.023,gold);
    }
    plank(0.4,1.173,0.135,0.447,0.037,0.188,bark,0,0.016);
    for (let k=0; k<8; k++) plank(0.225+k*0.05,1.196,0.135,0.023,0.012,0.168,brass);
    for (const u of [-0.89,0.924]) {
      cone(u,1.15,0.236,u,1.245,0.236,0.069,0.128,bark,10);
      hoop(u,1.244,0.236,0.127,0.013,gold);
      for (let k=-1; k<=1; k++) {
        const t = u+k*0.062;
        spar(u,1.186,0.236,t+k*0.047,1.522,0.236,0.012,bone);
        for (let j=0; j<3; j++) bead(t+j*k*0.011,1.284+j*0.071,0.236,0.043,[brick,gold,leaf][j]);
      }
    }
  });
  const dining = () => form(({ hoop, spar, bead }) => {
    for (const y of [0.14,0.57]) hoop(0,y,0,0.249,0.021,brass);
    for (let j=0; j<12; j++) {
      const a = j*TAU/12, x = Math.cos(a), z = Math.sin(a);
      if (j%2) spar(x*0.19,0.36,z*0.19,x*0.487,0.736,z*0.487,0.058,bark);
      bead(x*0.572,0.768,z*0.572,0.025,gold);
    }
  });
  const serving = (i,y) => form(({ hoop, cone, bead, plank, spar }) => {
    const x = i ? 0.15 : 0.2, z = i ? 0.2 : -0.1;
    spar(x,y+0.09,z,x+0.048,y+0.395,z,0.011,bone);
    cone(x+0.048,y+0.341,z,x+0.048,y+0.392,z,0.134,0,i ? jade : brick,9);
    bead(x+0.048,y+0.397,z,0.018,gold);
    if (i) {
      hoop(-0.18,y+0.093,-0.05,0.111,0.012,brass);
      for (let k=0; k<9; k++) bead(-0.18+0.055*Math.cos(k*2.4),y+0.113+k*0.004,-0.05+0.058*Math.sin(k*2.4),0.027,bone);
      for (const s of sides) plank(0.128+s*0.035,y+0.02,-0.196,0.061,0.033,0.137,s<0 ? oak : gold,0,0.012);
    } else {
      cone(0.229,y,0.172,0.229,y+0.046,0.172,0.083,0.134,bone,10);
      for (let k=0; k<5; k++) bead(0.229+0.06*Math.cos(k*1.3),y+0.068,0.172+0.06*Math.sin(k*1.3),0.041,k%2 ? brick : gold);
      bead(0.229,y+0.115,0.172,0.049,leaf);
    }
  });
  const stall = () => form(({ cone, plank, bead, spar, hoop }) => {
    for (let j=-7; j<=7; j++) {
      const x = j*0.289;
      plank(x,3.138,0.306,0.282,0.176,0.073,j%2 ? oak : brick,0,0.026);
      cone(x,3.063,0.31,x,2.915,0.31,0.122,0,j%2 ? gold : bone,4);
      bead(x,3.145,0.355,0.037,brass);
    }
    for (const s of sides) {
      for (let j=0; j<3; j++) {
        const x = s*(1.86-0.202*j);
        plank(x,0.51,0.429,0.292,0.292,0.057,j%2 ? brick : bark,Math.PI/4);
        plank(x,0.51,0.47,0.121,0.121,0.049,gold,Math.PI/4);
      }
      const x = 1.2+s*0.633;
      spar(x,3.196,0.228,x,2.791,0.1,0.034,brass);
      hoop(x,2.82,0.122,0.072,0.018,gold,true);
      for (let j=0; j<3; j++) {
        plank(x,2.444-j*0.109,0.127,0.105,0.103,0.041,j%2 ? brick : bone);
        bead(x,2.444-j*0.109,0.153,0.022,bark);
      }
    }
  });
  const cabinetShelf = pitch => form(({ plank, cone, bead, spar }) => {
    for (let j=-3; j<=3; j++) {
      const x = pitch*j;
      plank(x,0.356,-0.111,0.03,0.676,0.053,oak);
      cone(x,0.653,-0.111,x,0.759,-0.111,0.052,0,gold);
      bead(x,-0.038,0.141,0.044,brass,0.073);
    }
    for (const s of sides) {
      spar(s*0.871,0.867,-0.134,s*1.431,0.674,-0.137,0.049,brass);
      for (let j=0; j<3; j++) plank(s*(0.984+j*0.129),0.872,-0.101,0.114,0.114,0.045,j%2 ? jade : gold,Math.PI/4);
    }
  });
  const souvenir = id => form(({ hoop, bead, cone, plank, spar, plume }) => {
    if (id==="banana-plush") {
      // Sewn face on the fat middle of the banana.
      for (const s of sides) {
        bead(-0.025+s*0.045,0.078+s*0.016,0.062,0.015,coal,0.019);
        bead(-0.028+s*0.045,0.084+s*0.016,0.075,0.005,bone);
        spar(-0.024,0.033,0.064,-0.024+s*0.025,0.048,0.066,0.007,bark);
      }
      for (let j=0; j<4; j++) plank(0.066+j*0.027,0.119+j*0.022,0.055,0.007,0.027,0.004,bark,-0.45);
      for (const s of sides) plume(0.19,0.325,0,0.123,0.066,s*0.81,leaf);
    } else if (id==="coconut-cup") {
      hoop(0,0.172,0,0.113,0.012,jade);
      hoop(0.125,0.124,0,0.066,0.016,oak,true);
      cone(-0.053,0.334,0,-0.053,0.414,0,0.122,0,brick,8);
      spar(-0.053,0.414,0,0,0.18,0,0.009,brass);
      bead(-0.053,0.417,0,0.016,bone);
      for (const s of sides) bead(0.04*s,0.114,0.111,0.019,bone);
    } else if (id==="bone-kazoo") {
      cone(-0.094,0,0,0.095,0,0,0.034,0.034,jade,9);
      cone(0,0,0,0,0.088,0,0.051,0.069,brass,10);
      hoop(0,0.088,0,0.067,0.012,gold);
      for (const s of sides) {
        cone(s*0.095,0,0,s*0.117,0,0,0.047,0.047,oak);
        for (const x of [0.034,0.069]) bead(s*x,0.001,0.033,0.01,coal);
      }
    } else if (id==="gold-sticker") {
      hoop(0,0.122,0.017,0.103,0.009,gold,true,16);
      for (let j=0; j<12; j++) {
        const a = j*TAU/12;
        bead(Math.cos(a)*0.084,0.122+Math.sin(a)*0.084,0.02,0.013,j%2 ? jade : brick);
      }
      for (const s of sides) plume(s*0.057,0.219,-0.018,0.122,0.046,s*0.875,jade);
    } else if (id==="gorilla-plush") {
      for (const s of sides) {
        hoop(s*0.144,0.033,0.073,0.047,0.012,brass);
        cone(s*0.108,0.109,0.067,s*0.186,0.185,0.113,0.052,0,bone);
        spar(s*0.084,0.064,0.133,0,-0.015,0.166,0.017,gold);
      }
      plank(0,-0.016,0.17,0.048,0.048,0.017,jade,Math.PI/4);
      for (let k=-1; k<=1; k++) plume(k*0.037,0.17,0.109,0.125,0.055,k*0.32,k ? brick : gold);
    } else {
      for (let k=-3; k<=3; k++) plume(k*0.022,0.282,0.037,0.201-0.021*Math.abs(k),0.064,k*0.305,k%2 ? jade : brick);
      for (const s of sides) {
        for (let j=0; j<3; j++) bead(s*0.142,0.235-0.036*j,0.023,0.021,j%2 ? bone : gold);
        cone(s*0.142,0.143,0.023,s*0.162,0.075,0.023,0.024,0,jade);
      }
    }
  });
  const headwear = i => form(({ hoop, bead, plank, spar, plume }) => {
    if (i===0) {
      for (let j=-3; j<=3; j++) {
        const a = j*0.455;
        spar(0.292*Math.sin(a),0.798,0.06+0.292*Math.cos(a),0.306*Math.sin(a),1.226,0.06+0.306*Math.cos(a),0.024,brass);
        bead(0.312*Math.sin(a),1.236,0.06+0.312*Math.cos(a),0.036,bone);
      }
      plank(0,1.02,0.376,0.182,0.182,0.044,gold,Math.PI/4);
      plank(0,1.02,0.408,0.115,0.115,0.038,jade,Math.PI/4);
      for (const s of sides) plume(s*0.105,1.004,0.369,0.185,0.06,s*0.94,bone);
    } else if (i===3) {
      for (const s of sides) {
        spar(s*0.296,0.654,0.377,0,0.826,0.377,0.023,oak);
        plank(s*0.1,0.73,0.391,0.04,0.138,0.009,brick,s*0.57);
      }
      bead(0,0.79,0.395,0.061,gold,0.079);
      for (let j=-2; j<=2; j++) plank(j*0.075,0.914,0.06,0.055,0.049,0.583,bone,0,0.011);
    } else for (const s of sides) {
      if (i===1) {
        for (let j=-1; j<=1; j++) plume(s*0.288,0.685,0.233,0.202-j*0.031,0.079,s*(0.563+j*0.462),j ? gold : jade);
        spar(0,0.904,0.013,s*0.258,0.776,0.26,0.028,gold);
      } else {
        for (let j=0; j<4; j++) bead(s*0.103+0.079*Math.cos(j*Math.PI/2),0.745+0.079*Math.sin(j*Math.PI/2),0.427,0.014,gold);
        hoop(s*0.103,0.745,0.426,0.059,0.009,jade,true);
        spar(s*0.29,0.733,0.284,s*0.37,0.936,0.148,0.046,brass);
        bead(s*0.371,0.94,0.147,0.054,bone);
      }
    }
  });
  const uniform = i => form(({ bead, hoop, spar, plank, cone }) => {
    if (i===1) {
      hoop(0.103,0.761,0.406,0.049,0.012,brass,true);
      cone(0.13,0.755,0.412,0.219,0.811,0.433,0.035,0.021,bone);
      plank(0.105,0.784,0.431,0.032,0.015,0.017,coal);
      for (let j=-1; j<=1; j++) {
        const x = j*0.235;
        plank(x,0.051,0.475,0.178,0.068,0.029,oak);
        bead(x,0.028,0.493,0.029,gold);
      }
    } else if (i===2) {
      for (let j=-2; j<=2; j++) bead(j*0.1,0.261,0.401,0.023,brass);
      hoop(0.353,0.225,0.405,0.069,0.018,brass);
      for (const s of sides) plank(-0.197+s*0.052,0.114,0.469,0.022,0.169,0.026,gold);
    } else for (const s of sides) {
      spar(s*0.36,0.867,0.367,s*0.18,0.626,0.381,0.033,i===3 ? brick : gold);
      bead(s*0.184,0.626,0.383,0.029,brass);
      if (!i) for (let j=0; j<3; j++) cone(s*(0.391+j*0.069),1.143,0.219,s*(0.408+j*0.084),0.925,0.252,0.042,0,bone);
    }
  });
  const horn = () => form(({ bead, hoop, spar }) => {
    for (let j=0; j<10; j++) {
      const a = j*TAU/10, x = Math.cos(a), z = Math.sin(a);
      spar(x*0.099,0.31,z*0.099,x*0.216,0.54,z*0.216,0.018,brass);
      bead(x*0.218,0.56,z*0.218,0.024,j%2 ? gold : jade);
    }
    hoop(0,0.513,0,0.192,0.02,brick);
    hoop(0.113,0.204,0,0.079,0.024,oak,true);
  });
  const spanner = () => form(({ hoop, bead, plank }) => {
    for (let j=0; j<4; j++) hoop(0,0.09+j*0.039,0,0.036,0.01,brick);
    for (const s of sides) {
      bead(0,0.362,s*0.035,0.036,brass);
      for (let j=0; j<3; j++) plank(s*0.043,0.414+j*0.021,0,0.018,0.013,0.059,coal);
    }
  });
  const tray = cups => form(({ cone, bead, spar, hoop }) => {
    for (const [x,z] of cups) {
      spar(x,0.13,z,x-0.055,0.336,z,0.009,bone);
      cone(x-0.055,0.284,z,x-0.055,0.34,z,0.099,0,x<0 ? brick : jade,8);
      bead(x+0.035,0.173,z+0.075,0.037,gold);
    }
    for (const s of sides) hoop(s*0.419,0.042,0,0.069,0.018,brass);
  });
  const spool = () => form(({ cone, bead, plank }) => {
    for (const s of sides) {
      cone(s*0.07,0.03,0.1,s*0.092,0.03,0.1,0.103,0.103,brass,10);
      cone(s*0.092,0.03,0.1,s*0.101,0.03,0.1,0.057,0.042,jade);
      bead(s*0.105,0.03,0.1,0.024,coal);
      for (let k=0; k<4; k++) plank(0.06*s,-0.02-k*0.09,0.192,0.018,0.026,0.007,bark);
    }
  });
  const brush = () => form(({ hoop, cone, plume }) => {
    for (let j=0; j<7; j++) plume(0,0.638,0,0.362-0.018*Math.abs(j-3),0.074,(j-3)*0.236,j%2 ? jade : gold);
    for (let j=0; j<4; j++) hoop(0,0.448+0.032*j,0,0.026,0.008,oak);
    cone(0,0.54,0,0,0.667,0,0.028,0.075,brass);
  });
  const driver = () => form(({ hoop, cone, spar }) => {
    for (let j=0; j<8; j++) {
      const a = j*TAU/8, x = 0.041*Math.sin(a), y = 0.041*Math.cos(a);
      spar(x,y,0.284,x,y,0.411,0.012,j%2 ? bark : gold);
    }
    cone(0,0,0.19,0,0,0.266,0.018,0.048,brass);
    hoop(0,0,0.446,0.032,0.009,jade,true);
  });
  const raid = () => form(({ plank, bead, spar, cone, hoop, plume }) => {
    for (const s of sides) {
      const x = s*0.765;
      for (const y of [0.186,1.233,2.136]) {
        plank(x,y,0,0.275,0.172,0.302,bark,0,0.032);
        plank(x,y,0.165,0.131,0.126,0.046,brass,Math.PI/4);
        bead(x,y,0.198,0.045,gold);
      }
      cone(s*0.912,1.23,0.094,s*0.914,2.664,0.094,0.036,0.025,oak);
      cone(s*0.914,2.63,0.094,s*0.914,2.995,0.094,0.102,0,bone,4);
      for (let j=0; j<3; j++) plume(s*0.902,1.584,0.148,0.398-j*0.055,0.112,s*(1.17+j*0.403),[brick,gold,jade][j]);
      spar(x,1.25,0.148,s*0.91,1.27,0.112,0.051,brass);
      spar(x,2.14,0.148,s*0.91,2.14,0.112,0.051,brass);
      spar(x,0.206,0.141,s*0.092,0.405,0.137,0.075,oak);
      cone(s*0.48,2.32,0.151,s*0.281,2.37,0.18,0.092,0.05,bone);
      cone(s*0.281,2.37,0.18,s*0.181,2.609,0.18,0.052,0,bone);
      hoop(s*0.52,1.17,0.187,0.071,0.017,brass,true);
      bead(s*0.52,1.246,0.168,0.034,oak);
      for (let j=0; j<3; j++) cone(s*(0.347+j*0.089),1.43,0.185,s*(0.347+j*0.089),1.306+0.024*j,0.193,0.04,0,bone);
    }
  });
  const blockArch = () => form(({ plank, spar, bead }) => {
    for (let j=-5; j<=5; j++) {
      const h = j%2 ? 0.212 : 0.339;
      plank(j*0.321,3.833-h*0.5,0,0.297,h,0.295,j%2 ? brass : bark,0,0.024);
      plank(j*0.321,3.797-h*0.5,0,0.117,0.117,0.327,j%2 ? gold : jade,Math.PI/4);
    }
    for (const s of sides) {
      spar(s*1.8,2.713,0,s*0.989,3.731,0,0.144,oak);
      for (let j=0; j<4; j++) {
        const y = 0.281+j*0.941;
        plank(s*1.8,y,0,0.382,0.208,0.373,brass,0,0.03);
        for (const e of sides) bead(s*1.8,y,e*0.183,0.074,j%2 ? jade : gold);
      }
    }
  });
  const relief = (i,haunted) => form(({ plank, spar, bead, cone, hoop, panel }) => {
    const x = haunted ? 1.916 : 0.842, y = haunted ? 0.956 : 0.562;
    for (const s of sides) {
      if (haunted) {
        plank(0,s*y,0.052,2*x,0.103,0.102,coal);
        plank(s*x,0,0.054,0.104,2*y,0.107,coal);
      }
      for (const e of sides) {
        spar(s*x,e*(y-0.234),0.066,s*(x-0.221),e*y,0.066,0.046,haunted ? "#9488b4" : brass);
        plank(s*x,e*y,0.08,0.151,0.151,0.087,haunted ? "#574a7a" : bark,Math.PI/4);
        bead(s*x,e*y,0.131,0.042,haunted ? "#6deab0" : gold);
      }
      if (haunted) for (let j=0; j<5; j++) {
        const u = s*(x-0.12-j*0.158);
        cone(u,y,0.096,u,y-0.32+j*0.049,0.132,0.058,0,bone);
      }
    }
    if (haunted) {
      for (const s of sides) panel([[0,y],[s*0.294,y+0.207],[s*0.223,y+0.018],[s*0.293,y-0.094],[0,y-0.027]],0.114,0.089,coal);
      bead(0,y,0.146,0.105,coal,0.144);
      for (const s of sides) bead(0.041*s,y,0.243,0.019,i%2 ? jade : brick);
    } else if (!i) {
      hoop(0,y,0.117,0.138,0.019,gold,true);
      plank(0,y,0.126,0.096,0.096,0.052,gold,Math.PI/4);
    } else if (i===1) {
      for (let k=-1; k<=1; k++) {
        plank(k*0.199,y,0.08,0.179,0.174,0.089,oak);
        cone(k*0.199,y+0.076,0.08,k*0.199,y+0.213,0.08,0.156,0,brick,4);
      }
    } else if (i===2) {
      for (let k=-1; k<=1; k++) {
        plank(k*0.158,y,0.086,0.043,0.157,0.052,bark);
        bead(k*0.158,y+0.105,0.09,0.111,k ? leaf : jade,0.165);
      }
    } else {
      bead(0,y,0.097,0.128,bone,0.151);
      for (const s of sides) bead(s*0.049,y,0.211,0.026,coal,0.042);
    }
  });
  const displayRack = rows => form(({ cone, spar, plank, bead }) => {
    for (const s of sides) {
      plank(s*1.222,1.402,0.045,0.131,2.631,0.186,brass,0,0.026);
      for (const y of rows) {
        const x = 0.42*s;
        spar(x,y-0.271,0.032,x,y-0.121,0.185,0.036,oak);
        cone(x,y-0.12,0.205,x,y+0.015,0.21,0.026,0.016,bone);
        plank(s*1.218,y,0.139,0.161,0.161,0.047,bark,Math.PI/4);
        bead(s*1.218,y,0.181,0.048,jade);
        spar(s*1.194,y-0.259,0.062,s*0.644,y-0.259,0.063,0.042,brass);
      }
    }
  });
  const skullMount = () => form(({ cone, plank, bead, hoop }) => {
    for (const s of sides) {
      cone(s*0.079,0.247,0.069,s*0.281,0.379,0.089,0.074,0.044,bone);
      cone(s*0.281,0.379,0.089,s*0.352,0.592,0.126,0.045,0,bone);
      hoop(s*0.174,0.063,0.037,0.103,0.019,brass,true);
      bead(s*0.177,-0.038,0.037,0.039,jade,0.087);
    }
    for (let k=0; k<4; k++) {
      const y = -0.206-k*0.276;
      plank(0,y,-0.033,0.225,0.225,0.107,coal,Math.PI/4);
      plank(0,y,0.03,0.125,0.125,0.045,k%2 ? jade : bone,Math.PI/4);
    }
  });
  const squash = r => form(({ cone, spar, plume }) => {
    for (let k=0; k<8; k++) {
      const a = TAU*k/8, x = Math.cos(a), z = Math.sin(a);
      cone(0,0.18*r,0,x*r*1.4,0.07*r,z*r*1.4,0.36*r,0,leaf,4);
    }
    for (const s of sides) {
      spar(0,r*1.074,0,s*r*0.35,1.226*r,0,0.098*r,bark);
      plume(s*r*0.348,r*1.19,0,r*0.661,r*0.351,s*1.903,leaf);
    }
  });
  const bat = () => form(({ cone, spar }) => {
    for (const s of sides) {
      cone(s*0.025,-0.18,0.046,s*0.014,-0.232,0.055,0.012,0,bone);
      spar(s*0.013,-0.167,0.033,s*0.088,-0.135,0.01,0.016,"#764670");
      spar(s*0.088,-0.135,0.01,s*0.041,-0.02,0.01,0.011,"#764670");
    }
  });
  const slate = "#565774", moon = "#aba8c6", dusk = "#30243e";
  const fortress = (w,h) => form(({ plank, bead, cone, spar }) => {
    for (const s of sides) {
      const x = s*(w/2-0.133);
      for (let j=0; j<4; j++) {
        const y = 0.473+j*1.107;
        plank(x,y,0.125,0.374,0.312,0.26,slate,0,0.033);
        plank(x,y,0.276,0.191,0.191,0.077,moon,Math.PI/4);
        bead(x,y,0.321,0.065,dusk);
      }
      spar(x,h-0.017,0.117,0,h+0.392,0.129,0.166,slate);
      for (let j=0; j<4; j++) cone(s*(1.679-j*0.331),h,0.071,s*(1.679-j*0.331),h-0.644+j*0.134,0.197,0.162,0,moon,4);
    }
    bead(0,h+0.136,0.196,0.31,slate,0.356);
    for (const s of sides) bead(s*0.121,h+0.139,0.451,0.071,jade);
  });
  // Built in the gargoyle's unpitched coordinate frame. Keep the laser origins and chest clear.
  const sentry = () => form(({ cone, spar, panel, bead, hoop }) => {
    for (const s of sides) {
      const x = s*0.201;
      panel([[x,0.43],[s*0.418,0.892],[s*0.815,1.171],[s*0.729,0.775],[s*0.503,0.644],[s*0.472,0.412]],0.053,0.065,dusk);
      spar(x,0.423,0.108,s*0.418,0.892,0.108,0.061,slate);
      for (const [u,v] of [[0.815,1.171],[0.729,0.775],[0.503,0.644],[0.472,0.412]]) {
        cone(s*0.418,0.892,0.103,s*u,v,0.101,0.034,0.014,slate);
      }
      cone(s*0.411,0.881,0.117,s*0.483,1.069,0.139,0.055,0,moon);
      cone(s*0.099,0.813,0.508,s*0.235,0.978,0.523,0.065,0.041,slate);
      cone(s*0.235,0.978,0.523,s*0.23,1.155,0.49,0.041,0,moon);
      bead(x,0.466,0.271,0.118,slate,0.081);
      cone(x,0.527,0.295,s*0.286,0.664,0.293,0.044,0,moon);
      hoop(s*0.181,0.133,0.393,0.082,0.014,brass);
      for (let k=0; k<3; k++) cone(x,0.729,0.509,x+s*(0.023+k*0.049),0.487+k*0.056,0.591,0.041,0,slate);
    }
  });
  const seal = w => form(({ cone, spar, plank, bead }) => {
    for (const s of sides) {
      const x = s*(w/2-0.294);
      spar(x,-2.521,0.158,x,1.837,0.158,0.132,slate);
      for (const y of [-2.162,1.425]) {
        plank(x,y,0.164,0.385,0.385,0.201,slate,Math.PI/4);
        bead(x,y,0.279,0.106,jade);
      }
      cone(x,1.801,0.158,x,2.31,0.158,0.166,0,moon,4);
      spar(x,-2.173,0.158,0,-2.326,0.158,0.079,slate);
    }
  });
  const obelisk = () => form(({ cone, bead, hoop, plank, spar }) => {
    hoop(0,0.129,0,1.051,0.082,slate,false,16);
    cone(0,0.009,0,0,0.183,0,1.134,0.996,dusk,12);
    for (const s of sides) {
      const x = 0.831*s;
      spar(x,0.098,0,x,4.173,0,0.128,brass);
      for (let j=0; j<4; j++) {
        const y = 0.677+j*1.057;
        spar(x,y,0,s*0.397,y,0,0.079,slate);
        plank(x,y,0.046,0.303,0.303,0.153,slate,Math.PI/4);
        plank(x,y,0.146,0.166,0.166,0.064,j%2 ? jade : gold,Math.PI/4);
        cone(x,y,0,s*1.206,y+0.359,0,0.11,0,moon);
      }
      bead(x,4.178,0,0.178,gold);
      cone(x,4.27,0,x,4.929,0,0.167,0,bone,4);
    }
  });
  const altar = r => form(({ spar, hoop, bead, cone }) => {
    for (const rad of [r-0.316,r+0.284]) hoop(0,0.027,0,rad,0.021,moon,false,48);
    for (let j=0; j<18; j++) {
      const a = TAU*j/18, x = Math.cos(a), z = Math.sin(a);
      const u = r*x, v = r*z;
      if (j%2) {
        cone(u,0.003,v,u,0.043,v,0.129,0.174,brass,8);
        hoop(u,0.049,v,0.123,0.012,gold);
        for (const s of sides) bead(u+s*0.076*z,0.048,v-s*0.076*x,0.033,bone,0.019);
      } else {
        for (const s of sides) {
          spar(u-0.347*x,0.039,v-0.347*z,u+0.145*s*z,0.039,v-0.145*s*x,0.037,moon);
          spar(u+0.305*x,0.039,v+0.305*z,u+0.145*s*z,0.039,v-0.145*s*x,0.037,moon);
        }
        bead(u,0.041,v,0.091,jade,0.041);
      }
      spar(0.364*x,0.033,0.364*z,1.525*x,0.033,1.525*z,0.028,j%2 ? slate : moon);
    }
    hoop(0,0.032,0,0.351,0.034,brass,false,18);
    for (let j=0; j<9; j++) {
      const a = TAU*j/9, b = a+TAU*4/9;
      spar(Math.cos(a)*1.522,0.034,Math.sin(a)*1.522,Math.cos(b)*1.522,0.034,Math.sin(b)*1.522,0.023,brass);
    }
  });
  const tracks = () => form(({ bead, spar }) => {
    for (const s of sides) {
      const x = s*0.158, z = -0.126+s*0.142;
      for (let j=0; j<4; j++) spar(x-0.126,0.013,z-j*0.052,x+0.097,0.013,z-j*0.052+s*0.041,0.012,bark);
      for (let j=0; j<5; j++) bead(x+0.132+j*0.041,0.012,z-0.048-j%2*0.107,0.037-j*0.004,oak,0.02,4);
    }
  });
  const placard = (x,y,poster) => form(({ plank, bead, cone, spar, hoop }) => {
    for (const s of sides) {
      if (poster) {
        for (let j=-2; j<=2; j++) {
          const h = y*j*0.333;
          spar(s*x,h+0.041,0.003,s*(x-0.088),h-0.038,0.031,0.013,bone);
          bead(s*(x-0.088),h-0.038,0.029,0.017,brass);
        }
        hoop(s*x*0.67,y+0.04,0.036,0.068,0.013,brass,true);
      } else {
        for (let j=0; j<3; j++) {
          const u = x+0.024+j*0.148;
          spar(s*u,-0.171,0.031,s*(u+0.14),0,0.031,0.062,j===1 ? gold : oak);
          spar(s*u,0.171,0.031,s*(u+0.14),0,0.031,0.062,j===1 ? gold : oak);
        }
        plank(s*(x+0.201),0,0,0.497,0.066,0.059,bark);
        cone(s*(x+0.354),0,0,s*(x+0.608),0,0,0.111,0,bone,4);
      }
    }
  });
  const badge = (x,y,big) => form(({ cone, plank, plume, bead }) => {
    for (const s of sides) {
      if (big) {
        for (let j=0; j<5; j++) plume(s*x*0.914,0,0.189,1.308-j*0.061,0.288,s*(0.635+j*0.356),[jade,brick,gold,brick,jade][j]);
        cone(s*x*0.913,-0.151,0.324,s*x*0.886,-0.852,0.429,0.159,0,bone);
      } else {
        for (let j=-1; j<=1; j++) plank(s*(x-0.121),j*0.082,0.034,0.123,0.057,0.087,bark,-s*j*0.51);
        bead(s*(x-0.171),0,0.082,0.049,gold);
      }
      plank(s*x,0,-0.052,0.141,y*2,0.155,brass);
      for (let j=-2; j<=2; j++) bead(s*x,j*y*0.302,0.041,0.037,bone);
    }
  });
  const winners = (x,y) => form(({ cone, plank, hoop, bead }) => {
    plank(0,y+0.042,0.033,0.483,0.128,0.231,bark,0,0.031);
    cone(0,y+0.071,0.04,0,y+0.281,0.04,0.147,0.068,brass);
    cone(0,y+0.257,0.04,0,y+0.573,0.04,0.101,0.267,gold,12);
    hoop(0,y+0.572,0.04,0.258,0.026,bone);
    for (const s of sides) {
      hoop(s*0.237,y+0.413,0.04,0.113,0.025,brass,true);
      for (let j=-2; j<=2; j++) bead(s*x,j*y*0.316,0.062,0.056,gold);
    }
  });
  const compass = y => form(({ plank, hoop, cone, bead }) => {
    hoop(0,y,0.041,0.204,0.025,brass,true,16);
    for (let j=0; j<8; j++) {
      const a = TAU*j/8;
      cone(0,y,0.061,Math.sin(a)*(j%2 ? 0.143 : 0.256),y+Math.cos(a)*(j%2 ? 0.143 : 0.256),0.061,0.049,0,j%2 ? jade : bone,4);
    }
    plank(0,y,0.118,0.086,0.086,0.039,brick,Math.PI/4);
    for (const s of sides) bead(s*0.24,y,0.052,0.035,gold);
  });
  const sockets = (w,h) => form(({ plank, cone }) => {
    for (const s of sides) for (const e of sides) {
      const x = s*(w/2-0.067), y = e*(h/2-0.061);
      cone(x,y,0.028,x,y,0.084,0.043,0.031,brass,6);
      plank(x,y,0.085,0.038,0.007,0.008,coal,s*e*0.72);
    }
  });
  BL.arcadeHallArt = {
    flooring, tracks, stores, vessel, growth, frieze, trim, fossil, lamps, crown,
    placard, badge, winners, compass, sockets,
    lane, cupRim, basket, shy, turntable, mount, rink, nets, catcher, grab, machine, bumper, darts, stub,
    shopLamp, exchange, kitchen, dining, serving, stall, cabinetShelf, souvenir,
    headwear, uniform, horn, spanner, tray, spool, brush, driver,
    raid, blockArch, relief, displayRack, skullMount, squash, bat, fortress, sentry, seal, altar, obelisk
  };
})();
