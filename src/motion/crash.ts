import { BOXES, defOf, FLUID, SOLID } from '../content/blocks'
import { dropsOf, mineOf } from '../content/survival'
import { BatchBuilder, keyPos, posKey } from '../engine/world'
import type { Meta } from '../net/codec'
import type { Player, Session } from '../net/session'
import { DIR, gather } from './gather'
import { add, dot, len, mul, sub, type V3 } from './math'
import type { Cell } from '../game/placing'
import { bare } from '../works/plans'
import type { Rig } from './rigs'

/** Slower than this nothing breaks, in blocks a second. */
export const SAFE = 14
/** No crash breaks more blocks than this at once. The rest comes down in pieces. */
export const MOSTLOST = 500
/** What share of a vehicle a crash wrecks: nothing at a run, a dent in town, most of a plane that dives into the ground. */
export const wreckage = (v: number) => (v <= SAFE ? 0 : Math.min(1, ((v - SAFE) / 36) ** 1.4))
const TOOL = { kind: 'pick', tier: 'diamond' }
/** How much it takes to break a block out of a vehicle. The helm lasts, so that it can still be driven. */
export const holdOf = (s: number) => { const d = defOf(s), h = mineOf(d).hard; return d.key === 'helm' ? 14 : h < 0 ? 1e9 : 0.4 + Math.min(12, h) * 0.55 }

/** What happens when something that moves hits something else hard. */
export class Crashes {
  /** Hits being added up: a stop takes a few steps. */
  private open = new Map<number, { v: V3; most: number; at: V3; t: number }>()
  private last = new Map<number, number>()
  /** Pieces that lie about, and for how long. */
  private litter = new Map<number, number>()
  constructor(private s: Session) {}

  /** On the computer that moves it: speed was lost, by a push in this direction. */
  felt(r: Rig, lost: number, way: V3) {
    // Added up by direction: shaking to and fro is not a crash.
    const o = this.open.get(r.id), v = mul(way, lost); if (!o) this.open.set(r.id, { v, most: lost, at: this.struck(r, way), t: 0.1 })
    else { if (lost > o.most) { o.most = lost; o.at = this.struck(r, way) } o.v = add(o.v, v) }
  }
  /** Where it was pushed, in the yard: the middle of the blocks that press against something on that side, or of those that stick out the furthest. */
  private struck(r: Rig, way: V3): V3 {
    const S = this.s, w = S.world, c = S.rigs.of(r), all = S.rigs.family(r), others = [...S.rigs].filter((o) => !all.includes(o) && len(sub(o.middle(), r.middle())) < o.radius + r.radius + 2)
    const solid = (p: V3) => !!SOLID[w.get(Math.floor(p[0]), Math.floor(p[1]), Math.floor(p[2]))]
    let n = 0, far = -1e9, m = 0; const a: V3 = [0, 0, 0], b: V3 = [0, 0, 0]
    for (let i = 0; i < c.n; i++) {
      const y = c.mid(i), q = r.real(...y), t: V3 = [q[0] - way[0] * 0.8, q[1] - way[1] * 0.8, q[2] - way[2] * 0.8], out = -dot(q, way)
      if (solid(t) || others.some((o) => solid(o.local(...t)))) { n++; for (let k = 0; k < 3; k++) a[k] += y[k] }
      if (out > far + 0.5) { far = out; m = 0; b[0] = b[1] = b[2] = 0 }
      if (out > far - 0.5) { m++; for (let k = 0; k < 3; k++) b[k] += y[k] }
    }
    return n ? mul(a, 1 / n) : mul(b, 1 / Math.max(1, m))
  }
  update(dt: number) {
    for (const [id, o] of this.open) if ((o.t -= dt) <= 0) { this.open.delete(id); const v = len(o.v); if (v > 6) this.s.send({ t: 'crash', id, v: Math.round(v * 10) / 10, at: o.at.map((n) => Math.round(n * 100) / 100) }) }
  }
  /** Host: somebody's computer says that its vehicle hit something. */
  hit(p: Player, m: any) {
    const S = this.s, r = S.rigs.get(m.id | 0), v = Math.min(60, +m.v), a = m.at as V3; if (!r || !(v > 5) || !Array.isArray(a) || a.length !== 3 || !a.every(Number.isFinite) || (r.owner || S.pid) !== p.pid) return
    const now = performance.now(); if (now - (this.last.get(r.id) ?? -1e9) < 350) return; this.last.set(r.id, now)
    const q = r.real(...a); S.all({ t: 'crash', id: r.id, v, x: q[0], y: q[1], z: q[2] })
    if (S.game.rules.crashdamage !== false && !S.env.locked && v > SAFE && r.kind !== 'part') { const w = wreckage(v), n = S.rigs.of(r).n; this.smash(r, a, w * Math.min(n, 900) * 0.9, v, Math.round(Math.max(0, w - 0.2) * 9 * Math.min(1, n / 80))) }
  }
  /** Breaks blocks around a place, the nearest first, for as long as the strength lasts, and tears it apart where it is thinnest. What then hangs on nothing falls off. */
  smash(r: Rig, at: V3, force: number, v = 20, tears = 0): number {
    const c = this.s.rigs.of(r), l: [number, number][] = []
    for (let i = 0; i < c.n; i++) { const m = c.mid(i), d = len(sub(m, at)); if (d < 7 || force > 40) l.push([d + (posKey(...c.pos(i)) % 7) * 0.06, i]) }
    l.sort((a, b) => a[0] - b[0])
    const gone: [V3, number][] = [], done = new Set<number>(), take = (i: number) => { done.add(i); gone.push([c.pos(i), c.st[i]]) }
    for (const [, i] of l) {
      if (gone.length >= MOSTLOST || force <= 0) break
      const h = holdOf(c.st[i]); if (h > force) { force -= h * 0.25; continue } // it dents and holds
      force -= h; take(i)
    }
    for (const i of tears ? this.seams(r, tears) : []) if (!done.has(i)) take(i)
    return this.pluck(r, gone, v)
  }
  /** Takes these blocks out of something that moves. What then hangs on nothing falls off, as wreckage. */
  pluck(r: Rig, gone: [V3, number][], v = 20, share = 1): number {
    if (!gone.length) return 0
    const S = this.s, w = S.world, b = new BatchBuilder(w), meta: [number, Meta | null][] = [], near: V3[] = []
    for (const [p, s] of gone) {
      b.set(...p, 0); const k = posKey(...p), m = S.meta.get(k); if (m) { meta.push([k, null]); if (BOXES.has(defOf(s).key) && m.items) for (const e of m.items) if (e) S.spill(e[0], e[1], p[0] + 0.5, p[1] + 0.5, p[2] + 0.5, 0, 2, 0, 0, e[2]) }
      for (const [x, y, z] of DIR) near.push([p[0] + x, p[1] + y, p[2] + z])
    }
    const survival = S.game.rules.mode === 'survival', heap = new Map<string, { id: string; n: number; q: V3 }>()
    gone.forEach(([p, s], i) => { const q = r.real(p[0] + 0.5, p[1] + 0.5, p[2] + 0.5); if (i < 10) S.all({ t: 'puff', x: q[0], y: q[1], z: q[2], k: 'dig', s }); if (survival && Math.random() < share) for (const [id, n] of dropsOf(s, TOOL)) { const o = heap.get(id); if (o && gone.length > 30) o.n += n; else heap.set(gone.length > 30 ? id : id + ' ' + i, { id, n, q }) } })
    for (const { id, n, q } of heap.values()) for (let k = n; k > 0; k -= 64) S.spill(id, Math.min(64, k), ...q, Math.random() * 2 - 1, 2 + v * 0.06, Math.random() * 2 - 1)
    this.recall(r, gone)
    S.worldEdit(b.build(w)); if (meta.length) S.worldMeta(meta)
    this.split(r, near)
    // What is left of something small without its helm is a wreck like the rest.
    const left = S.rigs.of(r); if (r.kind === 'craft' && left.n && left.n <= 30 && !left.list('helm').length) { r.kind = 'wreck'; S.fleet?.tell(r) }
    return gone.length
  }
  /** Thin places far from the ends, where something breaks in two: a wing at its root, a tail behind the cabin. */
  private seams(r: Rig, most: number): number[] {
    const c = this.s.rigs.of(r), all: { a: number; p: number; n: number }[] = [], out: number[] = []
    for (let a = 0; a < 3; a++) {
      const rows = new Map<number, number>(); for (let i = 0; i < c.n; i++) { const p = c.pos(i)[a]; rows.set(p, (rows.get(p) ?? 0) + 1) }
      let under = 0; for (const [p, n] of [...rows].sort((x, y) => x[0] - y[0])) { if (Math.min(under, c.n - under - n) > Math.max(4, c.n * 0.06) && n < Math.max(8, c.n * 0.12)) all.push({ a, p, n }); under += n }
    }
    const got: typeof all = []; all.sort((x, y) => x.n * (0.6 + Math.random() * 0.8) - y.n * (0.6 + Math.random() * 0.8))
    for (const s of all) { if (got.length >= most) break; if (!got.some((g) => g.a === s.a && Math.abs(g.p - s.p) < 4)) got.push(s) }
    for (let i = 0; i < c.n; i++) { const p = c.pos(i); if (got.some((g) => p[g.a] === g.p) && holdOf(c.st[i]) < 10) out.push(i) }
    return out
  }
  /** Notes what is missing, so that the Wrench can show it and put it back. */
  private recall(r: Rig, gone: [V3, number][]) {
    if (r.kind !== 'craft' || !gone.length) return; const S = this.s, l = new Map<number, number>(), notes = new Map((r.cfg.notes as [number, Meta][] | undefined) ?? []), had = (r.cfg.lost as number[] | undefined) ?? []
    for (let i = 0; i < had.length; i += 4) if (!S.world.get(had[i], had[i + 1], had[i + 2])) l.set(posKey(had[i], had[i + 1], had[i + 2]), had[i + 3])
    for (const [p, s] of gone) { const k = posKey(...p), m = S.meta.get(k), b = m && bare(m, defOf(s).key); l.set(k, s); if (b) notes.set(k, b); else notes.delete(k) }
    const keep = [...l].slice(-600); r.cfg.lost = keep.flatMap(([k, s]) => [...keyPos(k), s]); const n = keep.filter(([k]) => notes.has(k)).map(([k]) => [k, notes.get(k)!]); if (n.length) r.cfg.notes = n; else delete r.cfg.notes
    S.fleet?.tell(r)
  }
  /** Host: puts back what is missing, as far as it is asked for and holds on to something. */
  mend(r: Rig, keys: number[]) {
    const S = this.s, w = S.world, want = new Set(keys), had = (r.cfg.lost as number[] | undefined) ?? [], notes = new Map((r.cfg.notes as [number, Meta][] | undefined) ?? []); let left: Cell[] = []
    for (let i = 0; i < had.length; i += 4) if (!w.get(had[i], had[i + 1], had[i + 2])) left.push([had[i], had[i + 1], had[i + 2], had[i + 3]])
    const b = new BatchBuilder(w), meta: [number, Meta | null][] = [], put = new Set<number>()
    for (let any = true; any;) {
      any = false
      for (const c of left) { const k = posKey(c[0], c[1], c[2]); if (!want.has(k) || put.has(k) || !DIR.some(([i, j, l]) => w.get(c[0] + i, c[1] + j, c[2] + l) || put.has(posKey(c[0] + i, c[1] + j, c[2] + l)))) continue; put.add(k); b.set(...c); const m = notes.get(k); if (m) meta.push([k, m]); any = true }
    }
    if (!put.size) return
    if (meta.length) S.worldMeta(meta); S.worldEdit(b.build(w)); left = left.filter((c) => !put.has(posKey(c[0], c[1], c[2])))
    if (left.length) { r.cfg.lost = left.flat(); r.cfg.notes = [...notes].filter(([k]) => !put.has(k)) } else { delete r.cfg.lost; delete r.cfg.notes }
    S.fleet?.tell(r)
  }
  /** Lets go of everything that is no longer joined to the main part. `near` are places next to which something was taken away. */
  split(r: Rig, near: V3[]) {
    const S = this.s, w = S.world, seen = new Set<number>(), parts: { cells: number[]; box: number[]; main: boolean }[] = []
    for (const p of near) {
      const k = posKey(...p), s = w.get(...p); if (!s || FLUID[s] || seen.has(k) || S.rigs.at(p[0], p[2]) !== r) continue
      const f = gather(w, S.meta, [p]); for (const c of f.cells) seen.add(c)
      parts.push({ cells: f.cells, box: f.box, main: f.cells.some((c) => defOf(w.get(...keyPos(c))).key === 'helm') })
    }
    if (parts.length < 2) return
    parts.sort((a, b) => +b.main - +a.main || b.cells.length - a.cells.length)
    let n = 0
    this.recall(r, parts.slice(1).flatMap((q) => q.cells.slice(0, 400).map((k): [V3, number] => [keyPos(k) as V3, w.get(...keyPos(k))])))
    for (const q of parts.slice(1)) {
      if (q.cells.length < 2 || ++n > 8 || !this.shed(r, q.cells, q.box)) this.crumble(r, q.cells)
    }
  }
  /** Too small to lie about: it falls apart. */
  private crumble(r: Rig, cells: number[]) {
    const S = this.s, b = new BatchBuilder(S.world), meta: [number, null][] = [], survival = S.game.rules.mode === 'survival'
    for (const k of cells) { const p = keyPos(k), s = S.world.get(...p); b.set(...p, 0); if (S.meta.has(k)) meta.push([k, null]); if (survival) for (const [id, n] of dropsOf(s, TOOL)) S.spill(id, n, p[0] + 0.5, p[1] + 0.5, p[2] + 0.5) }
    if (cells.length) { const p = keyPos(cells[0]), q = r.real(p[0] + 0.5, p[1] + 0.5, p[2] + 0.5); S.all({ t: 'puff', x: q[0], y: q[1], z: q[2], k: 'dig', s: S.world.get(...p) }) }
    S.worldEdit(b.build(S.world)); if (meta.length) S.worldMeta(meta)
  }
  /** Makes a thing of its own out of a piece, which goes on moving the way it was. */
  private shed(r: Rig, cells: number[], box: number[]): Rig | null {
    const mid: V3 = [(box[0] + box[3]) / 2, (box[1] + box[4]) / 2, (box[2] + box[5]) / 2], P = r.real(...mid), f = this.s.fleet
    return f?.lift(cells, box, { kind: 'wreck', p: P, q: [...r.O], v: r.speedAt(...P), w: [...r.w], by: r.by, name: undefined }) ?? null
  }
  /** Host: small wreckage that lies still disappears after a while. */
  tidy(dt: number) {
    for (const r of [...this.s.rigs]) {
      if (r.kind !== 'wreck' || r.parent) { this.litter.delete(r.id); continue }
      const t = (this.litter.get(r.id) ?? 0) + dt; this.litter.set(r.id, t)
      if (this.s.rigs.of(r).n > 30 || t < 180) continue
      this.litter.delete(r.id); const c = this.s.rigs.of(r); this.crumble(r, Array.from({ length: c.n }, (_, i) => posKey(...c.pos(i))))
    }
  }
  clear() { this.open.clear(); this.last.clear(); this.litter.clear() }
}
