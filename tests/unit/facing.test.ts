import { describe, expect, it } from 'vitest'
import { blocks, tiles } from '../../src/content/blocks'
import { PLANT } from '../../src/content/bounds'
import { hdTile } from '../../src/content/hd'
import { paintTiles } from '../../src/content/textures'
import { byFacing, runs, seenAlong, seenFrom } from '../../src/engine/facing'
import { VertexBuf } from '../../src/engine/mesher'

const quad = (b: VertexBuf, p: number[][], day = 31) => p.forEach(([x, y, z]) => b.v(x, y, z, 3, day << 14))
describe('faces by direction', () => {
  const b = new VertexBuf()
  quad(b, [[0, 16, 16], [16, 16, 16], [16, 16, 0], [0, 16, 0]]) // top
  quad(b, [[16, 0, 16], [16, 0, 0], [16, 16, 0], [16, 16, 16]], 0) // east, in the dark
  quad(b, [[0, 0, 0], [0, 0, 16], [0, 16, 16], [0, 16, 0]]) // west
  quad(b, [[2, 0, 2], [14, 0, 14], [14, 16, 14], [2, 16, 2]]) // a plant, at an angle
  quad(b, [[0, 0, 0], [16, 0, 0], [16, 0, 16], [0, 0, 16]]) // underside
  const { data, cut } = byFacing(b.a.subarray(0, b.n), 2)
  it('puts every face in its group and loses none', () => {
    expect(cut).toEqual([0, 1, 2, 2, 2, 3, 3, 4, 4, 4, 5, 5, 5, 5, 5])
    expect([...data].sort()).toEqual([...b.a.subarray(0, b.n)].sort())
  })
  it('knows what can be seen from a place', () => {
    const list = (m: number) => { const r = runs(cut, m, [], 0), out: number[] = []; for (let i = 0; i < r.length; i += 2) for (let q = 0; q < r[i + 1]; q++) out.push(r[i] + q); return out }
    expect(list(seenFrom(50, 50, 50))).toEqual([0, 1, 4]) // from above, south-east: plant, top, east
    expect(list(seenFrom(-9, -9, 9))).toEqual([0, 2, 3]) // from below, west: plant, west, underside
    expect(list(seenFrom(16, 16, 16)).length).toBe(5) // from inside: anything
    expect(list(seenAlong(1, 1, 0))).toEqual([0, 1]) // the dark east face throws no shadow
  })
})
it('plants fit their faces', () => {
  const px = paintTiles(), bad: string[] = []
  for (const b of blocks) if (['cross', 'tall', 'crop'].includes(b.shape)) for (let i = 0; i < (b.shape === 'tall' ? 2 : b.shape === 'crop' ? b.frames : 1); i++) {
    const t = b.side + i, [x0, x1, y0, y1] = PLANT[tiles[t]] ?? [2, 14, 0, 16], hd = hdTile(tiles[t], 64).rgba
    const out = (n: number, a: Uint8Array | Uint8ClampedArray) => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const X = ((x + 0.5) * 16) / n, Y = ((n - y - 0.5) * 16) / n; if (a[(y * n + x) * 4 + 3] > 80 && X > 2 && X < 14 && (X < x0 || X > x1 || Y < y0 || Y > y1)) return true } return false }
    if (out(16, px[t]) || out(64, hd)) bad.push(tiles[t])
  }
  expect(bad).toEqual([])
})
