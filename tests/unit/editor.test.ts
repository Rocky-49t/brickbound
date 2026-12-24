import { describe, expect, it } from 'vitest'
import { B, stateOf } from '../../src/content/blocks'
import { type World, batchSize, keyPos, posKey, type Batch } from '../../src/engine/world'
import { copyRegion, flood, History, mirrorClip, mixer, NO_SYM, Painter, pasteClip, regionOf, rotateClip, shapeCells, SKIP, trimClip, brush, type ShapeKind, type ShapeOpts, type V3 } from '../../src/game/editor/ops'
import type { Meta } from '../../src/net/codec'
import { land } from './land'
const solid: ShapeOpts = { hollow: false, thickness: 1, caps: true }
const cells = (k: ShapeKind, a: V3, b: V3, o = solid) => { const s = new Set<string>(); shapeCells(k, regionOf(a, b), o, (...p) => s.add(p.join())); return s }
const run = (w: World, f: (p: Painter) => void, sym = NO_SYM, mask: any = 'all') => { const p = new Painter(w, mask, sym); f(p); const b = p.done(); w.apply(b); return b }
describe('shapes', () => {
  it('has exact volumes', () => {
    expect(cells('box', [0, 0, 0], [19, 19, 19]).size).toBe(8000); expect(cells('box', [0, 0, 0], [19, 19, 19], { ...solid, hollow: true }).size).toBe(8000 - 18 ** 3)
    expect(cells('box', [0, 0, 0], [9, 9, 9], { hollow: true, thickness: 2, caps: false }).size).toBe(1000 - 6 * 6 * 10)
    const s = cells('sphere', [0, 0, 0], [19, 19, 19]).size; expect(Math.abs(s / ((4 / 3) * Math.PI * 1000) - 1)).toBeLessThan(0.03)
    const c = cells('cylinder', [0, 0, 0], [19, 9, 19]).size; expect(Math.abs(c / (Math.PI * 1000) - 1)).toBeLessThan(0.03)
    expect(cells('pyramid', [0, 0, 0], [8, 4, 8]).size).toBe(81 + 49 + 25 + 9 + 1)
    const k = cells('cone', [0, 0, 0], [20, 20, 20]); expect(k.has('10,20,10')).toBe(true); expect(k.has('0,20,0')).toBe(false)
  })
  it('spheres are symmetric', () => { for (const n of [6, 7, 12]) { const s = cells('sphere', [0, 0, 0], [n, n, n]); for (const c of s) { const [x, y, z] = c.split(',').map(Number); expect(s.has([n - x, y, z].join())).toBe(true); expect(s.has([y, x, z].join())).toBe(true) } } })
  it('walls follow a diagonal at full height', () => { const s = cells('wall', [0, 5, 0], [10, 9, 10], { ...solid, from: [0, 5, 0], to: [10, 5, 10] }); expect(s.size).toBe(55); expect(s.has('4,7,4')).toBe(true) })
})
describe('clips', () => {
  const src = () => { const w = land(); run(w, (p) => { p.put(100, 70, 100, stateOf(B.stone_stairs >> 6, 1)); p.put(103, 70, 101, stateOf(B.lever >> 6, 2)); p.put(100, 72, 102, B.lamp) }); return w }
  const meta = new Map([[posKey(103, 70, 101), { links: [posKey(100, 72, 102)] }]])
  it('four turns and two mirrors restore the clip', () => {
    const c = copyRegion(src(), meta, regionOf([99, 70, 100], [104, 73, 102])); let r = c; for (let i = 0; i < 4; i++) r = rotateClip(r); expect(r).toEqual(c); expect(rotateClip(c).size).toEqual([3, 4, 6])
    for (const a of [0, 1, 2] as const) expect(mirrorClip(mirrorClip(c, a), a)).toEqual(c)
    const t = trimClip(c)!; expect(t.size).toEqual([4, 3, 3]); expect(t.data.filter((s) => s !== SKIP).length).toBe(3)
  })
  it('pasted switches point at the pasted lamp', () => { const w = src(), c = rotateClip(copyRegion(w, meta, regionOf([100, 70, 100], [103, 72, 102]))); let m: any; run(w, (p) => { m = pasteClip(p, c, [200, 80, 200]) }); const [k, e] = m[0]; expect(w.get(...keyPos(k)) >> 6).toBe(B.lever >> 6); const l = e.links[0]; expect(w.get(...keyPos(l))).toBe(B.lamp) })
})
describe('painting', () => {
  it('mirrors and rotates with symmetry', () => {
    const w = land(); run(w, (p) => p.put(100, 70, 105, stateOf(B.stone_stairs >> 6, 0)), { ...NO_SYM, x: true, z: true, sx: 220, sz: 220 })
    expect(w.get(120, 70, 105)).toBe(stateOf(B.stone_stairs >> 6, 0)); expect(w.get(100, 70, 115)).toBe(stateOf(B.stone_stairs >> 6, 2)); expect(w.get(120, 70, 115)).toBe(stateOf(B.stone_stairs >> 6, 2))
    const v = land(); expect(batchSize(run(v, (p) => p.put(100, 70, 105, B.stone), { ...NO_SYM, rot: true, sx: 220, sz: 220 }))).toBe(4)
  })
  it('masks and mixes', () => { const w = land(); expect(batchSize(run(w, (p) => { for (let y = 60; y < 70; y++) p.put(5, y, 5, B.brick) }, NO_SYM, 'air'))).toBe(6); const m = mixer([{ state: 1, weight: 70 }, { state: 2, weight: 30 }], 3); let n = 0; for (let i = 0; i < 10000; i++) if (m(i % 100, 3, Math.floor(i / 100)) === 1) n++; expect(n / 10000).toBeCloseTo(0.7, 1) })
  it('floods one material and brushes only surfaces', () => { const w = land(); run(w, (p) => { for (let i = 0; i < 5; i++) p.put(50 + i, 70, 50, B.brick); p.put(56, 70, 50, B.brick) }); expect(flood(w, [50, 70, 50]).length).toBe(5); const b = run(w, (p) => brush('paint', w, p, [80, 63, 80], 4, false, 1, () => B.sand, 1)); for (const [, c] of b) for (const i of c.idx) expect((i >> 10) + 32).toBe(63) })
})
describe('history', () => {
  it('undo leaves other people’s later work alone', () => {
    const w = land(), h = new History()
    const act = (f: (p: Painter) => void) => { const p = new Painter(w, 'all', NO_SYM); f(p); const b = p.done(), a = w.capture(b); w.apply(b); h.push(a, b, [], [], 'x') }
    act((p) => { p.put(10, 70, 10, B.brick); p.put(11, 70, 10, B.brick) }); run(w, (p) => p.put(11, 70, 10, B.gold))
    const go = (r: { batch: Batch } | null) => w.apply(r!.batch)
    go(h.undo(w)); expect(w.get(10, 70, 10)).toBe(0); expect(w.get(11, 70, 10)).toBe(B.gold); go(h.redo(w)); expect(w.get(10, 70, 10)).toBe(B.brick); expect(w.get(11, 70, 10)).toBe(B.gold); expect(h.redo(w)).toBeNull()
  })
})

describe('copies of machines', () => {
  it('turn glue and the sides of signals along with the blocks, and let go of what they held', () => {
    const w = land(), at = posKey(0, 65, 0), meta = new Map<number, Meta>([[at, { g: 1 | (64 << 4), cfg: { ports: { a: [0, 3], out: [-1, 2] }, fast: '4' }, tie: 5, hook: [0, 0, 0] }]])
    run(w, (p) => p.put(0, 65, 0, B.stone)); const c = copyRegion(w, meta, { min: [0, 65, 0], max: [0, 65, 1] }), m = c.meta[0][1]; expect([m.tie, m.hook]).toEqual([undefined, undefined])
    const r = rotateClip(c).meta[0][1]; expect(r.g).toBe((1 << 4) | (64 << 1)); expect(r.cfg).toEqual({ ports: { a: [4, 3], out: [-1, 2] }, fast: '1' })
    const f = mirrorClip(c, 0).meta[0][1]; expect(f.g).toBe((1 << 1) | (64 << 4)); expect(f.cfg!.fast).toBe('4')
    let q = c; for (let i = 0; i < 4; i++) q = rotateClip(q); expect(q.meta).toEqual(c.meta)
  })
})
