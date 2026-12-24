import { describe, expect, it } from 'vitest'
import { B, byKey, EMIT, stateOf } from '../../src/content/blocks'
import { emptyFine, fineBoxes, isBits, mirrorFine, packFine, packTag, pal, propsOf, readFine, readTag, rotateFine, Sculpt, stateFor, tagsIn, type Fine } from '../../src/engine/fine'
import { posKey, type World } from '../../src/engine/world'
import type { Meta } from '../../src/net/codec'
import { tapFine } from '../../src/net/use'
import { copyRegion, NO_SYM, Painter, pasteClip, regionOf, rotateClip, SKIP, type Clip } from '../../src/game/editor/ops'
import { packClip, unpackClip } from '../../src/game/editor/prefab'
import { growClip, shrinkClip } from '../../src/game/editor/scale'
import { land } from './land'

const S = (k: string, v = 0) => stateOf(byKey.get(k)!.id, v)
/** A world whose small blocks are kept in a table, as a session keeps them. */
function world() {
  const w = land(), meta = new Map<number, Meta>()
  w.fineAt = (x: number, y: number, z: number) => readFine(meta.get(posKey(x, y, z))?.bits)
  const put = (d: { cells: [number, number, number, number][]; meta: [number, Meta | null][] }) => { for (const [k, m] of d.meta) if (m) meta.set(k, m); else meta.delete(k); const p = new Painter(w, 'all', NO_SYM); for (const c of d.cells) p.put(...c); w.apply(p.done()) }
  const paint = (f: (p: Painter) => void, sym = NO_SYM) => { const p = new Painter(w, 'all', sym); f(p); for (const [k, m] of p.bits) meta.set(k, m); w.apply(p.done()) }
  return { w, meta, put, paint }
}
const count = (f: Fine) => f.vox.reduce((n, v) => n + (v ? 1 : 0), 0)
const same = (a: Fine, b: Fine) => { for (let i = 0; i < 4096; i++) { const p = a.pal[a.vox[i]], q = b.pal[b.vox[i]]; if (p.s !== q.s || p.l !== q.l || p.raw !== q.raw || (p.o ?? 0) !== (q.o ?? 0)) return false } return true }

describe('small blocks', () => {
  it('survive being written down', () => {
    const f = emptyFine(); for (let i = 0; i < 4096; i++) f.vox[i] = i % 7 ? pal(f, i % 3 ? B.stone : S('oak_planks'), i % 3, true) : 0
    const t = packFine(f), g = readFine(t)!; expect(same(f, g)).toBe(true); expect(packFine(g)).toBe(t)
    for (const bad of ['', '|', 'gone', 'stone@9|%%%', 'stone|abc', ';;;|']) expect(() => readFine(bad)).not.toThrow()
    expect(readFine('a_block_from_later|')!.pal[1].s).toBe(B.stone)
  })
  it('go into empty space and into cut blocks', () => {
    const { w, put } = world(), s = new Sculpt(w)
    s.set(1, 20, 140, 20, S('oak_planks')); put(s.done()); expect(isBits(w.get(10, 70, 10))).toBe(true); expect(count(w.fineAt(10, 70, 10)!)).toBe(512)
    const p = new Painter(w, 'all', NO_SYM); p.put(12, 70, 10, B.stone); w.apply(p.done())
    const c = new Sculpt(w); c.clear(2, 48, 280, 40); put(c.done()); expect(count(w.fineAt(12, 70, 10)!)).toBe(4096 - 64)
    const d = new Sculpt(w); d.set(2, 48, 280, 40, B.gold); put(d.done()); expect(count(w.fineAt(12, 70, 10)!)).toBe(4096)
  })
  it('close gaps so that a block is whole again', () => {
    const { w, put, meta } = world(), p = new Painter(w, 'all', NO_SYM); p.put(12, 70, 10, B.stone); p.put(14, 70, 10, S('oak_planks_stairs', 1)); w.apply(p.done())
    for (const [x, n] of [[96, 1], [96, 2], [97, 1]] as const) { const c = new Sculpt(w); c.clear(3, x, 560 + n, 80); put(c.done()) }
    expect(count(w.fineAt(12, 70, 10)!)).toBe(4096 - 24)
    // one piece at a time, drawn like the big block and not like small ones
    const a = new Sculpt(w); expect(a.joins(3, 96, 561, 80, B.stone >> 6)).toBe(true); expect(a.joins(3, 96, 561, 80, B.gold >> 6)).toBe(false); expect(a.joins(3, 96, 563, 80, B.stone >> 6)).toBe(false)
    expect(a.mend(3, 96, 561, 80, B.stone >> 6)).toBe(true); put(a.done()); expect(count(w.fineAt(12, 70, 10)!)).toBe(4096 - 16); expect(w.fineAt(12, 70, 10)!.pal.length).toBe(2)
    // everything at once
    const b = new Sculpt(w); expect(b.mend(0, 12, 70, 10, B.stone >> 6)).toBe(true); put(b.done()); expect(w.get(12, 70, 10)).toBe(B.stone); expect(meta.size).toBe(0)
    // stairs become stairs again
    const c = new Sculpt(w); c.clear(4, 14 * 16 + 3, 70 * 16 + 2, 160 + 3); put(c.done()); expect(isBits(w.get(14, 70, 10))).toBe(true)
    const d = new Sculpt(w); expect(d.mend(4, 14 * 16 + 3, 70 * 16 + 2, 160 + 3, S('oak_planks_stairs') >> 6)).toBe(true); put(d.done()); expect(w.get(14, 70, 10)).toBe(S('oak_planks_stairs', 1))
  })
  it('small signs and flags keep what is on them', () => {
    const { w, put, meta } = world(), t = { text: 'Käse: 3 \u2605; |~', color: '#ff8800' }, s = new Sculpt(w)
    s.set(2, 40, 280, 40, S('oak_sign', 1), packTag(t)); s.set(2, 41, 280, 40, S('flag', 4), packTag({ flag: 'flag:sw_abc', turn: 2 })); s.set(2, 42, 280, 40, S('sign')); put(s.done())
    const bits = () => meta.get(posKey(10, 70, 10))?.bits, all = tagsIn(bits()); expect(all.map((q) => readTag(q.p.t))).toEqual([t, { flag: 'flag:sw_abc', turn: 2 }])
    expect(tagsIn(packFine(rotateFine(readFine(bits())!))).length).toBe(2)
    const e = new Sculpt(w); expect(e.retag(10, 70, 10, 9, 1, 2, { text: 'New' })).toBe(true); expect(e.retag(10, 70, 10, 1, 9, 9, { text: 'New' })).toBe(false); put(e.done()); expect(tagsIn(bits()).length).toBe(3)
    expect(readTag('nonsense')).toEqual({})
  })
  it('signs stay readable when a copy is made smaller', () => {
    const { w, meta } = world(), p = new Painter(w, 'all', NO_SYM); p.put(10, 70, 10, S('sign', 2)); w.apply(p.done()); meta.set(posKey(10, 70, 10), { text: 'Hello', color: '#112233' })
    const c = copyRegion(w, meta, regionOf([10, 70, 10], [11, 71, 11])), s = shrinkClip(c, 1); expect(tagsIn(s.meta[0][1].bits).map((q) => readTag(q.p.t).text)).toEqual(['Hello'])
    const g = growClip(s, 2)!; expect(g.meta.map((m) => m[1].text)).toEqual(['Hello'])
  })
  it('turn back into an ordinary block or nothing', () => {
    const { w, put, meta } = world(), a = new Sculpt(w); a.dot(160, 1120, 160, B.stone, 0); put(a.done()); expect(meta.size).toBe(1)
    const b = new Sculpt(w); b.dot(160, 1120, 160, 0, 0); put(b.done()); expect(w.get(10, 70, 10)).toBe(0); expect(meta.size).toBe(0)
    const c = new Sculpt(w); for (let i = 0; i < 4096; i++) c.dot(160 + (i & 15), 1120 + (i >> 8), 160 + ((i >> 4) & 15), B.stone, 0); put(c.done()); expect(w.get(10, 70, 10)).toBe(B.stone)
  })
  it('turn and mirror back to where they were', () => {
    const f = emptyFine(), v = pal(f, S('oak_planks_stairs', 1), 1, false), r = pal(f, S('oak_log'), 0, true), g = pal(f, B.stone, -1, true, 1 | (1 << 4))
    for (let y = 0; y < 8; y++) for (let z = 0; z < 8; z++) for (let x = 0; x < 8; x++) f.vox[(y << 8) | (z << 4) | x] = v
    f.vox[4000] = r; f.vox[3001] = g
    let q = f; for (let i = 0; i < 4; i++) q = rotateFine(q); expect(same(f, q)).toBe(true); expect(same(f, rotateFine(f))).toBe(false)
    for (const a of [0, 1, 2] as const) expect(same(f, mirrorFine(mirrorFine(f, a), a))).toBe(true)
  })
  it('a small lamp gives light and a full cell stops it', () => {
    const f = emptyFine(); f.vox[5] = pal(f, S('lantern'), 2, false); expect(EMIT[stateFor(f)]).toBeGreaterThan(8)
    const g = emptyFine(); g.vox.fill(pal(g, B.stone, 1, true)); g.vox[0] = 0; expect(EMIT[stateFor(g)]).toBe(0); expect(stateFor(g)).not.toBe(stateFor(f))
  })
  it('a small door opens and closes', () => {
    const { w, put } = world(), s = new Sculpt(w); s.set(1, 20, 140, 20, S('oak_door1')); s.set(1, 20, 141, 20, S('oak_door1', 8)); put(s.done())
    const was = JSON.stringify(fineBoxes(w, w.fineAt(10, 70, 10)!, 10, 70, 10, true)), a = tapFine(w, 10, 70, 10, 1, 1, 1)!; expect(a).toBeTruthy(); put(a)
    expect(JSON.stringify(fineBoxes(w, w.fineAt(10, 70, 10)!, 10, 70, 10, true))).not.toBe(was)
    put(tapFine(w, 10, 70, 10, 1, 1, 1)!); expect(JSON.stringify(fineBoxes(w, w.fineAt(10, 70, 10)!, 10, 70, 10, true))).toBe(was)
  })
})

describe('scaling', () => {
  const house = (): Clip => { const size: [number, number, number] = [4, 4, 4], c: Clip = { size, data: new Uint16Array(64).fill(SKIP), meta: [] }; for (let y = 0; y < 4; y++) for (let z = 0; z < 4; z++) for (let x = 0; x < 4; x++) if (y === 3 || x === 0 || z === 0 || x === 3 || z === 3) c.data[(y * 4 + z) * 4 + x] = y === 3 ? S('oak_planks_slab') : B.stone; c.data[0 + 4 * 1] = S('torch'); return c }
  it('makes a house that fits in fewer blocks', () => {
    const c = house(), h = shrinkClip(c, 1); expect(h.size).toEqual([2, 2, 2]); expect(h.meta.length).toBe(8)
    const q = shrinkClip(c, 2); expect(q.size).toEqual([1, 1, 1]); const f = readFine(q.meta[0][1].bits)!; expect(propsOf(f).length).toBe(17) // 16 slabs and a torch
    expect(shrinkClip(c, 2, [2, 0, 0]).size).toEqual([2, 1, 1]); expect(shrinkClip(c, 3).size).toEqual([1, 1, 1])
  })
  it('grows it, hiding nothing and keeping plain blocks where nobody looks', () => {
    const c: Clip = { size: [3, 3, 3], data: new Uint16Array(27).fill(B.stone), meta: [] }, g = growClip(c, 2)!; expect(g.size).toEqual([6, 6, 6]); expect(g.data.filter((s) => s === B.stone).length).toBe(8); expect(g.meta.length).toBe(208)
    const s: Clip = { size: [1, 1, 1], data: Uint16Array.of(S('oak_planks_slab')), meta: [] }, t = growClip(s, 2)!; expect(t.meta.length).toBe(4); expect(t.data.filter((v) => v === SKIP).length).toBe(4)
  })
  it('shrinking twice is the same as shrinking once by more', () => { const c: Clip = { size: [4, 4, 4], data: new Uint16Array(64).fill(B.stone), meta: [] }; c.data[0] = B.gold; const a = shrinkClip(shrinkClip(c, 1), 1), b = shrinkClip(c, 2); expect(a.size).toEqual(b.size); expect(same(readFine(a.meta[0][1].bits)!, readFine(b.meta[0][1].bits)!)).toBe(true) })
  it('is carried through copying, turning, saving and pasting', () => {
    const { w, paint } = world(), q = shrinkClip(house(), 1); paint((p) => { expect(pasteClip(p, q, [40, 70, 40])).toEqual([]) })
    const m = new Map(q.meta), c = copyRegion(w, new Map([...Array(8)].map((_, i) => { const x = 40 + (i & 1), y = 70 + ((i >> 1) & 1), z = 40 + (i >> 2); return [posKey(x, y, z), { bits: packFine(w.fineAt(x, y, z)!) }] as [number, Meta] })), regionOf([40, 70, 40], [41, 71, 41]))
    expect(c.meta.length).toBe(m.size); let r = c; for (let i = 0; i < 4; i++) r = rotateClip(r); expect(new Map(r.meta)).toEqual(new Map(c.meta))
    const t = unpackClip(packClip(rotateClip(c))); expect([...t.data]).toEqual([...rotateClip(c).data]); expect(t.meta.length).toBe(8)
  })
  it('mirrors along with the editor', () => { const { w, paint } = world(), f = emptyFine(); f.vox[0] = pal(f, B.stone, 0, true); paint((p) => p.fine(10, 70, 10, f), { ...NO_SYM, x: true, sx: 41, sz: 0 }); expect(w.fineAt(31, 70, 10)!.vox[15]).toBeGreaterThan(0); expect(w.fineAt(10, 70, 10)!.vox[0]).toBeGreaterThan(0) })
  it('adds to and cuts from what is there', () => {
    const { w, paint } = world(); paint((p) => p.put(10, 70, 10, B.stone)); const f = emptyFine(); for (let i = 0; i < 2048; i++) f.vox[i] = pal(f, B.gold, 0, true)
    paint((p) => p.fine(10, 70, 10, f, 'cut')); expect(count(w.fineAt(10, 70, 10)!)).toBe(2048); paint((p) => p.fine(10, 70, 10, f, 'add')); expect(count(w.fineAt(10, 70, 10)!)).toBe(4096)
  })
})
