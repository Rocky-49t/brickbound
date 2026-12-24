import { describe, expect, test } from 'vitest'
import { appendFileSync } from 'node:fs'
import { B, S } from '../../src/content/blocks'
import { posKey } from '../../src/engine/world'
import { len, spin, sub, type V3 } from '../../src/motion/math'
import type { Rig } from '../../src/motion/rigs'
import { field, garage, lake } from './garage'
import { REST } from '../../src/motion/drive'
import { board, place } from './presetkit'
import { shop } from './rigkit'

const log = (...a: unknown[]) => { if (process.env.OUT) appendFileSync(process.env.OUT, a.join(' ') + '\n') }
type G = Awaited<ReturnType<typeof garage>>
/** A small vehicle from the library with more on it. Places are those of the drawing. */
async function fit(id: string, extra: (put: (x: number, y: number, z: number, s: number) => void) => void, o: NonNullable<Parameters<typeof garage>[1]> = {}, up = 1) {
  const q = await place(id, { now: true, ...o }), k = q.k; k.build((p) => extra((x, y, z, s) => p(...q.real(x, y + up, z), s)))
  const c = q.clip; let h: V3 | null = null; const at = q.real(...(c.from as V3)); for (let y = 0; y < c.size[1]; y++) for (let z = 0; z < c.size[2]; z++) for (let x = 0; x < c.size[0]; x++) if (k.key(at[0] + x, at[1] + y, at[2] + z) === 'helm') h = [at[0] + x, at[1] + y, at[2] + z]
  const r = k.fleet.launch(k.who, h!, 'Test'); if (!r) throw new Error(k.s.said.at(-1)); k.go(0.2)
  const find = (key: string, of: Rig = r) => { const v = k.rigs.of(of), l: number[] = []; for (let i = 0; i < v.n; i++) if (k.key(...(v.pos(i) as V3)) === key) l.push(posKey(...(v.pos(i) as V3))); return l }
  return { q, k, r, find, A: k.works.arms! }
}
const lift = (r: Rig, y: number, v: V3, k: G['k']) => { r.P[1] += y; r.v = [...v]; const h = k.phys.held.get(r.id); if (h) k.phys.throw(h) }
const booms = (k: G['k']) => k.s.log.filter((m: any) => m.t === 'boom').map((m: any): V3 => [m.x, m.y, m.z])

describe('weapons on vehicles', () => {
  test('a blast takes blocks off a car and pushes it', async () => {
    const { k, r, A } = await fit('ex_car', () => {}); k.go(1); const n = k.rigs.of(r).n, m = k.rigs.of(r).mass, p = r.middle(); A.harm.blast(p[0] + 2.2, p[1], p[2] - 2, 2.2, { breaks: true }); const v = len(r.v); k.go(1)
    log('car', n, '->', k.rigs.of(r).n, m | 0, '->', k.rigs.of(r).mass | 0, 'v', v.toFixed(2)); expect(k.rigs.of(r).n).toBeLessThan(n); expect(k.rigs.of(r).n).toBeGreaterThan(n * 0.3); expect(v).toBeGreaterThan(0.3); expect(v).toBeLessThan(14)
  })
  test('a wing that is shot through at its root falls off', async () => {
    const { k, r, A } = await fit('ex_plane', () => {}, { before: field(-60) }); lift(r, 30, [0, 0, -20], k); const n = k.rigs.of(r).n
    // Cuts the wing next to the body.
    const v = k.rigs.of(r), l: [V3, number][] = []; const xs = [...new Set(find2(k, r, 'wing').map((p) => p[0]))].sort((a, b) => a - b), cut = xs[(xs.length >> 1) + 2]; for (let i = 0; i < v.n; i++) { const p = v.pos(i) as V3; if (p[0] === cut && k.key(...p) === 'wing') l.push([[...p], k.w.get(...p)]) }
    A.harm.tear(l); k.go(0.4); const w = [...k.rigs].filter((e) => e.kind === 'wreck'); log('wing', n, '->', k.rigs.of(r).n, 'wrecks', w.map((e) => k.rigs.of(e).n), 'roll', spin(r.O, [1, 0, 0])[1].toFixed(2)); expect(w.length).toBe(1); k.go(1); expect(Math.abs(spin(r.O, [1, 0, 0])[1])).toBeGreaterThan(0.15)
  })
  test('recoil pushes a car back', async () => {
    const { k, r, A, find } = await fit('ex_car', (p) => { for (let i = 0; i < 4; i++) for (const [a, b] of [[-1, 0], [1, 0], [0, 1], [0, -1]]) p(a, 3 + b, 3 - i, B.steel); p(0, 3, 3, S('breech', 5)) }); k.go(1)
    const b = A.tube(find('breech')[0]); if (!('main' in b)) throw new Error(b.why); const was = [...r.v]; A.shoot(b, null); const v = sub(r.v, was as V3); log('kick', v.map((q) => q.toFixed(2)), 'mass', k.rigs.of(r).mass | 0); expect(v[2]).toBeGreaterThan(0.5); expect(v[2]).toBeLessThan(6); k.go(1); expect(k.s.log.some((m: any) => m.t === 'spent')).toBe(true)
  })
  test('bombs fall from a wing without hitting the plane', async () => {
    const { k, r, A, find } = await fit('ex_plane', (p) => { p(-4, 0, 4, S('hardpoint', 3)); p(4, 0, 4, S('hardpoint', 3)) }, { before: field(-260) }, 2), h = find('hardpoint'); expect(h.length).toBe(2)
    for (const q of h) k.setMeta([[q, { items: [['shell:mb.i.n.n', 1], ['shell:mb.i.n.n', 1], null, null] }]]); lift(r, 60, [0, 0, -30], k); const n = k.rigs.of(r).n, from = r.middle(); A.release(h[0], 0, k.who); A.release(h[1], 0, k.who); expect(A.rounds.list.size).toBe(2); k.go(4)
    const l = booms(k); log('bombs', l.map((p: V3) => p.map((q) => q.toFixed(0))), 'from', from.map((q) => q.toFixed(0)), n, k.rigs.of(r).n); expect(l.length).toBe(2); expect(l[0][1]).toBeLessThan(67); expect(k.meta.get(h[0])!.items![1]).toBeTruthy()
  })
  test('a heat seeker finds an engine, and flares lead it away', async () => {
    let hit = 0, fooled = 0
    for (const flares of [false, true]) for (let i = 0; i < 3; i++) {
      const { k, r, A, q: Q } = await fit('ex_plane', () => {}, { before: field(-460) }); board(Q, r); Object.assign(k.s.ctl, REST, { driver: true, power: 1 }); k.go(1); lift(r, 60, [0, 0, -28], k); k.go(0.4)
      const whole = k.rigs.of(r).n; const p = r.middle(), heat = A.heat(r); if (!i) log('heat', heat); expect(heat).toBeGreaterThan(0.3); const from: V3 = [p[0] + 10, p[1] - 5, p[2] + 70], way = sub(p, from), q = A.quarries('h', null, from); expect(q.length).toBe(1)
      A.rounds.launch('shell:lb.n.r.h', from, [0, 0, -20], { nose: way, prey: q[0].q }); let near = 99; k.go(6, (t) => { const m = [...A.rounds.list.values()].find((e) => e.d.guide === 'h'); if (m) near = Math.min(near, len(sub(m.p, r.middle()))); if (flares && t < 1.2 && Math.round(t * 60) % 12 === 0) A.rounds.goOff({ size: 0, fill: 'g', fuse: 't', at: 1, drive: 'n', guide: 'n' }, r.middle(), '', [r.v[0] + (Math.random() - 0.5) * 6, r.v[1] + 4, r.v[2] + 8]) })
      if (k.rigs.of(r).n < whole) hit++; else if (flares) fooled++; log(flares ? 'flares' : 'plain', 'nearest', near.toFixed(1), 'blocks', k.rigs.of(r).n, 'glows', A.rounds.glows.length)
    }
    expect(hit).toBeGreaterThanOrEqual(3); expect(fooled).toBeGreaterThanOrEqual(1)
  })
  test('torpedoes and depth charges', async () => {
    const { k, r, A } = await fit('ex_boat', () => {}, { before: lake(-170) }); k.go(1.5); const p = r.middle(), n = k.rigs.of(r).n
    A.rounds.launch('shell:mb.i.p.n', [p[0], 65, p[2] - 60], [0, 0, 6], { nose: [0, 0, 1] }); let low = 99; k.go(6, () => { for (const m of A.rounds.list.values()) if (m.wet) low = Math.min(low, m.p[1]) }); log('torpedo at', low.toFixed(2), booms(k)[0]?.map((q: number) => q.toFixed(1)), 'boat', p.map((q) => q.toFixed(1)), n, '->', k.rigs.of(r).n); expect(booms(k).length).toBe(1); expect(k.rigs.of(r).n).toBeLessThan(n); expect(low).toBeGreaterThan(61)
    k.s.log.length = 0; A.rounds.launch('shell:mb.a8.n.n', [20, 70, -100], [0, 0, 0]); k.go(6); log('depth', booms(k)[0]); expect(booms(k)[0][1]).toBeLessThan(56.5); expect(booms(k)[0][1]).toBeGreaterThan(54)
  })
  test('mines wait for something to come', async () => {
    const k = await shop(); k.load(0, 0, 4); const A = () => k.works.arms!; k.go(0.1); k.build((p) => p(10, 64, 0, B.shell | 2)); k.setMeta([[posKey(10, 64, 0), { shell: 'shell:mb.n.n.n' }]]); k.go(6); expect(k.key(10, 64, 0)).toBe('shell')
    k.s.sim.mobs.list.set(1, { x: 12.5, y: 64, z: 0.5, w: 0.6, h: 1.8, def: { gait: 'walk', mood: 'hostile' }, hp: 20 }); k.go(0.5); expect(booms(k).length).toBe(1); expect(k.key(10, 64, 0)).not.toBe('shell')
    // Thrown ones settle down as blocks.
    k.s.sim.mobs.list.clear(); A().rounds.launch('shell:ls.i.n.n', [-10, 80, 0], [0, 0, 0]); A().rounds.launch('shell:lb.n.n.n', [-10, 70, 10], [2, 0, 0]); k.go(5); expect([...k.meta.values()].filter((m) => m.shell).length).toBe(1)
  })
  test('powder behind a stone in a hole', async () => {
    const k = await shop(); k.load(40, 0, 4); k.go(0.1); k.build((p) => { for (let x = 0; x < 7; x++) for (let y = 64; y < 67; y++) for (let z = -1; z < 2; z++) if (x === 0 || y !== 65 || z) p(x, y, z, B.stone_brick); p(2, 65, 0, B.stone) })
    k.works.arms!.harm.blast(1.5, 65.5, 0.5, 4, { breaks: true }); let far = 0; k.go(5, () => { for (const r of k.works.arms!.rounds.list.values()) far = Math.max(far, r.p[0]) }); log('stone', far.toFixed(1), k.s.log.filter((m: any) => m.t === 'spill')); expect(far).toBeGreaterThan(12)
  })
})
function find2(k: G['k'], r: Rig, key: string): V3[] { const v = k.rigs.of(r), l: V3[] = []; for (let i = 0; i < v.n; i++) if (k.key(...(v.pos(i) as V3)) === key) l.push([...(v.pos(i) as V3)]); return l }
