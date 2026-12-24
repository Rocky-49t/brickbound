import { describe, expect, it } from 'vitest'
import { place } from './presetkit'

describe('contraptions work as they are placed', () => {
  for (const turns of [0, 1]) it(`the glass door opens for a player and closes behind them, turned ${turns} times`, async () => {
    const q = await place('automatic_glass_door', { turns }); expect(q.key(3, 1, 1)).toBe('glass_pane')
    q.stand(4, 0, -3); q.k.go(1.2); expect(q.key(4, 1, 1)).toBe('air'); expect(q.key(5, 1, 1)).toBe('air'); expect(q.key(1, 1, 1)).toBe('glass_pane'); expect(q.key(8, 1, 1)).toBe('glass_pane')
    q.stand(4, 0, 30); q.k.go(3); expect(q.key(4, 1, 1)).toBe('glass_pane'); expect(q.key(1, 1, 1)).toBe('air')
  })
  it('the castle gate lowers the bridge, then lifts the portcullis, and closes again', async () => {
    const q = await place('drawbridge_gate'); q.lever(-3, 1, 4, true); q.k.go(0.5); expect(q.val(1, 7, 3)).toBe(100); q.k.go(8)
    expect(q.key(0, -1, -7)).toMatch(/planks/); expect(q.key(0, 3, -1)).toBe('air'); expect(q.key(0, 0, 1)).toBe('air'); expect(q.key(0, 4, 1)).toBe('steel_fence')
    q.lever(-3, 1, 4, false); q.k.go(9); expect(q.key(0, 3, -1)).toMatch(/planks/); expect(q.key(0, 0, 1)).toBe('steel_fence')
  })
  for (const turns of [0, 3]) it(`the secret bookshelf goes back and aside, and returns, turned ${turns} times`, async () => {
    const q = await place('secret_bookshelf', { turns }); expect(q.key(4, 1, 0)).toBe('shelf'); q.lever(7, 2, -2, true); q.k.go(4)
    expect(q.key(4, 1, 0)).toBe('air'); expect(q.key(4, 1, 1)).toBe('air'); expect(q.key(7, 1, 1)).toBe('shelf'); q.lever(7, 2, -2, false); q.k.go(4)
    expect(q.key(4, 1, 0)).toBe('shelf'); expect(q.key(7, 1, 1)).toBe('air'); expect(q.k.rigs.size).toBe(0); q.lever(7, 2, -2, true); q.k.go(4); expect(q.key(7, 1, 1)).toBe('shelf')
  })
  it('the vault opens for the right code only, and calls for help after three wrong ones', async () => {
    const q = await place('vault'); for (let i = 0; i < 3; i++) { expect(q.val(6, 6, 0)).toBe(0); q.press(5, 1, -1); q.k.go(3) } expect(q.val(6, 6, 0)).toBe(100); expect(q.key(0, 2, 0)).toBe('brass')
    q.press(8, 1, 1); q.k.go(3); expect(q.val(6, 6, 0)).toBe(0)
    q.lever(5, 2, -1, true); q.lever(7, 2, -1, true); q.press(5, 1, -1); q.k.go(7); expect(q.key(0, 2, 0)).toBe('air'); expect(q.key(-3, 2, -3)).toBe('brass')
    q.press(7, 1, -1); q.k.go(7); expect(q.key(0, 2, 0)).toBe('brass'); expect(q.key(0, 2, -2)).toBe('brass')
  })
  it('the elevator goes where it is called, and only the door in front of it opens', async () => {
    const q = await place('elevator'), open = (y: number) => !!(q.get(2, y, 0) & 4); q.k.go(0.5); expect([0, 5, 10, 15].map(open)).toEqual([true, false, false, false])
    q.press(3, 11, -1); q.k.go(4.5); expect(q.key(2, 9, 2)).toBe('walnut_planks'); expect([0, 5, 10, 15].map(open)).toEqual([false, false, true, false])
    q.press(1, 11, 2); q.k.go(4); expect(open(0)).toBe(true); q.press(3, 2, 2); q.k.go(5); expect(open(15)).toBe(true)
  })
  it('the garage opens by radio, and its plate turns', async () => {
    const q = await place('garage'); q.press(8, 1, -1); q.k.go(2.5); expect(q.key(4, 1, 1)).toBe('air'); expect(q.key(4, 5, 1)).toBe('aluminum'); q.k.go(8); expect(q.key(4, 1, 1)).toBe('aluminum')
    q.press(8, 1, 7); q.k.go(1.5); const r = [...q.k.rigs]; expect(r).toHaveLength(1); expect(r[0].t).toBeGreaterThan(20); q.k.go(5); expect(q.k.rigs.size).toBe(0)
  })
})
