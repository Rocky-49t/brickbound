import { describe, expect, it } from 'vitest'
import { B, defOf } from '../../src/content/blocks'
import type { Slots } from '../../src/net/codec'
import { Creatures } from '../../src/sim/creatures'
import { place, type Placed } from './presetkit'

const slots = (q: Placed, [x, y, z]: [number, number, number]) => (q.k.meta.get(q.id(x, y, z))?.items ?? []) as Slots
const has = (q: Placed, at: [number, number, number], id: string) => slots(q, at).reduce((a, e) => a + (e?.[0] === id ? e[1] : 0), 0)
const fill = (q: Placed, at: [number, number, number], id: string, n: number, piles: number) => q.k.s.worldMeta([[q.id(...at), { ...q.k.meta.get(q.id(...at)), items: Array.from({ length: 27 }, (_, i) => (i < piles ? [id, n] : null)) as Slots }]])
/** Real animals, which only stand there. */
function animals(q: Placed) {
  const S = q.k.s, mobs = new Creatures({ world: q.k.w, light: () => 0xf0, biome: () => 0, hour: () => 12, wet: () => false, diff: () => 2, horde: () => 1, spawning: () => false, players: () => [], all: S.all, tell: () => {}, spill: S.spill, boom: () => {}, shoot: () => {}, door: () => {} }); Object.assign(S.sim, { mobs })
  return { mobs, add: (kind: string, x: number, y: number, z: number) => { const p = q.real(x, y, z); return mobs.add(kind as never, p[0] + 0.5, p[1], p[2] + 0.5, {})! } }
}

describe('the automatic farm', () => {
  it('brings in four crops, sorts them, and leaves the fields sown', { timeout: 30000 }, async () => {
    const q = await place('automatic_farm'), bins = [[10, 'potato'], [12, 'carrot'], [14, 'pumpkin'], [16, 'wheat_seeds'], [18, 'wheat']] as const, had = bins.map(([x, id]) => has(q, [x, 1, 0], id)); q.k.go(50)
    bins.forEach(([x, id], i) => { if (id !== 'wheat_seeds') expect(has(q, [x, 1, 0], id), id).toBeGreaterThan(had[i] + 3); expect(slots(q, [x, 1, 0]).every((e) => !e || e[0] === id), id).toBe(true) }); expect(slots(q, [21, 1, 0]).filter(Boolean)).toEqual([]); expect(q.k.s.drops.size).toBe(0)
    for (const [x, z, key] of [[-9, -4, 'wheat'], [-1, -4, 'carrots'], [-9, 4, 'potatoes']] as const) for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) { const k = q.key(x + i, 0, z + j); if (!['lily', 'arm', 'barrel'].includes(k)) expect(k).toBe(key) }
    // the switch
    q.lever(9, 1, -3, false); q.k.go(1); for (const [x, y, z] of [[-9, 0, -4], [18, 1, -4]] as const) expect(q.val(x, y, z)).toBe(0)
  })
  it('a full barrel lights its lamp and rings the bell once', async () => {
    const q = await place('automatic_farm'), bell = () => q.val(12, 3, -5); expect(q.key(18, 0, 0)).toBe('lamp_off'); fill(q, [18, 1, 0], 'wheat', 64, 26); let rang = 0; for (let i = 0; i < 40; i++) { q.k.go(0.1); if (bell()) rang++ }
    expect(q.key(18, 0, 0)).toBe('lamp'); expect(q.key(16, 0, 0)).toBe('lamp_off'); expect(rang).toBeGreaterThan(10); expect(bell()).toBe(0)
  })
  it('shears and feeds the sheep, feeds the chickens and gathers their eggs', { timeout: 30000 }, async () => {
    const q = await place('automatic_farm'), { mobs, add } = animals(q), sheep = [add('sheep', 17, 0, -7), add('sheep', 15, 0, -7)], hens = [add('chicken', 15, 0, 6), add('chicken', 16, 0, 6)], egg = q.real(11, 0, 7); q.k.s.spill('egg', 1, egg[0] + 0.5, egg[1] + 0.2, egg[2] + 0.5, 0, 0, 0); q.k.go(14)
    expect(sheep.every((m) => m.bare)).toBe(true); expect(has(q, [14, 0, -3], 'wool')).toBeGreaterThan(4); expect(sheep.some((m) => m.love > 0 || m.bred > 0)).toBe(true); expect(hens.some((m) => m.love > 0 || m.bred > 0)).toBe(true); expect(has(q, [12, 0, 3], 'egg')).toBe(3); void mobs
  })
})

describe('the ammunition works', () => {
  it('two mixers, two presses and two arms make rounds and pack them', { timeout: 30000 }, async () => {
    const q = await place('ammunition_works'); q.k.go(60)
    for (const [x, z, id, n] of [[-4, -5, 'ammo_light', 100], [5, 6, 'ammo_medium', 60]] as const) expect(has(q, [x, 0, z], id), id).toBeGreaterThan(n)
    expect(has(q, [7, 0, -1], 'sulfur')).toBeLessThan(100); expect(has(q, [-6, 0, 2], 'copper_ingot')).toBeLessThan(110); expect(q.k.s.drops.size).toBe(0)
    // Nobody ever made gears or plates.
    for (const m of q.k.meta.values()) for (const e of m.items ?? []) expect(['gear', 'plate'].includes(e?.[0] ?? '')).toBe(false)
  })
  it('a press waits when something is missing, and when the crates are full', { timeout: 30000 }, async () => {
    const q = await place('ammunition_works'); for (const [x, z] of [[1, 0], [7, -1], [7, 1]]) fill(q, [x, 0, z] as [number, number, number], 'coal', 0, 0)
    q.k.go(25); expect(q.val(0, 0, 0)).toBe(0); expect(q.key(-8, 4, -2)).toBe('lamp_off'); for (const m of q.k.meta.values()) for (const e of m.items ?? []) expect(['gear', 'plate'].includes(e?.[0] ?? '')).toBe(false)
    const f = await place('ammunition_works'); f.k.go(1); expect(f.val(0, 0, 0)).toBe(100); for (const [x, y] of [[-4, 0], [-4, 1], [0, 0], [0, 1]]) fill(f, [x, y, -5], 'ammo_light', 64, 27); let blew = 0; for (let i = 0; i < 30; i++) { f.k.go(0.1); if (f.val(-6, 6, -8)) blew++ }
    expect(f.val(0, 0, 0)).toBe(0); expect(f.val(1, 0, 1)).toBe(100); expect(blew).toBeGreaterThan(5); expect(f.val(-6, 6, -8)).toBe(0)
  })
})

describe('the enrichment plant', () => {
  it('turns ore into reactor uranium, weapon uranium and plutonium, and never gets too hot', { timeout: 60000 }, async () => {
    const q = await place('enrichment_plant'), raw = has(q, [0, 0, 0], 'raw_uranium'); let most = 0; for (let i = 0; i < 26; i++) { q.k.go(5); most = Math.max(most, q.k.meta.get(q.id(6, 0, -1))?.fire ?? 0) }
    expect(has(q, [0, 0, 0], 'raw_uranium')).toBeLessThan(raw - 15); expect(has(q, [4, 0, 0], 'yellowcake')).toBeGreaterThan(0); expect(has(q, [6, 0, 2], 'weapon_uranium')).toBeGreaterThan(1); expect(has(q, [7, 0, -1], 'plutonium')).toBeGreaterThan(0); expect(most).toBeGreaterThan(40); expect(most).toBeLessThan(60); expect(q.k.s.drops.size).toBe(0)
  })
  it('the lever lets the reactor cool down', { timeout: 30000 }, async () => { const q = await place('enrichment_plant'), T = () => q.k.meta.get(q.id(6, 0, -1))?.fire ?? 0; q.k.go(25); const was = T(); expect(was).toBeGreaterThan(20); q.lever(9, 1, -3, false); q.k.go(8); expect(T()).toBeLessThan(was - 8) })
})

describe('the tree farm and sawmill', () => {
  it('fells, plants again with its own saplings, and turns the logs into planks and charcoal', { timeout: 30000 }, async () => {
    const q = await place('tree_farm_and_sawmill'), wood = slots(q, [8, 0, -4])[0]![0].replace('_planks', ''), had = has(q, [8, 0, -4], wood + '_planks'); q.k.go(45)
    expect(has(q, [8, 0, -4], wood + '_planks')).toBeGreaterThan(had + 40); let young = 0; for (const X of [-17, -7]) for (const s of [-1, 1]) for (const [x, z] of [[-3, 2], [-3, -1], [0, 3], [3, 2], [3, -1]]) { const key = q.key(X + x, 0, 4 * s + z * s); expect(key).toBe(wood + '_sapling'); young++ } expect(young).toBe(20)
    expect(has(q, [2, 0, 0], wood + '_log')).toBeGreaterThan(8); expect(has(q, [-15, 0, 0], wood + '_sapling')).toBeGreaterThan(20); expect(q.k.s.drops.size).toBe(0)
  })
  it('stops sending logs to the furnace once there is charcoal enough', { timeout: 30000 }, async () => {
    const q = await place('tree_farm_and_sawmill'), wood = slots(q, [8, 0, -4])[0]![0].replace('_planks', ''), n = () => has(q, [2, 0, 0], wood + '_log'); fill(q, [2, 0, 2], 'charcoal', 64, 3); const a = n(); q.k.go(30); expect(n()).toBe(a); expect(q.val(2, 1, 0)).toBe(0)
  })
  it('its lever stops axes, belt and saw', async () => { const q = await place('tree_farm_and_sawmill'); q.lever(10, 1, -5, false); q.k.go(1); for (const [x, y, z] of [[-17, 1, -4], [-7, 1, 4], [8, 0, 0], [-21, 2, 0]] as const) expect(q.val(x, y, z)).toBe(0); expect(defOf(B.arm).key).toBe('arm') })
})
