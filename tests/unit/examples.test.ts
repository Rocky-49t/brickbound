import { describe, expect, it } from 'vitest'
import { posKey } from '../../src/engine/world'
import type { Slots } from '../../src/net/codec'
import { EXAMPLES } from '../../src/game/editor/examples'
import { field, garage, lake, upright } from './garage'
import { place, type Placed } from './presetkit'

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
  it('the railcar runs straight on, or onto the other track', async () => {
    tried.add('ex_rail'); for (const on of [false, true]) { const g = await garage('ex_rail', { before: field(-60) }); if (on) g.lever(-2, 0, -4, true); g.k.go(1); const [x, , z] = g.r.P; g.drive(); g.ctl({ gas: 0.5 }); g.k.go(on ? 5 : 3.5); expect(g.r.P[2]).toBeLessThan(z - 3); if (on) expect(Math.abs(g.r.P[0] - x)).toBeGreaterThan(1.5); else expect(Math.abs(g.r.P[0] - x)).toBeLessThan(0.3) }
  })
})
it('each example was tried', () => expect(EXAMPLES.map((e) => e.id).filter((e) => !tried.has(e!))).toEqual([]))

import { KEYS } from '../../src/works/signals'
const KEY = (k: string) => KEYS.indexOf(k as (typeof KEYS)[number])
async function garageLike(id: string) { return { q: await ex(id) } }
void posKey
