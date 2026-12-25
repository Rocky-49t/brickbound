import { B, BOXES, chestTwin, defOf, DIR6, ROT_DIR, SOLID, variantOf } from '../content/blocks'
import { inYard, keyPos, posKey } from '../engine/world'
import { spin, type V3 } from '../motion/math'
import type { Session } from '../net/session'
import type { Works } from '../works/works'
import { feed, pull } from './stock'

export const BELT = B.belt >> 6, CHUTE = B.chute >> 6
/** How close things follow each other, how many a belt takes out of a chest at once, and blocks a second. */
const GAP = 0.32, LOAD = 4, SPEED = 2, FALL = 4
/** How high above the floor of its cell a belt runs. */
export const DECK = 5 / 16
/** A pile on its way: how far it is through its cell, 0 to 1, and the side it came in from, or −1 if it was put there. */
export interface Cargo { n: number; id: string; c: number; w: number; t: number; from: number; /** What is still to be made up for after the host corrected its place. */ off: V3 | null }
/** Where a cell sends what is on it. */
export interface Route {
  belt: boolean
  /** The way it goes, one of DIR6, and whether it rises (1) or falls (2). */
  d: number; form: number
  /** The next belt or chute, where on it things arrive, and from which side. */
  next: number; t0: number; from: number
  /** A container at its end, one that it takes from, and a belt that a chute takes from. */
  dock: V3 | null; src: V3 | null; tap: number
  /** Things fall off its end; a chute collects what lies in front of its mouth. */
  open: boolean; mouth: V3 | null
}
type Line = [n: number, k: number, id: string, c: number, t: number, from: number, w: number]
export const formOf = (s: number) => (variantOf(s) >> 2) & 3
export const wayOf = (s: number) => ROT_DIR[variantOf(s) & 3]
/** A chute never points up. */
const downOf = (s: number) => { const v = variantOf(s) & 7; return v === 2 || v > 5 ? 3 : v }

/** Everything on belts and in chutes. Everyone moves it along by the same rules; the host says what comes on and what goes off. */
export class Belts {
  cells = new Map<number, Cargo[]>()
  private where = new Map<number, number>()
  private routes = new Map<number, Route>()
  private mouths = new Map<number, number>(); private mapped = false
  /** How far each belt has turned, for whoever draws it. */
  rolls = new Map<number, number>()
  private seq = 1; private now = 0; private slow = 0; private told = 0; private wait = new Map<number, number>()
  private out: { on: Line[]; off: number[]; n: number[] } = { on: [], off: [], n: [] }
  constructor(private W: Works, private s: Session) {}
  private get w() { return this.s.world }
  private get host() { return !!this.W.signals }

  // ------------------------------------------------------------ keeping
  clear() { this.cells.clear(); this.where.clear(); this.routes.clear(); this.mouths.clear(); this.mapped = false; this.back = null; this.rolls.clear(); this.wait.clear(); this.out = { on: [], off: [], n: [] } }
  /** After the world was read: what was on the belts lies in their data. */
  load() {
    this.clear()
    for (const key of ['belt', 'chute']) for (const k of this.W.finds.of(key)) for (const [id, c, t, from, w] of this.s.meta.get(k)?.load ?? []) this.place({ n: this.seq++, id, c, w: w ?? 0, t, from, off: null }, k)
  }
  /** Before the world is written down. */
  stow() {
    const M = this.s.meta
    for (const [k, m] of M) if (m.load && !this.cells.get(k)?.length) { const { load: _, ...rest } = m; if (Object.keys(rest).length) M.set(k, rest); else M.delete(k) }
    for (const [k, l] of this.cells) if (l.length) M.set(k, { ...M.get(k), load: l.map((c) => (c.w ? [c.id, c.c, r2(c.t), c.from, c.w] : [c.id, c.c, r2(c.t), c.from])) })
  }
  change() { this.routes.clear(); this.mapped = false; this.back = null }
  /** Vehicles come and go with what is on their belts. */
  moved(to: Map<number, number>) {
    this.change(); const l: [number, Cargo[]][] = []
    for (const [a, b] of to) { const c = this.cells.get(a); if (c) { this.cells.delete(a); l.push([b, c]) } const r = this.rolls.get(a); if (r !== undefined) { this.rolls.delete(a); this.rolls.set(b, r) } }
    for (const [b, c] of l) { this.cells.set(b, c); for (const q of c) this.where.set(q.n, b) }
  }

  // ------------------------------------------------------------ ways
  route(k: number): Route | null {
    const had = this.routes.get(k); if (had) return had
    const w = this.w, [x, y, z] = keyPos(k); if (!w.has(x, z)) return null
    const s = w.get(x, y, z), id = s >> 6; if (id !== BELT && id !== CHUTE) return null
    const belt = id === BELT, d = belt ? wayOf(s) : downOf(s), form = belt ? formOf(s) : 0, D = DIR6[d], r: Route = { belt, d, form, next: 0, t0: 0, from: d ^ 1, dock: null, src: null, tap: 0, open: false, mouth: null }
    const X = x + D[0], Y = y + D[1] + (form === 1 ? 1 : 0), Z = z + D[2], a = w.get(X, Y, Z), b = w.get(X, Y - 1, Z)
    if (a >> 6 === BELT && !belt && D[1]) { r.next = posKey(X, Y, Z); r.t0 = 0.45; r.from = -1 }
    else if (a >> 6 === BELT && wayOf(a) !== (d ^ 1) && (formOf(a) === 0 || (formOf(a) === 1 && wayOf(a) === d))) r.next = posKey(X, Y, Z)
    else if (belt && b >> 6 === BELT && formOf(b) === 2 && wayOf(b) === d) r.next = posKey(X, Y - 1, Z)
    else if (a >> 6 === CHUTE && downOf(a) !== (d ^ 1)) r.next = posKey(X, Y, Z)
    else if (BOXES.has(defOf(a).key) && defOf(a).key !== 'grave') r.dock = [X, Y, Z]
    else r.open = !SOLID[a]
    const P: V3 = [x - D[0], y - D[1] + (form === 2 ? 1 : 0), z - D[2]], q = w.get(...P)
    if (BOXES.has(defOf(q).key) && defOf(q).key !== 'grave') r.src = P
    else if (!belt) { if (q >> 6 === BELT) { const t = posKey(...P); if (this.route(t)?.next !== k) r.tap = t } else if (!SOLID[q]) r.mouth = P }
    this.routes.set(k, r); return r
  }
  /** What leads to each cell. */
  private back: Map<number, number[]> | null = null
  private behind() { if (this.back) return this.back; const m = (this.back = new Map<number, number[]>()); for (const key of ['belt', 'chute']) for (const q of this.W.finds.of(key)) { const n = this.route(q)?.next; if (n) m.set(n, [...(m.get(n) ?? []), q]) } return m }
  /** Is something that is wanted on a cell, or about to come there? */
  coming(k: number, want: (id: string) => boolean, far = 5): boolean {
    let l = [k]; for (let i = 0; i < far && l.length; i++) { if (l.some((q) => this.cells.get(q)?.some((c) => want(c.id)))) return true; l = l.flatMap((q) => this.behind().get(q) ?? []) } return false
  }
  /** Every piece of the belt that a piece belongs to. */
  whole(k: number): number[] {
    const l = [k], seen = new Set(l), behind = this.behind()
    for (let i = 0; i < l.length && l.length < 2000; i++) for (const q of [this.route(l[i])?.next ?? 0, ...(behind.get(l[i]) ?? [])]) if (q && !seen.has(q) && this.W.finds.is(q, 'belt')) { seen.add(q); l.push(q) }
    return l
  }
  /** Blocks a second that things move here at the moment. */
  pace(k: number, r = this.route(k)): number {
    if (!r) return 0
    const v = this.W.val(k); if (v !== undefined && Math.abs(v) < 0.5) return 0
    if (!r.belt) return FALL
    return (Number(this.s.meta.get(k)?.cfg?.speed) || SPEED) * this.W.power.share(k) * (v === undefined ? 1 : Math.min(1, Math.abs(v) / 100))
  }
  /** What a belt does to whoever stands on it. */
  flow = (x: number, y: number, z: number): [number, number] | null => {
    const X = Math.floor(x), Y = Math.floor(y + 0.02), Z = Math.floor(z); let s = this.w.get(X, Y, Z), k = 0
    if (s >> 6 === BELT) k = posKey(X, Y, Z); else { s = this.w.get(X, Y - 1, Z); if (s >> 6 === BELT && formOf(s)) k = posKey(X, Y - 1, Z) }
    if (!k) return null
    const v = this.pace(k), D = DIR6[wayOf(s)]; return v ? [D[0] * v, D[2] * v] : null
  }
  /** Does a chute let this through? */
  passes(k: number, id: string): boolean { const c = this.s.meta.get(k)?.cfg, l = c?.only as string[] | undefined; return !l?.length || l.includes(id) !== !!c?.but }

  // ------------------------------------------------------------ what is on them
  private least(k: number) { const l = this.cells.get(k); return l?.length ? l[l.length - 1].t : 9 }
  /** Is there room for one more at a place of a cell? */
  private room(k: number, t: number, id: string): boolean {
    if (this.w.get(...keyPos(k)) >> 6 === CHUTE && !this.passes(k, id)) return false
    const l = this.cells.get(k); return !l || (l.length < 4 && l.every((c) => Math.abs(c.t - t) >= GAP - 0.02))
  }
  /** Would it take one of these right now? */
  lets(k: number, id: string) { const r = this.route(k); return !!r && this.room(k, r.belt ? 0.45 : 0, id) }
  private place(c: Cargo, k: number) { let l = this.cells.get(k); if (!l) this.cells.set(k, (l = [])); let i = l.length; while (i && l[i - 1].t < c.t) i--; l.splice(i, 0, c); this.where.set(c.n, k) }
  private lift(c: Cargo, k: number) { const l = this.cells.get(k), i = l?.indexOf(c) ?? -1; if (i >= 0) l!.splice(i, 1); this.where.delete(c.n) }
  private line = (c: Cargo, k: number): Line => [c.n, k, c.id, c.c, r2(c.t), c.from, c.w]
  /** The host puts something on a belt or into a chute. */
  put(k: number, id: string, c: number, w: number, t: number, from: number) { const q: Cargo = { n: this.seq++, id, c, w, t, from, off: null }; this.place(q, k); this.out.on.push(this.line(q, k)) }
  private remove(c: Cargo, k: number) { this.lift(c, k); this.out.off.push(c.n) }
  /** Offers something to the belt or chute in a cell, from one of its sides. Says what is left over. */
  accept(p: V3, id: string, n: number, w: number, from: number): number {
    const k = posKey(...p), r = this.route(k); if (!r || r.d === from) return n
    const side = from >> 1 !== 1 && from >= 0 && !(r.form && from !== (r.d ^ 1)), t = side || !r.belt ? 0 : 0.45; if (!this.room(k, t, id)) return n
    const c = Math.min(n, 16); this.put(k, id, c, w, t, side || !r.belt ? from : -1); return n - c
  }
  /** Takes something off a belt. */
  pick(k: number, want: (id: string) => boolean, n: number, only = false): [string, number, number] | null {
    const c = this.cells.get(k)?.find((q) => want(q.id)); if (!c) return null; if (only) return [c.id, c.c, c.w]
    const g = Math.min(n, c.c); if (g === c.c) this.remove(c, k); else { c.c -= g; this.out.n.push(c.n, c.c) } return [c.id, g, c.w]
  }
  /** How much of something is on belts near a place. */
  count(at: V3, range: number, id: string): number { let n = 0; for (const [k, l] of this.cells) for (const c of l) if (!id || c.id === id) { const p = this.s.rigs.real(...this.at(k, c)); if (Math.hypot(p[0] - at[0], p[1] - at[1], p[2] - at[2]) <= range) n += c.c } return n }
  /** Where something is, in the grid of its belt. */
  at(k: number, c: Cargo): V3 {
    const [x, y, z] = keyPos(k), r = this.route(k), o = c.off ?? NONE; if (!r) return [x + 0.5, y + 0.5, z + 0.5]
    const d = DIR6[r.d], t = Math.min(1, c.t); if (!r.belt) return [x + 0.5 + d[0] * (t - 0.5), y + 0.4 + d[1] * (t - 0.5), z + 0.5 + d[2] * (t - 0.5)]
    let a = 0, b = 0, h = r.form === 1 ? t : r.form === 2 ? 1 - t : 0
    if (c.from >= 0 && c.from >> 1 !== 1 && c.from >> 1 !== r.d >> 1) { const s = DIR6[c.from], u = (1 - t) * (1 - t) * 0.5, v = t * t * 0.5; a = s[0] * u + d[0] * v; b = s[2] * u + d[2] * v } else { a = d[0] * (t - 0.5); b = d[2] * (t - 0.5) }
    return [x + 0.5 + a + o[0], y + DECK + h + o[1], z + 0.5 + b + o[2]]
  }

  // ------------------------------------------------------------ moving
  step(dt: number) {
    const F = this.W.finds; this.s.world.flow = F.count('belt') ? this.flow : null
    if (!this.cells.size && !F.count('belt') && !F.count('chute')) return
    this.now += dt; const host = this.host, cross: number[] = []
    for (const [k, l] of this.cells) {
      if (!l.length) { this.cells.delete(k); continue }
      const r = this.route(k); if (!r) { if (host && this.w.has(...xz(k))) this.strew(k); continue }
      const v = this.pace(k, r)
      for (let i = 0; i < l.length; i++) {
        const c = l[i], end = i ? l[i - 1].t - GAP : !r.next ? 1 : r.t0 ? 1 : Math.min(1.3, 1 + this.least(r.next) - GAP)
        if (end > c.t) c.t = Math.min(end, c.t + v * dt)
        if (c.off) { const m = Math.exp(-dt * 5); for (let j = 0; j < 3; j++) c.off[j] *= m; if (Math.abs(c.off[0]) + Math.abs(c.off[1]) + Math.abs(c.off[2]) < 0.01) c.off = null }
      }
      if (v > 0 && l[0].t >= 1 - 1e-6) cross.push(k)
    }
    for (const k of cross) {
      const l = this.cells.get(k), c = l?.[0], r = this.route(k); if (!c || !r) continue
      if (r.next) { const t = r.t0 || c.t - 1; if (this.room(r.next, t, c.id)) { this.lift(c, k); c.t = t; c.from = r.from; this.place(c, r.next) } }
      else if (host) this.leave(k, r, c)
    }
    if (host) this.serve(dt)
  }
  /** Something has come to the end of a belt or a chute. */
  private leave(k: number, r: Route, c: Cargo) {
    if (r.dock) {
      if ((this.wait.get(k) ?? 0) > this.now) return
      const left = feed(this.s, r.dock, c.id, c.c, c.w)
      if (left <= 0) this.remove(c, k); else { this.wait.set(k, this.now + 0.4); if (left < c.c) { c.c = left; this.out.n.push(c.n, left) } }
    } else if (r.open) { this.remove(c, k); const d = DIR6[r.d], p = keyPos(k), v = r.belt ? this.pace(k, r) * 0.5 + 0.25 : 1; this.toss(c, [p[0] + 0.5 + d[0] * 0.68, p[1] + (r.belt ? DECK + 0.05 + (r.form === 1 ? 1 : 0) : 0.4 + d[1] * 0.62), p[2] + 0.5 + d[2] * 0.68], [d[0] * v, d[1] ? 0 : 0.4, d[2] * v]) }
  }
  private toss(c: Cargo, p: V3, v: V3 = [0, 0, 0]) { const r = inYard(p[0]) ? this.s.rigs.at(p[0], p[2]) : null; if (r) v = spin(r.O, v); this.s.spill(c.id, c.c, ...p, ...v, 0, c.w) }
  /** Everything on a cell falls down. */
  private strew(k: number) { const p = keyPos(k); for (const c of [...(this.cells.get(k) ?? [])]) { this.remove(c, k); this.toss(c, [p[0] + 0.5, p[1] + 0.4, p[2] + 0.5]) } this.cells.delete(k) }
  /** Somebody takes what is on a belt with their hands. */
  grab(p: { x: number; y: number; z: number }, k: number) {
    const l = this.cells.get(k), q = this.s.rigs.real(...mid(k)); if (!l?.length || Math.hypot(q[0] - p.x, q[1] - p.y - 1, q[2] - p.z) > 8) return
    const c = l[0], at = this.s.rigs.real(...this.at(k, c)), d = Math.hypot(p.x - at[0], p.z - at[2]) || 1; this.remove(c, k); this.s.spill(c.id, c.c, at[0], at[1] + 0.15, at[2], ((p.x - at[0]) / d) * 3, 2.5, ((p.z - at[2]) / d) * 3, 0, c.w)
  }

  // ------------------------------------------------------------ the host's part
  private serve(dt: number) {
    if ((this.slow += dt) < 0.15) return; this.slow = 0
    const F = this.W.finds
    for (const key of ['belt', 'chute']) for (const k of F.of(key)) {
      const r = this.route(k); if (!r || (!r.src && !r.tap) || this.pace(k, r) <= 0 || (this.cells.get(k)?.length && this.least(k) < GAP)) continue
      if (r.src) { const g = pull(this.s, this.both(r.src), r.belt ? any : (id) => this.passes(k, id), LOAD); if (g) this.put(k, g[0], g[1], g[2] ?? 0, 0, r.d ^ 1) }
      else { const c = this.cells.get(r.tap)?.find((q) => q.t > 0.25 && q.t < 0.8 && this.passes(k, q.id)); if (c) { this.lift(c, r.tap); c.t = 0; c.from = r.d ^ 1; this.place(c, k); this.out.on.push(this.line(c, k)) } }
    }
    this.gather()
    const o = this.out; if (o.on.length || o.off.length || o.n.length) { this.s.cast({ t: 'belt', ...o }); this.out = { on: [], off: [], n: [] } }
    if (this.now - this.told > 4) { this.told = this.now; if (this.cells.size) for (const p of this.s.players.values()) if (p.pid !== this.s.pid) { const on: Line[] = []; for (const [k, l] of this.cells) { const q = this.s.rigs.real(...mid(k)); if (Math.hypot(q[0] - p.x, q[2] - p.z) < 70) for (const c of l) if (on.length < 400) on.push(this.line(c, k)) } if (on.length) this.s.tell(p, { t: 'belt', on }) } }
  }
  both(p: V3): V3[] { const t = chestTwin(this.w.get, ...p); return t ? [p, t] : [p] }
  /** Loose things that lie on a belt or in front of the mouth of a chute. */
  private gather() {
    if (!this.mapped) { this.mapped = true; this.mouths.clear(); for (const k of this.W.finds.of('chute')) { const m = this.route(k)?.mouth; if (m) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const q = posKey(m[0] + i, m[1], m[2] + j); if (!i && !j || !this.mouths.has(q)) this.mouths.set(q, k) } } }
    const L = this.s.loose
    for (const [d, e] of L.v) {
      if (e.t < 0.25) continue
      const o = this.s.drops.get(d), r = L.carried?.of(e.d), p = r ? r.local(e.d.x, e.d.y, e.d.z) : [e.d.x, e.d.y, e.d.z], c: V3 = [Math.floor(p[0]), Math.floor(p[1] + 0.02), Math.floor(p[2])]; if (!o) continue
      const s = this.w.get(...c); let k = posKey(...c), t = 0.45, from = -1
      if (s >> 6 === BELT) { const D = DIR6[wayOf(s)], u = (p[0] - c[0] - 0.5) * D[0] + (p[2] - c[2] - 0.5) * D[2]; t = Math.max(0.02, Math.min(0.96, 0.5 + u)) }
      else { const m = this.mouths.get(k); if (m === undefined || this.pace(m) <= 0) continue; k = m; t = 0; from = (this.route(k)?.d ?? 3) ^ 1 }
      if (!this.room(k, t, o.id)) continue
      this.s.all({ t: 'taken', d, pid: 0 }); this.put(k, o.id, o.n, o.w ?? 0, t, from)
    }
  }

  // ------------------------------------------------------------ everyone else's
  hear(m: { on?: Line[]; off?: number[]; n?: number[] }) {
    if (this.host) return
    for (const [n, k, id, c, t, from, w] of m.on ?? []) {
      const old = this.where.get(n), q = old === undefined ? undefined : this.cells.get(old)?.find((e) => e.n === n), was = q && this.at(old!, q); if (q) this.lift(q, old!)
      const e: Cargo = { n, id, c, w, t, from, off: null }; this.seq = Math.max(this.seq, n + 1); this.place(e, k)
      if (was) { const at = this.at(k, e), o: V3 = [was[0] - at[0], was[1] - at[1], was[2] - at[2]]; if (Math.hypot(...o) < 2) e.off = o }
    }
    for (const n of m.off ?? []) { const k = this.where.get(n), c = k === undefined ? undefined : this.cells.get(k)?.find((e) => e.n === n); if (c) this.lift(c, k!) }
    for (let i = 0; i < (m.n?.length ?? 0); i += 2) { const k = this.where.get(m.n![i]), c = k === undefined ? undefined : this.cells.get(k)?.find((e) => e.n === m.n![i]); if (c) c.c = m.n![i + 1] }
  }
  /** Is anything on it? Loaded belts take more to turn. */
  loaded(k: number) { return !!this.cells.get(k)?.length }
}
const NONE: V3 = [0, 0, 0], any = () => true, r2 = (v: number) => Math.round(v * 100) / 100
const mid = (k: number): V3 => { const p = keyPos(k); return [p[0] + 0.5, p[1] + 0.5, p[2] + 0.5] }
const xz = (k: number): [number, number] => { const p = keyPos(k); return [p[0], p[2]] }
