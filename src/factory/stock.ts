import { CHESTS, chestTwin, defOf, DIR6, MILLS } from '../content/blocks'
import { posKey } from '../engine/world'
import type { V3 } from '../motion/math'
import { fuelOf, SMELT } from '../game/items'
import { accepts } from '../game/recipes'
import type { Slots } from '../net/codec'
import type { Session } from '../net/session'
import { MAKES, MILL_IN } from '../works/makes'
import { SMALL } from '../works/power'
import { gives, mostIn, roomIn, takes } from './slots'

export { gives, mostIn, roomIn, takes }

/** Puts things into the first of these containers with room. Says what is left over. */
export function store(s: Session, boxes: Iterable<V3>, id: string, n: number, wear = 0): number {
  const l = [...boxes]
  for (const fresh of [false, true]) for (const b of l) {
    if (n <= 0) return 0
    const key = defOf(s.world.get(...b)).key, last = key === 'arm' ? 1 : 99, had = s.sim?.stock(...b); if (!had) continue; const it = had.slice(); let any = false
    for (let i = 0; i < it.length && i < last && n > 0; i++) {
      const e = it[i], most = wear ? 1 : mostIn(key, id); if ((e ? wear || e[0] !== id || e[2] || e[1] >= most : !fresh) || !takes(key, i, id, it)) continue
      const g = Math.min(n, most - (e?.[1] ?? 0)); it[i] = wear ? [id, 1, wear] : [id, (e?.[1] ?? 0) + g]; n -= g; any = true
    }
    if (any) s.sim!.restock(...b, it)
  }
  return n
}
/** Hands something to a container the way a belt or an arm does: a machine takes only what it can use, one place for each kind, and fuel goes under the furnace. */
export function feed(s: Session, p: V3, id: string, n: number, wear = 0): number {
  const key = defOf(s.world.get(...p)).key, it = s.sim?.stock(...p)?.slice(); if (!it) return n
  if (!MILLS.has(key) && !key.startsWith('furnace')) { const t = chestTwin(s.world.get, ...p); return store(s, t ? [p, t] : [p], id, n, wear) }
  let i: number
  if (key.startsWith('furnace')) { i = SMELT[id] ? 0 : fuelOf(id) ? 1 : -1; if (i < 0 || (it[i] && it[i]![0] !== id)) return n }
  else { if (!MAKES[key]?.some((r) => r.in.some(([q]) => accepts(q, id)))) return n; i = it.findIndex((e, j) => j < MILL_IN && e?.[0] === id); if (i < 0) i = it.findIndex((e, j) => j < MILL_IN && !e); if (i < 0) return n }
  const had = it[i]?.[1] ?? 0, g = Math.min(n, mostIn(key, id) - had); if (g <= 0) return n
  it[i] = [id, had + g]; s.sim!.restock(...p, it); return n - g
}
/** Would a container take one of these, if it were handed to it? */
export function takesIn(s: Session, p: V3, id: string): boolean {
  const key = defOf(s.world.get(...p)).key, it = s.sim?.stock(...p); if (!it) return false
  if (key.startsWith('furnace')) { const i = SMELT[id] ? 0 : fuelOf(id) ? 1 : -1; return i >= 0 && (!it[i] || (it[i]![0] === id && it[i]![1] < mostIn(key, id))) }
  if (MILLS.has(key)) { if (!MAKES[key]?.some((r) => r.in.some(([q]) => accepts(q, id)))) return false; const e = it.find((e, j) => j < MILL_IN && e?.[0] === id); return e ? e[1] < mostIn(key, id) : it.some((e, j) => j < MILL_IN && !e) }
  const t = chestTwin(s.world.get, ...p), last = key === 'arm' ? 1 : 99
  return [it, t && s.sim!.stock(...t)].some((l) => l?.some((e, i) => i < last && (!e || (e[0] === id && !e[2] && e[1] < mostIn(key, id))) && takes(key, i, id, l)))
}
/** Takes up to `n` of what is asked for out of these containers. Says what it got. */
export function pull(s: Session, boxes: Iterable<V3>, want: (id: string) => boolean, n = 1, any = false): [string, number, number?] | null {
  for (const b of boxes) {
    const key = defOf(s.world.get(...b)).key, had = s.sim?.stock(...b); if (!had) continue
    for (let i = 0; i < had.length; i++) { const e = had[i]; if (!e || (!any && !gives(key, i)) || !want(e[0])) continue; const g = Math.min(n, e[1]), it = had.slice(); it[i] = e[1] > g ? [e[0], e[1] - g, ...(e[2] ? [e[2]] : [])] as [string, number, number?] : null; s.sim!.restock(...b, it); return e[2] ? [e[0], g, e[2]] : [e[0], g] }
  }
  return null
}
/** Looks for something without taking it. */
export function find(s: Session, boxes: Iterable<V3>, want: (id: string) => boolean): string | null { for (const b of boxes) for (const e of s.sim?.stock(...b) ?? []) if (e && want(e[0])) return e[0]; return null }
export function count(s: Session, boxes: Iterable<V3>, want: (id: string) => boolean): number { let n = 0; for (const b of boxes) for (const e of s.sim?.stock(...b) ?? []) if (e && want(e[0])) n += e[1]; return n }

/** Chests and barrels a machine can take from: those beside it, and all aboard as long as the vehicle is small. */
export function near(s: Session, cells: V3[], all = SMALL): V3[] {
  const out = new Map<number, V3>(), w = s.world
  for (const p of cells) for (const [i, j, k] of DIR6) { const q: V3 = [p[0] + i, p[1] + j, p[2] + k]; if (CHESTS.has(defOf(w.get(...q)).key)) out.set(posKey(...q), q) }
  const r = cells.length ? s.rigs.at(cells[0][0], cells[0][2]) : null; if (!r) return [...out.values()]
  const fam = s.rigs.family(s.rigs.root(r)); let n = 0; for (const q of fam) n += s.rigs.of(q).n
  if (n <= all) for (const q of fam) { const c = s.rigs.of(q); for (const key of CHESTS) for (const i of c.list(key)) { const p = c.pos(i) as V3; out.set(posKey(...p), p) } }
  return [...out.values()]
}
