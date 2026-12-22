import { describe, expect, it } from 'vitest'
import { B, byKey, variantOf } from '../../src/content/blocks'
import { breakTime, dropsOf } from '../../src/content/survival'
import { craft, options, RECIPES } from '../../src/game/recipes'
import { fuelOf, itemInfo, SMELT } from '../../src/game/items'
import { smelt } from '../../src/sim/furnace'
import { Fluids } from '../../src/sim/fluids'
import { Draft } from '../../src/sim/grid'
import type { Meta } from '../../src/net/codec'
import { land } from './land'

const grid = (rows: string, m: Record<string, string>) => rows.split('/').flatMap((r) => [...r].map((c) => (c === ' ' ? null : { id: m[c], n: 1 })))
const block = (k: string) => byKey.get(k)!
describe('recipes', () => {
  it('uses and makes only things that exist', () => {
    for (const r of RECIPES) { expect(itemInfo(r.out), r.out).toBeTruthy(); for (const c of r.cells) if (c) for (const o of options(c)) expect(itemInfo(o), `${r.out} needs ${o}`).toBeTruthy() }
    for (const [a, b] of Object.entries(SMELT)) { expect(itemInfo(a), a).toBeTruthy(); expect(itemInfo(b), b).toBeTruthy() }
  })
  it('makes the way to an iron pickaxe', () => {
    expect(craft(grid('L /  ', { L: 'oak_log' }), 2)!.out).toEqual({ id: 'oak_planks', n: 4 })
    expect(craft(grid(' P/ P', { P: 'oak_planks' }), 2)!.out).toEqual({ id: 'stick', n: 4 })
    expect(craft(grid('PP/PP', { P: 'birch_planks' }), 2)!.out.id).toBe('craft')
    expect(craft(grid('CCC/C C/CCC', { C: 'cobble' }), 3)!.out.id).toBe('furnace')
    expect(craft(grid('III/ S / S ', { I: 'iron_ingot', S: 'stick' }), 3)!.out.id).toBe('iron_pick')
    expect(craft(grid('II / IS/  S', { I: 'iron_ingot', S: 'stick' }), 3)).toBeNull()
  })
  it('works mirrored and anywhere in the grid', () => {
    const m = { I: 'iron_ingot', S: 'stick' }, a = craft(grid('II /IS / S ', m), 3)!, b = craft(grid(' II/ SI/ S ', m), 3)!
    expect(a.out.id).toBe('iron_axe'); expect(b.out.id).toBe('iron_axe')
  })
  it('mends two worn tools into one', () => {
    const r = craft([{ id: 'iron_pick', n: 1, w: 200 }, { id: 'iron_pick', n: 1, w: 200 }, null, null], 2)!
    expect(r.out.id).toBe('iron_pick'); expect(r.out.w).toBeLessThan(200)
  })
})
describe('digging', () => {
  it('takes as long as people are used to', () => {
    const t = (k: string, kind?: string, tier?: string) => breakTime(block(k), { kind, tier })
    expect(t('dirt')).toBeCloseTo(0.75, 2); expect(t('stone')).toBeCloseTo(7.5, 2); expect(t('stone', 'pick', 'wood')).toBeCloseTo(1.15, 2); expect(t('stone', 'pick', 'iron')).toBeCloseTo(0.4, 2)
    expect(t('oak_log')).toBeCloseTo(3, 2); expect(t('oak_log', 'axe', 'stone')).toBeCloseTo(0.75, 2); expect(t('obsidian', 'pick', 'diamond')).toBeCloseTo(9.4, 1); expect(t('bedrock', 'pick', 'diamond')).toBe(Infinity)
  })
  it('gives ore only to good enough tools', () => {
    const d = (k: string, kind?: string, tier?: string) => dropsOf(B[k], { kind, tier }, () => 0.5).map((x) => x[0])
    expect(d('stone')).toEqual([]); expect(d('stone', 'pick', 'wood')).toEqual(['cobble']); expect(d('iron_ore', 'pick', 'wood')).toEqual([]); expect(d('iron_ore', 'pick', 'stone')).toEqual(['raw_iron']); expect(d('diamond_ore', 'pick', 'stone')).toEqual([]); expect(d('diamond_ore', 'pick', 'iron')).toEqual(['diamond'])
  })
})
describe('furnace', () => {
  it('smelts eight things with one coal, ten seconds each', () => {
    expect(fuelOf('coal')).toBe(80)
    const m: Meta = { items: [['raw_iron', 9], ['coal', 1], null] }
    smelt(m, 9.9); expect(m.items![2]).toBeNull(); smelt(m, 0.2); expect(m.items![2]).toEqual(['iron_ingot', 1])
    for (let i = 0; i < 1000; i++) smelt(m, 0.1)
    expect(m.items![2]).toEqual(['iron_ingot', 8]); expect(m.items![0]).toEqual(['raw_iron', 1]); expect(m.items![1]).toBeNull()
  })
  it('comes out the same however long the steps are', () => {
    const run = (dt: number) => { const m: Meta = { items: [['beef', 20], ['oak_planks', 10], null] }; for (let t = 0; t < 120; t += dt) smelt(m, dt); return m.items }
    expect(run(120)).toEqual(run(0.25))
  })
})
describe('fluids', () => {
  const pond = () => { const w = land(4), d = new Draft(w), f = new Fluids(d, { washed: () => {}, hiss: () => {} }); return { w, put: (x: number, y: number, z: number, s: number) => { d.set(x, y, z, s); const b = d.flush(); if (b) w.apply(b); f.touch(x, y, z) }, run: (t: number) => { for (let i = 0; i < t * 20; i++) { f.step(0.05); const b = d.flush(); if (b) w.apply(b) } } } }
  const is = (s: number, k: string) => s >> 6 === B[k] >> 6
  it('spreads seven blocks of water and three of lava, and dries up', () => {
    const p = pond(); p.put(40, 64, 40, B.water); p.put(100, 64, 100, B.lava); p.run(20)
    expect(is(p.w.get(47, 64, 40), 'water')).toBe(true); expect(p.w.get(48, 64, 40)).toBe(0); expect(is(p.w.get(103, 64, 100), 'lava')).toBe(true); expect(p.w.get(104, 64, 100)).toBe(0)
    p.put(40, 64, 40, 0); p.run(20); for (let x = 30; x < 50; x++) expect(p.w.get(x, 64, 40)).toBe(0)
  })
  it('two sources make a third', () => { const p = pond(); for (let x = 39; x < 44; x++) for (const z of [39, 41]) p.put(x, 64, z, B.stone); p.put(40, 64, 40, B.water); p.put(42, 64, 40, B.water); p.run(5); expect(variantOf(p.w.get(41, 64, 40))).toBe(variantOf(B.water)); expect(is(p.w.get(41, 64, 40), 'water')).toBe(true) })
  it('water turns a lava source to obsidian and a stream to rough stone', () => { const p = pond(); p.put(40, 64, 40, B.lava); p.run(12); p.put(44, 64, 40, B.water); p.run(6); let c = 0, o = 0; for (let x = 34; x < 50; x++) for (let z = 34; z < 47; z++) { const s = p.w.get(x, 64, z); c += +is(s, 'cobble'); o += +is(s, 'obsidian') } expect(c).toBeGreaterThan(0); expect(o + c).toBeGreaterThan(1) })
  it('falls down a shaft', () => { const p = pond(); p.put(40, 80, 40, B.stone); p.put(40, 81, 40, B.water); p.run(12); expect(is(p.w.get(41, 70, 40), 'water')).toBe(true) })
})
