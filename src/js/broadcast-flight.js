// One level lens in world metres. Scene owners supply the public swept-volume test.
// Never use this test or this projection to replace the host's ordinary My View.
(() => {
  "use strict";
  const BL = window.BL, TIMEOUT = 3, FADE = .18;
  const clamp = (x, k) => Math.max(-k, Math.min(k, x));
  const angle = x => Math.atan2(Math.sin(x), Math.cos(x));
  const distance = (a, b) => Math.hypot(a.x-b.x, a.y-b.y, a.z-b.z);
  const lens = () => Object.assign(BL.scene.createCamera({near:.035}), { yaw:0, pitch:0 });
  const read = (out, camera) => {
    const p = camera.position, t = camera.target;
    Object.assign(out.position, p);
    out.yaw = Math.atan2(t.x-p.x, p.z-t.z);
    out.pitch = Math.atan2(t.y-p.y, Math.hypot(t.x-p.x, t.z-p.z));
    out.fov = camera.fov;
    out.far = camera.far;
    return aim(out);
  };
  function aim(c) {
    const p = c.position, t = c.target, k = Math.cos(c.pitch);
    t.x = p.x + Math.sin(c.yaw)*k;
    t.z = p.z - Math.cos(c.yaw)*k;
    t.y = p.y + Math.sin(c.pitch);
    return c;
  }
  const create = () => {
    const camera = lens(), p = camera.position, goal = lens(), next = {x:0,y:0,z:0};
    let vx, vy, vz, pan, tilt, zoom, time, fade;
    const reset = () => { vx = vy = vz = pan = tilt = zoom = time = fade = 0; };
    reset();
    const valid = clear => clear(p,p);
    const move = (dt, clear, x, y, z, speed, acceleration) => {
      const k = Math.min(1, speed/(Math.hypot(x,y,z) || 1));
      x = x*k-vx; y = y*k-vy; z = z*k-vz;
      const a = Math.min(1, acceleration*dt/(Math.hypot(x,y,z) || 1));
      vx += a*x; vy += a*y; vz += a*z;
      next.x = p.x+dt*vx; next.y = p.y+dt*vy; next.z = p.z+dt*vz;
      if (!clear(p,next)) { vx = vy = vz = 0; return false; }
      Object.assign(p,next);
      return true;
    };
    const turn = (dt, x, y, z) => {
      pan += clamp(clamp(x,1.8)-pan, 9*dt);
      tilt += clamp(clamp(y,1.4)-tilt, 8*dt);
      zoom += clamp(clamp(z,.85)-zoom, 5*dt);
      camera.yaw = angle(camera.yaw + dt*pan);
      camera.pitch = clamp(camera.pitch + dt*tilt, 1.54);
      camera.fov = Math.min(1.55, Math.max(.28, camera.fov + dt*zoom));
      aim(camera);
    };
    // Six normalized actions, also used by the two sticks on the remote.
    const fly = (dt, clear, actions) => {
      const s = Math.sin(camera.yaw), c = Math.cos(camera.yaw);
      const ok = move(dt,clear, 9*(actions[0]*c+actions[1]*s), 9*actions[2], 9*(actions[0]*s-actions[1]*c), 9, 24);
      turn(dt,actions[3]*1.8,actions[4]*1.4,-actions[5]*.85);
      return ok;
    };
    // Chase a fresh target every step. Brake in proportion to the remaining
    // distance. A blocked path or an abrupt reversal can finish under black
    // only while BOTH ends remain authorised by the caller.
    const follow = (dt, clear, view) => {
      time += dt;
      read(goal,view);
      const q = goal.position, dx = q.x-p.x, dy = q.y-p.y, dz = q.z-p.z;
      const yaw = angle(goal.yaw-camera.yaw), pitch = goal.pitch-camera.pitch, fov = goal.fov-camera.fov;
      if (!fade && time < TIMEOUT && !view.orthoMix && clear(q,q) &&
          dx*vx+dy*vy+dz*vz >= -.01 && move(dt,clear,dx*3,dy*3,dz*3,15,48)) {
        turn(dt,yaw*4,pitch*4,fov*4);
        if (distance(p,q) < .018 && Math.max(Math.abs(yaw),Math.abs(pitch),Math.abs(fov)) < .004) return true;
      } else fade = Math.min(1,fade+dt/FADE);
      return fade === 1;
    };
    return { camera, reset, valid, fly, follow, get fade() { return fade; } };
  };
  BL.broadcastFlight = { create, read, aim, lens, distance, FADE };
})();
