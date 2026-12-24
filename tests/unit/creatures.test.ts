import { describe, expect, it } from 'vitest'
import { B, byKey, stateOf } from '../../src/content/blocks'
import { COIN, JOBS, NEED, NEWER, offersOf, rankOf } from '../../src/content/trades'
import { itemInfo } from '../../src/game/items'
import { F, type Player } from '../../src/net/session'
import { leafCells } from '../../src/net/use'
import { Creatures, type Mob, type Realm } from '../../src/sim/creatures'
import { BatchBuilder, colKey } from '../../src/engine/world'
import { land } from './land'

const G = 64 // feet level on the flat ground
function realm(o: Partial<Realm> & { h?: number; scale?: 1 | 2 } = {}) {
  const w = Object.assign(land(8, { type: 'flat', scale: o.scale ?? 1, size: 0, seed: 1 }), { set(x: number, y: number, z: number, s: number) { const b = new BatchBuilder(w); b.set(x, y, z, s); w.apply(b.build(w)) } }), ps: Player[] = [], told: any[] = []
  const r: Realm = { world: w, light: () => 0xf0, biome: () => 0, hour: () => o.h ?? 12, wet: () => false, diff: () => 2, horde: () => 1, spawning: () => false, players: () => ps, all: (m) => { told.push(m) }, tell: (p, m) => { told.push({ to: p.pid, ...m }) }, spill: (id, n) => { told.push({ t: 'spill', id, n }) }, boom() {}, shoot() {}, door: (x, y, z, open) => { for (const c of leafCells(w, x, y, z)) { const s = w.get(...c); w.set(...c, open ? s | 4 : s & ~4) } }, ...o }
  const c = new Creatures(r)
  const player = (x: number, z: number, flags: number = F.survival) => { const p = { pid: ps.length + 1, id: 'u' + ps.length, name: 'P' + ps.length, x, y: G, z, yaw: 0, pitch: 0, flags, held: '', gear: [] } as unknown as Player; ps.push(p); return p }
  const run = (s: number, f?: (t: number) => boolean | void) => { for (let t = 0; t < s; t += 0.05) { c.step(0.05); if (f?.(t)) return t } return Infinity }
  return { w, c, ps, told, player, run, r }
}
const bed = byKey.get('bed')!.id
/** A little house with a door and two beds; the door faces south. */
function house(w: ReturnType<typeof realm>['w'], x: number, z: number) {
  for (let i = 0; i < 7; i++) for (let k = 0; k < 7; k++) for (let j = 0; j < 4; j++) if (i === 0 || i === 6 || k === 0 || k === 6 || j === 3) w.set(x + i, G + j, z + k, B.stone)
  w.set(x + 3, G, z, stateOf(byKey.get('oak_door1')!.id, 0)); w.set(x + 3, G + 1, z, stateOf(byKey.get('oak_door1')!.id, 8))
  for (const i of [1, 5]) { w.set(x + i, G, z + 4, stateOf(bed, 0)); w.set(x + i, G, z + 5, stateOf(bed, 4)) }
}
describe('villagers', () => {
  it('go home at night and lie down in a bed each, and get up in the morning', () => {
    let h = 17
    const { w, c, run, player } = realm({ hour: () => h })
    house(w, 100, 100); player(110, 90, 0)
    const a = c.add('villager', 102.5, G, 103.5)!, b = c.add('villager', 104.5, G, 103.5)!
    run(30); h = 20
    run(90, () => a.nap && b.nap)
    for (const m of [a, b]) { expect(m.nap).toBe(true); expect(m.y).toBeCloseTo(G + 0.5625, 1); expect(Math.abs(m.z - 105)).toBeLessThan(0.05) }
    expect(Math.abs(a.x - b.x)).toBeCloseTo(4, 1)
    run(10); expect(a.nap && b.nap).toBe(true)
    h = 7; run(9)
    expect(a.nap || b.nap).toBe(false)
    for (const m of [a, b]) { run(30, () => m.y < G + 0.1); expect(m.y).toBeLessThan(G + 0.1) }
  })
  it('sell what they have, once each unit is paid for, and move up', () => {
    const { c, player, told } = realm(), p = player(50, 52), m = c.add('villager', 50, G, 50, { v: 0, seed: 12345 })!
    c.touch(p, m.id, ''); const v = told.find((x) => x.t === 'trade').view
    expect(v.offers.length).toBe(2); expect(m.busy).toBe(p)
    c.deal(p, m.id, 0, 99); const d = told.filter((x) => x.t === 'dealt').pop()
    expect(d.n).toBe(v.offers[0].max); expect(d.view.offers[0].left).toBe(0); expect(d.view.rank).toBe(2); expect(d.view.offers.length).toBe(5)
    c.deal(p, m.id, 0, 1); expect(told.filter((x) => x.t === 'dealt').pop().n).toBe(0)
    c.load(c.save()); const q = [...c.list.values()][0]; expect([q.seed, q.xp, q.sold[0]]).toEqual([m.seed, m.xp, v.offers[0].max])
  })
  it('are still there after a long walk, a save and a load, however many animals were met on the way', () => {
    const { c, player } = realm(), p = player(100, 100, 0), key = (x: number, z: number) => colKey(x >> 5, z >> 5)
    c.settle(Array.from({ length: 12 }, (_, i) => ({ kind: 'villager', x: 96 + i, y: G, z: 100 }))); c.settle([{ kind: 'golem', x: 100, y: G, z: 104 }])
    const folk = () => [...c.list.values()].filter((m) => m.kind === 'villager').length
    c.deal(p, [...c.list.values()][0].id, 0, 1); expect(folk()).toBe(12)
    // Off to somewhere else, past two thousand animals.
    for (let i = 0; i < 2000; i++) { p.x = 1100 + i; c.add('cow', p.x, G, 100); if (i % 50 === 49) c.step(0.05) }
    expect(folk()).toBe(0); expect(c.list.size).toBeLessThan(400)
    const saved = JSON.parse(JSON.stringify(c.save())); expect(saved.length).toBeLessThan(2000); expect(saved.filter((m: any) => m.k === 'villager').length).toBe(12)
    c.load(saved); p.x = 100; for (let x = 0; x < 256; x += 32) c.column(key(x, 100))
    expect(folk()).toBe(12); expect([...c.list.values()].filter((m) => m.kind === 'golem').length).toBe(1)
  })
  it('wait their turn when the place is crowded, and empty homes find new people', () => {
    const { c, player } = realm(), q = Array.from({ length: 4 }, (_, i) => ({ kind: 'villager', x: 96 + i, y: G, z: 100 })); player(100, 100, 0)
    c.load(Array.from({ length: 500 }, () => ({ k: 'cow', x: 100, y: G, z: 100 }))); const awake = c.list.size
    expect(awake).toBeLessThan(400); expect(c.save().length).toBe(500)
    for (const m of [...c.list.values()].slice(0, 50)) c.list.delete(m.id)
    c.column(colKey(3, 3)); expect(c.list.size).toBe(awake)
    c.settle(q); const v = [...c.list.values()].filter((m) => m.kind === 'villager'); expect(v.length).toBe(4)
    c.strike(v[0], 99, {}); c.list.delete(v[1].id)
    c.refill(q); expect([...c.list.values()].filter((m) => m.kind === 'villager').length).toBe(3) // the one who died is mourned first
  })
  it('walk through doors, and close them again', () => {
    const { w, c, run, player, told } = realm({ hour: () => 20 })
    house(w, 100, 100); player(110, 90, 0)
    const m = c.add('villager', 103.5, G, 95.5, { home: [101, G, 104] })!, door = () => !!(w.get(103, G, 100) & 4)
    let opened = false
    const t = run(40, () => { opened ||= door(); return m.z > 102 && !door() })
    expect(opened).toBe(true); expect(t).toBeLessThan(40); expect(told.length).toBeGreaterThanOrEqual(0)
  })
  it('remember who hurt them', () => {
    const { c, player, told, run } = realm(), p = player(50, 52), m = c.add('villager', 50, G, 50)!
    c.strike(m, 1, { by: { p } }); m.fear = 0; run(0.1); m.fear = 0
    c.touch(p, m.id, ''); expect(told.some((x) => x.t === 'trade')).toBe(false); expect(told.some((x) => x.t === 'say')).toBe(true)
  })
  it('offer only things that exist, and always buy something', () => {
    expect(NEED.length).toBe(5); expect(rankOf(0)).toBe(1); expect(rankOf(1000)).toBe(5)
    for (let j = 0; j < JOBS.length; j++) {
      for (const t of [...JOBS[j].tiers, NEWER[JOBS[j].key]]) for (const r of t) { expect(itemInfo(r[0]), r[0]).toBeTruthy(); expect(itemInfo(r[2]), r[2]).toBeTruthy() }
      for (let s = 1; s < 60; s++) { const o = offersOf(j, s * 7919, 5); expect(o.length).toBeGreaterThanOrEqual(9); expect(o.slice(0, 2).some((x) => x.c[0] === COIN)).toBe(true); expect(offersOf(j, s * 7919, 2).slice(0, 4)).toEqual(o.slice(0, 4)); expect(offersOf(j, s * 7919, 1)).toHaveLength(2) }
    }
  })
})
describe('golems', () => {
  it('defend villagers against players', () => {
    const { c, player, told, run } = realm(), p = player(50, 52), m = c.add('villager', 50, G, 50)!, g = c.add('golem', 62, G, 58)!
    c.strike(m, 2, { by: { p } }); expect(g.foe && 'p' in g.foe && g.foe.p).toBe(p)
    expect(run(12, () => told.some((x) => x.t === 'hurt' && x.to === p.pid))).toBeLessThan(9)
  })
  it('leave builders alone', () => { const { c, player } = realm(), p = player(50, 52, 0), m = c.add('villager', 50, G, 50)!, g = c.add('golem', 62, G, 58)!; c.strike(m, 2, { by: { p } }); expect(g.foe).toBeNull() })
  it('defend villagers against monsters', () => {
    const { c, run, told, player } = realm({ hour: () => 22 }); player(80, 80, 0); const v = c.add('villager', 50, G, 50)!, z = c.add('rotter', 52, G, 50, { kept: true })!, g = c.add('golem', 68, G, 50)!
    const t = run(30, () => !c.list.has(z.id)); expect(t).toBeLessThan(25); void v; void g
    expect(told.some((x) => x.e === 'die' && x.id === z.id)).toBe(true)
  })
})
describe('animals', () => {
  it('small ones survive one blow', () => {
    const { c, player } = realm(), p = player(50, 52)
    for (const k of ['chicken', 'duck', 'rabbit']) { const m = c.add(k, 50, G, 50)!; c.strike(m, 40, { by: { p } }); expect(c.list.has(m.id), k).toBe(true); m.hurtT = 0; c.strike(m, 40, { by: { p } }); expect(c.list.has(m.id), k).toBe(false) }
  })
  it('rabbits get up onto blocks and stay on the ground otherwise', () => {
    const { w, c, run, player } = realm(); player(80, 80, 0)
    for (let x = 54; x < 80; x++) for (let z = 20; z < 90; z++) { w.set(x, G, z, B.stone); if (x > 57) w.set(x, G + 1, z, B.stone) }
    const m = c.add('rabbit', 50.5, G, 50.5)! as Mob
    let up = 0
    ;(c as any).budget = 9; m.ground = true; (c as any).go(m, 60.5, G + 2, 50.5, true, 400); m.goal = 'wander'; m.goalT = 30
    run(8, () => { m.think = 1; if (m.x < 52.5) up = Math.max(up, m.y - G); return m.x > 58 })
    expect(m.y).toBeGreaterThanOrEqual(G + 2); expect(up).toBeLessThan(0.05)
  })
  it('horses throw strangers off until they trust them, then listen once saddled', () => {
    const { c, player, told, run } = realm(), p = player(50, 51), m = c.add('horse', 50, G, 50, { temper: 0 })!
    let tries = 0
    while (!m.tame && tries++ < 40) { p.x = m.x; p.z = m.z + 1; c.touch(p, m.id, ''); expect(m.seats).toEqual([p.pid]); expect(m.driven).toBe(false); run(6, () => m.tame || !m.seats.length) }
    expect(m.tame).toBe(true); expect(tries).toBeGreaterThan(1); expect(tries).toBeLessThan(12)
    p.x = m.x; p.z = m.z; c.touch(p, m.id, 'saddle'); expect(m.bare && m.driven).toBe(true); expect(told.filter((x) => x.t === 'ride').pop().drive).toBe(true)
    c.row(p, m.id, m.x + 0.5, m.y, m.z, 1); expect(m.yaw).toBe(1)
    c.off(p); expect(m.seats.length).toBe(0)
    p.flags |= F.crouch; p.x = m.x; p.z = m.z; c.touch(p, m.id, ''); expect(m.bare).toBe(false); expect(told.some((x) => x.t === 'spill' && x.id === 'saddle')).toBe(true)
    const s = c.save()[0]; c.load([s]); const q = [...c.list.values()][0]; expect([q.tame, q.owner, q.pace]).toEqual([true, p.id, Math.round(m.pace * 10) / 10])
  })
  it('a tamed wolf follows its owner and helps in a fight', () => {
    const { c, player, run } = realm({ hour: () => 22 }), p = player(50, 51), m = c.add('wolf', 50, G, 50)!
    while (!m.tame) c.touch(p, m.id, 'bone')
    expect(m.sit).toBe(true); c.touch(p, m.id, ''); expect(m.sit).toBe(false)
    p.x = 64; run(8); expect(Math.hypot(m.x - p.x, m.z - p.z)).toBeLessThan(6)
    const z = c.add('rotter', p.x + 6, G, p.z, { kept: true })!; c.strike(z, 1, { by: { p } }); expect(m.foe && 'm' in m.foe && m.foe.m).toBe(z)
    p.x = 100; m.foe = null; z.hp = 0.1; c.strike(z, 5, {}); run(3); expect(Math.hypot(m.x - p.x, m.z - p.z)).toBeLessThan(8)
  })
})
it('nights are dangerous, not crowded', () => {
  const count = (horde: number) => { const { c, player, run } = realm({ hour: () => 23, light: () => 0, spawning: () => true, horde: () => horde }); player(128, 128); run(240); return [...c.list.values()].filter((m) => m.def.mood === 'hostile').length }
  // One night can be livelier than the next, so this looks at the average of a few.
  const nights = (horde: number) => [1, 2, 3, 4, 5].reduce((n) => n + count(horde), 0) / 5
  const few = nights(0.4), some = nights(1), many = nights(2)
  expect(some).toBeGreaterThan(3); expect(some).toBeLessThanOrEqual(10); expect(few).toBeLessThan(some); expect(many).toBeGreaterThan(some)
})
describe('worlds of half-size blocks', () => {
  /** Walls 2.5 metres high with an oak door in the south one and a bed inside, all in half-metre blocks. */
  const cabin = (w: ReturnType<typeof realm>['w'], x: number, z: number) => {
    for (let i = 0; i < 14; i++) for (let k = 0; k < 14; k++) for (let j = 0; j < 6; j++) if (i === 0 || i === 13 || k === 0 || k === 13 || j === 5) w.set(x + i, G + j, z + k, B.stone)
    const door = byKey.get('oak_door')!.id, bed = byKey.get('bed2')!.id
    for (let c = 0; c < 2; c++) for (let r = 0; r < 4; r++) { w.set(x + 6 + c, G + r, z, stateOf(door, (c << 3) | (r << 4))); w.set(x + 2 + c, G, z + 8 + r, stateOf(bed, (c << 2) | (r << 3))) }
  }
  it('have creatures twice as many blocks tall and as fast', () => {
    const one = realm().c.add('horse', 100, G, 100)!, { c, run, player } = realm({ scale: 2 }), m = c.add('horse', 100, G, 100)!
    player(110, 110, 0); c.step(0.01)
    expect(m.h).toBeCloseTo(one.h * 2); expect(m.w).toBeCloseTo(one.w * 2)
    const h = c.add('cow', 120, G, 120)!; h.vy = 8.7 * 2; h.ground = false; let top = 0; run(1.5, () => { top = Math.max(top, h.y - G) })
    expect(top / 2).toBeGreaterThan(0.9); expect(top / 2).toBeLessThan(1.3)
  })
  it('let villagers through doors that are eight blocks big, and into the wide beds behind them', () => {
    let h = 12
    const { w, c, player, run } = realm({ scale: 2, hour: () => h })
    cabin(w, 100, 100); player(107, 80, 0)
    const m = c.add('villager', 107, G, 92, { home: [106, G, 106] })!, open = () => !!(w.get(106, G, 100) & 4) && !!(w.get(107, G + 3, 100) & 4)
    h = 20; let opened = false
    run(60, () => { opened ||= open(); return m.nap && !open() })
    expect(opened).toBe(true); expect(open()).toBe(false); expect(m.nap).toBe(true)
    expect([m.x, m.z]).toEqual([103, 110]); expect(m.y).toBeCloseTo(G + 0.8125, 2)
    h = 8; run(20, () => !m.nap); expect(m.nap).toBe(false); run(5, () => m.y < G + 0.1); expect(m.y).toBeLessThan(G + 0.1)
  })
  it('do not stop anyone with a step of two blocks', () => {
    const { w, c, player, run } = realm({ scale: 2 }), p = player(130, 100, 0)
    for (let x = 118; x < 140; x++) for (let z = 80; z < 120; z++) for (let j = 0; j < 2; j++) w.set(x, G + j, z, B.stone)
    p.y = G + 2; p.held = 'wheat'
    const m = c.add('cow', 114, G, 100)!
    run(25, () => m.x > 122); expect(m.x).toBeGreaterThan(122); expect(m.y).toBeCloseTo(G + 2, 1)
  })
})
