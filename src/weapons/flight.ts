import { add, clamp, cross, dot, len, mul, norm, sub, type V3 } from '../motion/math'
import { PULL } from './barrel'
import type { Shell } from './design'

// How shells fly. The host works out what they hit; everyone else moves the same shells by the same rules in between.
/** Blocks a second at full speed, how hard they push, how long they burn, and how fast they turn, in degrees a second. */
export const ROCKET = { top: [78, 68, 58], push: [75, 55, 40], burn: [1.6, 2.2, 3], led: [5, 6, 7.5], turn: [120, 95, 70] } as const
export const FISH = { top: [19, 17, 15], burn: 26, turn: [70, 55, 42] } as const
export interface Flying { d: Shell; p: V3; v: V3; nose: V3; burn: number }
export const burnOf = (d: Shell) => (d.drive === 'r' ? (d.guide === 'n' ? ROCKET.burn : ROCKET.led)[d.size] : d.drive === 'p' ? FISH.burn : 0)

/** Turns one way towards another by at most so many radians. */
export function towards(a: V3, b: V3, most: number): V3 { const c = clamp(dot(a, b), -1, 1), w = Math.acos(c); if (w <= most) return [...b]; let n = cross(a, b); if (len(n) < 1e-5) n = cross(a, Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]); n = norm(n); const s = cross(n, a); return norm([a[0] * Math.cos(most) + s[0] * Math.sin(most), a[1] * Math.cos(most) + s[1] * Math.sin(most), a[2] * Math.cos(most) + s[2] * Math.sin(most)]) }
/** A rocket that burns. Guided ones have fins that keep them from sliding sideways. */
export function thrust(r: Flying, dt: number, wet: boolean) {
  const k = r.d.size, top = ROCKET.top[k] * (wet ? 0.35 : 1), want = mul(r.nose, Math.max(top, 1)), a = ROCKET.push[k] * dt, e = sub(want, r.v), l = len(e); r.burn -= dt; r.v = l <= a ? want : add(r.v, mul(e, a / l))
  if (r.d.guide !== 'n') { const f = mul(r.nose, dot(r.v, r.nose)); r.v = add(f, mul(sub(r.v, f), Math.max(0, 1 - dt * 7))) }
}
/** Everything else falls. */
export function fall(r: Flying, dt: number, wet: boolean) {
  r.v[1] -= PULL * dt * (wet ? 0.35 : 1); if (wet) { r.v = mul(r.v, Math.pow(0.12, dt)); r.v[1] = Math.max(r.v[1], -5) }
  const l = len(r.v); if (l > 3) r.nose = towards(r.nose, mul(r.v, 1 / l), dt * 4)
}
/** A burning flare sinks slowly. */
export function sink(g: { v: V3 }, dt: number) { g.v[0] *= 1 - dt * 0.8; g.v[2] *= 1 - dt * 0.8; g.v[1] += (-2.2 - g.v[1]) * Math.min(1, dt * 2.5) }
