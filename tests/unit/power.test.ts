import { describe, expect, it } from 'vitest'
import { B, S } from '../../src/content/blocks'
import { posKey } from '../../src/engine/world'
import { BUCKET, CHARGE, COAL } from '../../src/works/power'
import { kit } from './rigkit'

const Y = 64
type K = Awaited<ReturnType<typeof kit>>
const k3 = (x: number, y: number, z: number) => posKey(x, y, z)
/** A small car: planks, four wheels, an engine, a helm, a seat. */
const car = (k: K, engine: string) => { k.build((put) => { k.box(put, -1, Y + 1, -3, 1, Y + 1, 3, B.oak_planks); for (const [x, z] of [[-2, -3], [2, -3], [-2, 3], [2, 3]]) put(x, Y + 1, z, B.wheel); put(0, Y + 2, 2, B[engine]); put(0, Y + 2, -2, S('helm', 2)); put(0, Y + 2, 0, S('seat', 2)) }); return [0, Y + 2, -2] as const }
const ride = (k: K) => { const r = [...k.rigs].find((q) => !q.parent)!, c = k.rigs.of(r), i = c.list('seat')[0]; Object.assign(k.who, { x: r.P[0], y: r.P[1], z: r.P[2], flags: 0 }); k.fleet.sit(k.who, ...c.pos(i)); return r }

describe('power', () => {
  it('sitting down makes a driver, and the engine drives the wheels', async () => {
    const k = await kit(); k.go(0.1); const r0 = k.launch(...car(k, 'combustion_engine')); k.go(1)
    const r = ride(k); expect(r).toBe(r0); expect(r.owner).toBe(1)
    const z = r.P[2]; k.s.ctl = { gas: 1, steer: 0, up: 0, brake: 0, roll: 0, aim: null, driver: true }; k.go(3)
    expect(z - r.P[2]).toBeGreaterThan(15)
    k.fleet.stand(k.who); expect(r.owner).toBe(0); k.go(4); expect(Math.hypot(...r.v)).toBeLessThan(0.3)
  })
  it('without an engine nothing moves', async () => {
    const k = await kit(); k.go(0.1); k.launch(...car(k, 'oak_planks')); k.go(1); const r = ride(k), z = r.P[2]
    k.s.ctl = { gas: 1, steer: 0, up: 0, brake: 0, roll: 0, aim: null, driver: true }; k.go(2); expect(Math.abs(z - r.P[2])).toBeLessThan(0.5)
  })
  it('in survival it runs on fuel from a tank until that is empty', async () => {
    const k = await kit(); k.s.game.rules.mode = 'survival'; k.go(0.1); const h = car(k, 'combustion_engine')
    k.build((put) => put(1, Y + 2, 1, B.tank)); k.setMeta([[k3(1, Y + 2, 1), { tank: ['fuel', 0.05] }]]); k.launch(...h); k.go(1)
    const r = ride(k); k.s.ctl = { gas: 1, steer: 0, up: 0, brake: 0, roll: 0, aim: null, driver: true }; k.go(3); const v = Math.hypot(...r.v); expect(v).toBeGreaterThan(6)
    k.go(0.05 * BUCKET * 1.2 + 10); const c = k.rigs.of(r), t = k.meta.get(posKey(...c.pos(c.list('tank')[0])))
    expect(t?.tank?.[1]).toBe(0); expect(Math.hypot(...r.v)).toBeLessThan(v * 0.8)
  })
  it('a windmill turns a crusher through shafts and a gearbox, larger sails harder', async () => {
    const k = await kit(), hub = k3(0, Y + 12, 0)
    const mill = (n: number) => k.build((put) => { put(0, Y + 12, 0, S('hub', 5)); put(0, Y + 12, -1, B.oak_planks); for (let i = 1; i <= n; i++) { put(i, Y + 12, -1, S('wing', 2)); put(-i, Y + 12, -1, S('wing', 2)); put(0, Y + 12 + i, -1, S('wing', 2)); put(0, Y + 12 - i, -1, S('wing', 2)) } })
    mill(3); k.build((put) => { put(0, Y + 12, 1, S('shaft', 2)); put(0, Y + 12, 2, B.gearbox); for (let y = Y + 2; y < Y + 12; y++) put(0, y, 2, S('shaft', 1)); put(0, Y + 1, 2, B.crusher) })
    k.go(6); const small = k.works.mill(hub), net = k.works.power.net(k3(0, Y + 1, 2), 0)!; expect(small).toBeGreaterThan(5); expect(net.give).toBeCloseTo(small, 0); expect(net.speed).toBeGreaterThan(0.2)
    expect(k.rigs.size).toBe(1); const t = [...k.rigs][0].t; k.go(1); expect([...k.rigs][0].t).not.toBe(t)
    const b = await kit(); void b
    k.build((put) => put(0, Y + 6, 2, 0)); k.go(1); expect(k.works.power.net(k3(0, Y + 1, 2), 0)!.give).toBe(0)
  })
  it('a generator charges a battery, which then drives a motor', async () => {
    const k = await kit(); k.s.game.rules.mode = 'survival'
    k.build((put) => { put(0, Y, 0, B.steam_engine); put(1, Y, 0, S('shaft', 0)); put(2, Y, 0, B.generator); for (let x = 3; x < 6; x++) put(x, Y, 0, B.power_cable); put(6, Y, 0, B.battery); put(7, Y, 0, B.power_cable); put(8, Y, 0, B.motor); put(9, Y, 0, S('shaft', 0)); put(10, Y, 0, B.crusher) })
    k.setMeta([[k3(0, Y, 0), { fire: COAL }]]); k.go(10); const q = k.meta.get(k3(6, Y, 0))!.tank![1]; expect(q).toBeGreaterThan(300); expect(q).toBeLessThan(CHARGE)
    expect(k.meta.get(k3(0, Y, 0))!.fire).toBeLessThan(COAL - 2)
    k.works.signals!.show(k3(10, Y, 0) + 0.625, 100); k.build((put) => put(1, Y, 0, 0)); k.go(5)
    const n = k.works.power.net(k3(10, Y, 0), 0)!; expect(n.ratio).toBeCloseTo(1); expect(n.give).toBeGreaterThan(20); expect(k.meta.get(k3(6, Y, 0))!.tank![1]).toBeLessThan(q)
  })
  it('too much load slows everything down evenly', async () => {
    const k = await kit(); k.build((put) => { put(0, Y, 0, B.crank); for (let x = 1; x < 4; x++) put(x, Y, 0, B.crusher) }); k.go(0.1)
    for (let x = 1; x < 4; x++) k.works.signals!.show(k3(x, Y, 0) + 0.625, 100); k.works.signals!.show(k3(0, Y, 0) + 0.75, 100); k.go(1)
    expect(k.works.power.share(k3(1, Y, 0))).toBeCloseTo(5 / 72, 2)
  })
})
