import { appendFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { Autopilot, type Auto } from '../../src/motion/autopilot'
import { field, garage, lake, upright } from './garage'

const say = (...a: unknown[]) => process.env.OUT && appendFileSync(process.env.OUT, a.map((q) => (typeof q === 'number' ? q.toFixed(2) : JSON.stringify(q))).join(' ') + '\n')
type G = Awaited<ReturnType<typeof garage>>
const auto = (g: G) => g.r.cfg.auto as Auto, deg = (g: G) => ((Autopilot.heading(g.drive()) * 180) / Math.PI + 360) % 360, W = (g: G) => g.k.works
/** Nobody sits in it: the autopilot has it alone. */
const run = (g: G, sec: number, name = '') => { for (let i = 0; i < sec * 2; i++) { g.k.go(0.5); const m = g.r.middle(); say(name, i / 2, ...m, g.drive().speed, deg(g), W(g).autos.get(g.r.id)?.p.snag ?? '-', auto(g).i ?? 0) } }

describe('autopilots', () => {
  it('a car keeps its course and its speed, and stops in front of a wall', async () => {
    const g = await garage('roadster', { before: field(-300) }); g.k.go(1); W(g).switchAuto(g.r, true, { v: 14 }); W(g).setAuto(g.r, { ...auto(g), v: 14, yaw: 20 }); run(g, 8, 'car')
    expect(g.drive().speed).toBeGreaterThan(12); expect(g.drive().speed).toBeLessThan(16); expect(Math.abs(deg(g) - 20)).toBeLessThan(4)
    const [x, y, z] = g.r.middle().map(Math.floor); g.k.build((p) => { for (let a = -30; a <= 30; a++) for (let b = -1; b < 5; b++) p(x + 14 + a, y + b, z - 45, g.k.B.stone) }); run(g, 6, 'wall')
    expect(Math.abs(g.drive().speed)).toBeLessThan(0.5); expect(g.r.middle()[2]).toBeGreaterThan(z - 45); expect(W(g).autos.get(g.r.id)!.p.snag).toBe('wall'); expect(upright(g.r)).toBeGreaterThan(0.95)
  })
  it('a boat goes round its places, and stops at the last one', async () => {
    const g = await garage('steamship', { before: lake(-260, 90) }); g.drive(g.rigs.find((q) => q.name !== 'Lifeboat')!); g.k.go(2); const m = g.r.middle().map(Math.round); W(g).switchAuto(g.r, true, { route: true, v: 8, to: [[m[0] + 25, m[2] - 70], [m[0], m[2] - 170]] }); run(g, 42, 'boat')
    const p = g.r.middle(); expect(Math.hypot(p[0] - m[0], p[2] - m[2] + 170)).toBeLessThan(g.r.radius + 9); expect(Math.abs(g.drive().speed)).toBeLessThan(1); expect(auto(g).i).toBe(1)
  })
  it('a plane takes off by itself, climbs, and flies from place to place', async () => {
    const g = await garage('propeller_plane', { before: field(-500) }); g.k.go(1); const m = g.r.middle().map(Math.round); W(g).switchAuto(g.r, true, { route: true, y: m[1] + 40, v: 24, to: [[m[0], m[2] - 260], [m[0] + 160, m[2] - 260], [m[0] + 160, m[2]]] }); run(g, 34, 'plane')
    expect(g.drive().grounded).toBe(false); expect(Math.abs(g.r.middle()[1] - m[1] - 40)).toBeLessThan(6); expect(auto(g).i).toBeGreaterThan(0); expect(upright(g.r)).toBeGreaterThan(0.5)
  })
  it('the driver changes the course with the keys, a signal switches it, and the brake ends it', async () => {
    const g = await garage('roadster', { before: field(-300) }), h = g.find('helm')[0].k; g.k.go(1); g.drive(); g.ctl(); W(g).switchAuto(g.r, true, { v: 10 }); W(g).setAuto(g.r, { ...auto(g), v: 10 }); g.k.go(3); expect(Math.abs(deg(g) - 0) % 359).toBeLessThan(2)
    g.ctl({ steer: 1 }); g.k.go(0.8); g.ctl(); g.k.go(2); const y = auto(g).yaw!; expect(y).toBeGreaterThan(8); expect(Math.abs(deg(g) - y)).toBeLessThan(4); g.ctl({ gas: 1 }); g.k.go(0.7); g.ctl(); g.k.go(3); expect(auto(g).v).toBeGreaterThan(14); expect(g.drive().speed).toBeGreaterThan(13)
    g.ctl({ brake: 1 }); g.k.go(0.2); expect(auto(g).on).toBe(false); g.ctl(); g.k.go(2); const s = g.k.works.signals!; s.show(h + 0.625, 100); g.k.go(0.1); expect(auto(g).on).toBe(true); void s
  })
  it('a helicopter flies to a place and stays above it', async () => {
    const g = await garage('ex_rotor', { before: field(-200) }); g.k.go(1); const m = g.r.middle().map(Math.round); W(g).switchAuto(g.r, true, { route: true, y: m[1] + 15, v: 14, to: [[m[0] + 40, m[2] - 60]] }); run(g, 16, 'heli')
    const p = g.r.middle(); expect(Math.hypot(p[0] - m[0] - 40, p[2] - m[2] + 60)).toBeLessThan(10); expect(Math.abs(p[1] - m[1] - 15)).toBeLessThan(2)
  })
})
