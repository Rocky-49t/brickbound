import { describe, expect, it } from 'vitest'
import { B, defOf, SOLID } from '../../src/content/blocks'
import { makeGenerator } from '../../src/engine/gen/make'
import { World, WY, type WorldDef } from '../../src/engine/world'
import { carve, columns, seaAt, topOf, type Boom } from '../../src/weapons/crater'
import { decodeWorld, encodeWorld, noExtras } from '../../src/net/codec'
import { BatchBuilder, posKey } from '../../src/engine/world'
import { uranium, hot } from '../../src/engine/gen/lodes'
import { nukeRule } from '../../src/weapons/nukes'
import { paceOf } from '../../src/works/shop'
import { shop as kit } from './rigkit'
import { burstOf, dustAt, ringsOf, type Zone, NUKE_KINDS, nukeId, plainNuke, readNuke, type NukeKind } from '../../src/weapons/nuke'

const land = (def: WorldDef) => { const w = new World(); w.setup(def); if (def.type === 'standard') { const g = makeGenerator(def), had = new Map<string, Uint16Array[]>(); w.source = (x, z) => { const k = x + ',' + z; let c = had.get(k); if (!c) had.set(k, (c = g.column(x, z).chunks)); return c } } return w }
const boom = (w: World, kind: NukeKind, x = 0, z = 0): Boom => { const b = burstOf(plainNuke(kind)), y = topOf(w, x, z, true).y; return { ...b, x: x + 0.5, y, z: z + 0.5, seed: 5, sea: seaAt(w, x, z, b.crater * 1.15), fire: true } }
const blow = (w: World, b: Boom) => { let n = 0; for (const c of columns(b)) { const l = carve(w, b, c.cx, c.cz); for (const q of l.values()) n += q.idx.length; w.apply(l) } return n }
describe('nuclear bombs', () => {
  it('carry their settings in their names', () => {
    for (const k of NUKE_KINDS) for (const n of [plainNuke(k), { kind: k, mode: 'a' as const, at: 60, chute: true }, { kind: k, mode: 't' as const, at: 30, chute: false }]) expect(readNuke(nukeId(n))).toEqual(n)
    expect(readNuke('nuke:x.g')).toBeNull(); expect(readNuke('nuke:f.a999')!.at).toBe(120)
  })
  it('dig a hole as wide as they say and leave the land outside alone', () => {
    const w = land({ type: 'flat', scale: 1, size: 0, seed: 1 } as WorldDef), g = topOf(w, 0, 0).y, b = boom(w, 'f'), n = blow(w, b)
    expect(n).toBeGreaterThan(20000); expect(topOf(w, 0, 0).y).toBeLessThan(Math.max(5, g - b.deep * 0.8)); expect(topOf(w, Math.round(b.crater * 0.8), 0).y).toBeLessThan(g)
    let rim = 0; for (let a = 0; a < 40; a++) rim = Math.max(rim, topOf(w, Math.round(Math.cos(a) * b.crater * 1.15), Math.round(Math.sin(a) * b.crater * 1.15)).y); expect(rim).toBeGreaterThan(g + 1)
    expect(topOf(w, Math.ceil(b.reach) + 34, 0).y).toBe(g)
  })
})
const near = (w: World) => { for (let x = -5; x < 5; x++) for (let z = -2; z < 2; z++) w.install(x, z, w.source!(x, z).slice()) }
const put = (w: World, l: [number, number, number, number][]) => { const b = new BatchBuilder(w); for (const q of l) b.set(...q); w.apply(b.build(w)) }
const S = (k: string) => { const id = [...Array(65536 >> 6).keys()].find((i) => defOf(i << 6)?.key === k)!; return id << 6 }
const armed = async (rule = 'on') => { const k = await kit(); k.s.game.rules.nukes = rule; k.s.save = async () => {}; k.go(0.1); return { k, N: k.works.nukes!, said: (what: string) => k.s.log.filter((m: any) => m.t === 'nuke' && m.do === what) } }
describe('what a world allows', () => {
  it('older worlds have them off, and creatures-only worlds get the show', () => {
    expect(nukeRule(undefined)).toBe('off'); expect(nukeRule({})).toBe('off'); expect(nukeRule({ nukes: 'on' })).toBe('on'); expect(nukeRule({ nukes: 'on', weapons: 'creatures' })).toBe('effects'); expect(nukeRule({ nukes: 'on', weapons: 'off' })).toBe('off'); expect(nukeRule({ nukes: 'effects' })).toBe('effects')
  })
  it('only the show changes no block and leaves no dust', async () => {
    const { k, N, said } = await armed('effects'); let n = 0; k.w.apply = ((a) => (b: any) => { for (const q of b.values()) n += q.idx.length; return a(b) })(k.w.apply.bind(k.w)); N.goOff(plainNuke('f'), [0.5, 65, 0.5], '', 0); k.go(2); expect(said('go')[0].safe).toBe(1); expect(n).toBe(0); expect(k.s.dust).toEqual([])
  })
})
describe('dropping one', () => {
  it('armed, it falls, goes off and digs a crater; everybody near is warned and hurt', { timeout: 60000 }, async () => {
    const { k, N, said } = await armed(), told: any[] = []; k.s.tell = (_: unknown, m: any) => told.push(m); Object.assign(k.who, { x: 40, y: 65, z: 0 }); const g = topOf(k.w, 0, 0).y
    k.w.source && k.load(0, 0, 4); N.launch('nuke:t.g', [0.5, 130, 0.5], [0, 0, 0], { armed: true, by: 'Test', pid: 1 }); expect(told.some((m) => m.t === 'nuke' && m.do === 'warn' && m.r === 70)).toBe(true); k.go(6)
    expect(said('go').length).toBe(1); expect(topOf(k.w, 0, 0).y).toBeLessThan(g - 3); expect(told.some((m) => m.t === 'hurt' && m.kind === 'nuke' && m.n > 5 && m.dose > 0)).toBe(true); expect(k.s.dust.length).toBe(1)
  })
  it('unarmed, it lands as a dud that can be picked up', async () => {
    const { k, N, said } = await armed(); N.launch('nuke:f.g.p', [5.5, 100, 5.5], [0, 0, 0], { armed: false, by: 'Test' }); k.go(8); expect(said('go').length).toBe(0); expect(k.key(5, 64, 5)).toBe('nuke'); expect(k.meta.get(posKey(5, 64, 5))?.shell).toBe('nuke:f.g.p')
  })
  it('a timer counts down where it lies, and whoever makes it safe stops it', { timeout: 30000 }, async () => {
    const { k, N, said } = await armed(); N.launch('nuke:t.t10', [5.5, 80, 5.5], [0, 0, 0], { armed: true, by: 'Test' }); k.go(6); const at = posKey(5, 64, 5); expect(N.at(at)?.armed).toBe('Test'); N.safe(at, 'Other'); k.go(8); expect(said('go').length).toBe(0); expect(k.key(5, 64, 5)).toBe('nuke')
  })
  it('in the air it goes off at its height, digs less, and electricity fails', { timeout: 60000 }, async () => {
    const { k, N, said } = await armed(); k.build((p) => p(60, 64, 0, S('battery'))); const at = posKey(60, 64, 0); N.launch('nuke:t.a50', [0.5, 200, 0.5], [0, 0, 0], { armed: true }); k.go(7); expect(said('go')[0].up).toBeGreaterThan(44); expect(said('go')[0].up).toBeLessThan(51); expect(said('go')[0].pulse).toBeGreaterThan(70); expect(k.works.power.out(at)).toBe(true)
  })
  it('a hit tears it apart in the air without setting it off', async () => {
    const { k, N, said } = await armed(); const f = N.launch('nuke:h.g', [0.5, 200, 0.5], [0, 0, 0], { armed: true })!; k.go(1); N.struck(...f.p, 3, 'Test'); expect(said('shot').length).toBe(1); k.go(5); expect(said('go').length).toBe(0); expect(N.list.size).toBe(0)
  })
  it('one hangs from a hardpoint, alone', async () => {
    const { k, N, said } = await armed(); const at = posKey(3, 90, 3); k.build((p) => { p(3, 90, 3, S('hardpoint') | 3); p(3, 91, 3, B.stone) }); k.setMeta([[at, { items: [['nuke:t.g', 1], null, null, null] }]]); N.arm(at, 'Test'); expect(N.at(at)?.armed).toBe('Test'); k.works.arms!.release(at, 0, k.who); expect(N.list.size).toBe(1); expect([...N.list.values()][0].armed).toBe(true); expect(k.meta.get(at)?.items?.[0] ?? null).toBeNull(); k.go(0.3); expect(said('fall').length).toBeGreaterThan(0)
  })
})
describe('what is left', () => {
  it('buildings fall near and stand far away, and strong ones hold longer', () => {
    const w = land({ type: 'flat', scale: 1, size: 0, seed: 1 } as WorldDef), b = (near(w), boom(w, 'f')), y = topOf(w, 0, 0).y + 1, build = (x: number, s: number) => put(w, Array.from({ length: 180 }, (_, i): [number, number, number, number] => [x + (i % 6), y + Math.floor(i / 36), Math.floor(i / 6) % 6, s])), left = (x: number, s: number) => { let n = 0; for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) for (let q = 0; q < 5; q++) if (w.get(x + i, y + q, j) === s) n++; return n / 180 }
    const wood = B.oak_planks, brick = B.brick; for (const x of [55, 82, 112]) { build(x, wood); build(-x - 6, brick) } blow(w, b); expect(left(55, wood)).toBeLessThan(0.05); expect(left(-61, brick)).toBeLessThan(0.4); expect(left(112, wood)).toBeGreaterThan(0.6); expect(left(-118, brick)).toBeGreaterThan(0.95); expect(left(-88, brick)).toBeGreaterThan(left(82, wood))
  })
  it('a neutron bomb leaves brick standing', () => { const w = land({ type: 'flat', scale: 1, size: 0, seed: 1 } as WorldDef), b = (near(w), boom(w, 'n')), y = topOf(w, 0, 0).y + 1; put(w, Array.from({ length: 30 }, (_, i): [number, number, number, number] => [30 + (i % 6), y + Math.floor(i / 6), 0, B.brick])); blow(w, b); let n = 0; for (let i = 0; i < 6; i++) for (let q = 0; q < 5; q++) if (w.get(30 + i, y + q, 0) === B.brick) n++; expect(n).toBeGreaterThan(24) })
  it('dust drifts with the wind and fades', () => {
    const q = (age: number): Zone => ({ x: 0, z: 0, r: 70, p: 0.85, wx: 1, wz: 0, age, life: 3600 }); expect(dustAt([q(60)], 0, 0)).toBeGreaterThan(0.4); expect(dustAt([q(400)], 120, 0)).toBeGreaterThan(dustAt([q(400)], -120, 0)); expect(dustAt([q(3500)], 0, 0)).toBeLessThan(0.05); expect(dustAt([q(60)], 900, 0)).toBe(0)
  })
  it('the rings on the map are in order', () => { for (const k of NUKE_KINDS) { const l = ringsOf(plainNuke(k)).map((r) => r[1]); for (const r of l) expect(r).toBeLessThanOrEqual(l[0]) } })
})
describe('saving', () => {
  it('keeps fallout, and bombs that lie there armed', () => {
    const w = land({ type: 'flat', scale: 1, size: 0, seed: 1 } as WorldDef), dust = [{ x: 5, z: -9, r: 70, p: 0.85, wx: 0.6, wz: -0.8, age: 120, life: 3600 }], k = posKey(1, 65, 1), meta = new Map([[k, { shell: 'nuke:f.t60', cfg: { armed: 'Me', left: 20 } }]]), d = decodeWorld(encodeWorld(w, { ...noExtras(), dust, meta }))
    expect(d.dust).toEqual(dust); expect(d.meta!.get(k)).toEqual(meta.get(k))
  })
})
describe('uranium', () => {
  const def = (v: number | undefined): WorldDef => ({ type: 'standard', scale: 1, size: 0, seed: 7, gen: v ? { v } : undefined }) as WorldDef, count = (c: Uint16Array[]) => { let n = 0; for (const a of c) for (const s of a) if (/uranium_ore/.test(defOf(s).key)) n++; return n }
  const place = () => { for (let x = 4; x < 60; x++) for (let z = 4; z < 60; z++) if (hot(7, x, z)) return [x, z] as const; throw new Error('none') }
  it('is rare: most land has none', () => { let n = 0; for (let x = 0; x < 80; x++) for (let z = 0; z < 80; z++) if (hot(7, x, z)) n++; expect(n / 6400).toBeGreaterThan(0.03); expect(n / 6400).toBeLessThan(0.16); void uranium })
  it('is in new worlds, and in older ones only where nobody has been', { timeout: 30000 }, () => {
    const [x, z] = place(), fresh = count(makeGenerator(def(5)).column(x, z).chunks); expect(fresh).toBeGreaterThan(8); expect(count(makeGenerator(def(4)).column(x, z).chunks)).toBe(0); expect(count(makeGenerator(def(4), '|').column(x, z).chunks)).toBeGreaterThan(8)
  })
})
describe('centrifuges', () => { it('work faster side by side', async () => { const { k } = await armed(); k.build((p) => { p(0, 64, 0, S('centrifuge')); p(1, 64, 0, S('centrifuge')); p(-1, 64, 0, S('battery')) }); k.go(0.5); const a = paceOf(k.works, k.s, posKey(0, 64, 0), 'centrifuge'); expect(a).toBeCloseTo(k.works.power.share(posKey(0, 64, 0)) * 1.15, 2) }) })
