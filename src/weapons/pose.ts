import { cross, type V3 } from '../motion/math'

// How a gun sits on its mount. The host turns it, and everyone draws it by the same numbers.
/** How it is turned and how many shots it has fired is told to everyone a little above the number of its block. */
export const SWIVEL = 0.25, TILT = 0.375, SHOTS = 0.5
/** Guns look larger on a mount than in the hand; the pin they turn on is this far above the middle of the block, and this far behind it their grip is. */
export const LARGE = 1.5, PIN = 3.5 / 16, BACK = 1.8
/** The way a gun on a mount points: `n` is ahead, `u` is up, both seen from the mount. In degrees. */
export function swung(n: V3, u: V3, yaw: number, tilt: number): V3 { const s = cross(n, u), a = (yaw * Math.PI) / 180, b = (tilt * Math.PI) / 180, c = Math.cos(b); return [0, 1, 2].map((i) => (n[i] * Math.cos(a) + s[i] * Math.sin(a)) * c + u[i] * Math.sin(b)) as V3 }
