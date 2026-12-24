import { describe, expect, it } from 'vitest'
import { B, S } from '../../src/content/blocks'
import { Crashes } from '../../src/motion/crash'
import { about } from '../../src/motion/math'
import type { Rig } from '../../src/motion/rigs'
import { field, garage } from './garage'
import { kit } from './rigkit'

type Kit = Awaited<ReturnType<typeof kit>>
/** Lets crashes be felt and answered in one place. */
function hard(k: Kit) {
  const c: Crashes = (k.s.crashes = new Crashes(k.s)), told: number[] = []
  k.s.send = (m: any) => { if (m.t === 'crash') { told.push(m.v); c.hit(k.who, m) } }
  k.phys.onCrash = (h, v, way) => c.felt(h.r, v, way)
  return { c, told, run: (sec: number) => k.run(sec, () => c.update(1 / 60)) }
}
const brick = (k: Kit, stuff: number) => { k.build((p) => { k.box(p, -2, 66, 0, 2, 68, 8, stuff); p(0, 69, 4, S('helm', 2)) }); return k.launch(0, 69, 4) }
const wall = (k: Kit) => k.build((p) => k.box(p, -8, 64, -12, 8, 74, -10, B.stone))
const against = (k: Kit, r: Rig, v: number, h: { run: (n: number) => void }) => { r.v = [0, 0, -v]; h.run(2.5) }

describe('crashes', () => {
  it('a bump breaks nothing', async () => { const k = await kit(), h = hard(k); wall(k); const r = brick(k, B.oak_planks), n = k.rigs.of(r).n; against(k, r, 5, h); expect(k.rigs.of(r).n).toBe(n) })
  it('a hard hit breaks the front, steel less than wood, and never the wall', async () => {
    const lost: number[] = []
    for (const s of [B.oak_planks, B.steel]) {
      const k = await kit(), h = hard(k); wall(k); const r = brick(k, s), n = k.rigs.of(r).n; against(k, r, 24, h); const c = k.rigs.of(r)
      lost.push(n - c.n); expect(Math.max(...h.told)).toBeGreaterThan(12); for (let x = -8; x <= 8; x++) for (let y = 64; y < 74; y++) expect(k.key(x, y, -10)).toBe('stone')
      expect(c.list('helm').length).toBe(1); expect((r.cfg.lost as number[]).length / 4).toBe(n - c.n)
    }
    expect(lost[0]).toBeGreaterThan(5); expect(lost[0]).toBeLessThanOrEqual(24); expect(lost[1]).toBeLessThan(lost[0])
  })
  it('a plane that dives into the ground is a wreck, one that touches down hard is not', async () => {
    const g = await garage('propeller_plane', { before: field(-200) }), { k, r } = g, h = hard(k); g.drive(r); const n = k.rigs.of(r).n, down = (v: number, deg: number, y: number) => { const a = (-deg * Math.PI) / 180; r.P = [r.P[0], y, -20]; r.O = about([1, 0, 0], a); r.v = [0, Math.sin(a) * v, -Math.cos(a) * v]; const o = k.phys.held.get(r.id); if (o) k.phys.throw(o) }
    g.ctl({ gas: 0 }); down(18, 20, 70); k.go(4, () => h.c.update(1 / 60)); expect(k.rigs.of(r).n).toBeGreaterThan(n - 12)
    down(42, 70, 92); k.go(5, () => h.c.update(1 / 60)); expect(k.rigs.of(r).n).toBeLessThan(n * 0.5); expect([...k.rigs].filter((q) => q.kind === 'wreck').length).toBeGreaterThan(1)
  })
  it('does not break anything when the rule is off', async () => { const k = await kit(), h = hard(k); k.s.game.rules.crashdamage = false; wall(k); const r = brick(k, B.oak_planks), n = k.rigs.of(r).n; against(k, r, 24, h); expect(k.rigs.of(r).n).toBe(n); expect(h.told.length).toBeGreaterThan(0) })
  it('a wing that is no longer joined falls off and flies on by itself', async () => {
    const k = await kit(), h = hard(k)
    k.build((p) => { k.box(p, -1, 80, 0, 1, 80, 8, B.oak_planks); k.box(p, 2, 80, 4, 3, 80, 4, B.oak_planks); k.box(p, 4, 80, 3, 9, 80, 5, B.aluminum); p(0, 81, 4, S('helm', 2)) })
    const r = k.launch(0, 81, 4), c = k.rigs.of(r), n = c.n; r.v = [0, 0, -10]
    const i = Array.from({ length: n }, (_, i) => i).find((i) => { const q = r.real(...c.mid(i)); return Math.floor(q[0]) === 3 })!
    h.c.smash(r, c.mid(i), 1.6); const w = [...k.rigs].find((q) => q !== r)!
    expect(w.kind).toBe('wreck'); expect(k.rigs.of(w).n).toBe(18); expect(k.rigs.of(r).n).toBe(n - 19); expect(w.v[2]).toBeCloseTo(-10, 1); expect(w.P[0]).toBeCloseTo(7, 1); expect(w.P[1]).toBeCloseTo(80.5, 1)
    h.run(3); expect(w.P[1]).toBeLessThan(68)
  })
})
