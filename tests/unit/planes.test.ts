import { describe, expect, it } from 'vitest'
import { REST } from '../../src/motion/drive'
import { yawOf } from '../../src/motion/math'
import { field, garage, lake, upright } from './garage'

// The planes of the library.
const T = { timeout: 90000 }
const turned = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a))
type G = Awaited<ReturnType<typeof garage>>
const whole = (g: G) => { expect(g.left).toEqual([]); expect(g.count).toBe(g.solid); expect(g.k.s.said).toEqual([]); for (const r of g.rigs) expect(upright(r)).toBeGreaterThan(0.99) }
/** Blocks aboard, moving parts included. */
const all = (g: G) => [...g.k.rigs.family(g.r)].reduce((n, q) => n + g.k.rigs.of(q).n, 0)
const angle = (g: G, k: number) => [...g.k.rigs].find((r) => r.at === k)?.t ?? NaN
/** Takes off, climbs, flies a bend and comes down again, all of it in one piece. */
function fly(g: G, short: number, high = 12) {
  const { k, r } = g, d = g.drive(r), y = r.P[1], n = all(g); expect(d.kind).toBe('air'); let off = 0
  g.ctl({ gas: 1, aim: [0, 0.2] }); k.go(14, () => { if (!off && r.P[1] > y + 2.5) off = Math.abs(r.P[2]) }); expect(off).toBeGreaterThan(10); expect(off).toBeLessThan(short); expect(r.P[1]).toBeGreaterThan(y + high); expect(upright(r)).toBeGreaterThan(0.9)
  g.ctl({ gas: 1, aim: [0, 0] }); k.go(2); const h = r.P[1]; k.go(3); expect(Math.abs(r.P[1] - h)).toBeLessThan(4)
  const a = yawOf(r.O); g.ctl({ gas: 0.8, aim: [1.5, 0] }); k.go(8); expect(Math.abs(turned(a + 1.5, yawOf(r.O)))).toBeLessThan(0.35); expect(upright(r)).toBeGreaterThan(0.85)
  return { d, y, n }
}
const land = (g: G, y: number, n: number) => { const { k, r } = g, d = k.works.drive(r); g.ctl({ gas: 0.1, aim: [1.5, -0.12] }); for (let i = 0; i < 80 && !(d.grounded || d.afloat); i++) k.go(0.5); g.ctl({ brake: 1, aim: [1.5, 0] }); k.go(6); expect(r.P[1]).toBeLessThan(y + 6); expect(upright(r)).toBeGreaterThan(0.95); expect(n - all(g)).toBeLessThan(3) }

describe('planes', () => {
  it('the propeller plane flies, folds its wheels in, and lowers them by itself before it lands', T, async () => {
    const g = await garage('propeller_plane', { before: field() }), { k, r } = g; k.go(2); whole(g); const legs = g.find('hinge', r); expect(legs.length).toBe(3)
    const { y, n } = fly(g, 110); g.keys('2'); k.go(2); for (const l of legs) expect(Math.abs(angle(g, l.k))).toBeGreaterThan(85)
    land(g, y, n); for (const l of legs) expect(Math.abs(angle(g, l.k) || 0)).toBeLessThan(5)
  })
  it('glides down by itself and stays whole when its pilot is gone', T, async () => {
    const g = await garage('propeller_plane', { before: field() }), { k, r } = g; k.go(2); const d = g.drive(r), n = all(g); g.ctl({ gas: 1, aim: [0, 0.2] }); k.go(14); expect(r.P[1]).toBeGreaterThan(90)
    k.s.ctl = { ...REST }; Object.assign(d.ctl, REST); let sinks = 0; k.go(30, () => { d.ctl.driver = false; sinks = Math.min(sinks, r.v[1]) }); expect(d.grounded).toBe(true); expect(sinks).toBeGreaterThan(-4); expect(Math.abs(d.speed)).toBeLessThan(0.5); expect(upright(r)).toBeGreaterThan(0.98); expect(all(g)).toBe(n)
  })
  it('slows down in the air for land that is late, stays up, and flies on as fast as before', T, async () => {
    const g = await garage('propeller_plane', { before: field() }), { k, r } = g; k.go(2); const d = g.drive(r); g.ctl({ gas: 1, aim: [0, 0.2] }); k.go(12); g.ctl({ gas: 1, aim: [0, 0] }); k.go(3)
    const V = d.speed, y = r.P[1], has = k.w.has.bind(k.w); let edge = r.P[2] - 70; expect(V).toBeGreaterThan(18); expect(d.airborne).toBe(true)
    // Land comes in at a third of that speed, and then not at all for a while.
    k.w.has = (x, z) => z > edge && has(x, z); let low = 1e9, jolt = 0, last = d.speed; const watch = () => { low = Math.min(low, r.P[1]); jolt = Math.max(jolt, last - d.speed); last = d.speed }
    k.go(8, () => { edge -= V / 3 / 60; watch() }); expect(d.speed).toBeLessThan(V * 0.6); expect(d.speed).toBeGreaterThan(V * 0.2); k.go(6, watch); expect(low).toBeGreaterThan(y - 8); expect(jolt).toBeLessThan(5); expect(r.P[2]).toBeGreaterThan(edge)
    k.w.has = has; k.go(4, () => { low = Math.min(low, r.P[1]) }); expect(d.speed).toBeGreaterThan(V * 0.85); expect(low).toBeGreaterThan(y - 8); expect(upright(r)).toBeGreaterThan(0.95)
  })
  it('the seaplane starts from the water', T, async () => {
    const g = await garage('seaplane', { at: [0, 64, -10], before: lake(-200) }), { k, r } = g; const d = g.drive(r); g.ctl(); k.go(3); whole(g); expect(d.afloat).toBe(true); const { d: e } = fly(g, 160); expect(e.afloat).toBe(false)
  })
  it('the cargo plane flies', T, async () => { const g = await garage('cargo_plane', { before: field() }); g.k.go(2); whole(g); const { y, n } = fly(g, 140); land(g, y, n) })
  it('a car drives up the ramp into the cargo plane and is carried away', T, async () => {
    const g = await garage('cargo_plane', { before: field() }), { k, r } = g; k.go(1); const ramp = g.find('hinge', r)[0]; g.drive(r); g.ctl({ brake: 1 }); g.keys('2'); k.go(4); expect(angle(g, ramp.k)).toBeGreaterThan(95)
    const c = await garage('roadster', { k, at: [0, 64, 36] }), car = c.rigs[0]; k.go(1); const e = c.drive(car); k.go(18, () => c.ctl(g.seen(car.P, r)[2] < 17 ? { brake: 1 } : { gas: e.speed < 7 ? 0.5 : 0 }))
    const at = g.seen(car.P, r); expect(at[2]).toBeLessThan(17); expect(upright(car)).toBeGreaterThan(0.97)
    const d = g.drive(r); g.ctl({ brake: 1 }); g.keys('2'); k.go(4); expect(Math.abs(angle(g, ramp.k) || 0)).toBeLessThan(6); g.ctl({ gas: 1, aim: [0, 0.18] }); k.go(14); expect(r.P[1]).toBeGreaterThan(80); expect(d.airborne).toBe(true); expect(Math.hypot(...g.seen(car.P, r).map((v, i) => v - at[i]))).toBeLessThan(6)
  })
})
