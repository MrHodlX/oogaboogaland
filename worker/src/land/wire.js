// Shared by the chamber and the room. Feet, yaw, gear, OBL's visualState
// and, only when driving a companion, the five values from petControl.
const landVisualLow = [-157,-157,-314,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,-50,-100,0,-157,0];
const landVisualHigh = [157,157,314,16383,240,1200,560,440,320,1240,100,750,1300,280,2000,31,31,2628,50,100,1,157,100];
const landByte = (n, max) => Number.isInteger(n) && n >= 0 && n <= max;
// The first byte is a server-assigned slot. One packet carries 40 ms of 16 kHz mono.
export const landSeats = 8, landVoiceBytes = 641, landVoiceRange = 12;
export function landInEarshot(a, b, now, radius) {
  if (!a?.feet || !b?.feet || now - a.at > 3000 || now - b.at > 3000) return false;
  const x = a.feet[0] - b.feet[0], y = a.feet[1] - b.feet[1], z = a.feet[2] - b.feet[2];
  return x*x + y*y + z*z < radius*radius;
}
// A release assigns meanings to numeric slots. No arbitrary payload, target,
// player identity or writable world snapshot crosses from the frame.
export function validLandAction(a) {
  if (!a || !landByte(a.key,15)) return false;
  return a.action === "pulse" ? landByte(a.value,100) && Object.keys(a).length === 3 :
    a.action === "activate" && Object.keys(a).length === 2;
}
export function landCoordinates(x, y, z, yaw) {
  return Number.isFinite(x) && Math.abs(x) <= 10000 && Number.isFinite(y) && Math.abs(y) <= 10000 &&
    Number.isFinite(z) && Math.abs(z) <= 10000 && Number.isFinite(yaw) && Math.abs(yaw) <= 3.142;
}
function landPosition(a, offset) {
  return landCoordinates(a[offset], a[offset+1], a[offset+2], a[offset+3]);
}
export function validLandPose(a) {
  if (!Array.isArray(a) || (a.length !== 31 && a.length !== 36) || !landPosition(a, 0) ||
      !landByte(a[4],7) || !landByte(a[5],255) || !landByte(a[6],255) || !landByte(a[7],100)) return false;
  for (let i = 0; i < landVisualHigh.length; i++) {
    const n = a[i+8];
    if (!Number.isInteger(n) || n < landVisualLow[i] || n > landVisualHigh[i]) return false;
  }
  return a.length === 31 || (landPosition(a,31) && Number.isFinite(a[35]) && Math.abs(a[35]) <= 3.142);
}
