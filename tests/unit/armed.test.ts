import { describe, expect, it } from 'vitest'
import { appendFileSync } from 'node:fs'
import { keyPos, posKey } from '../../src/engine/world'
import { len, sub, yawOf, type V3 } from '../../src/motion/math'
import { field, garage, man, upright } from './garage'
import { place } from './presetkit'

// Everything of the library that is armed and stands on land: it sets off whole, aims, hits, and does what its labels say.
const T = { timeout: 60000 }, log = (...a: unknown[]) => { if (process.env.OUT) appendFileSync(process.env.OUT, a.join(' ') + '\n') }
type G = Awaited<ReturnType<typeof garage>>
const whole = (g: G) => { log(g.k.who.name, 'blocks', g.count, 'mass', Math.round(g.k.rigs.family(g.r).reduce((n, r) => n + g.k.rigs.of(r).mass, 0)), g.k.s.said); expect(g.left).toEqual([]); expect(g.count).toBe(g.solid); expect(g.k.s.said).toEqual([]); for (const r of g.rigs) expect(upright(r)).toBeGreaterThan(0.99) }
const booms = (g: G) => (g.k.s.log as { t: string; x: number; y: number; z: number }[]).filter((m) => m.t === 'boom').map((m) => [m.x, m.y, m.z] as V3)
const state = (g: G, key: string) => g.find(key).map((e) => e.v)

describe('the tank', () => {
  it('drives, turns on the spot, and shuts its hatches', T, async () => {
    const g = await garage('tank', { before: field(-120) }), { k, r } = g; k.go(2); whole(g); log('hatches', state(g, 'steel_trapdoor1')); expect(state(g, 'steel_trapdoor1').every((v) => !!(v & 4))).toBe(true)
    const d = g.drive(r); g.ctl({ gas: 1 }); k.go(6); log('speed', d.speed); expect(d.speed).toBeGreaterThan(8); expect(state(g, 'steel_trapdoor1').filter((v) => v & 4).length).toBe(2)
    g.ctl({ brake: 1 }); k.go(3); const y = yawOf(r.O); g.ctl({ steer: 1 }); k.go(2); log('turned', yawOf(r.O) - y); expect(Math.abs(yawOf(r.O) - y)).toBeGreaterThan(0.7); expect(upright(r)).toBeGreaterThan(0.95)
  })
  it('its gunner hits what they look at, and the commander fires the gun on the roof', T, async () => {
    const g = await garage('tank', { before: field(-160) }), { k, r } = g; k.go(1.5); const n = k.rigs.family(r).reduce((q, e) => q + k.rigs.of(e).n, 0), a = g.crew('gunner', 0, 1), c = g.crew('gunner', 1, 2), side: V3 = [50, 65, -40]
    log('seats', a.p.name, c.p.name); for (const to of [[4, 64, -80], [50, 64, -40], [-40, 64, 30]] as V3[]) {
      k.load(to[0], to[2], 3); k.s.log.length = 0; k.go(6, () => { a.look(to); c.look(side) }); a.click('fire'); k.go(0.3, () => a.look(to)); a.click(''); let hit: V3 | null = null; k.go(4, () => { a.look(to); c.look(side); hit ??= booms(g)[0] ?? null })
      log('hit', to, hit); expect(hit).toBeTruthy(); expect(len(sub(hit!, to))).toBeLessThan(8)
    }
    k.s.log.length = 0; c.click('fire'); k.go(1, () => { c.look(side); a.look([4, 64, -80]) }); c.click(''); log(k.s.log.map((m: { t: string }) => m.t).join(' ').slice(0, 300)); expect(k.s.log.filter((m: { t: string }) => m.t === 'shot').length).toBeGreaterThan(3)
    k.s.log.length = 0; a.tap('3'); k.go(3); log(k.s.log.map((m: { t: string }) => m.t).join(' ').slice(0, 400)); log('clouds', k.s.log.filter((m: { t: string }) => m.t === 'cloud').length); expect(k.s.log.filter((m: { t: string }) => m.t === 'cloud').length).toBeGreaterThan(5)
    expect(k.rigs.family(r).reduce((q, e) => q + k.rigs.of(e).n, 0)).toBe(n)
  })
})

const spot = (g: G, to: V3) => { g.k.load(to[0], to[2], 3); g.k.s.log.length = 0 }
const type = (g: G, t: string) => (g.k.s.log as { t: string }[]).filter((m) => m.t === t).length
describe('the armed off-roader', () => {
  it('is as quick as one without a gun, and the ring in the back turns all the way round', T, async () => {
    const g = await garage('armed_off_roader', { before: field(-120) }), { k, r } = g; k.go(2); whole(g); const c = g.crew('gunner', 0, 2), d = g.drive(r); g.ctl({ gas: 1 }); let at: V3 = [0, 0, 0]; k.go(5, () => { at = [r.P[0] + 40, 64, r.P[2] + 20]; c.look(at) }); log('speed', d.speed); expect(d.speed).toBeGreaterThan(12)
    k.s.log.length = 0; c.click('fire'); k.go(1.5, () => { c.look([r.P[0] + 40, 65, r.P[2] + 20]) }); c.click(''); log('shots', type(g, 'shot')); expect(type(g, 'shot')).toBeGreaterThan(5)
    const hub = g.find('hub')[0]; log('hub', k.works.movers!.at(hub.k)); expect(Math.abs(k.works.movers!.at(hub.k))).toBeGreaterThan(80); g.ctl({ brake: 1 }); k.go(3); c.aim([r.P[0] - 40, 65, r.P[2] + 30], 4); log('hub', k.works.movers!.at(hub.k)); expect(upright(r)).toBeGreaterThan(0.97)
    const beam = g.find('headlight', r).length; expect(beam).toBeGreaterThan(4); g.keys('3'); k.go(0.2)
  })
})
describe('the rocket truck', () => {
  it('puts its legs down once it stands, and only then fires', T, async () => {
    const g = await garage('rocket_truck', { before: field(-260) }), { k, r } = g; k.go(2); whole(g); const d = g.drive(r), a = g.crew('gunner', 0, 2); g.ctl({ gas: 1 }); k.go(5, () => a.look([0, 64, -200])); log('speed', d.speed); expect(d.speed).toBeGreaterThan(9)
    a.click('fire'); k.s.log.length = 0; k.go(1, () => a.look([0, 64, -250])); expect(type(g, 'let')).toBe(0); a.tap('3'); k.go(1); expect(k.works.movers!.at(g.find('slider')[0].k)).toBe(0); g.ctl({ brake: 1 }); k.go(6, () => a.look([r.P[0] + 30, 64, r.P[2] - 90])); log('legs', g.find('slider').map((e) => k.works.movers!.at(e.k))); g.ctl({ gas: 1 }); k.go(2); log('held', d.speed); expect(Math.abs(d.speed)).toBeLessThan(1); g.ctl({})
    const to: V3 = [r.P[0] + 30, 64, r.P[2] - 90]; spot(g, to); k.go(3, () => a.look(to)); a.click('fire'); const l: V3[] = []; k.go(2.5, () => a.look(to)); a.click(''); k.go(5, () => a.look(to)); l.push(...booms(g)); log('let', type(g, 'let'), 'aimed', to.map(Math.round), 'hits', l.map((p) => p.map(Math.round).join(':'))); expect(type(g, 'let')).toBe(24); expect(l.length).toBe(24)
    expect(l.filter((p) => len(sub(p, to)) < 28).length).toBe(24); expect(upright(r)).toBeGreaterThan(0.97)
    a.tap('3'); k.go(3); g.ctl({ gas: 1 }); k.go(3); log('away', d.speed); expect(d.speed).toBeGreaterThan(5)
  })
})

/** A creature that stands where it is put. */
const zombie = (id: number, p: V3, more: object = {}): any => ({ id, kind: 'zombie', def: { gait: 'walk', mood: 'hostile', hp: 20 }, x: p[0], y: p[1], z: p[2], vx: 0, vz: 0, w: 0.6, h: 1.9, hp: 20, hurtT: 0, angry: 0, foe: null, tame: false, ...more })
const said = (q: { k: { s: { log: unknown[] } } }, t: string) => (q.k.s.log as { t: string; x: number; y: number; z: number }[]).filter((m) => m.t === t)
describe('the fort', () => {
  it('its cannon hits far away, and the store fills it again', T, async () => {
    const g = await garage('fort_cannon_and_towed_gun', { before: field(-420) }), { k } = g; k.go(4); log('towed', g.count, 'said', k.s.said); const a = man(k, g.real(-3, 1, 2), 2), has = (p: V3) => (k.meta.get(posKey(...g.real(...p)))?.items ?? []).filter((e) => e).map((e) => e!.join('*')).join(' ')
    const all = (kind: RegExp) => { let n = 0; for (const [q, m] of k.meta as Map<number, { items?: ([string, number] | null)[] }>) { const c = keyPos(q); if (/crate|barrel/.test(k.key(...c)) && Math.abs(c[2]) < 6 + (c[0] > 1000 ? 1e9 : 0)) for (const e of m.items ?? []) if (e && kind.test(e[0])) n += e[1] } return n }
    for (const to of [[40, 64, -180], [-60, 64, -300], [0, 64, -240]] as V3[]) { k.load(to[0], to[2], 3); k.s.log.length = 0; a.aim(to, 16); a.click('fire'); k.go(0.3, () => a.look(to)); a.click(''); let hit: V3 | null = null; k.go(9, () => { a.look(to); const b = said(g, 'boom')[0]; hit ??= b ? [b.x, b.y, b.z] : null }); log('hit', to, hit); expect(hit).toBeTruthy(); expect(len(sub(hit!, to))).toBeLessThan(12) }
    const u = await place('fort_cannon_and_towed_gun', { before: field(-420) }), w = u.k; w.s.game.rules = { mode: 'survival' }; w.go(3); const c = man(w, u.real(-3, 1, 2), 2), to: V3 = [u.real(0, 0, 0)[0], 64, -200]; w.load(to[0], to[2], 3); let n = 0
    for (let i = 0; i < 9; i++) { w.s.log.length = 0; c.aim(to, 1); c.click('fire'); w.go(0.3, () => c.look(to)); c.click(''); w.go(9, () => c.look(to)); n += said(u, 'boom').length } log('shots in survival', n, w.s.said); expect(n).toBe(9)
  })
})
describe('the watchtower', () => {
  it('shoots zombies at night, by day only when told to, and spares sheep', T, async () => {
    const q = await place('watchtower_turret', { before: field(-60) }), k = q.k; k.s.sim.mobs.strike = (o: any, n: number) => { o.hp -= n; return true }; k.go(3); const z = zombie(1, q.real(4, 0, -20)), sheep = zombie(2, q.real(-6, 0, -12), { kind: 'sheep', def: { gait: 'walk', mood: 'calm', hp: 10 } }); k.s.sim.mobs.list.set(1, z); k.s.sim.mobs.list.set(2, sheep)
    k.go(3); expect(said(q, 'shot').length).toBe(0); q.lever(1, 1, -3, true); k.go(5); log('shots', said(q, 'shot').length, 'left', z.hp, sheep.hp, 'bell', said(q, 'sound').length); expect(z.hp).toBeLessThanOrEqual(0); expect(sheep.hp).toBe(20)
  })
})
describe('the missile battery', () => {
  it('meets what flies in, one missile at a time', T, async () => {
    const q = await place('missile_battery', { before: field(-420) }), k = q.k; k.go(3); expect(said(q, 'let').length).toBe(0)
    const { r, drive, ctl } = await garage('ex_plane', { k, at: [0, 64, -380] }); drive(r); ctl({ gas: 1 }); Object.assign(r.P, [0, 110, -230]); r.v = [0, 0, 24]; k.phys.throw(k.phys.held.get(r.id)!); k.go(1); const n = k.rigs.of(r).n; expect(said(q, 'let').length).toBe(0)
    q.lever(2, 2, 11, true); let lets = 0, first = 0, second = 0; k.go(9, (t) => { lets = said(q, 'let').length; if (lets && !first) first = t; if (lets > 1 && !second) second = t }); log('let', lets, first, second, 'booms', said(q, 'boom').length, 'plane', n, k.rigs.of(r).n, 'at', r.P.map(Math.round), k.s.said); expect(lets).toBeGreaterThan(1); expect(second - first).toBeGreaterThan(1.8); expect(k.rigs.of(r).n).toBeLessThan(n - 8)
  })
})
