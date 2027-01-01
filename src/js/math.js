(() => {
  "use strict";
  const scope = typeof window === "undefined" ? globalThis : window;
  const BL = scope.BL = scope.BL || {};
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const damp = (current, target, rate, dt) => lerp(current, target, 1 - Math.exp(-rate * dt));
  const angleDelta = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  const ease = {
    linear: (t) => t,
    inQuad: (t) => t * t,
    outQuad: (t) => 1 - (1 - t) * (1 - t),
    inOutQuad: (t) => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2,
    outBack: (t) => 1 + 2.7 * Math.pow(t - 1, 3) + 1.7 * Math.pow(t - 1, 2),
    outBounce: (t) => {
      if (t < 0.75) {
        const k = t / 0.75;
        return k * k;
      }
      return 1 - Math.sin((t - 0.75) / 0.25 * Math.PI) * 0.05;
    }
  };
  const fnv1a = (text) => {
    let hash = 2166136261;
    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  };
  const mulberry32 = (seed) => () => {
    seed = seed + 1831565813 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
  const RANDOM_BUF = new Uint32Array(1);
  const randomInt = (n) => {
    crypto.getRandomValues(RANDOM_BUF);
    return RANDOM_BUF[0] % n;
  };
  const hexToRgb = (hex) => {
    const n = parseInt(hex.slice(1), 16);
    return [n >> 16 & 255, n >> 8 & 255, n & 255];
  };
  // Keep animated triples on a numeric shape, separate from generic records with x/y/z keys.
  class TransformVector {
    constructor(v) {
      this.x = this.y = this.z = 0.5;
      this.x = v.x; this.y = v.y; this.z = v.z;
    }
    write(out, i) {
      out[i] = this.x; out[i + 1] = this.y; out[i + 2] = this.z;
    }
  }
  // Copy position, rotation and scale into one scratch buffer before composing a matrix.
  // Mixing the two record layouts in the arithmetic boxes its intermediate values in V8.
  const TRS = new Float64Array(9);
  const readVector = (v, i) => {
    if (v instanceof TransformVector) v.write(TRS, i);
    else { TRS[i] = v.x; TRS[i + 1] = v.y; TRS[i + 2] = v.z; }
  };
  const mat4 = {
    create: () => {
      const m = new Float32Array(16);
      m[0] = m[5] = m[10] = m[15] = 1;
      return m;
    },
    identity: (out) => {
      out.fill(0);
      out[0] = out[5] = out[10] = out[15] = 1;
      return out;
    },
    multiply: (out, a, b) => {
      // Every input lands in a local before any store, so in-place callers
      // (out === a or b) stay exact without a shared temp round-trip.
      const a0 = a[0], a1 = a[1], a2 = a[2], a3 = a[3], a4 = a[4], a5 = a[5], a6 = a[6], a7 = a[7];
      const a8 = a[8], a9 = a[9], a10 = a[10], a11 = a[11], a12 = a[12], a13 = a[13], a14 = a[14], a15 = a[15];
      const b0 = b[0], b1 = b[1], b2 = b[2], b3 = b[3], b4 = b[4], b5 = b[5], b6 = b[6], b7 = b[7];
      const b8 = b[8], b9 = b[9], b10 = b[10], b11 = b[11], b12 = b[12], b13 = b[13], b14 = b[14], b15 = b[15];
      out[0] = a0 * b0 + a4 * b1 + a8 * b2 + a12 * b3;
      out[1] = a1 * b0 + a5 * b1 + a9 * b2 + a13 * b3;
      out[2] = a2 * b0 + a6 * b1 + a10 * b2 + a14 * b3;
      out[3] = a3 * b0 + a7 * b1 + a11 * b2 + a15 * b3;
      out[4] = a0 * b4 + a4 * b5 + a8 * b6 + a12 * b7;
      out[5] = a1 * b4 + a5 * b5 + a9 * b6 + a13 * b7;
      out[6] = a2 * b4 + a6 * b5 + a10 * b6 + a14 * b7;
      out[7] = a3 * b4 + a7 * b5 + a11 * b6 + a15 * b7;
      out[8] = a0 * b8 + a4 * b9 + a8 * b10 + a12 * b11;
      out[9] = a1 * b8 + a5 * b9 + a9 * b10 + a13 * b11;
      out[10] = a2 * b8 + a6 * b9 + a10 * b10 + a14 * b11;
      out[11] = a3 * b8 + a7 * b9 + a11 * b10 + a15 * b11;
      out[12] = a0 * b12 + a4 * b13 + a8 * b14 + a12 * b15;
      out[13] = a1 * b12 + a5 * b13 + a9 * b14 + a13 * b15;
      out[14] = a2 * b12 + a6 * b13 + a10 * b14 + a14 * b15;
      out[15] = a3 * b12 + a7 * b13 + a11 * b14 + a15 * b15;
      return out;
    },
    fromTRS: (out, p, r, s) => {
      readVector(p, 0); readVector(r, 3); readVector(s, 6);
      const rx = TRS[3], ry = TRS[4], rz = TRS[5], scaleX = TRS[6], scaleY = TRS[7], scaleZ = TRS[8];
      // cos(+-0) is exactly 1 and sin(+-0) is the angle itself, so the shortcut keeps signed zero and every product.
      // Worth it because most of the graph never rotates and most scenery only yaws.
      const zx = rx === 0, zy = ry === 0, zz = rz === 0;
      const cx = zx ? 1 : Math.cos(rx), sx = zx ? rx : Math.sin(rx);
      const cy = zy ? 1 : Math.cos(ry), sy = zy ? ry : Math.sin(ry);
      const cz = zz ? 1 : Math.cos(rz), sz = zz ? rz : Math.sin(rz);
      const ce = cy * cz, cf = cy * sz, de = sy * cz, df = sy * sz;
      out[0] = (ce + df * sx) * scaleX;
      out[1] = cx * sz * scaleX;
      out[2] = (cf * sx - de) * scaleX;
      out[3] = 0;
      out[4] = (de * sx - cf) * scaleY;
      out[5] = cx * cz * scaleY;
      out[6] = (df + ce * sx) * scaleY;
      out[7] = 0;
      out[8] = cx * sy * scaleZ;
      out[9] = -sx * scaleZ;
      out[10] = cx * cy * scaleZ;
      out[11] = 0;
      out[12] = TRS[0];
      out[13] = TRS[1];
      out[14] = TRS[2];
      out[15] = 1;
      return out;
    },
    lookAt: (out, eye, target, up) => {
      let zx = eye.x - target.x, zy = eye.y - target.y, zz = eye.z - target.z;
      let len = Math.hypot(zx, zy, zz) || 1;
      zx /= len;
      zy /= len;
      zz /= len;
      let xx = up.y * zz - up.z * zy, xy = up.z * zx - up.x * zz, xz = up.x * zy - up.y * zx;
      len = Math.hypot(xx, xy, xz) || 1;
      xx /= len;
      xy /= len;
      xz /= len;
      const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
      out[0] = xx;
      out[1] = yx;
      out[2] = zx;
      out[3] = 0;
      out[4] = xy;
      out[5] = yy;
      out[6] = zy;
      out[7] = 0;
      out[8] = xz;
      out[9] = yz;
      out[10] = zz;
      out[11] = 0;
      out[12] = -(xx * eye.x + xy * eye.y + xz * eye.z);
      out[13] = -(yx * eye.x + yy * eye.y + yz * eye.z);
      out[14] = -(zx * eye.x + zy * eye.y + zz * eye.z);
      out[15] = 1;
      return out;
    },
    // A homogeneous blend preserves the scale at the reference depth while
    // continuously removing perspective. At mix 1 equal x/z positions align
    // at every elevation in an overhead view.
    perspective: (out, fov, aspect, near, far, orthoMix = 0, orthoHeight = 0) => {
      const f = 1 / Math.tan(fov / 2);
      const mix = orthoHeight > 0 ? clamp(orthoMix, 0, 1) : 0, perspective = 1 - mix, offset = mix * orthoHeight * f * 0.5;
      out.fill(0);
      out[0] = f / aspect;
      out[5] = f;
      out[10] = (perspective * (far + near) + 2 * offset) / (near - far);
      out[11] = -perspective;
      out[14] = (perspective * 2 * far * near + offset * (far + near)) / (near - far);
      out[15] = offset;
      return out;
    },
    projectionDepth: (depth, fov, orthoMix = 0, orthoHeight = 0) => {
      const mix = orthoHeight > 0 ? clamp(orthoMix, 0, 1) : 0;
      return depth * (1 - mix) + mix * orthoHeight / (2 * Math.tan(fov / 2));
    },
    ortho: (out, l, r, b, t, n, f) => {
      out.fill(0);
      out[0] = 2 / (r - l);
      out[5] = 2 / (t - b);
      out[10] = -2 / (f - n);
      out[12] = -(r + l) / (r - l);
      out[13] = -(t + b) / (t - b);
      out[14] = -(f + n) / (f - n);
      out[15] = 1;
      return out;
    },
    transformPoint: (out, m, x, y, z) => {
      out[0] = m[0] * x + m[4] * y + m[8] * z + m[12];
      out[1] = m[1] * x + m[5] * y + m[9] * z + m[13];
      out[2] = m[2] * x + m[6] * y + m[10] * z + m[14];
      return out;
    },
    invert: (out, m) => {
      const a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3];
      const a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7];
      const a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11];
      const a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];
      const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10;
      const b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
      const b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30;
      const b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
      const det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
      if (!det) throw new Error("mat4.invert: singular matrix");
      const d = 1 / det;
      out[0] = (a11 * b11 - a12 * b10 + a13 * b09) * d;
      out[1] = (a02 * b10 - a01 * b11 - a03 * b09) * d;
      out[2] = (a31 * b05 - a32 * b04 + a33 * b03) * d;
      out[3] = (a22 * b04 - a21 * b05 - a23 * b03) * d;
      out[4] = (a12 * b08 - a10 * b11 - a13 * b07) * d;
      out[5] = (a00 * b11 - a02 * b08 + a03 * b07) * d;
      out[6] = (a32 * b02 - a30 * b05 - a33 * b01) * d;
      out[7] = (a20 * b05 - a22 * b02 + a23 * b01) * d;
      out[8] = (a10 * b10 - a11 * b08 + a13 * b06) * d;
      out[9] = (a01 * b08 - a00 * b10 - a03 * b06) * d;
      out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * d;
      out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * d;
      out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * d;
      out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * d;
      out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * d;
      out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * d;
      return out;
    },
    rayFromView: (out, view, width, height, fov, eye, px, py, orthoMix = 0, orthoHeight = 0) => {
      const tanHalf = Math.tan(fov / 2);
      const nx = (px / width * 2 - 1) * tanHalf * (width / height);
      const ny = (1 - py / height * 2) * tanHalf;
      const mix = orthoHeight > 0 ? clamp(orthoMix, 0, 1) : 0, perspective = 1 - mix, offset = mix * orthoHeight / (2 * tanHalf);
      const rightX = view[0] * nx + view[1] * ny, rightY = view[4] * nx + view[5] * ny, rightZ = view[8] * nx + view[9] * ny;
      const dx = rightX * perspective - view[2];
      const dy = rightY * perspective - view[6];
      const dz = rightZ * perspective - view[10];
      const len = Math.hypot(dx, dy, dz) || 1;
      out.ox = eye.x + rightX * offset;
      out.oy = eye.y + rightY * offset;
      out.oz = eye.z + rightZ * offset;
      out.dx = dx / len;
      out.dy = dy / len;
      out.dz = dz / len;
      return out;
    },
    transformPoint4: (out, m, x, y, z) => {
      out[0] = m[0] * x + m[4] * y + m[8] * z + m[12];
      out[1] = m[1] * x + m[5] * y + m[9] * z + m[13];
      out[2] = m[2] * x + m[6] * y + m[10] * z + m[14];
      out[3] = m[3] * x + m[7] * y + m[11] * z + m[15];
      return out;
    },
    // Quaternion twin of fromTRS; q must be a unit quaternion.
    fromTQS: (out, p, q, s) => {
      const x = q[0], y = q[1], z = q[2], w = q[3];
      const xx = x * x, yy = y * y, zz = z * z, xy = x * y, xz = x * z, yz = y * z, wx = w * x, wy = w * y, wz = w * z;
      out[0] = (1 - 2 * (yy + zz)) * s.x;
      out[1] = 2 * (xy + wz) * s.x;
      out[2] = 2 * (xz - wy) * s.x;
      out[3] = 0;
      out[4] = 2 * (xy - wz) * s.y;
      out[5] = (1 - 2 * (xx + zz)) * s.y;
      out[6] = 2 * (yz + wx) * s.y;
      out[7] = 0;
      out[8] = 2 * (xz + wy) * s.z;
      out[9] = 2 * (yz - wx) * s.z;
      out[10] = (1 - 2 * (xx + yy)) * s.z;
      out[11] = 0;
      out[12] = p.x;
      out[13] = p.y;
      out[14] = p.z;
      out[15] = 1;
      return out;
    }
  };
  // Unit quaternions as Float32Array(4) [x, y, z, w]; every operation writes in place.
  const QUAT_TEMP = new Float32Array(4);
  const quat = {
    create: () => {
      const q = new Float32Array(4);
      q[3] = 1;
      return q;
    },
    identity: (out) => {
      out[0] = out[1] = out[2] = 0;
      out[3] = 1;
      return out;
    },
    copy: (out, q) => {
      out[0] = q[0];
      out[1] = q[1];
      out[2] = q[2];
      out[3] = q[3];
      return out;
    },
    fromAxisAngle: (out, x, y, z, angle) => {
      const s = Math.sin(angle / 2);
      out[0] = x * s;
      out[1] = y * s;
      out[2] = z * s;
      out[3] = Math.cos(angle / 2);
      return out;
    },
    // Yaw about y, then pitch about x, then roll about z, matching fromTRS's YXZ order.
    fromEuler: (out, x, y, z) => {
      const cx = Math.cos(x / 2), sx = Math.sin(x / 2), cy = Math.cos(y / 2), sy = Math.sin(y / 2), cz = Math.cos(z / 2), sz = Math.sin(z / 2);
      out[0] = sx * cy * cz + cx * sy * sz;
      out[1] = cx * sy * cz - sx * cy * sz;
      out[2] = cx * cy * sz - sx * sy * cz;
      out[3] = cx * cy * cz + sx * sy * sz;
      return out;
    },
    // fromEuler with the angles read from e (x, y, z in a Float64Array), for a per-frame caller that is not inlined into:
    // a fraction handed over a call is boxed into a new heap number, an array is not.
    fromEulerIn: (out, e) => {
      const x = e[0], y = e[1], z = e[2];
      const cx = Math.cos(x / 2), sx = Math.sin(x / 2), cy = Math.cos(y / 2), sy = Math.sin(y / 2), cz = Math.cos(z / 2), sz = Math.sin(z / 2);
      out[0] = sx * cy * cz + cx * sy * sz;
      out[1] = cx * sy * cz - sx * cy * sz;
      out[2] = cx * cy * sz - sx * sy * cz;
      out[3] = cx * cy * cz + sx * sy * sz;
      return out;
    },
    // out = a (x) b: rotating a vector by out applies b first, then a.
    multiply: (out, a, b) => {
      const t = QUAT_TEMP;
      t[0] = a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1];
      t[1] = a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0];
      t[2] = a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3];
      t[3] = a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2];
      out.set(t);
      return out;
    },
    normalize: (out) => {
      const len = Math.hypot(out[0], out[1], out[2], out[3]) || 1;
      out[0] /= len;
      out[1] /= len;
      out[2] /= len;
      out[3] /= len;
      return out;
    },
    // Advance by a world-frame (not body-frame) angular velocity over dt.
    integrate: (out, q, wx, wy, wz, dt) => {
      const hx = wx * dt / 2, hy = wy * dt / 2, hz = wz * dt / 2;
      const x = q[0], y = q[1], z = q[2], w = q[3];
      out[0] = x + hy * z - hz * y + hx * w;
      out[1] = y + hz * x - hx * z + hy * w;
      out[2] = z + hx * y - hy * x + hz * w;
      out[3] = w - hx * x - hy * y - hz * z;
      return quat.normalize(out);
    },
    // Rotates a vector; out receives x, y, z, not a quaternion.
    rotateVec: (out, q, x, y, z) => {
      const qx = q[0], qy = q[1], qz = q[2], qw = q[3];
      const ix = qw * x + qy * z - qz * y, iy = qw * y + qz * x - qx * z, iz = qw * z + qx * y - qy * x, iw = -qx * x - qy * y - qz * z;
      out[0] = ix * qw + iw * -qx + iy * -qz - iz * -qy;
      out[1] = iy * qw + iw * -qy + iz * -qx - ix * -qz;
      out[2] = iz * qw + iw * -qz + ix * -qy - iy * -qx;
      return out;
    },
    // rotateVec with the vector read from e (x, y, z in a Float64Array), as fromEulerIn.
    rotateVecIn: (out, q, e) => {
      const x = e[0], y = e[1], z = e[2], qx = q[0], qy = q[1], qz = q[2], qw = q[3];
      const ix = qw * x + qy * z - qz * y, iy = qw * y + qz * x - qx * z, iz = qw * z + qx * y - qy * x, iw = -qx * x - qy * y - qz * z;
      out[0] = ix * qw + iw * -qx + iy * -qz - iz * -qy;
      out[1] = iy * qw + iw * -qy + iz * -qx - ix * -qz;
      out[2] = iz * qw + iw * -qz + ix * -qy - iy * -qx;
      return out;
    },
    slerpTo: (out, target, t) => {
      let d = out[0] * target[0] + out[1] * target[1] + out[2] * target[2] + out[3] * target[3];
      const sign = d < 0 ? -1 : 1;
      d = Math.abs(d);
      let ka = 1 - t, kb = t;
      if (d < 0.9995) {
        const theta = Math.acos(Math.min(1, d)), s = Math.sin(theta);
        ka = Math.sin((1 - t) * theta) / s;
        kb = Math.sin(t * theta) / s;
      }
      out[0] = out[0] * ka + target[0] * sign * kb;
      out[1] = out[1] * ka + target[1] * sign * kb;
      out[2] = out[2] * ka + target[2] * sign * kb;
      out[3] = out[3] * ka + target[3] * sign * kb;
      return quat.normalize(out);
    }
  };
  // Stable in-place sort of ids[start,end) by keys[id*stride+axis]; same order as Array#sort by key(a)-key(b).
  // Runs of 16 insertion-sorted, merged in a caller-owned sortScratch(n); no calls per comparison (BVH re-sorts).
  const RUN = 16;
  const sortScratch = (n) => ({ ids: new Uint32Array(n * 2), keys: new Float64Array(n * 2) });
  const sortByKey = (ids, start, end, keys, stride, axis, scratch) => {
    const n = end - start, tid = scratch.ids, tkey = scratch.keys;
    let from = 0, to = n;
    for (let k = 0; k < n; k++) { const id = ids[start + k]; tid[k] = id; tkey[k] = keys[id * stride + axis]; }
    for (let lo = 0; lo < n; lo += RUN) {
      const hi = Math.min(lo + RUN, n);
      for (let k = lo + 1; k < hi; k++) {
        const id = tid[k], key = tkey[k];
        let m = k;
        while (m > lo && tkey[m - 1] > key) { tid[m] = tid[m - 1]; tkey[m] = tkey[m - 1]; m--; }
        tid[m] = id; tkey[m] = key;
      }
    }
    for (let width = RUN; width < n; width *= 2) {
      for (let lo = 0; lo < n; lo += width * 2) {
        const mid = Math.min(lo + width, n), hi = Math.min(lo + width * 2, n);
        let i = from + lo, j = from + mid, k = to + lo;
        const iEnd = from + mid, jEnd = from + hi;
        while (i < iEnd && j < jEnd) {
          if (tkey[j] < tkey[i]) { tid[k] = tid[j]; tkey[k++] = tkey[j++]; } else { tid[k] = tid[i]; tkey[k++] = tkey[i++]; }
        }
        while (i < iEnd) { tid[k] = tid[i]; tkey[k++] = tkey[i++]; }
        while (j < jEnd) { tid[k] = tid[j]; tkey[k++] = tkey[j++]; }
      }
      const swap = from; from = to; to = swap;
    }
    for (let k = 0; k < n; k++) ids[start + k] = tid[from + k];
  };
  // Boxes (minimum then maximum corner, six numbers each) in float32, rounded outward: a search tree's box only has to
  // contain what is under it, so half the storage finds the same triangles.
  const outward = (exact, low) => {
    const v = Math.fround(exact);
    return (low ? v > exact : v < exact) ? Math.fround(v + (low ? -1 : 1) * Math.max(Math.abs(v) * 1.2e-7, 1.5e-45)) : v;
  };
  const outwardBoxes = (boxes) => {
    const out = new Float32Array(boxes.length);
    for (let i = 0; i < out.length; i++) out[i] = outward(boxes[i], i % 6 < 3);
    return out;
  };
  BL.math = { TransformVector, clamp, lerp, damp, angleDelta, ease, fnv1a, mulberry32, randomInt, hexToRgb, sortScratch, sortByKey, outward, outwardBoxes, mat4, quat };
})();
