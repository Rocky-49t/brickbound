import * as THREE from 'three'
import { defOf, FLUID, SOLID } from '../content/blocks'
import { tileColor } from '../content/textures'
import { inYard, keyPos } from '../engine/world'
import { add, cross, dot, len, mad, mul, norm, sub, NOTURN, qmul, about, type Quat, type V3 } from '../motion/math'
import { burnOf, fall, sink, thrust, type Flying } from '../weapons/flight'
import { readShell, type Shell } from '../weapons/design'
import { DROPS, rays } from '../weapons/guns'
import { probe } from '../motion/ties'
import { sound } from './audio'
import { upTo, type Gadgets } from './gadgets'
import type { Game } from './game'
import { hud } from './hud.svelte'

const R = Math.random, sway = () => (R() - 0.5) * 2
interface Shot extends Flying { id: number; name: string; t: number; gone: number; roll: number; trail: number; /** Still to be made up between where it is drawn and where the host says it is. */ off: V3; hum: number; /** It was dropped, not fired. */ fins: boolean }
interface Puff { p: V3; r: number; t: number; span: number }
interface Flash { p: V3; t: number; span: number; n: number }
const AXES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]
interface Streak { p: V3; v: V3; off: V3; t: number; c: string; w: number; l: number; cal: number; wet: boolean; near: boolean }
export interface Fired { x: number; y: number; z: number; d: V3; c: number; l: string; n: number; w: number; v: number; s: number; q?: boolean | number; by?: number; m?: V3; h?: number; b?: number }
const GLOW: Record<string, string> = { s: 'ffe0a0', p: 'cfe4ff', f: 'ff8a35', t: '7dff86' }
interface Flare { id: number; p: V3; v: V3; t: number; n: number }
const ROCKS: Shell = { size: 1, fill: 's', fuse: 'i', at: 0, drive: 'n', guide: 'n' }
const T = (n: number[]) => n.slice(0, 3) as V3

/** What weapons look and sound like: shells in the air, fire and smoke at the muzzle, cracks in what was hit, and the mark around a target. */
export class ArmsView {
  private shots = new Map<number, Shot>()
  private clouds: Puff[] = []; private flares: Flare[] = []; private flashes: Flash[] = []
  private cracks: THREE.InstancedMesh[] = []; private crackT = 0; private seen: { k: number; n: number; b: number[] }[] = []
  private streaks: Streak[] = []; private bursts: { p: V3; q: Quat; t: number; s: number }[] = []; private holes: { p: V3; t: number }[] = []; private noisy = 0
  private lockT = 0; private toldT = 0; private lock: { n: 0 | 1 | 2; f: number; p: V3; at: number } | null = null
  constructor(private g: Game) {}
  clear() { this.streaks = []; this.bursts = []; this.holes = []; this.shots.clear(); this.clouds = []; this.flares = []; this.flashes = []; this.lock = null; hud.lock = null; this.seen = [] }
  dispose() { this.clear(); for (const m of this.cracks) { m.removeFromParent(); (m.material as THREE.Material).dispose(); m.geometry.dispose(); m.dispose() } this.cracks = [] }
  /** Lights that weapons make, for the few that shaders know. */
  lamps(out: [number, number, number, number][]) {
    for (const f of this.flashes) out.push([...f.p, Math.min(1, f.n * (1 - f.t / f.span))])
    for (const f of this.flares) out.push([...f.p, 0.95 * Math.min(1, f.t)])
    for (const s of this.shots.values()) if (s.d.drive === 'r' && s.burn > 0 && s.t < 90) out.push([...s.p, 0.45 + s.d.size * 0.1])
  }

  /** What the host tells. False when it has nothing to do with weapons. */
  act(m: any): boolean {
    const g = this.g, P = g.parts, at = { x: +m.x, y: +m.y, z: +m.z }, eye = g.r.camera.position, far = Math.hypot(at.x - eye.x, at.y - eye.y, at.z - eye.z)
    switch (m.t) {
      case 'shot': if (!(m.h && m.by === g.session.pid)) this.shot(m, m.by && m.h ? g.cast.muzzle(m.by) : null, false); return true
      case 'hits': for (let i = 0; i + 4 < m.l.length; i += 5) this.struck(m.l[i], m.l[i + 1], m.l[i + 2], m.l[i + 3], m.l[i + 4]); return true
      case 'mark': hud.struck = { at: Date.now(), head: !!m.h, last: !!m.k }; sound.fx(m.k ? 'felled' : 'struck', undefined, m.h ? 1.3 : 1); return true
      case 'round': {
        const rock = String(m.d).startsWith('rock:') ? Number(m.d.slice(5)) | 0 : 0, d = rock ? ROCKS : readShell(m.d); if (!d) return true
        if (this.shots.size > 300) this.shots.clear()
        this.shots.set(m.id, { id: m.id, d, name: rock ? 'rock:' + rock : m.d, p: T(m.p), v: T(m.v), nose: T(m.n), burn: burnOf(d), t: 0, gone: 0, roll: R() * 6, trail: 0, off: [0, 0, 0], hum: 0, fins: d.drive === 'n' && !rock && !m.c }); return true
      }
      case 'rounds': for (let i = 0; i + 6 < m.l.length; i += 7) { const s = this.shots.get(m.l[i]); if (!s) continue; const p = T(m.l.slice(i + 1)), v = T(m.l.slice(i + 4)), e: V3 = [s.p[0] + s.off[0] - p[0], s.p[1] + s.off[1] - p[1], s.p[2] + s.off[2] - p[2]]; s.gone = 0; s.p = p; s.v = v; s.off = len(e) < 12 ? e : [0, 0, 0]; if (len(v) > 3) s.nose = norm(v) } return true
      case 'spent': this.shots.delete(m.id); return true
      case 'gun': {
        const d = T(m.d), k = m.s as number, n = (0.7 + k * 1.1) * (0.7 + m.n * 0.07), o: V3 = [at.x, at.y, at.z], c = mad(o, d, 0.4 + k * 0.3)
        this.flash(mad(o, d, 1), 1.2 + k * 0.5, 0.12 + k * 0.05)
        for (let i = 0; i < 7 + k * 8; i++) { const f = R(), q = mad(o, d, f * n * 2.1); P.emit(q[0], q[1], q[2], [255, 205, 120], 1, (0.1 + k * 0.16) * (0.5 + f), 0.4, (0.5 + k * 0.62) * (1.1 - f * 0.5), 2.8, 0.8, 'flame') }
        this.jet(c, d, 12 + k * 20, 6 + k * 8, 0.36 + k * 0.5, 0.66, 1.6 + k * 0.8)
        P.emit(c[0], c[1], c[2], [255, 215, 130], 6 + k * 7, 0.3, 2, 0.06, 3, 4 + k * 3, 'spark')
        // Sound takes its time over a distance.
        this.late(far, () => sound.fx(k === 2 ? 'gun3' : k === 1 ? 'gun2' : 'gun1', at, 0.9 + m.n * 0.05)); g.shake = Math.max(g.shake, Math.min(1.3, 0.35 + k * 0.4) * Math.max(0, 1 - far / (18 + k * 22))); return true
      }
      case 'let': if (m.d === 'r') { const d = T(m.dir ?? [0, 0, 0]); this.jet(mad(T([m.x, m.y, m.z]), d, -0.8), mul(d, -1), 10 + m.s * 6, 5, 0.4, 0.8, 1.4); sound.fx('launch', at, 0.8 + m.s * 0.25) } else sound.fx('clank', at, 0.8); return true
      case 'splash': {
        const n = +m.n, k = m.up ? 1.6 : 1; P.stay = 1.2 + n * 0.12
        P.emit(at.x, at.y + 0.3, at.z, [205, 228, 240], Math.round(14 + n * 14), 0.25 + n * 0.12, (3.4 + n * 2.4) * k, 0.14 + n * 0.035, 1, 1.2 + n * 0.5, 'drop'); P.emit(at.x, at.y + 0.4, at.z, [236, 243, 248], Math.round(6 + n * 6), 0.3 + n * 0.15, (1.8 + n * 1.5) * k, 0.3 + n * 0.16, 1, 0.8 + n * 0.3, 'smoke'); P.stay = 1
        if (m.up) for (let i = 0; i < 6; i++) P.emit(at.x, at.y + 0.5 + i * n * 0.35, at.z, [226, 238, 246], 5, 0.3 + n * 0.08, 4 + n * 1.6, 0.5 + n * 0.14, 1, 0.8, 'smoke')
        sound.fx('splash', at, Math.min(1.5, 0.35 + n * 0.3)); return true
      }
      case 'cloud': this.clouds.push({ p: [at.x, at.y, at.z], r: m.r, t: 0, span: m.s }); if (this.clouds.length > 14) this.clouds.shift(); for (let i = 0; i < 26; i++) this.haze(this.clouds.at(-1)!, 1); sound.fx('hiss', at, 1.4); return true
      case 'flare': this.flares.push({ id: m.id, p: T(m.p), v: T(m.v), t: m.s, n: m.n }); if (this.flares.length > 40) this.flares.shift(); sound.fx('hiss', { x: m.p[0], y: m.p[1], z: m.p[2] }, 0.8); return true
      case 'splinters': P.emit(at.x, at.y, at.z, [255, 215, 140], 60, 0.1, 5, 0.06, 3, m.r * 1.4, 'spark'); P.emit(at.x, at.y, at.z, [255, 200, 110], 8, 0.3, 1, 0.7, 2.6, 2, 'flame'); P.smoke(at.x, at.y, at.z, 12, 0.6, 0.35, 0.6, 1, 1); this.flash([at.x, at.y, at.z], 0.8, 0.14); sound.fx('crack', at, 1.1); return true
      case 'puff': {
        if (m.k === 'hit') { const n = 1 + (m.n ?? 0) * 0.6; P.emit(at.x, at.y, at.z, [], Math.round(8 * n), 0.2 * n, 3, 0.1 * n, Math.max(0.35, g.lightAt(at.x, at.y + 0.5, at.z)[0]), 3.4 * n, 'chip', defOf(m.s).side); P.emit(at.x, at.y, at.z, [255, 214, 140], Math.round(6 * n), 0.1, 3, 0.05, 2.6, 4 * n, 'spark'); sound.fx('hit', at, 0.6 + (m.n ?? 0) * 0.25); sound.block(defOf(m.s).sound, 'break', at); return true }
        if (m.k === 'clink') { P.emit(at.x, at.y, at.z, [255, 220, 150], 4, 0.05, 2, 0.045, 2.4, 2.4, 'spark'); sound.fx('clank', at, 0.45); return true }
        if (m.k === 'fire') { const n = +m.n || 2; for (let i = 0; i < 26; i++) P.emit(at.x + sway() * n * 0.6, at.y + R() * n * 0.4, at.z + sway() * n * 0.6, [255, 165, 60], 1, 0.3, 2.4, 0.5 + n * 0.1, 2.4, 1.6, 'flame'); P.smoke(at.x, at.y + 0.5, at.z, 14, n * 0.5, 0.08, 0.7, 1, 2.2); this.flash([at.x, at.y, at.z], 1, 0.4); sound.fx('fire', at, 1.5); sound.fx('puff', at, 1.4); return true }
        return false
      }
      case 'lock': this.lock = m.n ? { n: m.n, f: m.f ?? 1, p: T(m.p), at: this.clock } : null; if (!m.n) hud.lock = null; return true
    }
    return false
  }
  /** Bullets leave a gun: fire at its mouth, an empty case, the crack, and streaks through the air. */
  shot(m: Fired, at: V3 | null, mine: boolean) {
    const g = this.g, P = g.parts, o: V3 = [+m.x, +m.y, +m.z], d = norm(T(m.d)), mouth = at ?? mad(o, d, mine ? 0.7 : m.b ? 0.05 - m.b : 0.2), eye = g.r.camera.position, far = Math.hypot(o[0] - eye.x, o[1] - eye.y, o[2] - eye.z), c = Math.max(0, Math.min(3, m.c | 0)), big = [0.7, 1, 1.5, 1.4][c]
    if (far > 420) return; const quiet = !!m.q, off = sub(mouth, o), tone = GLOW[m.l] ?? GLOW.s, lit = m.l === 't' || m.l === 'f'
    if (!quiet) { if (far < 220) { this.bursts.push({ p: mouth, q: qmul(upTo(d), about([0, 1, 0], R() * 3)), t: 0, s: (0.8 + R() * 0.5) * big * (mine ? 0.55 : 1) }); if (far < 45) P.emit(mouth[0], mouth[1], mouth[2], [255, 220, 140], c > 1 ? 4 : 1, 0.03, 0.4, 0.03, 3, 1.6 * big, 'spark') } this.flash(mad(mouth, d, 0.4), 0.55 + 0.25 * big, 0.06) }
    if (far < 60 && (c > 1 || R() < 0.4)) this.jet(mouth, d, c > 1 ? 3 : 1, 1.6, 0.1 * big, 0.75, 0.55)
    // The empty case hops out to the right.
    if (far < 14 && m.c !== undefined && at) { const s = norm(cross(d, [0, 1, 0])), q = mad(mad(mouth, d, -0.45), s, 0.05), was = P.drift; P.drift = [s[0] * 1.6, 0.3, s[2] * 1.6]; P.emit(q[0], q[1], q[2], c === 3 ? [184, 50, 44] : [214, 168, 66], 1, 0.01, 1.5, 0.014 + big * 0.007, Math.max(0.4, g.lightAt(...q)[0]), 0.3, 'crumb'); P.drift = was }
    const name = quiet ? 'hush' : (`shot${c}` as 'shot0'), p = { x: mouth[0], y: mouth[1], z: mouth[2] }; if (mine) sound.fx(name, undefined, 0.8); else if (far < (quiet ? 16 : 200)) this.late(far, () => sound.fx(name, p, 0.95))
    if (this.streaks.length < 260) for (const q of rays(d, m.n, m.w || 0, m.s)) this.streaks.push({ p: o, v: add(mul(q, m.v), m.m ? T(m.m) : [0, 0, 0]), off: [...off], t: 0, c: tone, w: (lit ? 0.03 : 0.013) * (c === 3 ? 0.8 : 1), l: lit ? 3.2 : c === 3 ? 0.8 : 1.8, cal: c, wet: false, near: mine || (m.by === g.session.pid) })
  }
  /** What a bullet does to what it hits. */
  private struck(x: number, y: number, z: number, s: number, cal: number) {
    const g = this.g, P = g.parts, eye = g.r.camera.position, far = Math.hypot(x - eye.x, y - eye.y, z - eye.z); if (far > 150) return; const d = defOf(s), hard = d.sound === 'metal', at = { x, y, z }
    P.emit(x, y, z, [], far < 50 ? 4 + cal * 2 : 2, 0.05, 1.9, 0.05 + cal * 0.012, Math.max(0.35, g.lightAt(x, y + 0.4, z)[0]), 1.6, 'chip', d.side); if (hard || d.sound === 'stone') P.emit(x, y, z, [255, 222, 150], hard ? 5 : 2, 0.03, 1.6, 0.035, 2.8, 2.6, 'spark'); if (far < 60) { const c = tileColor(d.side), t = (c[0] + c[1] + c[2]) / 765; P.smoke(x, y, z, 1, 0.05, 0.3 + t * 0.6, 0.14 + cal * 0.05, 1, 0.3) }
    if (this.noisy < 5) { this.noisy += 1; if (hard) sound.fx('ping', at, 0.8); else { sound.fx('thwip', at, 0.7); if (R() < 0.5) sound.block(d.sound, 'dig', at) } }
    if (!g.session.rigs.at(Math.floor(x), Math.floor(z)) && d.sound !== 'plant' && d.sound !== 'leaves' && far < 70) { let near = false; for (const r of g.session.rigs) { const q = r.middle(); if (Math.hypot(q[0] - x, q[1] - y, q[2] - z) < r.radius + 0.6) near = true } if (!near) { this.holes.push({ p: [x, y, z], t: 0 }); if (this.holes.length > 140) this.holes.shift() } }
  }
  private fly(dt: number) {
    const g = this.g, w = g.session.world, on: Streak[] = [], eye = g.r.camera.position; this.noisy = Math.max(0, this.noisy - dt * 22)
    for (const s of this.streaks) {
      s.t += dt; const l = len(s.v) * dt, d = norm(s.v); if (s.t > 3 || s.p[1] < -4) continue
      const h = probe(w, g.session.rigs, s.p, d, l, (q) => !SOLID[q]), c = s.p.map(Math.floor)
      if (!s.wet && FLUID[w.get(c[0], c[1], c[2])] === 1) { s.wet = true; const y = this.top(s.p); if (y !== null && Math.abs(y - s.p[1]) < l + 1) { g.parts.emit(s.p[0], y, s.p[2], [215, 234, 243], 5, 0.05, 2.6, 0.08, 1, 0.6, 'drop'); sound.fx('bubble', { x: s.p[0], y, z: s.p[2] }, 0.8) } s.v = mul(s.v, 0.4) }
      // One that goes past close by can be heard.
      if (!s.near) { const e: V3 = [eye.x - s.p[0], eye.y - s.p[1], eye.z - s.p[2]], t = dot(e, d); if (t > 0 && t < l && len(sub(e, mul(d, t))) < 3.5) { s.near = true; sound.fx('whizz', { x: s.p[0] + d[0] * t, y: s.p[1] + d[1] * t, z: s.p[2] + d[2] * t }, 0.55) } }
      if (h && s.t > dt * 1.5) continue
      s.p = mad(s.p, s.v, dt); s.v[1] -= DROPS * dt; s.off = mul(s.off, Math.exp(-dt * 16)); if (s.t < 2.4) on.push(s)
    }
    this.streaks = on; this.bursts = this.bursts.filter((b) => (b.t += dt) < 0.055 + dt)
    // Holes fade with time, and go with the block they are in.
    if (this.holes.length) { for (const q of this.holes) q.t += dt; const e = 0.03; this.holes = this.holes.filter((q) => q.t < 25 && AXES.some((a) => SOLID[w.get(Math.floor(q.p[0] + a[0] * e), Math.floor(q.p[1] + a[1] * e), Math.floor(q.p[2] + a[2] * e))])) }
  }

  private clock = 0; private armedT = 0
  private later: { t: number; f: () => void }[] = []
  private late(far: number, f: () => void) { const t = far / 260; if (t < 0.04) f(); else if (this.later.length < 60) this.later.push({ t: this.clock + t, f }) }
  /** A blast lights up what is around it. */
  flash(p: V3, n: number, span: number) { if (this.flashes.length < 5) this.flashes.push({ p, t: 0, span, n }) }
  /** Smoke blown out one way. */
  private jet(p: V3, d: V3, n: number, v: number, size: number, tone: number, stay: number) { const P = this.g.parts, was = P.drift, s = P.stay; P.stay = stay; for (let i = 0; i < n; i++) { const w = v * (0.25 + R()); P.drift = [d[0] * w, d[1] * w, d[2] * w]; P.smoke(p[0], p[1], p[2], 1, 0.2 + size * 0.3, tone + R() * 0.15, size * (0.7 + R() * 0.7), 1, 0.3) } P.drift = was; P.stay = s }
  /** Fills a cloud of smoke. */
  private haze(c: Puff, n: number) { const P = this.g.parts, s = P.stay, r = c.r * Math.min(1, 0.35 + c.t * 0.5), v = 206 + R() * 30; P.stay = 3.2; for (let i = 0; i < n; i++) { const a = R() * 6.283, h = Math.sqrt(R()) * r * 0.85, y = (R() * 1.1 - 0.35) * r * 0.75; P.emit(c.p[0] + Math.cos(a) * h, c.p[1] + y, c.p[2] + Math.sin(a) * h, [v, v, v + 3], 1, 0.2, 0.25, c.r * (0.34 + R() * 0.2), 1, 0.25, 'smoke') } P.stay = s }

  update(dt: number) {
    const g = this.g, w = g.session.world, P = g.parts, few = this.shots.size > 24 ? 2.2 : 1; this.clock += dt
    if (this.later.length) { const now = this.later.filter((q) => q.t <= this.clock); if (now.length) { this.later = this.later.filter((q) => q.t > this.clock); for (const q of now) q.f() } }
    for (const [id, s] of this.shots) {
      s.t += dt; s.gone += dt
      const c = s.p.map(Math.floor), at = w.get(c[0], c[1], c[2]), wet = FLUID[at] === 1 && !g.session.works.dry(...s.p), sailing = s.d.drive === 'p' && wet, hits = !!SOLID[at]
      if (s.gone > (sailing || (s.d.drive === 'r' && s.d.guide !== 'n') ? 3 : s.d.fuse === 't' || s.d.fuse === 'n' ? 40 : 12) || s.t > 95 || c[1] < -9) { this.shots.delete(id); continue }
      if (!hits || s.t < 0.2) {
        if (sailing) { s.v[1] *= 1 - dt; if (len(s.v) > 2) s.nose = norm([s.v[0], 0, s.v[2]]) } else if (s.d.drive === 'r' && s.burn > 0) thrust(s, dt, wet); else fall(s, dt, wet)
        s.p = mad(s.p, s.v, dt)
      }
      const k = Math.exp(-dt * 9); s.off = mul(s.off, k); s.roll += dt * (sailing ? 14 : 2)
      const q = add(s.p, s.off), v = len(s.v); s.trail += v * dt
      if (s.d.drive === 'r' && s.burn > 0) {
        const size = 0.2 + s.d.size * 0.13, back = mad(q, s.nose, -(0.5 + s.d.size * 0.4)), step = 0.75 * few; P.emit(back[0], back[1], back[2], [255, 190, 90], 1, 0.05, 0, size * 1.6, 3, 0.3, 'flame')
        for (let i = 0; s.trail > step && i < 5; i++) { s.trail -= step; const o = mad(back, s.v, (-dt * i) / 5); P.stay = 1.6; P.smoke(o[0], o[1], o[2], 1, 0.06, 0.82, size * 1.5, 1, 0.15); P.stay = 1 }
        if (R() < dt * 12) sound.fx('jet', { x: q[0], y: q[1], z: q[2] }, 0.5 + s.d.size * 0.2)
      } else if (sailing) { for (let i = 0; s.trail > 0.45 && i < 3; i++) { s.trail -= 0.45; const y = this.top(q); if (y !== null) P.emit(q[0] - s.nose[0], y + 0.02, q[2] - s.nose[2], [235, 244, 248], 1, 0.12, 0.05, 0.2, 1, 0.25, 'smoke') } if (R() < dt * 5) sound.fx('bubble', { x: q[0], y: q[1], z: q[2] }, 1.2) }
      else if (s.d.fill === 'f' || (s.d.size === 2 && v > 30)) { if (s.trail > 1.6 * few) { s.trail = 0; P.smoke(q[0], q[1], q[2], 1, 0.05, s.d.fill === 'f' ? 0.1 : 0.7, 0.2, 1, 0.1) } }
      // One that comes close whistles.
      if (!s.hum && v > 35 && s.d.drive !== 'p') { const e = g.r.camera.position, to: V3 = [e.x - q[0], e.y - q[1], e.z - q[2]], l = len(to); if (l < 45 && dot(to, s.v) > 0 && len(cross(to, norm(s.v))) < 14) { s.hum = 1; sound.fx('whizz', { x: q[0], y: q[1], z: q[2] }, 0.7 + s.d.size * 0.3) } }
    }
    for (const c of this.clouds) { c.t += dt; const n = c.r * 2.6 * dt * (c.t > c.span - 3 ? 0 : 1); this.haze(c, Math.floor(n) + (R() < n % 1 ? 1 : 0)) }
    this.clouds = this.clouds.filter((c) => c.t < c.span)
    for (const f of this.flares) { f.t -= dt; sink(f, dt); const q = mad(f.p, f.v, dt); if (!SOLID[w.get(Math.floor(q[0]), Math.floor(q[1]), Math.floor(q[2]))]) f.p = q; else f.v = [0, 0, 0]; P.emit(f.p[0], f.p[1], f.p[2], [255, 244, 205], 1, 0.06, 0.6, 0.8 + f.n * 0.25, 3.4, 0.4, 'flame'); if (R() < dt * 14) { P.stay = 1.8; P.smoke(f.p[0], f.p[1] + 0.2, f.p[2], 1, 0.08, 0.95, 0.24, 1, 0.5); P.stay = 1 } if (R() < dt * 9) P.emit(f.p[0], f.p[1], f.p[2], [255, 230, 170], 1, 0.05, 1, 0.06, 3, 1.4, 'spark') }
    this.flares = this.flares.filter((f) => f.t > 0)
    for (const f of this.flashes) f.t += dt; this.flashes = this.flashes.filter((f) => f.t < f.span)
    if (this.streaks.length || this.holes.length || this.noisy || this.bursts.length) this.fly(dt)
    this.aiming(dt); this.crack(dt)
  }
  /** Where the water ends above a place. */
  private top(p: V3): number | null { const w = this.g.session.world; for (let y = Math.floor(p[1]), n = 0; n < 6; y++, n++) if (FLUID[w.get(Math.floor(p[0]), y + 1, Math.floor(p[2]))] !== 1) return y + 0.88; return null }

  /** Draws what flies. Asked for by whoever draws many copies of a shape at once. */
  draw(G: Gadgets) {
    const e = this.g.r.camera.position
    for (const s of this.shots.values()) {
      const p = add(s.p, s.off); if (Math.hypot(p[0] - e.x, p[1] - e.y, p[2] - e.z) > 400) continue
      const lit = this.g.lightAt(...p); let q: Quat = upTo(s.nose); if (s.name.startsWith('rock:')) q = qmul(about([0.6, 0.64, 0.48], s.roll * 2), NOTURN); else q = qmul(q, about([0, 1, 0], s.d.drive === 'p' ? 0 : s.roll))
      G.show(s.name.startsWith('rock:') ? 'rock:' + tileColor(defOf(Number(s.name.slice(5))).side).map((n) => Math.round(n).toString(16).padStart(2, '0')).join('') : s.fins ? 'bomb:' + s.name : s.name, p, q, lit)
      if (s.d.drive === 'p') G.show('screw', mad(p, s.nose, -SCREW[s.d.size]), qmul(upTo(s.nose), about([0, 1, 0], s.roll)), lit, 0.6 + s.d.size * 0.45)
    }
    for (const s of this.streaks) { const n = norm(s.v), p = add(s.p, s.off), far = Math.hypot(p[0] - e.x, p[1] - e.y, p[2] - e.z); if (far > 380) continue; const w = Math.max(s.w, far * (s.w > 0.02 ? 0.0021 : 0.001)), l = Math.min(s.l + far * 0.02, len(s.v) * s.t + 0.2); G.show('streak:' + s.c, mad(p, n, -l / 2), upTo(n), [1, 1], w, l, w) }
    for (const b of this.bursts) G.show('burst', b.p, b.q, [1, 1], b.s)
    for (const q of this.holes) G.show('hole', q.p, NOTURN, [this.g.lightAt(...q.p)[0], 0], 1)
    for (const f of this.flares) G.show('spark', f.p, NOTURN, [1, 1], 2.2 + f.n * 0.8 + R() * 0.6)
  }

  // ------------------------------------------------------------ aiming
  private aiming(dt: number) {
    const g = this.g, L = this.lock, seat = g.pilot.busy
    if ((this.armedT -= dt) <= 0) { this.armedT = 0.7; const r = seat ? g.pilot.rig : null, R0 = g.session.rigs; hud.armed = !!r && ['breech', 'hardpoint', 'gun_mount'].some((q) => { for (const k of g.session.works.finds.of(q)) { const p = keyPos(k), a = inYard(p[0]) && R0.at(p[0], p[2]); if (a && R0.root(a) === r) return true } return false }) }
    if (seat && (this.toldT -= dt) <= 0) { this.toldT = 0.1; const a = g.pilot.sight(); if (a) { const f = (n: number) => Math.round(n * 1000) / 1000; g.session.send({ t: 'aim', o: a.o.map((n) => Math.round(n * 100) / 100), d: a.d.map(f), n: Math.round(a.n * 10) / 10 }) } }
    if (!L || this.clock - L.at > 1) { if (hud.lock) hud.lock = null; return }
    const s = g.onScreen(...L.p); hud.lock = s ? { x: s[0], y: s[1], f: L.f, full: L.n === 2 } : null
    if ((this.lockT -= dt) <= 0) { this.lockT = L.n === 2 ? 0.12 : 0.42 - L.f * 0.18; sound.fx(L.n === 2 ? 'locked' : 'seek') }
  }

  // ------------------------------------------------------------ cracks
  /** Cracks lie on cracked blocks wherever those are, on land and on whatever moves. */
  private crack(dt: number) {
    const g = this.g, cam = g.r.camera.position
    if ((this.crackT -= dt) <= 0) {
      this.crackT = 0.35; const l: { k: number; n: number; b: number[]; d: number }[] = []
      for (const [k, m] of g.session.meta) if (m.hurt) { const p = keyPos(k), r = inYard(p[0]) ? g.session.rigs.at(p[0], p[2]) : null, q = r ? r.real(p[0] + 0.5, p[1] + 0.5, p[2] + 0.5) : p, d = Math.hypot(q[0] - cam.x, q[1] - cam.y, q[2] - cam.z), s = g.session.world.get(...p); if (d < 90 && s) l.push({ k, n: m.hurt, d, b: g.boxOf(p[0], p[1], p[2], s) ?? [0, 0, 0, 16, 16, 16] }) }
      l.sort((a, b) => a.d - b.d); this.seen = l.slice(0, 240)
    }
    if (!this.seen.length && !this.cracks.length) return
    if (!this.cracks.length) for (let i = 0; i < 10; i++) { const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, blending: THREE.MultiplyBlending, premultipliedAlpha: true }), 240); m.frustumCulled = false; m.renderOrder = 9; m.count = 0; this.cracks.push(m); g.r.root.add(m) }
    const tex = g.survive.crackMaps
    for (const m of this.cracks) m.count = 0
    for (const c of this.seen) {
      const p = keyPos(c.k), r = inYard(p[0]) ? g.session.rigs.at(p[0], p[2]) : null; if (inYard(p[0]) && (!r || !g.r.bodies.views.get(r.id)?.group.visible)) continue
      const m = this.cracks[Math.max(0, Math.min(9, c.n))], b = c.b, l: V3 = [p[0] + (b[0] + b[3]) / 32, p[1] + (b[1] + b[4]) / 32, p[2] + (b[2] + b[5]) / 32], q = r ? r.real(...l) : l
      M4.compose(V.set(...q), r ? Q.set(...r.O) : Q.identity(), U.set((b[3] - b[0]) / 16 + 0.006, (b[4] - b[1]) / 16 + 0.006, (b[5] - b[2]) / 16 + 0.006)); m.setMatrixAt(m.count++, M4)
    }
    this.cracks.forEach((m, i) => { m.visible = m.count > 0; if (!m.count) return; m.instanceMatrix.needsUpdate = true; const a = m.material as THREE.MeshBasicMaterial; if (a.map !== tex[i]) { a.map = tex[i]; a.needsUpdate = true } })
  }
}
const SCREW = [0.62, 1.04, 1.5], M4 = new THREE.Matrix4(), V = new THREE.Vector3(), U = new THREE.Vector3(), Q = new THREE.Quaternion()
