import { B, CURRENT, defOf, DIR6, LIQUID, ROT_DIR, SOLID, TURNS, variantOf } from '../content/blocks'
import { keyPos, posKey, type Batch, type World } from '../engine/world'
import { forBatch } from '../engine/world'
import { flowAt, fluidAt } from '../engine/physics'
import type { Rig, Rigs } from '../motion/rigs'
import type { Cfg, Meta, MetaMap } from '../net/codec'

/** The three kinds of nets: what turns, what carries current, and what holds liquid. */
export type Kind = 0 | 1 | 2
const FLAG = [TURNS, CURRENT, LIQUID]
/** Units an engine gives at full power. */
export const GIVES: Record<string, number> = { crank: 5, steam_engine: 160, combustion_engine: 100, motor: 60 }
/** Units of current a reactor gives once it is warm, and how warm that is. */
export const REACTOR = 600, WARM = 45
/** Units a machine needs while it works. */
export const NEEDS: Record<string, number> = { crusher: 24, press: 20, saw: 20, mixer: 16, refinery: 20, centrifuge: 40, drill_head: 25, pump: 8, winch: 24, generator: 60, radar: 8, sonar: 5, belt: 0.5, arm: 6 }
/** Seconds of work at full power: a piece of coal in a steam engine, a bucket of fuel in a combustion engine. */
export const COAL = 80, BUCKET = 90, /** And in a jet engine. */ GULP = 30
/** What a tank and a battery hold: buckets, and units times seconds. */
export const TANK = 16, CHARGE = 12000
/** A steam engine takes these, with how long they last compared to coal. */
export const BURNS: Record<string, number> = { coal: 1, charcoal: 1, blaze_coal: 1.5 }
/** Vehicles up to this size need no shafts, cables or pipes: touching is enough. */
export const SMALL = 400

export interface PNet {
  id: number; kind: Kind
  /** Every cell, and how much faster than the net itself it turns there. */
  cells: Map<number, number>
  /** Machines in it, by kind of block. */
  parts: [number, string][]
  /** A whole small vehicle. */
  whole: number
  give: number; need: number
  /** Share of what is wanted that arrives, 0–1, and how fast shafts turn, −1 to 1. */
  ratio: number; speed: number
}
/** Things that a net asks about a machine. */
export interface Host {
  world: World; meta: MetaMap; rigs: Rigs
  /** The signal at a machine, if one leads there. */
  sig(k: number): number | undefined
  /** Fuel never runs out. */
  free(): boolean
  /** Changes what is stored in a machine. Not given where someone else keeps the books. */
  store?(k: number, m: Meta | null): void
  /** What a machine would take now, in units, as far as somebody knows. */
  want(k: number, key: string): number
  /** Is somebody turning this crank? */
  cranked(k: number): boolean
  /** Units a hub with sails or a water wheel gives. */
  mill(k: number): number
  day(): number
  /** Finds coal in a chest beside a cell, or anywhere on a small vehicle, and takes one piece. */
  coal?(k: number, net: PNet): string | null
}

/** Works out who gets how much. Runs where the machines are looked after, and for a vehicle also on its driver's computer. */
export class Power {
  private nets: Map<number, PNet>[] = [new Map(), new Map(), new Map()]
  private all: Set<PNet>[] = [new Set(), new Set(), new Set()]
  private revs = new Map<number, string>()
  /** How hard each engine works, 0–1, and how much each generator gives. */
  load = new Map<number, number>()
  /** Seconds until a cold steam engine looks for coal again. */
  private lit = new Map<number, number>()
  constructor(private h: Host) {}
  /** Places where a nuclear blast in the air has knocked out everything electric, and for how long. */
  dark: { x: number; z: number; r: number; t: number }[] = []
  darken(x: number, z: number, r: number, t: number) { this.dark.push({ x, z, r, t }) }
  /** Is there no current at a machine because of that? */
  out(k: number) { if (!this.dark.length) return false; const p = keyPos(k), r = this.h.rigs.at(p[0], p[2]), q = r ? r.real(p[0], p[1], p[2]) : p; return this.dark.some((d) => Math.hypot(d.x - q[0], d.z - q[2]) < d.r) }
  clear() { this.dark = []; for (const m of this.nets) m.clear(); for (const s of this.all) s.clear(); this.load.clear(); this.lit.clear(); this.revs.clear() }
  private cfg(k: number): Cfg { return this.h.meta.get(k)?.cfg ?? NOCFG }
  /** The net a machine is part of. */
  net(k: number, kind: Kind): PNet | null {
    const had = this.nets[kind].get(k); if (had) return had
    const [x, y, z] = keyPos(k), s = this.h.world.get(x, y, z); if (!FLAG[kind][s >> 6]) return null
    const r = this.h.rigs.at(x, z), n: PNet = { id: k, kind, cells: new Map(), parts: [], whole: 0, give: 0, need: 0, ratio: 1, speed: 0 }
    const root = r && this.h.rigs.root(r), fam = root ? this.h.rigs.family(root) : null
    if (fam && fam.reduce((a, q) => a + this.h.rigs.of(q).n, 0) <= SMALL) {
      n.whole = root!.id
      for (const q of fam) { const c = this.h.rigs.of(q); for (let i = 0; i < c.n; i++) if (FLAG[kind][c.st[i] >> 6]) this.join(n, posKey(...c.pos(i)), c.st[i], 1) }
    } else this.flood(n, k)
    for (const q of n.cells.keys()) if (q < n.id) n.id = q
    this.all[kind].add(n)
    return n
  }
  private join(n: PNet, k: number, s: number, m: number) { n.cells.set(k, m); this.nets[n.kind].set(k, n); const key = defOf(s).key; if (!PLAIN.has(key)) n.parts.push([k, key]) }
  private flood(n: PNet, k0: number) {
    const w = this.h.world, F = FLAG[n.kind], list = [k0]; this.join(n, k0, w.get(...keyPos(k0)), 1)
    for (let i = 0; i < list.length && i < 8000; i++) {
      const k = list[i], [x, y, z] = keyPos(k), s = w.get(x, y, z), key = defOf(s).key, m = n.cells.get(k)!
      const go = (X: number, Y: number, Z: number, d: number) => {
        const q = posKey(X, Y, Z), t = w.get(X, Y, Z); if (!F[t >> 6] || n.cells.has(q) || this.nets[n.kind].has(q)) return
        if (n.kind === 0 && !(turnsTo(s, d) && turnsTo(t, d ^ 1))) return
        let e = m; if (n.kind === 0 && key === 'gearbox') { if (sideOf(this.cfg(k).fast) === d) e *= Number(this.cfg(k).gear ?? 2) || 1 }
        if (n.kind === 0 && defOf(t).key === 'gearbox') { if (sideOf(this.cfg(q).fast) === (d ^ 1)) e /= Number(this.cfg(q).gear ?? 2) || 1 }
        this.join(n, q, t, Math.max(0.0625, Math.min(16, e))); list.push(q)
      }
      for (let d = 0; d < 6; d++) go(x + DIR6[d][0], y + DIR6[d][1], z + DIR6[d][2], d)
      // Belts pass it on up and down their slopes.
      if (key === 'belt') for (const [X, Y, Z, d] of leaning(w, x, y, z, s)) go(X, Y, Z, d)
      // Across a mover to what it carries, and back.
      if (MOVES.has(key)) for (const r of this.h.rigs.map.values()) if (r.at === k) { const p = r.cfg.plate as number | undefined; if (p !== undefined) go(...keyPos(p), Math.min(5, variantOf(s) & 7)) }
      const r = this.h.rigs.at(x, z); if (r?.at && r.cfg.plate === k) { const p = keyPos(r.at); go(...p, Math.min(5, variantOf(w.get(...p)) & 7) ^ 1) }
    }
  }
  private drop(n: PNet) { for (const k of n.cells.keys()) if (this.nets[n.kind].get(k) === n) this.nets[n.kind].delete(k); this.all[n.kind].delete(n) }
  /** Takes nets apart that a change could have joined or cut. */
  change(b: Batch) {
    let n = 0
    forBatch(b, (x, y, z, s) => {
      if (n++ > 20000) return
      if (s >> 6 === BELT) for (const [X, Y, Z] of leaning(this.h.world, x, y, z, s)) for (const kind of [0, 1] as Kind[]) { const e = this.nets[kind].get(posKey(X, Y, Z)); if (e) this.drop(e) }
      for (const kind of [0, 1, 2] as Kind[]) { if (!this.nets[kind].size) continue; for (let d = -1; d < 6; d++) { const q = d < 0 ? posKey(x, y, z) : posKey(x + DIR6[d][0], y + DIR6[d][1], z + DIR6[d][2]), e = this.nets[kind].get(q); if (e) this.drop(e) } }
    })
  }
  /** The settings of a machine changed how it is joined to others. */
  touch(k: number) { for (const kind of [0, 1, 2] as Kind[]) { const n = this.nets[kind].get(k); if (n) this.drop(n) } }
  /** Drops the nets of a vehicle whose parts came or went. */
  watch() {
    for (const kind of [0, 1, 2] as Kind[]) for (const n of [...this.all[kind]]) if (n.whole) { const r = this.h.rigs.get(n.whole); if (!r || this.sign(r) !== (this.revs.get(n.whole * 4 + kind) ?? '')) { this.revs.set(n.whole * 4 + kind, r ? this.sign(r) : ''); this.drop(n) } }
  }
  private sign(r: Rig) { return this.h.rigs.family(r).map((q) => q.id + ':' + q.rev).join() }
  /** What of it arrives at a machine, 0–1. Machines take either turning or current. */
  share(k: number): number {
    const a = this.net(k, 0), b = this.net(k, 1)
    return Math.max(a && a.give > 0.01 ? Math.min(1, a.ratio) : 0, b && b.give > 0.01 ? Math.min(1, b.ratio) : 0)
  }
  /** How fast it turns there, −1 to 1 and more behind a gearbox. */
  turn(k: number): number { const n = this.nets[0].get(k); return n ? n.speed * (n.cells.get(k) ?? 1) : 0 }
  /** Is anything left to burn? */
  fueled(k: number, key: string, m: Meta | undefined): boolean {
    if (key === 'crank') return this.h.cranked(k)
    if (this.h.free()) return true
    if (key === 'steam_engine') return (m?.fire ?? 0) > 0
    if (key === 'combustion_engine' || key === 'jet_engine') return !!this.find(k, 'fuel')
    return true
  }
  /** The fullest tank of a liquid that a machine is joined to, or the machine itself. */
  find(k: number, what: string): number | null {
    const own = this.h.meta.get(k)?.tank; if (own && own[0] === what && own[1] > 0.0001) return k
    const n = this.net(k, 2); if (!n) return null
    let best: number | null = null, most = 0
    for (const [q, key] of n.parts) if (key === 'tank') { const t = this.h.meta.get(q)?.tank; if (t && t[0] === what && t[1] > most) { most = t[1]; best = q } }
    return best
  }
  /** Which nets there are at the machines given. */
  gather(keys: Iterable<number>) { for (const k of keys) for (const kind of [0, 1, 2] as Kind[]) this.net(k, kind) }

  /** One step. `only` limits it to the nets of one vehicle. */
  step(dt: number, only?: Set<number>) {
    this.watch(); if (this.dark.length && !only) { for (const d of this.dark) d.t -= dt; this.dark = this.dark.filter((d) => d.t > 0) }
    const H = this.h, use = (n: PNet) => !only || only.has(this.h.rigs.root(this.h.rigs.at(...xz(n.id)) ?? NORIG)?.id ?? 0)
    // Current first: what batteries, panels and generators can give at the moment.
    for (const n of this.all[1]) {
      if (!use(n)) continue
      if (this.dark.length && this.out(n.id)) { n.give = n.ratio = n.speed = 0; continue }
      let need = 0, give = 0, store = 0, room = 0; const cells: number[] = []
      for (const [k, key] of n.parts) {
        const sig = H.sig(k), off = sig !== undefined && Math.abs(sig) < 0.5
        if (key === 'generator') give += (this.load.get(k) ?? 0) * 60 * 0.9
        else if (key === 'solar_panel') give += sunny(H, k) * 3
        else if (key === 'reactor') give += Math.min(1, (H.meta.get(k)?.fire ?? 0) / WARM) * REACTOR
        else if (key === 'battery') { const q = H.meta.get(k)?.tank?.[1] ?? 0; cells.push(k); store += H.free() ? CHARGE : q; room += CHARGE - q }
        else if (key === 'motor') { if (!off) need += this.motor(k) }
        else if (!off && !this.turned(k)) need += H.want(k, key)
      }
      const can = give + (store > 1 ? 1e9 : 0), ratio = need > 0.01 ? Math.min(1, can / need) : 1
      n.need = need; n.give = give + (store > 1 ? Math.max(need, 1) : 0); n.ratio = ratio
      n.speed = ratio
      if (H.store && cells.length) {
        // What is left over fills the batteries, what is missing comes out of them.
        const over = (give - Math.min(need, can)) * dt; if (Math.abs(over) > 1e-4 && !(H.free() && over < 0)) for (const k of cells) { const m = H.meta.get(k), q = m?.tank?.[1] ?? 0, part = over > 0 ? (room > 0 ? (CHARGE - q) / room : 0) : store > 0 ? q / store : 0, v = Math.max(0, Math.min(CHARGE, q + over * part)); this.keep(k, m, ['charge', v], Math.floor(v / 600) !== Math.floor(q / 600)) }
      }
    }
    for (const n of this.all[0]) {
      if (!use(n)) continue
      let need = 0, first = 0, gens = 0, genNeed = 0, speed = 0; const run: [number, string, number][] = []
      for (const [k, key] of n.parts) {
        const sig = H.sig(k), off = sig !== undefined && Math.abs(sig) < 0.5, m = n.cells.get(k) ?? 1
        if (key === 'hub') { const g = H.mill(k); if (g > 0) first += g; else need += H.want(k, key) * m }
        else if (key in GIVES) { if (!off && this.fueled(k, key, H.meta.get(k))) run.push([k, key, GIVES[key] * (sig === undefined ? 1 : Math.min(1, Math.abs(sig) / 100)) * (key === 'motor' ? this.volts(k) : 1)]) }
        else if (key === 'generator') { gens++; if (this.hungry(k)) genNeed += 60 * m }
        else if (!off) need += H.want(k, key) * m
      }
      // Engines give what is asked of them. Cranks and mills first, then those that burn, then those that draw current.
      const cap = run.reduce((a, r) => a + r[2], 0), extra = Math.min(genNeed, Math.max(0, first + run.reduce((a, r) => a + (r[1] === 'motor' ? 0 : r[2]), 0) - need)), all = need + extra, give = first + cap
      n.need = all; n.give = give; n.ratio = all > 0.01 ? Math.min(1, give / all) : 1
      let left = Math.max(0, Math.min(all, give) - first)
      // A cold steam engine is lit when something asks for it and coal is at hand.
      if (all > first + 0.5) for (const [k, key] of n.parts) if (key === 'steam_engine' && !((H.meta.get(k)?.fire ?? 0) > 0)) { const v = H.sig(k), t = this.lit.get(k) ?? 0; if ((v === undefined || Math.abs(v) >= 0.5) && t <= 0) { this.lit.set(k, 2); this.stoke(k) } else this.lit.set(k, t - dt) }
      run.sort((a, b) => RANK[a[1]] - RANK[b[1]])
      for (const [k, key, g] of run) { const u = Math.min(left, g), l = g ? u / GIVES[key] : 0; left -= u; this.load.set(k, l); this.burn(k, key, l, dt, n) }
      for (const [k, key] of n.parts) if (key in GIVES && !run.some((r) => r[0] === k)) this.load.delete(k)
      for (const [k, key] of n.parts) if (key === 'generator') { const u = genNeed > 0.01 ? extra / genNeed : 0; this.load.set(k, u) }
      const target = give < 0.5 ? 0 : all > 0.5 ? 0.25 + 0.75 * n.ratio : 0.35
      speed = n.speed + (target - n.speed) * Math.min(1, dt * 2.5); n.speed = Math.abs(speed) < 0.004 ? 0 : speed; void gens
    }
  }
  /** What a motor asks for: whatever its shafts lack. */
  private motor(k: number) { const n = this.net(k, 0); if (!n) return 0; const l = n.parts.filter((p) => p[1] === 'motor').length || 1, others = n.parts.reduce((a, p) => a + (p[1] !== 'motor' && p[1] in GIVES && this.load.has(p[0]) ? GIVES[p[1]] : 0), 0); return Math.max(0, Math.min(60, (n.need - others) / l)) }
  /** Is this machine already turned by a shaft? Then it takes no current. */
  private turned(k: number) { const n = this.net(k, 0); return !!n && n.give > 0.5 && n.parts.some((p) => p[1] in GIVES || p[1] === 'hub') && !n.parts.every((p) => p[1] === 'motor' || !(p[1] in GIVES) && p[1] !== 'hub') }
  /** What a motor gets to run on. */
  private volts(k: number) { const n = this.net(k, 1); return n && n.give > 0.01 ? n.ratio : 0 }
  /** Would current from this generator be of any use? */
  private hungry(k: number) { const n = this.net(k, 1); if (!n) return false; for (const [q, key] of n.parts) if (key === 'battery') { if ((this.h.meta.get(q)?.tank?.[1] ?? 0) < CHARGE - 1) return true } return n.need > 0.01 }
  private burn(k: number, key: string, load: number, dt: number, n: PNet) {
    const H = this.h; if (!H.store || H.free()) return
    const m = H.meta.get(k)
    if (key === 'steam_engine') {
      // The fire burns on slowly while nothing is asked of it.
      const left = (m?.fire ?? 0) - dt * (0.08 + 0.92 * load)
      if (left > 0) this.keep(k, { ...m, fire: left }, undefined, Math.floor(left / 5) !== Math.floor((m?.fire ?? 0) / 5))
      else { const c = H.coal?.(k, n) ?? null; H.store(k, { ...m, fire: c ? COAL * (BURNS[c] ?? 1) : 0 }) }
    } else if (key === 'combustion_engine') {
      this.sip(k, (dt * (0.06 + 0.94 * load)) / BUCKET)
    }
  }
  /** Takes some buckets of fuel out of the tank a machine is joined to. */
  sip(k: number, n: number) { const t = this.find(k, 'fuel'); if (t === null) return; const q = this.h.meta.get(t)!, a = q.tank![1], v = Math.max(0, a - n); this.keep(t, q, ['fuel', v], Math.floor(v * 4) !== Math.floor(a * 4) || v === 0) }
  /** Lights the fire of a cold steam engine if coal is at hand. */
  stoke(k: number) { const H = this.h; if (!H.store || H.free() || (H.meta.get(k)?.fire ?? 0) > 0) return; const n = this.net(k, 2), c = H.coal?.(k, n ?? EMPTYNET) ?? null; if (c) H.store(k, { ...H.meta.get(k), fire: COAL * (BURNS[c] ?? 1) }) }
  /** Small changes stay here and are only told to others now and then. */
  private keep(k: number, m: Meta | undefined, tank: [string, number] | undefined, tell: boolean) { const n: Meta = { ...m, ...(tank ? { tank } : {}) }; if (tell) this.h.store!(k, n); else this.h.meta.set(k, n) }
  /** Every net of a kind, for whoever shows them. */
  list(kind: Kind): Iterable<PNet> { return this.all[kind] }
}
const RANK: Record<string, number> = { crank: 0, steam_engine: 1, combustion_engine: 2, motor: 3 }
/** The side a gearbox turns faster, or −1. */
export const sideOf = (v: unknown) => (v === undefined || v === '' ? -1 : Number(v))
/** The belts that a belt meets one step up or down. */
function leaning(w: World, x: number, y: number, z: number, s: number): [number, number, number, number][] {
  const out: [number, number, number, number][] = [], end = (q: number): number => { const f = (variantOf(q) >> 2) & 3, d = ROT_DIR[variantOf(q) & 3]; return f === 1 ? d : f === 2 ? d ^ 1 : -1 }, up = end(s)
  if (up >= 0) out.push([x + DIR6[up][0], y + 1, z + DIR6[up][2], up])
  for (const d of [0, 1, 4, 5]) { const X = x + DIR6[d][0], Z = z + DIR6[d][2], q = w.get(X, y - 1, Z); if (q >> 6 === BELT && end(q) === (d ^ 1)) out.push([X, y - 1, Z, d]) }
  return out
}
const BELT = B.belt >> 6
const NOCFG: Cfg = {}, PLAIN = new Set(['shaft', 'pipe', 'power_cable', 'gearbox']), MOVES = new Set(['hinge', 'hub', 'piston', 'slider'])
const EMPTYNET: PNet = { id: 0, kind: 2, cells: new Map(), parts: [], whole: 0, give: 0, need: 0, ratio: 1, speed: 0 }
const NORIG = { id: 0, parent: 0 } as Rig
const xz = (k: number): [number, number] => { const p = keyPos(k); return [p[0], p[2]] }
/** Does a shaft that ends here turn what lies in this direction? Shafts only at their two ends, everything else on all sides. */
export function turnsTo(s: number, d: number) { return defOf(s).key !== 'shaft' || (variantOf(s) & 3) === d >> 1 }
function sunny(H: Host, k: number) {
  const [x, y, z] = keyPos(k), r = H.rigs.at(x, z), p = r ? r.real(x + 0.5, y + 1.2, z + 0.5) : [x + 0.5, y + 1.2, z + 0.5]
  // Something right above keeps the sun off.
  for (let i = 1; i < 12; i++) if (SOLID[H.world.get(x, y + i, z)] && defOf(H.world.get(x, y + i, z)).key !== 'glass') return 0
  if (r) for (let i = 0; i < 24; i += 2) if (SOLID[H.world.get(Math.floor(p[0]), Math.floor(p[1]) + i, Math.floor(p[2]))]) return 0
  return H.day()
}
/** How strongly flowing water turns a wheel at a place. */
export function stream(w: World, x: number, y: number, z: number): number { if (fluidAt(w, x + 0.5, y + 0.5, z + 0.5) !== 1) return 0; const f = flowAt(w, x + 0.5, y + 0.5, z + 0.5); return Math.hypot(f[0], f[1]) }
export { B }
