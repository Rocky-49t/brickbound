import { describe, expect, it } from 'vitest'
import { B, S } from '../../src/content/blocks'
import { decodeWorld, encodeWorld, noExtras } from '../../src/net/codec'
import { keyPos, posKey, slotAt, slotOf, YARD } from '../../src/engine/world'
import { principal } from '../../src/motion/physics'
import { gather, setBond } from '../../src/motion/gather'
import { about, qmul, quarter, spin, unspin } from '../../src/motion/math'
import { kit } from './rigkit'

describe('the yard', () => {
  it('gives every slot a place of its own and finds it again', () => {
    for (const id of [1, 2, 4, 5, 9, 100, 2047, 4000]) { const [x, z] = slotAt(id); for (const [i, k] of [[0, 0], [255, 0], [0, 255], [255, 255], [96, 100]]) expect(slotOf(x + i, z + k)).toBe(id); const k = posKey(x + 255, 200, z + 3); expect(keyPos(k)).toEqual([x + 255, 200, z + 3]) }
    expect(slotOf(5, 5)).toBe(0); expect(slotOf(YARD - 1, 0)).toBe(0)
  })
  it('finds the main axes of anything', () => {
    const t = [500, 300, 700, 40, -60, 25], [I, q] = principal(t), M = (v: [number, number, number]) => { const l = unspin(q, v); return spin(q, [l[0] * I[0], l[1] * I[1], l[2] * I[2]]) }
    const a = M([1, 0, 0]), b = M([0, 1, 0]), c = M([0, 0, 1])
    for (const [x, y] of [[a[0], 500], [b[1], 300], [c[2], 700], [a[1], 40], [a[2], -60], [b[2], 25]]) expect(x).toBeCloseTo(y, 2)
  })
})

describe('launching', () => {
  it('takes what was built and leaves the land, and sets it down again as it was', async () => {
    const k = await kit()
    k.build((p) => { k.box(p, 2, 64, 2, 6, 64, 8, B.oak_planks); p(4, 65, 6, S('helm', 0)); p(3, 65, 3, S('chest', 1)); p(5, 65, 3, S('oak_stairs' in B ? 'oak_stairs' : 'oak_planks_stairs', 2)); p(4, 64, 9, S('torch', 0)) })
    k.setMeta([[posKey(3, 65, 3), { items: [['apple', 3]] }]])
    const r = k.launch(4, 65, 6), n = k.rigs.of(r).n
    expect(n).toBe(35 + 4); expect(k.key(4, 64, 4)).toBe('air'); expect(k.key(4, 63, 4)).toBe('grass')
    const c = k.rigs.of(r), i = c.list('chest')[0], at = c.pos(i)
    expect(k.meta.get(posKey(...at))?.items?.[0]).toEqual(['apple', 3]); expect(k.meta.has(posKey(3, 65, 3))).toBe(false)
    expect(r.real(...c.mid(i)).map((v) => Math.floor(v))).toEqual([3, 65, 3])
    // It rests on the ground, then goes back into the grid, a quarter turn further.
    k.run(2); expect(Math.abs(r.P[1] - 64.75 - 0.25)).toBeLessThan(0.3)
    r.q = qmul(about([0, 1, 0], -Math.PI / 2 + 0.1), r.q); expect(quarter(r.q)).toBe(1); r.v = [0, 0, 0]; r.w = [0, 0, 0]; k.phys.throw(k.phys.held.get(r.id)!); k.rigs.settle()
    expect(k.fleet.dock(k.who, r)).toBe(true); expect(k.rigs.size).toBe(0)
    let planks = 0, chest = 0; for (let x = -4; x < 14; x++) for (let z = -4; z < 14; z++) for (let y = 64; y < 67; y++) { const key = k.key(x, y, z); if (key === 'oak_planks') planks++; if (key === 'chest') { chest++; expect(k.meta.get(posKey(x, y, z))?.items?.[0]).toEqual(['apple', 3]) } }
    expect([planks, chest]).toEqual([35, 1]); expect(k.w.changes().size).toBeLessThan(6)
  })
  it('is held together by glue and parted by the brush', async () => {
    const k = await kit()
    k.build((p) => { k.box(p, 0, 64, 0, 3, 64, 0, B.brick); p(0, 66, 0, B.brick) })
    const all = () => gather(k.w, k.meta, [[0, 64, 0]]).cells.length
    expect(all()).toBe(4)
    k.setMeta(setBond(k.meta, 1, 64, 0, 0, -1)); expect(all()).toBe(2)
    k.setMeta(setBond(k.meta, 1, 64, 0, 0, 0)); expect(all()).toBe(4); expect(k.meta.size).toBe(0)
    k.setMeta(setBond(k.meta, 0, 64, 0, 3, 1)); expect(all()).toBe(5) // even a piece of the land, if it is glued
  })
  it('leaves the wall it was set down against where it is, but takes what is built onto it later', async () => {
    const k = await kit()
    k.build((p) => { k.box(p, 0, 66, 0, 3, 66, 3, B.oak_planks); p(1, 67, 1, S('helm', 2)); k.box(p, 0, 64, 5, 3, 68, 5, B.brick) })
    const r = k.launch(1, 67, 1)!, n = k.rigs.of(r).n; r.P = [r.P[0], r.P[1], r.P[2] + 1]; expect(n).toBe(17); expect(k.fleet.dock(k.who, r)).toBe(true); expect(k.key(1, 67, 2)).toBe('helm')
    const all = () => gather(k.w, k.meta, [[1, 67, 2]]).cells.length; expect(all()).toBe(n)
    k.build((p) => p(0, 67, 4, B.oak_planks)); expect(all()).toBe(n + 1 + 20) // this one touches the wall
    k.build((p) => { p(0, 67, 4, 0); p(1, 66, 5, 0) }); k.setMeta([[posKey(1, 66, 5), null]]); expect(all()).toBe(n); k.build((p) => p(1, 66, 5, B.brick)); expect(all()).toBe(n + 20)
  })
  it('does not take the road a car stands on', async () => {
    const k = await kit()
    k.build((p) => { k.box(p, -8, 64, -8, 8, 64, 8, B.asphalt); for (const [x, z] of [[0, 0], [3, 0], [0, 4], [3, 4]]) p(x, 65, z, S('wheel', 0)); k.box(p, 0, 66, 0, 3, 66, 4, B.steel); p(1, 67, 2, S('helm', 0)) })
    expect(k.rigs.of(k.launch(1, 67, 2)).n).toBe(25)
  })
  it('saves and loads', async () => {
    const k = await kit()
    k.build((p) => { k.box(p, 0, 70, 0, 4, 70, 4, B.steel); p(2, 71, 2, S('helm', 0)) })
    const r = k.launch(2, 71, 2); k.run(0.5)
    const d = decodeWorld(encodeWorld(k.w, { ...noExtras(), meta: k.meta, rigs: [...k.rigs].map((q) => q.save()) }))
    expect(d.rigs![0].id).toBe(r.id); let n = 0; for (const c of d.mods.values()) n += c.idx.length; expect(n).toBe(26)
  })
})
describe('bodies', () => {
  it('fall, land and come to rest; walls stop them', async () => {
    const k = await kit()
    k.build((p) => { k.box(p, 0, 70, 0, 4, 71, 8, B.oak_planks, true); p(2, 71, 2, S('helm', 0)); k.box(p, -6, 64, 30, 12, 72, 30, B.stone_brick) })
    const r = k.launch(2, 71, 2); k.run(3)
    expect(r.box[1] - r.pv[1] + r.P[1]).toBeCloseTo(64, 1)
    let far = 0
    for (let i = 0; i < 240; i++) { r.v = [0, r.v[1], 25]; k.phys.throw(k.phys.held.get(r.id)!); k.phys.step(1 / 60, [r], []); k.rigs.settle(); far = Math.max(far, r.real(r.pv[0], r.pv[1], r.box[5])[2]) }
    expect(far).toBeGreaterThan(29); expect(far).toBeLessThan(30.4)
  })
})
