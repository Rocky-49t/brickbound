import { describe, expect, it } from 'vitest'
import type { Rig } from '../../src/motion/rigs'
import type { V3 } from '../../src/motion/math'
import { shelve } from './designs'
import { garage, lake, upright } from './garage'

const T = { timeout: 120000 }
/** The aircraft carrier on a wide lake, with the planes that belong to it. */
async function atSea(z0 = -420) {
  const g = await garage(shelve('aircraft-carrier'), { before: lake(z0, 60, 120) }), { k } = g, n = (r: Rig) => k.rigs.of(r).n, S = g.rigs.reduce((a, b) => (n(a) > n(b) ? a : b)), plane = (name: string) => g.rigs.find((r) => r.name === name)!
  /** A place on the ship as it was drawn: the middle is 0, the top of the flight deck 12. */
  const on = (x: number, y: number, z: number): V3 => S.real(S.box[0] + 25.5 + x, S.box[1] + 7 + y, S.box[2] + 75.5 + z)
  /** And where something is, seen the same way. */
  const seen = (r: Rig): V3 => { const p = S.local(...r.P); return [p[0] - S.box[0] - 25.5, p[1] - S.box[1] - 7, p[2] - S.box[2] - 75.5] }
  const set = (r: Rig, p: V3, v: V3 = [0, 0, 0]) => { r.p = p; r.q = [0, 0, 0, 1]; r.v = v; r.w = [0, 0, 0]; r.still = 0; k.rigs.settle(); const h = k.phys.held.get(r.id); if (h) k.phys.throw(h) }
  /** Blocks aboard one of them, moving parts included. */
  const all = (r: Rig) => [...k.rigs.family(r)].reduce((c, q) => c + n(q), 0)
  return { ...g, k, S, all, plane, on, seen, set }
}

describe('the aircraft carrier', () => {
  it('floats level, carries its planes, sails and turns', T, async () => {
    const g = await atSea(-600), { k, S } = g, n = g.all(S); expect(g.left).toEqual([]); expect(g.count).toBe(g.solid); k.go(10)
    expect(upright(S)).toBeGreaterThan(0.9995); expect(Math.abs(g.on(0, 0, 0)[1] - 64)).toBeLessThan(0.5); expect(g.rigs.length).toBe(3); const jet = g.plane('Jet'), was = g.seen(jet), d = g.drive(S)
    expect(d.kind).toBe('water'); g.ctl({ gas: 1 }); k.go(25); expect(d.speed).toBeGreaterThan(4); g.ctl({ gas: 1, steer: 1 }); const a = S.O[1]; k.go(14); expect(Math.abs(S.O[1] - a)).toBeGreaterThan(0.05); expect(upright(S)).toBeGreaterThan(0.998)
    g.seen(jet).forEach((v, i) => expect(Math.abs(v - was[i])).toBeLessThan(1.5)); expect(g.all(S)).toBe(n)
  })
  it('takes a plane up to the flight deck and down again', T, async () => {
    const g = await atSea(), { k, S } = g, f = g.plane('Fighter'), n = g.all(f); g.drive(S); k.go(8); g.keys('2'); k.go(8); const h = g.seen(f); g.set(f, g.on(-1.5, h[1] + 0.2, 14)); k.go(2); const low = g.seen(f); expect(Math.abs(low[1] - h[1])).toBeLessThan(0.4)
    g.keys('2'); k.go(9); const top = g.seen(f); expect(top[1] - low[1]).toBeGreaterThan(11.5); expect(top[1] - low[1]).toBeLessThan(12.5); expect(Math.hypot(top[0] - low[0], top[2] - low[2])).toBeLessThan(1); expect(upright(f)).toBeGreaterThan(0.99)
    g.keys('2'); k.go(9); expect(Math.abs(g.seen(f)[1] - low[1])).toBeLessThan(0.4); expect(g.all(f)).toBe(n)
  })
  it('throws a jet off its bow, unless it is held', T, async () => {
    const g = await atSea(), { k, S } = g, jet = g.plane('Jet'); k.go(6); g.drive(S); g.keys('5'); k.go(1); const d = g.drive(jet), at = g.seen(jet)[2]
    g.ctl({ gas: 1, aim: [0, 0.2] }); k.go(0.5); expect(d.flung).toBe(0); g.ctl({ brake: 1 }); k.go(3); g.drive(S); g.keys('5'); k.go(1); g.set(jet, g.on(-7, g.seen(jet)[1] + 0.05, at)); g.drive(jet); const n = g.all(jet)
    let deck = 1e9, off = 0; g.ctl({ gas: 1, aim: [0, 0.2] }); k.go(8, () => { const p = g.seen(jet); if (p[2] < -75) { if (!off) off = d.speed; deck = Math.min(deck, p[1]) } }); expect(off).toBeGreaterThan(34); expect(deck).toBeGreaterThan(12); expect(g.seen(jet)[1]).toBeGreaterThan(35); expect(g.all(jet)).toBe(n)
  })
  for (const [name, way] of [['Fighter', 0], ['Jet', 8]] as const) it(`stops a ${name.toLowerCase()} that lands on it ${way ? 'under way' : 'at anchor'}`, T, async () => {
    const g = await atSea(-700), { k, S } = g, r = g.plane(name); k.go(6); const gear = g.seen(r)[1] - (name === 'Jet' ? 12 : 0), h = k.phys.held; for (const q of g.rigs) if (q !== S && q !== r) k.fleet.remove(q)
    const sail = () => { if (!way) return; S.v[2] = -way; k.phys.throw(h.get(S.id)!) }, d = g.drive(r), n = g.all(r); g.set(r, g.on(-7, 12 + gear + 22, 230), [0, 0, -27]); let touch = 0, stop = 0, hooked = false
    k.go(28, () => { sail(); const p = g.seen(r), want = 13 + gear + Math.max(0, p[2] - 45) * 0.1; hooked ||= !!d.hook
      if (!touch) { g.ctl({ gas: Math.max(0, Math.min(1, (27 - d.speed) * 0.4 + 0.3)), aim: [0, p[2] < 53 ? -0.02 : -0.1 + Math.max(-0.12, Math.min(0.15, (want - p[1]) * 0.03))] }); if (d.grounded) touch = p[2] } else { g.ctl({ brake: 1, aim: [0, 0] }); if (!stop && d.speed < way + 0.4) stop = p[2] } })
    const p = g.seen(r); expect(touch).toBeGreaterThan(30); expect(touch).toBeLessThan(74); expect(hooked).toBe(true); expect(touch - stop).toBeLessThan(34); expect(Math.abs(p[2] - stop)).toBeLessThan(6); expect(Math.abs(p[0] + 7)).toBeLessThan(3); expect(Math.abs(p[1] - 12 - gear)).toBeLessThan(0.6); expect(upright(r)).toBeGreaterThan(0.99); expect(g.all(r)).toBe(n)
  })
})
