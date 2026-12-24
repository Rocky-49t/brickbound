import { describe, expect, it } from 'vitest'
import { B, stateOf } from '../../src/content/blocks'
import { dye, dyed, emptyLook, lookCol, lookKey, packLook, readLook } from '../../src/engine/looks'
import { colKey } from '../../src/engine/world'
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
