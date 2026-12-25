import { defOf, FLUID, SOLID, variantOf } from '../content/blocks'
import { machineOf, ON } from '../content/machines'
import { isBits, mainOf, readFine } from '../engine/fine'
import { BatchBuilder, keyPos, posKey } from '../engine/world'
import { assetOf } from '../game/editor/assets'
import { rotateClip, SKIP, unpackRel, type Clip } from '../game/editor/ops'
import { unpackClip } from '../game/editor/prefab'
import { isFlag, itemForState, itemInfo } from '../game/items'
import { hitsBody, soft, type Cell } from '../game/placing'
import { MOVERS } from '../motion/groups'
import type { V3 } from '../motion/math'
import type { Meta } from '../net/codec'
import type { Session } from '../net/session'
import { LEAF, leafCells } from '../net/use'
import type { Finds } from './finds'

/** What a Blueprint Table wants to have built: something from the library, or something saved, and where it stands as seen from the table. */
export interface Plan { name: string; id?: string; seed?: number; data?: string; at: V3; turns?: number }
/** Blueprints with more blocks than this are for the editor. */
export const MOST_PLAN = 12000
/** Longer than this a saved build does not fit on a table. */
export const MOST_DATA = 160_000

const clips = new Map<string, Clip>()
/** The blocks of a plan, turned the way it is wanted. */
export function clipOf(p: Plan): Clip | null {
  const t = (p.turns ?? 0) & 3, id = `${p.id ?? p.data}:${p.seed ?? 0}:${t}`; let c = clips.get(id); if (c) return c
  try { c = p.id ? assetOf(p.id)?.make(p.seed ?? 0) : p.data ? unpackClip(p.data) : undefined } catch { return null }
  if (!c) return null
  for (let i = 0; i < t; i++) c = rotateClip(c)
  if (clips.size > 12) clips.delete(clips.keys().next().value!)
  clips.set(id, c); return c
}

/** One thing to be put down: a block, or all of a door or bed. */
export interface Want { cells: Cell[]; meta: [number, Meta][]; /** What it takes, and how many. Nothing for what costs nothing. */ item: string; n: number }
const EARTH = new Set(['grass', 'dirt', 'snowy_grass', 'podzol', 'path', 'farmland', 'coarse'])
/** Ground that makes way for what is wanted there, so that floors need no digging. */
const makesWay = (s: number) => { const d = defOf(s); return soft(s) || !!FLUID[s] || (d.shape === 'cube' && (EARTH.has(d.key) || d.sound === 'sand' || /^(mud|moss|clay|snow|gravel)$/.test(d.key))) }
/** What it takes to put a block down. */
export function costOf(s: number, m?: Meta): [string, number] {
  if (isBits(s)) { const f = m?.bits ? readFine(m.bits) : null, q = f && mainOf(f); return q ? [costOf(q)[0], 1] : ['', 0] }
  const d = defOf(s), v = variantOf(s)
  if (d.key === 'flag') return ['#flag', 1]
  if (EARTH.has(d.key)) return ['dirt', 1]
  const id = itemForState(s); if (!itemInfo(id)) return ['', 0]
  if (d.shape === 'candle') return [id, (v & 3) + 1]
  if (d.shape === 'layer') return [id, (v & 7) + 1]
  if (d.shape === 'cable') { let n = 0; for (let i = 0; i < 6; i++) if (v & (1 << i)) n++; return [id, Math.max(1, n)] }
  return [id, 1]
}
export const isIt = (want: string, id: string) => (want === '#flag' ? isFlag(id) : want === id)
export const wantName = (id: string) => (id === '#flag' ? 'Any flag' : itemInfo(id)?.name ?? id)
/** What is written on a block, without anything that has worth. */
export function bare(m: Meta, key: string): Meta | null {
  const { items: _, tank: _t, fire: _f, heat: _h, cook: _c, at: _a, tie: _i, hook: _o, plan: _p, load: _l, hurt: _u, ...n } = m
  if (n.cfg && (MOVERS.has(key) || key === 'winch')) { const { t: _1, n: _2, out: _3, ...c } = n.cfg; n.cfg = c }
  if (n.cfg && !Object.keys(n.cfg).length) delete n.cfg
  return Object.keys(n).length ? n : null
}
/** Goes through cells and puts together what belongs together, in the order one would build it. */
export function wantsOf(cells: Cell[], meta: { get(k: number): Meta | undefined }): Want[] {
  const at = new Map<number, number>(), done = new Set<number>(), out: Want[] = []; for (const [x, y, z, s] of cells) at.set(posKey(x, y, z), s)
  const w = { get: (x: number, y: number, z: number) => (y < 0 ? 0 : at.get(posKey(x, y, z)) ?? 0) }
  for (const [x, y, z, s] of cells) {
    const k = posKey(x, y, z); if (!s || FLUID[s] || done.has(k)) continue
    const leaf = leafCells(w, x, y, z), l: Cell[] = leaf.length ? leaf.map(([a, b, c]) => [a, b, c, w.get(a, b, c)]) : [[x, y, z, s]], [item, n] = costOf(s, meta.get(k)), notes: [number, Meta][] = []
    for (const c of l) { const q = posKey(c[0], c[1], c[2]), m = meta.get(q); done.add(q); const b = m && bare(m, defOf(c[3]).key); if (b) notes.push([q, b]) }
    out.push({ cells: l, meta: notes, item, n })
  }
  // Solid things first, from the ground up; then what hangs on them or lies on them.
  const rank = (q: Want) => (SOLID[q.cells[0][3]] && defOf(q.cells[0][3]).shape !== 'layer' ? 0 : 1)
  return out.map((q, i) => ({ q, i, r: rank(q) })).sort((a, b) => a.r - b.r || a.q.cells[0][1] - b.q.cells[0][1] || a.i - b.i).map((e) => e.q)
}
/** Everything a plan wants, at its place in the world. */
export function planned(p: Plan, table: V3): Want[] {
  const c = clipOf(p); if (!c) return []
  const o: V3 = [table[0] + p.at[0], table[1] + p.at[1], table[2] + p.at[2]], cells: Cell[] = [], notes = new Map<number, Meta>(), m = new Map(c.meta); let i = 0
  for (let y = 0; y < c.size[1]; y++) for (let z = 0; z < c.size[2]; z++) for (let x = 0; x < c.size[0]; x++, i++) {
    const s = c.data[i]; if (s === SKIP || !s) continue
    const X = o[0] + x, Y = o[1] + y, Z = o[2] + z; if (Y < 1) continue
    cells.push([X, Y, Z, s]); const e = m.get(i)
    if (e) notes.set(posKey(X, Y, Z), e.links ? { ...e, links: e.links.map((k) => { const [a, b, d] = unpackRel(k); return posKey(X + a, Y + b, Z + d) }) } : e)
  }
  return wantsOf(cells, notes)
}
/** How a block compares to the one that is wanted: right, the right one the wrong way round, nothing there yet, or something else in the way. */
export type Fit = 'right' | 'turned' | 'open' | 'other'
export function fit(have: number, want: number): Fit {
  if (have === want) return 'right'
  const a = defOf(have), b = defOf(want)
  if (isBits(want)) return isBits(have) ? 'right' : makesWay(have) ? 'open' : 'other'
  if (b.shape === 'cable') return a.id !== b.id ? (makesWay(have) ? 'open' : 'other') : (have & want & 63) === (want & 63) ? 'right' : 'open'
  if (EARTH.has(b.key) && EARTH.has(a.key)) return 'right'
  if (a.id === b.id) {
    const v = have ^ want; let skip = 0
    if (LEAF.has(b.shape)) skip = 4; else if (b.shape === 'lever' || b.shape === 'button') skip = 8; else if (b.shape === 'crop' || b.sound === 'leaves' || b.shape === 'rocks' || b.shape === 'fluid') skip = 63; else if (b.key === 'rail_switch') skip = 4
    else if (b.shape === 'layer') return variantOf(have) >= variantOf(want) ? 'right' : 'open'
    else if (b.shape === 'candle') return (have & 3) >= (want & 3) ? 'right' : 'open'
    else { const m = machineOf.get(b.key); if (m?.lit) skip = ON[m.turns] }
    return v & ~skip & 63 ? 'turned' : 'right'
  }
  if (a.id && itemForState(have) === itemForState(want) && a.shape === b.shape) return (have ^ want) & 3 ? 'turned' : 'right' // lamps, furnaces, chests side by side
  return makesWay(have) ? 'open' : 'other'
}
/** The worst any cell of it does. */
export function fitOf(get: (x: number, y: number, z: number) => number, q: Want): Fit {
  let r: Fit = 'right'; for (const [x, y, z, s] of q.cells) { const f = fit(get(x, y, z), s); if (f === 'other') return f; if (f === 'open') r = 'open'; else if (f === 'turned' && r === 'right') r = f } return r
}

/** Tables that build by themselves, from what lies in the chests beside them. Runs on the host. */
export class Drafts {
  private t = 0; private known = new Map<number, { p: Plan; wants: Want[]; from: number }>()
  constructor(private s: Session, private finds: () => Finds) {}
  clear() { this.known.clear() }
  step(dt: number) {
    if ((this.t += dt) < 0.2) return; this.t = 0
    for (const k of this.finds().of('blueprint_table')) {
      const p = this.s.meta.get(k)?.plan, at = keyPos(k) as V3; if (!p) { this.known.delete(k); continue }
      if (!this.s.world.has(at[0], at[2]) || this.s.rigs.at(at[0], at[2])) continue
      let e = this.known.get(k); if (e?.p !== p) this.known.set(k, (e = { p, wants: planned(p, at), from: 0 }))
      this.build(at, e.wants)
    }
  }
  /** Something was set going. If it was built after an outline, that outline has done its work, and must not come back around it. */
  gone(cells: number[]) {
    const own = new Set(cells), l: [number, Meta | null][] = []
    for (const [k, e] of this.known) if (e.wants.some((q) => q.item === 'helm' && own.has(posKey(...(q.cells[0].slice(0, 3) as V3))))) { const { plan: _, ...m } = this.s.meta.get(k) ?? {}; this.known.delete(k); l.push([k, Object.keys(m).length ? m : null]) }
    if (l.length) this.s.worldMeta(l)
  }
  private build(at: V3, wants: Want[]) {
    const S = this.s, w = S.world, sim = S.sim; if (!sim) return
    const boxes: V3[] = []; for (const [i, j, k] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) { const b: V3 = [at[0] + i, at[1] + j, at[2] + k]; if (sim.stock(...b) && !sim.busy(...b) && !defOf(w.get(...b)).key.startsWith('furnace')) boxes.push(b) }
    if (!boxes.length) return
    let left = 3
    for (const q of wants) {
      const c0 = q.cells[0]; if (!w.has(c0[0], c0[2])) continue
      const f = fitOf(w.get, q); if (f === 'right' || f === 'other') continue
      if (f === 'open' && q.item && !this.take(boxes, q.item, q.n, true)) continue
      if ([...S.players.values()].some((p) => hitsBody(w, q.cells, { x: p.x, y: p.y, z: p.z, w: 0.6, h: 1.8 }))) continue
      if (f === 'open' && q.item) this.take(boxes, q.item, q.n)
      if (q.meta.length) S.worldMeta(q.meta)
      const b = new BatchBuilder(w); for (const c of q.cells) b.set(...c); S.worldEdit(b.build(w))
      const [x, y, z, s] = c0; S.all({ t: 'puff', x: x + 0.5, y: y + 0.5, z: z + 0.5, k: 'place', s })
      if (!--left) return
    }
  }
  private take(boxes: V3[], item: string, n: number, look = false): boolean {
    let need = n
    for (const b of boxes) {
      const l = this.s.sim!.stock(...b); if (!l) continue; let s: typeof l | null = null
      for (let i = 0; i < l.length && need > 0; i++) { const e = l[i]; if (!e || !isIt(item, e[0])) continue; const g = Math.min(need, e[1]); need -= g; if (!look) { s ??= l.slice(); s[i] = e[1] > g ? [e[0], e[1] - g, e[2]] : null } }
      if (s) this.s.sim!.restock(...b, s); if (need <= 0) return true
    }
    return need <= 0
  }
}
