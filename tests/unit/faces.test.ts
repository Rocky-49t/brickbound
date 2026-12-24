import { expect, it } from 'vitest'
import { boxesOf, blocks, stateOf } from '../../src/content/blocks'
import { oneThing } from '../../src/engine/mesher'
/** Where faces are left out, both boxes really touch there with the same outline. */
it('leaves out only faces that touch each other inside doors and beds', () => {
  let n = 0
  for (const b of blocks) if (['door', 'door1', 'trapdoor', 'trapdoor1', 'bed', 'bed2'].includes(b.shape)) for (let v = 0; v < 64; v++) for (let q = 0; q < 64; q++) for (let dir = 0; dir < 6; dir++) {
    const s = stateOf(b.id, v), t = stateOf(b.id, q); if (!oneThing(s, t, dir)) continue
    const a = dir >> 1, pos = !(dir & 1), side = (st: number, hi: boolean) => boxesOf(st, 0).filter((x) => (hi ? x[a + 3] === 16 : x[a] === 0)).map((x) => [0, 1, 2].filter((i) => i !== a).flatMap((i) => [x[i], x[i + 3]]).join()).sort().join(';')
    n++; if (side(s, pos) !== side(t, !pos)) expect(`${b.key} ${v} ${q} ${dir} ${side(s, pos)} | ${side(t, !pos)}`).toBe('')
  }
  expect(n).toBeGreaterThan(1000)
})
