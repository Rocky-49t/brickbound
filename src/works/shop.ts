import { store } from '../factory/stock'
import { B, defOf, DIR6, FLUID, isWater, ROT_DIR, SOLID, variantOf, MILLS } from '../content/blocks'
import { breakTime, dropsOf, mineOf } from '../content/survival'
import { BatchBuilder, keyPos, posKey } from '../engine/world'
import { itemInfo } from '../game/items'
import { accepts } from '../game/recipes'
import { add, dot, mul, spin, unspin, type V3 } from '../motion/math'
import type { Rig } from '../motion/rigs'
import type { Meta, Slots } from '../net/codec'
import type { Session } from '../net/session'
import { isMill, MAKES, MILL, MILL_IN, type Make } from './makes'
import { BURNS, COAL, SMALL, TANK, WARM } from './power'
import { BUSY, type Works } from './works'

const maxOf = (id: string) => itemInfo(id)?.max ?? 64
/** Which of its things a machine could make from what lies in it. */
export function pick(key: string, it: Slots): Make | null {
  const l = MAKES[key] ?? [], some = (q: string) => have(it, q, 0, MILL_IN) > 0
  for (const r of l) if (r.in.every(([q, n]) => have(it, q, 0, MILL_IN) >= n) && (r.in.length || r.drink) && !(r.in.length === 1 && l.some((o) => waits(o, r.in[0][0], some)))) return r
  return null
}
/** What something bigger needs is left alone once the rest of that begins to come in: brass beside blast powder is for rounds, not for gears. */
const waits = (o: Make, q: string, some: (q: string) => boolean) => o.in.length > 2 && o.in.some(([i]) => i === q) && o.in.some(([i]) => i !== q && !ALONE.has(i) && some(i))
const ALONE = new Set(['iron_ingot', 'brass_ingot', 'plate'])
const have = (it: Slots, q: string, a: number, b: number) => { let n = 0; for (let i = a; i < b && i < it.length; i++) { const e = it[i]; if (e && accepts(q, e[0])) n += e[1] } return n }
/** Is there room for the result? */
export function fits(r: Make, it: Slots) { const o = it.slice(MILL_IN, MILL); return r.out.every(([id, n]) => { let i = o.findIndex((e) => e?.[0] === id && e[1] + n <= maxOf(id)); if (i < 0) i = o.findIndex((e) => !e); if (i < 0) return false; o[i] = [id, n]; return true }) }
function spend(it: Slots, r: Make) {
  for (const [q, n] of r.in) { let left = n; for (let i = 0; i < MILL_IN && left; i++) { const e = it[i]; if (!e || !accepts(q, e[0])) continue; const k = Math.min(left, e[1]); left -= k; it[i] = e[1] > k ? [e[0], e[1] - k] : null } }
  for (const [id, n] of r.out) { let i = -1; for (let j = MILL_IN; j < MILL; j++) if (it[j]?.[0] === id && it[j]![1] + n <= maxOf(id)) { i = j; break } if (i < 0) for (let j = MILL_IN; j < MILL; j++) if (!it[j]) { i = j; break } if (i >= 0) it[i] = [id, (it[i]?.[1] ?? 0) + n] }
}
/** Lets a machine work for a while. `share` is how much of its power it gets. Returns whether anything was finished. */
export function toil(key: string, m: Meta, dt: number, share: number, tanks?: { has: (what: string, n: number) => boolean; room: (what: string, n: number) => boolean; move: (what: string, n: number) => void }): boolean {
  const it: Slots = (m.items ??= new Array(MILL).fill(null)), r = pick(key, it), ok = r && fits(r, it) && (!r.drink || !!tanks?.has(...r.drink)) && (!r.pour || !!tanks?.room(...r.pour))
  if (!r || !ok) { m.cook = 0; return false }
  if (r.t !== m.heat) { m.heat = r.t; m.cook = 0 }
  m.cook = (m.cook ?? 0) + dt * share; if (m.cook < r.t) return false
  m.cook = 0; spend(it, r); if (r.drink) tanks!.move(r.drink[0], -r.drink[1]); if (r.pour) tanks!.move(...r.pour); return true
}

/** How fast a machine works right now, 1 at full power. Centrifuges that stand side by side pass on what they have begun, and a reactor has to be warm. */
export function paceOf(W: Works, S: Session, k: number, key: string): number {
  if (key === 'reactor') return Math.min(1, (S.meta.get(k)?.fire ?? 0) / WARM)
  const s = W.power.share(k); if (key !== 'centrifuge') return s
  const [x, y, z] = keyPos(k); let n = 0; for (const [i, j, l] of DIR6) if (defOf(S.world.get(x + i, y + j, z + l)).key === 'centrifuge') n++
  return s * Math.min(1.6, 1 + n * 0.15)
}
/** Everything a liquid can be taken from or put into that hangs together with a machine. `ask` sends changes to the host instead of making them. */
export function tanksAt(W: Works, S: Session, k: number, but = -1, ask?: (what: string, v: number) => void) {
  const n = W.power.net(k, 2), l = (n?.parts ?? []).filter((q) => q[1] === 'tank' && q[0] !== but).map((q) => q[0]).sort((a, b) => a - b), at = (q: number) => S.meta.get(q)?.tank
  const amount = (what: string) => l.reduce((a, q) => a + (at(q)?.[0] === what ? at(q)![1] : 0), 0), room = (what: string) => l.reduce((a, q) => { const t = at(q); return a + (!t || t[1] < 1e-4 ? TANK : t[0] === what ? TANK - t[1] : 0) }, 0)
  return { has: (what: string, v: number) => W.free || amount(what) >= v - 1e-6, room: (what: string, v: number) => room(what) >= v - 1e-6, count: l.length, move: (what: string, v: number) => {
    if (ask) return ask(what, v)
    const L = v > 0 ? [...l.filter((q) => at(q)?.[0] === what && at(q)![1] > 1e-4), ...l.filter((q) => !((at(q)?.[1] ?? 0) > 1e-4))] : l.filter((q) => at(q)?.[0] === what), out: [number, Meta | null][] = []; let left = Math.abs(v)
    for (const q of L) { if (left < 1e-9) break; const t = at(q), a = t && t[1] > 1e-4 ? t[1] : 0, g = v > 0 ? Math.min(left, TANK - a) : Math.min(left, a); if (g <= 0) continue; left -= g; const b = v > 0 ? a + g : a - g, m: Meta = { ...S.meta.get(q), tank: [what, b] }; if (Math.floor(a * 4) !== Math.floor(b * 4) || b < 1e-4) out.push([q, m]); else S.meta.set(q, m) }
    if (out.length) S.worldMeta(out)
  } }
}
/** How far a drill has got with the blocks in front of it. */
interface Bore { at: Map<number, number>; t: number }
/** Machines that do something: they make things, pump, drill and clear the ground. Runs on the host. */
export class Shop {
  private t = 0; private now = 0
  private bores = new Map<number, Bore>(); private pull = new Map<number, number>()
  /** Seconds a machine goes on being called busy. */
  private busy = new Map<number, number>()
  constructor(private s: Session, private works: Works) {}
  load() { this.bores.clear(); this.pull.clear(); this.busy.clear() }
  value(_k: number, _key: string, _v: number) {}
  moved(to: Map<number, number>) { for (const m of [this.bores, this.pull, this.busy] as Map<number, any>[]) for (const [a, b] of to) { const v = m.get(a); if (v !== undefined) { m.delete(a); m.set(b, v) } } }
  private get w() { return this.s.world }
  step(dt: number) {
    this.now += dt; if ((this.t += dt) < 0.2) return; const d = Math.min(1, this.t); this.t = 0
    const F = this.works.finds, each = (key: string, f: (k: number, p: V3) => boolean) => { for (const k of F.of(key)) { const p = keyPos(k) as V3; if (!this.w.has(p[0], p[2])) continue; this.mark(k, this.off(k) ? false : f(k, p)) } }
    for (const key of ['crusher', 'press', 'saw', 'mixer', 'refinery', 'centrifuge']) each(key, (k, p) => this.mill(key, k, p, d))
    each('reactor', (k, p) => this.mill('reactor', k, p, d)); for (const k of F.of('reactor')) this.reactor(k, d)
    for (const key of ['centrifuge', 'reactor']) for (const k of F.of(key)) { const p = keyPos(k) as V3; if (this.w.has(p[0], p[2])) this.works.signals!.lit(p, this.w.get(...p), key === 'reactor' ? (this.s.meta.get(k)?.fire ?? 0) > 12 : this.busy.has(k) && this.works.power.share(k) > 0.05) }
    // Where only owners may build, machines leave the land alone as well.
    const free = !this.s.env.locked; each('pump', (k, p) => this.pump(k, p, d)); each('drill_head', (k, p) => free && this.drill(k, p, d)); each('plow', (k, p) => free && this.plow(k, p))
    for (const k of F.of('burner')) this.burner(k, d)
  }
  /** A signal that is off stops a machine; so does having to wait for one. */
  private off(k: number) { const v = this.works.val(k); return v === undefined ? this.s.meta.get(k)?.cfg?.keep === 'sig' : Math.abs(v) < 0.5 }
  /** Tells everyone, and the power net, whether a machine has something to do. */
  private mark(k: number, on: boolean) {
    const g = this.works.signals!; if (on) { if (!this.busy.has(k)) g.show(k + BUSY, 100); this.busy.set(k, this.now + 0.7) } else { const t = this.busy.get(k); if (t !== undefined && t < this.now) { this.busy.delete(k); g.hide(k + BUSY) } }
  }
  /** Containers beside a machine. */
  private boxes(p: V3): V3[] { const l: V3[] = []; for (const [i, j, k] of DIR6) if (this.s.sim?.stock(p[0] + i, p[1] + j, p[2] + k)) l.push([p[0] + i, p[1] + j, p[2] + k]); return l }

  // ------------------------------------------------------------ making things
  private mill(key: string, k: number, p: V3, dt: number): boolean {
    const S = this.s, sim = S.sim; if (!sim) return false
    if (key === 'saw' && !this.s.env.locked && this.fell(k, p, dt)) return true
    const had = S.meta.get(k), open = sim.busy(...p), m: Meta = { ...had, items: had?.items ? [...had.items] : new Array(MILL).fill(null) }, it = m.items!
    // The chest in front of it is for what comes out. With only one chest beside it, that one is for both.
    // Centrifuges and reactors leave each other's uranium alone: only what is in front of one gets something from it.
    const f = DIR6[ROT_DIR[variantOf(this.w.get(...p)) & 3]], isFront = (b: V3) => b[0] === p[0] + f[0] && b[1] === p[1] && b[2] === p[2] + f[2], shy = key === 'centrifuge' || key === 'reactor', boxes = open ? [] : this.boxes(p).filter((b) => !shy || isFront(b) || !MILLS.has(defOf(this.w.get(...b)).key)), from = boxes.length > 1 ? boxes.filter((b) => !isFront(b)) : boxes, to = [...boxes].sort((a, b) => +isFront(b) - +isFront(a)); let moved = false
    // A belt that leads away from its front takes everything.
    const fd = ROT_DIR[variantOf(this.w.get(...p)) & 3], way = open ? null : this.works.belts.route(posKey(p[0] + f[0], p[1], p[2] + f[2])), away = !!way && way.d !== (fd ^ 1)
    if (away) for (let i = MILL_IN; i < MILL; i++) { const e = it[i]; if (e) { const left = this.onto(p, fd, e[0], e[1]); if (left !== e[1]) { it[i] = left ? [e[0], left] : null; moved = true } } }
    for (let i = MILL_IN; i < MILL; i++) { const e = it[i]; if (e && to.length && !away) { const left = this.store(to.length > 1 && !isFront(to[0]) ? to.filter((b) => !this.gave(b, k)) : to, e[0], e[1]); if (left !== e[1]) { it[i] = left ? [e[0], left] : null; moved = true } } }
    let r = pick(key, it)
    // It also looks beside it when it could only make something plainer: what is left over of the brass is for cartridges, not for gears.
    if ((!r || r !== MAKES[key][0] || r.in.some(([q, n]) => have(it, q, 0, MILL_IN) < n * 2)) && from.length && (this.pull.get(k) ?? 0) < this.now) { this.pull.set(k, this.now + 0.4); if (this.fetch(key, it, from, k)) { moved = true; r = pick(key, it) } }
    const tanks = r?.drink ? this.tanks(k) : undefined, ready = !!r && fits(r, it) && (!r.drink || tanks!.has(...r.drink)) && (!r.pour || tanks!.room(...r.pour)), share = paceOf(this.works, S, k, key)
    if (open) return ready // whoever has it open lets it work
    if (ready && share > 0.01) { if (toil(key, m, dt, share, tanks)) { moved = true; if (key === 'press') this.crush(p) } } else if (!ready) m.cook = 0
    if (moved) S.worldMeta([[k, m]]); else if (m.cook !== had?.cook) S.meta.set(k, m)
    return ready
  }
  /** Puts what a machine made on the belt or into the chute in front of it. */
  private onto(p: V3, d: number, id: string, n: number) { const q: V3 = [p[0] + DIR6[d][0], p[1] + DIR6[d][1], p[2] + DIR6[d][2]]; return this.works.belts.accept(q, id, n, 0, d ^ 1) }
  private from = new Map<number, number>()
  private gave(b: V3, k: number) { return this.from.get(posKey(...b)) === k }
  /** Takes what the first thing it could make needs. */
  private fetch(key: string, it: Slots, from: V3[], me: number): boolean {
    const l = from.map((b) => ({ b, s: this.s.sim!.stock(...b)! })).filter((q) => q.s)
    const only = key === 'centrifuge' ? this.s.meta.get(me)?.cfg?.make : undefined
    for (const r of MAKES[key] ?? []) {
      if (only && r.out[0]?.[0] !== only) continue
      if (!r.in.length || !r.in.every(([q, n]) => have(it, q, 0, MILL_IN) + l.reduce((a, c) => a + have(c.s, q, 0, c.s.length), 0) >= n)) continue
      let any = false
      for (const [q, n] of r.in) {
        let want = Math.max(n, Math.min(16, n * 4)) - have(it, q, 0, MILL_IN)
        for (const c of l) { let s: Slots | null = null; for (let i = 0; i < c.s.length && want > 0; i++) { const e = (s ?? c.s)[i]; if (!e || !accepts(q, e[0]) || e[2]) continue; const at = it.findIndex((o, j) => j < MILL_IN && (!o || (o[0] === e[0] && o[1] < maxOf(o[0])))); if (at < 0) break; const g = Math.min(want, e[1], maxOf(e[0]) - (it[at]?.[1] ?? 0)); s ??= c.s.slice(); s[i] = e[1] > g ? [e[0], e[1] - g] : null; it[at] = [e[0], (it[at]?.[1] ?? 0) + g]; want -= g; any = true } if (s) { this.s.sim!.restock(...c.b, s); c.s = s; this.from.set(posKey(...c.b), me) } }
      }
      return any
    }
    return false
  }
  /** Puts things into the first containers with room. Returns what is left over. */
  store(boxes: V3[], id: string, n: number): number {
    return store(this.s, boxes, id, n)
  }
  private crush(p: V3) { const q = this.s.rigs.real(p[0] + 0.5, p[1] - 0.6, p[2] + 0.5); if (SOLID[this.w.get(p[0], p[1] - 1, p[2])]) return; this.s.sim?.squash(q[0], q[1], q[2], 0.8, 6) }

  // ------------------------------------------------------------ liquids
  private tanks(k: number, but = -1) { return tanksAt(this.works, this.s, k, but) }
  private pump(k: number, p: V3, dt: number): boolean {
    const W = this.w, d = DIR6[Math.min(5, variantOf(W.get(...p)) & 7)], a: V3 = [p[0] + d[0], p[1] + d[1], p[2] + d[2]], s = W.get(...a), key = defOf(s).key, share = this.works.power.share(k), r = this.works.root(k)
    // Inside a hull with water in it, it pumps the hull dry.
    if (r && r.live.wet > 0.02) { if (share > 0.01) { const q = this.works.drives.get(r.id); if (q && this.s.mine(r)) q.hull.suck(0.9 * share * dt, ...p) } return true }
    let what = '', rate = 0; const src = key === 'tank' ? posKey(...a) : -1
    if (key === 'oil_shale') { what = 'oil'; rate = 0.14 }
    else if (src >= 0) { const t = this.s.meta.get(src)?.tank; if (t && t[1] > 0.01) { what = t[0]; rate = Math.min(1.5, t[1] / dt) } }
    else { const q = this.s.rigs.real(a[0] + 0.5, a[1] + 0.5, a[2] + 0.5), c = r ? W.get(Math.floor(q[0]), Math.floor(q[1]), Math.floor(q[2])) : s; if (isWater(c) || (FLUID[c] && defOf(c).key === 'water')) { what = 'water'; rate = 1.5 } }
    if (!what) return false
    const T = this.tanks(k, src), v = rate * share * dt; if (!T.count || !T.room(what, Math.max(0.01, v))) return false
    if (v > 1e-6) { T.move(what, v); if (src >= 0) { const m = this.s.meta.get(src)!, b = Math.max(0, m.tank![1] - v), n: Meta = { ...m, tank: [what, b] }; if (Math.floor(b * 4) !== Math.floor(m.tank![1] * 4)) this.s.worldMeta([[src, n]]); else this.s.meta.set(src, n) } }
    return true
  }

  private alarm = new Map<number, number>()
  /** Fuel in a reactor makes heat. Water carries it off; without any it gets hotter and hotter, and in the end it melts. */
  private reactor(k: number, dt: number) {
    const S = this.s, p = keyPos(k) as V3; if (!this.w.has(p[0], p[2])) return
    const m = S.meta.get(k), had = m?.fire ?? 0, r = m?.items ? pick('reactor', m.items) : null, free = this.works.free, tanks = this.tanks(k), use = (dt / 25) * Math.min(1.4, had / WARM), harmless = this.works.nukes?.rule !== 'on' || !this.works.arms!.harm.breaks
    const run = !this.off(k) && (free || (!!r && fits(r, m!.items!))), wet = free || (use > 0 ? tanks.has('water', Math.max(use, 0.01)) : tanks.has('water', 0.05)); let T = had
    if (wet && !free && use > 0) tanks.move('water', -use)
    if (run && !(harmless && had >= 95)) T += wet ? Math.sign(WARM - T) * Math.min(Math.abs(WARM - T), dt * 1.6) : dt * 0.9; else T -= dt * (wet ? 1.8 : 0.5)
    T = Math.max(0, Math.min(harmless ? 95 : 100, T)); const G = this.works.signals!, show = Math.round(T); if (G.out(k) !== show) G.give(k, show, { heat: show })
    if (T >= 100) { this.alarm.delete(k); this.works.nukes!.melt(k); return }
    if (T !== had) { const n: Meta = { ...m, fire: T }; if (Math.floor(T / 4) !== Math.floor(had / 4) || !T) S.worldMeta([[k, n]]); else S.meta.set(k, n) }
    if (T > 58 && (this.alarm.get(k) ?? 0) < this.now) { this.alarm.set(k, this.now + (T > 80 ? 1.5 : 4)); const q = S.rigs.real(p[0] + 0.5, p[1] + 0.5, p[2] + 0.5); for (const o of S.players.values()) if (Math.hypot(o.x - q[0], o.z - q[2]) < 90) S.tell(o, { t: 'nuke', do: 'hot', k, heat: show, p: q.map(Math.round) }) }
  }
  /** What a burner takes while its vehicle is in use: fuel from a tank, or coal. */
  private burner(k: number, dt: number) {
    const r = this.works.root(k), S = this.s; if (!r || this.works.free || r.still > 1.5) return
    const v = this.works.val(k); if (v !== undefined && Math.abs(v) < 0.5) return
    const m = S.meta.get(k), left = (m?.fire ?? 0) - dt; if (left > 0) { S.meta.set(k, { ...m, fire: left }); return }
    if ((m?.fire ?? 0) <= 0 && (this.pull.get(k) ?? 0) > this.now) return
    this.pull.set(k, this.now + 2); const P = this.works.power, t = P.find(k, 'fuel') ?? this.anyFuel(r); let fire = 0
    if (t !== null) { const q = S.meta.get(t)!, a = Math.max(0, q.tank![1] - 0.25); S.worldMeta([[t, { ...q, tank: ['fuel', a] }]]); fire = 60 } else if (this.works.coal(k)) fire = 60
    if (fire || (m?.fire ?? 0) > 0) S.worldMeta([[k, { ...m, fire }]])
  }
  private anyFuel(r: Rig): number | null { const R = this.s.rigs, fam = R.family(r); let n = 0; for (const q of fam) n += R.of(q).n; if (n > SMALL) return null; for (const q of fam) { const c = R.of(q); for (const i of c.list('tank')) { const k = posKey(...c.pos(i)), t = this.s.meta.get(k)?.tank; if (t?.[0] === 'fuel' && t[1] > 0) return k } } return null }
  /** Somebody fills or empties something by hand, or a machine they have open does. */
  pour(p: { x: number; y: number; z: number }, k: number, what: string, n: number) {
    const S = this.s, c = keyPos(k), key = defOf(this.w.get(...c)).key, q = S.rigs.real(c[0] + 0.5, c[1] + 0.5, c[2] + 0.5); if (Math.hypot(q[0] - p.x, q[1] - p.y - 1, q[2] - p.z) > 10 || !['oil', 'fuel', 'water'].includes(what)) return
    if (key === 'refinery') { this.tanks(k).move(what, n); return }
    const most = key === 'tank' ? TANK : (key === 'combustion_engine' || key === 'jet_engine') && what === 'fuel' ? 4 : 0, m = S.meta.get(k), t = m?.tank; if (!most || (t && t[1] > 1e-3 && t[0] !== what)) return
    S.worldMeta([[k, { ...m, tank: [what, Math.max(0, Math.min(most, (t?.[1] ?? 0) + n))] }]])
  }
  /** Coal put on a fire by hand. */
  stoke(k: number, id: string) { const m = this.s.meta.get(k); if (BURNS[id]) this.s.worldMeta([[k, { ...m, fire: Math.min(COAL * 8, (m?.fire ?? 0) + COAL * BURNS[id]) }]]) }

  // ------------------------------------------------------------ taking the land apart
  /** Where a machine puts what it digs up: chests beside it, or anywhere on a small vehicle. */
  private hold(k: number, p: V3): V3[] {
    const l = this.boxes(p), r = this.works.root(k), R = this.s.rigs; if (!r) return l
    const fam = R.family(r); let n = 0; for (const q of fam) n += R.of(q).n
    if (n <= SMALL * 3) for (const q of fam) { const c = R.of(q); for (const key of ['chest', 'chest2', 'barrel']) for (const i of c.list(key)) l.push(c.pos(i)) }
    return l
  }
  private keep(k: number, p: V3, loot: [string, number][], at: V3) { const h = loot.length ? this.hold(k, p) : []; for (const [id, n] of loot) { let left = this.store(h, id, n); for (let d = 0; d < 6 && left; d++) left = this.onto(p, d, id, left); if (left) this.s.spill(id, left, at[0], at[1], at[2], (Math.random() - 0.5) * 2, 1.5, (Math.random() - 0.5) * 2) } }
  /** Cells of the land right in front of one side of a machine. */
  private ahead(p: V3, d: V3, r: Rig | null, reach = 0.55): V3[] {
    if (!r) return [add(p, d)]
    const c: V3 = [p[0] + 0.5, p[1] + 0.5, p[2] + 0.5], u: V3 = d[1] ? [1, 0, 0] : r.kind === 'part' ? unspin(r.O, spin(this.s.rigs.root(r).O, [0, 1, 0])) : [0, 1, 0], t: V3 = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]], seen = new Map<number, V3>()
    // Some room at the top and the sides, or the vehicle behind gets stuck. The floor stays, or it would dig itself in.
    for (const a of d[1] ? [-0.65, 0, 0.65] : [-0.3, 0, 0.5, 0.95]) for (const b of [-0.65, 0, 0.65]) for (const e of [0.52, 0.5 + reach]) { const q = this.s.rigs.real(...add(c, add(mul(d, e), add(mul(u, a), mul(t, b))))), v: V3 = [Math.floor(q[0]), Math.floor(q[1]), Math.floor(q[2])]; if (this.w.inside(...v)) seen.set(posKey(...v), v) }
    return [...seen.values()]
  }
  private drill(k: number, p: V3, dt: number): boolean {
    const d = DIR6[Math.min(5, variantOf(this.w.get(...p)) & 7)] as unknown as V3, on = this.s.rigs.at(p[0], p[2]) ?? null, l = this.ahead(p, d, on).filter((c) => { const s = this.w.get(...c); return s && !FLUID[s] && mineOf(defOf(s)).hard >= 0 && !defOf(s).key.startsWith('chest') }); if (!l.length) { this.bores.delete(k); return false }
    const share = this.works.power.share(k); if (share < 0.02) return true
    const b = this.bores.get(k) ?? { at: new Map(), t: 0 }; this.bores.set(k, b); const cells = new Set(l.map((c) => posKey(...c))); for (const q of b.at.keys()) if (!cells.has(q)) b.at.delete(q)
    const edit = new BatchBuilder(this.w); let n = 0
    for (const c of l) {
      const q = posKey(...c), s = this.w.get(...c), need = breakTime(defOf(s), TOOL) * 0.55, v = (b.at.get(q) ?? 0) + dt * share; if (v < need) { b.at.set(q, v); continue }
      b.at.delete(q); if (!this.w.inside(...c)) continue
      edit.set(...c, 0); n++; this.keep(k, p, dropsOf(s, TOOL), [c[0] + 0.5, c[1] + 0.5, c[2] + 0.5]); this.s.all({ t: 'puff', x: c[0] + 0.5, y: c[1] + 0.3, z: c[2] + 0.5, k: 'dig', s })
    }
    if (n) this.s.worldEdit(edit.build(this.w)); return true
  }
  /** Shaves the ground in front of a vehicle that moves ahead, and fills holes with it. */
  private plow(k: number, p: V3): boolean {
    const r = this.s.rigs.at(p[0], p[2]); if (!r) return false
    const f = DIR6[ROT_DIR[variantOf(this.w.get(...p)) & 3]] as unknown as V3, F = spin(r.O, f), root = this.s.rigs.root(r), v = root.v[0] * F[0] + root.v[2] * F[2], D = this.works.drives.get(root.id)
    // Whoever pushes against a heap keeps at it, even when it brings the vehicle to a stop.
    if (v < 0.4 && !(v > -0.3 && D && D.ctl.gas > 0.05 && dot(spin(root.O, D.fwd), F) > 0.5)) return false
    const low = Number(this.s.meta.get(k)?.cfg?.low ?? 0) || 0, wheels = D?.wheels.filter((w) => w.on) ?? []; if (!wheels.length && !D?.wheels.length) return false
    // The ground the wheels stand on is the level everything is brought to.
    const at = this.s.rigs.real(p[0] + 0.5, p[1] + 0.5, p[2] + 0.5), ys = (wheels.length ? wheels : D!.wheels).map((w) => w.r.real(...w.p)[1] - w.R - w.drop), ground = Math.round(ys.reduce((a, b) => a + b, 0) / ys.length) - low; if (Math.abs(at[1] - ground) > 3) return false
    const m = this.s.meta.get(k), cfg = m?.cfg ?? {}; let stock = Number(cfg.soil ?? 0), kind = String(cfg.dirt ?? 'dirt'); const edit = new BatchBuilder(this.w), side: V3 = [F[2], 0, -F[0]]; let n = 0; const seen = new Set<string>()
    const far = [0.7, 1.2]; for (let e = 1.9; e < 1.2 + v * 0.22; e += 0.8) far.push(e)
    for (const a of [-0.62, 0, 0.62]) for (const e of far) {
      const X = Math.floor(at[0] + F[0] * e + side[0] * a), Z = Math.floor(at[2] + F[2] * e + side[2] * a); if (seen.has(X + ',' + Z)) continue; seen.add(X + ',' + Z)
      for (let y = ground + 2; y >= ground; y--) { const s = this.w.get(X, y, Z), d = defOf(s); if (!s || FLUID[s] || !this.w.inside(X, y, Z)) continue; if (mineOf(d).tool === 'shovel' || !SOLID[s]) { edit.set(X, y, Z, 0); n++; const g = dropsOf(s, SPADE); for (const [id, c] of g) { const st = itemInfo(id)?.state; if (st && SOLID[st] && mineOf(defOf(st)).tool === 'shovel') { stock = Math.min(512, stock + c); kind = id } } } }
      const under = this.w.get(X, ground - 1, Z); if ((!under || !SOLID[under]) && stock > 0 && !!this.w.inside(X, ground - 1, Z)) { edit.set(X, ground - 1, Z, itemInfo(kind)?.state || B.dirt); stock--; n++ }
    }
    if (n) { this.s.worldEdit(edit.build(this.w)); this.s.meta.set(k, { ...m, cfg: { ...cfg, soil: stock, dirt: kind } }); this.s.all({ t: 'puff', x: at[0] + F[0], y: ground + 0.3, z: at[2] + F[2], k: 'dig', s: B.dirt }) }
    return n > 0
  }
  private saws = new Map<number, number>()
  /** A saw with a tree in front of it cuts it down. */
  private fell(k: number, p: V3, dt: number): boolean {
    const on = this.s.rigs.at(p[0], p[2]) ?? null, d = DIR6[ROT_DIR[variantOf(this.w.get(...p)) & 3]] as unknown as V3, c = this.ahead(p, d, on, 0.4).find((q) => /_log$/.test(defOf(this.w.get(...q)).key)); if (!c) { this.saws.delete(k); return false }
    const t = (this.saws.get(k) ?? 0) + dt * this.works.power.share(k); if (t < 1.6) { this.saws.set(k, t); return true } this.saws.delete(k)
    const kind = this.w.get(...c), l = this.tree(c, true)!; this.keep(k, p, l, [c[0] + 0.5, c[1] + 0.6, c[2] + 0.5]); this.s.all({ t: 'puff', x: c[0] + 0.5, y: c[1] + 0.8, z: c[2] + 0.5, k: 'dig', s: kind }); return true
  }
  /** Cuts down the tree that a log belongs to, and says what is left of it. A log without leaves is a post: it goes alone, or not at all. */
  tree(c: V3, post = false): [string, number][] | null {
    const kind = this.w.get(...c) >> 6, list: V3[] = [c], seen = new Set([posKey(...c)]), edit = new BatchBuilder(this.w), leaves: V3[] = []; let leafy = false
    for (let i = 0; i < list.length && list.length < 400; i++) { const q = list[i]; for (let x = -1; x <= 1; x++) for (let y = 0; y <= 1; y++) for (let z = -1; z <= 1; z++) { const v: V3 = [q[0] + x, q[1] + y, q[2] + z], K = posKey(...v); if (seen.has(K) || Math.abs(v[0] - c[0]) > 8 || Math.abs(v[2] - c[2]) > 8) continue; const s = this.w.get(...v); if (s >> 6 === kind) { seen.add(K); list.push(v) } else if (defOf(s).sound === 'leaves') { leafy = true; if (leaves.length < 900) { seen.add(K); leaves.push(v) } } } }
    if (!leafy) { if (!post) return null; list.length = 1; leaves.length = 0 }
    // Leaves that belong to this tree go with it, those a little further out as well.
    for (let i = 0, end = leaves.length; i < leaves.length && leaves.length < 900; i++) { if (i >= end * 6) break; const q = leaves[i]; for (const [x, y, z] of DIR6) { const v: V3 = [q[0] + x, q[1] + y, q[2] + z], K = posKey(...v); if (seen.has(K) || !list.some((o) => Math.abs(o[0] - v[0]) + Math.abs(o[1] - v[1]) + Math.abs(o[2] - v[2]) <= 4)) continue; if (defOf(this.w.get(...v)).sound === 'leaves') { seen.add(K); leaves.push(v) } } }
    const loot = new Map<string, number>(), take = (v: V3) => { if (!this.w.inside(...v)) return; for (const [id, n] of dropsOf(this.w.get(...v), AXE)) loot.set(id, (loot.get(id) ?? 0) + n); edit.set(...v, 0) }
    list.forEach(take); leaves.forEach(take); this.s.worldEdit(edit.build(this.w)); return [...loot]
  }
}
const TOOL = { kind: 'pick', tier: 'diamond' }, SPADE = { kind: 'shovel', tier: 'iron' }, AXE = { kind: 'axe', tier: 'iron' }
