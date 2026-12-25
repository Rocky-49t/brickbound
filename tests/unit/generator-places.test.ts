import { describe, expect, it } from 'vitest'
import { Generator } from '../../src/engine/gen'
import { STRUCTURES } from '../../src/engine/gen/structures'
import { type WorldDef } from '../../src/engine/world'

const def = (seed: number, gen: any = undefined): WorldDef => ({ type: 'standard', scale: 1, size: 0, seed, gen })
describe('buildings in the land', () => {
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
})
