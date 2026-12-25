import { describe, expect, it } from 'vitest'
import { fileName, rawLink, readBrick, writeBrick } from '../../src/game/editor/brick'
import { ASSETS } from '../../src/game/editor/assets'
import { SKIP, type Clip } from '../../src/game/editor/ops'
import { packClip } from '../../src/game/editor/prefab'
import { B, S } from '../../src/content/blocks'
import { MOST } from '../../src/motion/gather'
import { DESIGNS } from '../../tools/designs'
import { make } from '../../tools/designs/kit'
import { b64, unb64 } from '../../src/net/codec'
import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate'
import { file, shelve } from './designs'
import { angle, all, fly, land, whole } from './pilot'
import { field, garage } from './garage'

const small = (): Clip => ({ size: [2, 1, 2], data: Uint16Array.from([S('helm', 2), S('oak_planks'), SKIP, 0]), meta: [[0, { cfg: { name: 'Tub' } }]], sink: 1, base: false })
/** The same data with other names for its blocks. */
const renamed = (data: string, f: (l: string[]) => string[]) => { const d = inflateSync(unb64(data)), n = new DataView(d.buffer, d.byteOffset).getUint32(0, true), h = JSON.parse(strFromU8(d.subarray(4, 4 + n))); h.pal = f(h.pal); const e = strToU8(JSON.stringify(h)), o = new Uint8Array(4 + e.length + d.length - 4 - n); new DataView(o.buffer).setUint32(0, e.length, true); o.set(e, 4); o.set(d.subarray(4 + n), 4 + e.length); return b64(deflateSync(o)) }

describe('blueprint files', () => {
  it('come back the way they were written', () => {
    const q = readBrick(writeBrick({ name: 'Tub', text: 'Floats.\nMostly.', clip: small() })); expect(q).toMatchObject({ name: 'Tub', text: 'Floats.\nMostly.', count: 2, strange: [] })
    expect([...q.clip.data]).toEqual([...small().data]); expect(q.clip).toMatchObject({ size: [2, 1, 2], sink: 1, meta: small().meta }); expect(readBrick(packClip(small())).name).toBe('Blueprint'); expect(fileName('Zoë’s  Boat!')).toBe('zoe-s-boat.brick')
  })
  it('say what is wrong with them', () => {
    const good = JSON.parse(writeBrick({ name: 'x', clip: small() })), bad = (o: object | string, m: RegExp) => expect(() => readBrick(typeof o === 'string' ? o : JSON.stringify(o))).toThrow(m)
    bad('', /nothing/); bad('hello', /not a blueprint/); bad('{"a":', /damaged/); bad({ a: 1 }, /not a blueprint/); bad({ ...good, v: 2 }, /newer/); bad({ ...good, data: good.data.slice(0, 24) }, /damaged/); bad({ ...good, data: 'A'.repeat(64) }, /damaged/)
    bad({ ...good, data: packClip({ size: [1, 1, 1], data: Uint16Array.from([SKIP]), meta: [] }) }, /nothing/); bad({ ...good, data: b64(deflateSync(new Uint8Array(41_000_000), { level: 9 })) }, /too large/)
    // Blocks from another version of the game are left out, and it says so.
    const q = readBrick(JSON.stringify({ ...good, data: renamed(good.data, (l) => l.map((k) => (k === 'oak_planks' ? 'from_the_future' : k))) })); expect(q.strange).toEqual(['from_the_future']); expect([...q.clip.data]).toEqual([S('helm', 2), 0, SKIP, 0]); void B
  })
  it('are found behind the pages that show them', () => {
    expect(rawLink('https://github.com/a/b/blob/main/blueprints/x.brick')).toBe('https://raw.githubusercontent.com/a/b/main/blueprints/x.brick'); expect(rawLink(' https://example.com/x.brick ')).toBe('https://example.com/x.brick'); expect(() => rawLink('http://example.com/x')).toThrow(/https/); expect(() => rawLink('x')).toThrow(/link/); expect(() => rawLink('javascript:alert(1)')).toThrow(/https/)
  })
  for (const d of DESIGNS) it(`${d.name} is up to date and fits into the library`, () => {
    const s = file(d.file), q = readBrick(s), c = make(d); expect(q.strange).toEqual([]); expect(q.name).toBe(d.name); expect(q.clip.size).toEqual(c.size); expect(q.clip.data).toEqual(c.data); expect(q.clip.meta).toEqual(JSON.parse(JSON.stringify(c.meta))) // if not: node tools/designs/build.mjs
    expect(q.count).toBeLessThan(MOST); expect(q.data.length).toBeLessThan(160_000); expect(q.clip.data.length).toBeLessThan(400_000); expect(ASSETS.some((a) => a.name === d.name)).toBe(false)
  })
})

describe('the airliner', () => {
  it('stands, folds its wheels in, flies a bend and lands', { timeout: 90000 }, async () => {
    const g = await garage(shelve('airbus-a320'), { before: field(-900) }), { k } = g; k.go(3); whole(g); expect(g.r.box[3] - g.r.box[0]).toBe(53)
    const legs = g.find('hinge'); expect(legs.length).toBe(4)
    const { y, n } = fly(g, 260); g.keys('2'); k.go(3); for (const l of legs) expect(Math.abs(angle(g, l.k))).toBeGreaterThan(85)
    land(g, y, n); expect(all(g)).toBe(n)
  })
  it('lets a ladder down while it stands', async () => {
    const g = await garage(shelve('airbus-a320')), { k } = g; k.go(4); g.drive(); const l = g.find('hinge').find((h) => h.cfg.speed === 60)!; expect(angle(g, l.k)).toBeCloseTo(90); g.keys('5'); k.go(3); expect(angle(g, l.k) || 0).toBeCloseTo(0); g.keys('5'); k.go(3); expect(angle(g, l.k)).toBeCloseTo(90)
  })
})
