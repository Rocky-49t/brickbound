import { describe, expect, it } from 'vitest'
import { tiles } from '../../src/content/blocks'
import { hdTile } from '../../src/content/hd'
import { hdSprite } from '../../src/content/hditems'
import { paintTiles } from '../../src/content/textures'
import { paintSprite } from '../../src/content/sprites'
import '../../src/game/items'

describe('realistic texture pack', () => {
  for (const size of [32, 64]) it(`has a picture for every texture at ${size} pixels`, () => {
    const px = paintTiles(), bad: string[] = []
    tiles.forEach((n, i) => {
      if (n === 'air') return
      const t = hdTile(n, size), was = px[i]; let clear = 0, dark = 0, seen = 0, old = 0
      for (let k = 0; k < t.rgba.length; k += 4) { if (t.rgba[k + 3] < 100) clear++; else { seen++; if (t.rgba[k] + t.rgba[k + 1] + t.rgba[k + 2] < 6) dark++ } }
      for (let k = 3; k < 1024; k += 4) if (was[k] < 100) old++
      // Nothing black, nothing empty, and holes only where the ordinary texture has some.
      if (seen === 0 || dark > seen * 0.35 || (old === 0 && clear > 0) || (old > 0 && clear === 0)) bad.push(`${n} ${seen} ${dark} ${clear} ${old}`)
    })
    expect(bad).toEqual([])
  }, 60000)
  it('marks the grass that takes the colour of its biome', () => {
    const t = hdTile('grass_top', 64), s = hdTile('grass_side', 64), share = (d: Uint8Array) => { let n = 0; for (let k = 3; k < d.length; k += 4) if (Math.abs(d[k] - 153) < 3) n++; return n / (d.length / 4) }
    expect(share(t.rgba)).toBe(1); expect(share(s.rgba)).toBeGreaterThan(0.1); expect(share(s.rgba)).toBeLessThan(0.45)
  })
  it('draws items at the size used in the hand', () => { const t = hdSprite(paintSprite('shield'), 32, 'shield'); let sum = 0; for (let k = 0; k < t.rgba.length; k += 4) if (t.rgba[k + 3] > 120) sum += t.rgba[k]; expect(sum).toBeGreaterThan(10000) })
})
