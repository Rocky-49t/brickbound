import { describe, expect, it } from 'vitest'
import { B, defOf, S } from '../../src/content/blocks'
import { posKey } from '../../src/engine/world'
import { ASSETS } from '../../src/game/editor/assets'
import { SKIP } from '../../src/game/editor/ops'
import { packClip, unpackClip } from '../../src/game/editor/prefab'
import { itemInfo } from '../../src/game/items'
import { Crashes } from '../../src/motion/crash'
import { copyRig } from '../../src/works/copies'
import { clipOf, fit, fitOf, planned, wantsOf, type Plan, type Want } from '../../src/works/plans'
import { garage } from './garage'
import { place } from './presetkit'
import { shop } from './rigkit'

const total = (l: Want[]) => { const m = new Map<string, number>(); for (const q of l) if (q.item) m.set(q.item, (m.get(q.item) ?? 0) + q.n); return m }

describe('blueprints', () => {
  it('knows what things cost', () => {
    const none = { get: () => undefined }, cost = (...c: [number, number, number, number][]) => [...total(wantsOf(c, none))]
    expect(cost([0, 1, 0, S('oak_door1', 0)], [0, 2, 0, S('oak_door1', 16)])).toEqual([['oak_door1', 1]])
    expect(cost([0, 1, 0, S('bed', 0)], [0, 1, 1, S('bed', 4)])).toEqual([['bed', 1]])
    expect(cost([0, 1, 0, B.grass], [1, 1, 0, B.water], [2, 1, 0, B.stone])).toEqual([['dirt', 1], ['stone', 1]])
    expect(cost([0, 1, 0, S('cable_red', 5)])).toEqual([['cable_red', 2]])
    expect(cost([0, 1, 0, B.lamp_off])).toEqual([['lamp', 1]])
  })
  it('tells right from wrong', () => {
    expect(fit(S('lever', 2 | 8), S('lever', 2))).toBe('right'); expect(fit(S('oak_stairs', 1), S('oak_stairs', 2))).toBe('turned')
    expect(fit(0, B.stone)).toBe('open'); expect(fit(B.water, B.stone)).toBe('open'); expect(fit(B.dirt, B.stone)).toBe('open'); expect(fit(B.stone, B.oak_planks)).toBe('other'); expect(fit(B.lamp, B.lamp_off)).toBe('right')
    expect(fit(S('piston', 2 | 8), S('piston', 2))).toBe('right'); expect(fit(B.dirt, B.grass)).toBe('right')
  })
  it('can build everything in the library from things that exist', () => {
    const bad: string[] = []
    for (const a of ASSETS) for (const [id] of total(planned({ name: a.name, id: a.id, at: [0, 80, 0] }, [0, 0, 0]))) if (id !== '#flag' && !itemInfo(id)) bad.push(`${a.name}: ${id}`)
    expect(bad).toEqual([])
  })
  it('builds by itself from the chests beside the table', async () => {
    const k = await shop(); k.load(0, 0, 4); const id = 'automatic_glass_door', plan: Plan = { name: 'Door', id, at: [4, 0, 4], turns: 1 }, at: [number, number, number] = [0, 64, 0], wants = planned(plan, at); expect(wants.length).toBeGreaterThan(30)
    k.build((p) => { p(0, 64, 0, S('blueprint_table')); p(-1, 64, 0, S('barrel')); p(0, 65, 0, S('barrel')) }); k.who.x = 500
    const items = [...total(wants)].flatMap(([i, n]) => { const l: [string, number][] = []; const t = i === '#flag' ? 'flag:x' : i; while (n > 0) { l.push([t, Math.min(64, n)]); n -= 64 } return l }), half = (a: number) => { const l = items.slice(a, a + 27); return [...l, ...new Array(27 - l.length).fill(null)] }
    expect(items.length).toBeLessThanOrEqual(54); k.s.worldMeta([[posKey(-1, 64, 0), { items: half(0) }], [posKey(0, 65, 0), { items: half(27) }], [posKey(...at), { plan }]])
    k.go(wants.length / 15 + 4)
    const left = wants.filter((q) => fitOf(k.w.get, q) !== 'right'); expect(left.map((q) => defOf(q.cells[0][3]).key)).toEqual([])
    for (const b of [posKey(-1, 64, 0), posKey(0, 65, 0)]) expect(k.meta.get(b)!.items!.every((e: unknown) => !e)).toBe(true) // to the last piece
  })
  it('takes the outline of a vehicle away once that has been launched', async () => {
    const k = await shop(); k.load(0, 0, 4); const at: [number, number, number] = [0, 64, 0], plan: Plan = { name: 'Car', id: 'roadster', at: [6, 0, 0] }, wants = planned(plan, at); k.build((p) => { p(0, 64, 0, S('blueprint_table')); p(-6, 64, 0, S('blueprint_table')); for (const q of wants) for (const c of q.cells) p(...c) }); const other = posKey(-6, 64, 0)
    k.s.worldMeta([[posKey(...at), { plan, text: 'Mine' }], [other, { plan: { ...plan, at: [6, 0, 30] } }]]); k.go(0.5); const helm = wants.find((q) => q.item === 'helm')!.cells[0]; expect(k.fleet.launch(k.who, helm.slice(0, 3) as [number, number, number], 'Car')).toBeTruthy(); k.go(0.5)
    expect(k.meta.get(posKey(...at))).toEqual({ text: 'Mine' }); expect(k.meta.get(other)!.plan).toBeTruthy()
  })
  it('gives nothing away that has worth', () => {
    for (const a of ASSETS) if (a.goes || a.group === 'Contraptions') for (const q of planned({ name: '', id: a.id, at: [0, 80, 0] }, [0, 0, 0])) for (const [, m] of q.meta) expect(m.items ?? m.tank ?? m.fire).toBeUndefined()
  })
  it('copies a vehicle with all that moves on it', async () => {
    for (const id of ['roadster', 'off_roader']) {
      const g = await garage(id, { before: (k) => { for (let z = 0; z > -200; z -= 64) k.load(0, z, 5) } }), k = g.k; g.drive(); g.ctl({ gas: 1 }); k.go(2); g.ctl({ brake: 1 }); k.go(3)
      const c = copyRig(k.s, g.r)!; expect(c).toBeTruthy(); let n = 0; for (const s of c.data) if (s !== SKIP) n++; let all = 0; for (const f of k.rigs.family(g.r)) all += k.rigs.of(f).n; expect(n).toBe(all)
      const back = unpackClip(packClip(c)), was = clipOf({ name: '', id, at: [0, 0, 0] })!, count = (q: typeof c) => { const m = new Map<string, number>(); for (const s of q.data) if (s && s !== SKIP) { const key = defOf(s).key; m.set(key, (m.get(key) ?? 0) + 1) } return m }
      const a = count(back), b = count(was); if (g.rigs.length === 1) for (const [key, m] of b) if (!g.left.some((l) => l.startsWith(key + '@'))) expect([key, a.get(key)]).toEqual([key, m])
      const links = (q: typeof c) => q.meta.reduce((v, [, m]) => v + (m.links?.length ?? 0), 0); expect(links(back)).toBe(links(was))
    }
  })
  it('puts back what a crash broke off, with its settings', async () => {
    const g = await garage('roadster'), k = g.k, r = g.r, fam = () => k.rigs.family(r).reduce((n, f) => n + k.rigs.of(f).n, 0), was = fam(), wheels = g.find('wheel').map((w) => JSON.stringify(w.cfg)).sort()
    const C = new Crashes(k.s); C.smash(r, [r.box[0] + 1, r.box[1] + 1, r.box[2] + 1], 60, 30); k.go(0.3); const now = fam(); expect(now).toBeLessThan(was)
    const lost = r.cfg.lost as number[], keys: number[] = []; for (let i = 0; i < lost.length; i += 4) keys.push(posKey(lost[i], lost[i + 1], lost[i + 2])); expect(keys.length).toBeGreaterThan(0)
    C.mend(r, keys); k.go(0.3); expect(r.cfg.lost).toBeUndefined(); expect(fam()).toBe(was); expect(g.find('wheel').map((w) => JSON.stringify(w.cfg)).sort()).toEqual(wheels)
  })
  it('keeps a plan in the place it was given', async () => {
    const q = await place('automatic_glass_door', { turns: 1 }), p: Plan = { name: '', id: 'automatic_glass_door', at: [0, 0, 0], turns: 1 }, c = clipOf(p)!, o = [0 - (c.size[0] >> 1), 64 - (c.sink ?? 0), 0 - (c.size[2] >> 1)] as [number, number, number]
    expect(planned(p, o).filter((w) => fitOf(q.k.w.get, w) !== 'right').map((w) => defOf(w.cells[0][3]).key)).toEqual([])
  })
})
