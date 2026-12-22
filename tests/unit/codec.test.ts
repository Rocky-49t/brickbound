import { describe, expect, it } from 'vitest'
import { B, stateOf } from '../../src/content/blocks'
import { BatchBuilder, posKey, forBatch } from '../../src/engine/world'
import { b64, decodeBatch, decodeWorld, diffWorld, encodeBatch, encodeWorld, noExtras, unb64 } from '../../src/net/codec'
import { useBlock, leafCells } from '../../src/net/use'
import { land } from './land'
const flat = (b: any) => { const r: string[] = []; forBatch(b, (...a) => r.push(a.join())); return r.sort() }
describe('codec', () => {
  it('round-trips random and solid batches', () => {
    const b = new BatchBuilder(); for (let i = 0; i < 3000; i++) b.set((i * 7919) % 512, (i * 31) % 384, (i * 104729) % 512, ((i * 13) % 300) << 6)
    const x = b.build(); expect(flat(decodeBatch(encodeBatch(x)))).toEqual(flat(x))
    const s = new BatchBuilder(); for (let i = 0; i < 8000; i++) s.set(100 + (i % 20), 70 + Math.floor(i / 400), 100 + (Math.floor(i / 20) % 20), B.brick)
    const e = encodeBatch(s.build()); expect(e.length).toBeLessThan(600); expect(flat(decodeBatch(e)).length).toBe(8000)
  })
  it('rejects damaged data', () => { const b = new BatchBuilder(); b.set(1, 1, 1, 64); const e = encodeBatch(b.build()); expect(() => decodeBatch(e.subarray(0, e.length - 2))).toThrow() })
  it('round-trips worlds and diffs back', () => {
    const w = land(), b = new BatchBuilder(); for (let i = 0; i < 500; i++) b.set(200 + (i % 50), 60 + (i % 9), 200 + Math.floor(i / 50), stateOf(B.oak_planks_stairs >> 6, i % 8))
    w.apply(b.build(w)); const meta = new Map([[posKey(1, 2, 3), { text: 'Hé 🎉' }]])
    const d = decodeWorld(unb64(b64(encodeWorld(w, { ...noExtras(), meta })))); expect(d.meta).toEqual(meta)
    const f = land(); f.apply(diffWorld(f, d.mods)); expect(f.get(205, 65, 200)).toBe(w.get(205, 65, 200)); expect(diffWorld(f, d.mods).size).toBe(0)
    expect(encodeWorld(land(), noExtras()).length).toBeLessThan(80)
  })
})
describe('doors and links', () => {
  const door = (r: number) => { const w = land(), b = new BatchBuilder(); for (let c = 0; c < 2; c++) for (let y = 0; y < 4; y++) { let [x, z] = [c, 0]; for (let i = 0; i < r; i++) [x, z] = [-z, x]; b.set(100 + x, 64 + y, 100 + z, stateOf(B.oak_door >> 6, r | (c << 3) | (y << 4))) } w.apply(b.build(w)); return w }
  it('opens as one piece in every direction', () => { for (let r = 0; r < 4; r++) { const w = door(r); expect(leafCells(w, 100, 66, 100).length).toBe(8); const u = useBlock(w, new Map(), 100, 66, 100)!.build(w); w.apply(u); expect(flat(u).length).toBe(8); expect(w.get(100, 64, 100) & 4).toBe(4) } })
  it('levers drive linked doors and lamps', () => {
    const w = door(0), b = new BatchBuilder(); b.set(110, 64, 100, stateOf(B.lever >> 6, 2)); b.set(111, 64, 100, B.lamp_off); w.apply(b.build(w))
    const m = new Map([[posKey(110, 64, 100), { links: [posKey(100, 64, 100), posKey(111, 64, 100)] }]])
    w.apply(useBlock(w, m, 110, 64, 100)!.build(w)); expect(w.get(111, 64, 100)).toBe(B.lamp); expect(w.get(101, 67, 100) & 4).toBe(4)
    w.apply(useBlock(w, m, 110, 64, 100)!.build(w)); expect(w.get(111, 64, 100)).toBe(B.lamp_off); expect(w.get(101, 67, 100) & 4).toBe(0)
  })
})
