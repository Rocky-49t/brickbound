import { ammoId, gunId, GUNS, type Cal, type Gun, type Load } from '../../weapons/guns'
import { shellId, type Shell } from '../../weapons/design'
import type { Cfg } from '../../net/codec'
import type { At, Bench } from './bench'

// What everything in the library that is armed is drawn with.
export const UP = 2, DOWN = 3, EAST = 0, WEST = 1, SOUTH = 4, NORTH = 5, RED = 32, BLUE = 48
/** Paints that go together: the ground, the patches on it, and now and then a third. */
export const CAMO: [string, string, string][] = [['forest', 'umber', 'tan'], ['tan', 'caramel', 'cream'], ['white', 'silver', 'gray'], ['gray', 'charcoal', 'silver'], ['pine', 'forest', 'charcoal'], ['caramel', 'forest', 'umber']]
/** Paint in patches. Give it a place, and it says which color goes there. */
export function camo(b: Bench, [a, c, d]: [string, string, string], wide = 1): (x: number, y: number, z: number) => string {
  const s = b.r.next() * 50; return (x, y, z) => { const X = x / wide, Y = y / wide, Z = z / wide, v = Math.sin(X * 0.95 + Z * 0.42 + s) + Math.sin(Z * 0.88 - X * 0.31 + Y * 0.9 + s * 1.7) + Math.sin(X * 0.5 - Y * 1.2 + s * 2.3) * 0.6; return 'enamel_' + (v > 0.75 ? c : v < -1.35 ? d : a) }
}
export const round = (size: 0 | 1 | 2, fill: Shell['fill'], o: Partial<Shell> = {}) => shellId({ size, fill, fuse: 'i', at: 0, drive: 'n', guide: 'n', ...o })
export const gunOf = (n: string, more: Partial<Gun> = {}): string => gunId({ ...GUNS.find((g) => g[0] === n)![1], ...more })
/** A gun on its mount, with the first belt in it. */
export function mounted(b: Bench, x: number, y: number, z: number, gun: string, ammo: [Cal, Load] | string, v: number = UP, cfg?: Cfg): At { const m = b.put(x, y, z, 'gun_mount', v, cfg); b.note(m, { items: [[gun, 1], [typeof ammo === 'string' ? ammo : ammoId(...ammo), typeof ammo === 'string' ? 16 : 64]] }); return m }
/** Something that carries shells, on the side of a block that `v` points away from. */
export function rack(b: Bench, x: number, y: number, z: number, v: number, shells: string[], cfg?: Cfg): At { const h = b.put(x, y, z, 'hardpoint', v, cfg); b.note(h, { items: shells.map((s): [string, number] => [s, 1]) }); return h }
/** The barrel of a light cannon, out of small blocks, from a breech at (x, y, z) towards the north. It ends in a brake. */
export function slim(b: Bench, x: number, y: number, z: number, n: number, key = 'steel', tip = key) {
  b.put(x, y, z, 'breech', NORTH)
  for (let i = 1; i <= n; i++) { const k = i === n ? tip : key, L: [string, number, number, number, number, number, number, number][] = [[k, 2, 4, 12, 0, 12, 16, 16], [k, 2, 4, 0, 0, 12, 4, 16], [k, 2, 0, 4, 0, 4, 12, 16], [k, 2, 12, 4, 0, 16, 12, 16]]; if (i === n || i === 1) for (const u of [0, 12]) for (const v of [0, 12]) for (const w of i === 1 ? [0, 4, 8, 12] : [4, 12]) L.push([k, 2, u, v, w, u + 4, v + 4, w + 4]); b.small(x, y, z - i, ...L) }
}
/** The barrel of a medium cannon, or with `wide` of a heavy one: rings of blocks around the hole. It points north from a breech at (x, y, z); a wide one has three more breeches above and to the right. */
export function bore(b: Bench, x: number, y: number, z: number, n: number, wall: (ring: number) => string, wide = false) {
  const w = wide ? 2 : 1; for (let i = 0; i < w; i++) for (let j = 0; j < w; j++) b.put(x + i, y + j, z, 'breech', NORTH)
  for (let t = 0; t <= n; t++) for (let i = -1; i <= w; i++) for (let j = -1; j <= w; j++) { const e = i < 0 || i === w, f = j < 0 || j === w; if (e !== f) b.put(x + i, y + j, z - t, wall(t)) }
}
