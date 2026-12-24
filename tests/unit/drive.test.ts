import { describe, expect, it } from 'vitest'
import { B, S } from '../../src/content/blocks'
import { Drive, REST } from '../../src/motion/drive'
import { spunOn } from '../../src/motion/groups'
import { spin, yawOf } from '../../src/motion/math'
import type { Rig } from '../../src/motion/rigs'
import { posKey } from '../../src/engine/world'
import { kit } from './rigkit'

export type Kit = Awaited<ReturnType<typeof kit>>
const PULL: Record<string, number> = { combustion_engine: 100, steam_engine: 160, motor: 60, crank: 3 }
export function drive(k: Kit, r: Rig) {
  const d = new Drive(r, k.w, k.rigs, (c) => k.meta.get(c)?.cfg, (q, p, a) => spunOn(k.w, k.meta, k.rigs, q, p, a)); let ratio = 1
  d.got = () => ratio
  const old = k.phys.forces
  k.phys.forces = (h, dt) => { if (h.r !== r) return old(h, dt); d.scan(); d.demand(); let want = 0, have = 0; for (const v of d.wants.values()) want += v; for (const e of d.engines) have += PULL[k.key(Math.floor(e.p[0]), Math.floor(e.p[1]), Math.floor(e.p[2]))] ?? 0; ratio = want ? Math.min(1, have / want) : 1; d.forces(h, dt, k.phys) }
  return d
}
/** A pool of water, 40 wide and `long` long, 10 deep, with its surface at ground level. */
export function pool(k: Kit, x0 = -20, x1 = 20, z0 = -60, z1 = 12, deep = 10) { k.load((x0 + x1) >> 1, (z0 + z1) >> 1, 4); k.build((p) => { for (let y = 64 - deep; y < 64; y++) for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) p(x, y, z, B.water) }) }
const upright = (r: Rig) => spin(r.O, [0, 1, 0])[1]

describe('driving', () => {
  it('a car gets up to speed, turns both ways and brakes', async () => {
    const k = await kit()
    k.build((p) => { k.box(p, 0, 65, 0, 4, 65, 8, B.aluminum); for (const [x, z] of [[0, 1], [4, 1], [0, 7], [4, 7]]) p(x, 65, z, S('wheel', 2)); p(2, 66, 3, S('helm', 2)); p(2, 66, 4, S('seat', 2)); p(1, 66, 1, S('combustion_engine', 2)); p(3, 66, 1, S('combustion_engine', 2)); p(1, 66, 7, B.steel); p(3, 66, 7, B.steel) })
    const r = k.launch(2, 66, 3), d = drive(k, r); k.run(1)
    expect(d.wheels.filter((w) => w.steers > 0).length).toBe(2); expect(d.wheels.every((w) => w.on)).toBe(true); expect(upright(r)).toBeGreaterThan(0.99); expect(d.fwd).toEqual([0, 0, -1])
    const z0 = r.P[2]; d.ctl = { ...REST, gas: 1, brake: 0, driver: true }
    let t20 = 0; k.run(8, (t) => { if (!t20 && d.speed > 18) t20 = t }); const top = d.speed; expect(r.P[2]).toBeLessThan(z0 - 60); expect(top).toBeGreaterThan(22); expect(top).toBeLessThan(36); expect(t20).toBeGreaterThan(1); expect(t20).toBeLessThan(6)
    const h0 = yawOf(r.O); d.ctl.steer = 1; d.ctl.gas = 0.5; k.run(1.5); const h1 = yawOf(r.O); expect(Math.sin(h1 - h0)).toBeLessThan(-0.15); expect(upright(r)).toBeGreaterThan(0.9)
    d.ctl.steer = -1; k.run(2.5); expect(Math.sin(yawOf(r.O) - h1)).toBeGreaterThan(0.15)
    d.ctl = { ...REST, driver: true }; k.run(4); expect(Math.abs(d.speed)).toBeLessThan(0.3); expect(upright(r)).toBeGreaterThan(0.98)
  })
  it('a car climbs steps of one block', async () => {
    const k = await kit()
    k.build((p) => { k.box(p, 0, 66, 0, 4, 66, 8, B.aluminum); for (const [x, z] of [[0, 0], [4, 0], [0, 8], [4, 8]]) p(x, 66, z, S('wheel', 2)); p(2, 67, 3, S('helm', 2)); p(1, 67, 1, S('combustion_engine', 2)); for (let i = 0; i < 6; i++) k.box(p, -8, 64 + i, -60, 12, 64 + i, -20 - i * 5, B.stone) })
    const r = k.launch(2, 67, 3), c = k.rigs.of(r); k.setMeta(c.list('wheel').map((i) => [posKey(...c.pos(i)), { cfg: { size: 2 } }] as [number, { cfg: { size: number } }])); r.rev++
    const d = drive(k, r); k.run(1); d.ctl = { ...REST, gas: 0.45, brake: 0, driver: true }; let top = 0; for (let i = 0; i < 40 && r.P[2] > -52; i++) { k.run(0.25); top = Math.max(top, r.P[1]) }
    expect(top).toBeGreaterThan(71); expect(upright(r)).toBeGreaterThan(0.95)
  })
})
describe('floating', () => {
  it('a rowboat floats, a steel one of the same size sinks', async () => {
    const k = await kit(); pool(k)
    k.build((p) => { k.box(p, 0, 64, 0, 4, 66, 8, B.oak_planks, true); p(2, 65, 3, S('helm', 2)); k.box(p, 10, 64, 0, 14, 66, 8, B.steel, true); p(12, 65, 3, S('helm', 2)) })
    const a = k.launch(2, 65, 3), b = k.launch(12, 65, 3), da = drive(k, a), db = drive(k, b); k.run(9)
    const low = (r: Rig) => r.real(r.pv[0], r.box[1], r.pv[2])[1]
    expect(da.hull.rooms.length).toBe(1); expect(da.hull.rooms[0].cells.length / 3).toBe(3 * 7 * 2); expect(low(a)).toBeGreaterThan(62); expect(low(a)).toBeLessThan(63.6); expect(upright(a)).toBeGreaterThan(0.99)
    expect(low(b)).toBeLessThan(58); expect(db.hull.water).toBeGreaterThan(20)
  })
  it('keeps its rooms dry when it is set down, and leaves no hole in the sea', async () => {
    const k = await kit(); pool(k)
    k.build((p) => { k.box(p, 0, 64, 0, 4, 67, 8, B.oak_planks, true); k.box(p, 1, 65, 5, 3, 65, 6, B.steel); p(2, 65, 3, S('helm', 2)) })
    const r = k.launch(2, 65, 3); drive(k, r); k.run(8); expect(r.cfg.whole).toBe(r.count); expect(k.fleet.dock(k.who, r)).toBe(true)
    let helm: [number, number, number] | null = null; for (let y = 60; y < 68; y++) for (let x = -2; x < 8; x++) for (let z = -2; z < 12; z++) if (k.key(x, y, z) === 'helm') helm = [x, y, z]
    const [x, y, z] = helm!; expect(y).toBeLessThan(64); expect(k.key(x, y, z - 1)).toBe('air'); expect(k.key(x + 1, y, z)).toBe('air'); expect(k.key(x + 3, y, z)).toBe('water')
    const q = k.launch(x, y, z); expect(k.key(x, y, z - 1)).toBe('water'); expect(k.key(x, y, z)).toBe('water')
    k.fleet.remove(q); expect(k.rigs.size).toBe(0)
  })
  it('wheels made of blocks roll, steer one side against the other, and grip like what they are made of', async () => {
    const run = async (rim: number) => {
      const k = await kit(); k.load(0, -60, 5)
      k.build((p) => { k.box(p, 0, 66, 0, 4, 66, 9, B.aluminum); p(2, 67, 3, S('helm', 2)); p(2, 67, 4, S('seat', 2)); p(1, 67, 1, S('combustion_engine', 2)); p(3, 67, 1, S('combustion_engine', 2)); p(1, 67, 8, S('combustion_engine', 2)); p(3, 67, 8, S('combustion_engine', 2)); for (const z of [1, 8]) for (const [x, d, o] of [[-1, 1, -2], [5, 0, 6]]) { p(x, 66, z, S('hub', d)); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) p(o, 66 + a, z + b, rim) } })
      const r = k.launch(2, 67, 3), d = drive(k, r); k.run(1.5); expect(d.wheels.map((w) => [w.skid, w.on, w.R])).toEqual(new Array(4).fill([true, true, expect.any(Number)]))
      const go = { ...REST, gas: 1, brake: 0, driver: true }; d.ctl = { ...go }; k.run(5); const v = d.speed; expect(v).toBeGreaterThan(9); d.ctl = { ...REST, brake: 1, driver: true }; k.run(0.4); const slows = v - d.speed
      d.ctl = { ...go }; k.run(2); d.ctl.gas = 0.6; d.ctl.steer = 1; const h = yawOf(r.O); k.run(1.5); expect(Math.sin(yawOf(r.O) - h)).toBeLessThan(-0.2); expect(upright(r)).toBeGreaterThan(0.9); return { v, slows, hold: d.wheels[0].hold! }
    }
    const rubber = await run(B.rubber), steel = await run(B.steel); expect(rubber.hold).toBeGreaterThan(steel.hold * 1.5); expect(rubber.slows).toBeGreaterThan(steel.slows * 1.2)
  })
  it('a boat lies deeper with full chests, and higher again when they are emptied', async () => {
    const k = await kit(); pool(k); const chest = (n: number) => ({ items: new Array(27).fill(['cobble', n]) as [string, number][] })
    k.build((p) => { k.box(p, 0, 62, 0, 4, 65, 10, B.oak_planks, true); k.box(p, 1, 65, 1, 3, 65, 9, 0); p(2, 63, 4, S('helm', 2)); for (const z of [2, 6, 8]) p(2, 63, z, S('chest', 2)) })
    const r = k.launch(2, 63, 4), c = k.rigs.of(r), box = c.list('chest').map((i) => posKey(...c.pos(i))); drive(k, r); k.run(5); const y = r.P[1], m = c.mass; expect(box.length).toBe(3)
    const fill = (n: number) => { k.setMeta(box.map((q) => [q, n ? chest(n) : {}] as [number, any])); r.packed++; r.still = 0 }
    fill(64); k.run(8); expect(k.rigs.of(r).mass - m).toBeCloseTo(3 * 27 * 64 * 1.5, 0); expect(r.P[1]).toBeLessThan(y - 0.08); expect(upright(r)).toBeGreaterThan(0.98)
    fill(0); k.run(8); expect(Math.abs(r.P[1] - y)).toBeLessThan(0.05)
  })
  it('a hole lets the water in, a bulkhead keeps it out of the other half', async () => {
    const k = await kit(); pool(k)
    k.build((p) => { k.box(p, 0, 63, -8, 6, 67, 8, B.oak_planks, true); k.box(p, 0, 67, -8, 6, 67, 8, B.oak_planks); k.box(p, 1, 64, 0, 5, 66, 0, B.oak_planks); p(3, 68, 3, S('helm', 2)) })
    const r = k.launch(3, 68, 3), d = drive(k, r); k.run(4)
    expect(d.hull.rooms.length).toBe(2); const y = r.P[1], c = k.rigs.of(r), i = Array.from({ length: c.n }, (_, i) => i).find((i) => { const p = c.pos(i); return p[1] === r.box[1] && p[0] === r.box[0] + 3 && p[2] === r.box[2] + 3 })!, p = c.pos(i)
    k.build((q) => q(...p, 0)); k.run(25)
    const wet = d.hull.rooms.map((q) => q.water); expect(Math.max(...wet)).toBeGreaterThan(20); expect(Math.min(...wet)).toBeLessThan(1); expect(r.P[1]).toBeLessThan(y - 0.15)
    k.run(6); expect(r.P[1]).toBeGreaterThan(60)
  })
  it('a propeller drives a boat, a rudder steers it', async () => {
    const k = await kit(); pool(k, -20, 20, -150, 12, 8); k.load(0, -90, 5)
    k.build((p) => { k.box(p, 0, 62, 0, 4, 65, 10, B.oak_planks, true); p(2, 63, 4, S('helm', 2)); p(2, 63, 8, S('combustion_engine', 2)); p(2, 63, 11, S('hub', 4)); for (const [x, y] of [[1, 63], [3, 63], [2, 62], [2, 64]]) p(x, y, 12, S('oak_slab' in B ? 'oak_slab' : 'oak_planks_slab', 0)); p(2, 63, 12, B.brass); p(2, 65, 11, S('oak_slab' in B ? 'oak_slab' : 'oak_planks_slab', 3)); })
    const r = k.launch(2, 63, 4), d = drive(k, r); k.run(2); expect(d.props.length).toBe(1); expect(d.props[0].kind).toBe('prop'); expect(upright(r)).toBeGreaterThan(0.97)
    d.ctl = { ...REST, gas: 1, brake: 0, driver: true }; k.run(5); expect(d.speed).toBeGreaterThan(6); expect(d.speed).toBeLessThan(20)
    const h = yawOf(r.O); d.ctl.steer = 1; k.run(3); expect(Math.sin(yawOf(r.O) - h)).toBeLessThan(-0.2); expect(upright(r)).toBeGreaterThan(0.9)
  })
})
describe('flying', () => {
  it('a plane takes off, climbs where the pilot looks, turns, and glides down by itself', async () => {
    const k = await kit()
    const A = B.aluminum, W = (v: number) => S('wing', v)
    k.build((p) => {
      k.box(p, 0, 66, 0, 0, 66, 12, A); k.box(p, -1, 66, 3, 1, 67, 6, A); k.box(p, -7, 67, 3, -2, 67, 6, W(0)); k.box(p, 2, 67, 3, 7, 67, 6, W(0)); p(0, 68, 4, S('helm', 2)); p(0, 68, 5, S('seat', 2)); p(0, 67, 2, S('combustion_engine', 2)); p(0, 67, 1, S('combustion_engine', 2)); p(0, 67, 0, A)
      p(0, 66, -1, S('hub', 5)); p(0, 66, -2, B.brass); for (const [x, y] of [[1, 66], [2, 66], [-1, 66], [-2, 66], [0, 67], [0, 68]]) p(x, y, -2, W(2))
      for (const x of [-6, -5, 5, 6]) p(x, 67, 7, S('flap', 0)); k.box(p, -2, 66, 11, 2, 66, 11, W(0)); for (const x of [-2, -1, 1, 2]) p(x, 66, 12, S('flap', 0)); k.box(p, 0, 67, 11, 0, 68, 11, W(1)); p(0, 67, 12, S('flap', 4)); p(0, 68, 12, S('flap', 4))
      for (const [x, z] of [[-2, 2], [2, 2], [0, 11]]) p(x, z === 11 ? 65 : 65, z, S('wheel', 2)); k.box(p, -2, 66, 2, 2, 66, 3, A)
    })
    const r = k.launch(0, 68, 4), d = drive(k, r); k.run(1.5)
    expect(d.kind).toBe('air'); expect(d.flaps.filter((f) => f.roll).length).toBe(4); expect(d.flaps.filter((f) => f.pitch).length).toBe(4); expect(d.flaps.filter((f) => f.yaw).length).toBe(2)
    d.ctl = { ...REST, gas: 1, brake: 0, driver: true, aim: [0, 0.18] }
    let off = 0; k.run(14, () => { if (!off && r.P[1] > 72) off = -r.P[2] }); expect(off).toBeGreaterThan(15); expect(off).toBeLessThan(190); expect(d.speed).toBeGreaterThan(20); expect(r.P[1]).toBeGreaterThan(80); expect(upright(r)).toBeGreaterThan(0.8)
    d.ctl.aim = [0, 0]; k.run(4); const y = r.P[1]; k.run(4); expect(Math.abs(r.P[1] - y)).toBeLessThan(5)
    d.ctl.aim = [-1.57, 0]; k.run(8); expect(Math.abs(Math.atan2(Math.sin(yawOf(r.O) + 1.57), Math.cos(yawOf(r.O) + 1.57)))).toBeLessThan(0.35)
    d.ctl = { ...REST }; k.run(5); expect(r.v[1]).toBeGreaterThan(-9); expect(upright(r)).toBeGreaterThan(0.85); expect(d.speed).toBeGreaterThan(10)
  })
  it('an airship rises, hovers and sinks', async () => {
    const k = await kit()
    k.build((p) => { k.box(p, 0, 72, 0, 6, 77, 12, B.balloon, true); k.box(p, 0, 77, 0, 6, 77, 12, B.balloon); k.box(p, 1, 73, 1, 5, 76, 11, 0); k.box(p, 1, 65, 3, 5, 65, 9, B.oak_planks); for (const [x, z] of [[1, 3], [5, 3], [1, 9], [5, 9]]) k.box(p, x, 66, z, x, 71, z, S('oak_fence' in B ? 'oak_fence' : 'oak_planks_fence', 0)); p(3, 66, 4, S('helm', 2)); p(3, 66, 6, S('burner', 0)); p(4, 66, 6, S('burner', 0)) })
    const r = k.launch(3, 66, 4), d = drive(k, r); k.run(1); expect(d.hull.hot).toBe(7 * 6 * 13); const y = r.P[1]
    d.ctl = { ...REST, up: 1, driver: true }; k.run(6); const y1 = r.P[1]; expect(y1).toBeGreaterThan(y + 12); d.ctl.up = 0; k.run(3); const y2 = r.P[1]; k.run(4); expect(Math.abs(r.P[1] - y2)).toBeLessThan(1.5); expect(upright(r)).toBeGreaterThan(0.98)
    d.ctl.up = -1; k.run(3); expect(r.P[1]).toBeLessThan(y2 - 6)
  })
})
