import * as THREE from 'three'
import { defOf, DIR6 } from '../content/blocks'
import type { Renderer } from '../engine/render/renderer'
import * as S from '../engine/render/shaders'
import { keyPos } from '../engine/world'
import type { Drive, Jet, Wheel } from '../motion/drive'
import { waterAt } from '../motion/hull'
import { floorAt, grip } from '../motion/land'
import { add, clamp, cross, dot, len, mad, norm, spin, sub, type V3 } from '../motion/math'
import type { Rig } from '../motion/rigs'
import { flues } from '../works/flues'
import { sound } from './audio'
import { upTo } from './gadgets'
import type { Game } from './game'

/** What strips on the ground, on water and in the air are: rubber on a hard road, a rut in soft ground, foam, vapor. */
const RUBBER = 0, RUT = 1, FOAM = 2, VAPOR = 3
const ROOM = 1400
type End = { a: V3; b: V3; va: V3; vb: V3; t: number; s: number; w: number }
/** Long strips that are laid down once and then left to the graphics card, which spreads and fades them. */
class Strips {
  private g = new THREE.BufferGeometry()
  private pos = new Float32Array(ROOM * 12); private way = new Float32Array(ROOM * 12); private data = new Float32Array(ROOM * 16); private uv = new Float32Array(ROOM * 8)
  private head = 0; private from = ROOM; private to = -1; private last = -1e9
  private ends = new Map<string, End>()
  private now = { value: 0 }
  private mesh: THREE.Mesh
  constructor(private r: Renderer) {
    const at = (name: string, a: Float32Array, n: number) => { const b = new THREE.BufferAttribute(a, n); b.setUsage(THREE.DynamicDrawUsage); this.g.setAttribute(name, b) }
    at('position', this.pos, 3); at('way', this.way, 3); at('data', this.data, 4); at('uv', this.uv, 2)
    const ix = new Uint16Array(ROOM * 6); for (let i = 0; i < ROOM; i++) ix.set([0, 1, 2, 2, 1, 3].map((k) => i * 4 + k), i * 6); this.g.setIndex(new THREE.BufferAttribute(ix, 1)); this.data.fill(-1e6)
    this.mesh = new THREE.Mesh(this.g, r.raw(S.TRAIL_VS, S.TRAIL_FS, { transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }, { uNow: this.now }))
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 11; this.mesh.userData.noShadow = true; r.root.add(this.mesh)
  }
  /** Goes on with a strip, as wide as from `a` to `b`. The edges may drift apart. `s` is how strong it is, `life` in seconds. */
  lay(id: string, kind: number, a: V3, b: V3, s: number, life: number, step = 0.45, va: V3 = NONE, vb: V3 = NONE) {
    const t = this.now.value, e = this.ends.get(id)
    if (!e || t - e.t > 0.6 || len(sub(a, e.a)) > 6) { this.ends.set(id, { a, b, va, vb, t, s: 0, w: e?.w ?? 0 }); return }
    const d = len(sub(a, e.a)) + len(sub(b, e.b)); if (d < step * 2) return
    const i = this.head; this.head = (i + 1) % ROOM; const w = e.w + d / 2
    this.pos.set([...e.a, ...e.b, ...a, ...b], i * 12); this.way.set([...e.va, ...e.vb, ...va, ...vb], i * 12); this.data.set([e.t, life, kind, e.s, e.t, life, kind, e.s, t, life, kind, s, t, life, kind, s], i * 16); this.uv.set([-1, e.w, 1, e.w, -1, w, 1, w], i * 8)
    this.ends.set(id, { a, b, va, vb, t, s, w }); this.from = Math.min(this.from, i); this.to = Math.max(this.to, i); this.last = Math.max(this.last, t + life)
  }
  update(dt: number) {
    this.now.value += dt; this.mesh.visible = this.now.value < this.last
    for (const [id, e] of this.ends) if (this.now.value - e.t > 2) this.ends.delete(id)
    if (this.to < 0) return
    for (const [k, n] of [['position', 12], ['way', 12], ['data', 16], ['uv', 8]] as const) { const b = this.g.attributes[k] as THREE.BufferAttribute; b.clearUpdateRanges(); b.addUpdateRange(this.from * n, (this.to - this.from + 1) * n); b.needsUpdate = true }
    this.from = ROOM; this.to = -1
  }
  dispose() { this.mesh.removeFromParent(); this.g.dispose(); (this.mesh.material as THREE.Material).dispose() }
}
const NONE: V3 = [0, 0, 0]

/** Propellers that turn faster than the eye can follow are a shimmering disk. */
class Disks {
  private m: THREE.InstancedMesh; private a = new Float32Array(48); private n = 0; private o = new THREE.Matrix4()
  constructor(private r: Renderer) {
    const g = new THREE.CircleGeometry(1, 40); g.rotateX(-Math.PI / 2); g.setAttribute('fade', new THREE.InstancedBufferAttribute(this.a, 1))
    this.m = new THREE.InstancedMesh(g, r.raw(S.DISK_VS, S.DISK_FS, { transparent: true, depthWrite: false, side: THREE.DoubleSide }), 48); this.m.count = 0; this.m.frustumCulled = false; this.m.renderOrder = 13; this.m.userData.noShadow = true; r.root.add(this.m)
  }
  put(p: V3, n: V3, R: number, fade: number) { if (this.n >= 48) return; const q = upTo(n); this.m.setMatrixAt(this.n, this.o.compose(new THREE.Vector3(...p), new THREE.Quaternion(...q), new THREE.Vector3(R, 1, R))); this.a[this.n++] = fade }
  done() { this.m.count = this.n; this.m.visible = this.n > 0; if (this.n) { this.m.instanceMatrix.needsUpdate = true; this.m.geometry.attributes.fade.needsUpdate = true } this.n = 0 }
  dispose() { this.m.removeFromParent(); this.m.geometry.dispose(); (this.m.material as THREE.Material).dispose(); this.m.dispose() }
}

interface Engine { k: number; steam: boolean; r: Rig | null; out: V3[]; beat: number }
/** Where a hull cuts the water: how far it reaches ahead, back and to the sides, from its middle. */
interface Cut { rev: number; y: number; front: number; back: number; bow: number; half: number; mid: number }

/** What engines, wheels, hulls, propellers and wings leave behind. Only for the eye: every computer makes its own. */
export class Trails {
  private strips: Strips; private disks: Disks
  private engines: Engine[] = []; private holes = new Map<number, { rev: number; l: V3[] }>(); private cuts = new Map<number, Cut>(); private tips = new Map<number, { rev: number; l: [V3, V3] }>()
  private t = 0
  constructor(private g: Game) { this.strips = new Strips(g.r); this.disks = new Disks(g.r) }

  /** How bright smoke or foam is at a place. */
  private lit(p: V3) { const [s, b] = this.g.lightAt(...p); return clamp(Math.max(s * (1 - this.g.r.u.uNight.value * 0.82), b * 0.8), 0.1, 1) }
  private far(p: V3) { const c = this.g.r.camera.position; return Math.hypot(p[0] - c.x, p[1] - c.y, p[2] - c.z) }

  /** Looks for running engines and for the ways their smoke takes. */
  private look() {
    const g = this.g, W = g.session.works, R = g.session.rigs, w = g.session.world, old = new Map(this.engines.map((e) => [e.k, e])); this.engines = []
    for (const [key, steam] of [['steam_engine', true], ['combustion_engine', false]] as const) for (const k of W.finds.of(key)) {
      const p = keyPos(k), r = R.at(p[0], p[2]) ?? null, at: V3 = [p[0] + 0.5, p[1] + 0.5, p[2] + 0.5]; if (this.far(r ? r.real(...at) : at) > 110) continue
      let out: V3[] = []
      if (r) { let h = this.holes.get(r.id); if (!h || h.rev !== r.rev) this.holes.set(r.id, (h = { rev: r.rev, l: flues(w, R.of(r)) })); out = h.l }
      const root = r && R.root(r), d = root && W.drives.get(root.id)
      if (!out.length && r === root && d && (d.kind === 'land' || d.kind === 'water') && !d.wheels.some((q) => q.rail)) {
        // Cars and boats have a tail pipe, low at the back and a little to one side.
        const y = r!.box[1] + 1, c = this.cut(r!, y); out = [add([r!.pv[0], y + (d.kind === 'land' ? 0.1 : 0.8), r!.pv[2]], add(mad([0, 0, 0], d.fwd, c.back - 0.15), mad([0, 0, 0], d.side, c.mid + c.half * 0.55)))]
      } else if (!out.length) {
        // Straight up through whatever sits on it, or else out of a side that stands open.
        const open = (x: number, y: number, z: number, n: number) => { for (let i = 0; i < n; i++) if (defOf(w.get(x, y + i, z)).solid) return false; return true }
        let y = p[1] + 1; while (y < p[1] + 9 && defOf(w.get(p[0], y, p[2])).solid) y++
        if (open(p[0], y, p[2], r ? 6 : 1)) out = [[at[0], y + 0.05, at[2]]]
        else { const s = DIR6.find((d) => !d[1] && open(p[0] + d[0], p[1], p[2] + d[2], 6)); if (s) out = [[at[0] + s[0] * 0.7, at[1], at[2] + s[2] * 0.7]] }
      } else if (out.length > 2) out = [...out].sort((a, b) => Math.hypot(a[0] - at[0], a[2] - at[2]) - Math.hypot(b[0] - at[0], b[2] - at[2])).slice(0, 1)
      if (out.length) this.engines.push({ k, steam, r, out, beat: old.get(k)?.beat ?? Math.random() })
    }
    for (const id of this.holes.keys()) if (!R.get(id)) this.holes.delete(id)
    for (const id of this.cuts.keys()) if (!R.get(id)) this.cuts.delete(id)
    for (const id of this.tips.keys()) if (!R.get(id)) this.tips.delete(id)
  }

  update(dt: number) {
    const g = this.g, W = g.session.works, R = g.session.rigs; if (dt <= 0) return
    if ((this.t -= dt) <= 0) { this.t = 0.5; this.look() }
    const busy = new Map<number, number>(); for (const e of this.engines) { const id = e.r ? R.root(e.r).id : e.k; busy.set(id, (busy.get(id) ?? 0) + 1) }
    for (const e of this.engines) this.smoke(e, dt, busy.get(e.r ? R.root(e.r).id : e.k)!)
    for (const [id, d] of W.drives) {
      const r = R.get(id); if (!r || !R.of(r).n) continue; const m = r.middle(), far = this.far(m); if (far > 190) continue
      const v = len(r.v)
      if (far < 80 && v > 0.8) for (const w of d.wheels) if (!w.rail) this.tread(d, r, w, dt)
      if (d.afloat && far < 170) this.wake(d, r, m, dt)
      for (const p of d.props) if (Math.abs(p.rate) > 9 && p.kind !== 'paddle' && p.wet < 0.5) { const s = R.get(p.r.id) ?? r, q = keyPos(p.k), n = spin(s.O, DIR6[g.session.world.get(...q) & 7] as V3); this.disks.put(mad(s.real(...p.p), n, 1), n, p.R, clamp((Math.abs(p.rate) - 9) / 7, 0, 1)) }
      if (d.kind === 'air' && !d.grounded && v > 16) this.vapor(d, r, v)
      for (const j of d.jets) if (j.burn > 0.04) this.jet(j, r, far, dt)
      if (d.hovers && far < 70) this.gust(d, r, dt)
      this.deck(d, r, dt)
    }
    this.strips.update(dt); this.disks.done()
  }

  private smoke(e: Engine, dt: number, many: number) {
    const g = this.g, W = g.session.works, P = g.parts, root = e.r && g.session.rigs.root(e.r)
    const work = W.effort(e.k, e.steam ? 'steam_engine' : 'combustion_engine'); if (work < 0) return
    const load = Math.max(work * 0.8, root ? g.hearing.load(e.r) : 0), d = root && W.drives.get(root.id), rate = Math.abs(W.power.turn(e.k)), v: V3 = root ? root.v : NONE
    const beats = e.steam ? (d ? 1.1 + Math.abs(d.speed) * 0.4 : 1.4 + rate * 1.2) : (5 + load * 13) / Math.max(1, many * 0.7)
    if ((e.beat += dt * Math.min(16, beats)) < 1) return; e.beat %= 1
    const o = e.out[Math.floor(Math.random() * e.out.length)], p = e.r ? e.r.real(...o) : o, far = this.far(p); if (far > 60 && Math.random() < 0.4) return
    const l = this.lit(p), up = e.r ? spin(e.r.O, [0, 1, 0]) : [0, 1, 0], wide = far > 40 ? 1.5 : 1
    // Smoke keeps some of the speed of what it comes from, and is then left behind.
    P.drift = [v[0] * 0.55 + up[0], Math.max(-2, v[1] * 0.55), v[2] * 0.55 + up[2]]
    P.stay = e.steam ? 2.1 : 1.5; if (e.steam) { P.smoke(...p, 2, 0.16, 0.22 + Math.random() * 0.1, 0.6 * wide, l, 2.6 + load * 2.2); P.smoke(...p, 3, 0.2, 0.95, 0.5 * wide, l, 3 + load * 2.4) } else P.smoke(...p, 1, 0.06, 0.45 - load * 0.27, (0.26 + load * 0.2) * wide, l, 0.7 + load * 0.8)
    P.drift = null; P.stay = 1
  }

  private decks = new Map<number, number>()
  /** Steam along a catapult, and what both it and a cable sound like when they take hold. */
  private deck(d: Drive, r: Rig, dt: number) {
    const now = (d.flung > 0.9 ? 1 : 0) | (d.hook ? 2 : 0), was = this.decks.get(r.id) ?? 0, m = r.middle(), p = { x: m[0], y: m[1], z: m[2] }; if (now) this.decks.set(r.id, now); else this.decks.delete(r.id)
    if (now & 1 && !(was & 1)) sound.fx('hiss', p, 1.3); if (now & 2 && !(was & 2)) { sound.fx('twang', p, 1.2); sound.fx('clank', p, 0.8) }
    if (!(now & 1)) return; const P = this.g.parts, a = d.flungAt, l = this.lit(a); P.stay = 1.7; for (let n = dt * 40; n > 0; n--) { if (n < 1 && Math.random() > n) break; P.smoke(a[0] + (Math.random() - 0.5) * 0.6, a[1] + 0.15, a[2] + (Math.random() - 0.5) * 0.6, 1, 0.25, 0.95, 0.6, l, 1.3) } P.stay = 1
  }

  /** The flame behind a jet engine, and the hot haze it leaves. */
  private jet(j: Jet, r: Rig, far: number, dt: number) {
    const P = this.g.parts, a = spin(j.r.O, j.axis), p = j.r.real(...j.p), q = mad(p, a, -0.55), v = r.v, few = far > 70 ? 0.4 : 1, back = (n: number): V3 => [v[0] - a[0] * n, v[1] - a[1] * n, v[2] - a[2] * n]
    for (let n = dt * 46 * few * (0.4 + j.burn * 0.6); n > 0; n--) { if (n < 1 && Math.random() > n) break; const o = mad(q, a, -Math.random() * 0.5); P.drift = back(9 + j.burn * 9); P.stay = 0.32; P.emit(o[0], o[1], o[2], Math.random() < 0.35 ? [150, 190, 255] : [255, 196, 110], 1, 0.1, 0, (0.26 + j.burn * 0.2) * (0.7 + Math.random() * 0.5), 2.6, 0.4, 'flame') }
    if (Math.random() < dt * 9 * few) { const o = mad(q, a, -2.2 - Math.random() * 2); P.drift = back(4); P.stay = 1; P.smoke(o[0], o[1], o[2], 1, 0.2, 0.5, 0.42, this.lit(o), 0.6) }
    P.drift = null; P.stay = 1
  }
  /** What a rotor or a rocket blows about when it is close to the ground. */
  private gust(d: Drive, r: Rig, dt: number) {
    const P = this.g.parts, w = this.g.session.world, big = Math.max(1.5, ...d.props.filter((p) => p.kind === 'rotor').map((p) => p.R)), hard = Math.max(0, ...d.props.filter((p) => p.kind === 'rotor').map((p) => clamp((Math.abs(p.rate) - 5) / 5, 0, 1)), ...d.jets.filter((j) => j.up).map((j) => j.burn)); if (hard < 0.1) return
    const m = r.middle(), low = m[1] - (r.box[4] - r.box[1]) / 2; if (Math.random() > dt * 26 * hard) return
    const t = Math.random() * Math.PI * 2, R = big * (0.5 + Math.random() * 0.6), x = m[0] + Math.cos(t) * R, z = m[2] + Math.sin(t) * R, wet = waterAt(w, x, z, low, 2, 9), hit = wet > 0 ? null : floorAt(w, x, low + 1.5, z, 10), y = wet > 0 ? wet : hit ? hit[0] : -1; if (y < 0 || low - y > 8) return
    const near = 1 - clamp((low - y) / 8, 0, 1), l = this.lit([x, y + 0.5, z]); P.drift = [Math.cos(t) * (2.5 + 4 * near), 0.2, Math.sin(t) * (2.5 + 4 * near)]
    if (wet > 0) P.emit(x, y + 0.1, z, [215, 234, 250], 2, 0.3, 1.4, 0.09, l, 1, 'drop'); else if (grip(hit![1])[1] > 0.2) { const c = this.g.parts.tone(hit![1]); P.emit(x, y + 0.15, z, c.map((q) => 60 + q * 0.72), 1, 0.3, 0.7, 0.3 + near * 0.3, l, 0.6, 'smoke') } else P.smoke(x, y + 0.15, z, 1, 0.3, 0.7, 0.3, l, 0.4)
    P.drift = null
  }

  /** Dust, ruts and rubber. */
  private tread(d: Drive, r: Rig, w: Wheel, dt: number) {
    const g = this.g, up = spin(w.r.O, [0, 1, 0]); if (up[1] < 0.4) return
    const at = mad(w.r.real(...w.p), up, -w.drop), hit = floorAt(g.session.world, at[0], at[1] + 0.2, at[2], w.R + 0.55); if (!hit) return
    const f0 = norm(spin(r.O, d.fwd)), f = w.angle ? norm(mad(f0, cross(f0, up), Math.sin(w.angle))) : f0, side = norm(cross(f, [0, 1, 0])), v = add(r.v, cross(r.w, sub(at, r.P))), go = Math.abs(dot(v, f)), across = Math.abs(dot(v, side)), all = Math.hypot(v[0], v[2]); if (all < 0.8) return
    const soft = grip(hit[1])[1], slip = Math.max(w.slip * 1.6, clamp((across - 1.6) / 4, 0, 1), r.live.brake > 0.7 && go > 4 ? 0.75 : 0), half = (w.track ? 0.42 : 0.1 + w.R * 0.17), y = hit[0] + 0.012, a: V3 = [at[0] - side[0] * half, y, at[2] - side[2] * half], b: V3 = [at[0] + side[0] * half, y, at[2] + side[2] * half], id = 'w' + w.k
    if (soft > 0.3) this.strips.lay(id, RUT, a, b, (w.track ? 0.95 : 0.8) * clamp(soft + 0.45, 0.5, 1), 45, w.track ? 0.6 : 0.4); else if (slip > 0.22) this.strips.lay(id, RUBBER, a, b, clamp(slip, 0.3, 1), 30, 0.35)
    const wet = this.g.r.u.uRain.value > 0.4, chance = soft > 0.3 ? (wet ? 0.25 : 1) * clamp((go - 3) / 14, 0, 1) * (0.5 + soft) * 9 + slip * 14 : slip > 0.5 && all > 4 ? slip * 10 : 0; if (Math.random() > chance * dt) return
    const c = g.parts.tone(hit[1]), l = this.lit([at[0], hit[0] + 0.3, at[2]]); g.parts.drift = [v[0] * 0.35, 0, v[2] * 0.35]; const p: V3 = [at[0] - f[0] * w.R * 0.8, hit[0] + 0.12, at[2] - f[2] * w.R * 0.8]
    if (soft > 0.3) { if (!wet) g.parts.emit(...p, c.map((q) => 60 + q * 0.72), 1, 0.14, 1.1, 0.2 + Math.min(0.26, go * 0.012) + w.R * 0.06, l, 0.7, 'smoke'); if (Math.random() < 0.35 + slip * 0.5) g.parts.emit(...p, [], 1, 0.12, 2.2, 0.07, l, 1.4, 'chip', defOf(hit[1]).side) } else g.parts.smoke(...p, 1, 0.12, 0.75, 0.26, l * 0.95, 0.7)
    g.parts.drift = null
  }

  private cut(r: Rig, y: number): Cut {
    const c = this.cuts.get(r.id), Y = Math.floor(y); if (c && c.rev === r.rev && c.y === Y) return c
    const n = this.g.session.rigs.of(r), d = this.g.session.works.drives.get(r.id)!, o: Cut = { rev: r.rev, y: Y, front: -1e9, back: 1e9, bow: 0, half: 0, mid: 0 }, l: [number, number][] = []
    for (let i = 0; i < n.n; i++) { if (Math.abs(n.at[i * 3 + 1] - Y) > 1 || !defOf(n.st[i]).solid) continue; const q = sub(n.mid(i), r.pv), f = dot(q, d.fwd), s = dot(q, d.side); l.push([f, s]); o.front = Math.max(o.front, f + 0.5); o.back = Math.min(o.back, f - 0.5) }
    if (!l.length) { o.front = o.back = 0 } let lo = 1e9, hi = -1e9, bl = 1e9, bh = -1e9; for (const [f, s] of l) { if (f < o.back + 2.5) { lo = Math.min(lo, s - 0.5); hi = Math.max(hi, s + 0.5) } if (f > o.front - 2.5) { bl = Math.min(bl, s - 0.5); bh = Math.max(bh, s + 0.5) } }
    if (l.length) { o.half = (hi - lo) / 2; o.mid = (hi + lo) / 2; o.bow = (bh - bl) / 2 } this.cuts.set(r.id, o); return o
  }
  /** Foam off the bow and behind the stern, and spray once it is quick. */
  private wake(d: Drive, r: Rig, m: V3, dt: number) {
    const g = this.g, v = Math.hypot(r.v[0], r.v[2]), W = waterAt(g.session.world, m[0], m[2], m[1], 12, 30); if (W < 0) return
    for (const p of d.props) if (p.kind === 'paddle' && Math.abs(p.rate) > 0.6 && Math.random() < dt * 16) { const o = p.r.real(...p.p), n = spin(p.r.O, DIR6[g.session.world.get(...keyPos(p.k)) & 7] as V3), f = spin(r.O, d.fwd), q = mad(mad(o, n, 1 + Math.random()), f, -p.R * 0.75 * Math.sign(p.rate)); g.parts.emit(q[0], W + 0.1, q[2], [205, 228, 250], 3, 0.4, 2.6, 0.1, this.lit([q[0], W + 1, q[2]]), 1.4, 'drop') }
    if (v < 1.1) return
    const level = r.local(m[0], W, m[2])[1], c = this.cut(r, level), f = norm([r.v[0], 0, r.v[2]]), s: V3 = [-f[2], 0, f[0]], ahead = dot(f, spin(r.O, d.fwd)) >= 0 ? 1 : -1, y = W + 0.02
    const at = (a: number, b: number): V3 => { const q = add(r.pv, add(mad([0, 0, 0], d.fwd, a), mad([0, 0, 0], d.side, b))), o = r.real(q[0], level, q[2]); return [o[0], y, o[2]] }, front = ahead > 0 ? c.front : c.back, back = ahead > 0 ? c.back : c.front, big = clamp(v / 12, 0.15, 1), size = clamp(c.half / 3, 0.4, 1.3)
    const drift = (k: number): V3 => [s[0] * k, 0, s[2] * k], id = r.id + '', stern = at(back, c.mid), w0 = Math.max(0.35, c.half * 0.85)
    this.strips.lay('s' + id, FOAM, mad(stern, s, -w0), mad(stern, s, w0), 0.35 + big * 0.55, 5 + size * 6, 0.6, drift(-0.16 - size * 0.12), drift(0.16 + size * 0.12))
    const bow = at(front - ahead * Math.min(1.2, (c.front - c.back) * 0.12), 0), out = 0.35 + Math.min(1.6, v * 0.11), wide = 0.16 + size * 0.22
    for (const k of [-1, 1]) this.strips.lay((k < 0 ? 'l' : 'r') + id, FOAM, mad(bow, s, k * Math.max(0.3, c.bow)), mad(bow, s, k * (Math.max(0.3, c.bow) + wide)), 0.25 + big * 0.6, 4 + size * 3.5, 0.6, drift(k * out), drift(k * (out + 0.22)))
    if (v > 5 && Math.random() < dt * (v - 4) * 2.6) { const k = Math.random() < 0.5 ? -1 : 1, p = mad(bow, s, k * (Math.max(0.3, c.bow) + 0.1)), l = this.lit([p[0], y + 1, p[2]]); g.parts.drift = [r.v[0] * 0.55 + s[0] * k * v * 0.16, 0, r.v[2] * 0.55 + s[2] * k * v * 0.16]; g.parts.emit(...p, [215, 234, 250], 2, 0.2, Math.min(5, 1.4 + v * 0.16), 0.11, l, 0.8, 'drop'); if (v > 9) g.parts.smoke(...p, 1, 0.25, 0.95, 0.24, l, 1.2); g.parts.drift = null }
  }

  /** Thin white lines behind the tips of the wings, high up or in a hard turn. */
  private vapor(d: Drive, r: Rig, v: number) {
    let c = this.tips.get(r.id)
    if (!c || c.rev !== r.rev) { let a: V3 | null = null, b: V3 | null = null, lo = 1e9, hi = -1e9; for (const w of d.wings) { if (w.r !== r) continue; const q = dot(sub(w.p, r.pv), d.side); if (q < lo) { lo = q; a = w.p } if (q > hi) { hi = q; b = w.p } } if (!a || !b) return; this.tips.set(r.id, (c = { rev: r.rev, l: [mad(a, d.side, -0.5), mad(b, d.side, 0.5)] })) }
    const pull = Math.hypot(...r.w) * v, s = Math.max(clamp((pull - 9) / 12, 0, 1), clamp((r.P[1] - 150) / 50, 0, 1) * clamp((v - 20) / 12, 0, 1)) * 0.8; if (s < 0.05) return
    const up = spin(r.O, [0, 0.07, 0]); c.l.forEach((p, i) => { const q = r.real(...p); this.strips.lay('v' + r.id + i, VAPOR, sub(q, up), add(q, up), s, 3.2, 0.8, [0, -0.12, 0], [0, 0.12, 0]); const e = spin(r.O, [d.side[0] * 0.07, 0, d.side[2] * 0.07]); this.strips.lay('h' + r.id + i, VAPOR, sub(q, e), add(q, e), s, 3.2, 0.8) })
  }
  dispose() { this.strips.dispose(); this.disks.dispose() }
}
