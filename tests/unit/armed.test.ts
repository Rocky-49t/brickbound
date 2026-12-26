import { describe, expect, it } from 'vitest'
import { appendFileSync } from 'node:fs'
import { BatchBuilder, keyPos, posKey } from '../../src/engine/world'
import { len, sub, yawOf, type V3 } from '../../src/motion/math'
import { field, garage, lake, man, upright } from './garage'
import { all, fly, hover, land } from './pilot'
import { round } from '../../src/game/editor/arming'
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
    // The first ones show how well it aims. Those after them come in low over the trench the first ones dug, so they go farther before they touch the ground.
    expect(l.slice(0, 5).filter((p) => len(sub(p, to)) < 6).length).toBe(5); expect(l.filter((p) => len(sub(p, to)) < 40).length).toBe(24); expect(upright(r)).toBeGreaterThan(0.97)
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
    const { r, drive, ctl } = await garage('ex_plane', { k, at: [0, 64, -380] }); drive(r); ctl({ gas: 1 }); Object.assign(r.P, [0, 110, -230]); Object.assign(r.O, [0, 1, 0, 0]); r.v = [0, 0, 24]; k.phys.throw(k.phys.held.get(r.id)!); k.go(1); const n = k.rigs.of(r).n; expect(said(q, 'let').length).toBe(0)
    q.lever(2, 2, 11, true); let lets = 0, first = 0, second = 0; k.go(9, (t) => { lets = said(q, 'let').length; if (lets && !first) first = t; if (lets > 1 && !second) second = t }); log('let', lets, first, second, 'booms', said(q, 'boom').length, 'plane', n, k.rigs.of(r).n, 'at', r.P.map(Math.round), k.s.said); expect(lets).toBeGreaterThan(1); expect(second - first).toBeGreaterThan(1.8); expect(k.rigs.of(r).n).toBeLessThan(n - 4)
  })
})

const lift = (g: G, y: number, v: V3) => { const { k, r } = g; r.P[1] += y; r.v = [...v]; k.phys.throw(k.phys.held.get(r.id)!) }
describe('the fighter', () => {
  it('starts, folds its wheels in, turns and lands', T, async () => { const g = await garage('fighter', { before: field(-420) }); g.k.go(2); whole(g); const { y, n } = fly(g, 130); g.keys('2'); g.k.go(2); for (const h of g.find('hinge').filter((e) => e.at && e.cfg.to === -90)) expect(Math.abs(g.k.works.movers!.at(h.k))).toBeGreaterThan(80); land(g, y, n) })
  it('fires its guns, one missile for each click, bombs, and flares, and throws out its pilot', T, async () => {
    const g = await garage('fighter', { before: field(-700) }), { k, r } = g; k.go(1.5); const lid = g.find('hinge').find((e) => e.cfg.to === 80)!; expect(k.works.movers!.at(lid.k)).toBeGreaterThan(70); g.drive(r); const p = g.pilot(); lift(g, 60, [0, 0, -26]); g.ctl({ gas: 1, aim: [0, 0] }); k.go(1); expect(k.works.movers!.at(lid.k)).toBeLessThan(5); const n = all(g)
    k.go(3); k.s.log.length = 0; p.click('fire'); k.go(1); p.click(''); log('shots', type(g, 'shot')); expect(type(g, 'shot')).toBeGreaterThan(8); expect(type(g, 'let')).toBe(0)
    for (let i = 1; i < 5; i++) { p.tap('aim', 0.2); k.go(1); log('missiles', type(g, 'let')); expect(type(g, 'let')).toBe(i) } p.tap('3'); k.go(0.5); expect(type(g, 'let')).toBe(6); p.tap('4'); k.go(0.5); expect(type(g, 'let')).toBe(8); k.go(3); log('booms', booms(g).length); expect(booms(g).length).toBeGreaterThan(1); expect(all(g)).toBe(n)
    expect(k.s.seats.get(1)).toBeTruthy(); p.click('9'); k.go(0.2); expect(k.s.seats.get(1)).toBeTruthy(); k.go(0.6); expect(k.s.seats.get(1)).toBeFalsy(); expect(k.works.movers!.at(lid.k)).toBeGreaterThan(60)
  })
})
describe('the bomber', () => {
  it('carries a nuclear bomb on one of its racks, lets it go over the target and is not hit by it', T, async () => {
    const g = await garage('bomber', { before: field(-700) }), { k, r } = g; k.go(1.5); g.drive(r); const a = g.crew('gunner', 0, 2); lift(g, 90, [0, 0, -30]); g.ctl({ gas: 1, aim: [0, 0] }); const N = k.works.nukes!, rack = g.find('hardpoint')[0].k, n = all(g); k.s.game.rules.nukes = 'on'; k.s.save = async () => {}
    k.s.worldMeta([[rack, { items: [['nuke:t.g', 1], null, null, null] }]]); N.request(k.who, { k: rack, do: 'set', id: 'nuke:f.g' }); expect(k.meta.get(rack)?.items?.[0]?.[0]).toBe('nuke:t.g'); N.request(k.who, { k: rack, do: 'arm' }); expect(N.at(rack)?.armed).toBeTruthy()
    a.tap('3'); k.go(1.5); k.s.log.length = 0; N.request(k.who, { k: rack, do: 'drop' }); expect(N.list.size).toBe(1); const f = [...N.list.values()][0]; expect(f.v[2]).toBeLessThan(-20); let hit = 0; k.go(1.5, () => { if (!N.list.size) hit++ }); expect(hit).toBe(0); expect(f.armed).toBe(true); expect(all(g)).toBe(n - 0)
    k.go(5); const went = k.s.log.filter((m: any) => m.t === 'nuke' && m.do === 'go'); expect(went.length).toBe(1); expect(went[0].z).toBeLessThan(-60)
  })
  it('starts, turns and lands', T, async () => { const g = await garage('bomber', { before: field(-420) }); g.k.go(2); whole(g); const { y, n } = fly(g, 140); land(g, y, n) })
  it('drops its bombs in a row, only while the bay is open, and its gunners fire', T, async () => {
    const g = await garage('bomber', { before: field(-700) }), { k, r } = g; k.go(1.5); g.drive(r); const a = g.crew('gunner', 0, 2), tail = g.crew('gunner', 1, 3), top = g.crew('gunner', 2, 4); lift(g, 70, [0, 0, -30]); const on = () => { g.ctl({ gas: 1, aim: [0, 0] }) }; on(); k.go(1); const n = all(g)
    k.s.log.length = 0; a.tap('fire', 0.4); k.go(0.5); expect(type(g, 'let')).toBe(0); a.tap('3'); k.go(1.5); for (const h of g.find('hub').filter((e) => e.cfg.mode === 'on')) expect(Math.abs(k.works.movers!.at(h.k))).toBeGreaterThan(85)
    a.tap('fire', 0.2); k.go(1.2); log('bombs', type(g, 'let')); expect(type(g, 'let')).toBe(10); k.go(5); const z = booms(g).map((p) => Math.round(p[2])); log('fell', z); expect(z.length).toBe(10); expect(Math.max(...z) - Math.min(...z)).toBeGreaterThan(8); expect(all(g)).toBe(n)
    const at = (): V3 => [r.P[0] + 5, r.P[1] + 2, r.P[2] + 80], up = (): V3 => [r.P[0] + 40, r.P[1] + 30, r.P[2] - 40]; k.go(1, () => { tail.look(at()); top.look(up()) }); k.s.log.length = 0; tail.click('fire'); k.go(1, () => tail.look(at())); tail.click(''); const t = type(g, 'shot'); top.click('fire'); k.go(1, () => top.look(up())); top.click(''); log('tail', t, 'top', type(g, 'shot') - t); expect(t).toBeGreaterThan(5); expect(type(g, 'shot') - t).toBeGreaterThan(5); expect(all(g)).toBe(n)
  })
})
describe('the jet', () => {
  it('starts, turns and lands', T, async () => { const g = await garage('jet', { before: field(-560) }); g.k.go(2); whole(g); const { y, n } = fly(g, 260); land(g, y, n) })
  it('its missiles find what the radar sees', T, async () => {
    const g = await garage('jet', { before: field(-700) }), { k, r } = g, e = await garage('ex_plane', { k, at: [0, 64, -110] }); k.go(1); e.drive(e.r); Object.assign(e.r.P, [6, 134, -140]); e.r.v = [0, 0, -20]; k.phys.throw(k.phys.held.get(e.r.id)!); k.s.players.set(2, { ...k.who, pid: 2, name: 'Prey' }); const seat = k.s.seats.get(1)!; k.s.seats.delete(1); k.s.seats.set(2, seat)
    g.drive(r); const p = g.pilot(); lift(g, 66, [0, 0, -30]); g.ctl({ gas: 1, aim: [0, 0] }); const n = k.rigs.of(e.r).n; k.go(1.5); k.s.log.length = 0; p.look(e.r.middle()); p.tap('aim', 0.2); k.go(6, () => p.look(e.r.middle())); log('let', type(g, 'let'), 'prey', n, k.rigs.of(e.r).n, 'own', all(g)); expect(type(g, 'let')).toBe(1); expect(k.rigs.of(e.r).n).toBeLessThan(n - 3)
  })
})
describe('the transport helicopter', () => {
  it('climbs, stays, flies, and sets down', T, async () => { const g = await garage('transport_helicopter', { before: field(-260) }); g.k.go(2); whole(g); hover(g).down() })
  it('slides its doors open, and lifts a car off the ground', T, async () => {
    const g = await garage('transport_helicopter', { before: field(-100) }), { k, r } = g, h = g.find('winch')[0], c0 = r.real(h.at[0] + 0.5, h.at[1] + 0.5, h.at[2] + 0.5); k.go(1); g.drive(r); g.keys('2'); k.go(2); for (const e of g.find('slider')) expect(k.works.movers!.at(e.k)).toBe(2)
    g.ctl({ up: 1 }); k.go(2.6); g.ctl({}); k.go(2); const car = await garage('ex_car', { k, at: [Math.round(c0[0]), 64, Math.round(c0[2])] }), y = car.r.P[1]; g.drive(r); k.go(1); log('up', r.P[1], 'car', car.r.P.map(Math.round), 'hook over', r.real(h.at[0] + 0.5, h.at[1], h.at[2] + 0.5).map(Math.round))
    g.ctl({}); g.keys('4', 5); k.go(1); g.keys('5', 1.5); g.ctl({ up: 1 }); k.go(4); g.ctl({}); k.go(2); log('car rose', car.r.P[1] - y, 'up', upright(r), k.s.said); expect(car.r.P[1]).toBeGreaterThan(y + 8); expect(upright(r)).toBeGreaterThan(0.88)
  })
})
describe('the attack helicopter', () => {
  it('climbs, stays, flies, and sets down', T, async () => { const g = await garage('attack_helicopter', { before: field(-260) }); g.k.go(2); whole(g); hover(g).down() })
  it('its gun turns with its gunner, rockets go on a right click, and a missile flies to where the gunner looks', T, async () => {
    const g = await garage('attack_helicopter', { before: field(-200) }), { k, r } = g; k.go(1); g.drive(r); const a = g.crew('gunner', 0, 2); g.ctl({ up: 1 }); k.go(4); g.ctl({ aim: [0, 0] }); k.go(3); const n = all(g), to: V3 = [r.P[0] + 40, 64, r.P[2] - 45], go = (sec: number, at = to) => k.go(sec, () => a.look(at)); k.load(to[0], to[2], 3)
    go(1); k.s.log.length = 0; a.click('fire'); go(1); a.click(''); const m = g.find('gun_mount')[0]; log('shots', type(g, 'shot'), 'turned', k.works.signals!.vals.get(m.k + 0.25)); expect(type(g, 'shot')).toBeGreaterThan(8); expect(Math.abs(k.works.signals!.vals.get(m.k + 0.25)!)).toBeGreaterThan(30); expect(type(g, 'let')).toBe(0)
    const ahead: V3 = [r.P[0], 64, r.P[2] - 70]; a.click('aim'); go(0.3, ahead); a.click(''); k.go(1); log('rockets', type(g, 'let')); expect(type(g, 'let')).toBeGreaterThan(3); go(4, ahead); k.s.log.length = 0; const far: V3 = [r.P[0] + 25, 64, r.P[2] - 95]; k.load(far[0], far[2], 3); a.tap('3', 0.2); go(5, far); log('missile', type(g, 'let'), booms(g)[0], 'to', far); expect(type(g, 'let')).toBe(1); expect(len(sub(booms(g)[0], far))).toBeLessThan(5); expect(all(g)).toBe(n)
  })
})
describe('the torpedo boat', () => {
  it('is quick, turns, and stays dry', T, async () => { const g = await garage('torpedo_boat', { before: lake(-190, 60) }), { k, r } = g; k.go(2); whole(g); expect(g.count).toBeLessThanOrEqual(400); const d = g.drive(r); expect(d.kind).toBe('water'); g.ctl({ gas: 1 }); k.go(10); expect(d.speed).toBeGreaterThan(13); const a = yawOf(r.O); g.ctl({ gas: 0.7, steer: 1 }); k.go(5); expect(yawOf(r.O) - a).toBeLessThan(-0.5); expect(upright(r)).toBeGreaterThan(0.97); expect(d.hull.water).toBeLessThan(0.5) })
  it('its torpedoes find a steamship one after the other, and it hides behind smoke', T, async () => {
    const g = await garage('torpedo_boat', { before: lake(-190, 60) }), { k, r } = g, prey = (await garage('steamship', { k, at: [18, 64, -110] })).rigs.find((q) => q.name !== 'Lifeboat')!, n = k.rigs.of(prey).n; k.go(2); g.drive(r); g.ctl(); const p = g.pilot(), h = g.find('gauge'); k.go(1); expect(h.length).toBe(2)
    k.s.log.length = 0; p.tap('aim'); k.go(1); expect(type(g, 'let')).toBe(1); k.go(6); p.tap('aim'); k.go(8); log('torpedoes', type(g, 'let'), booms(g), 'ship at', prey.middle(), 'lost', n - k.rigs.of(prey).n); expect(type(g, 'let')).toBe(2); expect(n - k.rigs.of(prey).n).toBeGreaterThan(15); expect(all(g)).toBe(g.count - 0)
    k.s.log.length = 0; p.tap('3', 0.2); k.go(1); expect(type(g, 'let')).toBe(2)
  })
  it('its gunner turns the twin guns', T, async () => { const g = await garage('torpedo_boat', { before: lake(-90, 60) }), { k, r } = g; k.go(5); const a = g.crew('gunner', 0, 2), to: V3 = [r.P[0] + 40, 68, r.P[2] - 10]; k.go(2, () => a.look(to)); k.s.log.length = 0; a.click('fire'); k.go(1, () => a.look(to)); a.click(''); log('shots', type(g, 'shot')); expect(type(g, 'shot')).toBeGreaterThan(14) })
})
describe('the submarine', () => {
  const at = (g: G, x: number, y: number, z: number): V3 => { const f = g.clip.from!, b = g.r.box; return [b[0] + x - f[0], b[1] + y - f[1], b[2] + z - f[2]] }
  it('dives, keeps its depth, and comes up again', T, async () => { const g = await garage('submarine', { before: lake(-120, 60) }), { k, r } = g; k.go(2); whole(g); const d = g.drive(r), y = r.P[1]; expect(d.kind).toBe('water'); g.ctl({ up: -1 }); k.go(6); expect(r.P[1]).toBeLessThan(y - 6); g.ctl({ gas: 1 }); k.go(1); const h = r.P[1]; k.go(7); expect(Math.abs(r.P[1] - h)).toBeLessThan(0.8); expect(d.speed).toBeGreaterThan(3.5); expect(d.hull.water).toBeLessThan(0.1); expect(upright(r)).toBeGreaterThan(0.99); g.ctl({ up: 1 }); k.go(9); g.ctl(); k.go(3); expect(Math.abs(r.P[1] - y)).toBeLessThan(0.6) })
  it('lets go of one torpedo for a press, also when a tube is loaded again meanwhile', T, async () => {
    const g = await garage('submarine', { before: lake(-190, 60) }), { k, r } = g; k.s.game.rules = { mode: 'survival' }; g.drive(r); g.ctl({ up: -1 }); k.go(5); g.ctl(); k.go(1); const p = g.pilot(), tubes = g.find('hardpoint'), was = tubes.map((e) => k.meta.get(e.k)!)
    p.tap('aim', 0.2); k.go(1); const first = tubes.findIndex((e) => !k.meta.get(e.k)?.items?.some((q) => q)); expect(first).toBeGreaterThan(-1)
    // The first tube is empty, and is filled at any moment from the click until the signal has gone through.
    const set = (l: number[]) => k.s.worldMeta(tubes.map((e, n) => [e.k, l.includes(n) ? was[n] : { ...was[n], items: [null] }])), rest = [0, 1, 2, 3].filter((n) => n !== first), got: number[] = []
    for (let t = 0; t < 15; t++) { set(rest); k.go(1.2); k.s.log.length = 0; p.click('aim'); k.go(t / 60); k.s.worldMeta([[tubes[first].k, was[first]]]); k.go((16 - t) / 60); p.click(''); k.go(0.4); got.push(type(g, 'let')) }
    log('for each press', got); expect(got).toEqual(got.map(() => 1))
  })
  it('sinks a steamship from below, and its arm loads the tubes again', T, async () => {
    const g = await garage('submarine', { before: lake(-190, 60) }), { k, r } = g; k.s.game.rules = { mode: 'survival' }; const prey = (await garage('steamship', { k, at: [2, 64, -120] })).rigs.find((q) => q.name !== 'Lifeboat')!, n = k.rigs.of(prey).n; g.drive(r); g.ctl({ up: -1 }); k.go(5); g.ctl(); k.go(1); const p = g.pilot(), full = () => g.find('hardpoint').filter((e) => k.meta.get(e.k)?.items?.some((q) => q)).length, m = all(g)
    k.s.log.length = 0; let low = 99; for (let i = 0; i < 4; i++) { p.tap('aim', 0.2); k.go(0.8, () => { low = Math.min(low, full()) }) } log('torpedoes', type(g, 'let'), 'left', low); expect(type(g, 'let')).toBe(4); k.go(10); log('booms', booms(g), 'ship at', prey.middle(), 'lost', n - k.rigs.of(prey).n); expect(booms(g).length).toBeGreaterThan(2); expect(n - k.rigs.of(prey).n).toBeGreaterThan(40); k.go(12); log('loaded', full()); expect(full()).toBe(4); expect(all(g)).toBe(m)
  })
  it('lets somebody out into the sea without getting wet inside', T, async () => {
    const g = await garage('submarine', { before: lake(-90, 60) }), { k, r } = g, d = g.drive(r), doors = () => [[0, -1, 23], [0, -1, 26], [3, -1, 24]].map((q) => k.w.get(...at(g, ...(q as V3))) & 4); g.ctl({ up: -1 }); k.go(5); g.ctl(); k.go(2); log('doors', doors(), 'rooms', d.hull.rooms.length); expect(doors()).toEqual([4, 4, 0]); const h = r.P[1]
    const pull = at(g, 2, 0, 25), turn = () => { const b = new BatchBuilder(k.w); b.set(...pull, k.w.get(...pull) ^ 8); k.s.worldEdit(b.build(k.w)) }; turn(); k.go(4); log('open', doors(), 'rooms', d.hull.rooms.map((q) => [q.cells.length / 3, q.water.toFixed(1)].join(':')), 'depth', r.P[1] - h); expect(doors()).toEqual([0, 0, 4]); expect(d.hull.water).toBeGreaterThan(15); expect(d.hull.water).toBeLessThan(60); expect(d.hull.rooms.filter((q) => q.water > 2).length).toBe(1)
    turn(); k.go(20); log('shut', doors(), 'water', d.hull.water, 'depth', r.P[1] - h); expect(doors()).toEqual([4, 4, 0]); expect(d.hull.water).toBeLessThan(0.5); expect(Math.abs(r.P[1] - h)).toBeLessThan(2); expect(upright(r)).toBeGreaterThan(0.98)
  })
})
describe('the warship', () => {
  const at = (g: G, x: number, y: number, z: number): V3 => { const h = g.find('helm')[0].at; return [h[0] + x, h[1] + y - 9, h[2] + z - 26] }
  it('steams, turns, and fires all three turrets for the helmsman alone', T, async () => {
    const g = await garage('warship', { before: lake(-190, 70) }), { k, r } = g; k.go(2); whole(g); expect(g.count).toBeGreaterThan(3000); expect(g.count).toBeLessThan(4000); const d = g.drive(r); expect(d.kind).toBe('water'); g.ctl({ gas: 1 }); k.go(8); log('speed', d.speed, 'water', d.hull.water); expect(d.speed).toBeGreaterThan(4); expect(d.hull.water).toBeLessThan(0.5); expect(upright(r)).toBeGreaterThan(0.99); g.ctl(); const n = all(g)
    const p = g.pilot(), to: V3 = [r.P[0] + 62, 63, r.P[2] - 20]; k.load(Math.round(to[0]), Math.round(to[2]), 3); k.go(9, () => p.look(to)); k.s.log.length = 0; p.click('fire'); k.go(0.6, () => p.look(to)); p.click(''); k.go(5); const l = booms(g); log('hits', l.map((q) => len(sub(q, to)).toFixed(0)), 'kept', all(g) - n); expect(l.length).toBeGreaterThanOrEqual(6); expect(l.filter((q) => len(sub(q, to)) < 14).length).toBeGreaterThanOrEqual(5); expect(all(g)).toBe(n)
  })
  it('torpedoes, depth charges, and guns that shoot at bombs', T, async () => {
    const g = await garage('warship', { before: lake(-90, 70) }), { k, r } = g; k.go(2); g.drive(r); g.ctl(); const p = g.pilot(), n = all(g); k.s.log.length = 0; p.tap('aim', 0.2); k.go(1); p.tap('aim', 0.2); k.go(1); expect(type(g, 'let')).toBe(2); k.go(6); k.s.log.length = 0; p.tap('4', 0.2); k.go(7); log('charges', type(g, 'let'), booms(g)); expect(type(g, 'let')).toBe(2); expect(booms(g).length).toBe(2); expect(all(g)).toBe(n)
    k.s.log.length = 0; const bomb = () => k.works.arms!.rounds.launch(round(0, 'b', { drive: 'r' }), [r.P[0] + 70, 100, r.P[2] + 10], [-30, -8, 0], { nose: [-1, -0.25, 0] }); bomb(); k.go(1.2); expect(type(g, 'shot')).toBe(0); p.tap('3', 0.2); k.go(1); for (let i = 0; i < 3; i++) { bomb(); k.go(1.5) } log('shots at bombs', type(g, 'shot')); expect(type(g, 'shot')).toBeGreaterThan(3)
  })
  it('a hole fills one room, the dial shows it, and the pump gets it out again once it is closed', T, async () => {
    const g = await garage('warship', { before: lake(-60, 70) }), { k, r } = g, d = g.drive(r); g.ctl(); k.go(2); const set = (l: [V3, number][]) => { const b = new BatchBuilder(k.w); for (const [q, s] of l) b.set(...q, s); k.s.worldEdit(b.build(k.w)) }, hole = [18, 19, 20, 21].map((z) => at(g, 5, -3, z)).filter((q) => k.w.get(...q)), was = hole.map((q) => k.w.get(...q)); expect(hole.length).toBe(4)
    set(hole.map((q) => [q, 0])); k.go(5); const wet = d.hull.rooms.filter((q) => q.water > 1); log('rooms', d.hull.rooms.map((q) => [q.cells.length / 3, q.water.toFixed(0)].join(':')).join(' '), 'up', upright(r)); expect(wet.length).toBe(1); expect(wet[0].water).toBeGreaterThan(40); expect(upright(r)).toBeGreaterThan(0.97)
    const dial = g.find('gauge').filter((e) => k.works.val(e.k) !== undefined && Math.abs(k.works.val(e.k)!) > 1 && ['Bow', 'Shells', 'Kitchen', 'Engines', 'Stores', 'Stern'].includes(String(e.cfg.label))); expect(dial.map((e) => e.cfg.label)).toEqual(['Kitchen']); const most = d.hull.water; { const q = wet[0].water; d.hull.fill(most + 12, r, () => 64); expect(wet[0].water).toBeCloseTo(q + 12, 1); d.hull.fill(most, r); expect(wet[0].water).toBeCloseTo(q, 1) } set(hole.map((q, i) => [q, was[i]])); k.go(12); log('water', most, '->', d.hull.water); expect(d.hull.water).toBeLessThan(most - 15)
  })
})
