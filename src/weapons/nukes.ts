import { B, defOf, DIR6, FLUID, SOLID } from '../content/blocks'
import { BatchBuilder, inYard, keyPos, posKey } from '../engine/world'
import { probe } from '../motion/ties'
import { add, clamp, len, mul, norm, sub, type V3 } from '../motion/math'
import type { Rig } from '../motion/rigs'
import { F, type Player, type Session } from '../net/session'
import type { Mob } from '../sim/creatures'
import type { Works } from '../works/works'
import { PULL } from './barrel'
import { carve, columns, dice, press, seaAt, topOf, type Boom } from './crater'
import type { Piece } from './harm'
import { burstOf, dustAt, LINGER, nukeId, readNuke, tidyNuke, YIELDS, zoneReach, type Nuke, type Zone } from './nuke'
import type { Quarry } from './rounds'
import { worthOf } from './worth'

const R = Math.random
/** Blocks a second at which the front runs outwards. */
export const FRONT = 95
/** Blocks a second of a bomb under its parachute, and the most without one. */
export const CHUTE = 9, MOST = 62
export interface Falling { id: number; key: string; n: Nuke; p: V3; v: V3; t: number; armed: boolean; by: string; pid: number; from: Rig | null; open: boolean; /** How far it has drilled into the ground. */ dug: number; wait: number; wet: boolean; /** What it still takes until it comes apart. */ hp: number }
interface Victim { t: number; go: () => void }
interface Going { b: Boom; t: number; cols: { cx: number; cz: number; d: number }[]; hits: Victim[]; by: string }

/** One step of a fall, the same for the host and for everyone who watches. */
export function drop(f: { v: V3; t: number; open: boolean; wet: boolean; n: Nuke }, dt: number) {
  f.t += dt; if (f.n.chute && f.t > 1.1) f.open = true
  if (f.wet) { const k = 0.1 ** dt; f.v[0] *= k; f.v[2] *= k; f.v[1] += (-4 - f.v[1]) * Math.min(1, dt * 3); return }
  if (f.open) { const k = 0.35 ** dt; f.v[0] *= k; f.v[2] *= k; f.v[1] += (-CHUTE - f.v[1]) * Math.min(1, dt * 1.6); return }
  f.v[1] = Math.max(-MOST, f.v[1] - PULL * dt); const k = 0.93 ** dt; f.v[0] *= k; f.v[2] *= k
}
/** What a world allows: everything, only the show, or nothing. Worlds from before there were any have them switched off. */
export const nukeRule = (r: { nukes?: string; weapons?: string } | undefined): 'on' | 'effects' | 'off' => (r?.weapons === 'off' ? 'off' : r?.nukes === 'on' ? (r.weapons === 'creatures' ? 'effects' : 'on') : r?.nukes === 'effects' ? 'effects' : 'off')

/** Nuclear bombs: the ones that fall, the ones that tick, and what they do. Only the host has one. */
export class Nukes {
  list = new Map<number, Falling>()
  /** Bombs that lie somewhere and count down. */
  private ticking = new Map<number, number>()
  private going: Going[] = []
  private n = 1; private tellT = 0; private sickT = 0; private savedAt = -1e9; private t = 0; private lieT = 0
  private was = new Map<number, boolean>()
  constructor(private s: Session, private works: Works) {}
  load() { this.list.clear(); this.ticking.clear(); this.going = []; this.was.clear() }
  moved(to: Map<number, number>) { for (const m of [this.ticking, this.was] as Map<number, unknown>[]) for (const [a, b] of to) { const v = m.get(a); if (v !== undefined) { m.delete(a); m.set(b, v) } } }
  get rule() { return nukeRule(this.s.game?.rules) }
  /** Places around which the land has to be there. */
  far(): V3[] { return [...this.list.values()].map((f) => add(f.p, mul(f.v, f.wait ? 0.3 : 1.2))) }
  get busy() { return this.going.length > 0 }

  // ------------------------------------------------------------ arming
  /** Which bomb there is at a machine, and in which of its slots. */
  at(k: number): { key: string; n: Nuke; i: number; armed: string } | null {
    const p = keyPos(k), key = defOf(this.s.world.get(...p)).key, m = this.s.meta.get(k); if (!m) return null
    const i = key === 'nuke' ? -1 : key === 'hardpoint' ? m.items?.findIndex((e) => !!readNuke(e?.[0])) ?? -1 : -2, id = key === 'nuke' ? m.shell : i >= 0 ? m.items![i]![0] : undefined, n = readNuke(id)
    return n ? { key: id!, n, i, armed: String(m.cfg?.armed ?? '') } : null
  }
  /** Somebody works a bomb: sets it, arms it, or makes it safe again. */
  request(p: Player, m: { k?: unknown; do?: unknown; id?: unknown }) {
    const S = this.s, k = Number(m.k); if (!Number.isSafeInteger(k) || !S.may(p)) return
    const c = keyPos(k), r = inYard(c[0]) ? S.rigs.at(c[0], c[2]) ?? null : null, q = r ? r.real(c[0] + 0.5, c[1] + 0.5, c[2] + 0.5) : [c[0] + 0.5, c[1] + 0.5, c[2] + 0.5], root = r && S.rigs.root(r), seat = S.seats.get(p.pid)
    if (Math.hypot(q[0] - p.x, q[1] - p.y, q[2] - p.z) > 14 && !(root && ((p.rig && S.rigs.root(S.rigs.get(p.rig) ?? root) === root) || (seat !== undefined && this.works.root(seat) === root)))) return
    const a = this.at(k); if (!a) return; const M = S.meta.get(k)!
    if (m.do === 'set') {
      const n = readNuke(String(m.id)); if (!n || n.kind !== a.n.kind || this.ticking.has(k)) return; const id = nukeId(tidyNuke(n))
      S.worldMeta([[k, a.i < 0 ? { ...M, shell: id } : { ...M, items: M.items!.map((e, i) => (i === a.i ? [id, 1] : e)) }]])
    } else if (m.do === 'arm') this.arm(k, p.name)
    else if (m.do === 'safe') this.safe(k, p.name)
    else if (m.do === 'drop' && a.i >= 0) this.works.arms!.release(k, a.i, p)
    else if (m.do === 'start' && a.i < 0 && a.armed) this.start(k, p.name)
  }
  arm(k: number, by: string) {
    const S = this.s, a = this.at(k); if (!a || a.armed) return
    if (this.rule === 'off') { for (const p of S.players.values()) if (p.name === by) S.tell(p, { t: 'note', text: 'Nuclear bombs are switched off in this world' }); return }
    const M = S.meta.get(k)!; S.worldMeta([[k, { ...M, cfg: { ...M.cfg, armed: by || 'a signal' } }]])
    S.all({ t: 'nuke', do: 'armed', k, by, kind: a.n.kind, p: this.real(k).map(Math.round) })
  }
  safe(k: number, by: string) {
    const S = this.s, a = this.at(k); if (!a || !a.armed) return; const M = S.meta.get(k)!, { armed: _, left: __, ...cfg } = M.cfg ?? {}, on = this.ticking.delete(k)
    S.worldMeta([[k, { ...M, cfg }]]); S.all({ t: 'nuke', do: 'safe', k, by, kind: a.n.kind, on: on ? 1 : 0, p: this.real(k).map(Math.round) })
  }
  private real(k: number): V3 { const c = keyPos(k), r = inYard(c[0]) ? this.s.rigs.at(c[0], c[2]) ?? null : null, q: V3 = [c[0] + 0.5, c[1] + 0.5, c[2] + 0.5]; return r ? r.real(...q) : q }
  /** Sets off a bomb that lies there: at once, or after its time. */
  start(k: number, by: string) {
    const a = this.at(k); if (!a || a.i >= 0 || !a.armed || this.ticking.has(k)) return
    const sec = a.n.mode === 't' ? a.n.at : 3; this.keep(); this.ticking.set(k, sec); this.warn(a.n, this.real(k), sec, by || a.armed, k)
  }
  private lying(dt: number) {
    const S = this.s, F0 = this.works.finds, G = this.works.signals!
    if ((this.lieT += dt) >= 0.15) {
      this.lieT = 0
      // A signal arms one, and another one sets it off.
      for (const key of ['nuke', 'hardpoint']) for (const k of F0.of(key)) {
        const v = G.vals.get(k + ARM), on = v !== undefined && Math.abs(v) >= 0.5; if (on !== (this.was.get(k) ?? false)) { this.was.set(k, on); if (v !== undefined && this.at(k)) { if (on) this.arm(k, ''); else this.safe(k, '') } }
        if (key !== 'nuke') { const M = S.meta.get(k); if (M?.cfg?.armed && !this.at(k)) { const { armed: _, ...cfg } = M.cfg; S.worldMeta([[k, { ...M, cfg }]]) } continue }
        const x = G.vals.get(k); if (x !== undefined && Math.abs(x) >= 0.5 && !this.ticking.has(k)) this.start(k, '')
        const left = Number(S.meta.get(k)?.cfg?.left); if (left > 0 && !this.ticking.has(k) && S.meta.get(k)?.cfg?.armed) this.ticking.set(k, left)
      }
      for (const k of this.was.keys()) if (!F0.at.has(k)) this.was.delete(k)
    }
    for (const [k, t] of this.ticking) {
      const a = this.at(k); if (!a || a.i >= 0 || !a.armed) { this.ticking.delete(k); continue }
      const n = t - dt; this.ticking.set(k, n); if (Math.floor(n / 5) !== Math.floor(t / 5)) { const M = S.meta.get(k)!; S.worldMeta([[k, { ...M, cfg: { ...M.cfg, left: Math.max(1, Math.round(n)) } }]]) }
      if (n > 0) continue
      this.ticking.delete(k); const p = this.real(k), by = a.armed; this.clear(k); const g = topOf(S.world, Math.floor(p[0]), Math.floor(p[2])); this.goOff(a.n, p, by, Math.min(0, p[1] - g.y - 1))
    }
  }
  private clear(k: number) { const S = this.s, p = keyPos(k); S.worldMeta([[k, null]]); const b = new BatchBuilder(S.world); b.set(...p, 0); S.worldEdit(b.build(S.world)) }

  // ------------------------------------------------------------ falling
  /** Lets one go. */
  launch(key: string, p: V3, v: V3, o: { armed: boolean; by?: string; pid?: number; from?: Rig | null }): Falling | null {
    const n = readNuke(key); if (!n || this.list.size > 24 || ![...p, ...v].every(Number.isFinite)) return null
    const f: Falling = { id: this.n++, key, n, p: [...p], v: [...v], t: 0, armed: o.armed && this.rule !== 'off', by: o.by ?? '', pid: o.pid ?? 0, from: o.from ?? null, open: false, dug: 0, wait: 0, wet: false, hp: { t: 24, f: 40, h: 60, n: 28 }[n.kind] }
    this.list.set(f.id, f); this.tell(f)
    if (f.armed) { this.keep(); const e = this.guess(f); this.warn(n, e.p, e.t, f.by, 0, f.id) }
    return f
  }
  private tell(f: Falling) { const c = (q: number) => Math.round(q * 100) / 100; this.s.all({ t: 'nuke', do: 'fall', id: f.id, key: f.key, p: f.p.map(c), v: f.v.map(c), at: c(f.t), a: f.armed ? 1 : 0, w: f.wet ? 1 : 0 }) }
  /** Where it will go off, and in how many seconds. */
  guess(f: Falling): { p: V3; t: number } {
    const g = { v: [...f.v] as V3, t: f.t, open: f.open, wet: false, n: f.n }, p: V3 = [...f.p]; let y = topOf(this.s.world, Math.floor(p[0]), Math.floor(p[2]), true).y, t = 0
    for (; t < 120; t += 0.1) { drop(g, 0.1); for (let i = 0; i < 3; i++) p[i] += g.v[i] * 0.1; if (Math.round(t * 10) % 10 === 0) y = topOf(this.s.world, Math.floor(p[0]), Math.floor(p[2]), true).y; if (p[1] <= y + 1 + (f.n.mode === 'a' ? f.n.at : 0)) break }
    return { p: [p[0], y + 1, p[2]], t: t + (f.n.mode === 't' ? f.n.at : 0) }
  }
  /** Everybody whom it could reach hears of it, and how long they have. */
  private warn(n: Nuke, p: V3, t: number, by: string, k = 0, id = 0) {
    const S = this.s, b = burstOf(n), safe = this.rule === 'on' ? 0 : 1; for (const q of S.players.values()) { const d = Math.hypot(q.x - p[0], q.z - p[2]); if (d < b.reach * 2.2 + 60 || q.name === by) S.tell(q, { t: 'nuke', do: 'warn', kind: n.kind, p: p.map(Math.round), s: Math.round(t * 10) / 10, r: Math.round(b.reach), by, safe, ...(k ? { k } : {}), ...(id ? { id } : {}) }) }
    S.sim?.mobs.noise(p[0], p[1], p[2], 60, true)
  }
  /** Saves the world as it is now, so that there is a way back. */
  private keep() { if (this.rule !== 'on' || this.t - this.savedAt < 60) return; this.savedAt = this.t; void this.s.save('Before a nuclear blast').catch(() => {}) }

  step(dt: number) {
    this.t += dt; this.lying(dt)
    for (const f of [...this.list.values()]) for (let left = Math.min(dt, 0.25); left > 1e-4 && this.list.has(f.id); left -= 0.05) this.move(f, Math.min(left, 0.05))
    if ((this.tellT += dt) > 0.5) { this.tellT = 0; for (const f of this.list.values()) this.tell(f) }
    if (this.going.length) this.blow(dt)
    if ((this.sickT += dt) > 2) { this.sickT = 0; this.sicken() }
  }
  private move(f: Falling, dt: number) {
    const S = this.s, w = S.world, was = f.wet
    f.wet = FLUID[w.get(Math.floor(f.p[0]), Math.floor(f.p[1]), Math.floor(f.p[2]))] === 1 && !S.works.dry(...f.p)
    if (f.wet && !was) { S.all({ t: 'splash', x: f.p[0], y: f.p[1], z: f.p[2], n: 3 }); if (f.armed && f.n.mode === 'g') return this.end(f, f.p, 0) }
    drop(f, dt); const l = len(f.v) * dt; if (f.p[1] < -4 || f.t > 240) { this.gone(f); return } if (l < 1e-6) return
    const next = add(f.p, mul(f.v, dt)); if (!w.inside(Math.floor(next[0]), 8, Math.floor(next[2]))) { this.gone(f); return }
    if (!w.has(Math.floor(next[0]), Math.floor(next[2]))) { f.wait += dt; f.t -= dt; if (f.wait < 6) return } else f.wait = 0
    // High enough above the ground, it goes off in the air.
    if (f.armed && f.n.mode === 'a' && f.v[1] < 0 && f.t > 0.5) { const g = topOf(w, Math.floor(f.p[0]), Math.floor(f.p[2]), true).y + 1; if (f.p[1] - g <= f.n.at) return this.end(f, f.p, Math.max(0, f.p[1] - g)) }
    const h = probe(w, S.rigs, f.p, mul(f.v, 1 / len(f.v)), l + 0.6, (q) => !SOLID[q], f.t < 0.9 ? f.from : null); if (!h) { f.p = next; return }
    f.p = add(f.p, mul(norm(f.v), Math.max(0, h.dist - 0.3)))
    if (!f.armed || f.n.mode === 't') return this.lie(f)
    if (f.n.mode === 'b') { const deep = Math.min(f.n.at, Math.max(0, Math.floor(f.p[1]) - 8)); S.all({ t: 'puff', x: f.p[0], y: f.p[1], z: f.p[2], k: 'hit', s: h.state, n: 2 }); return this.end(f, [f.p[0], f.p[1] - deep, f.p[2]], -deep) }
    this.end(f, f.p, 0)
  }
  private gone(f: Falling) { this.list.delete(f.id); this.s.all({ t: 'nuke', do: 'gone', id: f.id }) }
  private end(f: Falling, p: V3, up: number) { this.gone(f); this.goOff(f.n, p, f.by, up) }
  /** Lands without going off: as a block that somebody can pick up, or that counts down. */
  private lie(f: Falling) {
    const S = this.s, w = S.world, x = Math.floor(f.p[0]), z = Math.floor(f.p[2]); let y = Math.floor(f.p[1]); this.gone(f)
    while (y < 380 && SOLID[w.get(x, y, z)]) y++; while (y > 1 && !SOLID[w.get(x, y - 1, z)]) y--
    const k = posKey(x, y, z), b = new BatchBuilder(w); b.set(x, y, z, B.nuke | Math.floor(R() * 4)); S.worldEdit(b.build(w)); S.worldMeta([[k, { shell: f.key, text: f.by, ...(f.armed ? { cfg: { armed: f.by || 'a signal' } } : {}) }]])
    S.all({ t: 'puff', x: x + 0.5, y, z: z + 0.5, k: 'clank' }); S.sim?.mobs.noise(x, y, z, 40, true)
    if (f.armed) { this.ticking.set(k, f.n.at); this.warn(f.n, [x + 0.5, y, z + 0.5], f.n.at, f.by, k) } else { for (const p of S.players.values()) if (p.pid === f.pid || Math.hypot(p.x - x, p.z - z) < 60) S.tell(p, { t: 'note', text: 'The bomb was not armed. It lies where it fell, and anyone can pick it up' }) }
  }
  /** Something went off or flew past here. A falling bomb is torn apart by that, without going off itself. */
  struck(x: number, y: number, z: number, r: number, by = '') { for (const f of [...this.list.values()]) if (f.t > 0.4 && Math.hypot(f.p[0] - x, f.p[1] - y, f.p[2] - z) < r + 0.9) this.shot(f, by) }
  /** A bullet hit it. */
  hit(f: Falling, n: number, by: string) { f.hp -= n; this.s.all({ t: 'puff', x: f.p[0], y: f.p[1], z: f.p[2], k: 'clink' }); if (f.hp <= 0) this.shot(f, by) }
  /** For whatever goes after things in the air. */
  quarry(f: Falling): Quarry { return { id: 'n' + f.id, at: () => (this.list.has(f.id) ? f.p : null), v: () => f.v } }
  /** A reactor that got too hot. */
  melt(k: number) {
    const S = this.s, p = this.real(k); this.clear(k); S.all({ t: 'nuke', do: 'melt', p: p.map(Math.round) })
    this.works.arms!.harm.blast(...p, 8, { by: '', breaks: this.works.arms!.harm.breaks, share: 0.1 }); this.works.arms!.harm.ignite(p, 5); this.spill(p[0], p[2], 42, 0.85, LINGER * 0.6)
  }
  /** It was shot down. Only some dust comes down. */
  shot(f: Falling, by: string) {
    if (!this.list.has(f.id)) return; this.gone(f); const S = this.s, y = YIELDS[f.n.kind]; S.all({ t: 'boom', x: f.p[0], y: f.p[1], z: f.p[2], p: 2.6 }); S.all({ t: 'nuke', do: 'shot', id: f.id, kind: f.n.kind, by, p: f.p.map(Math.round) })
    if (this.rule === 'on') this.spill(f.p[0], f.p[2], y.plume * 0.35, 0.3, 900)
  }

  // ------------------------------------------------------------ going off
  /** `up` is how far it is above the ground there, below zero under it. */
  goOff(n: Nuke, p: V3, by: string, up: number) {
    const S = this.s, rule = this.rule, w = S.world; if (rule === 'off') { S.all({ t: 'puff', x: p[0], y: p[1], z: p[2], k: 'clink' }); return }
    const e = burstOf(n, up), g = up > 1 ? topOf(w, Math.floor(p[0]), Math.floor(p[2]), true).y : Math.floor(p[1] - up) - 1, real = rule === 'on', breaks = real && S.game.rules.grief !== false && !S.env.locked
    const b: Boom = { ...e, x: p[0], y: g, z: p[2], seed: (R() * 2 ** 31) | 0, sea: 0, fire: S.game.rules.fire !== false }; if (b.crater > 2) b.sea = Math.min(seaAt(w, b.x, b.z, b.crater * 1.15), g + 2)
    S.all({ t: 'nuke', do: 'go', kind: n.kind, x: Math.round(p[0]), y: g + 1, z: Math.round(p[2]), up: Math.round(up), crater: Math.round(b.crater), reach: Math.round(b.reach), pulse: Math.round(b.pulse), dark: Math.round(b.dark), safe: real ? 0 : 1, by })
    if (!real) return
    const hits: Victim[] = [], cols = breaks ? columns(b).filter((c) => S.world.inside(c.cx * 32 + 16, 8, c.cz * 32 + 16) || S.world.inside(c.cx * 32, 8, c.cz * 32) || S.world.inside(c.cx * 32 + 31, 8, c.cz * 32 + 31)) : []
    this.people(b, p, by, hits); this.craft(b, p, by, breaks, hits); hits.sort((x, y) => x.t - y.t)
    this.going.push({ b, t: 0, cols, hits, by })
    if (b.pulse) this.works.power.darken(b.x, b.z, b.pulse, b.dark)
    if (b.dust > 0.02) this.spill(b.x, b.z, b.plume, Math.min(1, b.dust), LINGER)
    this.struck(p[0], p[1], p[2], b.reach * 0.6, by); S.sim?.mobs.noise(...p, 200, true)
  }
  /** Blocks between a place and the blast, seen from the place: what somebody has for cover. */
  private cover(q: V3, p: V3, most = 60): number { const d = sub(p, q), l = len(d); if (l < 1) return 0; let n = 0, last = -1; const w = this.s.world, far = Math.min(l - 0.5, most); for (let t = 0.3; t < far; t += 0.45) { const x = Math.floor(q[0] + (d[0] / l) * t), y = Math.floor(q[1] + (d[1] / l) * t), z = Math.floor(q[2] + (d[2] / l) * t), k = x * 31 + y * 7919 + z; if (k === last) continue; last = k; const s = w.get(x, y, z); if (SOLID[s]) n += Math.min(3, 0.35 + worthOf(s).res * 0.13); else if (FLUID[s]) n += 0.35 } return n }
  /** Inside of something that moves, its walls protect as well. */
  private inside(rig: number, q: V3): number { const r = rig ? this.s.rigs.get(rig) : undefined; if (!r) return 0; const l = r.local(...q); let n = 0; for (const d of DIR6) for (let i = 1; i < 4; i++) { const s = this.s.world.get(Math.floor(l[0] + d[0] * i), Math.floor(l[1] + d[1] * i), Math.floor(l[2] + d[2] * i)); if (SOLID[s]) { n += Math.min(3, 0.35 + worthOf(s).res * 0.13); break } } return n / 6 }
  /** What it does to somebody at a distance, behind so much cover. */
  static harm(b: Boom, d: number, cover: number) {
    const s = d / b.reach, wave = s < 1 ? (b.force < 0.5 ? 26 : 90) * (1 - s) ** 2.4 * 0.62 ** cover : 0, heat = s < 0.85 && cover < 0.6 ? 14 * (1 - s) : 0, rays = d < b.rays ? (b.kind === 'n' ? 60 : 26) * (1 - d / b.rays) ** 1.2 * 0.72 ** cover : 0
    return { n: Math.round(d < b.crater * 0.8 && b.crater > 2 && cover < 9 ? 200 : wave + heat), rays: Math.round(rays), fire: heat > 2 ? Math.round(3 + heat * 0.5) : 0 }
  }
  private people(b: Boom, p: V3, by: string, hits: Victim[]) {
    const S = this.s, eye: V3 = [p[0], b.up < 0 ? b.y + 2 : Math.max(p[1], b.y + 6), p[2]]
    for (const q of S.players.values()) {
      if (q.flags & (F.hidden | F.dead)) continue; const c: V3 = [q.x, q.y + 1.2, q.z], d = Math.hypot(q.x - b.x, q.z - b.z, Math.max(0, Math.abs(q.y - p[1]) - 10)); if (d > Math.max(b.reach, b.rays)) continue
      const h = Nukes.harm(b, d, this.cover(c, eye) + this.inside(q.rig ?? 0, c)), l = Math.hypot(q.x - b.x, q.z - b.z) || 1
      if (h.n + h.rays > 0) hits.push({ t: d / FRONT + 0.05, go: () => S.tell(q, { t: 'hurt', n: Math.max(h.n, h.rays * 0.6), kind: 'nuke', by: by && by !== q.name ? by : undefined, kx: (q.x - b.x) / l, kz: (q.z - b.z) / l, kb: h.n > 1 ? clamp(3 - (d / b.reach) * 2.4, 0.3, 3) : 0, ...(h.fire ? { fire: h.fire } : {}), dose: Math.min(100, h.rays * 2.2) }) })
    }
    const mobs = S.sim?.mobs; if (mobs) for (const m of [...mobs.list.values()] as Mob[]) {
      const d = Math.hypot(m.x - b.x, m.z - b.z); if (d > Math.max(b.reach, b.rays)) continue; const h = Nukes.harm(b, d, this.cover([m.x, m.y + m.h * 0.7, m.z], eye)), l = d || 1, n = h.n + h.rays; if (n < 1) continue
      hits.push({ t: d / FRONT + 0.05, go: () => { if (mobs.list.has(m.id)) { m.hurtT = 0; mobs.strike(m, n, { kx: (m.x - b.x) / l, kz: (m.z - b.z) / l, kb: clamp(2.6 - (d / b.reach) * 2, 0.2, 2.6), kind: 'blast', ...(h.fire ? { fire: h.fire } : {}) }) } } })
    }
  }
  /** Vehicles are thrown about and lose what is not strong enough. */
  private craft(b: Boom, p: V3, by: string, breaks: boolean, hits: Victim[]) {
    const S = this.s, H = this.works.arms!.harm
    for (const r of S.rigs) {
      if (r.parent || !S.rigs.of(r).n) continue; const m = r.middle(), d = Math.max(0, len(sub(m, [p[0], Math.max(p[1], b.y), p[2]])) - r.radius * 0.5); if (d > b.reach) continue
      hits.push({ t: d / FRONT, go: () => {
        if (S.rigs.get(r.id) !== r) return; const q = r.middle(), f = press(b, d), l: Piece[] = [], away = norm(add(sub(q, [p[0], b.y, p[2]]), [0, len(sub(q, p)) * 0.35, 0])), s = d / b.reach
        if (r.kind !== 'part') { let mass = 0; for (const g of S.rigs.family(r)) mass += S.rigs.of(g).mass; H.kick(r, mul(away, mass * 34 * (1 - s) ** 1.6 * (b.force < 0.5 ? 0.35 : 1)), add(q, [R() - 0.5, R() - 0.5, R() - 0.5]), 42) }
        if (breaks && f > 0.2) { const seed = b.seed + r.id; for (const g of S.rigs.family(r)) { const c = S.rigs.of(g); for (let i = 0; i < c.n && l.length < 4000; i++) { const w = worthOf(c.st[i]).res; if (w > 1e8 || w >= f * 0.55 * (0.3 + dice(...c.pos(i), seed))) continue; l.push([c.pos(i), c.st[i]]) } } if (l.length) H.tear(l, { by, v: 18 + 30 * (1 - s), share: 0 }) }
      } })
    }
  }
  /** The front runs outwards: a few columns at a time, so that the game goes on. */
  private blow(dt: number) {
    const S = this.s, until = performance.now() + 9; let asked = 0
    for (const g of this.going) {
      g.t += dt; const far = g.t * FRONT
      while (g.hits.length && g.hits[0].t <= g.t) g.hits.shift()!.go()
      for (let i = 0; i < g.cols.length && g.cols[i].d <= far && (performance.now() < until || !i);) {
        const c = g.cols[i], here = S.world.has(c.cx * 32, c.cz * 32); if (!here && asked++) break // land that has to be made first takes its time
        g.cols.splice(i, 1); const cells = carve(S.world, g.b, c.cx, c.cz, (x, y, z) => !!S.meta.get(posKey(x, y, z))?.items); if (cells.size) S.worldEdit(cells)
      }
    }
    this.going = this.going.filter((g) => g.cols.length || g.hits.length)
  }

  // ------------------------------------------------------------ fallout
  /** Dust comes down around a place and drifts with the wind. */
  spill(x: number, z: number, r: number, p: number, life: number) {
    const S = this.s, a = R() * 6.283, q: Zone = { x: Math.round(x), z: Math.round(z), r: Math.round(r), p: Math.round(p * 100) / 100, wx: Math.round(Math.cos(a) * 1000) / 1000, wz: Math.round(Math.sin(a) * 1000) / 1000, age: 0, life }
    S.dust = [...S.dust.filter((e) => e.age < e.life), q].slice(-24); S.all({ t: 'fallout', l: S.dust.map((e) => ({ ...e, age: Math.round(e.age) })) }); S.touchSave()
  }
  /** Creatures in the dust fall ill, unless they are under a roof of rock. */
  private sicken() {
    const S = this.s, mobs = S.sim?.mobs; if (!S.dust.length || !mobs) return
    for (const m of [...mobs.list.values()]) { if (m.def.gait === 'none' || !S.dust.some((q) => Math.hypot(q.x - m.x, q.z - m.z) < zoneReach(q))) continue; const n = dustAt(S.dust, m.x, m.z); if (n < 0.15 || R() > n * 0.6) continue; let roof = 0; for (let i = 2; i < 12; i++) if (SOLID[S.world.get(Math.floor(m.x), Math.floor(m.y) + i, Math.floor(m.z))]) roof++; if (roof < 3) mobs.strike(m, 1, { kind: 'rays' }) }
  }
}
/** Where the input that arms a bomb is kept, next to the number of its block. */
export const ARM = 0.25
