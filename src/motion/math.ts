// Small vector and turn helpers. Plain arrays, so that they can be saved and sent as they are.
export type V3 = [number, number, number]
/** A turn: x, y, z, w. */
export type Quat = [number, number, number, number]

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k]
export const mad = (a: V3, b: V3, k: number): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2])
export const norm = (a: V3): V3 => { const l = len(a); return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0] }
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)

export const NOTURN: Quat = [0, 0, 0, 1]
export const qmul = (a: Quat, b: Quat): Quat => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
]
export const qinv = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]]
export const qnorm = (q: Quat): Quat => { const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l] }
/** Turns a vector. */
export const spin = (q: Quat, v: V3): V3 => {
  const [x, y, z, w] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0])
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx]
}
export const unspin = (q: Quat, v: V3) => spin(qinv(q), v)
/** A turn by an angle around an axis of length one. */
export const about = (axis: V3, a: number): Quat => { const s = Math.sin(a / 2); return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(a / 2)] }
export const AXES: V3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]
/** Turning around the vertical, as cameras count it: 0 looks north, towards −z. */
export const yawOf = (q: Quat) => { const f = spin(q, [0, 0, -1]); return Math.atan2(-f[0], -f[2]) }
export const slerp = (a: Quat, b: Quat, t: number): Quat => {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], s = 1
  if (d < 0) { d = -d; s = -1 }
  if (d > 0.9995) return qnorm([a[0] + (b[0] * s - a[0]) * t, a[1] + (b[1] * s - a[1]) * t, a[2] + (b[2] * s - a[2]) * t, a[3] + (b[3] * s - a[3]) * t])
  const h = Math.acos(d), k = Math.sin(h), p = Math.sin((1 - t) * h) / k, q = (Math.sin(t * h) / k) * s
  return [a[0] * p + b[0] * q, a[1] * p + b[1] * q, a[2] * p + b[2] * q, a[3] * p + b[3] * q]
}
/** Carries a turn on by an angular velocity. */
export const advance = (q: Quat, w: V3, dt: number): Quat => { const l = len(w); return l < 1e-7 ? q : qnorm(qmul(about(mul(w, 1 / l), l * dt), q)) }
/** The angular velocity that leads from one turn to another in `dt`. */
export const turnRate = (a: Quat, b: Quat, dt: number): V3 => { let d = qmul(b, qinv(a)); if (d[3] < 0) d = [-d[0], -d[1], -d[2], -d[3]]; const s = Math.hypot(d[0], d[1], d[2]); if (s < 1e-9) return [0, 0, 0]; const k = (2 * Math.atan2(s, d[3])) / s / dt; return [d[0] * k, d[1] * k, d[2] * k] }
/** The nearest quarter turn around the vertical, 0–3, counted the way blocks are turned: +x → +z → −x → −z. */
export const quarter = (q: Quat) => { const f = spin(q, [1, 0, 0]); return (Math.round(Math.atan2(f[2], f[0]) / (Math.PI / 2)) + 4) & 3 }
