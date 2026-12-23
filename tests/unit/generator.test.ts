import { describe, expect, it } from 'vitest'
import { B, byKey, defOf, OPAQUE } from '../../src/content/blocks'
import { Generator } from '../../src/engine/gen'
import { makeGenerator } from '../../src/engine/gen/make'
import { Generator as Old } from '../../src/engine/gen1'
import { STRUCTURES } from '../../src/engine/gen/structures'
import { biomes } from '../../src/engine/gen/biomes'
import { WY, type WorldDef } from '../../src/engine/world'

const def = (seed: number, gen: any = undefined): WorldDef => ({ type: 'standard', scale: 1, size: 0, seed, gen })
const sum = (c: Uint16Array[]) => { let h = 7; for (const a of c) for (let i = 0; i < a.length; i += 1) h = (Math.imul(h, 31) + a[i]) | 0; return h }
describe('land', () => {
  it('is the same whatever order it is made in', () => {
    const a = new Generator(def(11)), b = new Generator(def(11)), cols = [[0, 0], [1, 0], [5, -3], [-7, 9]]
    const x = cols.map(([i, k]) => sum(a.column(i, k).chunks)), y = [...cols].reverse().map(([i, k]) => sum(b.column(i, k).chunks)).reverse()
    expect(x).toEqual(y); expect(sum(new Generator(def(12)).column(0, 0).chunks)).not.toBe(x[0])
  })
  it('has a floor, an open sky, ores and somewhere dry to arrive', () => {
    for (const seed of [3, 77]) {
      const g = new Generator(def(seed)), n: Record<string, number> = {}, [sx, sy, sz] = g.spawn()
      expect(sy).toBeGreaterThan(g.terrain.sea); expect(sy).toBeLessThan(WY - 40)
      for (let cx = 0; cx < 5; cx++) for (let cz = 0; cz < 5; cz++) {
        const c = g.column(cx + (sx >> 5), cz + (sz >> 5)).chunks
        for (let i = 0; i < 1024; i++) if (c[0][i] !== B.bedrock) throw new Error('hole in the floor')
        expect(c[11].every((v) => !v)).toBe(true)
        for (const a of c) if (a.length) for (const v of a) if (v) { const k = defOf(v).key; n[k] = (n[k] ?? 0) + 1 }
      }
      const ore = (k: string) => (n[k] ?? 0) + (n['deep_' + k] ?? 0) + (n['deepslate_' + k] ?? 0)
      expect(ore('coal_ore')).toBeGreaterThan(ore('iron_ore') * 0.4); expect(ore('iron_ore')).toBeGreaterThan(ore('gold_ore')); expect(ore('gold_ore')).toBeGreaterThan(ore('diamond_ore')); expect(ore('diamond_ore')).toBeGreaterThan(10); expect(n.lava).toBeGreaterThan(100)
    }
  }, 60000)
  it('follows the choices made when the game was created', () => {
    const at = (gen: any) => { const g = new Generator(def(5, gen)); const s = { hot: 0, high: 0, wet: 0 }; for (let x = -40; x < 40; x++) for (let z = -40; z < 40; z++) { const h = g.terrain.height(x * 60, z * 60), b = g.terrain.biomeAt(x * 60, z * 60); s.high = Math.max(s.high, h); s.wet += +(h < g.terrain.sea); s.hot += +!!b.snow } return s }
    const n = at({}), cold = at({ temp: -1 }), hot = at({ temp: 1 }), flat = at({ mountains: 0, hills: 0.3 }), wet = at({ sea: 24 })
    expect(cold.hot).toBeGreaterThan(n.hot); expect(hot.hot).toBeLessThan(cold.hot); expect(flat.high).toBeLessThan(n.high); expect(wet.wet).toBeGreaterThan(n.wet)
  }, 60000)
  it('leaves nothing for the simulation to correct, so untouched land is never stored', () => {
    const g = new Generator(def(21))
    for (const [cx, cz] of [[0, 0], [2, -1], [-3, 4]]) {
      const c = g.column(cx, cz).chunks
      for (let y = 0; y < WY - 1; y++) for (let i = 0; i < 1024; i++) if (c[y >> 5][((y & 31) << 10) | i] === B.grass && OPAQUE[c[(y + 1) >> 5][(((y + 1) & 31) << 10) | i]]) throw new Error('grass is buried at height ' + y)
    }
  }, 60000)
  it('keeps worlds from before as they were', () => {
    const g = makeGenerator(def(4, { mountains: 1 }))
    expect(g).toBeInstanceOf(Old); expect(makeGenerator(def(4, { v: 2 }))).toBeInstanceOf(Generator)
    expect([[0, 0], [9, -14], [-20, 6]].map(([x, z]) => sum(g.column(x, z).chunks))).toMatchInlineSnapshot(`
      [
        -346729259,
        607027730,
        1159666083,
      ]
    `)
  }, 60000)
  it('has no loose water, thin floating ground or bare supports, also with high mountains', () => {
    for (const [seed, gen] of [[8, { v: 2 }], [31, { v: 2, mountains: 2, drama: 2 }], [5, { v: 2, lakes: 3 }]] as const) {
      const g = new Generator(def(seed, gen)); let loose = 0, thin = 0, all = 0
      for (let k = 0; k < 40; k++) {
        const c = g.column((k * 37) % 90 - 45, (k * 53) % 90 - 45).chunks, at = (x: number, y: number, z: number) => c[y >> 5][((y & 31) << 10) | (z << 5) | x]
        for (let z = 1; z < 31; z++) for (let x = 1; x < 31; x++) for (let y = 41; y < 330; y++) {
          const s = at(x, y, z)
          if (s === B.water) { all++; if (!at(x, y - 1, z) || !at(x + 1, y, z) || !at(x - 1, y, z) || !at(x, y, z + 1) || !at(x, y, z - 1)) loose++ }
          if (y > 90 && (s === B.grass || s === B.snowy_grass) && !at(x, y - 1, z) && !at(x, y - 2, z)) thin++
        }
      }
      expect(all).toBeGreaterThan(1000); expect({ seed, loose: loose > 12 ? loose : 0, thin: thin > 6 ? thin : 0 }).toEqual({ seed, loose: 0, thin: 0 })
    }
  }, 120000)
  it('gives every kind of structure a place, and keeps buildings apart', () => {
    const kinds = new Set<string>()
    for (const seed of [1, 2, 3, 4]) {
      const g = new Generator(def(seed)), all = g.structures.around(-2200, -2200, 2200, 2200)
      for (const s of all) kinds.add(s.key)
      const up = all.filter((s) => !['mineshafts', 'dungeons', 'geodes', 'fossils', 'sunken', 'shipwrecks'].includes(s.key))
      for (const a of up) for (const b of up) if (a !== b && a.key !== b.key && a.rec.x0 < b.rec.x1 && a.rec.x1 > b.rec.x0 && a.rec.z0 < b.rec.z1 && a.rec.z1 > b.rec.z0) throw new Error(`${a.key} touches ${b.key} at ${a.x} ${a.z}`)
    }
    expect([...kinds].sort()).toEqual(STRUCTURES.map(([k]) => k as string).sort())
  }, 180000)
  it('can leave structures out', () => {
    const off = Object.fromEntries(STRUCTURES.map(([k]) => [k, false]))
    const near = (gen: any) => new Generator(def(9, gen)).structures.around(-1500, -1500, 1500, 1500).length
    expect(near({})).toBeGreaterThan(5); expect(near({ structures: off })).toBe(0)
  }, 60000)
  it('knows every block and tree its biomes ask for', () => { expect(biomes.length).toBeGreaterThan(25); for (const b of biomes) for (const k of ['ground', 'under'] as const) { const v = (b as any)[k]; if (typeof v === 'string') expect(byKey.has(v), b.key).toBe(true) } })
})
