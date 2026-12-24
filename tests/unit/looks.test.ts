import { describe, expect, it } from 'vitest'
import { B, stateOf } from '../../src/content/blocks'
import { dye, dyed, emptyLook, lookCol, lookKey, packLook, readLook } from '../../src/engine/looks'
import { colKey } from '../../src/engine/world'
import { blankFlag, COLORS, dip, flagCost, flagId, flagPixels, inkAt, inkHex, MIXED, mixed, readFlag, type Flag } from '../../src/content/flags'
import { columns, columnsIn, regionOf, swapper } from '../../src/game/editor/ops'
describe('painted colours', () => {
  it('survive being stored, and stay small', () => {
    const l = emptyLook(); for (let i = 0; i < 40; i++) dye(l, i % 3, i, i * 3, i % 2 ? 'savanna' : 'jungle'); dye(l, 0, 7, 7, 'plains'); dye(l, 0, 7, 7, '')
    const r = readLook(packLook(l))!; const name = (q: typeof l) => [...q.at].map((v) => (v ? q.keys[v - 1] : '')); expect(name(r)).toEqual(name(l)); expect(r.keys).not.toContain('plains')
    expect(packLook(emptyLook())).toBe(''); expect(readLook('')).toBeNull(); expect(readLook('plains|1.x9')).toBeNull(); expect(readLook('plains|1500')).toBeNull(); expect(readLook('plains|1192')!.at.every((v) => v === 1)).toBe(true)
  })
  it('belong to a column wherever it is', () => { for (const [x, z] of [[0, 0], [-1, 5], [-40, -7], [90, 3]]) expect(lookCol(lookKey(x, z))).toBe(colKey(x, z)) })
  it('change only what was painted', () => { const own = new Uint8Array(576).fill(50), l = emptyLook(); dye(l, 0, 2, 1, 'desert'); const o = dyed(own, l), i = (8 + 2) * 3; expect([...o.slice(i, i + 3)]).not.toEqual([50, 50, 50]); o.fill(50, i, i + 3); expect(o).toEqual(own); expect(dyed(null, emptyLook()).every((v) => v === 64)).toBe(true) })
})
describe('replacing', () => {
  const to = [{ state: B.brick, weight: 1 }]
  it('every block leaves air, plants and doors alone unless told otherwise', () => {
    const f = swapper('all', to, true, 1), g = swapper('every', to, true, 1)
    expect(f(0, 0, 0, 0)).toBe(-1); expect(f(0, 0, 0, B.stone)).toBe(B.brick); expect(f(0, 0, 0, B.tuft)).toBe(-1); expect(f(0, 0, 0, B.water)).toBe(-1); expect(g(0, 0, 0, B.tuft)).toBe(B.brick); expect(g(0, 0, 0, B.water)).toBe(B.brick)
    expect(f(0, 0, 0, stateOf(B.stone_stairs >> 6, 3))).toBe(stateOf(B.brick_stairs >> 6, 3)); expect(swapper('all', to, false, 1)(0, 0, 0, stateOf(B.stone_stairs >> 6, 3))).toBe(-1)
  })
  it('areas and brushes list their columns', () => { expect([...columnsIn(regionOf([3, 9, 4], [1, 2, 5]))].length).toBe(6); expect([...columns([0, 0, 0], 2, true)].length).toBe(25); expect([...columns([0, 0, 0], 2, false)].length).toBe(9) })
})
describe('mixed colours on flags', () => {
  const w = 30, blank = (): Flag => ({ size: 1, ...blankFlag() })
  it('are kept in the design and cost the nearest dye', () => {
    const q = dip(blank(), mixed('#f04a1e'))!; q.f.px[5] = q.n; const r = dip(q.f, mixed('#123456'))!; r.f.px[w * 3] = r.n
    const back = readFlag(flagId(r.f))!; expect(inkHex(inkAt(back, 5))).toBe('#f04a1e'); expect(inkHex(inkAt(back, w * 3))).toBe('#123456'); expect(inkAt(back, 0)).toBe(0)
    const d = flagPixels(back); expect([...d.slice(20, 24)]).toEqual([0xf0, 0x4a, 0x1e, 255]); expect(flagCost(back).length).toBeGreaterThan(2)
    expect(mixed(COLORS[4].hex)).toBe(4)
  })
  it('have a limit, and colours painted over make room again', () => {
    let f = blank(); for (let i = 0; i < MIXED; i++) { const q = dip(f, 0x1000000 | (i * 9001 + 77))!; q.f.px[i] = q.n; f = q.f }
    expect(dip(f, 0x1abcdef)).toBeNull(); expect(flagId(f).length).toBeLessThan(1500); expect(readFlag(flagId(f))!.own!.length).toBe(MIXED)
    f.px[3] = 0; const q = dip(f, 0x1abcdef)!; q.f.px[3] = q.n; expect(inkHex(inkAt(q.f, 3))).toBe('#abcdef'); expect(inkAt(q.f, 40)).toBe(0x1000000 | (40 * 9001 + 77))
  })
  it('of a wild picture still fit an item', () => { let f = blank(); for (let i = 0; i < MIXED; i++) f = dip(f, 0x1000000 | ((Math.imul(i + 1, 2654435761) >>> 8) & 0xffffff))!.f; f.px = Uint8Array.from({ length: 600 }, (_, i) => (Math.imul(i + 7, 2654435761) >>> 9) % 64); const id = flagId(f); expect(id.length).toBeLessThan(1400); expect(readFlag(id)).not.toBeNull() })
  it('leave no pattern in one colour', () => { const d = flagPixels({ tall: false, px: new Uint8Array(600).fill(7) }); expect(new Set(Array.from({ length: 600 }, (_, i) => d.slice(i * 4, i * 4 + 3).join())).size).toBe(1) })
})
