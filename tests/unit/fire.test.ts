import { describe, expect, it } from 'vitest'
import { B, blocks, BURN } from '../../src/content/blocks'
import { dropsOf } from '../../src/content/survival'
import { itemInfo } from '../../src/game/items'
import { Inventory } from '../../src/game/inventory'
import { Player } from '../../src/game/player'
import { Blaze } from '../../src/sim/blaze'
import { Draft } from '../../src/sim/grid'
import { LEGACY } from '../../src/engine/world'
import { land } from './land'

const site = (o: { wet?: boolean; spreads?: boolean } = {}) => {
  const w = land(4), d = new Draft(w), f = new Blaze(d, { wet: () => !!o.wet, spreads: () => o.spreads !== false, whole: (x, y, z) => [[x, y, z]], prime: () => {}, hiss: () => {} })
  const flush = () => { const b = d.flush(); if (b) w.apply(b) }
  const put = (x: number, y: number, z: number, s: number) => { d.set(x, y, z, s); flush(); f.touch(x, y, z, s); flush() }
  const count = (s: number) => { let n = 0; for (let x = 30; x < 60; x++) for (let y = 60; y < 90; y++) for (let z = 30; z < 60; z++) n += +(w.get(x, y, z) >> 6 === s >> 6); return n }
  return { w, d, f, put, count, run: (t: number) => { for (let i = 0; i < t * 5; i++) { f.step(0.2); flush() } } }
}
describe('fire', () => {
  it('knows what burns', () => { for (const k of ['oak_log', 'oak_planks', 'oak_leaves', 'wool_red', 'hay', 'tall_grass']) expect(BURN[B[k] >> 6], k).toBeGreaterThan(0); for (const k of ['stone', 'chest', 'craft', 'dirt', 'steel', 'water']) expect(BURN[B[k] >> 6], k).toBe(0) })
  it('goes out by itself on bare ground', () => { const p = site(); p.put(40, 64, 40, B.fire); expect(p.count(B.fire)).toBe(1); p.run(60); expect(p.count(B.fire)).toBe(0) })
  it('burns wool away and spreads through it', () => {
    const p = site(); for (let x = 40; x < 46; x++) for (let z = 40; z < 46; z++) for (let y = 64; y < 67; y++) p.put(x, y, z, B.wool_red)
    for (let z = 40; z < 46; z++) p.put(39, 64, z, B.fire)
    let most = 0; for (let i = 0; i < 30; i++) { p.run(4); most = Math.max(most, p.count(B.fire)) } expect(most).toBeGreaterThan(8); p.run(400); expect(p.count(B.wool_red)).toBeLessThan(90); p.run(600); expect(p.count(B.fire)).toBe(0)
  })
  it('harms nothing where it may not spread', () => { const p = site({ spreads: false }); p.put(41, 64, 40, B.wool_red); p.put(40, 64, 40, B.fire); p.run(200); expect(p.count(B.wool_red)).toBe(1); expect(p.count(B.fire)).toBe(1) })
  it('is put out by rain', () => { const p = site({ wet: true }); p.put(41, 64, 40, B.wool_red); for (let z = 40; z < 50; z++) p.put(40, 64, z, B.fire); p.run(60); expect(p.count(B.fire)).toBe(0) })
  it('dies with what it burned on, and never does on ember rock', () => {
    const p = site(); p.put(40, 70, 40, B.wool_red); p.put(41, 70, 40, B.fire); expect(p.count(B.fire)).toBe(1); p.put(40, 70, 40, 0); expect(p.count(B.fire)).toBe(0)
    p.put(50, 64, 50, B.ember); p.put(50, 65, 50, B.fire); p.run(300); expect(p.w.get(50, 65, 50)).toBe(B.fire)
  })
})
describe('leaves', () => {
  it('of every tree can leave a sapling of that tree', () => {
    for (const d of blocks) if (d.sound === 'leaves' && d.key.endsWith('_leaves')) { const got = dropsOf(d.id << 6, {}, () => 0.001).map((x) => x[0]).filter((k) => k.endsWith('_sapling')); expect(got, d.key).toHaveLength(1); expect(itemInfo(got[0]), got[0]).toBeTruthy() }
  })
})
describe('gravestones', () => {
  it('give everything back to where it was', () => {
    const v = new Inventory(); v.slots[3] = { id: 'iron_sword', n: 1, w: 9 }; v.slots[20] = { id: 'stone', n: 40 }; v.slots[37] = { id: 'iron_chest', n: 1 }; v.slots[40] = { id: 'shield', n: 1 }; v.cursor = { id: 'dirt', n: 5 }
    const before = v.slots.slice(0, 41).map((s) => s && { ...s }), items = v.bury()
    expect(items).toHaveLength(41); expect(v.slots.every((s) => !s)).toBe(true); expect(items.some((s) => s?.[0] === 'dirt')).toBe(true)
    v.slots[3] = { id: 'torch', n: 2 }; v.open({ box: 'grave', items }); v.takeAll()
    expect(v.boxItems().every((s) => !s)).toBe(true); expect(v.slots[3]).toEqual({ id: 'torch', n: 2 }); expect(v.slots[20]).toEqual(before[20]); expect(v.slots[37]).toEqual(before[37]); expect(v.slots[40]).toEqual(before[40])
    expect(v.slots.slice(0, 36).find((s) => s?.id === 'iron_sword')).toEqual({ id: 'iron_sword', n: 1, w: 9 })
  })
  it('keep what there is no room for, and take nothing in', () => {
    const v = new Inventory(); v.slots.fill({ id: 'dirt', n: 64 }, 0, 36); v.open({ box: 'grave', items: [['stone', 5], ...Array(40).fill(null)] }); v.takeAll()
    expect(v.boxItems()[0]).toEqual(['stone', 5]); v.quickMove(9); expect(v.boxItems()[1]).toBeNull(); v.cursor = { id: 'dirt', n: 1 }; v.left(62); expect(v.cursor).toEqual({ id: 'dirt', n: 1 })
  })
  it('can be made for show', () => { expect(itemInfo('grave')).toBeTruthy() })
})
describe('jumping', () => {
  for (const fps of [15, 24, 30, 60, 144]) it(`gets up one block from a standing start at ${fps} frames a second`, () => {
    const w = land(4, { ...LEGACY, scale: 1 }), d = new Draft(w); for (let z = 30; z < 50; z++) d.set(45, 64, z, B.stone)
    w.apply(d.flush()!)
    const p = new Player(w); p.put(44.7, 64, 40.5); p.yaw = -Math.PI / 2 // facing the block, right up against it
    let t = 0; for (; t < 1.2 && !(p.body.ground && p.body.y > 64.9); t += 1 / fps) p.move(1 / fps, { x: 0, z: 1, jump: t < 0.2, sneak: false, hold: false })
    expect(p.body.y).toBeCloseTo(65, 1); expect(t).toBeLessThan(0.6)
  })
  it('does not reach a block and a half', () => {
    const w = land(4, { ...LEGACY, scale: 1 }), d = new Draft(w); for (let z = 30; z < 50; z++) { d.set(45, 64, z, B.stone); d.set(45, 65, z, B.stone_slab) }
    w.apply(d.flush()!)
    const p = new Player(w); p.put(44.7, 64, 40.5); p.yaw = -Math.PI / 2; let top = 0
    for (let t = 0; t < 3; t += 1 / 60) { p.move(1 / 60, { x: 0, z: 1, jump: true, sneak: false, hold: false }); if (p.body.ground) top = Math.max(top, p.body.y) }
    expect(top).toBeLessThan(64.2)
  })
})
