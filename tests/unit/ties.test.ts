import { describe, expect, it } from 'vitest'
import { B, S } from '../../src/content/blocks'
import { posKey } from '../../src/engine/world'
import { len, spin, sub } from '../../src/motion/math'
import type { Rig } from '../../src/motion/rigs'
import { kit } from './rigkit'

const Y = 64
type K = Awaited<ReturnType<typeof kit>>
const at = (x: number, y: number, z: number) => posKey(x, y, z)
const GAS = { gas: 0.5, steer: 0, up: 0, brake: 0, roll: 0, aim: null, driver: true }
/** A car facing −z with a coupling at its back. */
const car = (k: K, z = 0) => { k.build((put) => { k.box(put, -1, Y + 1, z - 3, 1, Y + 1, z + 3, B.oak_planks); for (const [x, q] of [[-2, -3], [2, -3], [-2, 3], [2, 3]]) put(x, Y + 1, z + q, B.wheel); put(0, Y + 2, z + 2, B.combustion_engine); put(1, Y + 2, z + 2, B.combustion_engine); put(0, Y + 2, z - 2, S('helm', 2)); put(0, Y + 2, z - 1, S('seat', 2)); put(0, Y + 1, z + 4, S('coupling', 4)) }); return k.launch(0, Y + 2, z - 2) }
/** A trailer with a coupling at its front. */
const trailer = (k: K, z: number) => { k.build((put) => { k.box(put, -1, Y + 1, z, 1, Y + 1, z + 5, B.oak_planks); for (const q of [0, 1]) for (const x of [-2, 2]) put(x, Y + 1, z + 2 + q * 2, B.wheel); put(0, Y + 1, z - 1, S('coupling', 5)); put(0, Y + 1, z + 6, S('coupling', 4)); put(0, Y + 2, z + 3, S('helm', 2)) }); return k.launch(0, Y + 2, z + 3) }
const ride = (k: K, r: Rig) => { const c = k.rigs.of(r), i = c.list('seat')[0]; Object.assign(k.who, { x: r.P[0], y: r.P[1], z: r.P[2], flags: 0 }); k.fleet.sit(k.who, ...c.pos(i)) }
/** The blocks of one kind on a vehicle, seen from its helm, moving parts included. */
const seen = (k: K, r: Rig, key: string) => { const c = k.rigs.of(r), h = c.pos(c.list('helm')[0]); return k.rigs.family(r).flatMap((q) => { const o = k.rigs.of(q); return o.list(key).map((i) => { const p = o.pos(i), w = r.local(...q.real(p[0] + 0.5, p[1] + 0.5, p[2] + 0.5)); return [0, 1, 2].map((j) => Math.round((w[j] - h[j] - 0.5) * 10) / 10) }) }).sort((a, b) => a[2] - b[2]) }
const gap = (k: K) => k.s.ties.list.map((t: any) => len(sub(t.ra.real(...t.pa), t.rb.real(...t.pb))))

describe('movers aboard', () => {
  it('what a piston pushed out stays out: driving, set down, launched again, and it still comes back in', async () => {
    const k = await kit(); k.go(0.1); const pis = at(0, Y + 2, 0), lev = at(1, Y + 2, 0)
    k.build((put) => { put(0, Y + 2, 0, S('piston', 2)); put(0, Y + 3, 0, S('chest', 2)); put(1, Y + 2, 0, S('lever', 2)) }); k.s.worldMeta([[lev, { links: [pis] }], [pis, { cfg: { to: 2 } }]])
    const r = car(k); k.go(1); expect(seen(k, r, 'chest')).toEqual([[0, 1, 2]])
    const flip = (q: Rig) => { const c = k.rigs.of(q), [x, y, z] = c.pos(c.list('helm')[0]), p: [number, number, number] = [x + 1, y, z + 2]; expect(k.key(...p)).toBe('lever'); k.build((put) => put(...p, k.w.get(...p) ^ 8)) }
    flip(r); k.go(1.5); expect(seen(k, r, 'chest')).toEqual([[0, 3, 2]])
    ride(k, r); k.s.ctl = { ...GAS }; k.go(4); expect(r.P[2]).toBeLessThan(-6); expect(seen(k, r, 'chest')).toEqual([[0, 3, 2]])
    k.s.ctl = { ...GAS, gas: 0, brake: 1 }; k.go(3); k.fleet.stand(k.who); k.go(1); const c = k.rigs.of(r), hp = c.pos(c.list('helm')[0]), [X, , Z] = r.real(hp[0] + 0.5, hp[1] + 0.5, hp[2] + 0.5).map(Math.floor); expect(k.fleet.dock(k.who, r)).toBe(true); k.go(1); expect(k.rigs.size).toBe(0)
    let h: number[] | null = null; for (let z = Z - 3; z <= Z + 3; z++) for (let x = X - 3; x <= X + 3; x++) for (let y = Y; y < Y + 5; y++) if (k.key(x, y, z) === 'helm') h = [x, y, z]
    expect(h && k.key(h[0], h[1] + 3, h[2] + 2)).toBe('chest'); const again = k.launch(...(h as [number, number, number])); k.go(1); expect(seen(k, again, 'chest')).toEqual([[0, 3, 2]])
    flip(again); k.go(2); expect(seen(k, again, 'chest')).toEqual([[0, 1, 2]])
  })
})
describe('couplings', () => {
  it('join by themselves, and a car pulls two trailers around a bend', async () => {
    const k = await kit(); k.go(0.1); const a = car(k), b = trailer(k, 6), c = trailer(k, 14); k.go(1.5)
    expect(k.s.ties.list).toHaveLength(2); ride(k, a); expect([b.owner, b.towed, c.towed]).toEqual([1, a.id, a.id])
    k.s.ctl = { ...GAS }; k.go(4); expect(b.P[2]).toBeLessThan(-6); for (const g of gap(k)) expect(g).toBeLessThan(0.25)
    k.s.ctl = { ...GAS, gas: 0.3, steer: 0.5 }; k.go(5); for (const g of gap(k)) expect(g).toBeLessThan(0.35)
    for (const r of [a, b, c]) expect(spin(r.O, [0, 1, 0])[1]).toBeGreaterThan(0.95)
    expect(len(sub(a.P, c.P))).toBeGreaterThan(9); k.fleet.stand(k.who); expect(c.owner).toBe(0); k.go(5); expect(len(c.v)).toBeLessThan(0.3)
  })
  it('let go by hand or by a signal, and join again only after they were apart', async () => {
    const k = await kit(); k.go(0.1); const a = car(k), b = trailer(k, 6); k.go(1); expect(k.s.ties.list).toHaveLength(1)
    const q = k.rigs.of(b), i = q.list('coupling').find((j) => k.meta.get(posKey(...q.pos(j)))?.tie !== undefined)!; k.s.ties.use(posKey(...q.pos(i))); expect(k.s.ties.list).toHaveLength(0)
    k.go(1); expect(k.s.ties.list).toHaveLength(0); ride(k, a); k.s.ctl = { ...GAS }; k.go(3); expect(b.P[2]).toBeGreaterThan(6); expect(len(sub(a.P, b.P))).toBeGreaterThan(15)
  })
  it('hold a parked trailer to a coupling that stands on the ground', async () => {
    const k = await kit(); k.go(0.1); k.build((put) => { put(0, Y, 4, B.steel); put(0, Y + 1, 4, S('coupling', 4)) }); const b = trailer(k, 6); k.go(1); expect(k.s.ties.list).toHaveLength(1)
    const z = b.P[2]; b.v = [0, 0, 9]; k.phys.drop(b.id); b.still = 0; k.go(2); expect(Math.abs(b.P[2] - z)).toBeLessThan(0.6)
  })
})
describe('winches', () => {
  const crane = (k: K) => { k.build((put) => { k.box(put, 0, Y, 0, 0, Y + 12, 0, B.steel); k.box(put, 0, Y + 12, 0, 0, Y + 12, 6, B.steel); put(0, Y + 11, 6, S('winch', 3)); put(1, Y + 11, 6, B.combustion_engine); put(1, Y + 12, 6, B.steel); k.box(put, -1, Y + 1, 5, 1, Y + 2, 7, B.oak_planks); put(0, Y + 3, 6, S('helm', 2)); put(0, Y + 1, 6, B.oak_planks) }); return at(0, Y + 11, 6) }
  it('let a hook down, lift a load and set it down again', async () => {
    const k = await kit(); k.go(0.1); const w = crane(k), r = k.launch(0, Y + 3, 6); k.go(1); const G = k.works.signals!, T = k.s.ties, y0 = r.P[1]
    const run = (v: number, sec: number) => { const read = G.vals; read.set(w, v); k.go(sec, () => read.set(w, v)) }
    run(100, 1.2); expect(T.rope(w)).toBeGreaterThan(3); run(100, 2); expect(k.meta.get(w)?.tie).toBeDefined(); expect(T.list).toHaveLength(1)
    run(-100, 2); run(0, 3); expect(r.P[1]).toBeGreaterThan(y0 + 2.5); const y1 = r.P[1]; run(0, 1.5); expect(Math.abs(r.P[1] - y1)).toBeLessThan(0.4)
    run(100, 3); run(0, 1); expect(r.P[1]).toBeLessThan(y0 + 0.5); T.use(w); expect(T.list).toHaveLength(0)
  })
})
