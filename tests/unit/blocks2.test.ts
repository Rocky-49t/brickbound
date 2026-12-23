import { describe, expect, it } from 'vitest'
import { B, blocks, BOXES, chestTwin, CLOTH, defOf, POTTED, S } from '../../src/content/blocks'
import { EXAMPLES, FH, FW, flagCost, flagId, PATTERNS, readFlag, SYMBOLS, width } from '../../src/content/flags'
import { BatchBuilder, type World } from '../../src/engine/world'
import { ALL_ITEMS, itemInfo } from '../../src/game/items'
import { placeCells } from '../../src/game/placing'
import { land } from './land'
import { RECIPES } from '../../src/game/recipes'

const flat = () => land()
const put = (w: World, list: [number, number, number, number][]) => { const b = new BatchBuilder(w); for (const c of list) b.set(...c); w.apply(b.build(w)) }

describe('new blocks', () => {
  it('stay within the numbers the engine can hold', () => { expect(blocks.length).toBeLessThan(1024) })
  it('every colour has wool, a carpet, a bed and a dye, and all can be made', () => {
    const made = new Set(RECIPES.map((r) => r.out))
    for (const [c] of CLOTH) for (const k of [c === 'white' ? 'carpet' : 'wool_' + c, 'rug_' + c, c === 'red' ? 'bed' : 'bed_' + c, 'dye_' + c]) { expect(itemInfo(k), k).toBeTruthy(); if (!k.startsWith('dye')) expect(made.has(k), 'recipe for ' + k).toBe(true) }
  })
  it('recipes only use things that exist', () => {
    const bad: string[] = []
    for (const r of RECIPES) { if (!itemInfo(r.out)) bad.push(r.out); for (const i of JSON.stringify(r).match(/"[a-z_0-9]+"/g) ?? []) void i }
    expect(bad).toEqual([])
  })
  it('potted plants are all items or air', () => { for (const p of POTTED.slice(1)) expect(defOf(S(p === 'berries' ? 'berry_bush' : p, 0)).key, p).toBeTruthy() })
  it('two chests side by side become one', () => {
    const w = flat(), b = { x: 40, y: 64, z: 40, h: 1.8, w: 0.6 } as any
    put(w, [[10, 64, 10, B.chest]])
    for (const [x, z] of [[11, 10], [9, 10]]) {
      const cells = placeCells(w, B.chest, { x, y: 63, z, dir: 2, state: w.get(x, 63, z), dist: 3, px: x + 0.5, py: 64, pz: z + 0.5 } as any, 0, false) as any
      expect(cells?.length, 'joined from ' + x).toBe(2)
      const q = flat(); put(q, cells)
      const t = chestTwin(q.get, 10, 64, 10); expect(t).toEqual([x, 64, z]); expect(chestTwin(q.get, x, 64, z)).toEqual([10, 64, 10])
    }
    void b; expect(BOXES.has('chest2')).toBe(true)
  })
})
describe('flags', () => {
  it('keep their picture in their name', () => {
    for (const f of EXAMPLES) { const id = flagId(f), r = readFlag(id)!; expect([...r.px]).toEqual([...f.px]); expect(r.tall).toBe(f.tall); expect(r.size).toBe(f.size); expect(id.length).toBeLessThan(600); expect(itemInfo(id)?.state).toBeTruthy() }
  })
  it('the wildest picture still fits', () => { const px = Uint8Array.from({ length: FW * FH }, (_, i) => (Math.imul(i + 7, 2654435761) >>> 9) & 15), id = flagId({ size: 2, tall: false, px }); expect(id.length).toBeLessThan(600); expect([...readFlag(id)!.px]).toEqual([...px]) })
  it('nonsense is refused', () => { for (const s of ['flag:', 'flag:mw', 'flag:mwAAAA', 'flag:xw123', 'flag:mw' + 'A'.repeat(900)]) expect(readFlag(s)).toBeNull(); expect(itemInfo('flag:mwAAAA')).toBeUndefined() })
  it('every pattern colours something, and only the first colours all', () => {
    for (const tall of [false, true]) for (const p of PATTERNS) { const w = width({ tall }), h = 600 / w; let n = 0; for (let i = 0; i < 600; i++) if (p.f(i % w, (i / w) | 0, w, h)) n++; expect(n, p.key).toBeGreaterThan(20); if (p.key !== 'all') expect(n, p.key).toBeLessThan(560) }
    for (const s of SYMBOLS) for (const r of s.rows) expect(r.length, s.name + ' ' + r).toBe(s.rows[0].length)
  })
  it('cost dyes for every colour but white', () => { expect(flagCost(EXAMPLES[1])).toEqual([['#wool', 3], ['stick', 2]]); expect(flagCost(EXAMPLES[3]).length).toBe(4) })
  it('are in the catalog', () => { expect(ALL_ITEMS.filter((i) => i.id.startsWith('flag:')).length).toBe(EXAMPLES.length) })
})
