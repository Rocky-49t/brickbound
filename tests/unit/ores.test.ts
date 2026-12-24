import { describe, expect, it } from 'vitest'
import { B, defOf } from '../../src/content/blocks'
import { fields } from '../../src/engine/gen/lodes'
import { makeGenerator } from '../../src/engine/gen/make'
import { touched } from '../../src/engine/kept'
import { colKey, WY, type WorldDef } from '../../src/engine/world'

const def = (seed: number, gen: any = undefined): WorldDef => ({ type: 'standard', scale: 1, size: 0, seed, gen })
const sum = (c: Uint16Array[]) => { let h = 7; for (const a of c) for (let i = 0; i < a.length; i += 1) h = (Math.imul(h, 31) + a[i]) | 0; return h }
const ores = (c: Uint16Array[]) => { const n: Record<string, number> = {}; for (const a of c) for (const v of a) { const k = defOf(v).key; if (/sulfur|bauxite|oil_shale/.test(k)) n[k] = (n[k] ?? 0) + 1 } return n }
const total = (n: Record<string, number>, re: RegExp) => Object.entries(n).reduce((a, [k, v]) => a + (re.test(k) ? v : 0), 0)
describe('newer ores', () => {
  it('are in every new world, with oil shale under seas, deserts and swamps', () => {
    const g = makeGenerator(def(5, { v: 4 })), n = { s: 0, b: 0, o: 0 }; let cols = 0
    for (let x = -60; x < 60; x += 20) for (let z = -60; z < 60; z += 15) { const o = ores(g.column(x, z).chunks); cols++; n.s += total(o, /sulfur/); n.b += total(o, /bauxite/); n.o += total(o, /oil/) }
    expect(n.s / cols).toBeGreaterThan(15); expect(n.s / cols).toBeLessThan(150); expect(n.b / cols).toBeGreaterThan(20); expect(n.b / cols).toBeLessThan(200); expect(n.o).toBeGreaterThan(100)
  }, 20000)
  it('oil shale goes on across the edges of columns', () => {
    const all = fields(5, -500, -500, 500, 500); expect(all.length).toBeGreaterThan(30)
    for (const f of all.slice(0, 20)) expect(fields(5, f.x - f.r, f.z, f.x - f.r, f.z)).toContainEqual(f)
  })
  it('come to older worlds only deep down and where nobody has been', () => {
    for (const v of [undefined, { v: 2 }, { v: 3 }]) {
      const plain = makeGenerator(def(4, v)), kept = touched([colKey(3, 3)], ['0,0:' + btoa(String.fromCharCode(...new Uint8Array(128)))]), g = makeGenerator(def(4, v), kept)
      expect(ores(plain.column(9, 9).chunks)).toEqual({}); for (const [x, z] of [[3, 3], [4, 4], [2, 3]]) expect(sum(g.column(x, z).chunks)).toBe(sum(plain.column(x, z).chunks))
      const a = plain.column(9, 9), b = g.column(9, 9); expect(total(ores(b.chunks), /sulfur/)).toBeGreaterThan(5)
      let changed = 0; for (let y = 0; y < WY; y++) for (let q = 0; q < 1024; q++) { const i = ((y & 31) << 10) | q, was = a.chunks[y >> 5][i], now = b.chunks[y >> 5][i]; if (was === now) continue; changed++; if ((was !== B.stone && was !== B.deepslate) || y > a.top[q] - 16) throw new Error(`changed ${defOf(was).key} at ${y}`) }
      expect(changed).toBeGreaterThan(20)
    }
  }, 20000)
})
