import { describe, expect, it } from 'vitest'
import { B, byKey, S, stateOf, variantOf } from '../../src/content/blocks'
import { BatchBuilder, posKey } from '../../src/engine/world'
import { useOf } from '../../src/factory/uses'
import { turnMeta } from '../../src/motion/gather'
import type { Cfg, Slots } from '../../src/net/codec'
import { Creatures } from '../../src/sim/creatures'
import { gunId, GUNS } from '../../src/weapons/guns'
import { kit, shop } from './rigkit'

const Y = 70, st = (key: string, v = 0) => stateOf(byKey.get(key)!.id, v), at = (x: number, y: number, z: number) => posKey(x, y, z)
type P3 = [number, number, number]
type K = Awaited<ReturnType<typeof here>>
/** Flat ground of a kind with an arm in the middle and a battery below it; animals and monsters are real. */
const here = async (f: (p: (x: number, y: number, z: number, s: number) => void) => void, ground = B.stone) => {
  const k = await shop(await kit()); k.build((p) => { for (let x = -12; x <= 12; x++) for (let z = -12; z <= 12; z++) { p(x, Y - 1, z, ground); p(x, Y - 2, z, B.stone) } p(0, Y, 0, S('arm')); p(0, Y - 1, 0, S('battery')); f(p) })
  const S0 = k.s, w = k.w, set = (l: [number, number, number, number][]) => k.build((p) => { for (const q of l) p(...q) })
  const mobs = new Creatures({ world: w, light: () => 0xf0, biome: () => 0, hour: () => 12, wet: () => false, diff: () => 2, horde: () => 1, spawning: () => false, players: () => [], all: S0.all, tell: () => {}, spill: S0.spill, boom: () => {}, shoot: () => {}, door: () => {} })
  const taps = new Map<string, boolean>(), arrows: any[] = []
  Object.assign(S0.sim, { mobs, dry: (...c: P3) => taps.has(c.join()), bleed: (...c: P3) => { taps.set(c.join(), true); return 2 }, richen: (x: number, y: number, z: number) => { const s = w.get(x, y, z); set([[x, y, z, stateOf(s >> 6, Math.min(7, variantOf(s) + 3))]]) }, launch: (...l: any[]) => arrows.push(l) })
  if (!k.works.signals) k.works.start(); return Object.assign(k, { mobs, arrows, set })
}
const give = (k: K, tool: string | null, cfg?: Cfg, links?: [P3, 'take' | 'put'][]) => k.s.worldMeta([[at(0, Y, 0), { items: [tool ? [tool, 1] : null, null, null, null, null], ...(cfg ? { cfg } : {}), ...(links ? { links: links.map((l) => at(...l[0])), ends: links.map((l) => [l[1], '']) } : {}) }]])
const fill = (k: K, p: P3, ...l: [string, number][]) => { const it = k.s.sim.stock(...p).slice() as Slots; l.forEach((e, i) => (it[i] = e)); k.s.sim.restock(...p, it) }
const has = (k: K, p: P3, id: string) => (k.s.sim.stock(...p) as Slots).reduce((a, e) => a + (e?.[0] === id ? e[1] : 0), 0)
const held = (k: K) => k.meta.get(at(0, Y, 0))!.items!
const CHEST: P3 = [1, Y, 0], BOX: P3 = [-1, Y, 0]

describe('a mechanical arm', () => {
  it('knows what each thing is for', () => {
    expect(['iron_hoe', 'shears', 'iron_pick', 'diamond_axe', 'bucket', 'bow', 'wheat', 'carrot', 'bone_meal', 'tool:wrench', 'fishing_rod', '', 'stone', 'glass', 'water_bucket'].map((i) => useOf(i))).toEqual(['hoe', 'shears', 'pick', 'axe', 'bucket', 'bow', 'food', 'food', 'meal', 'wrench', 'rod', 'carry', null, null, null])
  })
  it('carries things between places with an empty claw, and only what fits there', async () => {
    const k = await here((p) => { p(3, Y, 0, S('chest')); p(-3, Y, 1, S('furnace')); p(0, Y + 2, 2, S('barrel')) })
    give(k, null, undefined, [[[3, Y, 0], 'take'], [[-3, Y, 1], 'put']]); fill(k, [3, Y, 0], ['dirt', 5], ['raw_iron', 20], ['coal', 9]); k.go(9)
    expect(k.s.sim.stock(-3, Y, 1)).toEqual([['raw_iron', 20], ['coal', 9], null]); expect(has(k, [3, Y, 0], 'dirt')).toBe(5); expect(held(k).every((e) => !e)).toBe(true)
    // A list, a smaller handful, and a second place that takes the rest.
    give(k, null, { only: ['dirt'], but: 'yes', n: 1 }, [[[3, Y, 0], 'take'], [[0, Y + 2, 2], 'put']]); fill(k, [3, Y, 0], ['dirt', 5], ['apple', 3]); k.go(1.5); expect(has(k, [0, Y + 2, 2], 'apple')).toBeLessThan(3); k.go(6); expect(has(k, [0, Y + 2, 2], 'apple')).toBe(3); expect(has(k, [3, Y, 0], 'dirt')).toBe(5)
  })
  it('stops for a signal of 0 and without current, and says whether it is at work', async () => {
    const k = await here((p) => { p(3, Y, 0, S('chest')); p(-3, Y, 0, S('chest')); p(0, Y, 3, S('lever', 2)); p(0, Y, -2, S('lamp_off')) }); const m = at(0, Y, 0)
    k.s.worldMeta([[at(0, Y, 3), { links: [m] }]]); give(k, null, undefined, [[[3, Y, 0], 'take'], [[-3, Y, 0], 'put']]); k.s.worldMeta([[m, { ...k.meta.get(m), links: [...k.meta.get(m)!.links!, at(0, Y, -2)], ends: [...k.meta.get(m)!.ends!, ['work', '']] }]])
    fill(k, [3, Y, 0], ['dirt', 64], ['dirt', 64]); k.go(2); expect(has(k, [-3, Y, 0], 'dirt')).toBe(0); expect(k.key(0, Y, -2)).toBe('lamp_off')
    k.set([[0, Y, 3, S('lever', 10)]]); k.go(3); expect(has(k, [-3, Y, 0], 'dirt')).toBeGreaterThan(15); expect(k.key(0, Y, -2)).toBe('lamp'); k.set([[0, Y - 1, 0, B.stone]]); k.go(0.5); const n = has(k, [-3, Y, 0], 'dirt'); k.go(2); expect(has(k, [-3, Y, 0], 'dirt')).toBe(n)
  })
  it('puts things on belts, takes them off, and picks up what lies about', async () => {
    const k = await here((p) => { for (let x = -3; x <= 3; x++) p(x, Y, 2, st('belt', 3)); p(4, Y, 2, S('chest')); p(-3, Y, 3, S('battery')); p(0, Y, -2, S('barrel')) })
    give(k, null, undefined, [[[0, Y, 2], 'put']]); k.s.spill('bone', 6, 2.5, Y + 0.5, -1.5); k.go(6); expect(has(k, [4, Y, 2], 'bone')).toBe(6); expect(k.s.drops.size).toBe(0)
    give(k, null, undefined, [[[0, Y, 2], 'take'], [[0, Y, -2], 'put']]); for (let i = 0; i < 3; i++) { k.works.belts.put(at(-3, Y, 2), 'coal', 5, 0, 0.1, -1); k.go(1.4) } k.go(3); expect(has(k, [0, Y, -2], 'coal') + has(k, [4, Y, 2], 'coal')).toBe(15); expect(has(k, [0, Y, -2], 'coal')).toBeGreaterThan(4)
  })
  it('with a hoe makes fields by the water, sows, harvests and sows again', async () => {
    const k = await here((p) => { p(1, Y, 0, S('chest')); p(0, Y - 1, 3, B.water) }, B.dirt); give(k, 'iron_hoe'); fill(k, CHEST, ['wheat_seeds', 64], ['wheat_seeds', 64]); k.go(60)
    const crops = () => { const l: P3[] = []; for (let x = -5; x <= 5; x++) for (let z = -5; z <= 5; z++) if (k.key(x, Y, z) === 'wheat') l.push([x, Y, z]); return l }, n = crops().length; expect(n).toBeGreaterThan(30); expect(has(k, CHEST, 'wheat_seeds')).toBe(128 - n)
    k.set(crops().map((c) => [...c, st('wheat', 7)] as any)); k.go(50); expect(crops().length).toBe(n); expect(crops().every((c) => variantOf(k.w.get(...c)) === 0)).toBe(true); const got = has(k, CHEST, 'wheat') + held(k).reduce((a, e) => a + (e?.[0] === 'wheat' ? e[1] : 0), 0); expect(got).toBe(n)
  })
  it('with a hoe leaves meadows alone when told to, and picks melons, reeds and berries', async () => {
    const k = await here((p) => { p(1, Y, 0, S('chest')); p(0, Y - 1, 3, B.water); p(2, Y - 1, 2, S('farmland', 1)); p(2, Y, 2, st('melon_stem', 7)); p(3, Y, 2, S('melon')); p(-2, Y, 0, S('reeds')); p(-2, Y + 1, 0, S('reeds')); p(-2, Y + 2, 0, S('reeds')); p(0, Y, -3, st('berry_bush', 6)) }, B.grass)
    give(k, 'iron_hoe', { till: false }); fill(k, CHEST, ['wheat_seeds', 9]); k.go(8); expect(has(k, CHEST, 'melon_slice')).toBeGreaterThan(2); expect(has(k, CHEST, 'reeds')).toBe(2); expect(has(k, CHEST, 'berries')).toBeGreaterThan(1); expect(k.key(2, Y, 2)).toBe('melon_stem'); expect(k.key(-2, Y, 0)).toBe('reeds'); expect(k.key(-1, Y - 1, 1)).toBe('grass'); expect(has(k, CHEST, 'wheat_seeds')).toBe(9)
  })
  it('with an axe fells trees whole and plants new ones, but leaves posts standing', async () => {
    const k = await here((p) => { p(1, Y, 0, S('chest')); for (let y = 0; y < 5; y++) p(3, Y + y, 0, S('oak_log')); for (let x = 2; x <= 4; x++) for (let z = -1; z <= 1; z++) for (let y = 3; y < 6; y++) if (x !== 3 || z || y === 5) p(x, Y + y, z, S('oak_leaves')); for (let y = 0; y < 3; y++) p(-3, Y + y, 2, S('birch_log')) }, B.grass)
    give(k, 'iron_axe'); fill(k, CHEST, ['oak_sapling', 6]); k.go(14); expect(has(k, CHEST, 'oak_log')).toBe(5); expect(k.key(-3, Y, 2)).toBe('birch_log'); let n = 0; for (let x = -5; x <= 5; x++) for (let z = -5; z <= 5; z++) if (k.key(x, Y, z) === 'oak_sapling') n++; expect(n).toBeGreaterThan(3); expect(k.key(3, Y + 4, 0)).toBe('air')
  })
  it('with a pickaxe takes ore, and stone only where it is told to', async () => {
    const k = await here((p) => { p(1, Y, 0, S('chest')); p(3, Y, 1, S('iron_ore')); p(3, Y, -1, S('diamond_ore')); p(-3, Y, 0, S('stone')); p(-3, Y, 1, S('crusher')) })
    give(k, 'stone_pick'); k.go(7); expect(has(k, CHEST, 'raw_iron')).toBe(1); expect(k.key(3, Y, -1)).toBe('diamond_ore'); expect(k.key(-3, Y, 0)).toBe('stone'); expect(k.key(2, Y - 1, 0)).toBe('stone')
    give(k, 'iron_pick', { side: '1' }); k.go(16); expect(k.key(-3, Y, 0)).toBe('air'); expect(k.key(-3, Y, 1)).toBe('crusher'); expect(k.key(3, Y - 1, 0)).toBe('stone'); expect(has(k, CHEST, 'cobble') + held(k).reduce((a, e) => a + (e?.[0] === 'cobble' ? e[1] : 0), 0)).toBeGreaterThan(3)
    // Settings turn along with the arm.
    expect(turnMeta({ cfg: { side: '1' } }, 1).cfg!.side).not.toBe('1'); expect(turnMeta(turnMeta({ cfg: { side: '1' } }, 1), 3).cfg!.side).toBe('1')
  })
  it('shears, milks and feeds animals, and stops at a number of them', async () => {
    const k = await here((p) => { p(1, Y, 0, S('chest')) }, B.grass), M = k.mobs; const pen = () => { for (const m of M.list.values()) { m.x = Math.max(-3, Math.min(3, m.x)); m.z = Math.max(-3, Math.min(3, m.z)) } }
    const s = M.add('sheep', 2.5, Y, 2.5)!; give(k, 'shears'); k.go(4, pen); expect(s.bare).toBe(true); expect(has(k, CHEST, 'wool')).toBeGreaterThan(0)
    M.add('cow', -2, Y, 2)!; M.add('cow', -2, Y, -2)!; give(k, 'bucket'); fill(k, CHEST, ['bucket', 5]); k.go(6, pen); expect(has(k, CHEST, 'milk_bucket')).toBe(2); expect(has(k, CHEST, 'bucket')).toBe(5) /* nothing runs out here */
    give(k, 'wheat', { most: 3 }); fill(k, CHEST, ['wheat', 9], ['stick', 1]); k.go(4, pen); const cows = [...M.list.values()].filter((m) => m.kind === 'cow'); expect(cows.every((m) => m.love > 0 || m.bred > 0)).toBe(true); expect(has(k, CHEST, 'wheat')).toBeLessThanOrEqual(9)
  })
  it('fights with a sword, a bow and a gun, but not animals', async () => {
    const k = await here((p) => { p(1, Y, 0, S('chest')) }, B.grass), M = k.mobs, cow = M.add('cow', 3, Y, 0)!, foe = M.add('rotter', -2.5, Y, 0.5, { fire: 0 })!, hp = cow.hp; give(k, 'iron_sword'); for (let i = 0; i < 15 && foe.hp > 0; i++) k.go(1, () => { foe.x = -2.5; foe.z = 0.5; foe.fire = 0; foe.hurtT -= 1 / 60 }); expect(foe.hp).toBeLessThanOrEqual(0); expect(cow.hp).toBe(hp)
    const far = M.add('rattler', -12, Y, 0.5)!; give(k, 'bow'); k.go(4.5, () => { far.x = -12; far.z = 0.5; far.fire = 0 }); expect(k.arrows.length).toBeGreaterThanOrEqual(3); const [kind, p, v] = k.arrows[0]; expect(kind).toBe('arrow'); expect(v[0]).toBeLessThan(-30); expect(Math.hypot(p[0], p[2])).toBeLessThan(3)
    // A gun fires as fast as it can, not only when the arm happens to look again.
    const gun = gunId(GUNS.find((g) => g[1].act === 'a')![1]), shots = () => k.s.log.filter((m: any) => m.t === 'shot').length; give(k, gun); far.hp = 1e6; k.go(8, () => { far.x = -12; far.z = 0.5; far.fire = 0 }); /* about 7 a second, less the time it takes to load */ const n = shots(); expect(n).toBeGreaterThan(25)
  })
  it('catches fish, makes plants grow, and mends cracks', async () => {
    const k = await here((p) => { p(1, Y, 0, S('chest')); for (let z = 2; z <= 4; z++) for (let x = -1; x <= 1; x++) { p(x, Y - 1, z, B.water); p(x, Y - 2, z, B.water) } p(-2, Y - 1, 0, S('farmland', 1)); p(-2, Y, 0, st('wheat', 0)); p(0, Y, -2, S('steel')) }, B.grass)
    give(k, 'bone_meal'); fill(k, CHEST, ['bone_meal', 9]); k.go(9); expect(variantOf(k.w.get(-2, Y, 0))).toBe(7); give(k, 'fishing_rod'); k.go(20); expect(k.s.sim.stock(...CHEST).concat(held(k).slice(1)).some((e: any) => e && ['trout', 'salmon', 'string', 'leather'].includes(e[0]))).toBe(true)
    const H = k.works.arms!.harm, q = at(0, Y, -2); (H as any).worn.set(q, { f: 0.5, t: 1e9 }); give(k, 'tool:wrench'); k.go(3); expect(H.part(q)).toBe(0)
  })
  it('wears tools out where things run out, and takes the next one', async () => {
    const k = await here((p) => { p(1, Y, 0, S('chest')); for (let z = -3; z <= 3; z++) p(3, Y, z, S('coal_ore')) }); k.s.game.rules = { mode: 'survival' }; k.s.worldMeta([[at(0, Y - 1, 0), { tank: ['volt', 11000] }]])
    k.s.worldMeta([[at(0, Y, 0), { items: [['wood_pick', 1, 56], null, null, null, null] }]]); fill(k, CHEST, ['stick', 1], ['wood_pick', 1]); k.go(24); expect(held(k)[0]?.[0]).toBe('wood_pick'); expect(held(k)[0]?.[2] ?? 0).toBeLessThan(10); expect(has(k, CHEST, 'wood_pick')).toBe(0); expect(has(k, CHEST, 'coal')).toBeGreaterThan(3)
  })
  it('works on a vehicle, on the land it stands on', async () => {
    const k = await here((p) => { for (let x = -3; x <= 3; x++) for (let z = 7; z <= 11; z++) { p(x, Y, z, B.stone) } p(0, Y + 1, 9, S('arm')); p(1, Y + 1, 9, S('battery')); p(-1, Y + 1, 9, S('chest')); p(0, Y + 1, 10, S('helm', 2)); p(0, Y + 1, 5, S('iron_ore')) }); const b = new BatchBuilder(k.w); void b
    k.s.worldMeta([[at(0, Y + 1, 9), { items: [['iron_pick', 1], null, null, null, null] }]]); const r = k.launch(0, Y + 1, 10); k.go(6); const c = k.rigs.of(r), chest = c.pos(c.list('chest')[0]) as P3; expect(has(k, chest, 'raw_iron')).toBe(1); expect(k.key(0, Y + 1, 5)).toBe('air'); void BOX
  })
})
