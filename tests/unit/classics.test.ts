import { describe, expect, it } from 'vitest'
import { yawOf } from '../../src/motion/math'
import { field, garage, lake, upright } from './garage'

// The vehicles that were scenery in the first versions: every one of them goes, with what its label says.
const T = { timeout: 90000 }
type G = Awaited<ReturnType<typeof garage>>
const turned = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a))
const whole = (g: G) => { expect(g.left.filter((l) => !l.startsWith('rail'))).toEqual([]); expect(g.k.s.said).toEqual([]); for (const r of g.rigs) expect(upright(r)).toBeGreaterThan(0.985) }
/** How far something that moves stands from where it began. */
const at = (g: G, key: string, n = 0) => { return g.k.works.movers!.at(g.find(key, g.r)[n].k) }
const sit = (g: G, pid: number, role: string) => { const s = g.find('seat', g.r).find((q) => q.cfg.role === role)!; g.k.s.seats.set(pid, s.k) }

describe('boats without an engine', () => {
  it('a rowboat is rowed by whoever sits at the oars, faster by two', T, async () => {
    const g = await garage('rowboat', { before: lake() }), { k, r } = g; k.go(2); whole(g); const d = g.drive(r); expect(d.give).toBe(20); g.ctl(); k.go(2); expect(Math.abs(d.speed)).toBeLessThan(0.3)
    g.ctl({ gas: 1 }); k.go(8); const one = d.speed; expect(one).toBeGreaterThan(3); const z = r.P[2]; expect(z).toBeLessThan(-10)
    sit(g, 2, 'passenger'); k.go(8); expect(d.speed).toBeGreaterThan(one * 1.15); const a = yawOf(r.O); g.ctl({ gas: 1, steer: 1 }); k.go(4); expect(turned(a, yawOf(r.O))).toBeLessThan(-0.4)
  })
  it('a brig sails, and lies still when the wind is taken out of the sails', T, async () => {
    const g = await garage('sailing_brig', { before: lake(-170) }), { k, r } = g, y = r.P[1]; k.go(3); whole(g); expect(Math.abs(r.P[1] - y)).toBeLessThan(0.9); const d = g.drive(r); expect(d.sails.length).toBeGreaterThan(150); expect(d.hull.water).toBeLessThan(1); g.ctl(); k.go(2); expect(Math.abs(d.speed)).toBeLessThan(0.4)
    g.ctl({ gas: 1 }); k.go(10); expect(d.speed).toBeGreaterThan(5); expect(upright(r)).toBeGreaterThan(0.93); const a = yawOf(r.O); g.ctl({ gas: 1, steer: -1 }); k.go(5); expect(turned(a, yawOf(r.O))).toBeGreaterThan(0.25)
    // Against the wind it is slower.
    const v = d.speed; d.gale = 1; g.ctl(); k.go(12); expect(d.speed).toBeLessThan(v * 0.6)
  })
})
describe('on the road', () => {
  it('the family car opens its doors for people, and shuts them to drive', T, async () => {
    const g = await garage('family_car', { before: field(-160) }), { k, r } = g; k.go(1); whole(g); const doors = () => [0, 1, 2, 3].map((i) => Math.abs(at(g, 'hinge', i))).reduce((a, b) => a + b, 0); expect(doors()).toBe(0)
    Object.assign(k.who, { x: r.P[0] - 3, y: 64, z: r.P[2] }); k.go(1.5); expect(doors()).toBeGreaterThan(120); const d = g.drive(r); g.ctl(); k.go(1.5); expect(doors()).toBeLessThan(1)
    g.ctl({ gas: 1 }); k.go(6); expect(d.speed).toBeGreaterThan(14); expect(Math.abs(r.P[0] - 0.5)).toBeLessThan(1.5); g.ctl({ brake: 1 }); k.go(4); g.ctl(); g.keys('3'); k.go(2); expect(at(g, 'hinge', g.find('hinge', r).findIndex((h) => h.cfg.to === -95))).toBe(-95)
  })
  it('the lorry opens its door first and lowers the platform then, and the other way round', T, async () => {
    const g = await garage('lorry_with_a_tail_lift', { before: field(-160) }), { k, r } = g; k.go(3); whole(g); expect([at(g, 'hinge'), at(g, 'slider')]).toEqual([0, 0]); const d = g.drive(r); g.ctl(); g.keys('3'); k.go(1); expect(at(g, 'hinge')).toBeLessThan(-50); expect(at(g, 'slider')).toBe(0); k.go(3); expect(at(g, 'slider')).toBeCloseTo(1, 1)
    g.keys('3'); k.go(0.3); expect(at(g, 'hinge')).toBe(-100); k.go(4); expect([at(g, 'hinge'), at(g, 'slider')]).toEqual([0, 0]); g.ctl({ gas: 1 }); k.go(8); expect(d.speed).toBeGreaterThan(9)
  })
  it('the cart goes by its cranks, and follows the car it is coupled to around a bend', T, async () => {
    const c = await garage('farm_cart', { before: field(-160) }), e = c.drive(c.r); c.ctl({ gas: 1 }); c.k.go(6); whole(c); expect(e.speed).toBeGreaterThan(3)
    const g = await garage('family_car', { before: field(-160) }), { k, r } = g, q = await garage('farm_cart', { k, at: [0, 64, 12] }), cart = q.r; k.go(1); expect(k.s.ties.list.length).toBe(1)
    const d = g.drive(r); g.ctl({ gas: 0.5 }); k.go(5); expect(d.speed).toBeGreaterThan(5); expect(Math.abs(cart.P[0] - r.P[0])).toBeLessThan(1); g.ctl({ gas: 0.4, steer: 0.4 }); k.go(4); const w = k.works.drive(cart); expect(Math.abs(w.ctl.steer)).toBeGreaterThan(0.05); expect(Math.hypot(cart.P[0] - r.P[0], cart.P[2] - r.P[2])).toBeLessThan(14); expect(Math.abs(turned(yawOf(r.O), yawOf(cart.O)))).toBeLessThan(1.2); expect(upright(cart)).toBeGreaterThan(0.95)
    g.keys('4'); k.go(0.5); expect(k.s.ties.list.length).toBe(0)
  })
})
describe('on rails and in the air', () => {
  it('the railcar opens its doors only while it stands', T, async () => {
    const g = await garage('railcar', { before: field(-60) }), { k, r } = g; k.go(1); whole(g); const d = g.drive(r); g.ctl(); g.keys('3'); k.go(1.5); expect([at(g, 'slider', 0), at(g, 'slider', 1)]).toEqual([2, 2]); g.ctl({ gas: 1 }); k.go(2.2); expect(d.speed).toBeGreaterThan(3); expect([at(g, 'slider', 0), at(g, 'slider', 1)]).toEqual([0, 0]); expect(Math.abs(r.P[0] - 0.5)).toBeLessThan(0.3)
  })
  it('the balloon rises, is driven by hand, and glows', T, async () => {
    const g = await garage('balloon_with_a_basket'), { k, r } = g; k.go(1); whole(g); const y = r.P[1], d = g.drive(r); expect(d.kind).toBe('ship'); g.ctl({ up: 1 }); k.go(4); expect(r.P[1]).toBeGreaterThan(y + 8); g.ctl({ gas: 1 }); k.go(5); expect(d.speed).toBeGreaterThan(2.5); g.keys('1'); expect(k.works.val(g.find('logic', r).find((l) => l.cfg.fn === 'toggle')!.k)).toBe(100)
  })
  it('the Moon rocket counts down, climbs by itself, hovers, and comes down softly', T, async () => {
    const g = await garage('moon_rocket', { before: field(-120) }), { k, r } = g; k.go(1); whole(g); const y = r.P[1], d = g.drive(r); expect(d.kind).toBe('heli'); g.ctl(); k.go(1); expect(r.P[1]).toBeCloseTo(y, 1)
    g.keys('2'); k.go(2); expect(r.P[1]).toBeLessThan(y + 0.5); k.go(16); expect(r.middle()[1]).toBeGreaterThan(130); k.go(4); const top = r.P[1]; k.go(3); expect(Math.abs(r.P[1] - top)).toBeLessThan(2); expect(upright(r)).toBeGreaterThan(0.99)
    g.keys('2'); g.ctl({ gas: 1 }); k.go(4); expect(d.speed).toBeGreaterThan(8); g.ctl(); k.go(5); g.ctl({ up: -1 }); k.go(26); expect(d.grounded).toBe(true); expect(Math.abs(r.P[1] - y)).toBeLessThan(0.3); expect(upright(r)).toBeGreaterThan(0.99); expect(k.rigs.of(r).n).toBe(g.count)
    expect(g.find('camera', r).length).toBe(1); expect(g.find('screen', r).length).toBe(2)
  })
})
