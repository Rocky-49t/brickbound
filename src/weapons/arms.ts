import { defOf, DIR6 } from '../content/blocks'
import { count, find, near, pull } from '../factory/stock'
import { BatchBuilder, inYard, keyPos, posKey } from '../engine/world'
import { about as turn, add, clamp, cross, dot, len, mul, norm, spin, sub, unspin, type V3 } from '../motion/math'
import type { Rig } from '../motion/rigs'
import type { Slots } from '../net/codec'
import type { Player, Session } from '../net/session'
import { moverAxis } from '../motion/groups'
import { trackOf } from '../works/movers'
import { KEYS } from '../works/signals'
import { BUSY, type Works } from '../works/works'
import { about, barrelOf, lob, rangeOf, RELOAD, type Barrel, type NoBarrel } from './barrel'
import { isMine, KICK, NEAR, readShell, standard, type Shell } from './design'
import { readGun } from './guns'
import { looksOf } from './look'
import { nukeLooks } from './nukelook'
import { Harm } from './harm'
import { Mounts } from './mounts'
import { isNuke, readNuke } from './nuke'
import { Rounds, type Aim, type Quarry, type Round } from './rounds'

const R = Math.random, RAD = 180 / Math.PI
/** Can this hang on a hardpoint? */
const hangs = (id: string) => !!readShell(id) || isNuke(id)
const isOn = (v: number | undefined) => v !== undefined && Math.abs(v) >= 0.5
/** Something that can be pointed: where its mouth is, which way it looks, and how fast what comes out of it flies. */
export interface Nose { p: V3; d: V3; v: number; k: number; pull?: number }
/** What a heat seeker sees of things. */
const HOT: Record<string, number> = { jet_engine: 3.2, combustion_engine: 1, steam_engine: 1.3, burner: 1.5, motor: 0.12 }
const REACH = { h: 260, d: 420, s: 140 } as const
interface Lock { q: Quarry; t: number; gone: number; full: boolean }
interface Gun { t: number; ready: boolean; look: number; was: boolean; n: number }

/** Cannons, hardpoints, mines and whatever aims them. Only the host has one. */
export class Arms {
  harm: Harm
  rounds: Rounds
  mounts: Mounts
  private guns = new Map<number, Gun>()
  private tubes = new Map<number, { b: Barrel | NoBarrel; at: number; rev: number }>()
  /** Which keys everybody holds down. */
  private keys = new Map<number, number>()
  private locks = new Map<number, Lock>()
  private armed = new Map<number, number>()
  private t = 0; private slowT = 0; private lockT = 0; private mineT = 0
  constructor(private s: Session, private works: Works) { this.harm = new Harm(s); this.rounds = new Rounds(s, this.harm); this.rounds.seek = (r) => this.seek(r); this.harm.throws = (p, n, by) => this.rounds.thrown(p, n, by); this.mounts = new Mounts(s, works, this) }
  load() { this.harm.load(); this.rounds.clear(); this.guns.clear(); this.tubes.clear(); this.keys.clear(); this.locks.clear(); this.armed.clear(); this.goals.clear(); this.mounts.clear() }
  moved(to: Map<number, number>) { for (const m of [this.guns, this.armed] as Map<number, unknown>[]) for (const [a, b] of to) { const g = m.get(a); if (g !== undefined) { m.delete(a); m.set(b, g) } } this.tubes.clear(); this.mounts.moved(to); this.chainT = 0 }
  press(pid: number, m: number) { if (m) this.keys.set(pid, m); else this.keys.delete(pid) }
  aim(p: Player, m: { o: unknown; d: unknown; n: unknown }) { const o = m.o as V3, d = m.d as V3; if (![o, d].every((q) => Array.isArray(q) && q.length === 3 && q.every(Number.isFinite)) || Math.hypot(o[0] - p.x, o[1] - p.y, o[2] - p.z) > 80) return; this.rounds.aims.set(p.pid, { o: [...o], d: norm(d), n: clamp(Number(m.n) || 500, 2, 500), sky: !Number(m.n), at: performance.now() }) }

  get now() { return this.t }
  step(dt: number) {
    this.t += dt; this.harm.step(dt); this.rounds.step(dt); this.mounts.step(dt); this.point(dt)
    const F = this.works.finds
    for (const k of F.of('breech')) this.breech(k, dt)
    for (const k of F.of('hardpoint')) this.hardpoint(k, dt)
    if ((this.mineT += dt) >= 0.15) { this.mineT = 0; for (const k of F.of('shell')) this.mine(k) }
    if ((this.lockT += dt) >= 0.1) { this.lockT = 0; this.lockOn(0.1) }
    if ((this.slowT += dt) >= 3) { this.slowT = 0; for (const k of this.guns.keys()) if (!F.at.has(k)) this.guns.delete(k); for (const k of this.armed.keys()) if (!F.at.has(k)) this.armed.delete(k); for (const p of this.rounds.aims.keys()) if (!this.s.players.has(p)) this.rounds.aims.delete(p) }
  }
  private gun(k: number): Gun { let g = this.guns.get(k); if (!g) this.guns.set(k, (g = { t: 0.4, ready: false, look: 0, was: false, n: 0 })); return g }
  private rig(k: number) { const p = keyPos(k); return inYard(p[0]) ? this.s.rigs.at(p[0], p[2]) ?? null : null }
  /** Where a place in the grid of something really is, and a direction in it. */
  private real(r: Rig | null, p: V3): V3 { return r ? r.real(...p) : p }
  private way(r: Rig | null, d: V3): V3 { return r ? spin(r.O, d) : d }

  // ------------------------------------------------------------ who works it
  /** Who aims and fires a weapon: whoever sits in the nearest gunner's seat, or else the driver. On land only gunners do. */
  who(k: number): Player | null {
    const S = this.s, at = keyPos(k), root = this.works.root(k); let best: Player | null = null, d = 1e9, driver: Player | null = null
    const here = this.real(this.rig(k), [at[0] + 0.5, at[1] + 0.5, at[2] + 0.5])
    for (const [pid, seat] of S.seats) {
      const p = S.players.get(pid); if (!p) continue; const c = keyPos(seat), sr = this.works.root(seat), role = S.meta.get(seat)?.cfg?.role, craft = root && root.kind !== 'part'
      const q = this.real(this.rig(seat), [c[0] + 0.5, c[1] + 0.5, c[2] + 0.5]), far = Math.hypot(q[0] - here[0], q[1] - here[1], q[2] - here[2]); if (craft ? sr !== root : far > 12 || (sr && sr.kind !== 'part')) continue
      if (role === 'gunner') { if (far < d) { d = far; best = p } } else if (craft && role !== 'passenger' && root.pilot === pid) driver = p
    }
    return best ?? driver
  }
  private names = (k: number, p: Player | null) => p?.name ?? this.works.root(k)?.by ?? ''
  /** Does a click fire it? Only where no signal leads to it, and only while it points about where one looks. */
  private click(k: number, nose: Nose | null, key: 'fire' | 'aim'): Player | null {
    const p = this.who(k); if (!p || !((this.keys.get(p.pid) ?? 0) & (1 << KEYS.indexOf(key)))) return null
    const a = this.rounds.aims.get(p.pid); if (!nose || !a) return p
    const to = this.spot(a, nose), g = sub(to, nose.p), l = len(g); return l < 3 || dot(nose.d, g) / l > 0.82 || dot(nose.d, this.wantOf(nose, to)) > 0.93 ? p : null
  }

  /** Does whoever works it hold the button down? */
  fires(k: number, n: Nose) { return !!this.click(k, n, 'fire') }
  /** What somebody aims at. Whoever looks into the sky wants the shell to go about there, not over the horizon. */
  spot(a: Aim, n: Nose): V3 { return add(a.o, mul(a.d, a.sky ? (n.v > 1 ? Math.max(40, rangeOf(n.v) * 0.3) : 250) : a.n)) }

  // ------------------------------------------------------------ cannons
  /** What a breech is the end of. */
  tube(k: number, fresh = false): Barrel | NoBarrel {
    const p = keyPos(k), rev = this.rig(k)?.rev ?? -1, had = this.tubes.get(k); if (had && !fresh && had.rev === rev && (rev >= 0 ? this.t - had.at < 20 : this.t - had.at < 1.5)) return had.b
    const b = barrelOf(this.s.world, ...p); this.tubes.set(k, { b, at: this.t, rev }); return b
  }
  charges(b: Barrel): number { const n = Number(this.s.meta.get(b.main)?.cfg?.n); return n >= 1 ? Math.min(6, Math.round(n)) : Math.max(1, b.safe) }
  private cells(b: Barrel): V3[] { return b.all.map((k) => keyPos(k) as V3) }
  /** What it would fire next, and with how much powder. */
  load1(b: Barrel): { id: string; n: number } | null {
    const S = this.s, own = this.cells(b), all = [...own, ...near(S, own)], fits = (id: string) => { const d = readShell(id); return !!d && d.size === b.size && d.drive !== 'p' }
    const id = find(S, all, fits), want = this.charges(b); if (this.works.free) return { id: id ?? standard(b.size), n: want }
    if (!id) return null; const n = Math.min(want, count(S, all, (i) => i === 'blast_powder')); return n ? { id, n } : null
  }
  private breech(k: number, dt: number) {
    const b = this.tube(k), g = this.gun(k), G = this.works.signals!; if (!('main' in b)) { if (g.n !== -1) { g.n = -1; g.ready = false; G.show(k + BUSY, -1); G.give(k, 0, { ready: 0 }) } return }
    if (b.main !== k) { G.hide(k + BUSY); return }
    if (g.t > 0) g.t -= dt; if ((g.look -= dt) <= 0) { g.look = 0.4; const on = g.t <= 0 && !!this.load1(b); if (on !== g.ready || g.n === -1) { g.ready = on; g.n = 0; for (const q of b.all) G.give(q, on ? 100 : 0, { ready: on ? 100 : 0 }) } const s = g.ready ? 100 : Math.max(0, Math.round((1 - g.t / RELOAD[b.size]) * 9) * 10); if (G.vals.get(k + BUSY) !== s) G.show(k + BUSY, s) }
    let on = false, wired = false; for (const q of b.all) { const v = G.vals.get(q); if (v !== undefined) { wired = true; if (isOn(v)) on = true } if (this.mounts.wants(q)) wired = on = true }
    const who = wired ? (on ? this.who(k) : null) : g.ready ? this.click(k, this.mouth(b), 'fire') : null
    if (g.ready && (on || who)) this.shoot(b, who)
  }
  /** The mouth of a cannon, in the world. */
  mouth(b: Barrel): Nose { const r = this.rig(b.main); return { p: this.real(r, b.mouth), d: this.way(r, b.way), v: about(b, this.charges(b)).speed, k: b.main } }
  /** Fires. Too much powder for the tube bursts it. */
  shoot(b: Barrel, who: Player | null): boolean {
    const S = this.s, g = this.gun(b.main), fresh = this.tube(b.main, true); if (this.rounds.rule === 'off') return false
    if (!('main' in fresh)) { g.ready = false; return false } b = fresh
    const l = this.load1(b); if (!l) { g.ready = false; return false }
    const own = this.cells(b), all = [...own, ...near(S, own)], d = readShell(l.id)!, r = this.rig(b.main), name = this.names(b.main, who)
    if (!this.works.free) { pull(S, all, (i) => i === l.id, 1, true); for (let n = l.n; n > 0;) { const e = pull(S, all, (i) => i === 'blast_powder', n, true); if (!e) break; n -= e[1] } }
    g.ready = false; g.t = RELOAD[b.size] * (0.95 + R() * 0.1); g.look = 0; for (const q of b.all) this.works.signals!.give(q, 0, { ready: 0 })
    const m = this.mouth(b), a = about(b, l.n)
    if (l.n > b.safe) { const q = this.real(r, [own[0][0] + 0.5 + b.way[0] * 1.5, own[0][1] + 0.5 + b.way[1] * 1.5, own[0][2] + 0.5 + b.way[2] * 1.5]); this.harm.blast(...q, 1.2 + b.size + l.n * 0.2, { by: name, breaks: this.rounds.breaks }); if (who) S.tell(who, { t: 'note', text: `Too much powder: the tube burst. Its walls stand ${b.safe}` }); return true }
    const f = a.stray * Math.sqrt(-2 * Math.log(1 - R())) * 0.6, w = R() * 6.283, u = norm(cross(m.d, Math.abs(m.d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), v = cross(m.d, u), way = norm(add(m.d, add(mul(u, Math.cos(w) * f), mul(v, Math.sin(w) * f)))), root = r && S.rigs.root(r)
    const speed = a.speed * (d.drive === 'r' ? 0.6 : 1), carried = r ? S.rigs.root(r).speedAt(...m.p) : ([0, 0, 0] as V3)
    this.rounds.launch(l.id, add(m.p, mul(way, 0.3)), add(mul(way, speed), carried), { by: who, name, from: root, nose: way, led: who?.pid ?? 0, prey: this.prey(d, who, m.p, way, root), shot: true })
    S.all({ t: 'gun', x: m.p[0], y: m.p[1], z: m.p[2], d: way.map((n) => Math.round(n * 1000) / 1000), s: b.size, n: l.n })
    S.sim?.mobs.noise(...m.p, 40 + b.size * 20, true)
    if (root) this.harm.kick(root, mul(way, -KICK[b.size] * speed), m.p, 5)
    return true
  }

  // ------------------------------------------------------------ hardpoints
  /** Which way shells on a hardpoint point, in its own grid: ahead on a vehicle, or as it was set. */
  noseOf(k: number): V3 { return noseAt(this.s, this.works, k) }
  /** Where the next of them hangs. */
  private hung(k: number, i: number, d: Shell): V3 { return hungAt(this.s, this.works, k, i, d) }
  private hardpoint(k: number, dt: number) {
    const g = this.gun(k), G = this.works.signals!; if (g.t > 0) g.t -= dt; const m = this.s.meta.get(k), l = m?.items ?? [], full = l.some((e) => e && hangs(e[0]))
    // That it was filled again it says at once. Racks that fire in turn listen to that: a press that came while it still said empty is for the next one.
    const fresh = full && !g.ready; if ((g.look -= dt) <= 0 || fresh) { g.look = 0.5; if (full !== g.ready) { g.ready = full; G.give(k, full ? 100 : 0, { ready: full ? 100 : 0, empty: full ? 0 : 100 }) } if (!full && g.t <= 0) this.rearm(k) }
    const v = G.vals.get(k), all = isOn(G.vals.get(k + ALL)), on = isOn(v) || all || this.mounts.wants(k), i = l.findIndex((e) => e && hangs(e[0]))
    const who = v === undefined && G.vals.get(k + ALL) === undefined && i >= 0 ? this.click(k, null, 'aim') : null, go = on || !!who
    if (!go) { g.was = false; g.n = 0; return }
    // One for every press. Held down, or asked for all, they go one after the other. What is loaded while it is held down waits its turn as well.
    if (i < 0 || (fresh && on)) { if (!g.was) { g.was = true; g.n = all ? 0.12 : 0.7 } return }
    if (!g.was) { g.was = true; g.n = all ? 0.12 : 0.7; this.release(k, i, who ?? this.who(k)) } else if ((g.n -= dt) <= 0) { g.n = all ? 0.12 : 0.35; this.release(k, i, who ?? this.who(k)) }
  }
  private last = new Map<number, Slots>()
  /** Hangs new ones on it: out of thin air where nothing runs out, else out of chests. */
  private rearm(k: number) {
    const was = this.last.get(k), m = this.s.meta.get(k); if (!was) return
    if (this.works.free) { this.s.worldMeta([[k, { ...m, items: was.map((e) => e && [e[0], 1]) }]]); return }
    const p = keyPos(k) as V3, all = near(this.s, [p]), items = was.map((e) => e && pull(this.s, all, (i) => i === e[0], 1)); if (items.some((e) => e)) this.s.worldMeta([[k, { ...m, items: items as Slots }]])
  }
  /** A light shell thrown by hand. */
  lob(p: Player, m: { id?: unknown; o?: unknown; v?: unknown }) {
    const o = m.o as V3, v = m.v as V3, d = readShell(String(m.id)); if (!d || d.size || d.drive !== 'n' || isMine(d) || ![o, v].every((q) => Array.isArray(q) && q.length === 3 && q.every(Number.isFinite)) || Math.hypot(o[0] - p.x, o[1] - p.y, o[2] - p.z) > 12 || len(v) > 80) return
    this.rounds.launch(String(m.id), o, v, { by: p, name: p.name })
  }
  /** Lets go of one. */
  release(k: number, i: number, who: Player | null) {
    const S = this.s, m = S.meta.get(k), e = m?.items?.[i], d = readShell(e?.[0]); if (m && isNuke(e?.[0])) return this.bomb(k, i, who); if (!m || !e || !d || this.rounds.rule === 'off') return
    if (m.items!.filter((q) => q).length === m.items!.length || !this.last.has(k) || m.items!.filter((q) => q).length > (this.last.get(k)?.filter((q) => q).length ?? 0)) this.last.set(k, m.items!.map((q) => (q ? [q[0], 1] : null)))
    const items = m.items!.slice(); items[i] = null; S.worldMeta([[k, { ...m, items }]]); this.gun(k).t = this.works.free ? 5 : 7
    // It says that it is empty a little later, so that racks that wait for each other let go of one for each press.
    this.gun(k).look = 0.5
    const r = this.rig(k), root = r && S.rigs.root(r), p = this.real(r, this.hung(k, i, d)), up = this.way(r, DIR6[Math.min(5, S.world.get(...keyPos(k)) & 7)] as V3), nose = this.way(r, this.noseOf(k)), v = r ? S.rigs.root(r).speedAt(...p) : ([0, 0, 0] as V3)
    const go = d.drive === 'r' ? add(mul(nose, 14), mul(up, 1.5)) : d.drive === 'p' ? add(mul(nose, 6), mul(up, 1.5)) : d.fill === 'g' ? add(mul(nose, -4), mul(up, 5)) : mul(up, 1.5)
    const q = this.rounds.launch(e[0], add(p, mul(up, 0.35)), add(v, go), { by: who, name: this.names(k, who), from: root, nose, led: who?.pid ?? 0, prey: this.prey(d, who, p, nose, root) }); if (q) { q.t = -0.6; /* it has to get clear of what it hangs on */ if (d.drive === 'n' && (d.fill === 'g' || d.fill === 'k')) { q.d = { ...d, fuse: 't', at: 0.3 }; q.t = 0 } }
    S.all({ t: 'let', x: p[0], y: p[1], z: p[2], d: d.drive, s: d.size, dir: nose.map((n) => Math.round(n * 100) / 100) })
    if (d.drive === 'n' && root) this.harm.kick(root, mul(up, -KICK[d.size] * 2), p, 1)
  }

  /** Lets go of a nuclear bomb. Whether it goes off depends on whether somebody armed it. */
  private bomb(k: number, i: number, who: Player | null) {
    const S = this.s, m = S.meta.get(k)!, id = m.items![i]![0], n = readNuke(id), N = this.works.nukes; if (!n || !N) return
    const { armed, ...cfg } = m.cfg ?? {}, items = m.items!.slice(); items[i] = null; this.last.delete(k); S.worldMeta([[k, { ...m, items, cfg }]]); const g = this.gun(k); g.t = 5; g.look = 0.5
    const r = this.rig(k), root = r && S.rigs.root(r), own = DIR6[Math.min(5, S.world.get(...keyPos(k)) & 7)] as V3, off = nukeSpot(nukeLooks(n.kind).r), c = keyPos(k), p = this.real(r, add([c[0] + 0.5, c[1] + 0.5, c[2] + 0.5], mul(own, off))), up = this.way(r, own), v = r ? S.rigs.root(r).speedAt(...p) : ([0, 0, 0] as V3)
    N.launch(id, add(p, mul(up, Math.max(0.05, 0.65 - off))), add(v, mul(up, 2)), { armed: !!armed, by: this.names(k, who), pid: who?.pid ?? 0, from: root })
    S.all({ t: 'let', x: p[0], y: p[1], z: p[2], d: 'n', s: 2, dir: [0, -1, 0] }); if (root) this.harm.kick(root, mul(up, -1500), p, 1.2)
  }

  // ------------------------------------------------------------ mines
  private mine(k: number) {
    const S = this.s, m = S.meta.get(k), d = readShell(m?.shell); if (!d || !S.world.has(keyPos(k)[0], keyPos(k)[2])) return
    let at = this.armed.get(k); if (at === undefined) { at = this.t + (this.t < 2 ? 0 : 3); this.armed.set(k, at) }
    const v = this.works.val(k); if (v !== undefined && isOn(v)) { if (d.fuse === 't') { if (at < 1e8) { this.armed.set(k, 1e9); this.harm.later(d.at, () => this.setOff(k)) } return } return this.setOff(k) }
    if (!isMine(d) || this.t < at || v !== undefined) return
    const r = this.rig(k), p = keyPos(k), q = this.real(r, [p[0] + 0.5, p[1] + 0.5, p[2] + 0.5]); if (this.rounds.close(q, NEAR[d.size], r && S.rigs.root(r), null, true)) this.setOff(k)
  }
  /** A shell that lies about goes off. */
  setOff(k: number) {
    const S = this.s, m = S.meta.get(k), d = readShell(m?.shell), p = keyPos(k); if (!d || defOf(S.world.get(...p)).key !== 'shell') return
    const q = this.real(this.rig(k), [p[0] + 0.5, p[1] + 0.5, p[2] + 0.5]); S.worldMeta([[k, null]]); const b = new BatchBuilder(S.world); b.set(...p, 0); S.worldEdit(b.build(S.world)); this.rounds.goOff(d, q, m?.text ?? '')
  }

  // ------------------------------------------------------------ seeking
  /** Everything a kind of guidance could go after. */
  quarries(kind: Shell['guide'], but: Rig | null, from: V3): { q: Quarry; p: V3; heat: number; r: Rig | null }[] {
    const S = this.s, l: { q: Quarry; p: V3; heat: number; r: Rig | null }[] = []
    const rig = (r: Rig): Quarry => ({ id: 'r' + r.id, at: () => (S.rigs.get(r.id) === r ? r.middle() : null), v: () => r.v })
    if (kind === 'h') for (const g of this.rounds.glows) l.push({ q: { id: 'g' + g.id, at: () => (g.t > 0 ? g.p : null), v: () => g.v }, p: g.p, heat: 4, r: null })
    for (const r of S.rigs) {
      if (r.parent || r === but || r.kind !== 'craft' || !S.rigs.of(r).n) continue; const p = r.middle(); if (len(sub(p, from)) > REACH.d) continue
      const heat = kind === 'd' ? (this.marks(but, from).has(r) ? 1 : 0) : this.heat(r, kind === 's'); if (heat > 0.05) l.push({ q: rig(r), p, heat, r })
    }
    // Nuclear bombs can be shot down as they fall: by radar, or by the heat of the air they push ahead.
    if (kind === 'd' || kind === 'h') { const N = this.works.nukes; for (const f of N?.list.values() ?? []) if (f.t > 1 && !(f.from && f.from === but) && len(sub(f.p, from)) < REACH[kind]) l.push({ q: N!.quarry(f), p: f.p, heat: kind === 'd' ? 2 : 1.5, r: null }) }
    return l
  }
  /** What a radar near the launcher has found. Filled in by whoever runs the radars. */
  marks: (from: Rig | null, at: V3) => Set<Rig> = () => new Set()
  private warm = new Map<number, { at: number; v: number; s: number }>()
  /** How much heat or noise something gives off. */
  heat(r: Rig, sound = false): number {
    const had = this.warm.get(r.id); if (had && this.t - had.at < 0.6) return sound ? had.s : had.v
    let v = 0, s = 0; for (const q of this.s.rigs.family(r)) { const c = this.s.rigs.of(q); for (const key in HOT) for (const i of c.list(key)) { const k = posKey(...c.pos(i)), n = this.works.effort(k, key); if (n < 0 && !(key === 'burner' && this.works.power.share(k) > 0)) continue; v += HOT[key] * (0.4 + 0.6 * Math.max(0, n)); s += (key === 'motor' ? 0.35 : 1) * (0.35 + Math.max(0, n)) } }
    const box = r.box, m = r.real((box[0] + box[3]) / 2, box[1] + 0.5, (box[2] + box[5]) / 2); if (!this.rounds.under(m)) s = 0
    this.warm.set(r.id, { at: this.t, v: Math.min(8, v), s }); return sound ? s : Math.min(8, v)
  }
  /** What something fired right now goes after: what its gunner locked on to, or, without a gunner, the best thing ahead. */
  private prey(d: Shell, who: Player | null, p: V3, way: V3, root: Rig | null): Quarry | null {
    if (d.guide === 'n' || d.guide === 'a') return null
    if (who) { const l = this.locks.get(who.pid); return l?.full ? l.q : null }
    return this.best(this.quarries(d.guide, root, p), p, way, 0.8, REACH[d.guide], root)?.q ?? null
  }
  /** The best thing ahead of something that nobody aims. */
  ahead(d: Shell, p: V3, way: V3, root: Rig | null) { return this.prey(d, null, p, way, root) }
  private best(l: { q: Quarry; p: V3; heat: number; r: Rig | null }[], p: V3, way: V3, cone: number, reach: number, but: Rig | null) {
    let b: (typeof l)[number] | null = null, v = 0
    for (const e of l) { const d = sub(e.p, p), n = len(d); if (n > reach || n < 1) continue; const c = dot(d, way) / n; if (c < cone) continue; const s = (e.heat * (c - cone + 0.05)) / (30 + n); if (s > v && this.rounds.clear2(p, e.p, but, e.r)) { v = s; b = e } }
    return b
  }
  /** A seeker looks around. Flares draw it away, smoke and hills hide what it was after, and it cannot see behind itself. */
  private seek(r: Round) {
    const g = r.d.guide as 'h' | 'd' | 's', l = this.quarries(g, r.from, r.p), now = r.prey && l.find((e) => e.q.id === r.prey!.id), sees = (p: V3, c: number) => { const d = sub(p, r.p), n = len(d) || 1; return g === 's' || dot(d, r.nose) / n > c }
    if (g === 'h' && now?.r) { const f = l.filter((e) => !e.r && sees(e.p, 0.75)), n = len(sub(now.p, r.p)); for (const e of f) if (R() < 0.3 * (e.heat / (e.heat + now.heat)) * clamp(n / Math.max(4, len(sub(e.p, r.p))), 0.4, 1.6)) { r.prey = e.q; return } }
    if (now && sees(now.p, g === 'd' ? 0.4 : 0.5) && this.rounds.clear2(r.p, now.p, r.from, now.r)) { r.lost = 0; return }
    if (r.prey) { r.lost += 0.15; if (r.lost > (g === 'd' ? 1 : 0.6)) r.prey = null; else return }
    if (g === 's' || r.lost > 0) { const b = this.best(l, r.p, r.nose, g === 's' ? 0.5 : 0.9, g === 's' ? 90 : 140, r.from); if (b) { r.prey = b.q; r.lost = 0 } }
  }
  /** For everybody who sits at a weapon that seeks: is something near the middle of their view, and for long enough? */
  private lockOn(dt: number) {
    const S = this.s, want = new Map<number, Set<Shell['guide']>>()
    const note = (k: number, id: string | undefined) => { const d = readShell(id); if (!d || !'hds'.includes(d.guide)) return; const p = this.who(k); if (p) { const s = want.get(p.pid) ?? new Set(); s.add(d.guide); want.set(p.pid, s) } }
    if (this.rounds.aims.size) for (const k of this.works.finds.of('hardpoint')) { const e = S.meta.get(k)?.items?.find((q) => q); if (e) note(k, e[0]) }
    if (this.rounds.aims.size) for (const k of this.works.finds.of('gun_mount')) { const g = readGun(S.meta.get(k)?.items?.[0]?.[0]); if (g?.in) note(k, 'shell:' + g.in) }
    if (this.rounds.aims.size) for (const p of S.players.values()) { const g = S.seats.has(p.pid) ? null : readGun(p.held), d = readShell(g?.in && 'shell:' + g.in); if (d && 'hds'.includes(d.guide)) want.set(p.pid, (want.get(p.pid) ?? new Set()).add(d.guide)) }
    for (const pid of this.locks.keys()) if (!want.has(pid)) { this.locks.delete(pid); const p = S.players.get(pid); if (p) S.tell(p, { t: 'lock', n: 0 }) }
    for (const [pid, kinds] of want) {
      const p = S.players.get(pid), a = this.rounds.aims.get(pid); if (!p || !a || performance.now() - a.at > 1500) continue
      const seat = S.seats.get(pid), root = seat !== undefined ? this.works.root(seat) : null, had = this.locks.get(pid); let best: { q: Quarry; p: V3; r: Rig | null } | null = null, c0 = 0
      for (const g of kinds) for (const e of this.quarries(g, root, a.o)) { const d = sub(e.p, a.o), n = len(d); if (n > REACH[g as 'h'] || n < 4) continue; const c = dot(d, a.d) / n + (had?.q.id === e.q.id ? 0.01 : 0); if (c < (e.r ? Math.cos(Math.atan(0.14 + e.r.radius / n)) : 0.985) || c <= c0 || !this.rounds.clear2(a.o, e.p, root, e.r)) continue; c0 = c; best = e }
      let l = had
      if (best && l?.q.id === best.q.id) { l.t += dt; l.gone = 0; l.full = l.t >= 1.2 } else if (l && (l.gone += dt) < 0.5) { /* it may come back */ } else if (best) this.locks.set(pid, (l = { q: best.q, t: 0, gone: 0, full: false })); else { this.locks.delete(pid); if (l) S.tell(p, { t: 'lock', n: 0 }); continue }
      const q = l!.q.at(); if (q) S.tell(p, { t: 'lock', n: l!.full ? 2 : 1, f: Math.min(1, Math.round((l!.t / 1.2) * 100) / 100), p: q.map((n) => Math.round(n * 10) / 10) })
    }
  }
  lockOf(pid: number): Quarry | null { const l = this.locks.get(pid); return l?.full ? l.q : null }

  // ------------------------------------------------------------ pointing
  private chains: { nose: number; movers: number[] }[] = []
  private chainT = 0
  /** Machines that point something for a targeting block, and at what. */
  goals = new Map<number, { p: V3; at: number }>()
  private noses: Record<string, (k: number, r: Rig | null) => Nose | null> = {
    breech: (k) => { const b = this.tube(k); return 'main' in b ? { ...this.mouth(b), k } : null },
    hardpoint: (k, r) => { const p = keyPos(k), e = this.s.meta.get(k)?.items?.find((q) => q), d = readShell(e?.[0]); const up = DIR6[Math.min(5, this.s.world.get(...p) & 7)] as V3, h = d?.drive === 'r' ? 1.25 : 0 /* a rocket is pushed off its rail before it gets going */; return { p: this.real(r, [p[0] + 0.5 + up[0] * h, p[1] + 0.5 + up[1] * h, p[2] + 0.5 + up[2] * h]), d: this.way(r, this.noseOf(k)), v: d?.drive === 'r' ? 0 : 14, k } },
    ...Object.fromEntries(['camera', 'headlight'].map((key) => [key, (k: number, r: Rig | null) => { const p = keyPos(k), d = DIR6[Math.min(5, this.s.world.get(...p) & 7)] as V3; return { p: this.real(r, [p[0] + 0.5, p[1] + 0.5, p[2] + 0.5]), d: this.way(r, d), v: 0, k } }])),
  }
  /** Adds something else that can be pointed. */
  points(key: string, f: (k: number, r: Rig | null) => Nose | null) { this.noses[key] = f; this.order.splice(2, 0, key) }
  /** What a turret points if there are several things on it. A gun mount can turn by itself, so cannons and rockets come first. */
  private order = ['breech', 'hardpoint', 'camera', 'headlight']
  nose(k: number): Nose | null { const p = keyPos(k), f = this.noses[defOf(this.s.world.get(...p)).key]; return f ? f(k, this.rig(k)) : null }
  /** What a weapon stands on that aims, and which weapon a mover aims. */
  chainOf(nose: number) { return this.chains.find((c) => c.nose === nose) ?? null }
  chainOn(mover: number) { return this.chains.find((c) => c.movers.includes(mover)) ?? null }
  /** Hubs and hinges that are set to aim follow whoever sits at the weapon on them. */
  private point(dt: number) {
    const S = this.s, F = this.works.finds, M = this.works.movers; if (!M) return
    if ((this.chainT -= dt) <= 0) {
      this.chainT = 0.5; this.chains = []; const taken = new Set<number>(), aims = [...F.of('hub'), ...F.of('hinge')].filter((k) => S.meta.get(k)?.cfg?.mode === 'aim' && S.world.has(keyPos(k)[0], keyPos(k)[2]))
      if (aims.length) {
        // What stands on them is taken off the grid as soon as somebody could aim it.
        for (const k of aims) if (!M.kid(k) && (this.goals.has(k) || this.who(k))) M.point(k, M.at(k))
        for (const key of this.order) for (const k of F.of(key)) {
          const l: number[] = []; let r = this.rig(k); if (!r) continue; while (r && r.at) { if (S.meta.get(r.at)?.cfg?.mode === 'aim') l.unshift(r.at); r = r.parent ? S.rigs.get(r.parent) ?? null : null }
          if (l.length && !l.some((q) => taken.has(q))) { for (const q of l) taken.add(q); this.chains.push({ nose: k, movers: l }) }
        }
      }
    }
    for (const c of this.chains) {
      const n = this.nose(c.nose); if (!n) continue; let to: V3 | null = null
      const g = c.movers.map((k) => this.goals.get(k)).find((q) => q && this.t - q.at < 0.6), who = g ? null : this.who(c.nose)
      if (g) to = g.p; else { const a: Aim | undefined = who ? this.rounds.aims.get(who.pid) : undefined; if (!a || performance.now() - a.at > 2500) continue; to = this.spot(a, n); if (len(sub(to, n.p)) < 4) to = add(n.p, mul(a.d, 50)) }
      this.turnTo(c.movers, n, to)
    }
  }
  /** Which way something has to look so that what comes out of it hits a place. */
  wantOf(n: Nose, to: V3): V3 { const d = sub(to, n.p), l = n.v > 1 ? lob(d, n.v, n.pull) : null; return l ? norm(l) : n.v > 1 ? norm([d[0], Math.hypot(d[0], d[2]), d[2]]) : norm(d) }
  /** Turns a row of movers, the one nearest the ground first. Returns how far off the mouth still is, in radians. */
  turnTo(movers: number[], n: Nose, to: V3): number {
    const S = this.s, M = this.works.movers!; let m = n.d; const want = this.wantOf(n, to), spun: { a: V3; w: number }[] = []
    for (const k of movers) {
      const p = keyPos(k), s = S.world.get(...p), key = defOf(s).key, r = this.rig(k), tr = trackOf(key, S.meta.get(k)?.cfg ?? {}); let a = this.way(r, moverAxis(s))
      for (const q of spun) a = spin(turn(q.a, q.w), a)
      const flat = (v: V3): V3 => { const q = dot(v, a); return [v[0] - a[0] * q, v[1] - a[1] * q, v[2] - a[2] * q] }, x = flat(m), y = flat(want), t = M.at(k); let e = 0
      if (len(x) > 0.15 && len(y) > 0.05) e = Math.atan2(dot(cross(x, y), a), dot(x, y)) * RAD
      let goal = t + e; if (tr.to - tr.from < 359) { const mid = (tr.from + tr.to) / 2; while (goal > mid + 180) goal -= 360; while (goal < mid - 180) goal += 360; goal = clamp(goal, tr.from, tr.to) }
      M.point(k, goal); const w = (goal - t) / RAD; m = spin(turn(a, w), m); spun.push({ a, w })
    }
    return Math.acos(clamp(dot(n.d, want), -1, 1))
  }
}
/** The input of a hardpoint that lets go of everything. */
export const ALL = 0.125
/** The underside of a hardpoint, counted from the middle of its block. */
const UNDER = -3 / 16
/** Where the middle of a shell hangs below a hardpoint, to the side and away from it, so that it touches what holds it. `r` is how thick it is, in sixteenths. A heavy one hangs right below, two medium ones under a bar, and light ones in pairs on both sides of a rail. */
export const spotOf = (i: number, size: number, r: number): [number, number] => { const q = r / 16; return size === 2 ? [0, UNDER + q - 0.02] : size === 1 ? [(i ? 1 : -1) * Math.max(0.26, q + 0.01), UNDER + 1.4 / 16 + q - 0.02] : [(i & 1 ? 1 : -1) * (q + 0.07), UNDER + 0.03 + q + (i > 1 ? q * 2 + 0.09 : 0)] }
/** The same for a nuclear bomb, which hangs from a beam. */
export const NUKE_BEAM = 1.6
export const nukeSpot = (r: number) => UNDER + (NUKE_BEAM + r) / 16 - 0.03
export function noseAt(S: Session, works: Works, k: number): V3 {
  const p = keyPos(k), r = inYard(p[0]) ? S.rigs.at(p[0], p[2]) : null, c = S.meta.get(k)?.cfg?.nose, up = DIR6[Math.min(5, S.world.get(...p) & 7)] as V3, n = Number(c); if (c !== undefined && c !== '' && DIR6[n]) return [...DIR6[n]] as V3
  if (r) {
    const root = S.rigs.root(r), d = root.kind === 'part' ? null : works.drives.get(root.id)
    // What stands on a hub points the way it was built, however far the hub has turned since: their grids lie alike.
    if (d) { const f = d.fwd, i = [0, 1, 2].reduce((a, b) => (Math.abs(f[b]) > Math.abs(f[a]) ? b : a), 0), o: V3 = [0, 0, 0]; o[i] = Math.sign(f[i]); if (Math.abs(dot(o, up)) < 0.5) return o }
  }
  return up[1] ? [0, 0, -1] : [0, 1, 0]
}
/** The middle of the place where shell `i` hangs, in the grid of its hardpoint. */
export function hungAt(S: Session, works: Works, k: number, i: number, d: Shell): V3 {
  const p = keyPos(k), up = DIR6[Math.min(5, S.world.get(...p) & 7)] as V3, side = cross(noseAt(S, works, k), up), q = spotOf(i, d.size, looksOf(d).r)
  return [0, 1, 2].map((a) => p[a] + 0.5 + side[a] * q[0] + up[a] * q[1]) as V3
}
