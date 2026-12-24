import { defOf } from '../content/blocks'
import { inYard, keyPos } from '../engine/world'
import { len, mad, norm, sub, type V3 } from '../motion/math'
import { probe } from '../motion/ties'
import { F } from '../net/session'
import { sound } from './audio'
import type { Game } from './game'
import { toast } from './hud.svelte'

const FAR = 32, FAST = 70
/** What the hook is stuck in: a real place, or one in the grid of something that moves. */
interface Stuck { p: V3; block: V3; /** Seconds since it was thrown, and when it gets there. */ t: number; hits: number; len: number; miss?: boolean }

/** The grappling hook and the parachute: two ways not to fall. */
export class Grapple {
  on: Stuck | null = null
  /** Seconds until an ejected seat's parachute opens. */
  private eject = 0
  private open = new Map<number, number>()
  constructor(private g: Game) {}
  private get far() { return FAR * this.g.scale * Math.max(0.4, this.g.p.size) }
  private real(p: V3): V3 { return inYard(p[0]) ? this.g.session.rigs.real(...p) : p }
  private hand(): V3 { const P = this.g.p, b = P.body, s = P.S * P.size; return [b.x + Math.cos(P.yaw) * 0.32 * s, b.y + b.h * 0.62, b.z - Math.sin(P.yaw) * 0.32 * s] }

  /** Throws the hook, or lets go of the rope. */
  use() {
    const g = this.g, P = g.p; if (this.on) return this.release()
    if (P.ride || P.seat) return
    const f = P.forward(), d: V3 = [f.x, f.y, f.z], o: V3 = [P.body.x, P.eye, P.body.z], h = probe(g.session.world, g.session.rigs, o, d, this.far, (s) => !defOf(s).solid)
    const p: V3 = h ? [h.px, h.py, h.pz] : mad(o, d, this.far), l = len(sub(this.real(p), o))
    this.on = { p, block: h ? [h.x, h.y, h.z] : [0, 0, 0], t: 0, hits: l / (FAST * g.scale), len: l, miss: !h }; sound.fx('cast'); g.swing()
    if (h) g.session.send({ t: 'bob', x: p[0], y: p[1], z: p[2] })
  }
  release(quiet = false) { if (!this.on) return; if (!this.on.miss) { this.g.session.send({ t: 'bob' }); if (!quiet) sound.fx('snap', undefined, 0.5) } this.on = null; this.g.p.rope = null }
  /** Opens the parachute, or folds it. */
  chute(): boolean {
    const g = this.g, P = g.p; if (P.chute) { P.chute = false; sound.fx('equip'); return true }
    if (P.body.ground || P.flying || P.wet || P.climb || P.ride || P.seat || P.body.vy > -2 * P.S || !this.has()) return false
    this.spread(); return true
  }
  private has() { const l = this.g.inv.slots; for (let i = 0; i < 9; i++) if (l[i]?.id === 'parachute') return true; return l[40]?.id === 'parachute' }
  private spread() { this.g.p.chute = true; this.g.p.glide = false; sound.fx('chute'); this.g.shake = Math.max(this.g.shake, 0.25) }
  /** Thrown out of a seat, upwards and clear of everything. */
  fling(v: V3) { const b = this.g.p.body; b.vx = v[0]; b.vy = v[1]; b.vz = v[2]; b.ground = false; this.eject = 1.1; sound.fx('eject') }

  /** Before the body moves. */
  update(dt: number, up: boolean, down: boolean) {
    const g = this.g, P = g.p, h = this.on
    if (this.eject > 0) { if (P.body.ground || P.flying || P.wet) this.eject = 0; else if ((this.eject -= dt) <= 0) this.spread() }
    if (!h) return
    if (g.inv.held?.id !== 'grappling_hook' || P.ride || P.seat || P.flying || g.editing || g.survive.dead) return this.release()
    const was = h.t; h.t += dt
    if (h.miss) { if (h.t > h.hits * 2) { this.on = null; toast('Nothing to hold on to that close') } return }
    if (h.t < h.hits) return
    const w = g.session.world, to = this.real(h.p), b = P.body, c: V3 = [b.x, b.y + b.h * 0.6, b.z], d = sub(to, c), l = len(d)
    if (was < h.hits) { h.len = l; sound.fx('clank', { x: to[0], y: to[1], z: to[2] }); g.parts.block(to[0] - 0.5, to[1] - 0.5, to[2] - 0.5, w.get(...h.block), 0.8); if (g.mode === 'survival' && g.inv.wear(g.inv.selected)) return this.release() }
    if (!w.get(...h.block) || (inYard(h.p[0]) && !g.session.rigs.at(h.p[0], h.p[2])) || l > this.far * 1.35) return this.release()
    const S = P.S, reel = up || g.mouseDown(1)
    if (reel) h.len = Math.max(0.9 * S, Math.min(h.len, l + 0.3 * S) - 9 * S * dt); else if (down) h.len = Math.min(this.far, h.len + 7 * S * dt)
    if (reel && Math.floor(h.t * 9) !== Math.floor(was * 9)) sound.fx('ratchet')
    const r = inYard(h.p[0]) ? g.session.rigs.at(h.p[0], h.p[2]) : null
    P.rope = { to, len: h.len, v: r ? g.session.rigs.root(r).speedAt(...to) : [0, 0, 0] }
    // Close under an edge, the last pull goes up and over it.
    if (reel && l < 2.1 * S) {
      const top = h.block[1] + 1, free = (k: number) => !defOf(w.get(h.block[0], h.block[1] + k, h.block[2])).solid
      if (free(1) && free(2)) { const T = r ? r.real(h.block[0] + 0.5, top, h.block[2] + 0.5) : ([h.block[0] + 0.5, top, h.block[2] + 0.5] as V3), rise = T[1] - b.y; if (rise > -0.4 && rise < 3.2 * S) { const q = norm([T[0] - b.x, 0, T[2] - b.z]); b.vy = Math.sqrt(2 * 32 * S * (rise + 0.45 * S)) + P.rope.v[1]; b.vx = q[0] * 3.4 * S + P.rope.v[0]; b.vz = q[2] * 3.4 * S + P.rope.v[2]; P.peak = b.y; this.release() } }
    }
  }
  /** Ropes and parachutes of everyone, to be drawn. */
  lines(): { a: V3; b: V3; sag: number }[] {
    const g = this.g, out: { a: V3; b: V3; sag: number }[] = [], h = this.on
    if (h) { const f = g.p.forward(), s = g.p.S, a: V3 = g.view === 0 ? [g.p.body.x + f.x * 0.7 * s + Math.cos(g.p.yaw) * 0.42 * s, g.p.eye + f.y * 0.7 * s - 0.4 * s, g.p.body.z + f.z * 0.7 * s - Math.sin(g.p.yaw) * 0.42 * s] : this.hand(), b = this.real(h.p), k = h.miss ? Math.max(0, 1 - Math.abs(h.t / h.hits - 1)) : Math.min(1, h.t / h.hits), e: V3 = mad(a, sub(b, a), k); out.push({ a, b: e, sag: h.miss || k < 1 ? 0.5 : Math.max(0, h.len - len(sub(b, a))) * 0.4 }) }
    for (const o of g.cast.others.values()) if (o.bob && o.held === 'grappling_hook') { const b = this.real(o.bob); out.push({ a: [o.x, o.y + 1.1 * g.scale * o.size, o.z], b, sag: 0.25 }) }
    return out
  }
  chutes(dt: number): { p: V3; yaw: number; size: number; open: number }[] {
    const g = this.g, out: { p: V3; yaw: number; size: number; open: number }[] = []
    for (const [pid, o] of g.cast.others) {
      const on = pid === g.session.pid ? g.p.chute : !!((g.session.players.get(pid)?.flags ?? 0) & F.chute), k = this.open.get(pid) ?? 0, n = Math.max(0, Math.min(1, k + (on ? 2.4 : -5) * dt)); if (!n) { this.open.delete(pid); continue }
      this.open.set(pid, n); const S = g.scale * o.size; out.push({ p: [o.x, o.y + 1.5 * S, o.z], yaw: o.fig.root.rotation.y, size: S, open: 1 - (1 - n) ** 3 })
    }
    return out
  }
  reset() { this.on = null; this.eject = 0; this.open.clear() }
}
/** Where someone who is thrown out of a seat starts: above everything over it. */
export function above(g: Game, k: number): V3 {
  const [x, y, z] = keyPos(k), w = g.session.world, r = g.session.rigs.at(x, z); let top = y + 1
  for (let i = 1; i < 14; i++) if (w.get(x, y + i, z)) top = y + i + 1
  return r ? r.real(x + 0.5, top + 0.1, z + 0.5) : [x + 0.5, top + 0.1, z + 0.5]
}
