import * as THREE from 'three'
import { cleanAvatar, MAT, PART, SLOTS_A, type ABox, type Avatar, type Limb } from '../../content/avatar'

export const PX = 3.6 / 32
const BASE: Record<Limb, ABox> = {
  head: [-4.5, 0, -4.5, 4.5, 9, 4.5, 'skin'], torso: [-4.5, 0, -2.5, 4.5, 11, 2.5, 'skin'],
  armU: [-2, -5, -2, 2, 0.9, 2, 'skin'], armL: [-1.9, -5, -1.9, 1.9, 0, 1.9, 'skin'],
  legU: [-2.2, -5.6, -2.2, 2.2, 0, 2.2, 'skin'], legL: [-2.2, -5.5, -2.2, 2.2, 0, 2.2, 'skin'],
}
/**
 * Armour worn over clothes: helmet, chestplate, leggings, boots, as boxes on each bone, thicker than any shirt.
 * `a` is the main colour, `b` the trim, `d` the lining and straps; a number at the end overrides the material.
 */
const both = (b: ABox): ABox[] => [b, [-b[3], b[1], b[2], -b[0], b[4], b[5], b[6], b[7]]]
const L5 = 5
const WORN: Partial<Record<Limb, ABox[]>>[] = [
  { head: [
    [-5.2, 7, -5.2, 5.2, 10.1, 5.2, 'a'], [-3.6, 10, -4, 3.6, 10.9, 4, 'a'], // skull, domed on top
    [-5.25, 1, -5.3, 5.25, 7.1, -2.4, 'a'], [-4.6, -0.6, -5.5, 4.6, 1.2, -3, 'b'], // back of the head and neck guard
    ...both([4.35, 2.2, -2.6, 5.35, 7.1, 3.4, 'a']), ...both([4.4, 0.4, 0.6, 5.5, 3.2, 4.4, 'a']), ...both([3.2, 0.4, 4.4, 5.4, 3.2, 5.45, 'a']), // cheek plates
    [-5.5, 6.4, 3.6, 5.5, 7.8, 5.7, 'b'], [-5.45, 6.5, -5.45, -5.05, 7.7, 3.8, 'b'], [5.05, 6.5, -5.45, 5.45, 7.7, 3.8, 'b'], // brow band
    [-0.75, 3.4, 4.5, 0.75, 7, 5.75, 'b'], // nose guard
    [-0.7, 9.6, -5.5, 0.7, 11.9, 5.3, 'b'], ...both([5.2, 7.8, -0.9, 5.9, 9.6, 0.9, 'b']), // crest and studs
  ] },
  { torso: [
    [-5.1, 5.2, -3.5, 5.1, 11.3, 3.5, 'a'], [-4.9, 2.2, -3.2, 4.9, 5.4, 3.2, 'a'], // chest and belly
    ...both([0.35, 6, 3.3, 4.5, 10.4, 4.15, 'a']), ...both([0.3, 3.4, 3, 2.6, 5.7, 3.7, 'a']), // breast and belly plates
    [-0.45, 2.6, 3.2, 0.45, 11, 4.4, 'b'], [-3.4, 10.3, 2.6, 3.4, 11.7, 4, 'b'], // ridge and collar
    [-5.25, 1.6, -3.4, 5.25, 3, 3.4, 'd', L5], [-1.2, 1.3, 3.2, 1.2, 3.3, 4, 'b'], // belt and buckle
    ...both([0.5, 5.6, -4, 4.4, 10.6, -3.3, 'a']), [-0.45, 3, -4.2, 0.45, 11, -3.3, 'b'], ...both([2.6, 10.9, -3.4, 4.2, 11.8, 3.4, 'd', L5]), // back plates and shoulder straps
  ], armU: [[-3, -1.2, -3, 3, 1.9, 3, 'a'], [-2.75, -2.6, -2.75, 2.75, -0.9, 2.75, 'a'], [-3.15, -1.5, -3.15, 3.15, -0.8, 3.15, 'b'], [-2.9, -3.1, -2.9, 2.9, -2.4, 2.9, 'b'], [-1, 1.7, -1, 1, 2.6, 1, 'b']],
    armL: [[-2.35, -3.6, -2.35, 2.35, -0.6, 2.35, 'a'], [-2.5, -3.9, -2.5, 2.5, -3.2, 2.5, 'b'], [-2.5, -1.2, -2.5, 2.5, -0.5, 2.5, 'b']] },
  { torso: [[-5, -0.6, -3.1, 5, 1.8, 3.1, 'a'], [-1.4, -1.6, 2.7, 1.4, 1.4, 3.5, 'b']],
    legU: [[-2.7, -3.1, -2.7, 2.7, 0.5, 2.7, 'a'], [-2.6, -5.6, -2.6, 2.6, -2.9, 2.6, 'a'], [-2.85, -3.4, -2.85, 2.85, -2.7, 2.85, 'b'], [-1.7, -2.2, 2.5, 1.7, 0.2, 3.2, 'a']],
    legL: [[-2.5, -3.4, -2.5, 2.5, 0.1, 2.5, 'a'], [-2, -1.3, 2.2, 2, 1.3, 3.5, 'b'], [-1.1, -0.7, 3.3, 1.1, 0.7, 3.9, 'a']] },
  { legL: [[-2.75, -5.6, -2.75, 2.75, -2.4, 2.75, 'a'], [-2.7, -5.6, 2.5, 2.7, -4, 4.1, 'a'], [-2.8, -5.6, 3.6, 2.8, -4.4, 4.4, 'b'], [-2.95, -3, -2.95, 2.95, -2, 2.95, 'b'], [-2.9, -4.3, -2.9, 2.9, -3.7, 2.9, 'd', L5], [-2.85, -5.62, -2.9, 2.85, -5.1, 4.2, 'd', L5]] },
]
/** Main colour, trim, material, lining. */
const METAL: Record<string, [string, string, number, string]> = {
  leather: ['#9a6640', '#6b4327', MAT.leather, '#4a2f1d'], copper: ['#d08056', '#94502f', MAT.metal, '#5a3a28'], iron: ['#c9cfd7', '#8b95a1', MAT.metal, '#4d4238'],
  gold: ['#f2cb45', '#c08a22', MAT.metal, '#7a3b2c'], diamond: ['#5fdad3', '#2f98a2', MAT.gem, '#2c4a63'], emberite: ['#4d3c42', '#6d5058', MAT.ember, '#2a2024'],
}

const FACE_INK: Record<string, string> = { '#': '#2a2024', w: '#ffffff', m: '#c9484f', b: '#f08a86', g: '!#58f0c8', s: '#1d2028', r: '!#ff4a3c', k: '#b9805a' }

/** Builds one mesh from coloured boxes, in blocks. */
export function boxGeometry(bs: { b: ABox; c: [string, string]; skin?: string }[]): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], cell: number[] = [], t = new THREE.Color()
  let seed = 0
  for (const { b, c, skin } of bs) {
    // Every face gets its own little grid of pixels, for the pattern of what it is made of.
    const size = [b[3] - b[0], b[4] - b[1], b[5] - b[2]].map((v) => Math.max(1, Math.round(v))), mat = b[7] ?? 0; seed = (seed + 7) % 61
    let k = b[6]
    if (k === 'c1') k = c[0]; else if (k === 'c2') k = c[1]; else if (k === 'skin') k = skin ?? '#fff'
    const glow = k[0] === '!'
    t.set(glow ? k.slice(1) : k)
    const rgb = glow ? [t.r + 2, t.g + 2, t.b + 2] : [t.r, t.g, t.b]
    const [x0, y0, z0, x1, y1, z1] = b.slice(0, 6).map((v) => (v as number) * PX)
    const f = (n: number[], ...p: number[][]) => {
      const [w, h] = n[0] ? [size[2], size[1]] : n[1] ? [size[0], size[2]] : [size[0], size[1]], uv = [[0, 0], [w, 0], [w, h], [0, h]]
      for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...p[i]); nor.push(...n); col.push(...rgb); cell.push(uv[i][0], uv[i][1], w + 64 * mat, h + 64 * seed) }
    }
    f([1, 0, 0], [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]); f([-1, 0, 0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0])
    f([0, 1, 0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]); f([0, -1, 0], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1])
    f([0, 0, 1], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]); f([0, 0, -1], [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0])
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('cell', new THREE.Float32BufferAttribute(cell, 4))
  return g
}
const STUFF: Record<string, number> = { hair: MAT.hair, hat: MAT.knit, shirt: MAT.cloth, pants: MAT.cloth, shoes: MAT.leather, back: MAT.cloth }
const HARD = /armor|astro|space|crown|hard|phones|jet|halo|guitar|roller/
function limb(a: Avatar, l: Limb, gear: string[] = []) {
  const out: { b: ABox; c: [string, string]; skin: string }[] = []
  let base = 'skin', bc: [string, string] = ['#fff', '#fff'], bm: number = MAT.skin
  for (const s of SLOTS_A) {
    const p = PART.get(a.parts[s]!), c = a.colors[s]!
    if (!p || (s === 'hat' && gear[0])) continue
    const stuff = HARD.test(p.id) ? MAT.metal : STUFF[s] ?? 0
    if (p.tint?.[l]) { base = p.tint[l]!; bc = c; bm = stuff }
    // Hats squash hair that would poke through.
    const hat = s === 'hair' && (!!gear[0] || (a.parts.hat !== 'hat_none' && !['hat_ears', 'hat_halo', 'hat_phones', 'hat_flower', 'hat_horns'].includes(a.parts.hat!)))
    let j = 0
    // Every garment sits a hair further out than the one below, so that no two surfaces ever share a plane.
    const lift = (b: ABox): ABox => { const e = SLOTS_A.indexOf(s) * 0.05 + j++ * 0.012; return [b[0] - e, b[1] - e * 0.4, b[2] - e, b[3] + e, b[4] + e * 0.4, b[5] + e, b[6], b[7] ?? (b[6][0] === '!' ? 0 : stuff)] }
    // What armour covers stays under it.
    if ((s === 'shirt' && gear[1] && l !== 'armL') || (s === 'pants' && gear[2]) || (s === 'shoes' && gear[3])) continue
    for (const b of p.boxes?.[l] ?? []) {
      if (s === 'back' && gear[1] && b[5] > 0) continue
      if (s === 'hair' && gear[0]) { if (b[1] < 0.6 && !b[6].startsWith('!')) out.push({ b: lift([b[0], b[1], b[2], b[3], Math.min(b[4], 1), b[5], b[6]]), c, skin: a.skin }); continue }
      if (hat && b[1] >= 8.8) continue; out.push({ b: lift(hat ? ([b[0], b[1], b[2], b[3], Math.min(b[4], 9.1), b[5], b[6]] as ABox) : b), c, skin: a.skin }) }
    if (l === 'head' && p.face) p.face.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== '.') out.push({ b: [x - 4.5, 8 - y, 4.45, x - 3.5, 9 - y, 4.56, FACE_INK[ch] ?? '#000'], c, skin: a.skin }) }))
  }
  if (l === 'torso' && !gear[1]) {
    const top = a.parts.shirt!, low = a.parts.pants!
    if (/tee|long|stripe|jersey|flannel/.test(top)) out.push({ b: [-1.5, 10.1, 2.3, 1.5, 11.06, 2.68, 'skin', MAT.skin], c: bc, skin: a.skin }, { b: [-0.5, 9.2, 2.3, 0.5, 10.2, 2.66, 'skin', MAT.skin], c: bc, skin: a.skin })
    if (/tee|stripe|jersey|flannel/.test(top) && /plain|jeans|cargo|shorts/.test(low)) out.push({ b: [-4.72, -0.05, -2.72, 4.72, 0.95, 2.72, '#4a3222', MAT.leather], c: bc, skin: a.skin }, { b: [-0.9, -0.1, 2.6, 0.9, 1.05, 2.95, '#cdb36a', MAT.metal], c: bc, skin: a.skin })
  }
  if (l === 'armL' && bm !== MAT.skin) out.push({ b: [-1.96, -5.1, -1.96, 1.96, -3.9, 1.96, /astro/.test(a.parts.shirt!) ? 'c1' : 'skin', MAT.skin], c: bc, skin: a.skin }) // hands stick out of long sleeves
  for (let i = 0; i < 4; i++) { const m = METAL[(gear[i] ?? '').split('_')[0]]; if (m) for (const b of WORN[i][l] ?? []) { const q = b[6] === 'a' ? m[0] : b[6] === 'b' ? m[1] : b[6] === 'd' ? m[3] : b[6]; out.push({ b: [b[0], b[1], b[2], b[3], b[4], b[5], q, q[0] === '!' ? 0 : b[7] ?? m[2]], c: ['#fff', '#fff'], skin: a.skin }) } }
  const b = [...BASE[l]] as ABox; b[6] = base; b[7] = bm
  for (const q of out) if (q.b[6][0] === '!') { q.b = [...q.b] as ABox; q.b[6] = q.b[6].slice(1) } // people are only as bright as the light around them
  out.unshift({ b, c: bc, skin: a.skin })
  return boxGeometry(out)
}

import { EMOTES_LIST, RESTING } from '../../content/emotes'
export const EMOTES = EMOTES_LIST
export type Emote = (typeof EMOTES)[number]
/** What a figure is doing. `wet`: afloat, but upright. `guard`: 1 shield in the other hand, 2 in the main hand, 3 with a sword. `use`: 1 at the mouth, 2 with both hands. */
export interface Pose { speed: number; pitch?: number; crouch?: boolean; fly?: boolean; ground?: boolean; holding?: boolean; swim?: boolean; lie?: boolean; sit?: boolean; astride?: boolean; turn?: number; glide?: boolean; /** Hanging from a rope or under a parachute. */ hang?: boolean; wet?: boolean; guard?: 0 | 1 | 2 | 3; use?: 0 | 1 | 2; dead?: boolean }
let wings: THREE.BufferGeometry | null = null
/** A cloth wing on a light frame, held above the shoulders. */
function gliderGeometry() {
  if (wings) return wings
  const b: ABox[] = [[-0.5, -4, -9.7, 0.5, 18, -8.9, '#8a6238'], [-17.5, 9.4, -9.9, 17.5, 10.3, -9.1, '#8a6238']]
  for (let i = 0; i < 5; i++) for (const m of [1, -1]) { const x0 = i * 3.5 * m, x1 = (i + 1) * 3.5 * m, z = -9 + i * 0.7; b.push([Math.min(x0, x1), -3 + i * 2.2, z - 0.4, Math.max(x0, x1), 17.5 - i * 1.3, z, i % 2 ? '#f0e6d2' : '#c9423a']) }
  for (const m of [-1, 1]) b.push([m * 6 - 0.35, 11, -9, m * 6 + 0.35, 11.7, -1.6, '#6d4b2a'])
  return (wings = boxGeometry(b.map((q) => ({ b: q, c: ['#fff', '#fff'] as [string, string] }))))
}

/** How upper arm and forearm are bent while blocking. */
export const GUARD = { right: [[-0.75, 0, 0.32], [-0.85, 0, 0.25]], left: [[-0.75, 0, -0.32], [-0.85, 0, -0.25]], sword: [[-0.85, 0, 0.3], [-0.8, 0, 0.35]] } as const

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
  private pose = { swim: 0, wet: 0, lie: 0, sit: 0, glide: 0, hang: 0, guard: 0, use: 0, dead: 0 }
  private arms: [THREE.Group, THREE.Group][] = []
  private legs: [THREE.Group, THREE.Group][] = []
  private meshes: [THREE.Mesh, Limb][] = []
  private phase = 0
  /** Where the arms and legs are in a stroke. It only ever runs on, faster or slower, so that no limb jumps. */
  private stroke = 0
  private move = 0
  private swingT = 1
  private emote: Emote | null = null
  private emoteT = 0
  private crouch = 0
  private tip = 1.42
  private t = Math.random() * 10
  private key = ''
  private shield: (typeof GUARD)[keyof typeof GUARD] = GUARD.right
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
  swing() { this.swingT = 0; if (!this.resting) this.emote = null }
  get resting() { return !!this.emote && this.emote in RESTING }
  stand() { if (this.resting) this.emote = null }
  play(e: string) { this.emote = EMOTES.includes(e as Emote) ? (e as Emote) : null; this.emoteT = 0 }

  /** `speed` is in metres per second. */
  update(dt: number, o: Pose) {
    this.t += dt
    const v = o.speed * 2, run = Math.min(1, v / 9), damp = (a: number, b: number, k = 12) => a + (b - a) * Math.min(1, dt * k), Q = this.pose
    this.move = damp(this.move, o.fly || o.sit || o.lie || o.glide ? 0 : run); this.crouch = damp(this.crouch, o.crouch ? 1 : 0)
    Q.swim = damp(Q.swim, o.swim ? 1 : 0, 6); Q.wet = damp(Q.wet, o.wet && !o.swim ? 1 : 0, 6); Q.lie = damp(Q.lie, o.lie ? 1 : 0, 8); Q.sit = damp(Q.sit, o.sit ? 1 : 0, 12); Q.glide = damp(Q.glide, o.glide ? 1 : 0, 8); Q.hang = damp(Q.hang, o.hang ? 1 : 0, 9); Q.guard = damp(Q.guard, o.guard ? 1 : 0, 16); Q.use = damp(Q.use, o.use ? 1 : 0, 12); Q.dead = o.dead ? Math.min(1, Q.dead + dt * 2.4) : 0
    this.phase += dt * (3.4 + v * 0.72) * (this.move > 0.03 ? 1 : 0)
    if (o.speed > 0.5 || (this.resting && (o.ground === false || o.crouch || o.swim))) this.emote = null
    this.stroke += dt * (o.swim ? 2 + Math.min(o.speed, 5) * 0.55 : 2.2 + Math.min(o.speed, 3) * 0.5)
    const s = Math.sin(this.phase), c = Math.cos(this.phase), M = this.move * (1 - Q.swim), C = this.crouch, br = Math.sin(this.t * 1.8) * 0.02
    const [[ru, rl], [lu, ll]] = this.arms, [[rh, rk], [lh, lk]] = this.legs
    const set = (g: THREE.Object3D, x: number, y = 0, z = 0) => g.rotation.set(x, y, z)
    set(this.torso, M * 0.08 + C * 0.35 + (o.fly ? run * 0.5 : 0), 0, 0); set(this.head, -(o.pitch ?? 0) - this.torso.rotation.x, o.turn ?? 0)
    set(ru, s * 0.85 * M + br, 0, -0.06 - br); set(lu, -s * 0.85 * M + br, 0, 0.06 + br)
    set(rl, -0.35 * M - 0.08); set(ll, -0.35 * M - 0.08)
    set(rh, -s * 0.9 * M - C * 0.55); set(lh, s * 0.9 * M - C * 0.55)
    set(rk, Math.max(0, c) * 1.1 * M + C * 0.75); set(lk, Math.max(0, -c) * 1.1 * M + C * 0.75)
    this.body.position.set(0, (11 - C * 1.3 + Math.abs(c) * 0.6 * M) * PX, 0)
    this.body.rotation.set(0, 0, 0); if (this.emote !== 'shrug') ru.position.y = lu.position.y = 10 * PX
    if (o.fly) { set(rh, 0.25 + run * 0.35); set(lh, 0.12 + run * 0.35); set(rk, 0.4); set(lk, 0.5); set(ru, 0.3, 0, -0.35 + br * 3); set(lu, 0.3, 0, 0.35 - br * 3); this.body.position.y += Math.sin(this.t * 2.2) * 0.05 }
    else if (o.ground === false && !o.swim && !o.wet && !o.lie && !o.sit && !o.glide) { set(rh, -0.7); set(rk, 0.9); set(lh, 0.2); set(lk, 0.5); set(ru, -0.4, 0, -0.5); set(lu, -0.4, 0, 0.5) }
    if (o.holding && !this.emote) { ru.rotation.x = ru.rotation.x * 0.5 - 0.35; rl.rotation.x -= 0.25 }
    const mix = (g: THREE.Object3D, k: number, x: number, y = 0, z = 0) => { const r = g.rotation; r.set(r.x + (x - r.x) * k, r.y + (y - r.y) * k, r.z + (z - r.z) * k) }
    if (Q.swim > 0.01) { // a crawl, stretched out on the water
      const k = Q.swim, w = this.stroke, y = this.body.position, p = o.pitch ?? 0, steep = Math.min(1, Math.abs(p) / 1.2), reach = 1.15 - steep * 0.5
      this.tip = damp(this.tip, 1.42 - p * 0.9, 7)
      this.body.rotation.x = k * this.tip; y.y += ((5.5 + 5 * Math.abs(Math.cos(this.tip)) * steep) * PX - y.y) * k
      mix(ru, k, -2.6 + Math.sin(w) * reach, 0, -0.18); mix(lu, k, -2.6 - Math.sin(w) * reach, 0, 0.18); mix(rl, k, -0.3 - Math.max(0, Math.cos(w)) * 0.35); mix(ll, k, -0.3 - Math.max(0, -Math.cos(w)) * 0.35)
      mix(rh, k, Math.sin(w * 1.7) * 0.24); mix(lh, k, -Math.sin(w * 1.7) * 0.24); mix(rk, k, 0.2 + Math.max(0, Math.cos(w * 1.7)) * 0.16); mix(lk, k, 0.2 + Math.max(0, -Math.cos(w * 1.7)) * 0.16); mix(this.head, k, -1.05 + steep * 0.35)
    }
    if (Q.wet > 0.01) { // treading water: arms scull to and fro, legs pedal slowly
      const k = Q.wet * (1 - Q.swim), w = this.stroke, a = Math.sin(w), b = Math.sin(w * 0.9)
      this.torso.rotation.x += k * (0.1 + run * 0.25)
      mix(ru, k, -0.75 + a * 0.12, 0, -0.55 - a * 0.3); mix(lu, k, -0.75 + a * 0.12, 0, 0.55 + a * 0.3); mix(rl, k, -0.35); mix(ll, k, -0.35)
      mix(rh, k, -0.35 + b * 0.38 + run * 0.4); mix(lh, k, -0.35 - b * 0.38 + run * 0.4); mix(rk, k, 0.55 - b * 0.3); mix(lk, k, 0.55 + b * 0.3)
    }
    if (Q.glide > 0.01) { const k = Q.glide; this.body.rotation.x = k * (0.95 - (o.pitch ?? 0) * 0.5); mix(ru, k, -2.75, 0, -0.42); mix(lu, k, -2.75, 0, 0.42); mix(rh, k, 0.3 + Math.sin(this.t * 2) * 0.08); mix(lh, k, 0.42 - Math.sin(this.t * 2) * 0.08); mix(this.head, k, -0.7) }
    if (Q.hang > 0.01) { const k = Q.hang, w = Math.sin(this.t * 1.7) * 0.1; mix(ru, k, -2.7, 0, -0.3); mix(lu, k, -2.7, 0, 0.3); mix(rl, k, -0.35); mix(ll, k, -0.35); mix(rh, k, -0.25 + w); mix(lh, k, 0.1 - w); mix(rk, k, 0.4); mix(lk, k, 0.25) }
    if (Q.sit > 0.01) {
      const k = Q.sit, y = this.body.position, A = o.astride; y.y += (2.3 * PX - y.y) * k
      // On a horse the legs hang down its sides, in a raft they are stretched out.
      mix(rh, k, A ? -0.95 : -1.5, 0, A ? -0.62 : -0.16); mix(lh, k, A ? -0.95 : -1.5, 0, A ? 0.62 : 0.16); mix(rk, k, A ? 1 : 0.35); mix(lk, k, A ? 1 : 0.35); mix(ru, k, -0.75 + Math.sin(this.t * 3) * 0.2 * run, 0, 0.1); mix(lu, k, -0.75 + Math.sin(this.t * 3) * 0.2 * run, 0, -0.1) }
    if (Q.lie > 0.01) { const k = Q.lie, y = this.body.position; this.body.rotation.x = -k * Math.PI / 2; y.y += (2.6 * PX - y.y) * k; y.z = 1.05 * k; mix(ru, k, -0.12, 0, -0.12); mix(lu, k, -0.12, 0, 0.12); mix(rh, k, 0); mix(lh, k, 0); mix(rk, k, 0); mix(lk, k, 0); mix(this.head, k, 0.05) }
    if (Q.guard > 0.01) { const k = Q.guard; if (o.guard) this.shield = o.guard === 3 ? GUARD.sword : o.guard === 2 ? GUARD.right : GUARD.left; const [u, f] = this.shield, R = this.shield !== GUARD.left; mix(R ? ru : lu, k, u[0], u[1], u[2]); mix(R ? rl : ll, k, f[0], f[1], f[2]) }
    if (Q.use > 0.01) { const k = Q.use; mix(ru, k, -1.45 - (o.pitch ?? 0) * 0.6, 0, 0.32); mix(rl, k, -0.55 + Math.sin(this.t * 14) * 0.05) ; if (o.use === 2) { mix(lu, k, -1.45 - (o.pitch ?? 0) * 0.6, 0, -0.55); mix(ll, k, -0.1); mix(rl, k, -0.2) } }
    const blow = () => { if (this.swingT < 1) { this.swingT = Math.min(1, this.swingT + dt * 4.5); const k = Math.sin(Math.sqrt(this.swingT) * Math.PI); ru.rotation.x -= k * 1.5; this.torso.rotation.y = k * 0.25; rl.rotation.x -= k * 0.3 } }
    if (!this.resting) blow()
    if (Q.dead) { const k = Q.dead * Q.dead; this.body.rotation.z = k * Math.PI / 2; this.body.position.y += (2.6 * PX - this.body.position.y) * k; this.emote = null }
    if (this.emote) { const on = this.resting; this.emoting(dt); if (on) blow() }
    if (o.glide && !this.wing) { this.wing = new THREE.Mesh(gliderGeometry(), this.material); this.wing.frustumCulled = false; this.torso.add(this.wing) }
    if (this.wing) this.wing.visible = Q.glide > 0.3
  }
  private emoting(dt: number) {
    const t = (this.emoteT += dt), [[ru, rl], [lu, ll]] = this.arms, [[rh, rk], [lh, lk]] = this.legs, w = (f: number) => Math.sin(t * f)
    const end = { wave: 2.4, dance: 8, cheer: 2.6, point: 2.2, sit: 1e9, bow: 1.8, clap: 2.4, spin: 1.6, salute: 2.4, shrug: 1.7, laugh: 2.8, flex: 3, flip: 0.95, lie: 1e9 }[this.emote!]
    switch (this.emote) {
      case 'wave': ru.rotation.set(0, 0, -2.6); rl.rotation.set(0, 0, w(11) * 0.45); break
      case 'dance': { const b = Math.abs(w(7)); this.body.position.y += b * 0.18; this.body.rotation.y = w(3.5) * 0.5; this.torso.rotation.z = w(7) * 0.14; ru.rotation.set(-1.3 + w(7) * 0.9, 0, -0.5); lu.rotation.set(-1.3 - w(7) * 0.9, 0, 0.5); rl.rotation.x = ll.rotation.x = -1.1; rh.rotation.x = -Math.max(0, w(7)) * 0.7; lh.rotation.x = -Math.max(0, -w(7)) * 0.7; rk.rotation.x = Math.max(0, w(7)); lk.rotation.x = Math.max(0, -w(7)); break }
      case 'cheer': this.body.position.y += Math.abs(w(8)) * 0.35; ru.rotation.set(0, 0, -2.7 + w(16) * 0.12); lu.rotation.set(0, 0, 2.7 - w(16) * 0.12); break
      case 'point': ru.rotation.set(-1.55, -0.1, 0); rl.rotation.set(0, 0, 0); break
      case 'sit': this.body.position.y = 2.4 * PX; rh.rotation.set(-1.5, 0, -0.15); lh.rotation.set(-1.5, 0, 0.15); rk.rotation.x = lk.rotation.x = 0.25; ru.rotation.x = lu.rotation.x = -0.45; break
      case 'bow': { const k = Math.sin(Math.min(1, t / 1.8) * Math.PI); this.torso.rotation.x = k * 1.1; this.head.rotation.x = k * 0.3; ru.rotation.set(-k * 1.1, 0.6 * k, 0); rl.rotation.x = -k * 1.1; break }
      case 'clap': { const k = Math.abs(w(13)) * 0.45; ru.rotation.set(-1.25, 0, 0.1 + k * 0.5); lu.rotation.set(-1.25, 0, -0.1 - k * 0.5); rl.rotation.set(-0.3, 0, 0.75); ll.rotation.set(-0.3, 0, -0.75); break }
      case 'salute': { const k = Math.min(1, t * 7) * Math.min(1, (2.4 - t) * 6); ru.rotation.set(-0.5 * k, 0, -1.75 * k); rl.rotation.set(-0.75 * k, 0, -2.05 * k); lu.rotation.set(0, 0, 0.03); this.torso.rotation.x = -0.05 * k; break }
      case 'shrug': { const k = Math.sin(Math.min(1, t / 1.7) * Math.PI) ** 0.6; ru.rotation.set(-0.35 * k, 0, -0.55 * k); lu.rotation.set(-0.35 * k, 0, 0.55 * k); rl.rotation.set(-0.9 * k, 0, -0.95 * k); ll.rotation.set(-0.9 * k, 0, 0.95 * k); ru.position.y = lu.position.y = (10 + k * 0.9) * PX; this.head.rotation.z = 0.24 * k; break }
      case 'laugh': { const k = Math.min(1, t * 4) * Math.min(1, (2.8 - t) * 4), h = Math.abs(w(12)); this.torso.rotation.x = (0.12 + h * 0.16) * k; this.head.rotation.x = -0.4 * k + h * 0.12; this.body.position.y -= h * 0.03 * k; ru.rotation.set(-0.35 * k, 0, 0.1 * k); rl.rotation.set(-1.05 * k, 0, 0.75 * k); lu.rotation.set(-0.3 * k, 0, -0.1 * k); ll.rotation.set(-1.2 * k, 0, -0.75 * k); break }
      case 'flex': { const k = Math.min(1, t * 5) * Math.min(1, (3 - t) * 5), h = Math.max(0, w(5)) * 0.22; ru.rotation.set(0, 0, -1.55 * k); lu.rotation.set(0, 0, 1.55 * k); rl.rotation.set(0, 0, (-1.55 - h) * k); ll.rotation.set(0, 0, (1.55 + h) * k); this.torso.rotation.y = Math.sin(t * 2.1) * 0.3 * k; rh.rotation.z = -0.14 * k; lh.rotation.z = 0.14 * k; break }
      case 'flip': { const k = Math.min(1, t / 0.95), up = Math.sin(k * Math.PI), e = k * k * (3 - 2 * k); this.body.position.y += up * 1.7; this.body.rotation.x = -e * Math.PI * 2; rh.rotation.x = lh.rotation.x = -up * 1.5; rk.rotation.x = lk.rotation.x = up * 1.7; ru.rotation.set(-up * 1.3, 0, -0.2); lu.rotation.set(-up * 1.3, 0, 0.2); break }
      case 'lie': { const k = Math.min(1, t * 3.5), y = this.body.position; this.body.rotation.x = -k * Math.PI / 2; y.y += (2.6 * PX - y.y) * k; ru.rotation.set(-2.75 * k, 0, -0.5 * k); rl.rotation.set(-1.7 * k, 0, 0.6 * k); lu.rotation.set(-2.75 * k, 0, 0.5 * k); ll.rotation.set(-1.7 * k, 0, -0.6 * k); this.head.rotation.x = 0.25 * k; rh.rotation.set(-0.75 * k, 0, 0); rk.rotation.x = 1.25 * k; lh.rotation.set(-0.95 * k, 0, 0.12); lk.rotation.x = 0.95 * k; break }
      case 'spin': this.body.rotation.y = Math.min(1, t / 1.6) * Math.PI * 4; ru.rotation.z = -1.5; lu.rotation.z = 1.5; break
    }
    if (t > end) { this.emote = null; ru.position.y = lu.position.y = 10 * PX }
  }
  dispose() { for (const [m] of this.meshes) m.geometry.dispose() }
}
