import { describe, expect, it } from 'vitest'
import { yawOf } from '../../src/motion/math'
import { field, garage, upright } from './garage'

// The vehicles of the library on land: they set off whole, stand upright and do what their labels say.
const T = { timeout: 60000 }
const turned = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a))
type G = Awaited<ReturnType<typeof garage>>
const angle = (g: G, k: number) => [...g.k.rigs].find((r) => r.at === k)?.t ?? NaN
const whole = (g: G) => { expect(g.left).toEqual([]); expect(g.count).toBe(g.solid); expect(g.k.s.said).toEqual([]); for (const r of g.rigs) expect(upright(r)).toBeGreaterThan(0.99) }

describe('cars', () => {
  it('the roadster drives, turns, stops and opens its doors', T, async () => {
    const g = await garage('roadster', { before: field(-100) }), { k, r } = g; k.go(2); whole(g)
    const d = g.drive(r); g.ctl({ gas: 1 }); k.go(5); expect(d.speed).toBeGreaterThan(12); expect(Math.abs(r.P[0] - 0)).toBeLessThan(2)
    const y = yawOf(r.O); g.ctl({ gas: 0.4, steer: 1 }); k.go(1.5); expect(turned(y, yawOf(r.O))).toBeLessThan(-0.3); expect(upright(r)).toBeGreaterThan(0.95)
    g.ctl({ brake: 1 }); k.go(4); expect(Math.abs(d.speed)).toBeLessThan(0.3)
    const doors = g.find('hinge', r).filter((h) => Math.abs(Number(h.cfg.to)) === 68); expect(doors.length).toBe(2)
  })
  it('the off-roader climbs steps a road car cannot', T, async () => {
    const g = await garage('off_roader', { before: field(-100) }), { k, r } = g; k.go(2); whole(g)
    k.build((p) => { for (let i = 0; i < 4; i++) for (let z = -20 - i * 5; z > -60; z--) for (let x = -8; x <= 8; x++) p(x, 64 + i, z, k.B.stone) })
    const d = g.drive(r), y = r.P[1]; g.ctl({ gas: 1 }); let top = 0; k.go(6, () => { top = Math.max(top, r.P[1]) }); expect(top).toBeGreaterThan(y + 3); expect(upright(r)).toBeGreaterThan(0.9); expect(d.speed).toBeGreaterThan(8)
  })
  it('the truck pulls its trailer with a car on it, and the ramp comes down', T, async () => {
    const g = await garage('truck_and_trailer', { before: field(-150) }), { k } = g; k.go(2); whole(g); expect(g.rigs.length).toBe(3)
    const by = (n: string) => g.rigs.find((r) => r.name === n)!, truck = by('Truck'), trailer = by('Trailer'), car = by('Roadster'), d = g.drive(truck); expect(k.s.ties.list.length).toBe(1)
    const at = g.seen(car.P, trailer); g.ctl({ gas: 1 }); k.go(5); expect(d.speed).toBeGreaterThan(6); g.ctl({ gas: 0.5, steer: 0.5 }); k.go(3); g.ctl({ brake: 1 }); k.go(3)
    const now = g.seen(car.P, trailer); for (let i = 0; i < 3; i++) expect(Math.abs(now[i] - at[i])).toBeLessThan(1.3); expect(upright(trailer)).toBeGreaterThan(0.98); expect(k.s.ties.list.length).toBe(1)
    const ramp = g.find('hinge', trailer)[0]; g.keys('3'); k.go(4); expect(angle(g, ramp.k)).toBeGreaterThan(95)
    const c = g.drive(car); g.ctl({ gas: -0.5 }); k.go(6); expect(g.seen(car.P, trailer)[2] - at[2]).toBeGreaterThan(8); expect(upright(car)).toBeGreaterThan(0.95)
  })
})
describe('the ramp of the trailer', () => {
  it('a car backs down it and drives up again', T, async () => {
    const g = await garage('truck_and_trailer'), { k } = g, by = (n: string) => g.rigs.find((r) => r.name === n)!, trailer = by('Trailer'), car = by('Roadster'); k.go(2); g.drive(by('Truck')); g.ctl({ brake: 1 }); g.keys('3'); k.go(4)
    const at = g.seen(car.P, trailer)[2]; g.drive(car); g.ctl({ gas: -0.5 }); k.go(6); expect(g.seen(car.P, trailer)[2]).toBeGreaterThan(at + 12); g.ctl({ brake: 1 }); k.go(1)
    g.ctl({ gas: 0.5 }); k.go(10, () => { if (g.seen(car.P, trailer)[2] < at + 1) g.ctl({ brake: 1 }) }); expect(g.seen(car.P, trailer)[2]).toBeLessThan(at + 2); expect(upright(car)).toBeGreaterThan(0.98)
  })
})
describe('machines', () => {
  it('the bulldozer lowers its blade and clears a pile', T, async () => {
    const g = await garage('bulldozer_and_tunnel_borer'), { k } = g; k.go(2); whole(g); const r = g.rigs.find((q) => q.name === 'Bulldozer')!, arm = g.find('hinge', r)[0]; g.drive(r); g.keys('3'); k.go(2)
    const p0 = k.rigs.of(r), x0 = Math.floor(r.P[0]); void p0; void arm; const z0 = Math.floor(r.P[2]) - 14; k.load(x0, z0, 4); k.build((p) => { for (let z = z0; z < z0 + 4; z++) for (let x = x0 - 2; x <= x0 + 2; x++) p(x, 64, z, k.B.dirt) })
    g.ctl({ gas: 0.5 }); k.go(7); let n = 0; for (let z = z0; z < z0 + 4; z++) for (let x = x0 - 1; x <= x0 + 1; x++) if (k.key(x, 64, z) === 'dirt') n++; expect(n).toBeLessThan(3)
  })
  it('the borer drives a tunnel and keeps the stone', T, async () => {
    const g = await garage('bulldozer_and_tunnel_borer'), { k } = g; k.go(1); const r = g.rigs.find((q) => q.name === 'Tunnel borer')!, x0 = Math.floor(r.P[0]), z0 = Math.floor(r.P[2]) - 14; k.load(x0, z0 - 20, 4); k.build((p) => { for (let y = 64; y < 76; y++) for (let z = z0 - 30; z <= z0; z++) for (let x = x0 - 9; x <= x0 + 9; x++) p(x, y, z, k.B.stone) })
    const d = g.drive(r); g.keys('3'); g.ctl({ gas: 0.5 }); const z = r.P[2]; k.go(25); expect(r.P[2]).toBeLessThan(z - 10); expect(upright(r)).toBeGreaterThan(0.97); void d
    let kept = 0; for (const q of g.find('barrel', r)) for (const s of k.meta.get(q.k)?.items ?? []) if (s) kept += s[1]; expect(kept).toBeGreaterThan(20)
  })
  it('the steam train stays on its rails and coupled together', T, async () => {
    const g = await garage('steam_train', { before: field(-60) }), { k } = g; k.go(2); expect(g.left.filter((l) => !l.startsWith('rail'))).toEqual([]); expect(k.s.said).toEqual([]); for (const q of g.rigs) expect(upright(q)).toBeGreaterThan(0.99); expect(g.rigs.length).toBe(4); expect(k.s.ties.list.length).toBe(3)
    const r = g.rigs.find((q) => q.name === 'Locomotive')!, d = g.drive(r); g.ctl({ gas: 1 }); k.go(4); expect(d.speed).toBeGreaterThan(3); const x = r.P[0]; expect(Math.abs(x - g.rigs[0].P[0])).toBeLessThan(0.3); expect(k.s.ties.list.length).toBe(3)
    g.ctl({ brake: 1 }); k.go(4); expect(Math.abs(d.speed)).toBeLessThan(0.5)
  })
})
