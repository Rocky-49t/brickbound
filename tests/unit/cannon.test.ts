import { describe, expect, test } from 'vitest'
import { appendFileSync } from 'node:fs'
import { B, S } from '../../src/content/blocks'
import { emptyFine, packFine } from '../../src/engine/fine'
import { posKey } from '../../src/engine/world'
import { about, barrelOf, type Barrel, speedOf } from '../../src/weapons/barrel'
import { readShell, shellId, shellName, STARTERS } from '../../src/weapons/design'
import { kit, shop } from './rigkit'
import { worthOf } from '../../src/weapons/worth'

const log = (...a: unknown[]) => { if (process.env.OUT) appendFileSync(process.env.OUT, a.join(' ') + '\n') }
type K = Awaited<ReturnType<typeof kit>>
/** A tube along +x, its breech at (x, y, z). */
const tube = (k: K, x: number, y: number, z: number, n: number, wall: number, wide = 1) => k.build((p) => {
  for (let i = 1; i <= n; i++) for (let a = -1; a <= wide; a++) for (let b = -1; b <= wide; b++) if (a < 0 || b < 0 || a === wide || b === wide) p(x + i, y + a, z + b, wall)
  for (let a = 0; a < wide; a++) for (let b = 0; b < wide; b++) p(x, y + a, z + b, B.breech)
})
const small = (k: K, x: number, y: number, z: number, n: number, wall: number) => {
  k.build((p) => { p(x, y, z, B.breech); for (let i = 1; i <= n; i++) p(x + i, y, z, B.bits) })
  const f = emptyFine(); f.pal.push({ s: wall, l: 0, raw: true }); for (let j = 0; j < 16; j++) for (let l = 0; l < 16; l++) for (let i = 0; i < 16; i++) if (j < 4 || j > 11 || l < 4 || l > 11) f.vox[(j << 8) | (l << 4) | i] = 1
  for (let i = 1; i <= n; i++) k.setMeta([[posKey(x + i, y, z), { bits: packFine(f) }]])
}
const is = (b: ReturnType<typeof barrelOf>) => { if (!('main' in b)) throw new Error(b.why); return b as Barrel }

describe('cannons', () => {
  test('the game sees what a tube is', async () => {
    const k = await kit()
    tube(k, 0, 66, 0, 6, B.steel); const m = is(barrelOf(k.w, 0, 66, 0)); expect([m.size, m.len, m.safe, m.way]).toEqual([1, 6, 6, [1, 0, 0]]); expect(m.mouth).toEqual([7, 66.5, 0.5])
    tube(k, 0, 66, 10, 5, B.oak_planks); expect(is(barrelOf(k.w, 0, 66, 10)).safe).toBe(1)
    tube(k, 0, 66, 20, 9, B.stone, 2); const h = is(barrelOf(k.w, 0, 67, 21)); expect([h.size, h.len, h.safe, h.all.length]).toEqual([2, 9, 3, 4]); expect(h.mouth).toEqual([10, 67, 21])
    small(k, 0, 66, 30, 3, B.steel); const l = is(barrelOf(k.w, 0, 66, 30)); expect([l.size, l.len, l.safe]).toEqual([0, 3, 6])
    k.build((p) => p(3, 67, 0, 0)); expect(is(barrelOf(k.w, 0, 66, 0)).len).toBe(2)
    k.build((p) => p(1, 67, 0, 0)); expect(barrelOf(k.w, 0, 66, 0)).toHaveProperty('why')
  })
  test('designs have names that can be read back', () => { for (const s of STARTERS) { const id = shellId(s); expect(readShell(id)).toEqual(s); log(id, shellName(s)) } expect(readShell('shell:zz')).toBe(null) })
  test('range', async () => {
    const k = await shop(); k.load(200, 0, 14); k.go(0.1)
    for (const [z, wide, n, want] of [[0, 1, 6, 250]] as const) {
      // Raised by 45 degrees nobody can build it, so the shell is sent off by hand.
      const v = speedOf(1, n, 6), a = Math.PI / 4; k.works.arms!.rounds.launch('shell:mb.i.n.n', [0, 66, z + 0.5], [Math.cos(a) * v, Math.sin(a) * v, 0]); void wide
      let far = 0; k.go(12, () => { for (const r of k.works.arms!.rounds.list.values()) far = Math.max(far, r.p[0]) }); log('range', far); expect(Math.abs(far - want)).toBeLessThan(12)
    }
  })
  test('shells break what they hit, solid ones go through', async () => {
    const k = await shop(); k.load(60, 0, 4); tube(k, 0, 66, 0, 6, B.steel)
    k.build((p) => { for (let y = 64; y < 72; y++) for (let z = -6; z <= 6; z++) { p(30, y, z, B.oak_planks); p(34, y, z, B.stone); p(38, y, z, B.steel) } })
    const wall = (x: number) => { let n = 0; for (let y = 64; y < 72; y++) for (let z = -6; z <= 6; z++) if (!k.w.get(x, y, z)) n++; return n }
    k.go(0.2); const A = k.works.arms!, b = is(A.tube(posKey(0, 66, 0))); expect(A.load1(b)).toEqual({ id: 'shell:mb.i.n.n', n: 6 })
    k.meta.set(posKey(0, 66, 0), { items: [['shell:ms.i.n.n', 1], null] }); k.go(0.8)
    expect(A.shoot(b, null)).toBe(true); k.go(2); log('solid', wall(30), wall(34), wall(38), about(b, 6).speed); expect(wall(30)).toBeGreaterThan(0); expect(wall(34)).toBeGreaterThan(0); expect(wall(38)).toBeLessThan(2)
    k.meta.set(posKey(0, 66, 0), { items: [['shell:mb.i.n.n', 1], null] }); const put = (s: number) => k.build((p) => { for (let y = 64; y < 72; y++) for (let z = -6; z <= 6; z++) p(30, y, z, s) })
    // Blasts differ a little from shot to shot, so five of them are compared, each at a new wall.
    const hit = (s: number) => { let n = 0; for (let i = 0; i < 5; i++) { put(0); put(s); A.shoot(b, null); k.go(3); n += wall(30) / 5 } return n }, wood = hit(B.oak_planks), stone = hit(B.stone), steel = hit(B.steel); log('blast', wood, stone, steel); expect(wood).toBeGreaterThan(stone); expect(stone).toBeGreaterThan(5); expect(steel).toBeLessThan(3)
    const cracks = [...k.meta].filter((e) => e[1].hurt).length; log('cracks', cracks); expect(cracks).toBeGreaterThan(5)
    const c = [...k.meta].find((e) => e[1].hurt)![0]; expect(A.harm.mend(c)).toBeGreaterThan(0); k.go(0.3); expect(k.meta.get(c)?.hurt).toBeUndefined()
  })
  test('a new block in the place of a cracked one is whole', async () => {
    const k = await shop(); k.load(60, 0, 4); k.go(0.1); const H = k.works.arms!.harm, at = posKey(5, 70, 5), put = (s: number) => k.build((p) => p(5, 70, 5, s)), crack = (s: number) => { put(0); put(s); expect(H.strike([5, 70, 5], s, worthOf(s).armor + worthOf(s).hp * 0.6)).toBe(false); expect(H.part(at)).toBeCloseTo(0.6) }
    crack(B.stone); put(B.stone); expect(H.part(at)).toBeCloseTo(0.6); put(0); put(B.stone); expect(H.part(at)).toBe(0); crack(B.stone); put(B.oak_planks); expect(H.part(at)).toBe(0)
  })
  test('too much powder bursts a wooden tube, a signal fires a steel one', async () => {
    const k = await shop(); k.load(60, 0, 4); tube(k, 0, 66, 0, 5, B.oak_planks); tube(k, 0, 66, 20, 5, B.steel); k.setMeta([[posKey(0, 66, 0), { cfg: { n: 2 } }]]); k.go(0.3)
    const A = k.works.arms!; A.shoot(is(A.tube(posKey(0, 66, 0))), null); k.go(0.5); expect(A.tube(posKey(0, 66, 0), true)).toHaveProperty('why')
    k.build((p) => { p(-1, 66, 20, S('lever', 10)) }); k.s.worldMeta([[posKey(-1, 66, 20), { links: [posKey(0, 66, 20)] }]]); k.go(2.9); log(k.s.log.filter((m: any) => m.t === 'gun').length, k.s.log.filter((m: any) => m.t === 'round').length)
    expect(k.s.log.filter((m: any) => m.t === 'gun').length).toBeGreaterThan(0)
  })
  test('survival takes shells and powder out of a chest beside it', async () => {
    const k = await shop(); k.s.game.rules.mode = 'survival'; k.load(60, 0, 4); tube(k, 0, 66, 0, 5, B.steel); k.build((p) => p(-1, 66, 0, B.chest)); const c = posKey(-1, 66, 0), items = new Array(27).fill(null); items[3] = ['shell:mb.i.n.n', 2]; items[5] = ['blast_powder', 8]; k.meta.set(c, { items }); k.go(1)
    const A = k.works.arms!, b = is(A.tube(posKey(0, 66, 0))); expect(A.load1(b)).toEqual({ id: 'shell:mb.i.n.n', n: 6 }); expect(A.shoot(b, null)).toBe(true); expect(k.meta.get(c)!.items![3]).toEqual(['shell:mb.i.n.n', 1]); expect(k.meta.get(c)!.items![5]).toEqual(['blast_powder', 2])
    k.go(3); expect(A.load1(b)!.n).toBe(2)
  })
})
