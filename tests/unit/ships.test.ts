import { describe, expect, it } from 'vitest'
import { yawOf } from '../../src/motion/math'
import { garage, lake, upright } from './garage'

// The boats and the airship of the library.
const T = { timeout: 90000 }
const turned = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a))
type G = Awaited<ReturnType<typeof garage>>
const whole = (g: G) => { expect(g.left).toEqual([]); expect(g.count).toBe(g.solid); expect(g.k.s.said).toEqual([]); for (const r of g.rigs) expect(upright(r)).toBeGreaterThan(0.985) }

describe('boats', () => {
  it('the motorboat glides, steers, and lies at anchor', T, async () => {
    const g = await garage('motorboat', { before: lake() }), { k, r } = g, y = r.P[1], d = g.drive(r); g.ctl(); k.go(3); whole(g); expect(Math.abs(r.P[1] - y)).toBeLessThan(0.8); expect(d.hull.water).toBeLessThan(1)
    g.ctl({ gas: 1 }); k.go(6); expect(d.speed).toBeGreaterThan(8); const a = yawOf(r.O); g.ctl({ gas: 0.6, steer: 1 }); k.go(3); expect(turned(a, yawOf(r.O))).toBeLessThan(-0.4)
    g.ctl(); k.go(4); g.keys('3', 8); k.go(1); expect(k.s.ties.list.length).toBe(1); const p = [...r.P]; g.ctl({ gas: 0.5 }); k.go(6); expect(Math.hypot(r.P[0] - p[0], r.P[2] - p[2])).toBeLessThan(26); g.ctl(); g.keys('4', 9); expect(k.s.ties.list.length).toBe(0)
  })
  it('the steamship steams, and lowers and raises a lifeboat', T, async () => {
    const g = await garage('steamship', { before: lake(-120) }), { k } = g, r = g.rigs.find((q) => q.name !== 'Lifeboat')!, y = r.P[1], d = g.drive(r); g.ctl(); k.go(3); expect(g.left).toEqual([]); expect(g.rigs.length).toBe(3); expect(Math.abs(r.P[1] - y)).toBeLessThan(0.7); expect(upright(r)).toBeGreaterThan(0.99); expect(d.hull.water).toBeLessThan(1); expect(d.props.filter((p) => p.kind === 'paddle').length).toBe(2)
    g.ctl({ gas: 1 }); k.go(6); expect(d.speed).toBeGreaterThan(2.5); g.ctl(); const boat = g.rigs.find((q) => q.name === 'Lifeboat')!, h = g.seen(boat.P, r)[1]
    g.keys('3', 4); expect(g.seen(boat.P, r)[1]).toBeLessThan(h - 3); g.keys('4', 7); expect(g.seen(boat.P, r)[1]).toBeGreaterThan(h - 0.8); expect(upright(boat)).toBeGreaterThan(0.97)
  })
})
describe('airship', () => {
  it('rises, turns, comes to rest, and pulls itself down to its mooring', T, async () => {
    const g = await garage('airship'), { k, r } = g; k.go(2); whole(g); const d = g.drive(r), y = r.P[1]; expect(d.kind).toBe('ship'); expect(d.burners.length).toBe(8)
    g.ctl({ up: 1 }); k.go(5); expect(r.P[1]).toBeGreaterThan(y + 15); g.ctl(); k.go(2); const h = r.P[1]; k.go(3); expect(Math.abs(r.P[1] - h)).toBeLessThan(1); g.ctl({ gas: 1 }); k.go(5); expect(d.speed).toBeGreaterThan(10); expect(upright(r)).toBeGreaterThan(0.98)
    const a = yawOf(r.O); g.ctl({ gas: 0.6, steer: 1 }); k.go(3); expect(turned(a, yawOf(r.O))).toBeLessThan(-0.4); g.ctl({ up: -1 }); for (let i = 0; i < 30 && r.P[1] > y + 10; i++) k.go(0.25); g.ctl(); k.go(6)
    g.keys('3', 6); expect(k.s.ties.list.length).toBe(1); const from = r.P[1]; expect(from).toBeGreaterThan(y + 0.5); g.keys('4', 8); expect(r.P[1]).toBeLessThan(from - 0.4)
  })
})
