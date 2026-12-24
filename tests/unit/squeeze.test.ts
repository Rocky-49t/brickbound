import { describe, expect, it } from 'vitest'
import { tiles } from '../../src/content/blocks'
import { hdTile } from '../../src/content/hd'
import { squeeze } from '../../src/content/squeeze'

// What a graphics card makes of the packed blocks, following the format's own description.
const W4 = [0, 4, 9, 13, 17, 21, 26, 30, 34, 38, 43, 47, 51, 55, 60, 64]
function un7(b: Uint8Array, at: number) {
  let bit = 0; const get = (n: number) => { let v = 0; for (let i = 0; i < n; i++, bit++) v |= ((b[at + (bit >> 3)] >> (bit & 7)) & 1) << i; return v }
  expect(get(7)).toBe(64); const q = Array.from({ length: 8 }, () => get(7)), p = [get(1), get(1)], o: number[][] = []
  for (let i = 0; i < 16; i++) { const w = W4[get(i ? 4 : 3)]; o.push([0, 1, 2, 3].map((c) => ((64 - w) * (q[c * 2] * 2 + p[0]) + w * (q[c * 2 + 1] * 2 + p[1]) + 32) >> 6)) }
  return o
}
function un4(b: Uint8Array, at: number) {
  const a = b[at], z = b[at + 1], o: number[] = []
  for (let i = 0; i < 16; i++) { const h = i >> 3, bits = b[at + 2 + h * 3] | (b[at + 3 + h * 3] << 8) | (b[at + 4 + h * 3] << 16), t = (bits >> ((i & 7) * 3)) & 7; o.push(t === 0 ? a : t === 1 ? z : a > z ? ((8 - t) * a + (t - 1) * z) / 7 : a) }
  return o
}
describe('packed pictures for the graphics card', () => {
  it('knows every tile as soon as the blocks are known', async () => {
    const n = tiles.length; await import('../../src/engine/mesher'); await import('../../src/engine/render/pack'); expect(tiles.slice(n)).toEqual([])
  })
  it('come out close to what went in', () => {
    for (const name of ['grass_top', 'stone', 'steel', 'oak_leaves', 'cobble', 'glass', 'water']) {
      if (!tiles.includes(name)) continue
      const t = hdTile(name, 64), L = squeeze(t.rgba, t.bump, 64, true); let e = 0, s = 0, n = 0
      expect(L.map((l) => l.w)).toEqual([64, 32, 16, 8, 4, 2, 1])
      for (let y = 0, at = 0; y < 64; y += 4) for (let x = 0; x < 64; x += 4, at += 16) {
        const c = un7(L[0].color, at), a = [un4(L[0].slope, at), un4(L[0].slope, at + 8), un4(L[0].relief, at), un4(L[0].relief, at + 8)]
        for (let i = 0; i < 16; i++) { const j = ((y + (i >> 2)) * 64 + x + (i & 3)) * 4; for (let q = 0; q < 4; q++) { e += (c[i][q] - t.rgba[j + q]) ** 2 * (q < 3 ? t.rgba[j + 3] / 255 : 1); s += (a[q][i] - t.bump[j + q]) ** 2; n++ } }
      }
      const db = (v: number) => 10 * Math.log10(65025 / Math.max(1e-6, v / n)); if (process.env.OUT) (globalThis as any).process.getBuiltinModule('fs').appendFileSync(process.env.OUT, `${name} ${db(e).toFixed(1)} ${db(s).toFixed(1)}\n`)
      expect(db(e)).toBeGreaterThan(name === 'glass' ? 25 : 34); expect(db(s)).toBeGreaterThan(30)
    }
  })
})
