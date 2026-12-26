import { describe, expect, it } from 'vitest'
import { B, defOf, SOLID } from '../../src/content/blocks'
import { makeGenerator } from '../../src/engine/gen/make'
import { World, WY, type WorldDef } from '../../src/engine/world'
import { carve, columns, seaAt, topOf, type Boom } from '../../src/weapons/crater'
import { decodeWorld, encodeWorld, noExtras } from '../../src/net/codec'
import { BatchBuilder, posKey } from '../../src/engine/world'
import { uranium, hot } from '../../src/engine/gen/lodes'
import { NUKE_BEAM, nukeSpot, spotOf } from '../../src/weapons/arms'
import { nukeLooks } from '../../src/weapons/nukelook'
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
/** Land of any shape, with water up to 62 where it lies lower. */
const SEA = 62, shaped = (h: (x: number, z: number) => number) => {
  const w = new World(); w.setup({ type: 'flat', scale: 1, size: 0, seed: 1 } as WorldDef)
  w.source = (cx, cz) => { const c = Array.from({ length: WY / 32 }, () => new Uint16Array(32768)); for (let i = 0; i < 1024; i++) { const t = Math.round(h(cx * 32 + (i & 31), cz * 32 + (i >> 5))); for (let y = 0; y <= Math.max(t, SEA); y++) c[y >> 5][((y & 31) << 10) | i] = y > t ? B.water : y === t ? B.grass : y > t - 4 ? B.dirt : B.stone } return c }
  for (let x = -6; x < 6; x++) for (let z = -6; z < 6; z++) w.install(x, z, w.source(x, z).slice()); return w
}
const LANDS = { cliff: (x: number) => (x < 6 ? 100 : 66), hill: (x: number, z: number) => 66 + 48 * Math.exp(-((x + 38) ** 2 + z * z) / 900), slope: (x: number) => 95 - x * 0.45 }
describe('the crater follows the land', () => {
  for (const [name, h] of Object.entries(LANDS)) it('on a ' + name + ', without walls or anything that floats', () => {
    const w = shaped(h), b = boom(w, 'f'); blow(w, b); const top = (x: number, z: number) => topOf(w, x, z).y; let sheer = 0, dug = 0, high = 0
    for (let x = -40; x <= 40; x++) for (let z = -40; z <= 40; z++) {
      const y = top(x, z), was = Math.round(h(x, z)); let q = y; while (q > 0 && w.get(x, q, z)) q--; if (q > 0) throw new Error(`something floats at ${x}, ${y}, ${z}`)
      if (Math.hypot(x, z) > 34) continue; if (y < was - 1) dug++; high = Math.max(high, Math.abs(y - top(x + 1, z)), Math.abs(y - top(x, z + 1))); if (Math.abs(y - top(x + 1, z)) > 9) sheer++
    }
    expect(dug).toBeGreaterThan(1800); expect(sheer).toBeLessThan(name === 'cliff' ? 45 : 1); expect(high).toBeLessThan(name === 'cliff' ? 35 : 10)
  })
  it('digs into the low side of a cliff too, and higher up on the high side', () => { const w = shaped(LANDS.cliff); blow(w, boom(w, 'f')); expect(topOf(w, 18, 0).y).toBeLessThan(62); expect(topOf(w, -30, 0).y).toBeGreaterThan(topOf(w, 0, 0).y + 8); expect(topOf(w, -30, 0).y).toBeLessThan(99) })
  it('water runs in from the sea and from rivers, and nowhere stands like a wall', () => {
    const lands: [string, (x: number, z: number) => number][] = [['shore', (x) => Math.max(44, Math.min(75, 66 - x * 0.35))], ['river', (x, z) => (Math.abs(x - 26 + Math.sin(z / 14) * 5) < 6 ? 56 : 66)], ['sea', () => 48]]
    for (const [name, h] of lands) {
      const w = shaped(h), b = boom(w, 'f'); expect(b.sea, name).toBe(SEA); blow(w, b); for (let x = -60; x < 60; x++) for (let z = -60; z < 60; z++) for (let y = 30; y <= SEA; y++) if (w.get(x, y, z) === B.water) for (const [i, k] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!w.get(x + i, y, z + k)) throw new Error(`${name}: water stands beside air at ${x}, ${y}, ${z}`)
      expect(topOf(w, 0, 0, true)).toEqual({ y: SEA, wet: true }); expect(topOf(w, 0, 0).y).toBeLessThan(h(0, 0) - 4)
    }
    const w = shaped(() => 80); expect(boom(w, 'f').sea).toBe(0)
  })
  it('who builds behind a hill is better off', () => {
    const w = shaped((x) => 66 + 34 * Math.exp(-((x - 58) ** 2) / 50)), b = boom(w, 'f'), left = (x: number) => { let n = 0; for (let i = 0; i < 36; i++) n += +(w.get(x + (i % 6), 68 + Math.floor(i / 6), 0) === B.oak_planks); return n }
    for (const x of [74, -80]) put(w, Array.from({ length: 36 }, (_, i): [number, number, number, number] => [x + (i % 6), 68 + Math.floor(i / 6), 0, B.oak_planks])); blow(w, b); expect(left(74)).toBeGreaterThan(left(-80) + 8)
  })
})
describe('hanging on a hardpoint', () => {
  it('nothing floats: every shell and bomb touches what holds it, and none is inside another', () => {
    const under = -3 / 16; for (const size of [0, 1, 2]) for (const r of [2.1 * 0.86, 2.1, 3.9 * 0.86, 3.9, 7]) {
      if ((size === 0) !== (r < 3) || (size === 2) !== (r > 6)) continue; const q = r / 16, l = [0, 1, 2, 3].slice(0, [4, 2, 1][size]).map((i) => spotOf(i, size, r)); for (const [x, y] of l) if (size === 0) expect(Math.abs(x) - q).toBeLessThan(1.5 / 16); else expect(y - q - under).toBeLessThan(size ? 1.5 / 16 : 0)
      for (const [i, a] of l.entries()) for (const c of l.slice(i + 1)) expect(Math.hypot(a[0] - c[0], a[1] - c[1])).toBeGreaterThan(q * 2)
    }
    for (const k of NUKE_KINDS) { const L = nukeLooks(k); expect(nukeSpot(L.r) - L.r / 16 - under).toBeLessThan(NUKE_BEAM / 16); expect(nukeSpot(L.r) - L.r / 16).toBeGreaterThan(under) }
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
