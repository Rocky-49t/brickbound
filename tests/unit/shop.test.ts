import { describe, expect, it } from 'vitest'
import { B, BOXES, defOf, S } from '../../src/content/blocks'
import { posKey } from '../../src/engine/world'
import { itemInfo } from '../../src/game/items'
import { craft, options, RECIPES, TAGS } from '../../src/game/recipes'
import type { Slots } from '../../src/net/codec'
import { MAKES, MILL } from '../../src/works/makes'
import { kit } from './rigkit'

const Y = 64
type K = Awaited<ReturnType<typeof kit>>
const at = (x: number, y: number, z: number) => posKey(x, y, z)
/** Chests as the host keeps them. */
const shop = async () => {
  const k = await kit(), M = k.meta
  k.s.sim = {
    stock: (x: number, y: number, z: number) => { const d = defOf(k.w.get(x, y, z)); if (!BOXES.has(d.key)) return null; const q = at(x, y, z), m = M.get(q); if (!m?.items) M.set(q, { ...m, items: new Array(MAKES[d.key] ? MILL : 27).fill(null) }); return M.get(q)!.items },
    restock: (x: number, y: number, z: number, items: Slots) => k.s.worldMeta([[at(x, y, z), { ...M.get(at(x, y, z)), items }]]), busy: () => false, squash: () => {},
  }
  return k
}
const fill = (k: K, x: number, y: number, z: number, l: [string, number][]) => k.setMeta([[at(x, y, z), { items: [...l, ...new Array(27 - l.length).fill(null)] }]])
const count = (k: K, x: number, y: number, z: number, id: string) => (k.meta.get(at(x, y, z))?.items ?? []).reduce((a, e) => a + (e?.[0] === id ? e[1] : 0), 0)

describe('workshop machines', () => {
  it('a crusher takes from the chest behind it and fills the one in front', async () => {
    const k = await shop(); k.build((put) => { put(0, Y, 0, B.crusher); put(0, Y, 1, B.chest); put(0, Y, -1, B.chest); put(1, Y, 0, S('shaft', 0)); put(2, Y, 0, B.combustion_engine) })
    fill(k, 0, Y, -1, [['raw_iron', 5], ['cobble', 1]]); k.go(30)
    expect(count(k, 0, Y, 1, 'iron_dust')).toBe(10); expect(count(k, 0, Y, 1, 'gravel')).toBe(1); expect(count(k, 0, Y, -1, 'raw_iron')).toBe(0)
    expect(k.works.val(at(0, Y, 0) + 0.625)).toBeUndefined() // nothing left to do
  })
  it('works slowly by hand, and not at all without power', async () => {
    const k = await shop(); k.build((put) => { put(0, Y, 0, B.press); put(0, Y, -1, B.chest); put(1, Y, 0, S('crank', 0)) }); fill(k, 0, Y, -1, [['iron_ingot', 20]])
    k.go(10); expect(count(k, 0, Y, -1, 'plate')).toBe(0)
    k.go(20, () => k.works.hand(at(1, Y, 0), true)); const n = count(k, 0, Y, -1, 'plate'); expect(n).toBeGreaterThan(1); expect(n).toBeLessThan(6)
  })
  it('a mixer makes brass from two chests', async () => {
    const k = await shop(); k.build((put) => { put(0, Y, 0, B.mixer); put(-1, Y, 0, B.chest); put(1, Y, 0, B.chest); put(0, Y, 1, B.barrel); put(0, Y - 1, 0, B.combustion_engine) })
    fill(k, -1, Y, 0, [['copper_ingot', 9]]); fill(k, 1, Y, 0, [['gold_dust', 5]]); k.go(25)
    expect(count(k, 0, Y, 1, 'brass_ingot')).toBe(12); expect(count(k, 1, Y, 0, 'gold_dust') + (k.meta.get(at(0, Y, 0))!.items ?? []).reduce((a, e) => a + (e?.[0] === 'gold_dust' ? e[1] : 0), 0)).toBe(2)
  })
  it('a pump on oil shale and a refinery fill a tank with fuel', async () => {
    const k = await shop(); k.s.game.rules.mode = 'survival'; k.s.game.rules.freefuel = true
    k.build((put) => { put(0, Y - 1, 0, B.oil_shale); put(0, Y, 0, S('pump', 3)); put(1, Y, 0, B.tank); put(2, Y, 0, B.pipe); put(3, Y, 0, B.refinery); put(4, Y, 0, B.tank); put(0, Y + 1, 0, B.combustion_engine); put(3, Y + 1, 0, B.combustion_engine) })
    k.go(60); const T = [1, 4].map((x) => k.meta.get(at(x, Y, 0))?.tank), of = (w: string) => T.reduce((a, t) => a + (t?.[0] === w ? t[1] : 0), 0)
    expect(of('fuel')).toBeGreaterThan(3); expect(k.meta.get(at(3, Y, 0))!.items![4]![0]).toBe('rubber_item')
  })
  it('a saw fells a whole tree', async () => {
    const k = await shop(); k.build((put) => { for (let y = 0; y < 6; y++) put(0, Y + y, 1, B.oak_log); k.box(put, -2, Y + 4, -1, 2, Y + 7, 3, B.oak_leaves); for (let y = 0; y < 6; y++) put(0, Y + y, 1, B.oak_log); put(0, Y, 0, B.saw); put(0, Y, -1, B.combustion_engine); put(1, Y, 0, B.chest) })
    k.go(8); expect(k.key(0, Y + 5, 1)).toBe('air'); expect(k.key(2, Y + 5, 3)).toBe('air'); expect(count(k, 1, Y, 0, 'oak_planks') + count(k, 1, Y, 0, 'oak_log') * 6).toBeGreaterThan(5)
  })
  it('a drill on a vehicle eats its way into a wall and keeps what it finds', async () => {
    const k = await shop(); k.go(0.1)
    k.build((put) => { k.box(put, -1, Y + 1, -3, 1, Y + 1, 3, B.oak_planks); for (const z of [-3, -1, 1, 3]) for (const x of [-2, 2]) put(x, Y + 1, z, B.wheel); for (const z of [1, 2, 3]) put(0, Y + 2, z, B.combustion_engine); put(0, Y + 2, 0, S('helm', 2)); put(1, Y + 2, 2, B.chest); for (let x = -2; x <= 2; x++) for (let y = 1; y < 4; y++) { put(x, Y + y, -5, S('drill_head', 5)); put(x, Y + y, -4, B.oak_planks) } })
    k.build((put) => k.box(put, -6, Y, -30, 6, Y + 8, -7, B.stone)); const r = k.launch(0, Y + 2, 0); k.go(1); k.s.ctl = { gas: 0.4, steer: 0, up: 0, brake: 0, roll: 0, aim: null, driver: true }; r.owner = 1
    k.go(14); expect(r.P[2]).toBeLessThan(-6); const c = k.rigs.of(r), q = c.pos(c.list('chest')[0]); expect(count(k, ...q, 'cobble')).toBeGreaterThan(30)
  })
})

describe('recipes for machines', () => {
  it('every ingredient and result exists', () => {
    const names = [...RECIPES.flatMap((r) => [r.out, ...r.cells.filter(Boolean).flatMap((c) => options(c!))]), ...Object.values(MAKES).flat().flatMap((m) => [...m.in.flatMap((i) => options(i[0])), ...m.out.map((o) => o[0])]), ...Object.values(TAGS).flat()]
    expect([...new Set(names)].filter((n) => !itemInfo(n))).toEqual([])
  })
  it('no recipe hides behind another one', () => {
    const bad: string[] = []
    for (const r of RECIPES) { if (!['Machines'].includes(r.group) && !['brass', 'rubber', 'aluminum', 'riveted', 'parachute', 'grappling_hook'].includes(r.out) && !r.out.startsWith('tool:')) continue; const g = new Array(9).fill(null); if (r.loose) r.cells.forEach((c, i) => (g[i] = { id: options(c!)[0], n: 1 })); else r.cells.forEach((c, i) => { if (c) g[Math.floor(i / r.w) * 3 + (i % r.w)] = { id: options(c)[0], n: 1 } }); const m = craft(g, 3); if (m?.out.id !== r.out) bad.push(`${r.out} makes ${m?.out.id}`) }
    expect(bad).toEqual([])
  })
  it('every new block and item can be made, found or bought', () => {
    const made = new Set([...RECIPES.map((r) => r.out), ...Object.values(MAKES).flat().flatMap((m) => m.out.map((o) => o[0]))]), l: string[] = []
    for (const d of ['helm', 'seat', 'wing', 'wing_slope', 'flap', 'balloon', 'rail_switch', 'rubber', 'brass', 'riveted', 'aluminum', 'grappling_hook', 'parachute', 'tool:wrench', 'tool:glue', 'tool:link', 'gear', 'plate', 'circuit']) if (!made.has(d)) l.push(d)
    for (const d of Object.values(B)) { const q = defOf(d); if ((q.cat === 'Machines' || q.cat === 'Vehicles') && itemInfo(q.key) && !made.has(q.key)) l.push(q.key) }
    expect(l).toEqual([])
  })
})
