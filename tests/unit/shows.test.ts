import { describe, expect, it } from 'vitest'
import { ASSETS } from '../../src/game/editor/assets'
import '../../src/game/editor/presets'
import { garage, upright } from './garage'

const SHOWS = ASSETS.filter((a) => a.group === 'Exhibitions'), signs = new Set<string>()

describe('the exhibitions', () => {
  it('show everything there is', () => {
    expect(SHOWS.length).toBe(4); for (const a of SHOWS) for (const [, m] of a.make(0).meta) if (m.text) signs.add(m.text.replace(/\n/g, ' ')); const all = ASSETS.filter((a) => ['Contraptions', 'Working vehicles', 'Weapons'].includes(a.group)); expect(all.length).toBeGreaterThan(40); expect(all.filter((a) => !signs.has(a.name)).map((a) => a.name)).toEqual([])
  })
  it('can be drawn in all ten variations', { timeout: 30000 }, () => { for (const a of SHOWS) for (let i = 0; i < 10; i++) expect(() => a.make(i), `${a.id} ${i}`).not.toThrow() })
  for (const [id, names] of [['exhibition_on_land', ['roadster', 'family_car', 'off_roader', 'lorry_with_a_tail_lift', 'truck_and_trailer', 'farm_cart', 'bulldozer_and_tunnel_borer', 'steam_train', 'railcar', 'railway_loop']], ['exhibition_in_the_air', ['transport_helicopter', 'attack_helicopter', 'propeller_plane', 'fighter', 'jet', 'moon_rocket', 'balloon_with_a_basket', 'airship', 'bomber', 'cargo_plane']], ['exhibition_in_the_harbor', ['rowboat', 'motorboat', 'seaplane', 'torpedo_boat', 'sailing_brig', 'steamship', 'submarine', 'warship', 'harbor_crane']], ['exhibition_works_and_weapons', ['tank', 'armed_off_roader', 'rocket_truck', 'fort_cannon_and_towed_gun']]] as const)
    it(`${id}: every vehicle is whole, takes nothing along, and stays where it is`, { timeout: 60000 }, async () => {
      const g = await garage(id), k = g.k, free = [...k.rigs].filter((r) => !r.parent && r.kind === 'craft'), P0 = new Map(free.map((r) => [r.id, [r.P[0], r.P[2]]]))
      const sizes = free.map((r) => k.rigs.family(r).reduce((n, f) => n + k.rigs.of(f).n, 0)).sort((a, b) => a - b)
      const want: number[] = []; for (const n of names) { const q = await garage(n); for (const r of [...q.k.rigs].filter((r) => !r.parent && r.kind === 'craft')) want.push(q.k.rigs.family(r).reduce((s, f) => s + q.k.rigs.of(f).n, 0)) }
      expect(sizes.length).toBe(want.length); const sum = (l: number[]) => l.reduce((a, b) => a + b, 0); expect(Math.abs(sum(sizes) - sum(want))).toBeLessThan(sum(want) * 0.02)
      k.go(3); for (const r of free) { expect(k.rigs.get(r.id), r.name).toBe(r); expect(upright(r), r.name).toBeGreaterThan(0.97); if (r.name !== 'Railway loop') expect(Math.hypot(r.P[0] - P0.get(r.id)![0], r.P[2] - P0.get(r.id)![1]), r.name).toBeLessThan(1.5) } expect(free.some((r) => /^exhibition/i.test(r.name ?? ''))).toBe(false); expect(k.s.drops.size).toBe(0)
    })
})
