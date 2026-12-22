import { describe, expect, it } from 'vitest'
import { B, byKey, defOf, S, stateOf } from '../../src/content/blocks'
import { convert, merge } from '../../src/game/convert'
import { decodeWorld, encodeWorld, noExtras } from '../../src/net/codec'
import { diffWorld } from '../../src/net/codec'
import { BatchBuilder, LEGACY, posKey, World, type WorldDef } from '../../src/engine/world'

const P = B.oak_planks
const world = (d: WorldDef) => { const w = new World(); w.setup(d); return w }
const open = (d: Uint8Array) => { const w = world({ type: 'flat', scale: 1, size: 0, seed: 0 }), s = decodeWorld(d); w.apply(diffWorld(w, s.mods)); for (let x = -2; x < 3; x++) for (let z = -2; z < 3; z++) w.install(x, z, w.source!(x, z)); return { w, s } }
describe('turning half-size worlds into full-size ones', () => {
  it('keeps the shape that eight small blocks made', () => {
    expect(merge([P, P, P, P, P, P, P, P])).toBe(P); expect(merge([P, P, P, P, 0, 0, 0, 0])).toBe(S('oak_planks_slab', 0)); expect(merge([0, 0, 0, 0, P, P, P, P])).toBe(S('oak_planks_slab', 1))
    expect(defOf(merge([P, P, P, P, P, 0, P, 0])).shape).toBe('stairs'); expect(defOf(merge([P, 0, P, 0, P, 0, P, 0])).shape).toBe('slab'); expect(merge([0, 0, 0, 0, P, 0, 0, 0])).toBe(0)
    expect(merge([B.water, B.water, B.water, B.water, 0, 0, 0, 0])).toBe(B.water); expect(merge([B.stone, B.stone, P, P, P, P, P, B.stone])).toBe(P)
  })
  it('shrinks a house with a door, a sign and its wiring', () => {
    const w = world(LEGACY), e = new BatchBuilder(), door = byKey.get('oak_door')!.id, m = noExtras()
    for (let x = 256; x < 264; x++) for (let y = 64; y < 70; y++) e.set(x, y, 256, P)
    for (let c = 0; c < 2; c++) for (let r = 0; r < 4; r++) e.set(258 + c, 64 + r, 256, stateOf(door, 1 | (c << 3) | (r << 4)))
    e.set(262, 64, 260, S('sign')); m.meta.set(posKey(262, 64, 260), { text: 'Hi' }); e.set(270, 64, 256, S('lever')); m.meta.set(posKey(270, 64, 256), { links: [posKey(258, 64, 256)] })
    w.apply(e.build()); const r = convert(encodeWorld(w, m), {}, 'shrink'), o = open(r.data); expect(r.rules.world).toMatchObject({ scale: 1, type: 'flat' }); expect(r.rules.spawn).toEqual([0.25, 64, 0.25, 0])
    expect(defOf(o.w.get(0, 64, 0))).toMatchObject({ base: 'oak_planks' }); expect(defOf(o.w.get(1, 64, 0)).key).toBe('oak_door1'); expect(o.w.get(1, 65, 0)).toBe(o.w.get(1, 64, 0) | 16); expect(defOf(o.w.get(1, 66, 0)).base).toBe('oak_planks'); expect(o.w.get(0, 67, 0)).toBe(0)
    expect(o.s.meta.get(posKey(3, 64, 2))).toEqual({ text: 'Hi' }); expect(o.s.meta.get(posKey(7, 64, 0))!.links).toEqual([posKey(1, 64, 0)]); expect(o.w.get(40, 63, 40)).toBe(B.grass)
  })
  it('can keep every block instead', () => {
    const w = world(LEGACY), e = new BatchBuilder(); e.set(256, 64, 250, P); e.set(300, 63, 256, 0)
    w.apply(e.build()); const o = open(convert(encodeWorld(w, noExtras()), { spawn: [260, 70, 256, 1] }, 'keep').data); expect(o.w.get(0, 64, -6)).toBe(P); expect(o.w.get(44, 63, 0)).toBe(0); expect(o.w.get(45, 63, 0)).toBe(B.grass)
    expect(convert(null, {}, 'keep').rules.spawn).toEqual([0.5, 64, 0.5, 0])
  })
  it('knows that newer half-size worlds are centred on zero', () => {
    const def: WorldDef = { type: 'flat', scale: 2, size: 512, seed: 4 }, w = world(def), e = new BatchBuilder()
    for (let x = -12; x < 4; x++) for (let z = -4; z < 0; z++) for (let y = 60; y < 68; y++) e.set(x, y, z, P)
    w.apply(e.build()); const r = convert(encodeWorld(w, noExtras()), { world: def }, 'shrink'), o = open(r.data)
    expect(r.rules.world).toMatchObject({ scale: 1, size: 256 }); for (const [x, y, z, s] of [[-6, 64, -2, P], [1, 65, -1, P], [-6, 62, -2, P], [2, 64, -1, 0], [-7, 64, -1, 0]]) expect(o.w.get(x, y, z)).toBe(s)
  })
})
