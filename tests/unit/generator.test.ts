import { describe, expect, it } from 'vitest'
import { B, byKey, defOf, OPAQUE } from '../../src/content/blocks'
import { Generator } from '../../src/engine/gen'
import { makeGenerator } from '../../src/engine/gen/make'
import { Generator as Old } from '../../src/engine/gen1'
import { biomes } from '../../src/engine/gen/biomes'
import { WY, type WorldDef } from '../../src/engine/world'

const def = (seed: number, gen: any = undefined): WorldDef => ({ type: 'standard', scale: 1, size: 0, seed, gen })
const sum = (c: Uint16Array[]) => { let h = 7; for (const a of c) for (let i = 0; i < a.length; i += 1) h = (Math.imul(h, 31) + a[i]) | 0; return h }
/** Hashes block names instead of numbers, as numbers move whenever a block is added. */
const NAMES = new Map<number, number>(), name = (v: number) => { let h = NAMES.get(v); if (h === undefined) { h = v & 63; for (const c of defOf(v).key) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0; NAMES.set(v, h) } return h }
const named = (c: Uint16Array[]) => { let h = 7; for (const a of c) for (let i = 0; i < a.length; i++) h = (Math.imul(h, 31) + (a[i] ? name(a[i]) : 0)) | 0; return h }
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
    const n = at({}), cold = at({ temp: -1 }), hot = at({ temp: 1 }), flat = at({ mountains: 0, hills: 0.3 }), wet = at({ sea: 24 }), sea = at({ oceans: 2 }), dry = at({ oceans: 0 })
    expect(cold.hot).toBeGreaterThan(n.hot); expect(hot.hot).toBeLessThan(cold.hot); expect(flat.high).toBeLessThan(n.high); expect(wet.wet).toBeGreaterThan(n.wet); expect(sea.wet).toBeGreaterThan(n.wet); expect(dry.wet).toBeLessThan(n.wet * 0.45)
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
    const spots = [[0, 0], [9, -14], [-20, 6], [14, 11]]
    expect(spots.map(([x, z]) => named(g.column(x, z).chunks))).toMatchInlineSnapshot(`
      [
        -1023956635,
        1079719285,
        1582161210,
        905845593,
      ]
    `)
    // The second edition keeps every height and surface. Only the soil below a cliff's edge became thinner, against stripes of sand.
    const h = makeGenerator(def(4, { v: 2 })), top = (x: number, z: number) => { const c = h.column(x, z); let v = 7; for (let q = 0; q < 1024; q++) { const y = c.top[q], a = c.chunks[y >> 5]; v = (Math.imul(v, 31) + y * 7 + (a.length ? name(a[((y & 31) << 10) | q]) : 0)) | 0 } return v }
    expect(spots.map(([x, z]) => top(x, z))).toMatchInlineSnapshot(`
      [
        -1653598230,
        -514984255,
        345008275,
        -320532650,
      ]
    `)
  }, 60000)
  it('knows every block and tree its biomes ask for', () => { expect(biomes.length).toBeGreaterThan(25); for (const b of biomes) for (const k of ['ground', 'under'] as const) { const v = (b as any)[k]; if (typeof v === 'string') expect(byKey.has(v), b.key).toBe(true) } })
})
