import { defOf, DIR6, FLUID, variantOf } from '../content/blocks'
import { keyPos, posKey, type World } from '../engine/world'
import { raycast, type Hit } from '../engine/physics'
import type { Meta } from '../net/codec'
import type { Session } from '../net/session'
import { clamp, len, mad, sub, unspin, type V3 } from './math'
import type { Rig, Rigs } from './rigs'

/** The nearest thing along a line, in the land or on something that moves. Cells and points on a rig are given in the yard. */
export function probe(w: World, rigs: Rigs, o: V3, d: V3, max: number, skip?: (s: number) => boolean, but?: Rig | null | ((r: Rig) => boolean)): Hit | null {
  let best = raycast(w, ...o, ...d, max, skip); if (!rigs.size) return best
  for (const r of rigs) {
    if (!rigs.of(r).n || (but && (typeof but === 'function' ? but(r) : rigs.root(r) === but))) continue
    const m = r.middle(), t = Math.max(0, Math.min(max, (m[0] - o[0]) * d[0] + (m[1] - o[1]) * d[1] + (m[2] - o[2]) * d[2]))
    if (Math.hypot(o[0] + d[0] * t - m[0], o[1] + d[1] * t - m[1], o[2] + d[2] * t - m[2]) > r.radius + 0.1) continue
    const h = raycast(w, ...r.local(...o), ...unspin(r.O, d), Math.min(max, best?.dist ?? max), skip); if (h && (!best || h.dist < best.dist)) best = h
  }
  return best
}

/** Two places that hold on to each other. Places are in the yard for things that move, else in the world. */
export interface Tie { id: number; kind: 'joint' | 'bar' | 'rope'; pa: V3; pb: V3; ra: Rig | null; rb: Rig | null; len: number; /** Between two things on rails: the ways their couplings point. Wagons only keep their distance along the track, or tight bends would jam them. */ rail?: [V3, V3] }
/** How much rope is out, told next to a winch's own value. */
export const ROPE = 0.875
const REACH = 0.95, SHORT = 0.4

/** Couplings that hold on to each other, and winches with something on the hook. Everyone knows them; the host decides about them. */
export class Ties {
  list: Tie[] = []
  private out = new Map<number, number>(); private kept = new Map<number, number>()
  /** Couplings that just let go: they have to be apart once before they join again. */
  private loose = new Map<number, number>()
  private lookT = 0; private joinT = 0; private sig = ''
  constructor(private s: Session) {}
  private cfg(k: number) { return this.s.meta.get(k)?.cfg ?? {} }
  private is(k: number, key: string) { return defOf(this.s.world.get(...keyPos(k))).key === key }
  rig(k: number): Rig | null { const p = keyPos(k); return this.s.rigs.at(p[0], p[2]) ?? null }
  private root(k: number): Rig | null { const r = this.rig(k); return r ? this.s.rigs.root(r) : null }
  /** The end of a coupling or the opening a rope comes out of, in the grid of its blocks. */
  tip(k: number): V3 { const p = keyPos(k), d = DIR6[Math.min(5, variantOf(this.s.world.get(...p)) & 7)] as unknown as V3; return mad([p[0] + 0.5, p[1] + 0.5, p[2] + 0.5], d, 0.42) }
  private way(k: number) { return DIR6[Math.min(5, variantOf(this.s.world.get(...keyPos(k))) & 7)] as unknown as V3 }
  private railed(k: number) { const r = this.root(k), d = r && this.s.works.drives.get(r.id); return !!d && d.wheels.some((w) => w.rail && w.line) }
  at(k: number): V3 { return this.s.rigs.real(...this.tip(k)) }
  /** Blocks of rope a winch has let out. */
  rope(k: number): number { return this.out.get(k) ?? this.s.works.val(k + ROPE) ?? (Number(this.cfg(k).out ?? SHORT) || SHORT) }
  /** Where an empty hook hangs: straight down, or on whatever lies in between. It sinks in water. */
  hang(k: number): { p: V3; hit: Hit | null } {
    const a = this.at(k), l = this.rope(k), hit = probe(this.s.world, this.s.rigs, a, [0, -1, 0], l + 0.45, (s) => !!FLUID[s], this.root(k))
    return { p: [a[0], a[1] - Math.max(0.1, Math.min(l, (hit?.dist ?? 1e9) - 0.42)), a[2]], hit }
  }

  /** Looks up who holds whom. */
  look() {
    const s = this.s, l: Tie[] = []
    for (const k of s.works.finds.of('coupling')) { const m = s.meta.get(k), to = m?.tie; if (to === undefined || to < k || s.meta.get(to)?.tie !== k || !this.is(to, 'coupling')) continue; l.push({ id: k, kind: m!.cfg?.stiff === 'bar' || this.cfg(to).stiff === 'bar' ? 'bar' : 'joint', pa: this.tip(k), pb: this.tip(to), ra: this.rig(k), rb: this.rig(to), len: 0, rail: this.railed(k) && this.railed(to) ? [this.way(k), this.way(to)] : undefined }) }
    for (const k of s.works.finds.of('winch')) { const m = s.meta.get(k), to = m?.tie; if (to === undefined) continue; const p = keyPos(to), e = m!.hook ?? [0.5, 0.5, 0.5]; if (!s.world.get(...p)) continue; l.push({ id: k, kind: 'rope', pa: this.tip(k), pb: [p[0] + e[0], p[1] + e[1], p[2] + e[2]], ra: this.rig(k), rb: this.rig(to), len: this.rope(k) }) }
    this.list = l
  }
  /** Everything that is tied together with a rig, itself first. */
  chain(r: Rig): Rig[] {
    const R = this.s.rigs, out = [R.root(r)]
    for (let i = 0; i < out.length; i++) for (const t of this.list) { const a = t.ra && R.root(t.ra), b = t.rb && R.root(t.rb); if (!a || !b || a === b || a.kind === 'part' || b.kind === 'part') continue; if (a === out[i] && !out.includes(b)) out.push(b); else if (b === out[i] && !out.includes(a)) out.push(a) }
    return out
  }

  update(dt: number) {
    if ((this.lookT -= dt) <= 0) { this.lookT = 0.2; this.look() }
    for (const t of this.list) if (t.kind === 'rope') t.len = this.rope(t.id)
    if (this.s.works.signals) { this.wind(dt); if ((this.joinT -= dt) <= 0) { this.joinT = 0.2; this.join(); this.lead() } }
  }
  /** Whoever drives one thing in a chain moves all of it. */
  private lead() {
    const sig = this.list.map((t) => t.id + ':' + (t.ra?.id ?? 0) + ':' + (t.rb?.id ?? 0)).join(); if (sig === this.sig) return
    this.sig = sig; for (const r of this.s.rigs) if (!r.parent && r.kind !== 'part') this.s.fleet?.lead(r)
  }
  private tell(l: [number, Meta | null][]) { this.s.worldMeta(l); this.lookT = 0; this.look(); this.joinT = 0 }
  private clank(k: number, on: boolean) { const p = this.at(k); this.s.all({ t: 'puff', x: p[0], y: p[1], z: p[2], k: on ? 'clank' : 'unclank' }) }
  /** Lets go of whatever a coupling or a winch holds. */
  free(k: number) {
    const s = this.s, m = s.meta.get(k); if (m?.tie === undefined) return
    const { tie, hook: _, ...rest } = m, l: [number, Meta | null][] = [[k, Object.keys(rest).length ? rest : null]], o = s.meta.get(tie)
    if (o?.tie === k) { const { tie: __, ...r } = o; l.push([tie, Object.keys(r).length ? r : null]); this.loose.set(tie, k) }
    this.loose.set(k, tie); for (const q of [this.root(k), this.root(tie)]) if (q) q.still = 0
    this.tell(l); this.clank(k, false); this.say(k); if (o) this.say(tie)
  }
  private say(k: number) {
    const G = this.s.works.signals; if (!G) return; const on = this.s.meta.get(k)?.tie !== undefined ? 100 : 0
    if (this.is(k, 'winch')) { const l = this.rope(k), o = { hold: on, end: l >= this.most(k) - 0.01 ? 100 : 0, start: l <= SHORT + 0.01 ? 100 : 0 }; G.give(k, on, o) } else G.give(k, on, { hold: on })
  }
  /** Someone uses a coupling or a winch by hand. */
  use(k: number) { if (this.s.meta.get(k)?.tie !== undefined) this.free(k); else { this.loose.delete(k); if (this.is(k, 'winch')) this.grab(k, true); else this.join(k) } }
  /** Couplings close to each other join. */
  private join(only?: number) {
    const s = this.s, F = s.works.finds, all = [...F.of('coupling')], open: { k: number; p: V3; r: Rig | null }[] = []
    for (const k of [...all, ...F.of('winch')]) { const m = s.meta.get(k), v = s.works.val(k) ?? 0; if (m?.tie === undefined) continue; const winch = this.is(k, 'winch'); if ((!winch && v >= 50) || !s.world.get(...keyPos(m.tie)) || (!winch && s.meta.get(m.tie)?.tie !== k) || (winch && this.root(k) === this.root(m.tie) && this.root(k))) this.free(k) }
    if (all.length < 2) return
    for (const k of all) { const p = keyPos(k); if (s.meta.get(k)?.tie !== undefined || !s.world.has(p[0], p[2]) || (s.works.val(k) ?? 0) >= 50) continue; open.push({ k, p: this.at(k), r: this.root(k) }) }
    for (const [k, to] of this.loose) { const a = open.find((o) => o.k === k); if (!a) { if (!this.is(k, 'coupling')) this.loose.delete(k); continue } if (!this.is(to, 'coupling') || len(sub(a.p, this.at(to))) > 1.7) this.loose.delete(k) }
    const used = new Set<number>()
    for (const a of open) for (const b of open) {
      if (b.k <= a.k || used.has(a.k) || used.has(b.k) || (only !== undefined && a.k !== only && b.k !== only) || a.r === b.r || !([a.r, b.r].some((r) => r && r.kind !== 'part')) || len(sub(a.p, b.p)) > REACH) continue
      if (this.loose.get(a.k) === b.k || this.loose.get(b.k) === a.k) continue
      used.add(a.k); used.add(b.k); this.tell([[a.k, { ...s.meta.get(a.k), tie: b.k }], [b.k, { ...s.meta.get(b.k), tie: a.k }]]); for (const r of [a.r, b.r]) if (r) r.still = 0
      this.clank(a.k, true); this.say(a.k); this.say(b.k)
    }
  }
  private most(k: number) { return clamp(Number(this.cfg(k).most ?? 24), 2, 48) }
  /** Winches turn, and empty hooks take hold of things. */
  private wind(dt: number) {
    const s = this.s, W = s.works, G = W.signals!
    for (const k of W.finds.of('winch')) {
      const p = keyPos(k); if (!s.world.has(p[0], p[2])) continue
      const v = clamp((W.val(k) ?? 0) / 100, -1, 1), m = s.meta.get(k), l0 = this.rope(k); if (!this.out.has(k)) this.out.set(k, l0)
      const busy = Math.abs(v) > 0.02; if (busy) G.show(k + 0.625, 100 * Math.abs(v)); else G.hide(k + 0.625)
      let l = l0; if (busy) l = clamp(l0 + v * clamp(Number(this.cfg(k).speed ?? 3), 0.5, 8) * W.power.share(k) * dt, SHORT, this.most(k))
      // A winch pulls hard, but it does not tear anything apart: with a load that is stuck it stops.
      if (l < l0 && m?.tie !== undefined) { const t = this.list.find((q) => q.id === k); if (t) l = Math.min(l0, Math.max(l, len(sub(s.rigs.real(...t.pa), s.rigs.real(...t.pb))) - 0.8)) }
      // No more rope than it takes: once the load stands, or the hook lies, it stops letting out.
      if (l > l0) { const t = m?.tie !== undefined ? this.list.find((q) => q.id === k) : null, d = t ? len(sub(s.rigs.real(...t.pa), s.rigs.real(...t.pb))) : m?.tie === undefined ? this.hang(k).hit?.dist : undefined; if (d !== undefined) l = Math.max(l0, Math.min(l, d + 0.8)) }
      if (l !== l0) { this.out.set(k, l); G.show(k + ROPE, l); this.say(k); for (const r of [this.root(k), m?.tie !== undefined ? this.root(m.tie) : null]) if (r) r.still = 0 }
      else if (this.kept.get(k) !== l && !busy) { this.kept.set(k, l); if (Math.abs(Number(m?.cfg?.out ?? SHORT) - l) > 0.05) s.worldMeta([[k, { ...m, cfg: { ...m?.cfg, out: Math.round(l * 10) / 10 } }]]) }
      const drop = G.read(k, 'drop') ?? 0, grab = G.read(k, 'grab') ?? 0
      if (m?.tie !== undefined) { if (drop >= 50) this.free(k) } else { if (this.loose.has(k) && drop < 50 && !this.near(k)) this.loose.delete(k); if (grab >= 50 || (this.cfg(k).free !== 'no' && drop < 50 && !this.loose.has(k) && l > SHORT + 0.3)) this.grab(k, grab >= 50) }
    }
    for (const k of this.out.keys()) if (!this.is(k, 'winch')) { this.out.delete(k); this.kept.delete(k) }
  }
  private near(k: number) { const h = this.hang(k).hit; return !!h && this.root(this.loose.get(k)!) === this.root(posKey(h.x, h.y, h.z)) }
  /** Takes hold of what the hook lies on. By itself only of things that can move. */
  private grab(k: number, any: boolean) {
    const h = this.hang(k).hit; if (!h) return
    const r = this.s.rigs.at(h.x, h.z), c = posKey(h.x, h.y, h.z); if (!any && (!r || this.s.rigs.root(r).kind === 'part')) return
    const a = this.at(k), p = r ? r.local(a[0], a[1] - h.dist, a[2]) : ([a[0], a[1] - h.dist, a[2]] as V3)
    this.tell([[k, { ...this.s.meta.get(k), tie: c, hook: [0, 1, 2].map((i) => Math.round((p[i] - [h.x, h.y, h.z][i]) * 100) / 100) as V3 }]]); this.clank(k, true); this.say(k)
  }
  /** Winches that went somewhere else keep their rope. */
  moved(to: Map<number, number>) { for (const l of [this.out, this.kept, this.loose]) for (const [k, v] of [...l]) { const n = to.get(k); if (n !== undefined) { l.delete(k); l.set(n, v) } } this.lookT = 0; this.sig = '' }
  clear() { this.list = []; this.out.clear(); this.kept.clear(); this.loose.clear(); this.sig = ''; this.lookT = 0 }
}
