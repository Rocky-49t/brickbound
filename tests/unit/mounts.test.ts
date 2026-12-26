import { describe, expect, test } from 'vitest'
import { appendFileSync } from 'node:fs'
import { B, S } from '../../src/content/blocks'
import { posKey } from '../../src/engine/world'
import type { V3 } from '../../src/motion/math'
import { ammoId, gunId, GUNS, pack, readGun, statsOf, unpack } from '../../src/weapons/guns'
import { shellId } from '../../src/weapons/design'
import { SWIVEL } from '../../src/weapons/pose'
import { shop } from './rigkit'

const log = (...a: unknown[]) => { if (process.env.OUT) appendFileSync(process.env.OUT, a.join(' ') + '\n') }
const gun = (n: string) => gunId(GUNS.find((g) => g[0] === n)![1]), Y = 64
async function range(rules: object = {}) {
  const k = await shop(); Object.assign(k.s.game.rules, rules); let id = 1; const hits: [any, number][] = []
  k.s.sim.mobs.strike = (m: any, n: number) => { hits.push([m, n]); if (m.hurtT > 0) return false; m.hp -= n; if (m.hp <= 0) k.s.sim.mobs.list.delete(m.id); return true }
  const mob = (x: number, y: number, z: number, o: any = {}) => { const m: any = { id: id++, kind: 'zombie', def: { gait: 'walk', mood: 'hostile', hp: 20 }, x, y, z, vx: 0, vz: 0, w: 0.6, h: 1.9, hp: 20, hurtT: 0, angry: 0, foe: null, tame: false, ...o }; k.s.sim.mobs.list.set(m.id, m); return m }
  const player = (pid: number, name: string, x: number, y: number, z: number) => { const p: any = { pid, name, role: 'member', x, y, z, flags: 0, size: 1, held: '' }; k.s.players.set(pid, p); return p }
  k.build((p) => { for (let x = -40; x <= 40; x++) for (let z = -90; z <= 10; z++) p(x, Y - 1, z, B.stone) }); k.load(0, -60, 3); k.go(0.1)
  return { k, mob, player, hits, M: k.works.arms!.mounts, K: k.works, said: (t: string) => k.s.log.filter((m: any) => m.t === t) }
}

describe('guns', () => {
  test('a rifle hits what is ahead, the head harder, and never the one who fires', async () => {
    const { k, mob, player, hits, M, said } = await range(), p = player(5, 'Ann', 0.5, Y, 0.5), g = gun('Rifle'); p.held = g; const m = mob(0.5, Y, -20)
    M.fire(p, { g, l: 's', o: [0.5, Y + 1.1, 0.5], d: [0, 0, -1], s: 1, w: 0 }); k.go(0.5); expect(hits.length).toBe(1); expect(hits[0][1]).toBe(8); expect(m.hp).toBe(12)
    M.fire(p, { g, l: 's', o: [0.5, Y + 1.78, 0.5], d: [0, 0, -1], s: 1, w: 0 }); k.go(0.5); expect(hits[1][1]).toBeCloseTo(13.6, 1); expect(said('shot').length).toBe(2); expect(k.s.said.length).toBe(2)
    // What one does not hold does not fire, and nothing fires twice as fast as it can.
    M.fire(p, { g: gun('Pistol'), o: [0.5, Y + 1, 0.5], d: [0, 0, -1] }); for (let i = 0; i < 6; i++) M.fire(p, { g, o: [0.5, Y + 5, 0.5], d: [0, 1, 0] }); expect(said('shot').length).toBeLessThan(6)
  })
  test('buckshot counts as one hit, and does little far away', async () => {
    const { k, mob, player, hits, M } = await range(), p = player(5, 'Ann', 0.5, Y, 0.5), g = gun('Shotgun'); p.held = g; mob(0.5, Y, -4, { hp: 90 }); M.fire(p, { g, o: [0.5, Y + 1.1, 0.5], d: [0, 0, -1], s: 7, w: 0 }); k.go(0.5); expect(hits.length).toBe(1); expect(hits[0][1]).toBeGreaterThan(10)
    k.s.sim.mobs.list.clear(); mob(0.5, Y, -40, { hp: 90 }); k.go(1); M.fire(p, { g, o: [0.5, Y + 1.1, 0.5], d: [0, 0, -1], s: 7, w: 0 }); k.go(0.8); log('far buckshot', hits[1]?.[1]); expect(hits[1]?.[1] ?? 0).toBeLessThan(4)
  })
  test('walls stop bullets, piercing rounds go through thin ones, and rounds wear a wall down', async () => {
    const { k, mob, player, hits, M } = await range(), p = player(5, 'Ann', 0.5, Y, 0.5), g = gun('Rifle'); p.held = g; mob(0.5, Y, -20, { hp: 500 }); k.build((q) => { for (let y = 0; y < 3; y++) for (let x = -1; x < 3; x++) q(x, Y + y, -10, B.planks ?? S('oak_planks', 0)) })
    const shoot = (l: string) => { M.fire(p, { g, l, o: [0.5, Y + 1.1, 0.5], d: [0, 0, -1], s: 1, w: 0 }); k.go(0.4) }
    shoot('s'); expect(hits.length).toBe(0); shoot('p'); expect(hits.length).toBe(1); let n = 0; while (k.w.get(0, Y + 1, -10) && n++ < 40) shoot('s'); log('planks took', n); expect(n).toBeGreaterThan(3); expect(n).toBeLessThan(20)
  })
  test('where weapons only work against creatures, nothing breaks and nobody is hurt', async () => {
    const { k, player, M } = await range({ weapons: 'creatures' }), p = player(5, 'Ann', 0.5, Y, 0.5), g = gun('Machine Gun'); p.held = g; player(6, 'Ben', 0.5, Y, -8); k.build((q) => q(0, Y + 1, -12, S('glass', 0))); for (let i = 0; i < 20; i++) { M.fire(p, { g, o: [0.5, Y + 1.1, 0.5], d: [0, 0, -1], s: i, w: 0 }); k.go(0.15) } expect(k.key(0, Y + 1, -12)).toBe('glass'); expect(k.s.said.length).toBe(0)
  })
})

describe('gun mounts', () => {
  test('fires on a signal, loads itself from its box, and stops when that is empty', async () => {
    const { k, said, K } = await range({ mode: 'survival', freefuel: false }), at: V3 = [0, Y, 0], q = posKey(...at); k.build((p) => { p(...at, S('gun_mount', 2)); p(0, Y, 2, S('lever', 0)) })
    k.setMeta([[q, { items: [[gun('Rifle'), 1], [ammoId(1), 25]] }]]); k.s.worldMeta([[posKey(0, Y, 2), { links: [q], ends: [['', '']] }]]); k.go(4); expect(said('shot').length).toBe(0); expect(k.meta.get(q)!.items![1]![1]).toBe(5); expect(unpack(k.meta.get(q)!.items![0]![2]).n).toBe(20)
    k.build((p) => p(0, Y, 2, S('lever', 8))); k.go(14); log('shots', said('shot').length); expect(said('shot').length).toBe(25); expect(k.meta.get(q)!.items![1]).toBeNull(); expect(K.signals!.output(q, 'empty')).toBe(100); expect(said('shot')[0].d[2]).toBeLessThan(-0.99)
  })
  test('a targeting block beside it finds a zombie, turns the gun and fires, but only at what it may', async () => {
    const { k, mob, player, said, hits, K } = await range(), q = posKey(0, Y + 1, 0), t = posKey(1, Y + 1, 0); player(2, 'Ben', 8.5, Y, 6.5); k.build((p) => { p(0, Y, 0, B.stone); p(1, Y, 0, B.stone); p(0, Y + 1, 0, S('gun_mount', 2)); p(1, Y + 1, 0, S('targeting', 2)) })
    k.setMeta([[q, { items: [[gun('Machine Gun'), 1], null] }]]); k.go(6); expect(said('shot').length).toBe(0)
    const m = mob(-9, Y, 14); k.go(2.5); log('machine gun', said('shot').length, 'hits', hits.length, 'yaw', K.signals!.vals.get(q + SWIVEL)); expect(m.hp).toBeLessThanOrEqual(0); expect(Math.abs(Math.abs(K.signals!.vals.get(q + SWIVEL)!) - 145)).toBeLessThan(6)
    const n = said('shot').length; mob(9, Y, 9, { def: { gait: 'walk', mood: 'passive', hp: 10 } }); k.go(2); expect(said('shot').length).toBe(n)
    k.setMeta([[t, { cfg: { people: true, spare: 'ben' } }]]); k.go(2); expect(said('shot').length).toBe(n); k.setMeta([[t, { cfg: { people: true } }]]); k.go(2); expect(said('shot').length).toBeGreaterThan(n); expect(k.s.said.length).toBeGreaterThan(0)
  })
  test('it shoots down a nuclear bomb that falls, which then does not go off, but leaves those of friends alone', async () => {
    const { k, said, K } = await range({ nukes: 'on' }), q = posKey(0, Y + 1, 0), t = posKey(1, Y + 1, 0), N = K.nukes!; k.s.save = async () => {}; k.build((p) => { p(0, Y, 0, B.stone); p(1, Y, 0, B.stone); p(0, Y + 1, 0, S('gun_mount', 2)); p(1, Y + 1, 0, S('targeting', 2)) })
    const went = (what: string) => k.s.log.filter((m: any) => m.t === 'nuke' && m.do === what).length; k.setMeta([[q, { items: [[gun('Machine Gun'), 1], null] }], [t, { cfg: { shells: true, spare: 'ben' } }]]); k.go(1)
    const f = N.launch('nuke:t.g.p', [6, Y + 45, -14], [0, 0, 0], { armed: true, by: 'Ben' })!; k.go(2); expect(said('shot').length).toBe(0); N.list.delete(f.id)
    N.launch('nuke:t.g.p', [6, Y + 45, -14], [0, 0, 0], { armed: true, by: 'Zed' }); k.go(9); log('bomb shot at', said('shot').length, 'left', N.list.size); expect(went('shot')).toBe(1); expect(went('go')).toBe(0); expect(N.list.size).toBe(0)
  })
  test('it leads somebody who runs', async () => {
    const { k, mob, hits, said } = await range(), q = posKey(0, Y + 1, 0); k.build((p) => { p(0, Y, 0, B.stone); p(0, Y + 1, 0, S('gun_mount', 2)); p(1, Y + 1, 0, S('targeting', 2)) }); k.setMeta([[q, { items: [[gun('Rifle'), 1], null] }]]); k.go(2)
    const m = mob(-18, Y, -34, { vx: 6, hp: 1000 }); k.go(5, () => { m.x += 6 / 60 }); log('runner', hits.length, 'of', said('shot').length); expect(hits.length).toBeGreaterThan(said('shot').length * 0.55); expect(said('shot').length).toBeGreaterThan(6)
  })
  test('turrets are off where the rules say so', async () => { const { k, mob, said } = await range({ turrets: 'off' }), q = posKey(0, Y, 0); k.build((p) => { p(0, Y, 0, S('gun_mount', 2)); p(1, Y, 0, S('targeting', 2)) }); k.setMeta([[q, { items: [[gun('Rifle'), 1], null] }]]); mob(0, Y, -9); k.go(3); expect(said('shot').length).toBe(0) })
  test('an incoming shell is shot down', async () => {
    const { k, said, K } = await range(), q = posKey(0, Y + 2, 0); k.build((p) => { p(0, Y, 0, B.stone); p(0, Y + 1, 0, B.stone); p(0, Y + 2, 0, S('gun_mount', 2)); p(1, Y + 2, 0, S('targeting', 2)) }); k.setMeta([[q, { items: [[gunId({ ...readGun(gun('Machine Gun'))!, mag: 'l' }), 1], null] }], [posKey(1, Y + 2, 0), { cfg: { shells: true, mobs: false, range: 90 } }]]); k.go(2); let down = 0
    for (let i = 0; i < 4; i++) { K.arms!.rounds.launch('shell:lb.i.r.n', [3 * i - 4, Y + 14, -85], [0, -2, 18]); const b = said('boom').length; k.go(6); const e = said('boom')[b]; if (e && Math.hypot(e.x, e.z) > 9) down++ } log('shot down', down, 'with', said('shot').length); expect(down).toBeGreaterThan(1)
  })
  test('every gun on a mount has a number of rounds that fits into what is kept', () => { for (const [, g] of GUNS) { const s = statsOf(g); expect(unpack(pack(s.most, 'f'))).toEqual({ n: s.most, load: 'f' }) } })
})

describe('grenades', () => {
  test('a light shell thrown by hand goes off where it lands, a rocket or a mine cannot be thrown', async () => {
    const { k, player } = await range(), p = player(5, 'Ann', 0.5, Y, 0.5), A = k.works.arms!, id = shellId({ size: 0, fill: 'b', fuse: 'i', at: 0, drive: 'n', guide: 'n' }), throwIt = (q: string) => A.lob(p, { id: q, o: [0.5, Y + 1.6, 0], v: [0, 5, -16] })
    throwIt(shellId({ size: 0, fill: 'b', fuse: 'i', at: 0, drive: 'r', guide: 'n' })); throwIt(shellId({ size: 1, fill: 'b', fuse: 'i', at: 0, drive: 'n', guide: 'n' })); throwIt(shellId({ size: 0, fill: 'b', fuse: 'n', at: 0, drive: 'n', guide: 'n' })); expect(A.rounds.list.size).toBe(0)
    throwIt(id); expect(A.rounds.list.size).toBe(1); k.go(3); expect(A.rounds.list.size).toBe(0); let gone = 0, z0 = 0; for (let x = -4; x <= 4; x++) for (let z = -40; z <= 0; z++) if (!k.w.get(x, Y - 1, z)) { gone++; z0 += z } expect(gone).toBeGreaterThan(0); expect(z0 / gone).toBeLessThan(-8)
  })
})
