// rule: the lens can leave the host far behind, respects the scene boundary and never chases forever.
import assert from "node:assert/strict";
globalThis.window = globalThis;
await import("../src/js/math.js");
await import("../src/js/scene.js");
await import("../src/js/broadcast-flight.js");
const F = BL.broadcastFlight, clear = (a,b) => b.y <= 90;
for (const hz of [20,30,60,120]) {
  const flight = F.create(), p = flight.camera.position, dt = 1/hz;
  Object.assign(p,{x:0,y:0,z:0});
  for (let i=0;i<hz*10;i++) {
    assert(flight.fly(dt,clear,[0,0,1,0,0,0]));
    assert(flight.valid(clear));
  }
  assert(p.y > 55);
  let blocked = false;
  for (let i=0;i<hz && !blocked;i++) blocked = !flight.fly(dt,clear,[0,0,1,0,0,0]);
  assert(blocked && p.y <= 90 && flight.valid(clear));
  const top = p.y;
  assert(!flight.valid(() => false));
  flight.fly(dt,clear,[1,0,-1,1,1,1]);
  assert(p.x > 0 && flight.camera.pitch > 0 && flight.camera.yaw > 0);
  for (let i=0;i<hz;i++) flight.fly(dt,clear,[0,0,-1,0,0,0]);
  assert(p.y < top-3);
  const view = F.lens();
  flight.reset();
  let done = false;
  for (let i=0;i<4*hz && !done;i++) {
    view.position.x = Math.sin(i*dt)*3;
    done = flight.follow(dt,clear,view);
  }
  assert(done && flight.fade === 1);
  flight.reset();
  const start = {...p};
  for (let i=0;i<hz;i++) flight.follow(dt,(a,b) => a === b,view);
  assert.deepEqual(p,start);
  assert.equal(flight.fade,1);
  flight.reset();
  F.read(flight.camera,view);
  p.z += 4;
  for (let i=0;i<3*hz;i++) {
    if (flight.follow(dt,clear,view)) break;
    assert(p.z >= view.position.z);
  }
  assert(flight.fade === 0 && F.distance(p,view.position) < .02);
}
