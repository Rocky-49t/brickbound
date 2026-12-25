import { B, chestTwin, defOf, DIR6, FLUID, isWater, SOLID, stateOf, variantOf } from '../content/blocks'
import { breakTime, dropsOf, harvests, mineOf, type Holding, type Loot } from '../content/survival'
import { inYard, keyPos, posKey, BatchBuilder } from '../engine/world'
import { itemInfo } from '../game/items'
import { add, clamp, dot, len, mul, norm, spin, sub, type V3 } from '../motion/math'
import type { Rig } from '../motion/rigs'
import type { Cfg, Meta, Slots, Stack } from '../net/codec'
import type { Session } from '../net/session'
import type { Mob } from '../sim/creatures'
import { lob } from '../weapons/barrel'
import { pack, readAmmo, readGun, statsOf, unpack, type Load } from '../weapons/guns'
import { TANK } from '../works/power'
import { BUSY, type Works } from '../works/works'
import { BELT, CHUTE } from './belts'
import { feed, find, pull, takesIn } from './stock'
import { gives } from './slots'
import { useOf, type Use } from './uses'

/** How far an arm reaches, in blocks. */
export const REACH = 4
/** Its tool, and four places for what it carries. */
export const HAND = 5
const RISE = 0.55, R = Math.random
interface Job { /** It is already there and only has to wait this long. */ soon?: number; /** A place in the world. */ to: V3; /** How long the work there takes, in seconds. */ t: number; act: () => void; /** What it looks at there. */ see?: V3; /** Several arms do not go for the same thing. */ mark?: string }
interface State { job: Job | null; t: number; at: V3; nap: number; busy: boolean; shut: Map<string, number>; n: number; load: Load; gun: string; fishing: number; /** Which of several places it takes from next. */ turn: number; tool: string; /** Seconds until a weapon is ready for a target that is there. */ wait: number }
/** Everything within reach, nearest first. */
const OFF: V3[] = []
for (let x = -4; x <= 4; x++) for (let y = -4; y <= 4; y++) for (let z = -4; z <= 4; z++) if (x * x + y * y + z * z <= 20 && (x || y || z)) OFF.push([x, y, z])
OFF.sort((a, b) => len(a) - len(b))
const SOWN: Record<string, string> = { wheat_seeds: 'wheat', carrot: 'carrots', potato: 'potatoes', melon_seeds: 'melon_stem', pumpkin_seeds: 'pumpkin_stem' }, SEED = Object.fromEntries(Object.entries(SOWN).map(([a, b]) => [b, a]))
const TILLED = new Set(['grass', 'dirt', 'coarse', 'podzol']), GROUND = new Set(['grass', 'dirt', 'coarse', 'podzol', 'snowy_grass', 'moss']), LEFT: Holding = { kind: 'axe', tier: 'iron' }
const byName = (key: string) => B[key] >> 6

/** Mechanical arms: each does with the tool in its claw what a player would do with it. Only the host has them. */
export class Hands {
  private list = new Map<number, State>()
  private t = 0
  /** Who works on what, and until when. */
  private taken = new Map<string, { k: number; t: number }>()
  private milked = new Map<number, number>()
  constructor(private s: Session, private works: Works) {}
  load() { this.list.clear(); this.taken.clear(); this.milked.clear() }
  moved(to: Map<number, number>) { for (const [a, b] of to) { const g = this.list.get(a); if (g) { this.list.delete(a); g.job = null; this.list.set(b, g) } } }
  private get w() { return this.s.world }
  private rig(k: number): Rig | null { const p = keyPos(k); return inYard(p[0]) ? this.s.rigs.at(p[0], p[2]) ?? null : null }
  private get(k: number): State { let g = this.list.get(k); if (!g) this.list.set(k, (g = { job: null, t: 0, at: REST(keyPos(k)), nap: 0.3 + R() * 0.4, busy: false, shut: new Map(), n: 0, load: 's', gun: '', fishing: 0, turn: 0, tool: '', wait: 0 })); return g }
  private items(k: number): Slots { const l = (this.s.meta.get(k)?.items ?? []).slice(0, HAND) as Slots; while (l.length < HAND) l.push(null); return l }
  private save(k: number, items: Slots) { this.s.worldMeta([[k, { ...this.s.meta.get(k), items }]]) }
  private cfg(k: number): Cfg { return this.s.meta.get(k)?.cfg ?? {} }
  /** Where its shoulder is, in the world. */
  private eye(k: number): V3 { const p = keyPos(k); return this.s.rigs.real(p[0] + 0.5, p[1] + 0.5 + RISE, p[2] + 0.5) }
  private near(k: number, p: V3, more = 0) { return len(sub(p, this.eye(k))) <= REACH + 1 + more }

  step(dt: number) {
    this.t += dt; const F = this.works.finds
    for (const k of F.of('arm')) {
      const p = keyPos(k); if (!this.w.has(p[0], p[2])) continue
      const g = this.get(k), v = this.works.val(k), off = v !== undefined && Math.abs(v) < 0.5, share = this.works.power.share(k)
      // Whoever gives it another tool wants to see that at work.
      const id = this.s.meta.get(k)?.items?.[0]?.[0] ?? ''; if (id !== g.tool) { g.tool = id; g.job = null; g.nap = 0 }
      if (off) { if (g.job) { g.job = null; this.rest(k, g) } this.busy(k, g, false); continue }
      if (g.job) {
        if (share < 0.02) continue
        if ((g.t -= dt * share) <= 0) { const j = g.job; g.job = null; j.act(); g.nap = 0; if (j.mark) this.taken.delete(j.mark) }
        continue
      }
      if ((g.nap -= dt) > 0) continue
      if (this.s.sim?.busy(p[0], p[1], p[2])) { g.nap = 0.5; continue } // somebody has its window open
      const j = this.plan(k, g)
      // It only waits for its weapon to be ready again, and keeps its eye on the target.
      if (!j && g.wait > 0) { g.nap = Math.min(0.6, g.wait); g.wait = 0; continue }
      if (!j) { g.nap = 0.45 + R() * 0.2; if (g.busy) this.rest(k, g); this.busy(k, g, false); continue }
      const r = this.rig(k), to = r ? r.local(...j.to) : j.to; g.t = j.soon === undefined ? 0.14 + len(sub(to, g.at)) / 7 + j.t : Math.max(j.soon, len(sub(to, g.at)) / 7); g.at = to; g.job = j; if (j.mark) this.taken.set(j.mark, { k, t: this.t + g.t * 3 + 2 })
      this.busy(k, g, true); this.works.pose(k, to, j.see ? (r ? r.local(...j.see) : j.see) : null)
    }
    if (this.list.size && Math.floor(this.t) !== Math.floor(this.t - dt)) { for (const k of this.list.keys()) if (!F.at.has(k)) this.list.delete(k); for (const [q, e] of this.taken) if (e.t < this.t) this.taken.delete(q) }
  }
  private rest(k: number, g: State) { g.at = REST(keyPos(k)); this.works.pose(k, g.at, null) }
  private busy(k: number, g: State, on: boolean) { const G = this.works.signals!; if (on === g.busy && G.output(k, 'idle') === (on ? 0 : 100)) return; g.busy = on; if (on) G.show(k + BUSY, 100); else G.hide(k + BUSY); G.give(k, on ? 100 : 0, { work: on ? 100 : 0, idle: on ? 0 : 100 }) }
  /** Has somebody else set their mind on this, or did it turn out to be of no use? */
  private free(k: number, g: State, mark: string) { const e = this.taken.get(mark); if (e && e.k !== k && e.t > this.t) return false; const q = g.shut.get(mark); if (q === undefined) return true; if (q > this.t) return false; g.shut.delete(mark); return true }

  // ------------------------------------------------------------ places
  private linked(k: number, what: 'take' | 'put'): V3[] {
    const m = this.s.meta.get(k), l: V3[] = []; m?.links?.forEach((q, i) => { if (m.ends?.[i]?.[0] !== what) return; const p = keyPos(q) as V3; if (this.near(k, this.s.rigs.real(...mid(p)), 0.8)) l.push(p) }); return l
  }
  private beside(k: number): V3[] { const p = keyPos(k), l: V3[] = []; for (const [i, j, n] of DIR6) { const q: V3 = [p[0] + i, p[1] + j, p[2] + n], key = defOf(this.w.get(...q)).key; if (key === 'chest' || key === 'chest2' || key === 'barrel') l.push(q) } return l }
  /** Containers it helps itself from: seeds, arrows, empty buckets and the like. */
  private stores(k: number): V3[] { const l = this.linked(k, 'take').filter((p) => this.s.sim?.stock(...p)); return (l.length ? l : this.beside(k)).flatMap((p) => this.both(p)) }
  private both(p: V3): V3[] { const t = chestTwin(this.w.get, ...p); return t ? [p, t] : [p] }
  private goals(k: number): V3[] { const l = this.linked(k, 'put'); return l.length ? l : this.beside(k) }
  private flat(p: V3) { const id = this.w.get(...p) >> 6; return id === BELT || id === CHUTE }
  /** Would a place take this? */
  private wants(p: V3, id: string): boolean { return this.flat(p) ? this.works.belts.lets(posKey(...p), id) : takesIn(this.s, p, id) }
  private passes(k: number, id: string): boolean { const c = this.cfg(k), l = c.only as string[] | undefined; return !l?.length || l.includes(id) !== !!c.but }
  /** Where the claw goes to put something in or take it out. */
  private over(p: V3): V3 { const h = this.flat(p) ? 0.55 : 0.95; return this.s.rigs.real(p[0] + 0.5, p[1] + h, p[2] + 0.5) }

  // ------------------------------------------------------------ what it carries
  private stow(k: number, loot: Loot, at: V3) {
    const it = this.items(k); for (let [id, n] of loot) { const most = itemInfo(id)?.max ?? 64; for (const fresh of [false, true]) for (let i = 1; i < HAND && n > 0; i++) { const e = it[i]; if (e ? fresh || e[0] !== id || e[2] : !fresh) continue; const g = Math.min(n, most - (e?.[1] ?? 0)); it[i] = [id, (e?.[1] ?? 0) + g]; n -= g } if (n > 0) this.s.spill(id, n, ...at, 0, 1, 0) }
    this.save(k, it)
  }
  /** Harvested things go into the bag if there is somewhere to take them, and otherwise fall where they grew. */
  private keep(k: number, loot: Loot, at: V3) { if (!loot.length) return; if (this.goals(k).length) this.stow(k, loot, at); else for (const [id, n] of loot) this.s.spill(id, n, ...at, (R() - 0.5) * 1.5, 1.5, (R() - 0.5) * 1.5) }
  private deliver(k: number): Job | null {
    const it = this.items(k); for (const p of this.goals(k)) for (let i = 1; i < HAND; i++) { const e = it[i]; if (e && this.wants(p, e[0])) return { to: this.over(p), t: 0.06, act: () => this.drop(k, p) } } return null
  }
  private drop(k: number, p: V3) {
    const it = this.items(k); let any = false
    for (let i = 1; i < HAND; i++) { const e = it[i]; if (!e) continue; const left = this.flat(p) ? this.works.belts.accept(p, e[0], e[1], e[2] ?? 0, -1) : feed(this.s, p, e[0], e[1], e[2]); if (left === e[1]) continue; it[i] = left ? ([e[0], left, ...(e[2] ? [e[2]] : [])] as Stack) : null; any = true }
    if (any) this.save(k, it)
  }
  /** Takes some of something it needs: from its bag, or from a chest. */
  private fetch(k: number, want: (id: string) => boolean, n = 1): string | null {
    const it = this.items(k); for (let i = 1; i < HAND; i++) { const e = it[i]; if (e && e[1] >= n && want(e[0])) { it[i] = e[1] > n ? [e[0], e[1] - n] : null; this.save(k, it); return e[0] } }
    return pull(this.s, this.stores(k), want, n)?.[0] ?? null
  }
  private holds(k: number, want: (id: string) => boolean): string | null { const it = this.items(k); for (let i = 1; i < HAND; i++) if (it[i] && want(it[i]![0])) return it[i]![0]; return find(this.s, this.stores(k), want) }
  /** Tools wear out like anybody's. Another one of the kind out of the chest takes its place. */
  private wear(k: number, n = 1) {
    if (this.works.free) return; const it = this.items(k), e = it[0], dur = e && itemInfo(e[0])?.dur; if (!e || !dur) return
    const w = (e[2] ?? 0) + n; if (w < dur) it[0] = [e[0], 1, w]
    else { const g = pull(this.s, this.stores(k), (q) => q === e[0]); it[0] = g ? (g as Stack) : null; const q = this.eye(k); this.s.all({ t: 'puff', x: q[0], y: q[1], z: q[2], k: 'clank' }) }
    this.save(k, it)
  }

  // ------------------------------------------------------------ deciding
  private plan(k: number, g: State): Job | null {
    const it = this.items(k), e = it[0], use = useOf(e?.[0]); if (!use) return null
    let kinds = 0, n = 0; for (let i = 1; i < HAND; i++) if (it[i]) { kinds++; n += it[i]![1] }
    if (kinds && (use === 'carry' || kinds >= 3 || n >= 24)) { const j = this.deliver(k); if (j) return j; if (use === 'carry' || kinds >= HAND - 1) return null }
    const info = e && itemInfo(e[0]), tool: Holding = { kind: info?.kind, tier: info?.tier }
    return (use === 'carry' ? null : this.work(k, g, use, e!, tool)) ?? (kinds ? this.deliver(k) : null) ?? this.collect(k, g, use)
  }
  private work(k: number, g: State, use: Use, e: NonNullable<Stack>, tool: Holding): Job | null {
    const land = !this.s.env.locked
    switch (use) {
      case 'hoe': return land ? this.garden(k, g, tool) : null
      case 'pick': case 'shovel': return land ? this.dig(k, g, use, tool) : null
      case 'axe': return land ? this.forest(k, g) : null
      case 'shears': return this.shear(k, g, land)
      case 'sword': return this.fight(k, g, info(e[0]))
      case 'bucket': return this.milk(k, g) ?? (land ? this.water(k) : null)
      case 'bow': case 'gun': return this.shoot(k, g, use, e)
      case 'food': return this.nourish(k, g, e)
      case 'meal': return land ? this.boost(k, g, e) : null
      case 'wrench': return this.mend(k, g)
      case 'rod': return this.fish(k, g)
    }
    return null
  }
  /** Goes through the cells within reach: those of what it stands on, and the land around it. */
  private look(k: number, use: Use, f: (c: V3, s: number, real: V3) => Job | null): Job | null {
    const p = keyPos(k) as V3, r = this.rig(k), S = this.cfg(k).side, d0 = S !== undefined && S !== '' && use !== 'bucket' && use !== 'meal' && use !== 'wrench' ? DIR6[Number(S)] as V3 | undefined : undefined, mine = r ? this.s.rigs.real(...mid(p)) : null
    const grids: { o: V3; d?: V3; own: boolean }[] = [{ o: p, d: d0, own: true }]; if (mine) grids.push({ o: [Math.floor(mine[0]), Math.floor(mine[1]), Math.floor(mine[2])], d: d0 && spin(r!.O, d0), own: false })
    for (const q of grids) for (const o of OFF) {
      if (q.d) { const a = dot(o, q.d); if (a < 0.5 || a * a < (dot(o, o) - a * a) * 0.99) continue }
      const c: V3 = [q.o[0] + o[0], q.o[1] + o[1], q.o[2] + o[2]]; if (c[1] < 1 || !this.w.inside(...c)) continue
      const s = this.w.get(...c); if (!s) continue; const j = f(c, s, q.own && r ? r.real(...mid(c)) : mid(c)); if (j) return j
    }
    return null
  }
  private set(l: [V3, number][]) { const b = new BatchBuilder(this.w); for (const [c, s] of l) b.set(...c, s); this.s.worldEdit(b.build(this.w)) }
  private puff(p: V3, s: number, k = 'dig') { this.s.all({ t: 'puff', x: p[0], y: p[1], z: p[2], k, s }) }
  private shut(g: State, mark: string, t: number) { g.shut.set(mark, this.t + t) }

  // ------------------------------------------------------------ fields
  private garden(k: number, g: State, tool: Holding): Job | null {
    const w = this.w, near = (c: V3, f: (s: number) => boolean) => [0, 1, 4, 5].some((d) => f(w.get(c[0] + DIR6[d][0], c[1], c[2] + DIR6[d][2]))), any = this.works.free
    // What is ripe comes first.
    const reap = this.look(k, 'hoe', (c, s, p) => {
      const key = defOf(s).key, v = variantOf(s), id = s >> 6, mark = 'c' + posKey(...c); if (!this.free(k, g, mark)) return null
      const grain = SEED[key] && !key.endsWith('_stem') && v >= 7, fruit = (key === 'melon' || key === 'pumpkin') && near(c, (q) => defOf(q).key === key + '_stem'), cane = (key === 'reeds' || key === 'cactus') && w.get(c[0], c[1] - 1, c[2]) >> 6 === id && w.get(c[0], c[1] - 2, c[2]) >> 6 !== id
      if (!grain && !fruit && !cane && !(key === 'berry_bush' && v >= 4)) return null
      return { to: [p[0], p[1] - 0.1, p[2]], t: 0.18, mark, act: () => {
        const now = w.get(...c); if (now !== s) return; let loot = dropsOf(s, fruit ? LEFT : tool), next = 0; const edit: [V3, number][] = []
        if (grain) { const seed = loot.find((e) => e[0] === SEED[key]); if (seed || any) { if (seed) seed[1]--; loot = loot.filter((e) => e[1] > 0); next = stateOf(id, 0) } } else if (key === 'berry_bush') next = stateOf(id, 1)
        if (cane) for (let y = c[1] + 1; w.get(c[0], y, c[2]) >> 6 === id; y++) { edit.unshift([[c[0], y, c[2]], 0]); loot[0][1]++ }
        edit.push([c, next]); this.set(edit); this.puff(p, s); this.keep(k, loot, p); this.wear(k)
      } }
    }); if (reap) return reap
    const seeds = (id: string) => !!SOWN[id] && this.passes(k, id), have = this.holds(k, seeds) ?? (any ? 'wheat_seeds' : null); if (!have) return null
    const sow = this.look(k, 'hoe', (c, s, p) => {
      if (defOf(s).key !== 'farmland' || w.get(c[0], c[1] + 1, c[2])) return null; const mark = 'c' + posKey(c[0], c[1] + 1, c[2]); if (!this.free(k, g, mark)) return null
      const up: V3 = [c[0], c[1] + 1, c[2]], stem = near(up, (q) => /_stem$/.test(defOf(q).key)); if (stem && /melon_|pumpkin_/.test(have)) return null
      // It goes on with what grows beside it, so that rows stay rows.
      let id = have; for (const d of [0, 1, 4, 5]) { const q = SEED[defOf(w.get(up[0] + DIR6[d][0], up[1], up[2] + DIR6[d][2])).key]; if (q && q !== have && !/melon|pumpkin/.test(q) && this.passes(k, q) && this.holds(k, (i) => i === q)) { id = q; break } }
      return { to: [p[0], p[1] + 0.7, p[2]], t: 0.1, mark, act: () => { if (defOf(w.get(...c)).key !== 'farmland' || w.get(...up)) return; if (!this.fetch(k, (q) => q === id) && !any) return; this.set([[up, stateOf(byName(SOWN[id]), 0)]]); this.puff([p[0], p[1] + 0.7, p[2]], stateOf(byName(SOWN[id]), 0), 'sow') } }
    }); if (sow) return sow
    if (this.cfg(k).till === false) return null
    return this.look(k, 'hoe', (c, s, p) => {
      if (!TILLED.has(defOf(s).key) || w.get(c[0], c[1] + 1, c[2])) return null; const mark = 'c' + posKey(...c); if (!this.free(k, g, mark)) return null
      let wet = false; for (let x = -4; x <= 4 && !wet; x++) for (let z = -4; z <= 4 && !wet; z++) wet = isWater(w.get(c[0] + x, c[1], c[2] + z)); if (!wet) { this.shut(g, mark, 20); return null }
      return { to: [p[0], p[1] + 0.6, p[2]], t: 0.2, mark, act: () => { if (w.get(...c) !== s || w.get(c[0], c[1] + 1, c[2])) return; this.set([[c, stateOf(byName('farmland'), 1)]]); this.puff([p[0], p[1] + 0.6, p[2]], s); this.wear(k) } }
    })
  }
  private boost(k: number, g: State, e: NonNullable<Stack>): Job | null {
    return this.look(k, 'meal', (c, s, p) => {
      const d = defOf(s), mark = 'c' + posKey(...c); if (!(d.shape === 'crop' && variantOf(s) < 7) && !d.key.endsWith('_sapling') || !this.free(k, g, mark)) return null
      return { to: [p[0], p[1] + 0.4, p[2]], t: 0.3, mark, act: () => { if (this.w.get(...c) !== s || !this.spend(k, e[0])) return; this.s.sim!.richen(...c); this.puff(p, s, 'grow'); this.shut(g, mark, 1.5) } }
    })
  }
  /** Uses up one of what it holds: out of a chest as long as there is some, and the last one stays in its claw. */
  private spend(k: number, id: string): boolean {
    if (this.works.free || pull(this.s, this.stores(k), (q) => q === id)) return true
    const it = this.items(k), e = it[0]; if (!e || e[0] !== id || e[1] < 2) return false; it[0] = [id, e[1] - 1]; this.save(k, it); return true
  }

  // ------------------------------------------------------------ ground and trees
  private dig(k: number, g: State, use: 'pick' | 'shovel', tool: Holding): Job | null {
    const c0 = this.cfg(k), only = (c0.only as string[] | undefined) ?? [], sided = c0.side !== undefined && c0.side !== '', own = this.rig(k)
    return this.look(k, use, (c, s, p) => {
      const d = defOf(s), m = mineOf(d), mark = 'c' + posKey(...c); if (own && inYard(c[0])) return null // never what carries it
      if (m.tool !== use || m.hard < 0 || FLUID[s] || d.cat === 'Machines' || d.cat === 'Vehicles' || d.cat === 'Weapons' || this.s.meta.get(posKey(...c))?.items) return null
      const usual = use === 'pick' ? /_ore$/.test(d.key) : d.key === 'snow_layer', listed = only.length && (only.includes(d.key) || dropsOf(s, tool, () => 0.5).some(([i]) => only.includes(i)))
      if (only.length ? !!listed === !!c0.but || (!listed && !sided) : !usual && !sided) return null
      if (!harvests(d, tool) || !this.free(k, g, mark)) return null
      return { to: p, t: Math.max(0.12, breakTime(d, tool)), mark, act: () => { if (this.w.get(...c) !== s) return; this.set([[c, 0]]); this.puff(p, s); this.keep(k, dropsOf(s, tool), p); this.wear(k) } }
    })
  }
  private forest(k: number, g: State): Job | null {
    const w = this.w, on = (c: V3) => GROUND.has(defOf(w.get(...c)).key)
    const cut = this.look(k, 'axe', (c, s) => {
      if (!/_log$/.test(defOf(s).key) || variantOf(s) || inYard(c[0]) && this.rig(k)) return null; const id = s >> 6; let y = c[1]; while (w.get(c[0], y - 1, c[2]) >> 6 === id) y--
      const foot: V3 = [c[0], y, c[2]], mark = 'c' + posKey(...foot); if (!on([c[0], y - 1, c[2]]) || !this.free(k, g, mark)) return null
      return { to: [c[0] + 0.5, c[1] + 0.5, c[2] + 0.5], t: 1.2, mark, act: () => {
        const loot = this.works.shop!.tree(foot); if (!loot) { this.shut(g, mark, 60); return } // a post of somebody's house
        this.keep(k, loot, [c[0] + 0.5, c[1] + 0.6, c[2] + 0.5]); this.wear(k, 4)
      } }
    }); if (cut) return cut
    const sapling = (id: string) => id.endsWith('_sapling') && this.passes(k, id), have = this.holds(k, sapling); if (!have) return null
    const p0 = this.eye(k)
    return this.look(k, 'axe', (c, s, p) => {
      if (!GROUND.has(defOf(s).key) || w.get(c[0], c[1] + 1, c[2]) || Math.max(Math.abs(p[0] - p0[0]), Math.abs(p[2] - p0[2])) < 1.6) return null; const mark = 'c' + posKey(...c); if (!this.free(k, g, mark)) return null
      for (let y = 1; y < 6; y++) { const q = w.get(c[0], c[1] + y, c[2]); if (q && SOLID[q] && defOf(q).sound !== 'leaves') { this.shut(g, mark, 30); return null } }
      // Trees need room: nothing of the kind within two blocks.
      for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) for (let y = 0; y <= 2; y++) if (/_sapling$|_log$/.test(defOf(w.get(c[0] + x, c[1] + y, c[2] + z)).key)) return null
      return { to: [p[0], p[1] + 0.75, p[2]], t: 0.2, mark, act: () => { if (!on(c) || w.get(c[0], c[1] + 1, c[2])) return; const id = this.fetch(k, (q) => q === have); if (id) { this.set([[[c[0], c[1] + 1, c[2]], itemInfo(id)!.state]]); this.puff([p[0], p[1] + 0.75, p[2]], itemInfo(id)!.state, 'sow') } } }
    })
  }

  // ------------------------------------------------------------ animals
  private mob(k: number, f: (m: Mob, d: number) => boolean, reach = REACH + 1.2): Mob | null {
    const e = this.eye(k); let best: Mob | null = null, b = reach; for (const m of this.s.sim?.mobs.list.values() ?? []) { const d = Math.hypot(m.x - e[0], m.y + m.h / 2 - e[1], m.z - e[2]) - m.w / 2; if (d < b && m.hp > 0 && f(m, d)) { best = m; b = d } } return best
  }
  private at(m: Mob): V3 { return [m.x, m.y + m.h * 0.8, m.z] }
  /** Goes to a creature, and does something with it if it is still there. */
  private with(k: number, m: Mob, t: number, act: () => void): Job { return { to: this.at(m), t, mark: 'm' + m.id, act: () => { if (this.s.sim?.mobs.list.get(m.id) === m && this.near(k, this.at(m), 1.2)) act() } } }
  private shear(k: number, g: State, land: boolean): Job | null {
    const m = this.mob(k, (m) => m.kind === 'sheep' && !m.bare && m.baby <= 0 && this.free(k, g, 'm' + m.id))
    if (m) return this.with(k, m, 0.4, () => { if (this.s.sim!.mobs.tend(m, 'shears')) { this.keep(k, [['wool', 1 + Math.floor(R() * 3)]], this.at(m)); this.wear(k) } })
    return land ? this.look(k, 'shears', (c, s, p) => {
      const mark = 'c' + posKey(...c); if (defOf(s).key !== 'kapok_log' || this.s.sim!.dry(...c) || !this.free(k, g, mark)) return null
      return { to: p, t: 0.6, mark, act: () => { const n = this.s.sim!.bleed(...c); if (n) { this.puff(p, s); this.keep(k, [['rubber_item', n]], p); this.wear(k) } } }
    }) : null
  }
  private milk(k: number, g: State): Job | null {
    if (!this.works.free && !this.holds(k, (q) => q === 'bucket')) return null
    const m = this.mob(k, (m) => (m.kind === 'cow' || m.kind === 'goat') && m.baby <= 0 && (this.milked.get(m.id) ?? 0) < this.t && this.free(k, g, 'm' + m.id)); if (!m) return null
    return this.with(k, m, 0.6, () => { if (!this.works.free && !this.fetch(k, (q) => q === 'bucket')) return; this.milked.set(m.id, this.t + 45); this.puff(this.at(m), 0, 'milk'); this.keep(k, [['milk_bucket', 1]], this.at(m)) })
  }
  private nourish(k: number, g: State, e: NonNullable<Stack>): Job | null {
    const id = e[0], most = Number(this.cfg(k).most ?? 12), eye = this.eye(k), list = this.s.sim?.mobs.list; if (!list) return null
    const m = this.mob(k, (m) => m.def.food.includes(id) && m.baby <= 0 && m.love <= 0 && m.bred <= 0 && !m.foe && !m.seats.length && (m.tame || m.kind !== 'horse') && this.free(k, g, 'm' + m.id)); if (!m) return null
    let n = 0; for (const q of list.values()) if (q.kind === m.kind && Math.hypot(q.x - eye[0], q.z - eye[2]) < 12) n++; if (n >= most) return null
    if (!this.works.free && e[1] < 2 && !find(this.s, this.stores(k), (q) => q === id)) return null
    return this.with(k, m, 0.3, () => { if (this.s.sim!.mobs.willing(m, id) && this.spend(k, id)) this.s.sim!.mobs.tend(m, id) })
  }
  private fight(k: number, g: State, i: ReturnType<typeof info>): Job | null {
    const foe = (m: Mob) => m.def.mood === 'hostile' || (m.angry > 0 && !!m.foe), cull = this.cfg(k).cull === true, e = this.eye(k)
    let m = this.mob(k, (m) => foe(m) && m.hurtT <= 0) ?? this.mob(k, foe)
    if (!m && cull) { // of every kind two stay
      const n = new Map<string, number>(); for (const q of this.s.sim?.mobs.list.values() ?? []) if (q.baby <= 0 && Math.hypot(q.x - e[0], q.z - e[2]) < 12) n.set(q.kind, (n.get(q.kind) ?? 0) + 1)
      m = this.mob(k, (m) => m.def.food.length > 0 && !m.tame && !m.bare && m.baby <= 0 && m.hurtT <= 0 && m.love <= 0 && (n.get(m.kind) ?? 0) > 2)
    }
    if (!m) return null; const q = m, left = Math.max((g.shut.get('hit') ?? 0) - this.t, q.hurtT) - 0.12; if (left > 0) { g.wait = left; return null }
    return { to: this.at(q), t: 0.05, act: () => { if (!this.near(k, this.at(q), 1.2) || q.hp <= 0) return; const d = norm([q.x - e[0], 0, q.z - e[2]]); this.s.sim!.mobs.strike(q, i.dmg ?? 4, { kx: d[0], kz: d[2], kb: 0.3 }); this.shut(g, 'hit', 1 / (i.rate ?? 1.6)); this.wear(k) } }
  }

  // ------------------------------------------------------------ shooting
  private shoot(k: number, g: State, use: 'bow' | 'gun', e: NonNullable<Stack>): Job | null {
    const S = this.s, A = this.works.arms!; if (A.rounds.rule === 'off' || S.game.rules.turrets === 'off') return null
    const free = this.works.free, gun = use === 'gun' ? readGun(e[0])! : null, s = gun && statsOf(gun), r = this.rig(k), root = r && S.rigs.root(r), eye = this.eye(k)
    if (gun) {
      if (g.gun !== e[0]) { const u = unpack(e[2]); g.gun = e[0]; g.n = u.n; g.load = u.load }
      if (g.n <= 0) { // it loads by itself
        const id = free ? 'free' : this.holds(k, (q) => readAmmo(q)?.cal === s!.cal); if (!id) return null
        return { to: add(eye, [0, 0.5, 0]), t: s!.load * (s!.each ? s!.most * 0.6 : 1), act: () => { let n = 0; if (free) n = s!.most; else while (n < s!.most) { if (!this.fetch(k, (q) => q === id)) break; n++ } g.n = n; g.load = readAmmo(id)?.load ?? 's'; this.count(k, g) } }
      }
    } else if (!free && !this.holds(k, (q) => q === 'arrow')) return null
    const left = (g.shut.get('shot') ?? 0) - this.t
    const v = gun ? s!.speed : 50, far = gun ? 40 : 20, body = (m: Mob): V3 => [m.x, m.y + m.h * 0.6, m.z]; let n = 0
    const m = this.mob(k, (m) => (m.def.mood === 'hostile' || (m.angry > 0 && !!m.foe)) && m.def.gait !== 'none' && n++ < 24 && A.rounds.clear2(add(eye, mul(norm(sub(body(m), eye)), 0.9)), body(m), root), far); if (!m) return null; if (left > 0.2) { g.wait = left - 0.15; return null }
    const lead = add(body(m), mul([m.vx, 0, m.vz], len(sub(body(m), eye)) / v)), d0 = sub(lead, eye), arc = lob(d0, v, gun ? 0 : 20) ?? d0, d = norm(len(arc) ? arc : d0), to = add(eye, mul(d, 1.5))
    return { to, t: 0, soon: left, see: add(to, mul(d, 8)), act: () => {
      if (m.hp <= 0) return; this.shut(g, 'shot', gun ? Math.max(0.12, 1 / s!.rate) : 1.1)
      if (gun) { g.n--; const c = root ? root.speedAt(...to) : ([0, 0, 0] as V3); A.mounts.bullets.fire(to, d, s!, g.load, { by: null, name: root?.by ?? '', from: root, carried: c, seed: (R() * 1e9) | 0, wide: s!.aim * 1.6, may: true, quiet: gun.extra === 's' }); if (g.n <= 0 || g.n % 5 === 0) this.count(k, g); return }
      if (!this.fetch(k, (q) => q === 'arrow') && !free) return
      S.sim!.launch('arrow', add(to, mul(d, 0.4)), mul(d, v), 6, !free); this.wear(k)
    } }
  }
  /** Writes down how many rounds are left in its gun. */
  private count(k: number, g: State) { const it = this.items(k), e = it[0]; if (!e || e[0] !== g.gun) return; const w = pack(Math.max(0, g.n), g.load); it[0] = w ? [e[0], 1, w] : [e[0], 1]; this.save(k, it) }

  // ------------------------------------------------------------ water and repairs
  private water(k: number): Job | null {
    // A pond that fills up again by itself lends its water.
    const w = this.w; let src: V3 | null = null, at: V3 | null = null
    this.look(k, 'bucket', (c, s, p) => { if (!src && isWater(s) && !variantOf(s) && [0, 1, 4, 5].filter((d) => { const q = w.get(c[0] + DIR6[d][0], c[1], c[2] + DIR6[d][2]); return isWater(q) && !variantOf(q) }).length >= 2) src = p; return null }); if (!src) return null
    const tank = this.look(k, 'bucket', (c, s, p) => { const t = this.s.meta.get(posKey(...c))?.tank; if (defOf(s).key !== 'tank' || (t && t[1] > 1e-3 && (t[0] !== 'water' || t[1] > TANK - 1))) return null; at = p; return { to: p, t: 0, act: () => { const m: Meta = this.s.meta.get(posKey(...c)) ?? {}; this.s.worldMeta([[posKey(...c), { ...m, tank: ['water', Math.min(TANK, (m.tank?.[1] ?? 0) + 1)] }]]); this.puff(p, 0, 'pour') } } })
    if (!tank || !at) return null; const go = tank, up = add(at, [0, 0.8, 0]) as V3
    return { to: src, t: 0.25, act: () => { this.puff(src!, 0, 'fill'); const g = this.get(k), r = this.rig(k), l = r ? r.local(...up) : up; g.job = { ...go, to: up }; g.t = 0.3 + len(sub(l, g.at)) / 7; g.at = l; this.works.pose(k, l, null) } }
  }
  private mend(k: number, g: State): Job | null {
    const H = this.works.arms!.harm
    return this.look(k, 'wrench', (c, _s, p) => { const q = posKey(...c), mark = 'c' + q; if (H.part(q) <= 0 || !this.free(k, g, mark)) return null; return { to: p, t: 0.7, mark, act: () => { if (H.mend(q)) this.puff(p, 0, 'clank') } } })
  }
  private fish(k: number, g: State): Job | null {
    if (g.fishing > this.t) return null; const w = this.w
    const j = this.look(k, 'rod', (c, s, p) => (isWater(s) && !w.get(c[0], c[1] + 1, c[2]) && isWater(w.get(c[0], c[1] - 1, c[2])) ? { to: [p[0], p[1] + 0.9, p[2]], t: 7 + R() * 9, act: () => { this.puff([p[0], p[1] + 0.4, p[2]], 0, 'fill'); const q = R(); this.keep(k, [[q < 0.62 ? 'trout' : q < 0.92 ? 'salmon' : q < 0.97 ? 'string' : 'leather', 1]], [p[0], p[1] + 0.8, p[2]]); this.wear(k); g.fishing = this.t + 0.5 } } : null)); return j
  }

  // ------------------------------------------------------------ carrying
  /** Is there something of use in a container? */
  private offers(p: V3, ok: (id: string) => boolean): boolean {
    const key = defOf(this.w.get(...p)).key; for (const b of this.both(p)) for (const [i, e] of (this.s.sim?.stock(...b) ?? []).entries()) if (e && gives(key, i) && ok(e[0])) return true; return false
  }
  private take(k: number, g: State, p: V3, ok: (id: string) => boolean, n: number) {
    const key = posKey(...p), flat = this.flat(p), e = flat ? this.works.belts.pick(key, ok, n) : pull(this.s, this.both(p), ok, n)
    if (e) { const it = this.items(k); it[1] = (e[2] ? [e[0], e[1], e[2]] : [e[0], e[1]]) as Stack; this.save(k, it) }
    // On a belt it waits for what is just about to come by.
    else if (flat && this.works.belts.coming(key, ok) && this.works.belts.pace(key) > 0) { g.job = { to: this.over(p), t: 0, act: () => this.take(k, g, p, ok, n) }; g.t = 0.05 }
  }
  private collect(k: number, g: State, use: Use): Job | null {
    const goals = this.goals(k); if (!goals.length) return null
    const carry = use === 'carry', ok = (id: string) => (!carry || this.passes(k, id)) && goals.some((p) => this.wants(p, id)), from = carry ? this.linked(k, 'take') : [], n = clamp(Math.round(Number(this.cfg(k).n) || 16), 1, 64)
    // Several places take turns.
    for (let i = 0; i < from.length; i++) {
      const p = from[(i + (g.turn = (g.turn + 1) % 64)) % from.length], key = posKey(...p); if (this.flat(p) ? !this.works.belts.coming(key, ok) : !this.offers(p, ok)) continue
      return { to: this.over(p), t: 0.04, act: () => this.take(k, g, p, ok, n) }
    }
    if (from.length) return null
    const L = this.s.loose, eye = this.eye(k); let best: { d: number; p: V3 } | null = null, b = REACH + 0.8
    for (const [d, e] of L.v) { if (e.t < 1 || !e.rest) continue; const p: V3 = [e.d.x, e.d.y + 0.15, e.d.z], l = len(sub(p, eye)); if (l < b && ok(e.d.id) && this.free(k, g, 'd' + d)) { b = l; best = { d, p } } }
    if (!best) return null; const { d, p } = best
    return { to: p, t: 0.05, mark: 'd' + d, act: () => { const o = this.s.drops.get(d); if (!o || !this.near(k, [o.x, o.y, o.z], 1)) return; this.s.all({ t: 'taken', d, pid: 0 }); if (o.w) { const it = this.items(k), i = it.findIndex((e, j) => j > 0 && !e); if (i > 0) { it[i] = [o.id, o.n, o.w]; this.save(k, it); return } } this.stow(k, [[o.id, o.n]], p) } }
  }
}
const info = (id: string) => itemInfo(id)!
const mid = (p: V3 | readonly number[]): V3 => [p[0] + 0.5, p[1] + 0.5, p[2] + 0.5]
/** Where the claw hangs while there is nothing to do. */
export const REST = (p: readonly number[]): V3 => [p[0] + 0.5, p[1] + 1.35, p[2] - 0.75]
