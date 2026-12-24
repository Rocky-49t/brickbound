import { describe, expect, it } from 'vitest'
import { ammoId, calOf, gunId, gunKind, GUNS, pack, pellet, rays, readAmmo, readGun, statsOf, unpack, type Gun } from '../../src/weapons/guns'

describe('guns', () => {
  it('the templates are what the plan says', () => {
    const want: Record<string, [number | null, number, number, number]> = { Pistol: [0, 5, 4, 12], 'Submachine Gun': [0, 3, 11, 30], Rifle: [1, 8, 3, 20], 'Machine Gun': [1, 5, 9, 100], 'Sniper Rifle': [2, 18, 0.8, 5], Shotgun: [3, 2, 1.2, 6], 'Launch Tube': [null, 0, 1, 1] }
    expect(GUNS.map((g) => g[0])).toEqual(Object.keys(want))
    for (const [n, g] of GUNS) { expect(g, n).toBeTruthy(); const s = statsOf(g), [cal, dmg, rate, most] = want[n]; expect(s.cal, n).toBe(cal); expect(Math.round(pellet(s)), n).toBe(dmg); expect(s.rate, n).toBe(rate); expect(s.most, n).toBe(most); expect(gunKind(g)).toBe(n) }
  })
  it('reads only names it would write itself', () => {
    const g = GUNS[0][1]; expect(readGun(gunId({ ...g, name: '  Old <b>Faithful  ' }))?.name).toBe('Old bFaithful'); expect(readGun('gun:csgbpn')).toBeNull(); expect(readGun('gun:zzzzzzz')).toBeNull(); expect(readGun('gun:csgbpns~' + 'x'.repeat(40))).toBeNull(); expect(readGun('gun:csgbpns+lb.i.r.n')).toBeNull()
    expect(readGun(gunId({ ...GUNS[6][1], in: 'lb.i.r.n' }))?.in).toBe('lb.i.r.n'); expect(readGun(gunId({ ...GUNS[6][1], in: 'mb.i.r.n' }))?.in).toBeUndefined()
  })
  it('every combination is sound', () => {
    for (const act of 'shcat') for (const tube of 'smlw') for (const stock of 'gfu') for (const mag of 'ibdl') for (const mat of 'wbsa') for (const extra of 'nsbgl') { const g = readGun(gunId({ act, tube, stock, mag, sight: 'p', extra, mat } as Gun))!, s = statsOf(g); expect(g).toBeTruthy(); expect(s.most).toBeGreaterThan(0); expect(s.rate).toBeGreaterThan(0); expect(s.aim).toBeLessThan(s.hip); expect(s.kick).toBeGreaterThan(0); expect(s.pace).toBeGreaterThan(0.6) }
  })
  it('heavy material kicks less and slows one down', () => { const g = GUNS[2][1], a = statsOf({ ...g, mat: 'a' }), b = statsOf({ ...g, mat: 'b' }); expect(b.kick).toBeLessThan(a.kick * 0.7); expect(b.pace).toBeLessThan(a.pace) })
  it('rounds and magazines are kept as plain numbers', () => { for (const l of ['s', 'p', 'f', 't'] as const) for (const c of [0, 1, 2, 3] as const) { expect(readAmmo(ammoId(c, l))).toEqual({ cal: c, load: l }); expect(unpack(pack(7, l))).toEqual({ n: 7, load: l }) } expect(unpack(undefined).n).toBe(0); expect(calOf(GUNS[6][1])).toBeNull() })
  it('pellets spread the same way everywhere', () => { const a = rays([0, 0, -1], 8, 3, 1234), b = rays([0, 0, -1], 8, 3, 1234); expect(a).toEqual(b); expect(new Set(a.map(String)).size).toBe(8); for (const d of a) expect(Math.acos(-d[2]) * 57.3).toBeLessThanOrEqual(3.01) })
})
