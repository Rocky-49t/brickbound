import { expect, test } from 'vitest'
import { blocks } from '../../src/content/blocks'
import { ASSETS, GROUPS } from '../../src/game/editor/assets'
import { SKIP } from '../../src/game/editor/ops'

test('every built-in asset draws real blocks at a sensible size', () => {
  expect(ASSETS.length).toBeGreaterThanOrEqual(80)
  expect(new Set(ASSETS.map((a) => a.id)).size).toBe(ASSETS.length)
  for (const a of ASSETS) for (const seed of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]) {
    let c; try { c = a.make(seed) } catch (e) { throw new Error(`${a.name}: ${e}`) }
    const n = c.data.filter((s) => s !== SKIP && s !== 0).length
    expect(GROUPS, a.name).toContain(a.group)
    expect(n, a.name).toBeGreaterThan(0)
    expect(Math.max(...c.size), a.name).toBeLessThanOrEqual(90)
    for (const s of c.data) if (s !== SKIP && !blocks[s >> 6]) throw new Error(a.name + ' has an unknown block')
  }
})
