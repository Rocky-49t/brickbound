import { describe, expect, it } from 'vitest'
import { B, defOf } from '../../src/content/blocks'
import { Generator } from '../../src/engine/gen'
import { STRUCTURES } from '../../src/engine/gen/structures'
import { type WorldDef } from '../../src/engine/world'

const def = (seed: number, gen: any = undefined): WorldDef => ({ type: 'standard', scale: 1, size: 0, seed, gen })
describe('land without faults', () => {
  it('has no loose water, thin floating ground or bare supports, also with high mountains', () => {
    for (const [seed, gen] of [[8, { v: 2 }], [31, { v: 2, mountains: 2, drama: 2 }], [5, { v: 2, lakes: 3 }], [8, {}], [31, { mountains: 2, drama: 2, rough: 2.5 }]] as const) {
      const g = new Generator(def(seed, gen)); let loose = 0, thin = 0, all = 0
      for (let k = 0; k < 40; k++) {
        const c = g.column((k * 37) % 90 - 45, (k * 53) % 90 - 45).chunks, at = (x: number, y: number, z: number) => c[y >> 5][((y & 31) << 10) | (z << 5) | x]
        for (let z = 1; z < 31; z++) for (let x = 1; x < 31; x++) for (let y = 41; y < 330; y++) {
          const s = at(x, y, z)
          if (s === B.water) { all++; if (!at(x, y - 1, z) || !at(x + 1, y, z) || !at(x - 1, y, z) || !at(x, y, z + 1) || !at(x, y, z - 1)) loose++ }
          if (y > 90 && (s === B.grass || s === B.snowy_grass) && !at(x, y - 1, z) && !at(x, y - 2, z)) thin++
        }
      }
      expect(all).toBeGreaterThan(1000); expect({ seed, loose: loose > 12 ? loose : 0, thin: thin > 6 ? thin : 0 }).toEqual({ seed, loose: 0, thin: 0 })
    }
  }, 120000)
  it('has duskstone between stone and deepslate, and never deepslate straight under stone', () => {
    const g = new Generator(def(17)); let dusk = 0, hard = 0
    for (const [cx, cz] of [[0, 0], [7, 3], [-12, 5]]) { const c = g.column(cx, cz).chunks; for (let y = 30; y < 90; y++) for (let i = 0; i < 1024; i++) { const a = defOf(c[y >> 5][((y & 31) << 10) | i]).key, b = defOf(c[(y + 1) >> 5][(((y + 1) & 31) << 10) | i]).key; if (a === 'duskstone') dusk++; if (a === 'deepslate' && b === 'stone') hard++ } }
    expect(dusk).toBeGreaterThan(3 * 1024 * 6); expect(hard).toBeLessThan(20)
  }, 60000)
  it('draws no stripes of sand down cliffs, and leaves deserts without dead trees', () => {
    // A single column of sand, deeper than two blocks, with something else on both sides of it.
    for (const v of [2, 3]) {
      let stripes = 0, dead = 0, desert = 0
      for (const seed of [5, 9]) {
        const g = new Generator(def(seed, { v, structures: Object.fromEntries(STRUCTURES.map(([k]) => [k, false])) }))
        for (let k = 0, n = 0; k < 4000 && n < 14; k++) {
          const cx = (k * 37) % 121 - 60, cz = (k * 53) % 127 - 63, b = g.terrain.biomeAt(cx * 32 + 16, cz * 32 + 16).key; if (b !== 'desert' && b !== 'badlands') continue
          n++; const { chunks: c, top } = g.column(cx, cz), at = (x: number, y: number, z: number) => { const a = c[y >> 5]; return a.length ? a[((y & 31) << 10) | (z << 5) | x] : 0 }, sand = (s: number) => /^(red_)?sand$/.test(defOf(s).key)
          desert += +(b === 'desert')
          for (const a of c) for (const s of a) if (s && defOf(s).key === 'walnut_log') dead++
          for (let z = 1; z < 31; z++) for (let x = 1; x < 31; x++) { const y = top[(z << 5) | x]; let d = 0; while (d < 9 && sand(at(x, y - d, z)) && ((!sand(at(x - 1, y - d, z)) && !sand(at(x + 1, y - d, z))) && (!at(x, y - d, z - 1) || !at(x, y - d, z + 1)))) d++; if (d > 3) stripes++ }
        }
      }
      expect(desert).toBeGreaterThan(3); expect({ v, stripes: stripes > 6 ? stripes : 0, dead: dead > 30 ? dead : 0 }).toEqual({ v, stripes: 0, dead: 0 })
    }
  }, 120000)
})
