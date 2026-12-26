import { NUKE_COST } from '../../src/weapons/nuke'
import { yawOf } from '../../src/motion/math'
import { describe, expect, it } from 'vitest'
import { posKey } from '../../src/engine/world'
import type { Slots } from '../../src/net/codec'
import { EXAMPLES } from '../../src/game/editor/examples'
import { field, garage, lake, upright } from './garage'
import { place, type Placed } from './presetkit'
import { shop as kit } from './rigkit'
import { ASSETS } from '../../src/game/editor/assets'
import { BOXES, defOf, DIR6, ROT_DIR } from '../../src/content/blocks'
import { itemInfo } from '../../src/game/items'
import { readShell } from '../../src/weapons/design'
import { calOf, fitsTube, GUNS, readAmmo, readGun } from '../../src/weapons/guns'

const items = (q: Placed, x: number, y: number, z: number) => (q.k.meta.get(q.id(x, y, z))?.items ?? []) as Slots
const count = (q: Placed, at: [number, number, number], id: string) => items(q, ...at).reduce((n, e) => n + (e?.[0] === id ? e[1] : 0), 0)
/** Where moving parts have been carried to, by what they are made of. */
const parts = (q: Placed) => [...q.k.rigs].filter((r) => r.kind === 'part')
/** Everything here was tried; the last test makes sure that nothing is missing. */
const tried = new Set<string>(), ex = (id: string) => { tried.add(id); return place(id) }

describe('the examples of the handbook work: signals', () => {
  it('cables, bundles, links and radios carry a signal to a lamp', async () => {
    let q = await ex('ex_cable'); expect(q.key(4, 0, 3)).toBe('lamp_off'); q.lever(0, 0, 0, true); q.k.go(0.4); expect(q.key(4, 0, 3)).toBe('lamp'); q.lever(0, 0, 0, false); q.k.go(0.4); expect(q.key(4, 0, 3)).toBe('lamp_off')
    q = await ex('ex_cable_bundle'); q.lever(-1, 0, 0, true); q.k.go(0.4); expect([q.key(-1, 0, 2), q.key(3, 0, 2)]).toEqual(['lamp', 'lamp_off']); q.lever(-1, 0, 0, false); q.lever(3, 0, 0, true); q.k.go(0.4); expect([q.key(-1, 0, 2), q.key(3, 0, 2)]).toEqual(['lamp_off', 'lamp'])
    q = await ex('ex_link'); q.lever(0, 0, 0, true); q.k.go(0.4); expect(q.key(5, 2, 0)).toBe('lamp')
    q = await ex('ex_radio'); q.lever(0, 0, 0, true); q.k.go(0.4); expect(q.key(8, 0, 0)).toBe('lamp')
  })
  it('logic, sensors, gauges and sounders', async () => {
    let q = await ex('ex_logic'); q.lever(0, 0, 0, true); q.k.go(0.4); expect(q.key(1, 0, 3)).toBe('lamp_off'); q.lever(2, 0, 0, true); q.k.go(0.4); expect(q.key(1, 0, 3)).toBe('lamp')
    q = await ex('ex_sensor'); expect(q.key(0, 0, 2)).toBe('lamp_off'); q.stand(2, 0, 0); q.k.go(0.5); expect(q.key(0, 0, 2)).toBe('lamp'); q.stand(30, 0, 0); q.k.go(0.5); expect(q.key(0, 0, 2)).toBe('lamp_off')
    q = await ex('ex_gauge'); q.k.go(0.6); expect(q.val(1, 1, 0)).toBeGreaterThan(40); expect(q.val(1, 1, 0)).toBeLessThan(60)
    q = await ex('ex_sounder'); q.lever(0, 0, 0, true); q.k.go(0.15); expect([1, 2, 3].map((x) => q.val(x, 0, 2) > 0)).toEqual([true, false, false]); q.k.go(0.4); expect(q.val(2, 0, 2)).toBeGreaterThan(0); q.k.go(0.35); expect(q.val(3, 0, 2)).toBeGreaterThan(0)
    q = await ex('ex_headlight'); q.k.s.env.fixed = 23; q.k.go(1); expect(q.get(1, 3, 0) & 8, 'at night').toBe(8); q.k.s.env.fixed = 12; q.k.go(1); expect(q.get(1, 3, 0) & 8, 'by day').toBe(0)
  })
})
describe('the examples of the handbook work: things that move', () => {
  it('glue takes the upper block along', async () => { const q = await ex('ex_glue'); q.lever(0, 1, 1, true); q.k.go(1.5); expect([q.key(4, 1, 0), q.key(2, 2, 0), q.key(4, 1, 2), q.key(4, 2, 2)]).toEqual(['wool_silver', 'wool_silver', 'wool_yellow', 'wool_yellow']) })
  it('the step rises and comes back', async () => { const q = await ex('ex_piston'); q.press(1, 0, -1); q.k.go(1.4); expect(q.key(0, 1, 0)).toBe('air'); expect(q.key(0, 4, 0)).toBe('oak_planks'); q.lever(1, 0, -1, false); q.k.go(5); expect(q.key(0, 1, 0)).toBe('oak_planks') })
  it('gates slide and swing', async () => {
    let q = await ex('ex_slider'); q.lever(1, 1, -1, true); q.k.go(2); expect([q.key(2, 0, 1), q.key(3, 0, 1), q.key(4, 0, 1), q.key(5, 1, 1)]).toEqual(['air', 'air', 'aluminum_pane', 'aluminum_pane'])
    q = await ex('ex_hinge'); q.lever(-1, 2, 0, true); q.k.go(2); expect([q.key(1, 0, 0), q.key(2, 1, 0)]).toEqual(['air', 'air']); expect([q.key(0, 0, 1), q.key(0, 0, -1)]).toContain('oak_planks'); q.lever(-1, 2, 0, false); q.k.go(2); expect(q.key(2, 1, 0)).toBe('oak_planks')
  })
  it('the windmill crushes stone', async () => { const q = await ex('ex_hub'); expect(count(q, [-1, 0, 1], 'cobble')).toBeGreaterThan(0); q.k.go(30); expect(count(q, [0, 0, 2], 'gravel')).toBeGreaterThan(0) })
  it('the winch lets its hook down and winds it in', async () => { const q = await ex('ex_winch'), out = () => q.k.s.ties.rope(q.id(2, 4, 0)) as number; q.lever(-1, 1, 0, true); q.k.go(2); const a = out(); expect(a).toBeGreaterThan(1.5); q.lever(-1, 1, 0, false); q.k.go(1); expect(Math.abs(out() - a)).toBeLessThan(0.8); q.lever(-1, 1, 1, true); q.k.go(3); expect(out()).toBeLessThan(0.6) })
})
describe('the examples of the handbook work: power and machines', () => {
  it('a crank saws slowly', async () => { const q = await ex('ex_shaft'), n = () => count(q, [3, 0, -1], 'oak_planks'); q.k.go(10); expect(n()).toBe(0); for (let i = 0; i < 30; i++) { q.k.works.hand(q.id(0, 1, 0), true); q.k.go(0.5) } expect(n()).toBeGreaterThan(5) })
  it('the gearbox makes one side faster', async () => { const q = await ex('ex_gearbox'); q.k.go(2); const P = q.k.works.power, a = Math.abs(P.turn(q.id(-2, 0, 0))), b = Math.abs(P.turn(q.id(2, 0, 0))); expect(a).toBeGreaterThan(0.1); expect(b / a).toBeCloseTo(3, 1); expect(parts(q).length).toBe(2) })
  it('steam and fuel drive machines', async () => {
    let q = await ex('ex_steam'); q.k.s.game.rules.mode = 'survival'; q.k.go(12); expect(count(q, [3, 0, -1], 'gravel')).toBeGreaterThan(1); expect(count(q, [0, 0, 1], 'coal')).toBeLessThan(16)
    q = await ex('ex_combustion'); q.k.s.game.rules.mode = 'survival'; q.k.go(10); expect(q.k.meta.get(q.id(-1, 0, 0))!.tank![1]).toBeLessThan(16); const n = count(q, [3, 0, -1], 'plate'); expect(n).toBeGreaterThan(2); q.lever(0, 1, 1, false); q.k.go(3); const m = count(q, [3, 0, -1], 'plate'); q.k.go(8); expect(count(q, [3, 0, -1], 'plate')).toBeLessThanOrEqual(m + 1)
  })
  it('generators, the sun and pumps', async () => {
    let q = await ex('ex_generator'); const a = q.k.meta.get(q.id(4, 0, 0))!.tank![1]; q.k.go(10); expect(q.k.meta.get(q.id(4, 0, 0))!.tank![1]).toBeGreaterThan(a + 200); expect(q.val(5, 1, 0)).toBeGreaterThan(4)
    q = await ex('ex_solar'); q.k.go(3); expect(parts(q).length).toBe(1)
    q = await ex('ex_pump'); q.k.go(12); expect(q.k.meta.get(q.id(2, 0, 0))?.tank?.[0]).toBe('water'); expect(q.k.meta.get(q.id(2, 0, 0))!.tank![1]).toBeGreaterThan(6); expect(q.val(3, 0, -1)).toBeGreaterThan(30)
  })
  for (const [id, out] of [['ex_crusher', ['iron_dust']], ['ex_press', ['plate', 'gear']], ['ex_saw', ['oak_planks']], ['ex_mixer', ['brass_ingot', 'steel']], ['ex_refinery', ['rubber_item']]] as const) it(`${id} makes ${out.join(' and ')}`, async () => { const q = await ex(id); q.k.go(id === 'ex_press' || id === 'ex_mixer' ? 60 : 20); for (const o of out) expect(count(q, [0, 0, -1], o), o).toBeGreaterThan(0) })
  it('the drill goes into the rock and fills its chest', async () => {
    const q = await ex('ex_drill'); q.lever(-1, 0, -1, true); q.k.go(20); expect([3, 4, 5, 6].map((x) => q.key(x, 1, 0))).not.toContain('stone'); expect(q.key(5, 1, 0)).not.toBe('iron_ore')
    const got = [...q.k.meta.values()].flatMap((m) => m.items ?? []).filter(Boolean).map((e) => e![0]); expect(got).toContain('raw_iron'); expect(got).toContain('cobble')
  })
  it('the table and the tower are ready to be used', async () => { let q = await ex('ex_blueprint'); expect(q.key(0, 0, 0)).toBe('blueprint_table'); q = await ex('ex_tower'); expect(count(q, [1, 0, 0], 'parachute')).toBe(1) })
})
describe('the examples of the handbook work: vehicles', () => {
  it('the keys of a seat are signals', async () => { const g = await garageLike('ex_seat'); g.q.stand(1, 0, 1); g.q.k.fleet.sit(g.q.k.who, ...g.q.real(0, 0, 0)); const seat = g.q.k.s.seats.get(1)!, S = g.q.k.works.signals!; S.press(seat, 1 << KEY('1')); g.q.k.go(0.4); expect(g.q.key(-1, 0, -2)).toBe('lamp'); expect(g.q.val(1, 0, -2)).toBe(0); S.press(seat, 1 << KEY('2')); g.q.k.go(0.4); expect(g.q.key(-1, 0, -2)).toBe('lamp_off'); expect(g.q.val(1, 0, -2)).toBe(100) })
  it('the smallest car drives and steers', async () => { tried.add('ex_car'); const g = await garage('ex_car', { before: field() }); g.k.go(1); const d = g.drive(); g.ctl({ gas: 1 }); g.k.go(5); expect(d.speed).toBeGreaterThan(8); expect(upright(g.r)).toBeGreaterThan(0.98); g.ctl({ gas: 0.5, steer: 1 }); g.k.go(2); expect(Math.abs(g.r.P[0])).toBeGreaterThan(1); expect(upright(g.r)).toBeGreaterThan(0.9) })
  it('the tractor pulls its cart and lets go of it', async () => {
    tried.add('ex_trailer'); const g = await garage('ex_trailer', { before: field() }); g.k.go(1.5); expect(g.rigs.length).toBe(2); const [a, b] = g.rigs, z = b.P[2]; g.drive(a); g.ctl({ gas: 1 }); g.k.go(5); expect(b.P[2]).toBeLessThan(z - 6)
    g.keys('1', 0.4); const gap = () => Math.hypot(a.P[0] - b.P[0], a.P[2] - b.P[2]), was = gap(); g.ctl({ gas: 1 }); g.k.go(4); expect(gap()).toBeGreaterThan(was + 3)
  })
  it('the raft floats level and moves', async () => { tried.add('ex_boat'); const g = await garage('ex_boat', { at: [0, 64, -20], before: lake() }); g.k.go(3); expect(upright(g.r)).toBeGreaterThan(0.97); const d = g.drive(); g.ctl({ gas: 1 }); g.k.go(4); expect(d.speed).toBeGreaterThan(4); expect(upright(g.r)).toBeGreaterThan(0.95) })
  it('the smallest plane takes off and stays up', async () => { tried.add('ex_plane'); const g = await garage('ex_plane', { before: field(-320) }); g.k.go(1); const y = g.r.P[1], d = g.drive(); g.ctl({ gas: 1, aim: [0, 0.18] }); g.k.go(12); expect(g.r.P[1]).toBeGreaterThan(y + 8); expect(d.speed).toBeGreaterThan(18); g.ctl({ gas: 1, aim: [0, 0] }); g.k.go(4); expect(upright(g.r)).toBeGreaterThan(0.85) })
  it('the balloon rises, hangs and comes down', async () => { tried.add('ex_balloon'); const g = await garage('ex_balloon'); g.k.go(1); const y = g.r.P[1]; g.drive(); g.ctl({ up: 1 }); g.k.go(8); const top = g.r.P[1]; expect(top).toBeGreaterThan(y + 5); expect(upright(g.r)).toBeGreaterThan(0.97); g.ctl({ up: -1 }); g.k.go(6); expect(g.r.P[1]).toBeLessThan(top - 2) })
  it('the smallest helicopter climbs, hangs, flies on, turns and sets down', async () => {
    tried.add('ex_rotor'); const g = await garage('ex_rotor', { before: field(-160) }); g.k.go(1); const y = g.r.P[1], d = g.drive(); expect(d.kind).toBe('heli'); expect(d.twists).toBe(false); g.ctl({ up: 1 }); g.k.go(6); const top = g.r.P[1]; expect(top).toBeGreaterThan(y + 10); g.ctl({ aim: [0, 0] }); g.k.go(3); expect(Math.abs(g.r.v[1])).toBeLessThan(0.4)
    g.ctl({ gas: 1, aim: [0, 0] }); g.k.go(4); expect(d.speed).toBeGreaterThan(15); g.ctl({ aim: [1.2, 0] }); g.k.go(5); expect(Math.abs(d.speed)).toBeLessThan(3); expect(yawOf(g.r.O)).toBeCloseTo(1.2, 0); g.ctl({ up: -1, aim: [1.2, 0] }); g.k.go(14); expect(g.r.P[1]).toBeLessThan(y + 0.4); expect(upright(g.r)).toBeGreaterThan(0.98); expect(g.k.rigs.of(g.r).n).toBeGreaterThan(30)
  })
  it('the jet cart shoots off, and stands still without fuel', async () => {
    tried.add('ex_jet'); const g = await garage('ex_jet', { before: field(-260) }); g.k.go(1); const d = g.drive(); g.ctl({ gas: 1 }); g.k.go(4); expect(d.speed).toBeGreaterThan(18); expect(upright(g.r)).toBeGreaterThan(0.95); expect(g.find('jet_engine')[0].v & 8).toBe(8)
    const e = await garage('ex_jet', { before: field(-60) }); e.k.s.game.rules = { mode: 'survival' }; const t = e.find('tank')[0]; e.k.setMeta([[t.k, { tank: ['fuel', 0.05] }]]); e.k.go(1); const q = e.drive(); e.ctl({ gas: 1 }); e.k.go(5); expect(e.k.meta.get(t.k)!.tank![1]).toBe(0); e.k.go(6); expect(q.jets[0].burn).toBeLessThan(0.02)
  })
  it('the diving bell floats, sinks, stays where it is, and comes up dry', async () => {
    tried.add('ex_ballast'); const g = await garage('ex_ballast'); g.k.go(3); const y = g.r.P[1], d = g.drive(); expect(d.hull.water).toBeLessThan(0.1); expect(upright(g.r)).toBeGreaterThan(0.99); g.ctl({ up: -1 }); g.k.go(4); const low = g.r.P[1]; expect(low).toBeLessThan(y - 2); g.ctl({}); g.k.go(5); expect(Math.abs(g.r.P[1] - low)).toBeLessThan(1); expect(d.dives).toBe(true); expect(upright(g.r)).toBeGreaterThan(0.98); g.ctl({ up: 1 }); g.k.go(9); expect(g.r.P[1]).toBeGreaterThan(y - 0.4); expect(d.hull.water).toBeLessThan(0.1); expect(g.r.live.heat).toBeLessThan(0.05)
  })
  it('the radar finds what stands in the open, not what is behind a wall', async () => {
    tried.add('ex_radar'); const q = await place('ex_radar', { before: field(-60) }), W = q.k.works, r = q.id(0, 8, 0); q.k.go(1.5); expect(W.scopes.live(r)?.l).toEqual([]); expect(W.val(q.id(3, 1, 0))).toBe(0)
    const at = q.real(0, 0, -40); q.k.load(...far(at), 2); q.k.build((put) => { for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) put(at[0] + x, at[1], at[2] + z, q.B.oak_planks); put(at[0], at[1] + 1, at[2], q.B.helm | 2) }); const c = q.k.launch(at[0], at[1] + 1, at[2]); q.k.go(1.5)
    const l = W.scopes.live(r)!.l; expect(l.length).toBe(1); expect(l[0].kind).toBe(1); expect(l[0].id).toBe(c.id); expect(Math.hypot(l[0].p[0] - at[0], l[0].p[2] - at[2])).toBeLessThan(2); expect(W.val(q.id(3, 1, 0))).toBeGreaterThan(80); expect([...W.scopes.marks(null, q.real(4, 0, 4))]).toEqual([c])
    q.k.build((put) => { for (let x = -6; x <= 6; x++) for (let y = 0; y < 10; y++) put(at[0] + x, at[1] + y, at[2] + 4, q.B.stone) }); q.k.go(1.5); expect(W.scopes.live(r)!.l).toEqual([]); q.k.setMeta([[q.id(0, 0, 0), { tank: ['charge', 0] }]]); q.k.s.game.rules = { mode: 'survival' }; q.k.go(4); expect(W.scopes.live(r)).toBeNull()
  })
  it('the sonar finds a silent raft only by its ping', async () => {
    const q = await ex('ex_sonar'), W = q.k.works, r = q.id(5, -2, 0), at = q.real(-2, -1, 0); q.k.build((put) => { for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) put(at[0] + x, at[1], at[2] + z, q.B.oak_log); put(at[0], at[1] + 1, at[2], q.B.helm | 2) }); const c = q.k.launch(at[0], at[1] + 1, at[2]); q.k.go(2)
    expect(W.scopes.live(r)?.l.map((b) => b.id)).toEqual([c.id]); expect(W.scopes.live(r)!.ping).toBe(true); q.k.setMeta([[r, { ...q.k.meta.get(r), cfg: {} }]]); q.k.go(2); expect(W.scopes.live(r)?.l).toEqual([])
  })
  it('the camera tells when somebody looks through it', async () => {
    const q = await ex('ex_camera'), W = q.k.works, c = q.id(0, 3, -1); q.k.go(0.5); expect(W.val(q.id(-1, 1, 5))).toBe(0); W.peer(q.k.who.pid, c); q.k.go(0.5); expect(W.val(q.id(-1, 1, 5))).toBe(100); W.peer(q.k.who.pid, 0); q.k.go(0.5); expect(W.val(q.id(-1, 1, 5))).toBe(0)
    const s = await ex('ex_screen'); s.k.go(0.8); expect(s.val(1, 2, 0)).toBeGreaterThan(20)
  })
  it('the railcar runs straight on, or onto the other track', async () => {
    tried.add('ex_rail'); for (const on of [false, true]) { const g = await garage('ex_rail', { before: field(-60) }); if (on) g.lever(-2, 0, -4, true); g.k.go(1); const [x, , z] = g.r.P; g.drive(); g.ctl({ gas: 0.5 }); g.k.go(on ? 5 : 3.5); expect(g.r.P[2]).toBeLessThan(z - 3); if (on) expect(Math.abs(g.r.P[0] - x)).toBeGreaterThan(1.5); else expect(Math.abs(g.r.P[0] - x)).toBeLessThan(0.3) }
  })
})
describe('the examples of the handbook work: weapons', () => {
  it('the cannon goes where its gunner looks, and hits', async () => {
    const q = await ex('ex_breech'), wall = [[-6, 0], [6, 9]], A = q.k.works.arms!, seat = q.real(2, 2, 2); q.k.load(...far(q.real(0, 0, -40)), 2); q.k.build((put) => { for (let x = wall[0][0]; x <= wall[1][0]; x++) for (let y = wall[0][1]; y <= wall[1][1]; y++) put(...q.real(x, y, -40), q.B.brick) }); q.k.go(3); expect(q.k.works.signals!.vals.get(q.id(0, 3, 1) + 0.625)).toBe(100)
    q.stand(2, 2, 2); q.k.fleet.sit(q.k.who, ...seat); q.k.go(0.3); const p = q.k.who, look = () => { const o: [number, number, number] = [p.x, p.y + 1.2, p.z], to = q.real(3, 5, -40), d = [to[0] - o[0], to[1] - o[1], to[2] - o[2]] as [number, number, number], l = Math.hypot(...d); A.aim(p, { o, d: d.map((v) => v / l), n: l }) }
    for (let i = 0; i < 25; i++) { look(); q.k.go(0.1) } A.press(p.pid, 1 << KEY('fire')); q.k.go(0.2); A.press(p.pid, 0); q.k.go(2.5)
    const gone: [number, number][] = []; for (let x = -6; x <= 6; x++) for (let y = 0; y <= 9; y++) if (!q.get(x, y, -40)) gone.push([x, y]); expect(gone.length).toBeGreaterThan(5); const mid = gone.reduce((a, g) => [a[0] + g[0] / gone.length, a[1] + g[1] / gone.length], [0, 0]); expect(Math.hypot(mid[0] - 3, mid[1] - 5)).toBeLessThan(1.6)
  })
  it('a lever sets off the charge, and somebody the mine', async () => {
    const q = await ex('ex_shell'); q.k.go(1); expect(q.key(0, 0, 0)).toBe('shell'); q.lever(0, 0, 9, true); q.k.go(0.5); expect([q.key(0, 0, 0), q.key(0, 0, -1), q.key(0, 0, -10)]).toEqual(['air', 'air', 'shell'])
    q.stand(0, 0, -8); q.k.go(1.5); expect(q.key(0, 0, -10)).toBe('air')
  })
  it('rockets fly from the rack into the planks', async () => {
    const q = await ex('ex_hardpoint'), n = () => [0, 1].map((x) => items(q, x, 2, 0).filter(Boolean).length); q.k.go(0.5); expect(n()).toEqual([4, 4]); q.press(-1, 1, 5); q.k.go(0.3); expect(n()).toEqual([3, 3]); q.k.go(2); let gone = 0; for (let x = -3; x <= 4; x++) for (let y = 0; y <= 5; y++) if (q.key(x, y, -24) === 'air') gone++; expect(gone).toBeGreaterThan(4)
    q.lever(2, 1, 5, true); q.k.go(4); expect(n()).toEqual([0, 0])
  })
  it('the range has a gun of each kind, and rounds for all of them', async () => {
    const q = await ex('ex_guns'), l = items(q, -4, 0, 1).filter(Boolean).map((e) => readGun(e![0])!), r = items(q, 4, 0, 1).filter(Boolean).map((e) => e![0]); expect(l.length).toBe(GUNS.length); expect(l.every(Boolean)).toBe(true); for (const g of l) expect(r.some((i) => (g.act === 't' ? fitsTube(g, readShell(i) ?? ({} as never)) : readAmmo(i)?.cal === calOf(g)))).toBe(true); expect(q.key(0, 2, -20)).toBe('wool_yellow')
  })
  it('the gun on the wall turns with its gunner and fires on a click, and on the button', async () => {
    const q = await ex('ex_gun_mount'), A = q.k.works.arms!, m = q.id(0, 2, 0), shots = () => q.k.s.log.filter((e: any) => e.t === 'shot').length; q.k.go(6); expect(shots()).toBe(0); q.press(-1, 1, 0); q.k.go(0.5); expect(shots()).toBeGreaterThan(0)
    q.stand(0, 2, 2); q.k.fleet.sit(q.k.who, ...q.real(0, 2, 2)); q.k.go(1); const n = shots(), p = q.k.who; for (let i = 0; i < 12; i++) { A.aim(p, { o: [p.x, p.y + 1.2, p.z], d: [0.5, 0, -0.866], n: 0 }); q.k.go(0.1) } expect(Math.abs(q.k.works.signals!.vals.get(m + 0.25)! - 30)).toBeLessThan(4); A.press(p.pid, 1 << KEY('fire')); q.k.go(1); A.press(p.pid, 0); expect(shots() - n).toBeGreaterThan(5)
  })
  it('the watchman finds a zombie and shoots it', async () => {
    const q = await ex('ex_targeting'), z = q.real(0, 0, -14), m: any = { id: 1, kind: 'zombie', def: { gait: 'walk', mood: 'hostile', hp: 20 }, x: z[0] + 0.5, y: z[1], z: z[2] + 0.5, vx: 0, vz: 0, w: 0.6, h: 1.9, hp: 20, hurtT: 0, angry: 0, foe: null, tame: false }; q.k.s.sim.mobs.strike = (o: any, n: number) => { o.hp -= n; return true }
    q.k.go(6); expect(q.k.s.log.filter((e: any) => e.t === 'shot').length).toBe(0); q.k.s.sim.mobs.list.set(1, m); q.k.go(4); expect(m.hp).toBeLessThanOrEqual(0)
  })
  it('one centrifuge spins yellowcake into reactor uranium, and a neighbor helps', async () => {
    const q = await ex('ex_centrifuge'); q.k.go(20.5); expect(count(q, [0, 0, -1], 'reactor_uranium')).toBe(1); expect(q.key(0, 0, 0)).toBe('centrifuge')
  })
  it('the reactor makes plutonium and stops itself when it gets too hot', { timeout: 30000 }, async () => {
    const q = await ex('ex_reactor'), heat = () => q.k.meta.get(q.id(0, 0, 0))?.fire ?? 0; q.k.go(45); expect(heat()).toBeGreaterThan(40); expect(heat()).toBeLessThan(50); expect(Math.abs(q.k.works.power.turn(q.id(3, 0, 0)))).toBeGreaterThan(0.3); q.k.go(80); expect(count(q, [0, 0, -1], 'plutonium')).toBeGreaterThan(0)
  })
  it('a reactor that has nothing to cool it warns, then melts and leaves dust, but only where bombs are on', { timeout: 30000 }, async () => {
    for (const rule of ['on', 'effects']) {
      const k = await kit(), r = posKey(0, 65, 0), all = (what: string) => k.s.log.filter((m: any) => m.t === 'nuke' && m.do === what); k.s.game.rules = { mode: 'survival', nukes: rule }; k.s.players.set(1, { pid: 1, x: 9, y: 65, z: 0, name: 'Ann' } as any)
      k.build((p) => { for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) p(x, 64, z, k.B.stone); p(0, 65, 0, k.B.reactor) }); k.setMeta([[r, { items: [['reactor_uranium', 40], null, null, null, null, null] }]]); k.go(60); expect(k.meta.get(r)!.fire).toBeGreaterThan(45); expect(k.key(0, 65, 0)).toBe('reactor')
      k.go(70); if (rule === 'on') { expect(all('melt').length).toBe(1); expect(k.key(0, 65, 0)).not.toBe('reactor'); expect(k.s.dust.length).toBe(1) } else { expect(all('melt').length).toBe(0); expect(k.key(0, 65, 0)).toBe('reactor'); expect(k.s.dust.length).toBe(0) }
    }
  })
  it('the radar sees a nuclear bomb that falls', async () => {
    const q = await place('ex_radar', { before: field(-60) }), W = q.k.works, r = q.id(0, 8, 0), at = q.real(0, 60, -50); q.k.s.game.rules.nukes = 'on'; q.k.s.save = async () => {}; q.k.go(1.5); expect(W.scopes.live(r)?.l).toEqual([]); q.k.load(...far(at), 2)
    W.nukes!.launch('nuke:f.g.p', at, [0, 0, 0], { armed: true, by: 'Ben' }); q.k.go(2); expect(W.scopes.live(r)!.l.map((e: any) => e.kind)).toEqual([4])
    for (const by of ['d', 'h'] as const) expect(W.arms!.quarries(by, null, q.real(0, 9, 0)).map((e: any) => e.q.id[0])).toEqual(['n'])
  })
  it('the bench for bombs has what one takes, and a bomb that nobody armed does nothing', async () => {
    const q = await ex('ex_bomb_bench'); for (const [id, n] of NUKE_COST.t) expect(count(q, [-1, 0, 0], id), id).toBeGreaterThanOrEqual(n)
    const b = await ex('ex_nuke'), N = b.k.works.nukes!, k = b.id(0, 0, 0); b.k.s.game.rules.nukes = 'on'; b.k.s.save = async () => {}; N.start(k, 'Test'); b.k.go(1); expect(b.key(0, 0, 0)).toBe('nuke'); expect(N.at(k)!.n).toEqual({ kind: 't', mode: 't', at: 120, chute: false })
    N.arm(k, 'Test'); N.start(k, 'Test'); b.k.go(2); expect(b.k.s.log.some((m: any) => m.t === 'nuke' && m.do === 'armed')).toBe(true); N.safe(k, 'Test'); b.k.go(1); expect(N.at(k)!.armed).toBe(''); expect(b.key(0, 0, 0)).toBe('nuke')
  })
  it('the bench stands ready', async () => { const q = await ex('ex_weapon_bench'); expect(q.key(0, 0, 0)).toBe('weapon_bench'); expect(count(q, [-1, 0, 0], 'blast_powder')).toBe(64) })
})
describe('the examples of the handbook work: by themselves', () => {
  it('the belt carries everything over the bridge until its lever stops it', async () => {
    const q = await ex('ex_belt'); q.k.go(16); const n = items(q, 4, 0, 3).reduce((a, e) => a + (e?.[1] ?? 0), 0); expect(n).toBeGreaterThan(20); q.lever(-5, 0, -1, false); q.k.go(0.5); const m = items(q, 4, 0, 3).reduce((a, e) => a + (e?.[1] ?? 0), 0); q.k.go(3); expect(items(q, 4, 0, 3).reduce((a, e) => a + (e?.[1] ?? 0), 0)).toBe(m); q.lever(-5, 0, -1, true); q.k.go(60); expect(items(q, 4, 0, 3).reduce((a, e) => a + (e?.[1] ?? 0), 0)).toBe(84); expect(q.k.s.drops.size).toBe(0)
  })
  it('the chutes sort', async () => { const q = await ex('ex_chute'); q.k.go(70); for (const [x, id, n] of [[-2, 'iron_ingot', 32], [0, 'gold_ingot', 16], [2, 'coal', 32]] as const) { expect(count(q, [x, 0, 0], id)).toBe(n); expect(items(q, x, 0, 0).filter((e) => e && e[0] !== id)).toEqual([]) } expect(count(q, [5, 2, 0], 'apple')).toBe(9); expect(count(q, [5, 2, 0], 'bone')).toBe(7) })
  it('three arms use three tools', async () => { const q = await ex('ex_arm'); q.k.go(45); expect(count(q, [-8, 0, 1], 'wheat')).toBeGreaterThan(20); expect(items(q, 2, 0, 1).slice(0, 2).map((e) => e?.[0])).toEqual(['raw_iron', 'coal']); expect(items(q, 9, 0, 2).some((e) => e)).toBe(true) })
  it('the keeper keeps the field awake', async () => { const q = await ex('ex_keeper'); q.k.go(1.5); expect(q.k.works.keepers.list.length).toBe(1); expect(q.get(0, 1, 0) & 63).toBe(1); q.lever(0, 0, -2, false); q.k.go(1.5); expect(q.k.works.keepers.list.length).toBe(0); expect(q.get(0, 1, 0) & 63).toBe(0) })
})
describe('the examples of the handbook work: short runways', () => {
  it('the track waits for its lever', async () => {
    const q = await ex('ex_catapult'), lever = q.k.meta.get(q.id(3, 0, 2)); expect(lever?.links?.length).toBe(1); expect(q.key(0, -1, -26)).toBe('catapult'); q.k.go(0.3); expect(q.k.works.val(q.id(0, -1, 2))).toBe(0); q.lever(3, 0, 2, true); q.k.go(0.4); expect(q.k.works.val(q.id(0, -1, 2))).toBe(100)
  })
  it('the cables lie from side to side', async () => { const q = await ex('ex_arrester'); for (const z of [-4, 0, 4]) for (const x of [-5, 0, 5]) expect(q.key(x, -1, z)).toBe('arrester') })
})
it('nothing in a chest is unknown, and what holds things opens', () => { for (const a of ASSETS) if (['Examples', 'Contraptions', 'Working vehicles', 'Weapons'].includes(a.group)) { const c = a.make(0); for (const [q, n] of c.meta ?? []) if (n.items) { const key = defOf(c.data[q]).key; expect(BOXES.has(key), `${a.id}: things in a ${key}`).toBe(true); for (const i of n.items) if (i) expect(itemInfo(i[0]), `${a.id}: ${i[0]}`).toBeTruthy() } } })
it('each example was tried', () => expect(EXAMPLES.map((e) => e.id).filter((e) => !tried.has(e!))).toEqual([]))

import { KEYS } from '../../src/works/signals'
const far = (p: number[]): [number, number] => [p[0], p[2]]
const KEY = (k: string) => KEYS.indexOf(k as (typeof KEYS)[number])
async function garageLike(id: string) { return { q: await ex(id) } }
void posKey
it('everything can be drawn in all ten variations', { timeout: 30000 }, () => { for (const a of ASSETS) if (['Contraptions', 'Working vehicles', 'Weapons'].includes(a.group)) for (let i = 0; i < 10; i++) expect(() => a.make(i), `${a.id} ${i}`).not.toThrow() })
it('every screen can be seen from in front', () => { for (const a of ASSETS) if (['Examples', 'Contraptions', 'Working vehicles', 'Weapons'].includes(a.group)) { const c = a.make(0), [X, Y, Z] = c.size, at = (x: number, y: number, z: number) => (x < 0 || y < 0 || z < 0 || x >= X || y >= Y || z >= Z ? 0 : c.data[(y * Z + z) * X + x]); c.data.forEach((s, q) => { if (!s || s === 0xffff || defOf(s).key !== 'screen') return; const x = q % X, z = Math.floor(q / X) % Z, y = Math.floor(q / (X * Z)), f = DIR6[ROT_DIR[s & 3]], t = at(x + f[0], y + f[1], z + f[2]), w = [x, y, z].map((v, i) => v + (c.from?.[i] ?? 0)); expect(t && t !== 0xffff && ['cube', 'pane'].includes(defOf(t).shape) ? defOf(t).key : 'free', `${a.id}: before the screen at ${w}`).toBe('free') }) } })
