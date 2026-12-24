import { machineOf } from '../../src/content/machines'
import { describe, expect, it } from 'vitest'
import { B, S, blocks, mirrorState, rotateState, stateOf, variantOf, boxesOf } from '../../src/content/blocks'
import { BatchBuilder, forBatch, posKey, keyPos, YARD } from '../../src/engine/world'
import type { Light } from '../../src/engine/light'
import { blockMesh, meshChunk } from '../../src/engine/mesher'
import { land, lit } from './land'

const setup = () => {
  const w = land(), l = lit(w)
  const edit = (fn: (b: BatchBuilder) => void) => { const b = new BatchBuilder(); fn(b); const r = b.build(w); w.apply(r); l.update(r) }
  return { w, l, edit }
}
/** Slow reference: flood from scratch by relaxation in a box. */
const sky = (l: Light, x: number, y: number, z: number) => l.raw(x, y, z) & 31
const lamp = (l: Light, x: number, y: number, z: number) => l.raw(x, y, z) >> 5

describe('world', () => {
  it('packs positions', () => { for (const p of [[0, 0, 0], [511, 383, 511], [31, 64, 300], [-1, 5, -32], [-129999, 0, 129999]] as const) expect(keyPos(posKey(p[0], p[1], p[2]))).toEqual([...p]) })
  it('builds batches without no-ops', () => {
    const w = land(1), b = new BatchBuilder()
    b.set(5, 63, 5, B.grass); b.set(5, 64, 5, B.stone); b.set(-1, 400, 0, B.stone)
    const r: number[][] = []; forBatch(b.build(w), (...a) => r.push(a))
    expect(r).toEqual([[5, 64, 5, B.stone]])
  })
})

describe('light', () => {
  it('spreads and retracts lamp light', () => {
    const { l, edit } = setup()
    edit((b) => b.set(100, 70, 100, B.glow))
    expect(lamp(l, 100, 70, 100)).toBe(31); expect(lamp(l, 105, 70, 100)).toBe(26); expect(lamp(l, 100, 62, 100)).toBe(0)
    edit((b) => b.set(110, 70, 100, B.lantern))
    edit((b) => b.set(100, 70, 100, 0))
    expect(lamp(l, 110, 70, 100)).toBe(30); expect(lamp(l, 100, 70, 100)).toBe(20)
    edit((b) => b.set(110, 70, 100, 0))
    for (let x = 80; x < 135; x++) expect(lamp(l, x, 70, 100)).toBe(0)
  })
  it('darkens a sealed room and reopens it', () => {
    const { l, edit } = setup()
    edit((b) => { for (let x = 0; x < 20; x++) for (let y = 0; y < 10; y++) for (let z = 0; z < 20; z++) if (x % 19 === 0 || y === 9 || z % 19 === 0) b.set(100 + x, 64 + y, 100 + z, B.stone) })
    expect(sky(l, 110, 66, 110)).toBe(0); expect(sky(l, 99, 66, 110)).toBe(31)
    edit((b) => b.set(110, 73, 110, 0))
    expect(sky(l, 110, 64, 110)).toBe(31); expect(sky(l, 112, 64, 110)).toBe(29)
    edit((b) => { for (let x = 0; x < 20; x++) for (let y = 0; y < 10; y++) for (let z = 0; z < 20; z++) b.set(100 + x, 64 + y, 100 + z, 0) })
    for (let x = 95; x < 125; x++) for (let z = 95; z < 125; z++) expect(sky(l, x, 64, z)).toBe(31)
  })
  it('a slope roof keeps rain light out', () => {
    const { l, edit } = setup()
    edit((b) => {
      for (let x = 0; x < 12; x++) for (let z = 0; z < 12; z++) for (let y = 0; y < 6; y++) if (x % 11 === 0 || z % 11 === 0) b.set(100 + x, 64 + y, 100 + z, B.stone)
      for (let x = 0; x < 12; x++) for (let z = 0; z < 6; z++) { b.set(100 + x, 70 + z, 100 + z, stateOf(B.stone_slope >> 6, 0)); b.set(100 + x, 70 + z, 111 - z, stateOf(B.stone_slope >> 6, 2)) }
      for (const x of [100, 111]) for (let z = 1; z < 11; z++) for (let y = 70; y < 70 + Math.min(z, 11 - z); y++) b.set(x, y, 100 + z, B.stone)
    })
    expect(sky(l, 105, 65, 105)).toBe(0)
  })
  it('keeps places far apart in one change from mixing', () => {
    const w = land(3), l = lit(w, 3), far = YARD >> 5; w.clear(far, 1); l.load(far, 1)
    const b = new BatchBuilder(w); b.set(40, 70, 40, S('chest')); b.set(YARD + 8, 133, 40, S('chest')); const m = b.build(w); w.apply(m); l.update(m)
    expect(sky(l, 40, 70, 40)).toBeGreaterThan(25); expect(sky(l, YARD + 8, 133, 40)).toBeGreaterThan(25); expect(sky(l, YARD + 8, 132, 40)).toBeGreaterThan(25)
  })
  it('incremental equals fresh after random edits', () => {
    const { w, l, edit } = setup()
    let r = 7; const rnd = (n: number) => (r = (r * 1103515245 + 12345) & 0x7fffffff) % n
    const kinds = [0, B.stone, B.glow, B.stone_slab, B.oak_leaves, stateOf(B.brick_slope >> 6, 6), 0, B.torch]
    for (let i = 0; i < 60; i++) edit((b) => { for (let k = 0; k < 40; k++) b.set(200 + rnd(12), 60 + rnd(12), 200 + rnd(12), kinds[rnd(kinds.length)]) })
    const w2 = land(), l2 = lit(w2), b = new BatchBuilder()
    for (let x = 200; x < 212; x++) for (let y = 60; y < 72; y++) for (let z = 200; z < 212; z++) b.set(x, y, z, w.get(x, y, z))
    const bt = b.build(w2); w2.apply(bt); l2.update(bt)
    for (let x = 170; x < 240; x++) for (let y = 58; y < 100; y++) for (let z = 170; z < 240; z++) if (l.raw(x, y, z) !== l2.raw(x, y, z)) throw new Error(`${x},${y},${z}: ${l.raw(x, y, z)} vs ${l2.raw(x, y, z)}`)
  })
})

const dec = (a: Uint32Array, i: number) => ({ p: [a[i * 2] & 1023, (a[i * 2] >> 10) & 1023, (a[i * 2] >> 20) & 1023], n: a[i * 2 + 1] & 15 })
const N6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]
describe('mesher', () => {
  it('winds every face of every state outwards', () => {
    for (const d of blocks) for (let v = 0; v < 64; v++) {
      if (!d.id || ['cross', 'crop', 'tall', 'campfire', 'fire', 'pot', 'chain'].includes(d.shape)) continue // plants and flames are seen from both sides
      const a = blockMesh(stateOf(d.id, v))
      for (let q = 0; q < a.length / 8; q++) {
        const [p0, p1, p2] = [0, 1, 2].map((k) => dec(a, q * 4 + k).p), n = dec(a, q * 4).n
        const e = p1.map((c, i) => c - p0[i]), f = p2.map((c, i) => c - p0[i])
        const cr = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]
        const want = n < 6 ? N6[n] : (() => { const r = (n - 6) & 3, up = n < 10 ? 1 : -1; const h = [[0, -1], [1, 0], [0, 1], [-1, 0]][r]; return [h[0], up, h[1]] })()
        const dot = cr[0] * want[0] + cr[1] * want[1] + cr[2] * want[2]
        if (dot <= 0) throw new Error(`${d.key} v${v} quad ${q} n${n} cross ${cr}`)
      }
    }
  })
  it('merges flat ground into one quad', () => {
    const { w, l } = setup()
    const m = meshChunk(w.chunks, l.chunks, 2, 1, 2)
    expect(m.passes[0].length / 8).toBe(1)
  })
  it('rotating four times and mirroring twice are identities, and match geometry', () => {
    const vol = (s: number) => boxesOf(s).map((b) => b.join()).sort().join('|')
    for (const d of blocks) for (const v of [0, 1, 2, 3, 4, 5, 6, 7]) {
      if (d.shape === 'slab' && v > 5 || (d.shape === 'log' || d.shape === 'chain') && v > 2 || d.shape === 'torch' && v > 4 || (d.shape === 'button' || d.shape === 'lever') && v > 5 || d.shape === 'campfire' || d.shape === 'rocks' || d.shape === 'candle' || d.shape === 'flag') continue
      const m0 = machineOf.get(d.key)
      if (d.key === 'hinge' && v > 5) continue
      if (m0 && (m0.turns === 'dir' ? v > 5 : m0.turns === 'axis' ? v > 2 : false)) continue
      const s = stateOf(d.id, v)
      let r = s; for (let i = 0; i < 4; i++) r = rotateState(r)
      if (r !== s && variantOf(s)) throw new Error('rot ' + d.key + v)
      for (const ax of [0, 1, 2] as const) expect(mirrorState(mirrorState(s, ax), ax)).toBe(s)
      if (d.shape !== 'mach' && !(d.shape === 'cable' && !v) && d.shape !== 'log' && d.shape !== 'chain' && d.shape !== 'pane' && d.shape !== 'fence' && d.shape !== 'lever' && d.shape !== 'button') {
        const m = boxesOf(s).map(([a, b, c, e, f, g]) => [16 - g, b, a, 16 - c, f, e].join()).sort().join('|')
        if (vol(rotateState(s)) !== m) throw new Error('geom ' + d.key + v)
        const mx = boxesOf(s).map(([a, b, c, e, f, g]) => [16 - e, b, c, 16 - a, f, g].join()).sort().join('|')
        if (vol(mirrorState(s, 0)) !== mx) throw new Error('mirror ' + d.key + v)
      }
    }
  })
})
