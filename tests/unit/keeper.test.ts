import { describe, expect, it, vi } from 'vitest'
import { B, byKey, S, SOLID, stateOf, variantOf } from '../../src/content/blocks'
import { Streamer } from '../../src/engine/stream'
import { colKey, posKey, World } from '../../src/engine/world'
import { Creatures } from '../../src/sim/creatures'
import { Sim } from '../../src/sim/sim'
import { kit, shop } from './rigkit'
vi.mock('../../src/engine/gen/worker?worker', () => ({ default: class { postMessage() {} terminate() {} } }))

const Y = 70, at = (x: number, y: number, z: number) => posKey(x, y, z), key = (k: { w: World }, x: number) => k.w.get(x, Y, 0)
const ready = async (n: number) => { const k = await shop(await kit()); for (let x = 0; x < n * 200; x += 200) k.load(x, 0, 1); k.build((p) => { for (let x = 0; x < n * 200; x += 200) { p(x, Y, 0, S('keeper')); p(x, Y - 1, 0, B.stone) } }); if (!k.works.signals) k.works.start(); return k }

describe('an area keeper', () => {
  it('stays awake as long as there are not too many, the oldest first', async () => {
    const k = await ready(6), K = k.works.keepers; k.go(1.5); expect(K.list.length).toBe(4); expect(K.list.map((q) => q.x)).toEqual([0.5, 200.5, 400.5, 600.5]); expect(key(k, 0) & 63).toBe(1); expect(key(k, 800) & 63).toBe(0)
    k.build((p) => p(200, Y, 0, 0)); k.setMeta([[at(200, Y, 0), null]]); k.go(1.5); expect(K.list.map((q) => q.x)).toEqual([0.5, 400.5, 600.5, 800.5]); expect(key(k, 800) & 63).toBe(1)
    // One that is put back is the youngest.
    k.build((p) => p(200, Y, 0, S('keeper'))); k.go(1.5); expect(K.list.some((q) => q.x === 200.5)).toBe(false)
    k.s.game.rules = { ...k.s.game.rules, areakeepers: 1 }; k.go(1.5); expect(K.list.map((q) => q.x)).toEqual([0.5]); k.s.game.rules = { ...k.s.game.rules, areakeepers: 0 }; k.go(1.5); expect(K.list).toEqual([]); expect(key(k, 0) & 63).toBe(0)
  })
  it('sleeps while its signal is 0, and lets another one work', async () => {
    const k = await ready(5), K = k.works.keepers; k.build((p) => p(0, Y, 2, S('lever', 2))); k.s.worldMeta([[at(0, Y, 2), { links: [at(0, Y, 0)] }]]); k.go(1.5); expect(K.list.map((q) => q.x)).toEqual([200.5, 400.5, 600.5, 800.5])
    k.build((p) => p(0, Y, 2, S('lever', 10))); k.go(1.5); expect(K.list[0].x).toBe(0.5)
  })
  it('covers 96 blocks, and goes along on a vehicle', async () => {
    const k = await ready(0), K = k.works.keepers; k.build((p) => { for (let x = 0; x < 3; x++) for (let z = 0; z < 3; z++) p(100 + x, Y, z, B.stone); p(100, Y + 1, 0, S('keeper')); p(101, Y + 1, 1, S('helm', 2)) })
    k.go(1); expect(K.has(64, 0)).toBe(true); expect(K.has(159, 63)).toBe(true); expect(K.has(63, 0)).toBe(false); expect(K.has(160, 0)).toBe(false)
    const r = k.launch(101, Y + 1, 1); k.go(1); expect(K.list.length).toBe(1); expect(K.list[0].x).toBeCloseTo(r.real(...(r.local(100.5, Y + 1.5, 0.5))) [0], 0); expect(Math.abs(K.list[0].x - 100.5)).toBeLessThan(2)
  })
  it('keeps its land loaded, and lets go of it when it is taken away', () => {
    const w = new World(), posts: any[] = [], s = new Streamer(w, { addEventListener: () => {}, postMessage: (m: any) => posts.push(m) } as any, null); s.start({ ...w.def, type: 'flat' } as any)
    const eye = { x: 0, y: 80, z: 0 }, spot = [{ x: 1000.5, z: -500 }], X = 31, Z = -16; s.update(eye, 96, [], [0, 0], [], spot); let n = 0; for (let x = X - 3; x <= X + 3; x++) for (let z = Z - 3; z <= Z + 3; z++) if (w.cols.has(colKey(x, z))) n++; expect(n).toBe(9)
    s.update({ ...eye, x: 40 }, 96, [], [0, 0], [], spot); expect(w.cols.has(colKey(X, Z))).toBe(true); s.update(eye, 96); expect(w.cols.has(colKey(X, Z))).toBe(false)
  })
  it('lets animals live on far from everyone, but keeps no monsters', () => {
    const w = new World(), player = { id: 'p', pid: 1, x: 0, y: 5, z: 0, flags: 0 } as any; w.setup({ ...w.def, type: 'flat' } as any); for (const c of [0, 1, 2]) for (let cx = 28; cx < 36; cx++) w.install(cx, c - 1, w.source!(cx, c - 1).slice())
    const make = (kept: boolean) => { const M = new Creatures({ world: w, light: () => 0xf0, biome: () => 0, hour: () => 12, wet: () => false, diff: () => 2, horde: () => 1, spawning: () => false, players: () => [player], kept: () => kept, all: () => {}, tell: () => {}, spill: () => {}, boom: () => {}, shoot: () => {}, door: () => {} }); const top = w.top(1000, 0, SOLID) + 1, cow = M.add('cow', 1000, top, 0)!, foe = M.add('rotter', 1003, top, 0)!; const x = cow.x, z = cow.z; for (let i = 0; i < 60 * 30; i++) M.step(1 / 60); return { M, cow, foe, far: Math.hypot(cow.x - x, cow.z - z) } }
    const a = make(true); expect(a.M.list.has(a.cow.id)).toBe(true); expect(a.far).toBeGreaterThan(0.5); expect(a.M.list.has(a.foe.id)).toBe(false); const b = make(false); expect(b.M.list.has(b.cow.id)).toBe(false)
  })
  it('lets crops grow where nobody is', async () => {
    const grown = async (n: number) => {
      const k = await kit(); k.load(1000, 0, 2); k.build((p) => { p(1000, Y, 0, S('keeper')); for (let x = 990; x < 1010; x++) { p(x, Y - 1, 5, S('farmland', 1)); p(x, Y, 5, stateOf(byKey.get('wheat')!.id, 0)) } }); k.s.game.rules = { mode: 'creative', growth: 60, mobs: false, areakeepers: n }; k.works.start()
      Object.assign(k.s, { lightAt: () => 0xf0, biomeAt: () => 0, raw: () => {}, local: () => {}, spawnsAt: () => [] }); k.go(1); const sim = new Sim(k.s); for (let i = 0; i < 1200; i++) sim.step(1 / 20); let t = 0; for (let x = 990; x < 1010; x++) t += variantOf(k.w.get(x, Y, 5)); return t
    }
    // How much grows is left to chance, so only ask whether anything does. Without a keeper, nothing can.
    expect(await grown(4)).toBeGreaterThan(0); expect(await grown(0)).toBe(0)
  })
})
