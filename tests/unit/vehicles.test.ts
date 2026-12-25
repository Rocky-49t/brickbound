import { describe, expect, it } from 'vitest'
import { B, S } from '../../src/content/blocks'
import { keepGlue } from '../../src/engine/fine'
import { flues } from '../../src/works/flues'
import { posKey } from '../../src/engine/world'
import { ASSETS } from '../../src/game/editor/assets'
import '../../src/game/editor/presets'
import { spin, yawOf } from '../../src/motion/math'
import { field, garage, upright } from './garage'
import { place } from './presetkit'

// The vehicles of the library on land: they set off whole, stand upright and do what their labels say.
const T = { timeout: 60000 }
const turned = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a))
type G = Awaited<ReturnType<typeof garage>>
const angle = (g: G, k: number) => [...g.k.rigs].find((r) => r.at === k)?.t ?? NaN
const whole = (g: G) => { expect(g.left).toEqual([]); expect(g.count).toBe(g.solid); expect(g.k.s.said).toEqual([]); for (const r of g.rigs) expect(upright(r)).toBeGreaterThan(0.99) }

describe('cars', () => {
  it('the roadster drives, turns, stops and opens its doors', T, async () => {
    const g = await garage('roadster', { before: field(-100) }), { k, r } = g; k.go(2); whole(g)
    const d = g.drive(r); g.ctl({ gas: 1 }); k.go(5); expect(d.speed).toBeGreaterThan(12); expect(Math.abs(r.P[0] - 0)).toBeLessThan(2)
    const y = yawOf(r.O); g.ctl({ gas: 0.4, steer: 1 }); k.go(1.5); expect(turned(y, yawOf(r.O))).toBeLessThan(-0.3); expect(upright(r)).toBeGreaterThan(0.95)
    g.ctl({ brake: 1 }); k.go(4); expect(Math.abs(d.speed)).toBeLessThan(0.3)
    const doors = g.find('hinge', r).filter((h) => Math.abs(Number(h.cfg.to)) === 68); expect(doors.length).toBe(2)
  })
  it('nobody drives while the world rule is off', T, async () => {
    const g = await garage('roadster', { before: field(-100) }), { k, r } = g, d = g.drive(r); g.ctl({ gas: 1 }); k.go(3); expect(r.pilot).toBe(k.who.pid); expect(d.speed).toBeGreaterThan(8)
    k.s.game.rules.vehicles = false; k.fleet.step(0.1); expect(k.s.said).toEqual(['Vehicles are turned off in this world']); k.go(8); expect(r.pilot).toBe(0); expect(Math.abs(d.speed)).toBeLessThan(0.5)
    k.s.game.rules.vehicles = true; k.fleet.step(0.1); k.go(3); expect(r.pilot).toBe(k.who.pid); expect(d.speed).toBeGreaterThan(5)
  })
  it('whoever may not build only rides along', T, async () => {
    const g = await garage('roadster', { before: field(-100) }), { k, r } = g, d = g.drive(r); g.ctl({ gas: 1 }); k.go(3); expect(r.pilot).toBe(k.who.pid)
    k.s.may = () => false; k.fleet.step(0.1); expect(k.s.said).toEqual(['You can ride along. Only builders can drive']); expect(k.s.seats.has(k.who.pid)).toBe(true); k.go(8); expect(r.pilot).toBe(0); expect(Math.abs(d.speed)).toBeLessThan(0.5)
    k.s.may = () => true; k.fleet.step(0.1); k.go(3); expect(r.pilot).toBe(k.who.pid); expect(d.speed).toBeGreaterThan(5)
  })
  it('the off-roader climbs steps a road car cannot', T, async () => {
    const g = await garage('off_roader', { before: field(-100) }), { k, r } = g; k.go(2); whole(g)
    k.build((p) => { for (let i = 0; i < 4; i++) for (let z = -20 - i * 5; z > -60; z--) for (let x = -8; x <= 8; x++) p(x, 64 + i, z, k.B.stone) })
    const d = g.drive(r), y = r.P[1]; g.ctl({ gas: 1 }); let top = 0; k.go(6, () => { top = Math.max(top, r.P[1]) }); expect(top).toBeGreaterThan(y + 3); expect(upright(r)).toBeGreaterThan(0.9); expect(d.speed).toBeGreaterThan(8)
  })
  it('a road car rolls over slabs and slopes, single blocks cost it speed, and walls stop it', T, async () => {
    const way = async (lay: (p: (x: number, y: number, z: number, s: number) => void) => void) => { const g = await garage('roadster', { before: field(-200) }), { k, r } = g; k.go(1); k.build(lay); const z = r.P[2], n = k.rigs.of(r).n; g.drive(r); g.ctl({ gas: 1 }); let slow = 99, t = 0; k.go(6, () => { if ((t += 1 / 60) > 1.8 && r.P[2] > -105) slow = Math.min(slow, k.works.drive(r).speed) }); expect(k.rigs.of(r).n).toBe(n); return [z - r.P[2], slow] }, row = (p: (x: number, y: number, z: number, s: number) => void, y: number, z: number, s: number) => { for (let x = -8; x <= 8; x++) p(x, y, z, s) }
    const flat = await way(() => {}), slabs = await way((p) => { for (let i = 0; i < 10; i++) for (let z = 0; z < 5; z++) row(p, 64, -20 - i * 10 - z, S('stone_slab', 0)) }), curbs = await way((p) => { for (let i = 0; i < 10; i++) for (let z = 0; z < 5; z++) row(p, 64, -20 - i * 10 - z, B.stone) }), hill = await way((p) => { for (let i = 0; i < 6; i++) { row(p, 64 + i, -20 - i * 2, S('stone_slab', 0)); for (let z = -21 - i * 2; z > -200; z--) row(p, 64 + i, z, B.stone) } })
    expect(slabs[0]).toBeGreaterThan(flat[0] * 0.93); expect(slabs[1]).toBeGreaterThan(14); expect(hill[1]).toBeGreaterThan(9); expect(curbs[1]).toBeGreaterThan(8); expect(curbs[0]).toBeLessThan(flat[0] * 0.92)
  })
  it('the off-roader crosses hills made of single blocks and a ledge of two', T, async () => {
    const g = await garage('off_roader', { before: field(-200) }), { k, r } = g; k.go(1); const H = (x: number, z: number) => Math.round(2.2 * Math.sin(x / 9 + 1) + 2.6 * Math.sin(z / 8) + 1.2 * Math.sin((x + z) / 5))
    k.build((p) => { for (let z = -14; z > -100; z--) for (let x = -14; x <= 14; x++) { const h = H(x, z) - Math.min(H(x, -14), 0); for (let y = 0; y <= h; y++) p(x, 64 + y, z, B.stone); for (let y = -1; y > h; y--) p(x, 64 + y, z, 0) } })
    const z0 = r.P[2], n = k.rigs.of(r).n; g.drive(r); k.go(9, () => { const f = spin(r.O, [0, 0, -1]), yaw = Math.atan2(f[0], -f[2]); g.ctl({ gas: 1, steer: Math.max(-1, Math.min(1, -r.P[0] * 0.15 - yaw * 2)) }) }); expect(z0 - r.P[2]).toBeGreaterThan(80); expect(k.rigs.of(r).n).toBe(n); expect(upright(r)).toBeGreaterThan(0.6)
    const o = await garage('off_roader', { before: field(-200) }); o.k.go(1); o.k.build((p) => { for (let z = -30; z > -90; z--) for (let x = -8; x <= 8; x++) for (let y = 64; y < 66; y++) p(x, y, z, B.stone) }); o.drive(o.r); o.ctl({ gas: 1 }); o.k.go(5); expect(o.r.P[2]).toBeLessThan(-40)
  })
  it('road cars get over one block, off-road ones over two, and a wall of three stops everybody', { timeout: 60000 }, async () => {
    const over = async (id: string, high: number, name?: string) => { const g = await garage(id, { before: field(-120) }), { k } = g, r = g.rigs.find((q) => q.name === name) ?? g.r; k.go(1); const z0 = Math.floor(r.P[2]) - 28; k.build((p) => { for (let x = -8; x <= 8; x++) for (let j = 0; j < high; j++) for (let z = 0; z < 12; z++) p(x, 64 + j, z0 - z, k.B.stone) }); const n = k.rigs.of(r).n; g.drive(r); g.ctl({ gas: 0.5 }); k.go(8); expect(k.rigs.of(r).n, id).toBe(n); return r.P[2] < z0 }
    for (const [id, most, name] of [['roadster', 1], ['family_car', 1], ['lorry_with_a_tail_lift', 1], ['truck_and_trailer', 2, 'Truck'], ['off_roader', 2], ['farm_cart', 2]] as [string, number, string?][]) { expect(await over(id, most, name), `${id} over ${most}`).toBe(true); expect(await over(id, most + 1, name), `${id} over ${most + 1}`).toBe(false) }
  })
  it('the truck pulls its trailer with a car on it, and the ramp comes down', T, async () => {
    const g = await garage('truck_and_trailer', { before: field(-150) }), { k } = g; k.go(2); whole(g); expect(g.rigs.length).toBe(3)
    const by = (n: string) => g.rigs.find((r) => r.name === n)!, truck = by('Truck'), trailer = by('Trailer'), car = by('Roadster'), d = g.drive(truck); expect(k.s.ties.list.length).toBe(1)
    const at = g.seen(car.P, trailer); g.ctl({ gas: 1 }); k.go(5); expect(d.speed).toBeGreaterThan(6); g.ctl({ gas: 0.5, steer: 0.5 }); k.go(3); g.ctl({ brake: 1 }); k.go(3)
    const now = g.seen(car.P, trailer); for (let i = 0; i < 3; i++) expect(Math.abs(now[i] - at[i])).toBeLessThan(1.3); expect(upright(trailer)).toBeGreaterThan(0.98); expect(k.s.ties.list.length).toBe(1)
    const ramp = g.find('hinge', trailer)[0]; g.keys('3'); k.go(4); expect(angle(g, ramp.k)).toBeGreaterThan(95)
    const c = g.drive(car); g.ctl({ gas: -0.5 }); k.go(6); expect(g.seen(car.P, trailer)[2] - at[2]).toBeGreaterThan(8); expect(upright(car)).toBeGreaterThan(0.95)
  })
})
describe('the ramp of the trailer', () => {
  it('a car backs down it and drives up again', T, async () => {
    const g = await garage('truck_and_trailer'), { k } = g, by = (n: string) => g.rigs.find((r) => r.name === n)!, trailer = by('Trailer'), car = by('Roadster'); k.go(2); g.drive(by('Truck')); g.ctl({ brake: 1 }); g.keys('3'); k.go(4)
    const at = g.seen(car.P, trailer)[2]; g.drive(car); g.ctl({ gas: -0.5 }); k.go(6); expect(g.seen(car.P, trailer)[2]).toBeGreaterThan(at + 12); g.ctl({ brake: 1 }); k.go(1)
    k.go(20, () => { const z = g.seen(car.P, trailer)[2]; g.ctl(z < at + 1 ? { brake: 1 } : { gas: g.drive(car).speed < 7 ? 0.5 : 0 }) }); expect(g.seen(car.P, trailer)[2]).toBeLessThan(at + 2); expect(upright(car)).toBeGreaterThan(0.98)
  })
})
describe('machines', () => {
  it('the bulldozer lowers its blade and clears a pile', T, async () => {
    const g = await garage('bulldozer_and_tunnel_borer'), { k } = g; k.go(2); whole(g); const r = g.rigs.find((q) => q.name === 'Bulldozer')!, arm = g.find('hinge', r)[0]; g.drive(r); g.keys('3'); k.go(2)
    const p0 = k.rigs.of(r), x0 = Math.floor(r.P[0]); void p0; void arm; const z0 = Math.floor(r.P[2]) - 14; k.load(x0, z0, 4); k.build((p) => { for (let z = z0; z < z0 + 4; z++) for (let x = x0 - 2; x <= x0 + 2; x++) p(x, 64, z, k.B.dirt) })
    g.ctl({ gas: 0.5 }); k.go(7); let n = 0; for (let z = z0; z < z0 + 4; z++) for (let x = x0 - 1; x <= x0 + 1; x++) if (k.key(x, 64, z) === 'dirt') n++; expect(n).toBeLessThan(3)
  })
  it('the borer drives a tunnel and keeps the stone', T, async () => {
    const g = await garage('bulldozer_and_tunnel_borer'), { k } = g; k.go(1); const r = g.rigs.find((q) => q.name === 'Tunnel borer')!, x0 = Math.floor(r.P[0]), z0 = Math.floor(r.P[2]) - 14; k.load(x0, z0 - 20, 4); k.build((p) => { for (let y = 64; y < 76; y++) for (let z = z0 - 30; z <= z0; z++) for (let x = x0 - 9; x <= x0 + 9; x++) p(x, y, z, k.B.stone) })
    const d = g.drive(r); g.keys('3'); g.ctl({ gas: 0.5 }); const z = r.P[2]; k.go(25); expect(r.P[2]).toBeLessThan(z - 10); expect(upright(r)).toBeGreaterThan(0.97); void d
    let kept = 0; for (const q of g.find('barrel', r)) for (const s of k.meta.get(q.k)?.items ?? []) if (s) kept += s[1]; expect(kept).toBeGreaterThan(20)
  })
  it('the steam train stays on its rails and coupled together', T, async () => {
    const g = await garage('steam_train', { before: field(-60) }), { k } = g; k.go(2); expect(g.left.filter((l) => !l.startsWith('rail'))).toEqual([]); expect(k.s.said).toEqual([]); for (const q of g.rigs) expect(upright(q)).toBeGreaterThan(0.99); expect(g.rigs.length).toBe(4); expect(k.s.ties.list.length).toBe(3)
    const r = g.rigs.find((q) => q.name === 'Locomotive')!, d = g.drive(r); g.ctl({ gas: 1 }); k.go(4); expect(d.speed).toBeGreaterThan(3); const x = r.P[0]; expect(Math.abs(x - g.rigs[0].P[0])).toBeLessThan(0.3); expect(k.s.ties.list.length).toBe(3)
    g.ctl({ brake: 1 }); k.go(4); expect(Math.abs(d.speed)).toBeLessThan(0.5)
  })
})

describe('several vehicles in one preset', () => {
  // The editor sets them going in whatever order its blocks come in, so what stands on or beside something else must never be swallowed by it.
  it('come apart the same way, whichever is set going first', T, async () => {
    let many = 0
    for (const a of ASSETS.filter((q) => q.goes)) {
      const go = async (back: boolean) => {
        const { k, clip: c, real } = await place(a.id, { now: true }), o = real(...(c.from as [number, number, number])), box = [...o, o[0] + c.size[0], o[1] + c.size[1], o[2] + c.size[2]] as [number, number, number, number, number, number], h: [number, number, number][] = []
        for (let y = box[1]; y < box[4]; y++) for (let z = box[2]; z < box[5]; z++) for (let x = box[0]; x < box[3]; x++) if (k.key(x, y, z) === 'helm') h.push([x, y, z])
        if (back) h.reverse()
        return h.map((p) => { const n = String(k.meta.get(posKey(...p))?.cfg?.name ?? ''), r = k.key(...p) === 'helm' ? k.fleet.launch(k.who, p, n, box) : null; return r ? `${n} ${k.rigs.of(r).n}` : `${n} is gone` }).sort()
      }
      const one = await go(false); if (one.length < 2) continue
      many++; expect(one.join(), a.id).not.toMatch(/gone/); expect(await go(true), a.id).toEqual(one)
    }
    expect(many).toBeGreaterThan(4)
  })
  it('small blocks keep their glue when they are changed, and lose it with the last of them', () => {
    const had = new Map([[1, { g: 5 }], [2, { g: 9 }]]), l = keepGlue<{ g?: number; bits?: string }>([[1, { bits: 'a' }], [2, null], [3, { bits: 'b' }]], (k) => had.get(k), (k) => k === 2)
    expect(l).toEqual([[1, { bits: 'a', g: 5 }], [2, null], [3, { bits: 'b' }]])
  })
})

describe('smoke', () => {
  const out = async (id: string, name: string) => { const g = await garage(id), r = g.rigs.find((q) => q.name === name)!, c = g.k.rigs.of(r), l = flues(g.k.w, c), e = c.list('steam_engine', 'combustion_engine').map((i) => c.pos(i)); return { g, r, l, e, high: Math.max(...e.map((p) => p[1])) } }
  it('leaves through chimneys, funnels and upright pipes', T, async () => {
    const train = await out('steam_train', 'Locomotive'); expect(train.l.length).toBe(1); expect(train.l[0][1]).toBeGreaterThan(train.high + 3)
    const truck = await out('truck_and_trailer', 'Truck'); expect(truck.l.length).toBe(2)
    const car = await out('roadster', 'Roadster'); expect(car.l).toEqual([])
    const plane = await out('cargo_plane', 'Cargo plane'); expect(plane.l).toEqual([])
  })
  it('engines run while somebody drives, and stand still otherwise', T, async () => {
    const g = await garage('roadster', { before: field(-100) }), { k, r } = g; k.go(1); const c = k.rigs.of(r), e = posKey(...c.pos(c.list('combustion_engine')[0]))
    expect(k.works.effort(e, 'combustion_engine')).toBe(-1); g.drive(r); g.ctl(); k.go(0.5); expect(k.works.effort(e, 'combustion_engine')).toBeGreaterThanOrEqual(0); g.ctl({ gas: 1 }); k.go(1); expect(k.works.effort(e, 'combustion_engine')).toBeGreaterThan(0.2)
  })
})
