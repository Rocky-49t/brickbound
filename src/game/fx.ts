import * as THREE from 'three'
import { defOf, variantOf, ROT_DIR, DIR6, boxesOf } from '../content/blocks'
import { paintTiles, tileColor } from '../content/textures'
import { paintSprite } from '../content/sprites'
import { hdSprite } from '../content/hd'
import { blockMesh } from '../engine/mesher'
import { flowAt, fluidAt, overlaps } from '../engine/physics'
import { quadGeometry, type Renderer } from '../engine/render/renderer'
import * as S from '../engine/render/shaders'
import { keyPos, type World } from '../engine/world'
import type { MetaMap } from '../net/codec'
import type { Drop } from '../net/session'
import { carvedMesh } from './carved'
import { flatTile, hasArt, isCarved, itemInfo } from './items'
import { toolGeometry } from './toolmodels'

/** The chosen interface style's font and corners, for names and speech bubbles. */
function look() { const s = getComputedStyle(document.documentElement); return { font: s.getPropertyValue('--font').trim() || '"Rubik Variable", system-ui, sans-serif', pixel: document.documentElement.dataset.style === 'pixel', square: ['pixel', 'blueprint'].includes(document.documentElement.dataset.style ?? '') } }

export function textTexture(text: string, o: { size?: number; color?: string; bg?: string; max?: number; bold?: boolean; outline?: boolean; ui?: boolean } = {}) {
  const L = o.ui ? look() : null
  const px = o.size ?? 44, c = document.createElement('canvas'), g = c.getContext('2d')!, font = `${o.bold === false ? 500 : 700} ${px}px ${L?.font ?? '"Rubik Variable", system-ui, sans-serif'}`
  g.font = font
  const lines: string[] = [], max = o.max ?? 900
  for (const para of text.split('\n')) { let l = ''; for (const w of para.split(' ')) { const t = l ? l + ' ' + w : w; if (g.measureText(t).width > max && l) { lines.push(l); l = w } else l = t } lines.push(l) }
  const pad = o.bg ? px * 0.42 : px * 0.18, w = Math.min(max + 40, Math.max(...lines.map((l) => g.measureText(l).width))) + pad * 2, h = lines.length * px * 1.2 + pad * 1.4
  c.width = Math.ceil(w); c.height = Math.ceil(h)
  g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'
  if (o.bg) { g.fillStyle = o.bg; g.beginPath(); g.roundRect(0, 0, w, h, L?.square ? 0 : px * 0.35); g.fill() }
  lines.forEach((l, i) => { const y = pad * 0.7 + px * 1.2 * (i + 0.5) + px * 0.05; if (o.outline) { g.lineWidth = px * 0.16; g.lineJoin = 'round'; g.strokeStyle = 'rgba(10,12,18,.85)'; g.strokeText(l, w / 2, y) } g.fillStyle = o.color ?? '#fff'; g.fillText(l, w / 2, y) })
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4
  return { t, w: c.width, h: c.height }
}
const card = new THREE.PlaneGeometry(1, 1)
/** Text that always faces the camera. Sizes in the drawing are pixels; `unit` is blocks per pixel. */
export class Label extends THREE.Mesh<THREE.PlaneGeometry, THREE.RawShaderMaterial> {
  px: [number, number]
  constructor(r: Renderer, private c: { t: THREE.Texture; w: number; h: number }, unit: number) {
    c.t.colorSpace = THREE.NoColorSpace; c.t.premultiplyAlpha = true; c.t.generateMipmaps = true; c.t.minFilter = THREE.LinearMipmapLinearFilter
    super(card, r.labelMaterial(c.t)); this.px = [c.w, c.h]; this.size(unit); this.frustumCulled = false; r.overlay.add(this)
  }
  size(unit: number) { this.scale.set(this.px[0] * unit, this.px[1] * unit, 1) }
  set opacity(v: number) { this.material.uniforms.uOpacity.value = v }
  free() { this.removeFromParent(); this.c.t.dispose(); this.material.dispose() }
}
/** A speech bubble with a small tail. */
export function bubble(r: Renderer, text: string, unit: number) {
  const L = look(), px = L.pixel ? 40 : 34, c = document.createElement('canvas'), g = c.getContext('2d')!, font = `500 ${px}px ${L.font}`, max = 420, lines: string[] = []
  g.font = font
  let l = ''; for (const w of text.split(' ')) { const t = l ? l + ' ' + w : w; if (g.measureText(t).width > max && l) { lines.push(l); l = w } else l = t } lines.push(l)
  const w = Math.min(max + 60, Math.max(36, ...lines.map((q) => g.measureText(q).width))) + 44, h = lines.length * px * 1.22 + 26, tail = 16
  c.width = Math.ceil(w); c.height = Math.ceil(h + tail)
  g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffffff'
  g.beginPath(); g.roundRect(0, 0, w, h, L.square ? 0 : Math.min(26, h / 2)); g.moveTo(w / 2 - 13, h - 1); g.lineTo(w / 2, h + tail); g.lineTo(w / 2 + 13, h - 1); g.fill()
  g.fillStyle = '#16181f'; lines.forEach((q, i) => g.fillText(q, w / 2, 13 + px * 1.22 * (i + 0.5) + 1))
  return new Label(r, { t: new THREE.CanvasTexture(c), w: c.width, h: c.height }, unit)
}
export const nameTag = (r: Renderer, text: string, unit: number, color = '#fff') => new Label(r, textTexture(text, { size: 42, bg: 'rgba(16,18,26,.62)', color, ui: true }), unit)
export function freeSprite(s: THREE.Object3D | null | undefined) { if (!s) return; if (s instanceof Label) return s.free(); s.removeFromParent(); const m = (s as THREE.Mesh).material as THREE.MeshBasicMaterial; m.map?.dispose(); m.dispose() }

/** Text on signs and floating labels. */
export class Signs {
  private group = new THREE.Group()
  private made = new Map<number, { sig: string; o: THREE.Object3D; p: THREE.Vector3 }>()
  constructor(private r: Renderer) { r.root.add(this.group) }
  sync(meta: MetaMap, w: World) {
    for (const [k, e] of this.made) if (!meta.get(k)?.text) { freeSprite(e.o); this.made.delete(k) }
    for (const [k, m] of meta) {
      if (!m.text) continue
      const [x, y, z] = keyPos(k)
      if (!w.has(x, z)) continue
      const s = w.get(x, y, z), d = defOf(s), sig = JSON.stringify(m) + s
      if (this.made.get(k)?.sig === sig) continue
      freeSprite(this.made.get(k)?.o)
      let o: THREE.Object3D
      if (d.shape === 'sign') {
        const v = variantOf(s), dir = DIR6[ROT_DIR[v & 3]], { t, w: tw, h: th } = textTexture(m.text, { size: 52, color: m.color ?? '#33241a', max: 420, ui: true })
        const k2 = Math.min(0.9 / tw, 0.52 / th)
        const p = new THREE.Mesh(new THREE.PlaneGeometry(tw * k2, th * k2), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }))
        const off = v & 4 ? -0.43 : 0.012
        p.position.set(x + 0.5 + dir[0] * off, y + (v & 4 ? 0.5 : 0.69), z + 0.5 + dir[2] * off); p.rotation.y = Math.atan2(dir[0], dir[2]); p.renderOrder = 12
        o = p
      } else { o = new Label(this.r, textTexture(m.text, { size: 60, color: m.color ?? '#ffffff', outline: true, ui: true }), 0.0055 * w.scale * (m.size ?? 2)); o.position.set(x + 0.5, y + 0.5, z + 0.5) }
      if (!(o instanceof Label)) this.group.add(o)
      this.made.set(k, { sig, o, p: o.position })
    }
  }
  /** The lettering follows the look of the interface. */
  redo(meta: MetaMap, w: World) { for (const e of this.made.values()) freeSprite(e.o); this.made.clear(); this.sync(meta, w) }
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
    this.pts = new THREE.Points(this.geo, r.raw(S.POINT_VS, S.POINT_FS)); this.pts.frustumCulled = false; this.pts.renderOrder = 6; r.root.add(this.pts)
  }
  emit(x: number, y: number, z: number, rgb: number[], n: number, spread = 0.4, up = 3, size = 0.13, light = 1, side = 3) {
    for (let i = 0; i < n; i++) {
      const k = this.head; this.head = (this.head + 1) % this.N
      const j = () => (Math.random() - 0.5) * 2, t = (0.75 + Math.random() * 0.4) * light
      this.pos.set([x + j() * spread, y + j() * spread, z + j() * spread], k * 3); this.vel.set([j() * side, up * (0.4 + Math.random()), j() * side], k * 3)
      this.col.set([(rgb[0] / 255) ** 2.2 * t, (rgb[1] / 255) ** 2.2 * t, (rgb[2] / 255) ** 2.2 * t, size * (0.6 + Math.random() * 0.8)], k * 4); this.life[k] = 0.5 + Math.random() * 0.5
    }
    this.live = 1.2
  }
  /** A lick of fire. */
  flame(x: number, y: number, z: number, r: number) { const k = Math.random(); this.emit(x, y, z, k < 0.4 ? [255, 210, 80] : k < 0.8 ? [255, 130, 40] : [90, 80, 80], 1, r, 2.4, 0.15, k < 0.8 ? 2.2 : 0.7) }
  /** Bits flying off the face being dug into. */
  chip(x: number, y: number, z: number, dir: number, s: number, light: number) { const n = DIR6[dir], c = this.colors(s); const p = [x + 0.5 + n[0] * 0.55, y + 0.5 + n[1] * 0.55, z + 0.5 + n[2] * 0.55]; this.emit(p[0], p[1], p[2], c, 2, 0.32, 1.4, 0.07, light) }
  private colors(s: number) { return tileColor(defOf(s).side) }
  /** Bits of a broken block, `n` blocks wide. */
  block(x: number, y: number, z: number, s: number, light: number, n = 1) { const k = Math.sqrt(n); this.emit(x + n / 2, y + n / 2, z + n / 2, tileColor(defOf(s).side), n < 1 ? 7 : 14 * n, 0.4 * n, 3.4 * k, 0.13 * k, light, 3 * k) }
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

// Flat pictures become thin pixel models, one block wide and a sixteenth thick.
const pixels = new Map<string, THREE.BufferGeometry>()
let fineItems = false
/** Whether flat items are drawn finely, for the realistic pack. */
export function fineSprites(on: boolean) { if (on === fineItems) return; fineItems = on; pixels.clear() }
const HI = 32
/** A flat item as a thin, softly rounded model. */
function fineGeometry(px: Uint8Array | Uint8ClampedArray) {
  const t = hdSprite(px, HI), pos: number[] = [], nor: number[] = [], col: number[] = [], on = (x: number, y: number) => x >= 0 && y >= 0 && x < HI && y < HI && t.rgba[(y * HI + x) * 4 + 3] > 120, c = new THREE.Color(), T = 0.55 / 16
  const quad = (n: number[], ...p: number[][]) => { for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...p[i]); nor.push(...n); col.push(c.r, c.g, c.b) } }
  // Corners take the average of the pixels around them, so the picture runs smoothly over the model.
  const corner = (X: number, Y: number) => { let n = 0; const v = [0, 0, 0, 0, 0]; for (const [x, y] of [[X - 1, Y - 1], [X, Y - 1], [X - 1, Y], [X, Y]]) if (on(x, y)) { const i = (y * HI + x) * 4; n++; for (let k = 0; k < 3; k++) v[k] += t.rgba[i + k]; v[3] += t.bump[i] / 127.5 - 1; v[4] += t.bump[i + 1] / 127.5 - 1 } return v.map((q) => q / (n || 1)) }
  const face = (z: number, ...p: [number, number][]) => { const q = p.map(([X, Y]) => corner(X, Y)); for (const i of [0, 1, 2, 0, 2, 3]) { const [r, g, b, nx, ny] = q[i]; c.setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace); pos.push(p[i][0] / HI - 0.5, 0.5 - p[i][1] / HI, z); nor.push(nx, ny, Math.sign(z) * Math.sqrt(Math.max(0.05, 1 - nx * nx - ny * ny))); col.push(c.r, c.g, c.b) } }
  for (let y = 0; y < HI; y++) for (let x = 0; x < HI; x++) {
    if (!on(x, y)) continue
    const i = (y * HI + x) * 4, x0 = x / HI - 0.5, x1 = x0 + 1 / HI, y1 = 0.5 - y / HI, y0 = y1 - 1 / HI
    face(T, [x, y + 1], [x + 1, y + 1], [x + 1, y], [x, y]); face(-T, [x + 1, y + 1], [x, y + 1], [x, y], [x + 1, y])
    c.setRGB(t.rgba[i] / 255, t.rgba[i + 1] / 255, t.rgba[i + 2] / 255, THREE.SRGBColorSpace)
    if (!on(x - 1, y)) quad([-1, 0, 0], [x0, y0, -T], [x0, y0, T], [x0, y1, T], [x0, y1, -T])
    if (!on(x + 1, y)) quad([1, 0, 0], [x1, y0, T], [x1, y0, -T], [x1, y1, -T], [x1, y1, T])
    if (!on(x, y - 1)) quad([0, 1, 0], [x0, y1, T], [x1, y1, T], [x1, y1, -T], [x0, y1, -T])
    if (!on(x, y + 1)) quad([0, -1, 0], [x0, y0, -T], [x1, y0, -T], [x1, y0, T], [x0, y0, T])
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  return g
}
function pixelGeometry(key: string, px: Uint8Array | Uint8ClampedArray) {
  let g = pixels.get(key)
  if (g) return g
  if (fineItems) { g = fineGeometry(px); g.userData.shared = true; pixels.set(key, g); return g }
  const pos: number[] = [], nor: number[] = [], col: number[] = [], on = (x: number, y: number) => x >= 0 && y >= 0 && x < 16 && y < 16 && px[(y * 16 + x) * 4 + 3] > 100, t = new THREE.Color(), T = 0.55 / 16
  const quad = (n: number[], ...p: number[][]) => { for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...p[i]); nor.push(...n); col.push(t.r, t.g, t.b) } }
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    if (!on(x, y)) continue
    const i = (y * 16 + x) * 4, x0 = x / 16 - 0.5, x1 = x0 + 1 / 16, y1 = 0.5 - y / 16, y0 = y1 - 1 / 16
    t.setRGB(px[i] / 255, px[i + 1] / 255, px[i + 2] / 255, THREE.SRGBColorSpace)
    quad([0, 0, 1], [x0, y0, T], [x1, y0, T], [x1, y1, T], [x0, y1, T]); quad([0, 0, -1], [x1, y0, -T], [x0, y0, -T], [x0, y1, -T], [x1, y1, -T])
    if (!on(x - 1, y)) quad([-1, 0, 0], [x0, y0, -T], [x0, y0, T], [x0, y1, T], [x0, y1, -T])
    if (!on(x + 1, y)) quad([1, 0, 0], [x1, y0, T], [x1, y0, -T], [x1, y1, -T], [x1, y1, T])
    if (!on(x, y - 1)) quad([0, 1, 0], [x0, y1, T], [x1, y1, T], [x1, y1, -T], [x0, y1, -T])
    if (!on(x, y + 1)) quad([0, -1, 0], [x0, y0, -T], [x1, y0, -T], [x1, y0, T], [x0, y0, T])
  }
  g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.userData.shared = true; pixels.set(key, g)
  return g
}
/** A mesh for anything that can sit in a hand or on the ground. */
export function itemMesh(id: string, block: THREE.Material, model: THREE.Material): THREE.Object3D | null {
  const i = itemInfo(id); if (!i) return null
  if (i.tool) return new THREE.Mesh(toolGeometry(i.tool.icon), model)
  if (isCarved(id)) return carvedMesh(id, block)
  const ft = flatTile(i), art = hasArt(id)
  if (art || ft >= 0) { const m = new THREE.Mesh(pixelGeometry(id, art ? paintSprite(id) : paintTiles()[ft]), model), o = new THREE.Group(); o.add(m); o.userData.flat = true; return o }
  const g = new THREE.Group(), d = defOf(i.state), put = (s: number, x: number, y: number, z: number) => { const m = new THREE.Mesh(quadGeometry(blockMesh(s)), block); m.position.set(x, y, z); m.frustumCulled = false; g.add(m) }
  if (d.shape === 'door') { for (let c = 0; c < 2; c++) for (let r = 0; r < 4; r++) put(i.state | (c << 3) | (r << 4), c - 1, r - 2, -0.1); g.scale.setScalar(0.35) }
  else if (d.shape === 'door1') { put(i.state, -0.5, -1, -0.1); put(i.state | 16, -0.5, 0, -0.1); g.scale.setScalar(0.6) }
  else if (d.shape === 'bed') { put(i.state, -0.5, -0.3, -1); put(i.state | 4, -0.5, -0.3, 0); g.scale.setScalar(0.6) }
  else if (d.shape === 'trapdoor') { for (let c = 0; c < 2; c++) for (let r = 0; r < 2; r++) put(i.state | (c << 3) | (r << 4), c - 1, -0.9, r - 1); g.scale.setScalar(0.5) }
  else if (d.shape === 'text') return itemMesh('enamel_yellow_slab', block, model)
  else put(d.shape === 'button' || d.shape === 'lever' ? i.state | 2 : i.state, -0.5, -0.5, -0.5)
  const o = new THREE.Group(); o.add(g); return o
}
export function freeMesh(o: THREE.Object3D | null) { if (!o) return; o.removeFromParent(); o.traverse((m) => { const g = (m as THREE.Mesh).geometry; if (g && !g.userData.shared) g.dispose() }) }

const STEP = 1 / 60
/** Items lying in the world. Everyone simulates the same throw. */
export class DropsView {
  private v = new Map<number, { o: THREE.Object3D; d: Drop; from: [number, number, number]; rest: boolean; t: number; due: number }>()
  constructor(private r: Renderer, private block: THREE.Material, private model: THREE.Material) {}
  /** Builds every model anew, after the texture pack changed. */
  redo() { for (const e of this.v.values()) freeMesh(e.o); this.v.clear() }
  update(dt: number, drops: Map<number, Drop>, w: World, me: { x: number; y: number; z: number }, pid: number, wants: (d: Drop) => boolean, take: (d: number) => void) {
    const S = w.scale
    for (const [k, e] of this.v) if (!drops.has(k)) { freeMesh(e.o); this.v.delete(k) }
    for (const [k, d] of drops) {
      if (Date.now() - d.at > 300000) { drops.delete(k); continue }
      let e = this.v.get(k)
      if (!e) { const o = itemMesh(d.id, this.block, this.model); if (!o) { drops.delete(k); continue } o.scale.setScalar((o.userData.flat ? 0.4 : 0.25) * S); this.r.models.add(o); this.v.set(k, (e = { o, d: { ...d }, from: [d.x, d.y, d.z], rest: false, t: 0, due: 0 })) }
      e.t += dt
      const q = e.d
      if (!e.rest) {
        if (!w.has(Math.floor(q.x), Math.floor(q.z))) continue
        // Steps of equal length: an item has to come to rest at the same spot for everyone, however fast their computer draws.
        for (e.due = Math.min(e.due + dt, 0.5); e.due >= STEP && !e.rest; e.due -= STEP) { e.from = [q.x, q.y, q.z]; e.rest = this.slide(q, w, S) }
      } else if (!overlaps(w, q.x, q.y - 0.05, q.z, 0.1 * S, 0.2 * S)) e.rest = false
      const k1 = e.rest ? 1 : e.due / STEP, at = (a: number, b: number) => a + (b - a) * k1
      e.o.position.set(at(e.from[0], q.x), at(e.from[1], q.y) + (0.2 + Math.sin(e.t * 2.4) * 0.04) * S, at(e.from[2], q.z)); e.o.rotation.y = e.t * 1.4
      const dist = Math.hypot(q.x - me.x, q.y - me.y - 0.6 * S, q.z - me.z)
      if (e.t > (d.by === pid ? 1.6 : 0.5) && dist < 1.5 * S && wants(d)) { e.t = -1; take(k) }
    }
  }
  /** One step of a thrown item. Returns whether it has come to rest. */
  private slide(q: Drop, w: World, S: number) {
    const dt = STEP
    let rest = false
    const wet = fluidAt(w, q.x, q.y + 0.1 * S, q.z)
    if (wet) { const [fx, fz] = flowAt(w, q.x, q.y + 0.1, q.z); q.vy += ((fluidAt(w, q.x, q.y + 0.3 * S, q.z) ? 1.6 : 0) * S - q.vy) * Math.min(1, dt * 4); q.vx += (fx * 1.4 * S - q.vx) * Math.min(1, dt * 2); q.vz += (fz * 1.4 * S - q.vz) * Math.min(1, dt * 2) } else q.vy -= 20 * S * dt
    for (const a of ['x', 'z', 'y'] as const) { const n = { x: q.x, y: q.y, z: q.z }; n[a] += (a === 'x' ? q.vx : a === 'y' ? q.vy : q.vz) * dt; if (!overlaps(w, n.x, n.y, n.z, 0.1 * S, 0.2 * S)) q[a] = n[a]; else if (a === 'y') { if (q.vy < 0) { q.vx *= 0.8; q.vz *= 0.8; if (Math.hypot(q.vx, q.vz) < 0.3) rest = true } q.vy = 0 } else if (a === 'x') q.vx = 0; else q.vz = 0 }
    return rest
  }
}
/** Wireframe around the block under the crosshair, following its real shape. */
export const outlineFor = (s: number, mask: number, color: number, wide: boolean) => outlineBoxes(boxesOf(s, mask), color, wide ? 1 : 0.55)
/** A frame around each box, given in sixteenths. */
export function outlineBoxes(boxes: readonly (readonly number[])[], color: number, opacity: number) {
  const p: number[] = [], e = 0.004
  for (const b of boxes) {
    const [x0, y0, z0, x1, y1, z1] = [b[0] / 16 - e, b[1] / 16 - e, b[2] / 16 - e, b[3] / 16 + e, b[4] / 16 + e, b[5] / 16 + e]
    const c = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]]
    for (const [a, d] of [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]]) p.push(...c[a], ...c[d])
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false })); l.renderOrder = 8
  return l
}
