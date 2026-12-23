import * as THREE from 'three'
import { cleanAvatar, PART, SLOTS_A, type ABox, type Avatar, type Limb } from '../../content/avatar'

export const PX = 3.6 / 32
const BASE: Record<Limb, ABox> = {
  head: [-4.5, 0, -4.5, 4.5, 9, 4.5, 'skin'], torso: [-4.5, 0, -2.5, 4.5, 11, 2.5, 'skin'],
  armU: [-2, -5, -2, 2, 0.9, 2, 'skin'], armL: [-1.9, -5, -1.9, 1.9, 0, 1.9, 'skin'],
  legU: [-2.2, -5.6, -2.2, 2.2, 0, 2.2, 'skin'], legL: [-2.2, -5.5, -2.2, 2.2, 0, 2.2, 'skin'],
}
/** Armour worn over clothes: [bone, boxes], thicker than any shirt. `a` is the main colour, `b` the trim. */
const WORN: Partial<Record<Limb, ABox[]>>[] = [
  { head: [[-5.3, 6.5, -5.3, 5.3, 10, 5.3, 'a'], [-5.3, 0.8, -5.3, 5.3, 6.6, -3, 'a'], [-5.35, 1.6, -3.2, -4.4, 6.6, 2.2, 'a'], [4.4, 1.6, -3.2, 5.35, 6.6, 2.2, 'a'], [-5.5, 6.2, -5.5, 5.5, 7.5, 5.6, 'b'], [-0.7, 3.2, 4.4, 0.7, 7, 5.5, 'b']] },
  { torso: [[-5.2, 2.2, -3.5, 5.2, 11.3, 3.7, 'a'], [-5.35, 2, -3.65, 5.35, 3.3, 3.85, 'b'], [-0.6, 3, 3.5, 0.6, 11, 4, 'b']], armU: [[-2.8, -2.8, -2.8, 2.8, 1.5, 2.8, 'a'], [-2.95, -3, -2.95, 2.95, -2.1, 2.95, 'b']] },
  { torso: [[-5, -0.4, -3.2, 5, 2.1, 3.4, 'b']], legU: [[-2.75, -5.6, -2.75, 2.75, 0.4, 2.75, 'a']], legL: [[-2.7, -1.4, -2.7, 2.7, 0.2, 2.85, 'b']] },
  { legL: [[-2.85, -5.6, -2.85, 2.85, -2.2, 2.85, 'a'], [-2.85, -5.6, 2.5, 2.85, -3.6, 4, 'a'], [-2.95, -2.9, -2.95, 2.95, -2, 2.95, 'b']] },
]
const METAL: Record<string, [string, string]> = { leather: ['#8a5a36', '#5f3a21'], copper: ['#cc7a4e', '#8f4c2c'], iron: ['#cfd5dc', '#98a1ab'], gold: ['#f2cd4c', '#c4932a'], diamond: ['#63dcd6', '#2f9ba3'], emberite: ['#4a3b3f', '!#ff7a2e'] }

const FACE_INK: Record<string, string> = { '#': '#2a2024', w: '#ffffff', m: '#c9484f', b: '#f08a86', g: '!#58f0c8', s: '#1d2028', r: '!#ff4a3c', k: '#b9805a' }

/** Builds one mesh from coloured boxes, in blocks. */
export function boxGeometry(bs: { b: ABox; c: [string, string]; skin?: string }[]): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], t = new THREE.Color()
  for (const { b, c, skin } of bs) {
    let k = b[6]
    if (k === 'c1') k = c[0]; else if (k === 'c2') k = c[1]; else if (k === 'skin') k = skin ?? '#fff'
    const glow = k[0] === '!'
    t.set(glow ? k.slice(1) : k)
    const rgb = glow ? [t.r + 2, t.g + 2, t.b + 2] : [t.r, t.g, t.b]
    const [x0, y0, z0, x1, y1, z1] = b.slice(0, 6).map((v) => (v as number) * PX)
    const f = (n: number[], ...p: number[][]) => { for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...p[i]); nor.push(...n); col.push(...rgb) } }
    f([1, 0, 0], [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]); f([-1, 0, 0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0])
    f([0, 1, 0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]); f([0, -1, 0], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1])
    f([0, 0, 1], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]); f([0, 0, -1], [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0])
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  return g
}
function limb(a: Avatar, l: Limb, gear: string[] = []) {
  const out: { b: ABox; c: [string, string]; skin: string }[] = []
  let base = 'skin', bc: [string, string] = ['#fff', '#fff']
  for (const s of SLOTS_A) {
    const p = PART.get(a.parts[s]!), c = a.colors[s]!
    if (!p || (s === 'hat' && gear[0])) continue
    if (p.tint?.[l]) { base = p.tint[l]!; bc = c }
    // Hats squash hair that would poke through.
    const hat = s === 'hair' && (!!gear[0] || (a.parts.hat !== 'hat_none' && !['hat_ears', 'hat_halo', 'hat_phones', 'hat_flower', 'hat_horns'].includes(a.parts.hat!)))
    let j = 0
    // Every garment sits a hair further out than the one below, so that no two surfaces ever share a plane.
    const lift = (b: ABox): ABox => { const e = SLOTS_A.indexOf(s) * 0.05 + j++ * 0.012; return [b[0] - e, b[1] - e * 0.4, b[2] - e, b[3] + e, b[4] + e * 0.4, b[5] + e, b[6]] }
    for (const b of p.boxes?.[l] ?? []) { if (hat && b[1] >= 8.8) continue; out.push({ b: lift(hat ? ([b[0], b[1], b[2], b[3], Math.min(b[4], 9.1), b[5], b[6]] as ABox) : b), c, skin: a.skin }) }
    if (l === 'head' && p.face) p.face.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== '.') out.push({ b: [x - 4.5, 8 - y, 4.45, x - 3.5, 9 - y, 4.56, FACE_INK[ch] ?? '#000'], c, skin: a.skin }) }))
  }
  for (let i = 0; i < 4; i++) { const m = METAL[(gear[i] ?? '').split('_')[0]]; if (m) for (const b of WORN[i][l] ?? []) out.push({ b: [...b.slice(0, 6), b[6] === 'a' ? m[0] : m[1]] as ABox, c: m, skin: a.skin }) }
  const b = [...BASE[l]] as ABox; b[6] = base
  out.unshift({ b, c: bc, skin: a.skin })
  return boxGeometry(out)
}

import { EMOTES_LIST } from '../../content/emotes'
export const EMOTES = EMOTES_LIST
export type Emote = (typeof EMOTES)[number]
/** What a figure is doing. `guard`: 1 other hand, 2 main hand. `use`: 1 at the mouth, 2 with both hands. */
export interface Pose { speed: number; pitch?: number; crouch?: boolean; fly?: boolean; ground?: boolean; holding?: boolean; swim?: boolean; lie?: boolean; sit?: boolean; astride?: boolean; turn?: number; glide?: boolean; guard?: 0 | 1 | 2; use?: 0 | 1 | 2; dead?: boolean }
let wings: THREE.BufferGeometry | null = null
/** A cloth wing on a light frame, held above the shoulders. */
function gliderGeometry() {
  if (wings) return wings
  const b: ABox[] = [[-0.5, -4, -9.7, 0.5, 18, -8.9, '#8a6238'], [-17.5, 9.4, -9.9, 17.5, 10.3, -9.1, '#8a6238']]
  for (let i = 0; i < 5; i++) for (const m of [1, -1]) { const x0 = i * 3.5 * m, x1 = (i + 1) * 3.5 * m, z = -9 + i * 0.7; b.push([Math.min(x0, x1), -3 + i * 2.2, z - 0.4, Math.max(x0, x1), 17.5 - i * 1.3, z, i % 2 ? '#f0e6d2' : '#c9423a']) }
  for (const m of [-1, 1]) b.push([m * 6 - 0.35, 11, -9, m * 6 + 0.35, 11.7, -1.6, '#6d4b2a'])
  return (wings = boxGeometry(b.map((q) => ({ b: q, c: ['#fff', '#fff'] as [string, string] }))))
}

/** A posed, animated player model. Its front faces +z at rotation 0. */
export class Figure {
  root = new THREE.Group()
  private body = new THREE.Group()
  private torso = new THREE.Group()
  head = new THREE.Group()
  hand = new THREE.Group()
  /** The other hand. */
  hand2 = new THREE.Group()
  private wing: THREE.Mesh | null = null
  private pose = { swim: 0, lie: 0, sit: 0, glide: 0, guard: 0, use: 0, dead: 0 }
  private arms: [THREE.Group, THREE.Group][] = []
  private legs: [THREE.Group, THREE.Group][] = []
  private meshes: [THREE.Mesh, Limb][] = []
  private phase = 0
  private move = 0
  private swingT = 1
  private emote: Emote | null = null
  private emoteT = 0
  private crouch = 0
  private t = Math.random() * 10
  private key = ''
  constructor(public material: THREE.Material, avatar: Avatar) {
    const at = (p: THREE.Object3D, x: number, y: number, z = 0) => { const g = new THREE.Group(); g.position.set(x * PX, y * PX, z * PX); p.add(g); return g }
    const mesh = (p: THREE.Object3D, l: Limb) => { const m = new THREE.Mesh(new THREE.BufferGeometry(), material); m.frustumCulled = false; p.add(m); this.meshes.push([m, l]) }
    this.root.add(this.body); this.body.position.y = 11 * PX; this.body.add(this.torso)
    mesh(this.torso, 'torso')
    this.head.position.y = 11 * PX; this.torso.add(this.head); mesh(this.head, 'head')
    for (const s of [-1, 1]) {
      const u = at(this.torso, 6.6 * s, 10), l = at(u, 0, -5); mesh(u, 'armU'); mesh(l, 'armL'); this.arms.push([u, l])
      const hu = at(this.body, 2.3 * s, 0), hl = at(hu, 0, -5.5); mesh(hu, 'legU'); mesh(hl, 'legL'); this.legs.push([hu, hl])
    }
    this.hand.position.set(0, -5.4 * PX, 1 * PX); this.arms[0][1].add(this.hand); this.hand2.position.set(0, -5.4 * PX, 1 * PX); this.arms[1][1].add(this.hand2)
    this.dress(avatar)
  }
  /** Loose copies of the parts, for the first-person view. */
  limbs() { return { arm: this.arms[0][0] } }
  /** `gear` is what is worn: helmet, chest, legs, boots. */
  dress(raw: Avatar, gear: string[] = []) {
    const a = cleanAvatar(raw), k = JSON.stringify(a) + gear.slice(0, 4).join()
    if (k === this.key) return
    this.key = k
    const cache = new Map<Limb, THREE.BufferGeometry>()
    for (const [m, l] of this.meshes) { m.geometry.dispose(); if (!cache.has(l)) cache.set(l, limb(a, l, gear)); m.geometry = cache.get(l)! }
  }
  swing() { this.swingT = 0; this.emote = null }
  play(e: string) { this.emote = EMOTES.includes(e as Emote) ? (e as Emote) : null; this.emoteT = 0 }

  /** `speed` is in metres per second. */
  update(dt: number, o: Pose) {
    this.t += dt
    const v = o.speed * 2, run = Math.min(1, v / 9), damp = (a: number, b: number, k = 12) => a + (b - a) * Math.min(1, dt * k), Q = this.pose
    this.move = damp(this.move, o.fly || o.sit || o.lie || o.glide ? 0 : run); this.crouch = damp(this.crouch, o.crouch ? 1 : 0)
    Q.swim = damp(Q.swim, o.swim ? 1 : 0, 9); Q.lie = damp(Q.lie, o.lie ? 1 : 0, 8); Q.sit = damp(Q.sit, o.sit ? 1 : 0, 12); Q.glide = damp(Q.glide, o.glide ? 1 : 0, 8); Q.guard = damp(Q.guard, o.guard ? 1 : 0, 16); Q.use = damp(Q.use, o.use ? 1 : 0, 12); Q.dead = o.dead ? Math.min(1, Q.dead + dt * 2.4) : 0
    this.phase += dt * (3.4 + v * 0.72) * (this.move > 0.03 ? 1 : 0)
    if (o.speed > 0.5) this.emote = null
    const s = Math.sin(this.phase), c = Math.cos(this.phase), M = this.move * (1 - Q.swim), C = this.crouch, br = Math.sin(this.t * 1.8) * 0.02
    const [[ru, rl], [lu, ll]] = this.arms, [[rh, rk], [lh, lk]] = this.legs
    const set = (g: THREE.Object3D, x: number, y = 0, z = 0) => g.rotation.set(x, y, z)
    set(this.torso, M * 0.08 + C * 0.35 + (o.fly ? run * 0.5 : 0), 0, 0); set(this.head, -(o.pitch ?? 0) - this.torso.rotation.x, o.turn ?? 0)
    set(ru, s * 0.85 * M + br, 0, -0.06 - br); set(lu, -s * 0.85 * M + br, 0, 0.06 + br)
    set(rl, -0.35 * M - 0.08); set(ll, -0.35 * M - 0.08)
    set(rh, -s * 0.9 * M - C * 0.55); set(lh, s * 0.9 * M - C * 0.55)
    set(rk, Math.max(0, c) * 1.1 * M + C * 0.75); set(lk, Math.max(0, -c) * 1.1 * M + C * 0.75)
    this.body.position.set(0, (11 - C * 1.3 + Math.abs(c) * 0.6 * M) * PX, 0)
    this.body.rotation.set(0, 0, 0)
    if (o.fly) { set(rh, 0.25 + run * 0.35); set(lh, 0.12 + run * 0.35); set(rk, 0.4); set(lk, 0.5); set(ru, 0.3, 0, -0.35 + br * 3); set(lu, 0.3, 0, 0.35 - br * 3); this.body.position.y += Math.sin(this.t * 2.2) * 0.05 }
    else if (o.ground === false && !o.swim && !o.lie && !o.sit && !o.glide) { set(rh, -0.7); set(rk, 0.9); set(lh, 0.2); set(lk, 0.5); set(ru, -0.4, 0, -0.5); set(lu, -0.4, 0, 0.5) }
    if (o.holding && !this.emote) { ru.rotation.x = ru.rotation.x * 0.5 - 0.35; rl.rotation.x -= 0.25 }
    const mix = (g: THREE.Object3D, k: number, x: number, y = 0, z = 0) => { const r = g.rotation; r.set(r.x + (x - r.x) * k, r.y + (y - r.y) * k, r.z + (z - r.z) * k) }
    if (Q.swim > 0.01) { // a crawl, stretched out on the water
      const k = Q.swim, w = this.t * (2.6 + o.speed * 0.9), y = this.body.position
      this.body.rotation.x = k * (1.42 - (o.pitch ?? 0) * 0.9); y.y += (5.5 * PX - y.y) * k
      mix(ru, k, -2.7 + Math.sin(w) * 1.25, 0, -0.18); mix(lu, k, -2.7 - Math.sin(w) * 1.25, 0, 0.18); mix(rl, k, -0.25); mix(ll, k, -0.25)
      mix(rh, k, Math.sin(w * 2.2) * 0.32); mix(lh, k, -Math.sin(w * 2.2) * 0.32); mix(rk, k, 0.22); mix(lk, k, 0.22); mix(this.head, k, -1.05)
    }
    if (Q.glide > 0.01) { const k = Q.glide; this.body.rotation.x = k * (0.95 - (o.pitch ?? 0) * 0.5); mix(ru, k, -2.75, 0, -0.42); mix(lu, k, -2.75, 0, 0.42); mix(rh, k, 0.3 + Math.sin(this.t * 2) * 0.08); mix(lh, k, 0.42 - Math.sin(this.t * 2) * 0.08); mix(this.head, k, -0.7) }
    if (Q.sit > 0.01) {
      const k = Q.sit, y = this.body.position, A = o.astride; y.y += (2.3 * PX - y.y) * k
      // On a horse the legs hang down its sides, in a raft they are stretched out.
      mix(rh, k, A ? -0.95 : -1.5, 0, A ? -0.62 : -0.16); mix(lh, k, A ? -0.95 : -1.5, 0, A ? 0.62 : 0.16); mix(rk, k, A ? 1 : 0.35); mix(lk, k, A ? 1 : 0.35); mix(ru, k, -0.75 + Math.sin(this.t * 3) * 0.2 * run, 0, 0.1); mix(lu, k, -0.75 + Math.sin(this.t * 3) * 0.2 * run, 0, -0.1) }
    if (Q.lie > 0.01) { const k = Q.lie, y = this.body.position; this.body.rotation.x = -k * Math.PI / 2; y.y += (2.6 * PX - y.y) * k; y.z = 1.05 * k; mix(ru, k, -0.12, 0, -0.12); mix(lu, k, -0.12, 0, 0.12); mix(rh, k, 0); mix(lh, k, 0); mix(rk, k, 0); mix(lk, k, 0); mix(this.head, k, 0.05) }
    if (Q.guard > 0.01) { const k = Q.guard; mix(o.guard === 2 ? ru : lu, k, -1.05, 0, o.guard === 2 ? 0.35 : -0.35); mix(o.guard === 2 ? rl : ll, k, -0.5) }
    if (Q.use > 0.01) { const k = Q.use; mix(ru, k, -1.45 - (o.pitch ?? 0) * 0.6, 0, 0.32); mix(rl, k, -0.55 + Math.sin(this.t * 14) * 0.05) ; if (o.use === 2) { mix(lu, k, -1.45 - (o.pitch ?? 0) * 0.6, 0, -0.55); mix(ll, k, -0.1); mix(rl, k, -0.2) } }
    if (this.swingT < 1) { this.swingT = Math.min(1, this.swingT + dt * 4.5); const k = Math.sin(Math.sqrt(this.swingT) * Math.PI); ru.rotation.x -= k * 1.5; this.torso.rotation.y = k * 0.25; rl.rotation.x -= k * 0.3 }
    if (Q.dead) { const k = Q.dead * Q.dead; this.body.rotation.z = k * Math.PI / 2; this.body.position.y += (2.6 * PX - this.body.position.y) * k; this.emote = null }
    if (this.emote) this.emoting(dt)
    if (o.glide && !this.wing) { this.wing = new THREE.Mesh(gliderGeometry(), this.material); this.wing.frustumCulled = false; this.torso.add(this.wing) }
    if (this.wing) this.wing.visible = Q.glide > 0.3
  }
  private emoting(dt: number) {
    const t = (this.emoteT += dt), [[ru, rl], [lu, ll]] = this.arms, [[rh, rk], [lh, lk]] = this.legs, w = (f: number) => Math.sin(t * f)
    const end = { wave: 2.4, dance: 8, cheer: 2.6, point: 2.2, sit: 1e9, bow: 1.8, clap: 2.4, spin: 1.6 }[this.emote!]
    switch (this.emote) {
      case 'wave': ru.rotation.set(0, 0, -2.6); rl.rotation.set(0, 0, w(11) * 0.45); break
      case 'dance': { const b = Math.abs(w(7)); this.body.position.y += b * 0.18; this.body.rotation.y = w(3.5) * 0.5; this.torso.rotation.z = w(7) * 0.14; ru.rotation.set(-1.3 + w(7) * 0.9, 0, -0.5); lu.rotation.set(-1.3 - w(7) * 0.9, 0, 0.5); rl.rotation.x = ll.rotation.x = -1.1; rh.rotation.x = -Math.max(0, w(7)) * 0.7; lh.rotation.x = -Math.max(0, -w(7)) * 0.7; rk.rotation.x = Math.max(0, w(7)); lk.rotation.x = Math.max(0, -w(7)); break }
      case 'cheer': this.body.position.y += Math.abs(w(8)) * 0.35; ru.rotation.set(0, 0, -2.7 + w(16) * 0.12); lu.rotation.set(0, 0, 2.7 - w(16) * 0.12); break
      case 'point': ru.rotation.set(-1.55, -0.1, 0); rl.rotation.set(0, 0, 0); break
      case 'sit': this.body.position.y = 2.4 * PX; rh.rotation.set(-1.5, 0, -0.15); lh.rotation.set(-1.5, 0, 0.15); rk.rotation.x = lk.rotation.x = 0.25; ru.rotation.x = lu.rotation.x = -0.45; break
      case 'bow': { const k = Math.sin(Math.min(1, t / 1.8) * Math.PI); this.torso.rotation.x = k * 1.1; this.head.rotation.x = k * 0.3; ru.rotation.set(-k * 1.1, 0.6 * k, 0); rl.rotation.x = -k * 1.1; break }
      case 'clap': { const k = Math.abs(w(13)) * 0.45; ru.rotation.set(-1.25, 0, 0.1 + k * 0.5); lu.rotation.set(-1.25, 0, -0.1 - k * 0.5); rl.rotation.set(-0.3, 0, 0.75); ll.rotation.set(-0.3, 0, -0.75); break }
      case 'spin': this.body.rotation.y = Math.min(1, t / 1.6) * Math.PI * 4; ru.rotation.z = -1.5; lu.rotation.z = 1.5; break
    }
    if (t > end) this.emote = null
  }
  dispose() { for (const [m] of this.meshes) m.geometry.dispose() }
}
