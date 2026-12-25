import { describe, expect, it } from 'vitest'
import { S, stateOf, byKey } from '../../src/content/blocks'
import { moveBody } from '../../src/engine/physics'
import { posKey } from '../../src/engine/world'
import type { Slots } from '../../src/net/codec'
import { kit, shop } from './rigkit'

// Rotations: 0 runs to +z, 1 to −x, 2 to −z, 3 to +x. Plus 4 rises, plus 8 falls.
const Y = 70, belt = (v: number) => stateOf(byKey.get('belt')!.id, v), chute = (v: number) => stateOf(byKey.get('chute')!.id, v)
type K = Awaited<ReturnType<typeof kit>>
const here = async (f: (p: (x: number, y: number, z: number, s: number) => void) => void) => { const k = await shop(await kit()); k.build((p) => { for (let x = -12; x <= 12; x++) for (let z = -12; z <= 12; z++) p(x, Y - 1, z, S('stone')); f(p) }); if (!k.works.signals) k.works.start(); return k }
const fill = (k: K, at: [number, number, number], ...l: [string, number][]) => { const it = k.s.sim.stock(...at).slice() as Slots; l.forEach((e, i) => (it[i] = e)); k.s.sim.restock(...at, it) }
const has = (k: K, at: [number, number, number], id: string) => (k.s.sim.stock(...at) as Slots).reduce((a, e) => a + (e?.[0] === id ? e[1] : 0), 0)
const riding = (k: K) => { let n = 0; for (const l of k.works.belts.cells.values()) for (const c of l) n += c.c; return n }
const lying = (k: K, id: string) => [...k.s.drops.values()].reduce((a: number, d: any) => a + (d.id === id ? d.n : 0), 0) as number

describe('belts', () => {
  it('carry things from chest to chest, around a corner, up and down, and lose nothing', async () => {
    const k = await here((p) => {
      p(-6, Y, 0, S('chest')); for (let x = -5; x < 0; x++) p(x, Y, 0, belt(3)); p(0, Y, 0, belt(0)); p(0, Y, 1, belt(0)); p(0, Y, 2, belt(4)); p(0, Y + 1, 3, belt(0)); p(0, Y + 1, 4, belt(0)); p(0, Y, 5, belt(8)); p(0, Y, 6, belt(0)); p(0, Y, 7, S('chest')); p(-3, Y, 1, S('battery'))
    })
    fill(k, [-6, Y, 0], ['cobblestone', 30], ['iron_ingot', 7]); k.go(1.2); expect(riding(k)).toBeGreaterThan(4); expect(has(k, [-6, Y, 0], 'cobblestone') + riding(k) + has(k, [0, Y, 7], 'cobblestone')).toBeGreaterThanOrEqual(30)
    k.go(16); expect(has(k, [0, Y, 7], 'cobblestone')).toBe(30); expect(has(k, [0, Y, 7], 'iron_ingot')).toBe(7); expect(riding(k)).toBe(0); expect(k.s.drops.size).toBe(0)
  })
  it('stand still without power or with a signal of 0, and queue up in front of a full chest', async () => {
    const k = await here((p) => { p(-3, Y, 0, S('chest')); for (let x = -2; x < 3; x++) p(x, Y, 0, belt(3)); p(3, Y, 0, S('barrel')); p(1, Y, 1, S('lever', 2)) })
    fill(k, [-3, Y, 0], ['dirt', 64], ['dirt', 64]); k.go(2); expect(riding(k)).toBe(0)
    k.build((p) => p(-1, Y, -1, S('battery'))); k.s.sim.restock(3, Y, 0, Array.from({ length: 27 }, () => ['dirt', 64])); k.go(8)
    const n = riding(k); expect(n).toBeGreaterThan(40); k.go(2); expect(riding(k)).toBe(n); for (const l of k.works.belts.cells.values()) for (let i = 1; i < l.length; i++) expect(l[i - 1].t - l[i].t).toBeGreaterThan(0.29)
    k.s.sim.restock(3, Y, 0, new Array(27).fill(null)); k.go(12); expect(has(k, [3, Y, 0], 'dirt')).toBe(128)
    // A cable to one piece holds up everything behind it.
    k.s.worldMeta([[posKey(1, Y, 1), { links: [posKey(1, Y, 0)] }]]); fill(k, [-3, Y, 0], ['sand', 20]); k.go(8); expect(has(k, [3, Y, 0], 'sand')).toBe(0); k.build((p) => p(1, Y, 1, S('lever', 10))); k.go(8); expect(has(k, [3, Y, 0], 'sand')).toBe(20)
  })
  it('feed a machine and take away what it makes', async () => {
    const k = await here((p) => { p(-4, Y, 0, S('chest')); for (let x = -3; x < 0; x++) p(x, Y, 0, belt(3)); p(0, Y, 0, S('crusher', 3)); for (let x = 1; x < 4; x++) p(x, Y, 0, belt(3)); p(4, Y, 0, S('chest')); p(0, Y, 1, S('battery')); p(1, Y, 1, S('battery')) })
    fill(k, [-4, Y, 0], ['raw_iron', 4], ['stick', 3]); k.go(24); expect(has(k, [4, Y, 0], 'iron_dust')).toBe(8); expect(k.s.sim.stock(0, Y, 0).some((e: any) => e?.[0] === 'stick')).toBe(false); expect(riding(k)).toBe(3)
  })
  it('drop things off their end, pick up what lands on them, and spill when broken', async () => {
    const k = await here((p) => { for (let x = -3; x < 0; x++) p(x, Y + 2, 0, belt(3)); for (let z = -1; z < 5; z++) p(0, Y, z, belt(0)); p(-2, Y + 2, 1, S('battery')); p(1, Y, 1, S('battery')); for (let z = -2; z < 6; z++) { p(-1, Y, z, S('glass')); p(1, Y, z, z === 1 ? S('battery') : S('glass')) } p(0, Y, 5, S('chest')) })
    k.s.spill('apple', 5, -2.5, Y + 3, 0.5); k.go(9); expect(has(k, [0, Y, 5], 'apple')).toBe(5)
    k.s.spill('bone', 3, -2.5, Y + 3, 0.5); k.go(1); expect(riding(k)).toBe(3); k.build((p) => { for (let x = -3; x < 0; x++) p(x, Y + 2, 0, 0) }); k.go(0.1); expect(riding(k)).toBe(0); expect(lying(k, 'bone')).toBe(3)
  })
  it('carry whoever stands on them', async () => {
    const k = await here((p) => { for (let x = -5; x < 5; x++) p(x, Y, 0, belt(3)); p(0, Y, 1, S('battery')) }); k.go(0.2)
    const b = { x: -4, y: Y + 0.32, z: 0.5, vx: 0, vy: 0, vz: 0, w: 0.6, h: 1.8, ground: true }; for (let i = 0; i < 120; i++) { b.vy -= 0.4; moveBody(k.w, b, 1 / 60, 0.6) } expect(b.x).toBeCloseTo(0, 0); expect(b.y).toBeCloseTo(Y + 5 / 16, 2)
  })
  it('go along on a vehicle, and are written down with the world', async () => {
    const k = await here((p) => { p(0, Y, 0, S('helm', 2)); for (let z = 1; z < 6; z++) p(0, Y, z, belt(0)); p(0, Y, 6, S('chest')); p(1, Y, 2, S('battery')) })
    k.works.belts.put(posKey(0, Y, 1), 'gold_ingot', 2, 0, 0.1, -1); k.go(0.5); k.works.belts.stow(); const m = [...k.meta].filter(([, q]) => q.load); expect(m.length).toBe(1); expect(m[0][1].load![0].slice(0, 2)).toEqual(['gold_ingot', 2])
    k.works.belts.load(); expect(riding(k)).toBe(2); const r = k.launch(0, Y, 0); expect(riding(k)).toBe(2); k.go(4); const c = [...k.rigs.of(r).list('chest')][0], at = k.rigs.of(r).pos(c); expect(has(k, at as any, 'gold_ingot')).toBe(2); expect(k.s.drops.size).toBe(0)
  })
})
describe('chutes', () => {
  it('empty a chest from below, collect from the ground, and hand on to belts', async () => {
    const k = await here((p) => { p(0, Y + 3, 0, S('chest')); p(0, Y + 2, 0, chute(3)); p(0, Y + 1, 0, chute(3)); p(0, Y, 0, belt(3)); p(1, Y, 0, belt(3)); p(2, Y, 0, S('chest')); p(0, Y, 1, S('battery')); p(-5, Y, -5, chute(3)); p(-5, Y - 1, -5, S('barrel')) })
    fill(k, [0, Y + 3, 0], ['coal', 21]); k.s.spill('bone', 4, -4.6, Y + 1.4, -4.8); k.go(8); expect(has(k, [2, Y, 0], 'coal')).toBe(21); expect(has(k, [-5, Y - 1, -5], 'bone')).toBe(4)
  })
  it('sort: a chute under a belt takes only what it is told to', async () => {
    const k = await here((p) => { p(-4, Y + 1, 0, S('chest')); for (let x = -3; x < 4; x++) p(x, Y + 1, 0, belt(3)); p(4, Y + 1, 0, S('chest')); p(0, Y, 0, chute(0)); p(1, Y, 0, S('barrel')); p(-1, Y, 0, chute(3)); p(-1, Y - 1, 0, S('barrel')); p(-2, Y, 0, S('battery')) })
    // One of them points sideways and is not under the mouth of anything: it stays empty.
    k.s.worldMeta([[posKey(-1, Y, 0), { cfg: { only: ['iron_ingot', 'gold_ingot'] } }]]); fill(k, [-4, Y + 1, 0], ['iron_ingot', 9], ['dirt', 12], ['gold_ingot', 5]); k.go(16)
    expect([has(k, [-1, Y - 1, 0], 'iron_ingot'), has(k, [-1, Y - 1, 0], 'gold_ingot'), has(k, [-1, Y - 1, 0], 'dirt'), has(k, [4, Y + 1, 0], 'dirt'), has(k, [4, Y + 1, 0], 'iron_ingot')]).toEqual([9, 5, 0, 12, 0])
  })
  it('let everything through but what is on the list, and shut on a signal of 0', async () => {
    const k = await here((p) => { p(0, Y + 2, 0, S('chest')); p(0, Y + 1, 0, chute(3)); p(0, Y, 0, S('furnace')); p(1, Y + 1, 0, S('lever', 0)) })
    k.s.worldMeta([[posKey(0, Y + 1, 0), { cfg: { only: ['dirt'], but: 'yes' } }], [posKey(1, Y + 1, 0), { links: [posKey(0, Y + 1, 0)] }]]); fill(k, [0, Y + 2, 0], ['dirt', 9], ['raw_iron', 6], ['coal', 5]); k.go(3); expect(k.s.sim.stock(0, Y, 0)).toEqual([null, null, null])
    k.build((p) => p(1, Y + 1, 0, S('lever', 8))); k.go(6); expect(k.s.sim.stock(0, Y, 0).slice(0, 2)).toEqual([['raw_iron', 6], ['coal', 5]]); expect(has(k, [0, Y + 2, 0], 'dirt')).toBe(9)
  })
})
