import * as THREE from 'three'
import { defOf, variantOf, ROT_DIR, DIR6, boxesOf } from '../content/blocks'
import { tileColor } from '../content/textures'
import { blockMesh } from '../engine/mesher'
import { overlaps } from '../engine/physics'
import { quadGeometry, type Renderer } from '../engine/render/renderer'
import * as S from '../engine/render/shaders'
import { keyPos, type World } from '../engine/world'
import type { MetaMap } from '../net/codec'
import type { Drop } from '../net/session'
import { itemInfo } from './items'
import { toolGeometry } from './toolmodels'

export function textTexture(text: string, o: { size?: number; color?: string; bg?: string; max?: number; bold?: boolean; outline?: boolean } = {}) {
  const px = o.size ?? 44, c = document.createElement('canvas'), g = c.getContext('2d')!, font = `${o.bold === false ? 500 : 700} ${px}px "Rubik Variable", system-ui, sans-serif`
  g.font = font
  const lines: string[] = [], max = o.max ?? 900
  for (const para of text.split('\n')) { let l = ''; for (const w of para.split(' ')) { const t = l ? l + ' ' + w : w; if (g.measureText(t).width > max && l) { lines.push(l); l = w } else l = t } lines.push(l) }
  const pad = o.bg ? px * 0.42 : px * 0.18, w = Math.min(max + 40, Math.max(...lines.map((l) => g.measureText(l).width))) + pad * 2, h = lines.length * px * 1.2 + pad * 1.4
  c.width = Math.ceil(w); c.height = Math.ceil(h)
  g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'
  if (o.bg) { g.fillStyle = o.bg; g.beginPath(); g.roundRect(0, 0, w, h, px * 0.35); g.fill() }
  lines.forEach((l, i) => { const y = pad * 0.7 + px * 1.2 * (i + 0.5) + px * 0.05; if (o.outline) { g.lineWidth = px * 0.16; g.lineJoin = 'round'; g.strokeStyle = 'rgba(10,12,18,.85)'; g.strokeText(l, w / 2, y) } g.fillStyle = o.color ?? '#fff'; g.fillText(l, w / 2, y) })
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4
  return { t, w: c.width, h: c.height }
}
export function label(text: string, scale: number, o: Parameters<typeof textTexture>[1] = {}) {
  const { t, w, h } = textTexture(text, o), s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false }))
  s.scale.set(w * scale, h * scale, 1); s.renderOrder = 30
  return s
}
export function freeSprite(s: THREE.Object3D | null | undefined) { if (!s) return; s.removeFromParent(); const m = (s as THREE.Sprite).material as THREE.SpriteMaterial; m.map?.dispose(); m.dispose() }

/** Text on signs and floating labels. */
export class Signs {
  private group = new THREE.Group()
  private made = new Map<number, { sig: string; o: THREE.Object3D; p: THREE.Vector3 }>()
  constructor(r: Renderer) { r.scene.add(this.group) }
  sync(meta: MetaMap, w: World) {
    for (const [k, e] of this.made) if (!meta.get(k)?.text) { freeSprite(e.o); this.made.delete(k) }
    for (const [k, m] of meta) {
      if (!m.text) continue
      const [x, y, z] = keyPos(k), s = w.get(x, y, z), d = defOf(s), sig = JSON.stringify(m) + s
      if (this.made.get(k)?.sig === sig) continue
      freeSprite(this.made.get(k)?.o)
      let o: THREE.Object3D
      if (d.shape === 'sign') {
        const v = variantOf(s), dir = DIR6[ROT_DIR[v & 3]], { t, w: tw, h: th } = textTexture(m.text, { size: 52, color: m.color ?? '#33241a', max: 420 })
        const k2 = Math.min(0.9 / tw, 0.52 / th)
        const p = new THREE.Mesh(new THREE.PlaneGeometry(tw * k2, th * k2), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }))
        const off = v & 4 ? -0.43 : 0.012
        p.position.set(x + 0.5 + dir[0] * off, y + (v & 4 ? 0.5 : 0.69), z + 0.5 + dir[2] * off); p.rotation.y = Math.atan2(dir[0], dir[2]); p.renderOrder = 12
        o = p
      } else { o = label(m.text, 0.011 * (m.size ?? 2), { size: 60, color: m.color ?? '#ffffff', outline: true }); o.position.set(x + 0.5, y + 0.5, z + 0.5) }
      this.group.add(o); this.made.set(k, { sig, o, p: o.position })
    }
  }
  cull(c: THREE.Vector3) { for (const e of this.made.values()) e.o.visible = e.p.distanceTo(c) < 140 }
}

export class Particles {
  private N = 900
  private pos = new Float32Array(this.N * 3)
  private col = new Float32Array(this.N * 4)
  private vel = new Float32Array(this.N * 3)
  private life = new Float32Array(this.N)
  private head = 0
  private geo = new THREE.BufferGeometry()
  private live = 0
  private pts: THREE.Points
  constructor(r: Renderer) {
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 4))
    this.pts = new THREE.Points(this.geo, r.raw(S.POINT_VS, S.POINT_FS)); this.pts.frustumCulled = false; this.pts.renderOrder = 6; r.scene.add(this.pts)
  }
  emit(x: number, y: number, z: number, rgb: number[], n: number, spread = 0.4, up = 3, size = 0.13, light = 1) {
    for (let i = 0; i < n; i++) {
      const k = this.head; this.head = (this.head + 1) % this.N
      const j = () => (Math.random() - 0.5) * 2, t = (0.75 + Math.random() * 0.4) * light
      this.pos.set([x + j() * spread, y + j() * spread, z + j() * spread], k * 3); this.vel.set([j() * 3, up * (0.4 + Math.random()), j() * 3], k * 3)
      this.col.set([(rgb[0] / 255) ** 2.2 * t, (rgb[1] / 255) ** 2.2 * t, (rgb[2] / 255) ** 2.2 * t, size * (0.6 + Math.random() * 0.8)], k * 4); this.life[k] = 0.5 + Math.random() * 0.5
    }
    this.live = 1.2
  }
  block(x: number, y: number, z: number, s: number, light: number) { this.emit(x + 0.5, y + 0.5, z + 0.5, tileColor(defOf(s).side), 14, 0.4, 3.4, 0.13, light) }
  update(dt: number, w: World) {
    this.pts.visible = this.live > 0
    if (this.live <= 0) return
    this.live -= dt
    for (let i = 0; i < this.N; i++) {
      if (this.life[i] <= 0) continue
      this.life[i] -= dt
      if (this.life[i] <= 0) { this.col[i * 4 + 3] = 0; continue }
      this.vel[i * 3 + 1] -= 20 * dt
      const x = this.pos[i * 3], y = this.pos[i * 3 + 1] + this.vel[i * 3 + 1] * dt, z = this.pos[i * 3 + 2]
      if (boxesOfSolid(w, x, y, z)) { this.vel[i * 3 + 1] = 0; this.vel[i * 3] *= 0.7; this.vel[i * 3 + 2] *= 0.7 } else this.pos[i * 3 + 1] = y
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt
    }
    this.geo.attributes.position.needsUpdate = this.geo.attributes.color.needsUpdate = true
  }
}
const boxesOfSolid = (w: World, x: number, y: number, z: number) => { const s = w.get(Math.floor(x), Math.floor(y), Math.floor(z)); return s && defOf(s).solid }

/** A mesh for anything that can sit in a hand or on the ground. */
export function itemMesh(id: string, block: THREE.Material, model: THREE.Material): THREE.Object3D | null {
  const i = itemInfo(id); if (!i) return null
  if (i.tool) return new THREE.Mesh(toolGeometry(i.tool.icon), model)
  const g = new THREE.Group(), d = defOf(i.state), put = (s: number, x: number, y: number, z: number) => { const m = new THREE.Mesh(quadGeometry(blockMesh(s)), block); m.position.set(x, y, z); m.frustumCulled = false; g.add(m) }
  if (d.shape === 'door') { for (let c = 0; c < 2; c++) for (let r = 0; r < 4; r++) put(i.state | (c << 3) | (r << 4), c - 1, r - 2, -0.1); g.scale.setScalar(0.35) }
  else if (d.shape === 'trapdoor') { for (let c = 0; c < 2; c++) for (let r = 0; r < 2; r++) put(i.state | (c << 3) | (r << 4), c - 1, -0.9, r - 1); g.scale.setScalar(0.5) }
  else if (d.shape === 'text') return itemMesh('enamel_yellow_slab', block, model)
  else put(d.shape === 'button' || d.shape === 'lever' ? i.state | 2 : i.state, -0.5, -0.5, -0.5)
  const o = new THREE.Group(); o.add(g); return o
}
export function freeMesh(o: THREE.Object3D | null) { if (!o) return; o.removeFromParent(); o.traverse((m) => (m as THREE.Mesh).geometry?.dispose()) }

/** Items lying in the world. Everyone simulates the same throw. */
export class DropsView {
  private v = new Map<number, { o: THREE.Object3D; d: Drop; y: number; rest: boolean; t: number }>()
  constructor(private r: Renderer, private block: THREE.Material, private model: THREE.Material) {}
  update(dt: number, drops: Map<number, Drop>, w: World, me: { x: number; y: number; z: number }, pid: number, take: (d: number) => void) {
    for (const [k, e] of this.v) if (!drops.has(k)) { freeMesh(e.o); this.v.delete(k) }
    for (const [k, d] of drops) {
      if (Date.now() - d.at > 300000) { drops.delete(k); continue }
      let e = this.v.get(k)
      if (!e) { const o = itemMesh(d.id, this.block, this.model); if (!o) { drops.delete(k); continue } o.scale.setScalar(0.42); this.r.models.add(o); this.v.set(k, (e = { o, d: { ...d }, y: d.y, rest: false, t: 0 })) }
      e.t += dt
      const q = e.d
      if (!e.rest) {
        q.vy -= 40 * dt
        for (const a of ['x', 'z', 'y'] as const) { const n = { x: q.x, y: q.y, z: q.z }; n[a] += (a === 'x' ? q.vx : a === 'y' ? q.vy : q.vz) * dt; if (!overlaps(w, n.x, n.y, n.z, 0.18, 0.36)) q[a] = n[a]; else if (a === 'y') { if (q.vy < 0) { q.vx *= 0.8; q.vz *= 0.8; if (Math.hypot(q.vx, q.vz) < 0.3) e.rest = true } q.vy = 0 } else if (a === 'x') q.vx = 0; else q.vz = 0 }
      } else if (!overlaps(w, q.x, q.y - 0.05, q.z, 0.18, 0.36)) e.rest = false
      e.o.position.set(q.x, q.y + 0.35 + Math.sin(e.t * 2.4) * 0.07, q.z); e.o.rotation.y = e.t * 1.4
      const dist = Math.hypot(q.x - me.x, q.y - me.y - 1, q.z - me.z)
      if (e.t > (d.by === pid ? 1.6 : 0.5) && dist < 2.4) { e.t = -1; take(k) }
    }
  }
}
/** Wireframe around the block under the crosshair, following its real shape. */
export function outlineFor(s: number, mask: number, color: number, wide: boolean) {
  const p: number[] = [], e = 0.004
  for (const b of boxesOf(s, mask)) {
    const [x0, y0, z0, x1, y1, z1] = [b[0] / 16 - e, b[1] / 16 - e, b[2] / 16 - e, b[3] / 16 + e, b[4] / 16 + e, b[5] / 16 + e]
    const c = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]]
    for (const [a, d] of [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]]) p.push(...c[a], ...c[d])
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity: wide ? 1 : 0.55, depthWrite: false })); l.renderOrder = 8
  return l
}
