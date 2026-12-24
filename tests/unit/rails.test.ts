import { describe, expect, it } from 'vitest'
import { B, S, stateOf } from '../../src/content/blocks'
import { BatchBuilder, type World } from '../../src/engine/world'
import { len, spin, sub, type V3 } from '../../src/motion/math'
import { follow, lay, pace, rails } from '../../src/motion/rails'
import type { Tie } from '../../src/motion/ties'
import { land } from './land'
import { kit } from './rigkit'

const Y = 64
const put = (w: World, l: [number, number, number, number][]) => { const b = new BatchBuilder(w); for (const c of l) b.set(...c); w.apply(b.build(w)); rails.rev++ }
const O = 100
const v = (w: World, x: number, y: number, z: number) => { const s = w.get(x + O, y, z + O); return s >> 6 === B.rail >> 6 ? s & 63 : -1 }

describe('laying rails', () => {
  it('bends and climbs towards the rails around it', () => {
    const w = land(), rail = (x: number, y: number, z: number, look = 5) => { put(w, [[x + O, y - 1, z + O, B.stone]]); put(w, lay(w, x + O, y, z + O, look)) }
    rail(0, 70, 0); rail(0, 70, -1); expect([v(w, 0, 70, 0), v(w, 0, 70, -1)]).toEqual([0, 0])
    rail(1, 70, -1, 0); expect(v(w, 0, 70, -1)).toBe(2); expect(v(w, 1, 70, -1)).toBe(1) // from the south to the east
    rail(2, 71, -1, 0); expect(v(w, 1, 70, -1)).toBe(9); expect(v(w, 2, 71, -1)).toBe(1) // up to the east
    rail(3, 71, -1, 0); rail(4, 70, -1, 0); expect(v(w, 4, 70, -1)).toBe(7); expect(v(w, 3, 71, -1)).toBe(1) // down again
    rail(0, 70, -2); expect(v(w, 0, 70, -1)).toBe(2); expect(v(w, 0, 70, -2)).toBe(0)
  })
})
/** A ring of rails with rounded corners. */
const ring = (w: World, a: number, b: number) => { const l: [number, number, number, number][] = []; for (let x = -a; x <= a; x++) for (let z = -b; z <= b; z++) if (Math.abs(x) === a || Math.abs(z) === b) l.push([x, Y, z, Math.abs(x) === a && Math.abs(z) === b ? stateOf(B.rail >> 6, 2 + (x < 0 ? (z < 0 ? 0 : 3) : z < 0 ? 1 : 2)) : stateOf(B.rail >> 6, Math.abs(z) === b ? 1 : 0)]); return l }

describe('the line a truck follows', () => {
  it('leads around corners, and warns of them', () => {
    const w = land(); put(w, ring(w, 12, 12).map(([x, y, z, s]) => [x + O, y, z + O, s])); let at: V3 = [O - 11.5, Y + 0.56, O], line = null as any, way = 0, seen = 0
    const s0 = follow(w, at, null)!; expect(s0).toBeTruthy(); let t = s0.t, slow = 99
    for (let i = 0; i < 1100; i++) { const s = follow(w, at, line)!; expect(s).toBeTruthy(); line = s.line; const g = t[0] * s.t[0] + t[1] * s.t[1] + t[2] * s.t[2] < 0 ? -1 : 1; t = [s.t[0] * g, s.t[1] * g, s.t[2] * g]; slow = Math.min(slow, pace(s.line, g as 1 | -1)); at = [s.p[0] + t[0] * 0.1, s.p[1] + 0.5, s.p[2] + t[2] * 0.1]; way += 0.1; if (way > 80 && Math.hypot(at[0] - O + 11.5, at[2] - O) < 1) { seen = way; break } }
    expect(seen).toBeGreaterThan(82); expect(seen).toBeLessThan(96); expect(slow).toBeGreaterThan(3); expect(slow).toBeLessThan(9)
  })
  it('follows a switch the way it is set', () => {
    const w = land(), R = B.rail >> 6; put(w, [...Array.from({ length: 20 }, (_, i) => [O, Y, O - i, stateOf(R, 0)] as [number, number, number, number]), ...Array.from({ length: 9 }, (_, i) => [O + 1 + i, Y, O - 5, stateOf(R, 1)] as [number, number, number, number]), [O, Y, O - 5, S('rail_switch', 0)]])
    const go = () => { let at: V3 = [O + 0.5, Y + 0.56, O], line = null as any; for (let i = 0; i < 100; i++) { const s = follow(w, at, line)!; line = s.line; const g = i < 20 ? Math.sign(-s.t[2]) : Math.sign(-s.t[2] * 0.5 + s.t[0]) || 1; at = [s.p[0] + s.t[0] * 0.1 * g, s.p[1] + 0.5, s.p[2] + s.t[2] * 0.1 * g] } return [at[0] - O, 0, at[2] - O] }
    expect(go()[0]).toBeCloseTo(0.5, 1); put(w, [[O, Y, O - 5, S('rail_switch', 4)]]); const q = go(); expect(q[2]).toBeCloseTo(-4.5, 1); expect(q[0]).toBeGreaterThan(3)
  })
})
type K = Awaited<ReturnType<typeof kit>>
const engine = (k: K, x: number, z: number) => { k.build((p) => { k.box(p, x - 1, Y + 2, z - 3, x + 1, Y + 2, z + 3, B.steel); p(x, Y + 1, z - 2, B.rail_truck); p(x, Y + 1, z + 2, B.rail_truck); p(x, Y + 3, z + 1, B.combustion_engine); p(x + 1, Y + 3, z + 1, B.combustion_engine); p(x, Y + 3, z - 1, S('helm', 2)); p(x, Y + 3, z, S('seat', 2)); p(x, Y + 2, z + 4, S('coupling', 4)) }); return k.launch(x, Y + 3, z - 1) }
const wagon = (k: K, x: number, z: number) => { k.build((p) => { k.box(p, x - 1, Y + 2, z - 3, x + 1, Y + 2, z + 3, B.oak_planks); p(x, Y + 1, z - 2, B.rail_truck); p(x, Y + 1, z + 2, B.rail_truck); p(x, Y + 3, z, S('helm', 2)); p(x, Y + 2, z - 4, S('coupling', 5)); p(x, Y + 2, z + 4, S('coupling', 4)) }); return k.launch(x, Y + 3, z) }
describe('trains', () => {
  it('go around a ring with their wagons, slow down for the bends and stay on the rails', async () => {
    const k = await kit(); k.build((p) => { for (const c of ring(k.w, 20, 24)) p(...c) }); k.go(0.1); const a = engine(k, -20, -8), b = wagon(k, -20, 1), c = wagon(k, -20, 10); k.go(1.5)
    expect(k.s.ties.list).toHaveLength(2); for (const r of [a, b, c]) for (const w of k.works.drive(r).wheels) expect(w.on).toBe(true)
    const q = k.rigs.of(a), i = q.list('seat')[0]; Object.assign(k.who, { x: a.P[0], y: a.P[1], z: a.P[2], flags: 0 }); k.fleet.sit(k.who, ...q.pos(i)); k.s.ctl = { gas: 1, steer: 0, up: 0, brake: 0, roll: 0, aim: null, driver: true }
    let top = 0, off = 0, tilt = 1, near = 99; const seen = new Set<number>(); k.go(28, (t) => { top = Math.max(top, len(a.v)); if (t > 18) near = Math.min(near, Math.max(...k.s.ties.list.map((t: Tie) => len(sub(t.ra!.real(...t.pa), t.rb!.real(...t.pb)))))); for (const r of [a, b, c]) { tilt = Math.min(tilt, spin(r.O, [0, 1, 0])[1]); for (const w of k.works.drive(r).wheels) if (!w.on) off++ } seen.add((a.P[0] > 5 ? 1 : a.P[0] < -5 ? 2 : 0) + (a.P[2] > 5 ? 3 : a.P[2] < -5 ? 6 : 0)) })
    expect(off).toBe(0); expect(tilt).toBeGreaterThan(0.94); expect(top).toBeGreaterThan(7.5); expect(seen.size).toBeGreaterThan(6); expect(near).toBeLessThan(0.5) // on a straight, where the ends of two wagons meet
  }, 20000)
  it('climb a slope, and stop where the rails end', async () => {
    const k = await kit(), R = B.rail >> 6; k.build((p) => { for (let i = 0; i < 40; i++) { const h = Math.max(0, Math.min(4, i - 12)); for (let q = 0; q < h; q++) p(0, Y + q, -i, B.stone); p(0, Y + h, -i, stateOf(R, i >= 12 && i < 16 ? 8 : 0)) } }); k.go(0.1); const a = engine(k, 0, -4); k.go(1)
    const q = k.rigs.of(a), i = q.list('seat')[0]; Object.assign(k.who, { x: a.P[0], y: a.P[1], z: a.P[2], flags: 0 }); k.fleet.sit(k.who, ...q.pos(i)); k.s.ctl = { gas: 1, steer: 0, up: 0, brake: 0, roll: 0, aim: null, driver: true }; const y0 = a.P[1]
    k.go(9); expect(a.P[1] - y0).toBeGreaterThan(3.8); expect(a.P[1] - y0).toBeLessThan(4.3); expect(len(a.v)).toBeLessThan(1); expect(a.P[2]).toBeLessThan(-30); for (const w of k.works.drive(a).wheels) expect(w.on).toBe(true)
  })
})

