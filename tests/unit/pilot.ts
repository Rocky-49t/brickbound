import { expect } from 'vitest'
import { yawOf } from '../../src/motion/math'
import { type garage, upright } from './garage'

// What a plane has to be able to do.
const turned = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a))
export type G = Awaited<ReturnType<typeof garage>>
export const whole = (g: G) => { expect(g.left).toEqual([]); expect(g.count).toBe(g.solid); expect(g.k.s.said).toEqual([]); for (const r of g.rigs) expect(upright(r)).toBeGreaterThan(0.99) }
/** Blocks aboard, moving parts included. */
export const all = (g: G) => [...g.k.rigs.family(g.r)].reduce((n, q) => n + g.k.rigs.of(q).n, 0)
export const angle = (g: G, k: number) => [...g.k.rigs].find((r) => r.at === k)?.t ?? NaN
/** Takes off, climbs, flies a bend and comes down again, all of it in one piece. */
export function fly(g: G, short: number, high = 12) {
  const { k, r } = g, d = g.drive(r), y = r.P[1], n = all(g); expect(d.kind).toBe('air'); let off = 0
  g.ctl({ gas: 1, aim: [0, 0.2] }); k.go(14, () => { if (!off && r.P[1] > y + 2.5) off = Math.abs(r.P[2]) }); expect(off).toBeGreaterThan(10); expect(off).toBeLessThan(short); expect(r.P[1]).toBeGreaterThan(y + high); expect(upright(r)).toBeGreaterThan(0.9)
  g.ctl({ gas: 1, aim: [0, 0] }); k.go(2); const h = r.P[1]; k.go(3); expect(Math.abs(r.P[1] - h)).toBeLessThan(4)
  const a = yawOf(r.O); g.ctl({ gas: 0.8, aim: [1.5, 0] }); k.go(8); expect(Math.abs(turned(a + 1.5, yawOf(r.O)))).toBeLessThan(0.35); expect(upright(r)).toBeGreaterThan(0.85)
  return { d, y, n }
}
export const land = (g: G, y: number, n: number) => { const { k, r } = g, d = k.works.drive(r); g.ctl({ gas: 0.1, aim: [1.5, -0.12] }); for (let i = 0; i < 80 && !(d.grounded || d.afloat); i++) k.go(0.5); g.ctl({ brake: 1, aim: [1.5, 0] }); k.go(6); expect(r.P[1]).toBeLessThan(y + 6); expect(upright(r)).toBeGreaterThan(0.95); expect(n - all(g)).toBeLessThan(3) }
/** Goes up, flies ahead, turns, and sets down again. */
export function hover(g: G) {
  const { k, r } = g, d = g.drive(r), y = r.P[1], n = all(g); expect(d.kind).toBe('heli'); expect(d.twists).toBe(false); g.ctl({ up: 1 }); k.go(6); expect(r.P[1]).toBeGreaterThan(y + 14); g.ctl({ aim: [0, 0] }); k.go(3)
  const h = r.P[1], z = r.P[2]; g.ctl({ gas: 1, aim: [0, 0] }); k.go(6); expect(Math.abs(r.P[1] - h)).toBeLessThan(3); expect(r.P[2]).toBeLessThan(z - 60); expect(d.speed).toBeGreaterThan(18); const a = yawOf(r.O); g.ctl({ aim: [1.5, 0] }); k.go(5); expect(Math.abs(turned(a + 1.5, yawOf(r.O)))).toBeLessThan(0.2); return { d, y, n, down: () => { g.ctl({ up: -1, aim: [1.5, 0] }); k.go(16); g.ctl({}); k.go(2); expect(Math.abs(r.P[1] - y)).toBeLessThan(1); expect(upright(r)).toBeGreaterThan(0.97); expect(all(g)).toBe(n) } }
}
