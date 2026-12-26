import * as THREE from 'three'
import { defOf, SOLID } from '../content/blocks'
import { tileColor } from '../content/textures'
import { raycast } from '../engine/physics'
import { posKey } from '../engine/world'
import { add, clamp, len, mul, norm, qmul, about, type V3 } from '../motion/math'
import { topOf } from '../weapons/crater'
import { burstOf, dustAt, readNuke, YIELDS, type Nuke, type NukeKind } from '../weapons/nuke'
import { nukeLooks } from '../weapons/nukelook'
import { drop, FRONT } from '../weapons/nukes'
import { sound } from './audio'
import { upTo, type Gadgets } from './gadgets'
import type { Game } from './game'
import { hud, toast } from './hud.svelte'
import { CLOUD_FS, CLOUD_VS, WAVE_FS, WAVE_VS } from './nukefx'

const R = Math.random
interface Fall { id: number; key: string; n: Nuke; p: V3; v: V3; t: number; open: boolean; wet: boolean; armed: boolean; off: V3; gone: number }
interface Boom { p: V3; up: number; kind: NukeKind; t: number; reach: number; crater: number; dark: number; pulse: number; cloud: THREE.Mesh; wave: THREE.Mesh; here: boolean; seen: number; look: number }
interface Alarm { kind: NukeKind; p: V3; left: number; r: number; by: string; safe: boolean; k: number; id: number }
const smooth = (x: number, a: number, b: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
/** How long a cloud stands. */
const STAND = 104

/** What nuclear bombs look and sound like for this player: the fall, the warning, the flash, the cloud, the sky under it and the dust afterwards. */
export class NukeView {
  private falls = new Map<number, Fall>()
  private booms: Boom[] = []
  private alarms: Alarm[] = []
  private clock = 0; private ash = 0; private tickT = 0; private alarmT = 0; private hot = 0
  /** How much dust is where this player is, 0 to about 1, seen from outdoors. */
  dust = 0
  constructor(private g: Game) {}
  clear() { this.falls.clear(); for (const b of this.booms) this.drop(b); this.booms = []; this.alarms = []; hud.alarm = null; hud.glare = 0 }
  dispose() { this.clear() }
  private drop(b: Boom) { for (const m of [b.cloud, b.wave]) { m.removeFromParent(); m.geometry.dispose(); const a = m.material as THREE.RawShaderMaterial; (a.uniforms.uGround?.value as THREE.Texture | undefined)?.dispose(); a.dispose() } }
  /** Nuclear bombs in the air, for the map. */
  get flying() { return [...this.falls.values()] }
  get warned() { return this.alarms }

  act(m: any): boolean {
    if (m.t === 'fallout') return true
    if (m.t !== 'nuke') return false
    const g = this.g, b = g.p.body, P = (m.p ?? [m.x, m.y, m.z]) as V3, far = Math.hypot(P[0] - b.x, P[2] - b.z), kind = m.kind as NukeKind, name = YIELDS[kind]?.name ?? 'bomb'
    switch (m.do) {
      case 'fall': {
        const n = readNuke(m.key), had = this.falls.get(m.id); if (!n) return true
        const p = [...P] as V3, off: V3 = had ? [had.p[0] + had.off[0] - p[0], had.p[1] + had.off[1] - p[1], had.p[2] + had.off[2] - p[2]] : [0, 0, 0]
        this.falls.set(m.id, { id: m.id, key: m.key, n, p, v: [...m.v] as V3, t: m.at, open: had?.open ?? (n.chute && m.at > 1.2), wet: !!m.w, armed: !!m.a, off: len(off) < 15 ? off : [0, 0, 0], gone: 0 }); return true
      }
      case 'gone': this.falls.delete(m.id); this.alarms = this.alarms.filter((a) => a.id !== m.id); return true
      case 'shot': if (far < 900) toast(m.by ? `${m.by} shot down a ${name}` : `A ${name} was shot down`); return true
      case 'armed': if (far < 160) { toast(m.by && m.by !== g.session.me.name ? `${m.by} armed a ${name}` : `The ${name} is armed`); sound.fx('locked') } return true
      case 'safe': this.alarms = this.alarms.filter((a) => !a.k || a.k !== m.k); if (far < 160 || m.on) toast(m.by && m.by !== g.session.me.name ? `${m.by} made a ${name} safe` : `The ${name} is safe again`); return true
      case 'warn': this.alarms = this.alarms.filter((a) => !(m.id && a.id === m.id) && !(m.k && a.k === m.k)); this.alarms.push({ kind, p: [...P], left: m.s, r: m.r, by: m.by, safe: !!m.safe, k: m.k ?? 0, id: m.id ?? 0 }); return true
      case 'hot': if (g.time - this.hot > 3) { this.hot = g.time; toast(`The reactor is too hot: ${m.heat} of 100. Give it water, or stop it`) } sound.fx('alarm', { x: P[0], y: P[1], z: P[2] }, 1.2); return true
      case 'melt': if (far < 500) { toast('A reactor has melted down'); this.glow(P, 1) } return true
      case 'go': this.go(m); return true
    }
    return true
  }
  private glow(p: V3, n: number) { this.g.arms.flash(p, n, 0.8) }

  // ------------------------------------------------------------ going off
  private go(m: any) {
    const g = this.g, w = g.session.world, r = g.r, up = Math.max(0, +m.up || 0), kind = m.kind as NukeKind, p: V3 = [+m.x + 0.5, +m.y, +m.z + 0.5], reach = Math.max(40, +m.reach || 100), few = r.q.shadows === 0
    this.alarms = this.alarms.filter((a) => Math.hypot(a.p[0] - p[0], a.p[2] - p[2]) > reach)
    if (m.pulse) g.session.works.power.darken(p[0], p[2], m.pulse, m.dark)
    // The land as it was, so that dust can run along it.
    const G = 48, d = new Float32Array(G * G), at = (i: number) => ((i + 0.5) / G - 0.5) * reach * 2.5
    for (let z = 0; z < G; z++) for (let x = 0; x < G; x++) { const X = Math.floor(p[0] + at(x)), Z = Math.floor(p[2] + at(z)); d[z * G + x] = w.has(X, Z) ? topOf(w, X, Z, true).y + 1 - p[1] : 0 }
    const ground = new THREE.DataTexture(half(d), G, G, THREE.RedFormat, THREE.HalfFloatType); ground.minFilter = ground.magFilter = THREE.LinearFilter; ground.needsUpdate = true
    const under = w.has(Math.floor(p[0]), Math.floor(p[2])) ? defOf(w.get(Math.floor(p[0]), Math.floor(p[1]) - 2, Math.floor(p[2]))) : null, tc = under ? tileColor(under.side) : [130, 105, 80], soil = [0, 1, 2].map((i) => ((tc[i] * 0.55 + [140, 112, 88][i] * 0.45) / 255) ** 2.2)
    const a = R() * 6.283, tall = Math.min(230, reach * (kind === 'n' ? 0.85 : 1.12)), wide = reach * (kind === 'n' ? 0.4 : 0.56)
    const mat = r.raw(CLOUD_VS, CLOUD_FS, { side: THREE.DoubleSide }, {
      uAge: { value: 0 }, uTall: { value: tall }, uWide: { value: wide }, uFire: { value: Math.max(12, reach * (kind === 'n' ? 0.17 : 0.24)) }, uReach: { value: reach }, uUp: { value: Math.max(up, 2) }, uDirt: { value: m.crater > 3 ? 1 : 0 }, uFront: { value: FRONT }, uWind: { value: new THREE.Vector2(Math.cos(a), Math.sin(a)) }, uGround: { value: ground }, uBase: { value: p[1] }, uSoil: { value: new THREE.Vector3(...soil) },
    })
    const cloud = new THREE.Mesh(lumps(few ? 260 : r.q.shadows > 1 ? 900 : 620, few ? 1 : 2), mat); cloud.position.set(...p); cloud.frustumCulled = false; cloud.userData.noShadow = true; cloud.renderOrder = 4
    const dome = new THREE.SphereGeometry(1, 48, 20, 0, Math.PI * 2, 0, Math.PI * 0.62), wave = new THREE.Mesh(dome, r.raw(WAVE_VS, WAVE_FS, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }, { uSize: { value: 1 }, uPower: { value: 1 } })); wave.position.set(p[0], p[1] + up, p[2]); wave.frustumCulled = false; wave.renderOrder = 13
    r.root.add(cloud, wave); this.booms.push({ p: [p[0], p[1] + up, p[2]], up, kind, t: 0, reach, crater: +m.crater || 0, dark: +m.dark || 0, pulse: +m.pulse || 0, cloud, wave, here: false, seen: 1, look: 0 })
    if (this.booms.length > 3) this.drop(this.booms.shift()!)
    g.session.loose.push(p[0], p[1] + 1, p[2], 14)
    if (m.pulse && Math.hypot(p[0] - g.p.body.x, p[2] - g.p.body.z) < m.pulse) setTimeout(() => toast('The blast in the air has knocked out everything electric nearby'), 5200)
  }
  /** Lets the light of what has just gone off fall on the land, and colors the sky. Called once the time of day is set. */
  sky() {
    const g = this.g, U = g.r.u, eye = g.r.camera.position; let glare = 0
    for (const b of this.booms) {
      const c: V3 = [b.p[0], b.p[1] + b.reach * 0.25 * smooth(b.t, 0, 4), b.p[2]], to: V3 = [c[0] - eye.x, c[1] - eye.y, c[2] - eye.z], d = len(to), near = 1 - smooth(d, b.reach * 2.5, b.reach * 9), out = 1 - g.r.deep * 0.97, k = Math.max(Math.exp(-b.t * 5), 0.85 * Math.exp(-b.t / 2.6)) * near
      if (k > 0.012) {
        const warm = smooth(b.t, 0.2, 2.5), C = new THREE.Vector3(1, 0.96 - warm * 0.34, 0.9 - warm * 0.62)
        U.uZenith.value.addScaledVector(C, k * 0.9); U.uHorizon.value.addScaledVector(C, k * 1.3); U.uAmb.value.addScaledVector(C, k * 0.9 * out)
        // While it is brighter than the sun, shadows fall away from it.
        if (k > 0.1) { const n = norm(to); n[1] = Math.max(0.06, n[1]); const q = norm(n); U.uSunDir.value.set(...q); U.uSunCol.value.lerp(C.clone().multiplyScalar(3.4 * k * out), smooth(k, 0.1, 0.25)) }
        const f = g.p.forward(), cos = (f.x * to[0] + f.y * to[1] + f.z * to[2]) / (d || 1); glare = Math.max(glare, Math.max(Math.exp(-b.t * 2.2), 0.4 * Math.exp(-b.t / 1.8)) * near * out * b.seen * (0.45 + 0.55 * smooth(cos, -0.4, 0.75)))
      }
      // Dust in the air makes everything orange for a while.
      const dusty = smooth(b.t, 2, 14) * (1 - smooth(b.t, 62, STAND)) * (1 - smooth(d, b.reach * 1.2, b.reach * 5)); if (dusty < 0.01) continue; const day = 0.12 + 0.88 * (1 - U.uNight.value), V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).multiplyScalar(day)
      U.uZenith.value.lerp(V(0.3, 0.17, 0.1), dusty * 0.78); U.uHorizon.value.lerp(V(0.68, 0.33, 0.13), dusty * 0.8); U.uAmb.value.lerp(V(0.42, 0.29, 0.2), dusty * 0.6 * out); U.uSunCol.value.multiply(new THREE.Vector3(1 - dusty * 0.35, 1 - dusty * 0.62, 1 - dusty * 0.78))
    }
    if (this.dust > 0.05) { const k = Math.min(0.45, this.dust * 0.5); const day = 0.12 + 0.88 * (1 - U.uNight.value); U.uHorizon.value.lerp(new THREE.Vector3(0.36, 0.37, 0.3).multiplyScalar(day), k); U.uZenith.value.lerp(new THREE.Vector3(0.22, 0.24, 0.23).multiplyScalar(day), k) }
    // Nobody who asked for calm pictures gets a white screen.
    glare = Math.min(g.settings.reducedMotion ? 0.3 : 1, glare * 1.25); if (glare < 0.004) glare = 0; if (glare !== hud.glare) hud.glare = Math.round(glare * 250) / 250
  }

  update(dt: number) {
    const g = this.g, S = g.session, w = S.world, eye = g.r.camera.position, P = g.parts, b = g.p.body; this.clock += dt
    // ---- falling
    for (const [id, f] of this.falls) {
      if ((f.gone += dt) > 4) { this.falls.delete(id); continue }
      const q: V3 = [Math.floor(f.p[0]), Math.floor(f.p[1]), Math.floor(f.p[2])]; if (!SOLID[w.get(...q)]) { drop(f, dt); f.p = add(f.p, mul(f.v, dt)) } f.off = mul(f.off, Math.exp(-dt * 6))
      if (f.v[1] < -15) sound.hum('nf' + id, 'wind', f.p, 260 - f.v[1] * 9, 0.9, 260)
    }
    // ---- clouds
    for (const e of [...this.booms]) {
      const was = e.t; e.t += dt; const M = e.cloud.material as THREE.RawShaderMaterial, W = e.wave.material as THREE.RawShaderMaterial, size = e.t * FRONT; M.uniforms.uAge.value = e.t; W.uniforms.uSize.value = Math.max(1, size); W.uniforms.uPower.value = 1.5 * (1 - smooth(size, e.reach * 0.8, e.reach * 2.2)); e.wave.visible = size < e.reach * 2.2
      if ((e.look -= dt) <= 0 && e.t < 4) { e.look = 0.25; const d: V3 = [e.p[0] - eye.x, e.p[1] + e.reach * 0.2 - eye.y, e.p[2] - eye.z], l = len(d) || 1; e.seen = raycast(w, eye.x, eye.y, eye.z, d[0] / l, d[1] / l, d[2] / l, Math.min(l - 1, 160), (s) => !SOLID[s]) ? 0.4 : 1 }
      const d = Math.hypot(e.p[0] - eye.x, e.p[1] - eye.y, e.p[2] - eye.z)
      if (!e.here && size >= d) {
        // The wave is here, and the sound with it.
        e.here = true; const k = clamp(1.15 - d / (e.reach * 6), 0.12, 1); sound.fx('nuke', undefined, k); g.shake = Math.max(g.shake, 3.6 * clamp(1.1 - d / (e.reach * 3), 0.08, 1))
        const a = norm([eye.x - e.p[0], 0, eye.z - e.p[2]]), D = P.drift; if (d < e.reach * 2) { P.drift = [a[0] * 26, 2, a[2] * 26]; for (let i = 0; i < 70; i++) P.smoke(eye.x + (R() - 0.5) * 26 - a[0] * 12, eye.y - 1 + R() * 6, eye.z + (R() - 0.5) * 26 - a[2] * 12, 1, 0.5, 0.5 + R() * 0.2, 0.9, Math.max(0.3, g.lightAt(eye.x, eye.y, eye.z)[0]), 0.4); P.drift = D }
      }
      if (e.here && e.t - d / FRONT < 9) { const k = (1 - (e.t - d / FRONT) / 9) * clamp(1 - d / (e.reach * 5), 0, 1); g.shake = Math.max(g.shake, k * 0.7); sound.hum('nr', 'loose', null, 36, k * 0.9) }
      // Burning bits rain down around it.
      if (e.t < 7 && d < g.r.q.viewDistance * 1.3) for (let n = e.reach * 0.35 * dt * 8 * (1 - e.t / 7); n > 0 && (n > 1 || R() < n); n--) { const a = R() * 6.283, r = Math.sqrt(R()) * e.reach * 0.6; P.stay = 3; P.emit(e.p[0] + Math.cos(a) * r, e.p[1] + 8 + R() * e.reach * 0.5, e.p[2] + Math.sin(a) * r, [255, 170, 70], 1, 1, 4, 0.7, 3, 6, 'spark'); P.stay = 1 }
      if (was < STAND && e.t >= STAND) { this.drop(e); this.booms.splice(this.booms.indexOf(e), 1) }
    }
    // ---- dust that comes down
    this.dust = S.dust.length ? dustAt(S.dust, b.x, b.z) : 0
    if (this.dust > 0.04 || this.booms.some((e) => e.t > 12 && e.crater > 3 && Math.hypot(e.p[0] - eye.x, e.p[2] - eye.z) < e.reach * 1.6)) {
      const k = Math.max(this.dust, 0.35); this.ash += dt * 60 * k; const lit = Math.max(0.25, g.lightAt(eye.x, eye.y + 0.5, eye.z)[0])
      for (; this.ash > 1; this.ash--) { const x = eye.x + (R() - 0.5) * 34, z = eye.z + (R() - 0.5) * 34, y = eye.y + 3 + R() * 12, v = 120 + R() * 90; if (topOf(w, Math.floor(x), Math.floor(z)).y < y) P.emit(x, y, z, [v, v * 0.98, v * 0.93], 1, 0.2, -0.6, 0.07 + R() * 0.05, lit, 0.7, 'ash') }
    }
    this.geiger(dt); this.warn(dt); if ((this.slungT -= dt) <= 0) { this.slungT = 0.4; this.slung() }
  }
  private slungT = 0
  /** Where the bomb under this vehicle would go off if it were let go now. The map shows it. */
  aim: { x: number; z: number; n: Nuke } | null = null
  /** What hangs under the vehicle this player sits in, and whether it could get away in time. */
  private slung() {
    const g = this.g, S = g.session, r = g.pilot.busy ? g.pilot.rig : null; let k = 0, n = 0, armed = false; this.aim = null
    if (r) for (const q of S.rigs.family(r)) { const c = S.rigs.of(q); for (const i of c.list('hardpoint')) { const e = posKey(...c.pos(i)), m = S.meta.get(e); if (!m?.items?.some((x) => readNuke(x?.[0]))) continue; n++; if (!k || (m.cfg?.armed && !armed)) { k = e; armed = !!m.cfg?.armed } } }
    const key = k && S.meta.get(k)?.items?.find((x) => readNuke(x?.[0]))?.[0], d = readNuke(key || ''); if (!r || !k || !key || !d) { if (hud.slung) hud.slung = null; return }
    const p = [...r.middle()] as V3, f = { v: [...r.v] as V3, t: 0, open: false, wet: false, n: d }, up = d.mode === 'a' ? d.at : 0, w = S.world; let t = 0, y = topOf(w, Math.floor(p[0]), Math.floor(p[2]), true).y
    for (; t < 90; t += 0.1) { drop(f, 0.1); for (let i = 0; i < 3; i++) p[i] += f.v[i] * 0.1; if (Math.round(t * 10) % 10 === 0 && w.has(Math.floor(p[0]), Math.floor(p[2]))) y = topOf(w, Math.floor(p[0]), Math.floor(p[2]), true).y; if (p[1] <= y + 1 + up) break }
    const wait = t + (d.mode === 't' ? d.at : 0), m = r.middle(), far = Math.hypot(m[0] + r.v[0] * wait - p[0], m[2] + r.v[2] * wait - p[2], m[1] + r.v[1] * Math.min(wait, 6) - y - up); if (len(r.v) > 4) this.aim = { x: p[0], z: p[2], n: d }
    hud.slung = { k, id: key, armed, n, t: Math.round(wait), far: Math.round(far), reach: Math.round(burstOf(d).reach) }
  }
  /** Clicks of a Geiger counter in either hand: for dust, for ore in the rock nearby, and for reactors. */
  private near = 0
  private geiger(dt: number) {
    const g = this.g, I = g.inv, on = I.held?.id === 'geiger_counter' || I.slots[40]?.id === 'geiger_counter'; if (!on) { this.near = 0; if (hud.rays >= 0) hud.rays = -1; return }
    if ((this.tickT -= dt) <= 0) {
      this.tickT = 0.6; const S = g.session, w = S.world, b = g.p.body, X = Math.floor(b.x), Y = Math.floor(b.y + 1), Z = Math.floor(b.z); let n = 0
      for (let y = Math.max(1, Y - 18); y <= Y + 18; y++) for (let z = Z - 18; z <= Z + 18; z++) for (let x = X - 18; x <= X + 18; x++) { const s = w.get(x, y, z); if (!s) continue; const h = RAYS(s); if (h) n += h / Math.max(3, (x - X) ** 2 + (y - Y) ** 2 + (z - Z) ** 2) }
      this.near = Math.min(1, n)
    }
    const k = Math.min(1, Math.max(this.near, g.survive.exposed)); hud.rays = Math.round(k * 100); if (R() < dt * (0.35 + 26 * k ** 0.9)) sound.fx('geiger', undefined, 0.5 + k * 0.4)
  }
  /** Sirens, and how long is left. */
  private warn(dt: number) {
    if (!this.alarms.length) { if (hud.alarm) hud.alarm = null; return }
    const g = this.g, b = g.p.body; for (const a of this.alarms) a.left -= dt; this.alarms = this.alarms.filter((a) => a.left > -3)
    const far = (a: Alarm) => Math.hypot(a.p[0] - b.x, a.p[2] - b.z), l = [...this.alarms].sort((x, y) => far(x) / x.r - far(y) / y.r || x.left - y.left), a = l[0]; if (!a) return
    const d = far(a), inside = d < a.r; if (d < a.r * 1.8) sound.hum('nw', 'siren', null, 520, inside ? 0.42 : 0.2)
    if ((this.alarmT -= dt) <= 0) { this.alarmT = a.left < 6 ? 0.5 : 1; if (a.left > 0 && inside) sound.fx('alarm', undefined, 0.5) }
    hud.alarm = { name: YIELDS[a.kind].name, left: Math.max(0, Math.ceil(a.left)), far: Math.round(d), angle: (Math.atan2(a.p[0] - b.x, -(a.p[2] - b.z)) * 180) / Math.PI, inside, by: a.by, safe: a.safe, lies: !!a.k }
  }

  /** Draws what falls. */
  draw(G: Gadgets) {
    for (const f of this.falls.values()) {
      const p = add(f.p, f.off), lit = this.g.lightAt(...p), dir: V3 = f.open || f.wet ? [Math.sin(this.clock * 1.3) * 0.08, -1, Math.cos(this.clock * 1.1) * 0.08] : len(f.v) > 1 ? norm(f.v) : [0, -1, 0]
      G.show('nuke:' + f.n.kind, p, qmul(upTo(norm(dir)), about([0, 1, 0], f.t * 0.4)), lit); if (f.open) { const k = clamp((f.t - 1.1) / 1.2, 0.2, 1), h = nukeLooks(f.n.kind).long / 32; G.show('canopy', [p[0], p[1] + h * 0.9, p[2]], about([0, 1, 0], 0.4), lit, 1.7 * k, 1.6 * (0.6 + 0.4 * k), 1.7 * k) }
      if (f.armed && Math.sin(this.clock * 12) > 0) G.show('spark', [p[0], p[1] + 0.2, p[2] + nukeLooks(f.n.kind).r / 16 + 0.08], [0, 0, 0, 1], [1, 1], 0.9)
    }
  }
}
/** How strongly a block sends out rays, from 0. */
const hotOf = new Map<number, number>()
function RAYS(s: number): number { const id = s >> 6; let n = hotOf.get(id); if (n === undefined) { const k = defOf(s).key; hotOf.set(id, (n = k.endsWith('uranium_ore') ? 9 : k === 'reactor' ? 14 : k === 'nuke' ? 3 : k === 'centrifuge' ? 1.5 : 0)) } return n }
/** Numbers in the short form that graphics cards can blend. */
function half(d: Float32Array): Uint16Array { return Uint16Array.from(d, (v) => THREE.DataUtils.toHalfFloat(v)) }
/** Lumps for one cloud: a rough ball many times over, each with its own numbers. */
function lumps(n: number, detail: number): THREE.InstancedBufferGeometry {
  const ball = new THREE.IcosahedronGeometry(1, detail), g = new THREE.InstancedBufferGeometry(), seed = new Float32Array(n * 4), kind = new Float32Array(n); g.setAttribute('position', ball.getAttribute('position')); ball.dispose()
  const parts: [number, number][] = [[5, 7], [0, 0.48], [1, 0.17], [2, 0.17], [3, 0.11], [4, 0.07]]; let i = 0
  for (const [k, share] of parts) for (let c = share > 1 ? share : Math.round(n * share); c > 0 && i < n; c--, i++) { kind[i] = k; for (let j = 0; j < 4; j++) seed[i * 4 + j] = R() }
  g.instanceCount = i; g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4)); g.setAttribute('kind', new THREE.InstancedBufferAttribute(kind, 1)); return g
}
