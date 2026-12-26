import { MILLS, ROOM } from '../content/blocks'
import { itemInfo } from '../game/items'
import type { Slots } from '../net/codec'
import { useOf } from './uses'
import { fromCannon, HANGS, readShell } from '../weapons/design'
import { calOf, fitsTube, readAmmo, readGun } from '../weapons/guns'
import { MILL_IN } from '../works/makes'
import { BURNS } from '../works/power'

import { isNuke } from '../weapons/nuke'
// What may lie where in a container. The host and everyone's windows go by the same rules.
const maxOf = (id: string) => itemInfo(id)?.max ?? 64

/** How many piles go into a container. */
export const roomIn = (key: string) => ROOM[key] ?? 27
/** May this go into that place of a container? Machines have places for what goes in and what comes out. */
export function takes(key: string, i: number, id: string, items: Slots): boolean {
  if (key.startsWith('furnace')) return i === 0 || (i === 1 && !!BURNS[id])
  if (MILLS.has(key)) return i < MILL_IN
  if (key === 'breech') { const d = readShell(id); return i === 0 ? !!d && fromCannon(d) : id === 'blast_powder' }
  if (key === 'hardpoint') { if (isNuke(id)) return items.every((e, j) => !e || j === i); if (items.some((e, j) => e && j !== i && isNuke(e[0]))) return false; const d = readShell(id); if (!d) return false; let n = 0; items.forEach((e, j) => { const q = e && j !== i && readShell(e[0]); if (q) n += 1 / HANGS[q.size] }); return n + 1 / HANGS[d.size] < 1.001 }
  if (key === 'gun_mount') { if (i === 0) return !!readGun(id); const g = readGun(items[0]?.[0]), a = readAmmo(id), d = readShell(id); return a ? !g || calOf(g) === a.cal : !!d && (g ? g.act === 't' && fitsTube(g, d) : d.drive === 'r' && fromCannon(d)) }
  if (key === 'arm') return i > 0 || !!useOf(id)
  if (key === 'grave') return false
  return true
}
/** How many of something fit in one place of it. */
export const mostIn = (key: string, id: string) => (key === 'hardpoint' ? 1 : maxOf(id))
/** Which places of a container one may take from. Fuel and raw things stay in, unless somebody asks for them. */
export const gives = (key: string, i: number) => (key.startsWith('furnace') ? i === 2 : MILLS.has(key) ? i >= MILL_IN : key !== 'grave' && key !== 'breech' && key !== 'hardpoint' && key !== 'gun_mount' && key !== 'arm')
