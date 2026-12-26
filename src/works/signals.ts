import { dustAt } from '../weapons/nuke'
import { B, defOf, DIR6, noseOf, SIGNAL, SOLID, variantOf } from '../content/blocks'
import { machineOf, ON } from '../content/machines'
import { raycast } from '../engine/physics'
import { BatchBuilder, inYard, keyPos, posKey, type Batch } from '../engine/world'
import { itemInfo } from '../game/items'
import { MOVERS } from '../motion/groups'
import { spin, yawOf } from '../motion/math'
import type { Cfg, Meta } from '../net/codec'
import { hourOf, type Player, type Session } from '../net/session'
import { LEAF, leafCells } from '../net/use'
import { isOn, work, type Mem } from './logic'
import { trackOf } from './movers'
import { Cables, type Net } from './nets'

export const TICK = 0.05
/** What a player in a seat holds down, one bit each. */
export const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'w', 's', 'a', 'd', 'up', 'down', 'fire', 'aim'] as const
/** Outputs of a seat besides the single keys: between −100 and 100. */
export const LEVERS: Record<string, [string, string]> = { gas: ['w', 's'], steer: ['d', 'a'], lift: ['up', 'down'] }
/** Kinds of machines that answer to a number others need to know as well: how they look, sound or push depends on it. */
const SHOWN = new Set(['catapult', 'gauge', 'sounder', 'hub', 'wheel', 'flap', 'burner', 'pump', 'winch', 'hinge', 'piston', 'slider', 'helm', 'coupling', 'radio', 'steam_engine', 'combustion_engine', 'motor', 'gearbox', 'drill_head', 'plow', 'crusher', 'press', 'saw', 'mixer', 'refinery', 'centrifuge', 'reactor', 'nuke', 'rail_switch', 'logic', 'sensor', 'breech', 'hardpoint', 'shell', 'gun_mount', 'targeting', 'radar', 'sonar', 'camera', 'screen', 'ballast', 'jet_engine', 'belt', 'chute', 'arm', 'keeper'])
/** Machines that are switched on and off by a signal and show it. */
const LIT = new Set(['headlight'])

interface Node { out: number; outs?: Record<string, number>; mem: Mem; again: number; links?: number }
/** Everything that has to do with signals. Only the host runs one; the others hear what they need to show. */
export class Signals {
  cables: Cables
  private nodes = new Map<number, Node>()
  /** Who is linked to a machine: the source, and which of its outputs and which input it means. */
  private into = new Map<number, { k: number; out: string; in: string }[]>()
  private linked = new Map<number, number[]>()
  private wake = new Set<number>()
  private pulled = new Map<number, number>()
  /** The last value a door, a lamp or TNT was given. */
  private last = new Map<number, number>()
  private t = 0
  private tick = 0
  private keys = new Map<number, number>()
  /** Values that everyone knows, and those that changed since the last message. */
  vals = new Map<number, number>()
  private news = new Map<number, number>()
  /** Something that moves blocks, burns or turns was given a new value. */
  onValue: (k: number, key: string, v: number) => void = () => {}
  /** Extra outputs: how movers and the like stand. */
  /** Seats whose passengers go flying after this step. */
  private thrown: number[] = []
  constructor(private s: Session) {
    this.cables = new Cables(() => s.world)
    this.cables.made = (n) => { for (const e of n.ends) { const q = this.nodes.get(e.k); if (!q) continue; const v = this.gives(e.k, q, n, e.side); if (v !== undefined) n.from.set(e.k, v) } this.settle(n) }
    this.cables.gone = (n) => { for (const e of n.ends) this.wake.add(e.k); for (const k of n.from.keys()) this.wake.add(k) }
    s.works.finds.seen = [(k, id, was) => { if (!id || (was && id !== was)) this.forget(k); this.wake.add(k) }]
  }
  private get w() { return this.s.world }
  cfg(k: number): Cfg { return this.s.meta.get(k)?.cfg ?? NOCFG }
  private node(k: number): Node { let n = this.nodes.get(k); if (!n) this.nodes.set(k, (n = { out: 0, mem: { v: 0 }, again: 0 })); return n }
  private forget(k: number) { this.nodes.delete(k); this.keys.delete(k); if (this.vals.delete(k)) this.news.set(k, NaN); this.unlink(k) }
  /** Starts over, after a world was loaded or taken over. */
  load() {
    this.cables.clear(); this.nodes.clear(); this.into.clear(); this.linked.clear(); this.wake.clear(); this.last.clear(); this.vals.clear()
    for (const [k, m] of this.s.meta) if (m.links?.length) this.link(k, m)
    for (const k of this.s.works.finds.at.keys()) this.wake.add(k)
    this.first = true
  }
  private first = true

  // ------------------------------------------------------------ links
  private unlink(k: number) { const l = this.linked.get(k); if (!l) return; this.linked.delete(k); for (const t of l) { const r = this.into.get(t)?.filter((e) => e.k !== k); if (r?.length) this.into.set(t, r); else this.into.delete(t); this.wake.add(t) } }
  private link(k: number, m: Meta | undefined) {
    this.unlink(k); if (!m?.links?.length) return
    const to: number[] = []
    m.links.forEach((t, i) => { const e = m.ends?.[i] ?? ['', '']; if (PLACES.has(e[0])) return; let l = this.into.get(t); if (!l) this.into.set(t, (l = [])); l.push({ k, out: e[0], in: e[1] }); to.push(t); this.wake.add(t) })
    this.linked.set(k, to)
  }
  /** Settings or links were changed. */
  meta(list: [number, Meta | null][]) { for (const [k, m] of list) { if (m?.links || this.linked.has(k)) this.link(k, m ?? undefined); if (this.s.works.finds.at.has(k) || this.into.has(k)) this.wake.add(k) } }
  /** Blocks were changed. */
  change(b: Batch) { this.cables.change(b) }
  /** Blocks went somewhere else with everything they are: their memory goes with them. */
  moved(to: Map<number, number>) {
    const n: [number, Node][] = [], v: [number, number][] = [], l: [number, number][] = [], q: [number, number][] = []
    for (const [a, b] of to) { const x = this.nodes.get(a); if (x) { n.push([b, x]); this.nodes.delete(a) } const y = this.vals.get(a); if (y !== undefined) v.push([b, y]); const z = this.last.get(a); if (z !== undefined) { l.push([b, z]); this.last.delete(a) } const m = this.keys.get(a); if (m !== undefined) { q.push([b, m]); this.keys.delete(a) } }
    this.carried = { n, v, l, q }
  }
  private carried: { n: [number, Node][]; v: [number, number][]; l: [number, number][]; q: [number, number][] } | null = null
  /** After the blocks have arrived there. */
  arrived() { const c = this.carried; if (!c) return; this.carried = null; for (const [k, x] of c.n) { this.nodes.set(k, x); this.wake.add(k) } for (const [k, x] of c.v) this.show(k, x); for (const [k, x] of c.l) this.last.set(k, x); for (const [k, x] of c.q) this.keys.set(k, x) }

  // ------------------------------------------------------------ reading
  /** The value of one output of a machine. */
  output(k: number, out = ''): number { const n = this.nodes.get(k), v = out ? n?.outs?.[out] : n?.out; return v ?? (out === 'start' || out === 'end' ? this.rests(k, out) : 0) }
  /** Whether something that has not moved since the world was opened stands at one of its ends. */
  private rests(k: number, end: 'start' | 'end'): number {
    const key = defOf(this.s.world.get(...keyPos(k))).key; if (!MOVERS.has(key)) return 0
    const t = trackOf(key, this.s.meta.get(k)?.cfg ?? {}); return t.mode !== 'spin' && Math.abs((this.s.works.movers?.at(k) ?? 0) - (end === 'start' ? t.from : t.to)) < 1e-3 ? 100 : 0
  }
  private port(c: Cfg, p: string): [number, number] | null { const v = (c.ports as Record<string, [number, number]> | undefined)?.[p]; return Array.isArray(v) ? v : null }
  /** All signals that lead into a machine at one of its inputs. The plain input takes whatever no other one claims. */
  inputs(k: number, p = '', skip = -2): number[] {
    const out: number[] = [], c = this.cfg(k), mine = this.port(c, p), ports = c.ports as Record<string, [number, number]> | undefined
    if (p && !mine && skip === -2) { /* only links */ } else for (const { net, side } of this.cables.at(k)) {
      if (side === skip && !mine) continue
      if (mine ? (mine[0] >= 0 && mine[0] !== side) || (mine[1] >= 0 && mine[1] !== net.hue) : ports && Object.entries(ports).some(([q, [d, h]]) => q !== p && (d < 0 || d === side) && (h < 0 || h === net.hue))) continue
      out.push(this.level(net, k))
    }
    for (const l of this.into.get(k) ?? []) if (l.in === p) out.push(this.output(l.k, l.out))
    return out
  }
  /** What a net carries, leaving out what the asking machine itself puts on it. */
  private level(n: Net, k: number) { if (!n.from.has(k)) return n.value; let v = 0; for (const [q, x] of n.from) if (q !== k && Math.abs(x) > Math.abs(v)) v = x; return v }
  /** The strongest signal at an input, or nothing if none leads there. */
  read(k: number, p = '', skip = -2): number | undefined { const l = this.inputs(k, p, skip); if (!l.length) return; let v = 0; for (const x of l) if (Math.abs(x) > Math.abs(v)) v = x; return v }
  /** What one of the things linked to a machine says to it. */
  private said(k: number, from: number) { const l = this.into.get(k)?.find((e) => e.k === from); return this.output(from, l?.out ?? '') }
  value(k: number) { return this.vals.get(k) }
  /** What it says itself. */
  out(k: number) { return this.node(k).out }

  // ------------------------------------------------------------ giving
  /** Sets what comes out of a machine. */
  give(k: number, v: number, outs?: Record<string, number>) {
    const n = this.node(k), same = n.out === v && (!outs || Object.entries(outs).every(([q, x]) => n.outs?.[q] === x))
    n.out = v; if (outs) n.outs = { ...n.outs, ...outs }
    if (same && this.tick > 2) { this.spread(k, n, false); return }
    this.spread(k, n, true)
  }
  /** Puts the outputs onto the cables and tells what they lead to. */
  private spread(k: number, n: Node, loud: boolean) {
    for (const { net, side } of this.cables.at(k)) {
      const v = this.gives(k, n, net, side)
      if (v === undefined) { if (net.from.has(k)) { net.from.delete(k); this.settle(net) } continue }
      if (net.from.get(k) === v) continue
      net.from.set(k, v); this.settle(net)
    }
    if (loud) for (const t of this.linked.get(k) ?? []) { this.pulled.set(t, k); this.wake.add(t) }
  }
  /** What a machine puts on a cable that reaches it from a side, or nothing if it only listens there. */
  private gives(k: number, n: Node, net: Net, side: number): number | undefined {
    const c = this.cfg(k), s = this.w.get(...keyPos(k)), d = defOf(s), ports = c.ports as Record<string, [number, number]> | undefined, nose = d.key === 'logic' && !ports?.out ? noseOf(variantOf(s)) : -1
    let v: number | undefined
    { if (d.key === 'logic') { if (ports?.out ? (ports.out[0] < 0 || ports.out[0] === side) && (ports.out[1] < 0 || ports.out[1] === net.hue) : side === nose) v = n.out }
      else if (GIVES.has(d.key) || d.shape === 'button' || d.shape === 'lever') {
        const named = ports && Object.entries(ports).filter(([, [e, h]]) => (e < 0 || e === side) && (h < 0 || h === net.hue))
        if (named?.length) { for (const [q] of named) if (n.outs && q in n.outs) v = n.outs[q]; else if (q === 'out') v = n.out } else if (d.key !== 'seat' && !ONLYNAMED.has(d.key) && !(d.key === 'radio' && c.mode !== 'receive')) v = n.out
      }
    }
    return v
  }
  private settle(n: Net) { let v = 0; for (const x of n.from.values()) if (Math.abs(x) > Math.abs(v)) v = x; if (v === n.value) return; n.value = v; for (const e of n.ends) this.wake.add(e.k) }
  show(k: number, v: number) { v = Math.round(v * 10) / 10; if ((this.vals.get(k) ?? 0) === v && this.vals.has(k)) return; this.vals.set(k, v); this.news.set(k, v) }
  /** Has a machine looked at again. */
  touch(k: number) { this.wake.add(k) }
  /** What a player in a seat is pressing. */
  press(k: number, mask: number) { if ((this.keys.get(k) ?? 0) === mask) return; if (mask) this.keys.set(k, mask); else this.keys.delete(k); this.wake.add(k) }

  // ------------------------------------------------------------ running
  step(dt: number) {
    this.t += Math.min(dt, 0.25)
    while (this.t >= TICK) { this.t -= TICK; this.turn() }
    if (this.news.size && this.tick - this.told >= 2) { this.told = this.tick; const l: number[] = []; for (const [k, v] of this.news) l.push(k, v); this.news.clear(); this.s.all({ t: 'sig', l }, this.s.pid) }
  }
  private told = 0
  get now() { return this.tick * TICK }
  private b: BatchBuilder | null = null
  private set(x: number, y: number, z: number, s: number) { if (this.w.get(x, y, z) !== s) (this.b ??= new BatchBuilder(this.w)).set(x, y, z, s) }
  private turn() {
    this.tick++
    const now = this.now
    if (this.tick % 5 === 0) for (const k of this.s.works.finds.of('sensor')) this.wake.add(k)
    if (this.tick % 10 === 0) for (const k of this.s.works.finds.of('radio')) this.wake.add(k)
    if (this.waits.size) for (const [k, t] of this.waits) if (t <= now + 1e-6) { this.waits.delete(k); this.wake.add(k) }
    if (!this.wake.size) return this.flush()
    const list = [...this.wake], done: [number, number, Record<string, number>?][] = []; this.wake.clear()
    for (const k of list) this.look(k, now, done)
    this.pulled.clear()
    // All answers are given at once, after everyone has listened. So loops are only slow, never endless.
    for (const [k, v, o] of done) this.give(k, v, o)
    for (const k of this.thrown.splice(0)) this.s.fleet?.eject(k)
    this.flush(); this.first = false
  }
  private flush() { if (!this.b) return; const b = this.b.build(this.w); this.b = null; if (b.size) this.s.worldEdit(b) }
  private waits = new Map<number, number>()
  private look(k: number, now: number, done: [number, number, Record<string, number>?][]) {
    const p = keyPos(k); if (!this.w.has(p[0], p[2])) return
    const s = this.w.get(...p), d = defOf(s), v = variantOf(s), c = this.cfg(k)
    if (d.shape === 'button' || d.shape === 'lever') { done.push([k, v & 8 ? 100 : 0]); return }
    if (LEAF.has(d.shape)) {
      // The two halves of a door count as one.
      let k0 = k, x: number | undefined, pull: number | undefined
      for (const q of leafCells(this.w, ...p)) { const e = posKey(...q); k0 = Math.min(k0, e); const y = this.read(e); if (y !== undefined && (x === undefined || Math.abs(y) > Math.abs(x))) x = y; pull ??= this.pulled.get(e) }
      const cabled = leafCells(this.w, ...p).some((q) => this.cables.at(posKey(...q)).length)
      // Without cables the last switch that was used decides, as it always was.
      if (!cabled) { if (pull === undefined || this.first) return; x = this.said(k, pull) }
      if (x === undefined) return
      const on = isOn(x); if (cabled && this.last.get(k0) === +on) return
      const fresh = !this.last.has(k0); this.last.set(k0, +on); if (cabled && fresh && !on) return
      for (const q of leafCells(this.w, ...p)) { const e = this.w.get(...q); this.set(...q, on ? e | 4 : e & ~4) }
      return
    }
    if (d.base === 'lamp') {
      const cabled = this.cables.at(k).length > 0, pull = this.pulled.get(k); if (!cabled && (pull === undefined || this.first)) return
      const x = cabled ? this.read(k) : this.said(k, pull!); if (x !== undefined) this.set(...p, isOn(x) ? B.lamp : B.lamp_off); return
    }
    if (d.key === 'rail_switch') { const x = this.read(k); if (x !== undefined) this.set(...p, isOn(x) ? s | 4 : s & ~4); return }
    if (d.key === 'tnt') { const x = this.read(k); if (x !== undefined && isOn(x) && !isOn(this.last.get(k) ?? 0) && !this.first) this.s.sim?.prime(...p, 4, ''); if (x !== undefined) this.last.set(k, x); return }
    if (!machineOf.has(d.key) && !NAMED.has(d.key)) return
    const n = this.node(k)
    switch (d.key) {
      case 'logic': {
        const nose = this.port(c, 'out') ? -2 : noseOf(v), a = this.inputs(k, '', nose), b = this.read(k, 'b')
        // With two cables and no second input chosen, the one on the right is the second.
        const two = TWO.has(String(c.fn ?? 'and')) && b === undefined && !this.port(c, 'b') ? this.second(k, nose) : null
        const r = work(c, n.mem, two ? two.a : a, two ? two.b : b ?? null, now); n.mem.v = r.v
        if (r.again) this.waits.set(k, r.again)
        this.lit(p, s, isOn(r.v)); done.push([k, r.v]); this.show(k, r.v); return
      }
      case 'sensor': { const x = this.sense(k, p, v, c); this.lit(p, s, isOn(x)); this.show(k, x); if (x !== n.out || n.out === 0) done.push([k, x]); return }
      case 'radio': {
        const ch = String(c.ch ?? '1')
        if (c.mode === 'receive') { let x = 0; const me = this.s.rigs.real(p[0] + 0.5, p[1] + 0.5, p[2] + 0.5); for (const q of this.s.works.finds.of('radio')) { const e = this.cfg(q); if (q === k || e.mode === 'receive' || String(e.ch ?? '1') !== ch) continue; const o = keyPos(q); if (!this.w.has(o[0], o[2])) continue; const at = this.s.rigs.real(o[0] + 0.5, o[1] + 0.5, o[2] + 0.5); if (Math.hypot(at[0] - me[0], at[1] - me[1], at[2] - me[2]) > 200) continue; const y = this.vals.get(q) ?? 0; if (Math.abs(y) > Math.abs(x)) x = y } this.show(k, x); if (x !== n.out) done.push([k, x]) }
        else { const x = this.read(k) ?? 0, was = this.vals.get(k); this.show(k, x); if (was !== x) for (const q of this.s.works.finds.of('radio')) if (this.cfg(q).mode === 'receive') this.wake.add(q) }
        return
      }
      case 'seat': {
        const m = this.keys.get(k) ?? 0, o: Record<string, number> = {}
        KEYS.forEach((q, i) => (o[q] = m & (1 << i) ? 100 : 0)); for (const [q, [a, b]] of Object.entries(LEVERS)) o[q] = o[a] - o[b]
        o.taken = [...this.s.seats.values()].some((q) => q === k) ? 100 : 0
        if (c.role === 'eject') { const x = this.read(k), go = (x !== undefined && isOn(x)) || (!!c.own && !!o[String(c.own)]), was = n.mem.on; n.mem.on = go; if (go && was === false && o.taken) this.thrown.push(k) }
        const on = Object.values(o).some((q) => q) ? 100 : 0; done.push([k, on, o]); return
      }
    }
    // Everything else only listens.
    if (d.key === 'helm') { for (const q of ['gas', 'steer', 'lift', 'brake', 'auto']) { const x = this.read(k, q); const id = k + HELM[q]; if (x === undefined) { if (this.vals.delete(id)) this.news.set(id, NaN) } else this.show(id, x) } return }
    const x = this.read(k)
    if (LIT.has(d.key)) { if (x !== undefined) this.lit(p, s, isOn(x)); return }
    if (SHOWN.has(d.key)) {
      if (d.key === 'hub' || d.key === 'slider' || d.key === 'piston' || d.key === 'hinge') { const y = this.read(k, 'stop'); this.node(k).mem.on = y !== undefined && isOn(y) }
      for (const [q, o] of MORE[d.key] ?? []) { const y = this.read(k, q); if (y === undefined) this.hide(k + o); else this.show(k + o, y) }
      if (x === undefined) { if (this.vals.delete(k)) { this.news.set(k, NaN); this.onValue(k, d.key, 0) } } else { const was = this.vals.get(k); this.show(k, x); if (was !== x) this.onValue(k, d.key, x) }
    }
  }
  /** Takes back what was told. */
  hide(k: number) { if (this.vals.delete(k)) this.news.set(k, NaN) }
  stopped(k: number) { return !!this.nodes.get(k)?.mem.on }
  private second(k: number, nose: number): { a: number[]; b: number | null } | null {
    const l = this.cables.at(k).filter((t) => t.side !== nose), links = (this.into.get(k) ?? []).filter((q) => !q.in).map((q) => this.output(q.k, q.out)); if (l.length + links.length < 2) return null
    const all = [...l].sort((p, q) => SIDE(nose, p.side) - SIDE(nose, q.side)).map((t) => this.level(t.net, k)).concat(links), b = all.pop()!
    return { a: all, b }
  }
  lit(p: [number, number, number], s: number, on: boolean) { const m = machineOf.get(defOf(s).key), bit = m ? ON[m.turns] : 0; if (bit && !!(s & bit) !== on) this.set(...p, on ? s | bit : s & ~bit) }

  // ------------------------------------------------------------ sensors
  private sense(k: number, p: [number, number, number], v: number, c: Cfg): number {
    const s = this.s, r = s.rigs.at(p[0], p[2]), root = r && s.rigs.root(r), at = s.rigs.real(p[0] + 0.5, p[1] + 0.5, p[2] + 0.5), what = String(c.what ?? 'player'), range = Math.max(1, Math.min(48, Number(c.range ?? 6) || 6)), num = c.mode === 'value', dir = DIR6[Math.min(5, v & 7)]
    const yes = (b: boolean, x: number) => (num ? Math.max(-100, Math.min(100, Math.round(x * 10) / 10)) : (c.not ? !b : b) ? 100 : 0)
    /** On from a set number, for whatever has one. */
    const from = (x: number, d: number) => { const n = Number(c.n ?? d); return yes(c.cmp === '<' ? x < n : x >= n, x) }
    const near = (l: Iterable<[number, number, number]>) => { let b = 1e9; for (const q of l) b = Math.min(b, Math.hypot(q[0] - at[0], q[1] - at[1], q[2] - at[2])); return yes(b <= range, b <= range ? 100 * (1 - b / (range + 0.5)) : 0) }
    switch (what) {
      case 'player': { const who = String(c.who ?? '').trim().toLowerCase(), l: [number, number, number][] = []; for (const q of s.players.values()) if (!who || who.split(/[,\s]+/).includes(q.name.toLowerCase())) l.push([q.x, q.y + 0.9, q.z]); return near(l) }
      case 'creature': { const l: [number, number, number][] = []; for (const m of s.sim?.mobs.list.values() ?? []) { const q = s.rigs.real(m.x, m.y + 0.4, m.z); l.push(q) } return near(l) }
      case 'vehicle': { const own = root?.id; let b = 1e9; for (const q of s.rigs) { if (q.parent || q.kind === 'part' || q.id === own || !s.rigs.of(q).n) continue; const l = q.local(...at), x = q.box, dx = Math.max(x[0] - l[0], 0, l[0] - x[3]), dy = Math.max(x[1] - l[1], 0, l[1] - x[4]), dz = Math.max(x[2] - l[2], 0, l[2] - x[5]); b = Math.min(b, Math.hypot(dx, dy, dz)) } return yes(b <= range, b <= range ? 100 * (1 - b / (range + 0.5)) : 0) }
      case 'item': { const id = String(c.item ?? ''); let n = 0; for (const q of s.drops.values()) if ((!id || q.id === id) && Math.hypot(q.x - at[0], q.y - at[1], q.z - at[2]) <= range) n += q.n; n += s.works.belts.count([at[0], at[1], at[2]], range, id); return yes(n > 0, n) }
      case 'ahead': { const h = this.ray(at, r ? spin(r.O, [dir[0], dir[1], dir[2]]) : [dir[0], dir[1], dir[2]], Math.min(100, range * 2), p); const n = Number(c.n ?? 3); return yes(c.cmp === '>' ? h > n : h <= n, h) }
      case 'block': { const q = this.w.get(p[0] + dir[0], p[1] + dir[1], p[2] + dir[2]), id = String(c.item ?? ''); return yes(!!SOLID[q] && (!id || itemInfo(id)?.state === q || defOf(q).key === id), SOLID[q] ? 100 : 0) }
      case 'light': { const l = s.lightAt(...p), sky = (l >> 4) / 15, day = Math.max(0.12, Math.min(1, 1.5 - Math.abs(hourOf(s.env) - 12.5) / 6)); return from(Math.round(Math.max(sky * day, (l & 15) / 15) * 100), 50) }
      case 'dark': { const h = hourOf(s.env); return yes(h < 6.2 || h > 18.8, h) }
      case 'weather': return yes(s.env.weather !== 'clear', s.env.weather === 'clear' ? 0 : 100)
      case 'water': { const n = root ? this.aboard(root.id, p) : 0; return root ? yes(n >= 1, n) : yes(DIR6.some(([i, j, l]) => defOf(this.w.get(p[0] + i, p[1] + j, p[2] + l)).key === 'water'), 100) }
      case 'speed': return from(root ? Math.hypot(...root.v) : 0, 10)
      case 'height': return from(at[1] - 62, 20)
      case 'tilt': return from(root ? (Math.acos(Math.max(-1, Math.min(1, spin(root.O, [0, 1, 0])[1]))) * 180) / Math.PI : 0, 20)
      case 'heading': { const y = root ? ((-yawOf(root.O) / (Math.PI * 2)) % 1 + 1) % 1 : 0; return from(Math.round(y * 100), 50) }
      case 'rays': return from(Math.round(dustAt(s.dust, at[0], at[2]) * 100), 10)
      case 'fill': { const x = this.fill(p[0] - dir[0], p[1] - dir[1], p[2] - dir[2]); return from(x, 50) }
    }
    return 0
  }
  /** Filled in by whoever knows: water inside a hull, and how full something is. */
  aboard: (id: number, at: readonly number[]) => number = () => 0
  fill: (x: number, y: number, z: number) => number = () => 0
  private ray(o: [number, number, number], d: [number, number, number], max: number, own: [number, number, number]) {
    let best = max; const skip = (q: number) => !SOLID[q], h = raycast(this.w, ...o, ...d, max, skip); if (h && !(h.x === own[0] && h.y === own[1] && h.z === own[2])) best = h.dist
    for (const r of this.s.rigs) { const m = r.middle(); if (Math.hypot(m[0] - o[0], m[1] - o[1], m[2] - o[2]) > max + r.radius) continue; const l = r.local(...o), e = spin([-r.O[0], -r.O[1], -r.O[2], r.O[3]], d), a = r.at === posKey(...own) ? 0 : 0.6, g = raycast(this.w, l[0] + e[0] * a, l[1] + e[1] * a, l[2] + e[2] * a, ...e, best, skip); if (g && g.dist + a < best) best = g.dist + a }
    return Math.max(0, Math.round((best - 0.5) * 10) / 10)
  }
}
const NOCFG: Cfg = {}
const TWO = new Set(['compare', 'hold', 'count', 'add', 'sub'])
/** Machines that say something themselves. */
/** Links of a mechanical arm that say where it takes things and where it puts them. */
const PLACES = new Set(['take', 'put'])
const GIVES = new Set(['sensor', 'radio', 'seat', 'piston', 'slider', 'hinge', 'hub', 'winch', 'coupling', 'helm', 'breech', 'hardpoint', 'gun_mount', 'targeting', 'radar', 'sonar', 'camera', 'ballast', 'arm', 'belt', 'reactor'])
/** Those that only speak at the outputs chosen for it, because their cables usually lead in. */
const ONLYNAMED = new Set(['piston', 'slider', 'hinge', 'hub', 'winch', 'coupling', 'helm', 'breech', 'hardpoint', 'gun_mount', 'targeting', 'radar', 'sonar', 'camera', 'ballast', 'arm', 'belt', 'reactor'])
/** Second inputs that others need to know as well, kept a little above the block's own number. */
const MORE: Record<string, [string, number][]> = { hardpoint: [['all', 0.125], ['arm', 0.25]], nuke: [['arm', 0.25]] }
const NAMED = new Set(['seat', 'flap', 'rail_switch'])
/** The helm has several inputs; each gets a number of its own next to the block's. */
export const HELM: Record<string, number> = { gas: 0.125, steer: 0.25, lift: 0.375, brake: 0.5, auto: 0.625 }
/** Order of the inputs of a logic block, seen from behind: left and back first, the right one last. */
const SIDE = (nose: number, d: number) => { const r = [5, 0, 4, 1]; const n = r.indexOf(nose), i = r.indexOf(d); if (n < 0 || i < 0) return d; const t = (i - n + 4) & 3; return t === 1 ? 9 : t }
export { inYard, SIGNAL }
export type { Player }
