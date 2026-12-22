import { beforeEach, describe, expect, it } from 'vitest'
import { Inventory } from '../../src/game/inventory'
import { searchItems } from '../../src/game/items'
let v: Inventory
const S = (id: string, n: number) => ({ id, n })
beforeEach(() => { v = new Inventory() })
const total = (id: string) => [...v.slots, v.cursor].reduce((a, s) => a + (s?.id === id ? s.n : 0), 0)
describe('inventory', () => {
  it('picks up, merges with overflow and swaps', () => {
    v.slots[0] = S('stone', 40); v.slots[1] = S('stone', 40); v.slots[2] = S('dirt', 5)
    v.left(0); v.left(1)
    expect(v.slots[1]).toEqual(S('stone', 64)); expect(v.cursor).toEqual(S('stone', 16))
    v.left(2); expect(v.cursor).toEqual(S('dirt', 5)); expect(v.slots[2]).toEqual(S('stone', 16))
  })
  it('splits in half rounding up and places singles', () => {
    v.slots[0] = S('stone', 7); v.right(0)
    expect(v.cursor!.n).toBe(4); expect(v.slots[0]!.n).toBe(3)
    v.right(5); v.right(5); expect(v.slots[5]!.n).toBe(2); expect(v.cursor!.n).toBe(2); expect(total('stone')).toBe(7)
    v.right(6); v.right(6); expect(v.cursor).toBeNull()
  })
  it('spreads evenly or one by one, skipping unusable slots', () => {
    v.cursor = S('stone', 10); v.slots[1] = S('dirt', 1); v.slots[2] = S('stone', 63)
    expect([...v.spread([0, 1, 2, 3], 0, false)]).toEqual([[0, 3], [2, 64], [3, 3]])
    v.spread([0, 1, 2, 3], 0); expect(v.cursor!.n).toBe(3); expect(total('stone')).toBe(73)
    v.spread([4, 5], 2); expect(v.slots[4]!.n).toBe(1); expect(v.cursor!.n).toBe(1)
  })
  it('gathers matching items', () => { v.slots[3] = S('stone', 60); v.slots[9] = S('stone', 3); v.cursor = S('stone', 10); v.collect(); expect(v.cursor!.n).toBe(64); expect(v.slots[9]).toBeNull(); expect(v.slots[3]!.n).toBe(9) })
  it('quick moves between hotbar and backpack', () => { v.slots[0] = S('stone', 30); v.slots[12] = S('stone', 50); v.quickMove(0); expect(v.slots[12]!.n).toBe(64); expect(v.slots[9]!.n).toBe(16); expect(v.slots[0]).toBeNull() })
  it('returns the cursor on close and drops only overflow', () => { v.cursor = S('stone', 5); expect(v.close()).toEqual([]); expect(total('stone')).toBe(5); v.slots.fill(S('dirt', 64), 0, 36); v.cursor = S('stone', 5); expect(v.close()).toEqual([S('stone', 5)]) })
  it('keeps tools unstacked', () => { v.give('tool:paint', 2); expect(v.slots.filter((s) => s?.id === 'tool:paint').length).toBe(2); v.cursor = S('tool:paint', 1); v.left(0); expect(v.slots[0]!.n).toBe(1); expect(v.cursor!.n).toBe(1) })
  it('pick reuses, fetches, then creates', () => { v.slots[4] = S('stone', 1); v.pick('stone'); expect(v.selected).toBe(4); v.slots[20] = S('dirt', 2); v.pick('dirt'); expect(v.held).toEqual(S('dirt', 2)); v.pick('sand'); expect(v.held!.id).toBe('sand'); expect(v.slots[4]!.id).toBe('stone') })
  it('survives a save and rejects junk', () => { v.slots[2] = S('stone', 9); const d = JSON.parse(JSON.stringify(v.save())); d[5] = ['nope', 4]; d[6] = ['stone', 9999]; const w = new Inventory(); w.load(d); expect(w.slots[2]).toEqual(S('stone', 9)); expect(w.slots[5]).toBeNull(); expect(w.slots[6]!.n).toBe(64) })
  it('searches by every word', () => { expect(searchItems('oak sta', 'All').map((i) => i.id)).toContain('oak_planks_stairs'); expect(searchItems('oak sta', 'Stone')).toHaveLength(0) })
})
