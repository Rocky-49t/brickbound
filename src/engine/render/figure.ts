import * as THREE from 'three'
import { cleanAvatar, PART, SLOTS_A, type ABox, type Avatar, type Limb } from '../../content/avatar'

export const PX = 3.6 / 32
const BASE: Record<Limb, ABox> = {
  head: [-4.5, 0, -4.5, 4.5, 9, 4.5, 'skin'], torso: [-4.5, 0, -2.5, 4.5, 11, 2.5, 'skin'],
  armU: [-2, -5, -2, 2, 0.9, 2, 'skin'], armL: [-1.9, -5, -1.9, 1.9, 0, 1.9, 'skin'],
  legU: [-2.2, -5.6, -2.2, 2.2, 0, 2.2, 'skin'], legL: [-2.2, -5.5, -2.2, 2.2, 0, 2.2, 'skin'],
}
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
function limb(a: Avatar, l: Limb) {
  const out: { b: ABox; c: [string, string]; skin: string }[] = []
  let base = 'skin', bc: [string, string] = ['#fff', '#fff']
  for (const s of SLOTS_A) {
    const p = PART.get(a.parts[s]!), c = a.colors[s]!
    if (!p) continue
    if (p.tint?.[l]) { base = p.tint[l]!; bc = c }
    // Hats squash hair that would poke through.
    const hat = s === 'hair' && a.parts.hat !== 'hat_none' && !['hat_ears', 'hat_halo', 'hat_phones', 'hat_flower', 'hat_horns'].includes(a.parts.hat!)
    for (const b of p.boxes?.[l] ?? []) { if (hat && b[1] >= 8.8) continue; out.push({ b: hat ? ([b[0], b[1], b[2], b[3], Math.min(b[4], 9.1), b[5], b[6]] as ABox) : b, c, skin: a.skin }) }
    if (l === 'head' && p.face) p.face.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== '.') out.push({ b: [x - 4.5, 8 - y, 4.45, x - 3.5, 9 - y, 4.56, FACE_INK[ch] ?? '#000'], c, skin: a.skin }) }))
  }
  const b = [...BASE[l]] as ABox; b[6] = base
  out.unshift({ b, c: bc, skin: a.skin })
  return boxGeometry(out)
}

import { EMOTES_LIST } from '../../content/emotes'
export const EMOTES = EMOTES_LIST
export type Emote = (typeof EMOTES)[number]

/** A posed, animated player model. Its front faces +z at rotation 0. */
export class Figure {
  root = new THREE.Group()
  private body = new THREE.Group()
  private torso = new THREE.Group()
  head = new THREE.Group()
  hand = new THREE.Group()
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
    this.hand.position.set(0, -5.4 * PX, 1 * PX); this.arms[0][1].add(this.hand)
    this.dress(avatar)
  }
  /** Loose copies of the parts, for the first-person view. */
  limbs() { return { arm: this.arms[0][0] } }
  dress(raw: Avatar) {
    const a = cleanAvatar(raw), k = JSON.stringify(a)
    if (k === this.key) return
    this.key = k
    const cache = new Map<Limb, THREE.BufferGeometry>()
    for (const [m, l] of this.meshes) { m.geometry.dispose(); if (!cache.has(l)) cache.set(l, limb(a, l)); m.geometry = cache.get(l)! }
  }
  swing() { this.swingT = 0; this.emote = null }
  play(e: string) { this.emote = EMOTES.includes(e as Emote) ? (e as Emote) : null; this.emoteT = 0 }

  /** speed in blocks per second */
  update(dt: number, o: { speed: number; pitch?: number; crouch?: boolean; fly?: boolean; ground?: boolean; holding?: boolean }) {
    this.t += dt
    const run = Math.min(1, o.speed / 9), damp = (a: number, b: number, k = 12) => a + (b - a) * Math.min(1, dt * k)
    this.move = damp(this.move, o.fly ? 0 : run); this.crouch = damp(this.crouch, o.crouch ? 1 : 0)
    this.phase += dt * (3.4 + o.speed * 0.72) * (this.move > 0.03 ? 1 : 0)
    if (o.speed > 1) this.emote = null
    const s = Math.sin(this.phase), c = Math.cos(this.phase), M = this.move, C = this.crouch, br = Math.sin(this.t * 1.8) * 0.02
    const [[ru, rl], [lu, ll]] = this.arms, [[rh, rk], [lh, lk]] = this.legs
    const set = (g: THREE.Object3D, x: number, y = 0, z = 0) => g.rotation.set(x, y, z)
    set(this.torso, M * 0.08 + C * 0.35 + (o.fly ? run * 0.5 : 0), 0, 0); set(this.head, -(o.pitch ?? 0) - this.torso.rotation.x)
    set(ru, s * 0.85 * M + br, 0, -0.06 - br); set(lu, -s * 0.85 * M + br, 0, 0.06 + br)
    set(rl, -0.35 * M - 0.08); set(ll, -0.35 * M - 0.08)
    set(rh, -s * 0.9 * M - C * 0.55); set(lh, s * 0.9 * M - C * 0.55)
    set(rk, Math.max(0, c) * 1.1 * M + C * 0.75); set(lk, Math.max(0, -c) * 1.1 * M + C * 0.75)
    this.body.position.y = (11 - C * 1.3 + Math.abs(c) * 0.6 * M) * PX
    this.body.rotation.set(0, 0, 0)
    if (o.fly) { set(rh, 0.25 + run * 0.35); set(lh, 0.12 + run * 0.35); set(rk, 0.4); set(lk, 0.5); set(ru, 0.3, 0, -0.35 + br * 3); set(lu, 0.3, 0, 0.35 - br * 3); this.body.position.y += Math.sin(this.t * 2.2) * 0.05 }
    else if (o.ground === false) { set(rh, -0.7); set(rk, 0.9); set(lh, 0.2); set(lk, 0.5); set(ru, -0.4, 0, -0.5); set(lu, -0.4, 0, 0.5) }
    if (o.holding && !this.emote) { ru.rotation.x = ru.rotation.x * 0.5 - 0.35; rl.rotation.x -= 0.25 }
    if (this.swingT < 1) { this.swingT = Math.min(1, this.swingT + dt * 4.5); const k = Math.sin(Math.sqrt(this.swingT) * Math.PI); ru.rotation.x -= k * 1.5; this.torso.rotation.y = k * 0.25; rl.rotation.x -= k * 0.3 }
    if (this.emote) this.emoting(dt)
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
