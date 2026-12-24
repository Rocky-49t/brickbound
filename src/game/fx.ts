import * as THREE from 'three'
import { defOf, variantOf, ROT_DIR, DIR6, boxesOf } from '../content/blocks'
import { paintTiles, tileColor } from '../content/textures'
import { paintSprite } from '../content/sprites'
import type { HdTile } from '../content/hd'
import { flagSprite } from '../content/flags'
import { hdSprite } from '../content/hditems'
import type { Pack } from '../engine/render/pack'
import { readTag, tagsIn, type Tag } from '../engine/fine'
import { blockMesh } from '../engine/mesher'
import { flowAt, fluidAt, overlaps } from '../engine/physics'
import type { Carried } from '../motion/carry'
import { gunLook, UNIT } from '../weapons/gunlook'
import { gunId, readGun, type Gun } from '../weapons/guns'
import { boxGeometry, PX } from '../engine/render/figure'
import { quadGeometry, type Renderer } from '../engine/render/renderer'
import * as S from '../engine/render/shaders'
import { inYard, keyPos, type World } from '../engine/world'
import type { Rigs } from '../motion/rigs'
import type { MetaMap } from '../net/codec'
import type { Drop } from '../net/session'
import { carvedMesh } from './carved'
import { flatTile, hasArt, isCarved, isFlag, itemInfo } from './items'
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

/** Where something hangs on a thing that moves, in the coordinates of the yard. */
export interface Aboard { at: [number, number, number]; turn: THREE.Quaternion }
export const boarded = (o: THREE.Object3D): Aboard | undefined => (inYard(o.position.x) ? { at: [o.position.x, o.position.y, o.position.z], turn: o.quaternion.clone() } : undefined)
const ofRig = new THREE.Quaternion()
/** Takes it along with what it hangs on. */
export function ride(o: THREE.Object3D, b: Aboard | undefined, rigs: Rigs) { if (!b) return; const r = rigs.at(b.at[0], b.at[2]); if (r) { o.position.set(...r.real(...b.at)); o.quaternion.copy(ofRig.set(...r.O)).multiply(b.turn) } }
/** Text on signs and floating labels. */
export class Signs {
  private group = new THREE.Group()
  private made = new Map<string, { sig: string; o: THREE.Object3D; p: THREE.Vector3; far: number; on?: Aboard }>()
  constructor(private r: Renderer) { r.root.add(this.group) }
  /** Are there words on anything small? */
  get small() { for (const k of this.made.keys()) if (k.includes('/')) return true; return false }
  sync(meta: MetaMap, w: World) {
    const seen = new Set<string>()
    for (const [k, m] of meta) {
      const label = m.cfg?.label; if (!m.text && !label && !m.bits?.includes('~')) continue
      const [x, y, z] = keyPos(k)
      if (!w.has(x, z)) continue
      if (label) { const s = w.get(x, y, z); if (defOf(s).key === 'gauge') { seen.add(String(k)); this.gauge(String(k), String(label), s, x, y, z) } }
      else if (m.text) { seen.add(String(k)); this.one(String(k), m, w.get(x, y, z), x, y, z, 1, w) }
      else for (const q of tagsIn(m.bits)) { const t = readTag(q.p.t); if (t.text) { const id = `${k}/${q.x},${q.y},${q.z}`; seen.add(id); this.one(id, t, q.p.s, x + q.x / 16, y + q.y / 16, z + q.z / 16, q.n / 16, w) } }
    }
    for (const [k, e] of this.made) if (!seen.has(k)) { freeSprite(e.o); this.made.delete(k) }
  }
  /** The small words below the scale of a gauge. */
  private gauge(k: string, text: string, s: number, x: number, y: number, z: number) {
    const sig = `${text}|${s}`; if (this.made.get(k)?.sig === sig) return
    freeSprite(this.made.get(k)?.o)
    const v = Math.min(5, variantOf(s) & 7), n = new THREE.Vector3(...DIR6[v]), up = v === 2 || v === 3 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0), { t, w: tw, h: th } = textTexture(text, { size: 48, color: '#ffe9b0', max: 700, outline: true, ui: true }), k2 = Math.min(0.96 / tw, 0.27 / th)
    const p = new THREE.Mesh(new THREE.PlaneGeometry(tw * k2, th * k2), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }))
    p.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(up, n), up, n)); p.position.set(x + 0.5, y + 0.5, z + 0.5).addScaledVector(n, -0.29).addScaledVector(up, -0.34); p.renderOrder = 12
    this.group.add(p); this.made.set(k, { sig, o: p, p: p.position, far: 40, on: boarded(p) })
  }
  /** One sign with its corner at x, y, z, `K` times the size of a block. */
  private one(k: string, m: Tag, s: number, x: number, y: number, z: number, K: number, w: World) {
    {
      const d = defOf(s), sig = `${m.text}|${m.color}|${m.size}|${s}`
      if (this.made.get(k)?.sig === sig) return
      freeSprite(this.made.get(k)?.o)
      let o: THREE.Object3D
      if (d.shape === 'sign') {
        const v = variantOf(s), dir = DIR6[ROT_DIR[v & 3]], { t, w: tw, h: th } = textTexture(m.text!, { size: 52, color: m.color ?? '#33241a', max: 420, ui: true })
        const k2 = Math.min(0.9 / tw, 0.52 / th) * K
        const p = new THREE.Mesh(new THREE.PlaneGeometry(tw * k2, th * k2), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }))
        const off = v & 4 ? -0.43 : 0.012
        p.position.set(x + (0.5 + dir[0] * off) * K, y + (v & 4 ? 0.5 : 0.69) * K, z + (0.5 + dir[2] * off) * K); p.rotation.y = Math.atan2(dir[0], dir[2]); p.renderOrder = 12
        o = p
      } else if (d.shape === 'grave') { // cut into the stone
        const dir = DIR6[ROT_DIR[variantOf(s) & 3]], name = m.text!.length > 34 ? m.text!.slice(0, 33) + '…' : m.text!, { t, w: tw, h: th } = textTexture(name, { size: 46, color: '#24272d', max: 300, ui: true }), k2 = Math.min(0.56 / tw, 0.34 / th) * K
        const p = new THREE.Mesh(new THREE.PlaneGeometry(tw * k2, th * k2), new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 0.86, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }))
        p.position.set(x + (0.5 + dir[0] * 0.195) * K, y + 0.56 * K, z + (0.5 + dir[2] * 0.195) * K); p.rotation.y = Math.atan2(dir[0], dir[2]); p.renderOrder = 12
        o = p
      } else { o = new Label(this.r, textTexture(m.text!, { size: 60, color: m.color ?? '#ffffff', outline: true, ui: true }), 0.0055 * w.scale * (m.size ?? 2) * K); o.position.set(x + 0.5 * K, y + 0.5 * K, z + 0.5 * K) }
      if (!(o instanceof Label)) this.group.add(o)
      this.made.set(k, { sig, o, p: o.position, far: 140 * Math.sqrt(K), on: boarded(o) })
    }
  }
  /** The lettering follows the look of the interface. */
  redo(meta: MetaMap, w: World) { for (const e of this.made.values()) freeSprite(e.o); this.made.clear(); this.sync(meta, w) }
  cull(c: THREE.Vector3, rigs: Rigs) { for (const e of this.made.values()) { ride(e.o, e.on, rigs); e.o.visible = e.p.distanceTo(c) < e.far } }
}

export { Particles } from './particles'

// Flat pictures become thin pixel models, one block wide and a sixteenth thick.
const pixels = new Map<string, THREE.BufferGeometry>()
let pack: Pack | null = null
/** Whether flat items are drawn finely, with the realistic pack. */
export function fineSprites(p: Pack | null) { if (p?.full === pack?.full) return; pack = p; pixels.clear() }
/** The picture of a flat block out of the pack, `n` pixels a side. */
function fromPack(p: Pack, tile: number, n: number): HdTile {
  const Z = p.size, B = tile * Z * Z * 4, k = Math.max(1, Z / n), o = { rgba: new Uint8Array(n * n * 4), bump: new Uint8Array(n * n * 4) }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const sum = [0, 0, 0, 0, 0, 0, 0, 0]; let w = 0
    for (let q = 0; q < k; q++) for (let r = 0; r < k; r++) { const i = B + ((Z - 1 - Math.floor(y * Z / n + q)) * Z + Math.floor(x * Z / n + r)) * 4, a = p.color[i + 3] > 20 ? 1 : 0; w += a; sum[3] += a * 255; for (let c = 0; c < 8; c++) if (c !== 3) sum[c] += a * (c < 4 ? p.color[i + c] : p.bump[i + c - 4]) }
    const j = (y * n + x) * 4; o.rgba[j + 3] = sum[3] / (k * k); for (let c = 0; c < 8; c++) if (c !== 3) (c < 4 ? o.rgba : o.bump)[j + (c & 3)] = sum[c] / (w || 1)
  }
  return o
}
/** A flat item as a softly rounded model: it bulges where the picture says it is high, and its outline runs smoothly. */
function fineGeometry(t: HdTile, n: number) {
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < n && y < n && t.rgba[(y * n + x) * 4 + 3] > 120, W = n + 1, T = 0.55 / 16
  const X = new Float32Array(W * W), Y = new Float32Array(W * W), used = new Int32Array(W * W).fill(-1), lines: [number, number][] = []
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { X[y * W + x] = x / n - 0.5; Y[y * W + x] = 0.5 - y / n }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (on(x, y)) { const a = y * W + x; if (!on(x, y - 1)) lines.push([a, a + 1]); if (!on(x + 1, y)) lines.push([a + 1, a + 1 + W]); if (!on(x, y + 1)) lines.push([a + 1 + W, a + W]); if (!on(x - 1, y)) lines.push([a + W, a]) }
  // The steps of the pixels are pulled straight.
  for (let pass = 0; pass < 3; pass++) {
    const sx = new Map<number, [number, number, number]>(); for (const [a, b] of lines) for (const [p, q] of [[a, b], [b, a]]) { const s = sx.get(p) ?? [0, 0, 0]; s[0] += X[q]; s[1] += Y[q]; s[2]++; sx.set(p, s) }
    for (const [p, s] of sx) { X[p] = X[p] * 0.4 + (s[0] / s[2]) * 0.6; Y[p] = Y[p] * 0.4 + (s[1] / s[2]) * 0.6 }
  }
  const pos: number[] = [], nor: number[] = [], col: number[] = [], cell: number[] = [], idx: number[] = [], c = new THREE.Color(), deep = new Float32Array(W * W)
  const vertex = (x: number, y: number) => {
    const at = y * W + x; if (used[at] >= 0) return used[at]
    const v = [0, 0, 0, 0, 0, 0, 0]; let k = 0
    for (const [i, j] of [[x - 1, y - 1], [x, y - 1], [x - 1, y], [x, y]]) if (on(i, j)) { const q = (j * n + i) * 4; k++; for (let m = 0; m < 3; m++) v[m] += t.rgba[q + m]; for (let m = 0; m < 4; m++) v[3 + m] += t.bump[q + m] }
    const nx = v[3] / k / 127.5 - 1, ny = v[4] / k / 127.5 - 1, nz = Math.sqrt(Math.max(0.05, 1 - nx * nx - ny * ny)), z = (deep[at] = T * (k < 4 ? 0.45 : 0.5 + (v[5] / k / 255) * 0.95)); c.setRGB(v[0] / k / 255, v[1] / k / 255, v[2] / k / 255, THREE.SRGBColorSpace)
    used[at] = pos.length / 3
    for (const s of [1, -1]) { pos.push(X[at], Y[at], z * s); nor.push(nx, ny, nz * s); col.push(c.r, c.g, c.b); cell.push(Math.min(0.74, v[6] / k / 255), 0, 64 * 9, 1) }
    return used[at]
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (on(x, y)) { const a = vertex(x, y + 1), b = vertex(x + 1, y + 1), d = vertex(x + 1, y), e = vertex(x, y); idx.push(a, b, d, a, d, e, b + 1, a + 1, e + 1, b + 1, e + 1, d + 1) }
  for (const [a, b] of lines) {
    const dx = X[b] - X[a], dy = Y[b] - Y[a], l = Math.hypot(dx, dy) || 1, i = pos.length / 3, u = used[a] * 3
    for (const [p, s] of [[a, 1], [b, 1], [b, -1], [a, -1]]) { pos.push(X[p], Y[p], deep[p] * s); nor.push(-dy / l, dx / l, 0); col.push(col[u], col[u + 1], col[u + 2]); cell.push(0.15, 0, 64 * 9, 1) }
    idx.push(i, i + 2, i + 1, i, i + 3, i + 2)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('cell', new THREE.Float32BufferAttribute(cell, 4)); g.setIndex(idx)
  return g
}
function pixelGeometry(id: string, tile: number, res: number) {
  const flag = isFlag(id), key = pack && !flag ? `${id}@${(res = Math.min(res, pack.size))}` : id; let g = pixels.get(key)
  if (g) return g
  if (pack && !flag) { g = fineGeometry(tile < 0 ? hdSprite(paintSprite(id), res, id) : fromPack(pack, tile, res), res); g.userData.shared = true; pixels.set(key, g); return g }
  const N = flag ? 32 : 16, px = flag ? flagSprite(id, 32) : tile < 0 ? paintSprite(id) : paintTiles()[tile]
  const pos: number[] = [], nor: number[] = [], col: number[] = [], on = (x: number, y: number) => x >= 0 && y >= 0 && x < N && y < N && px[(y * N + x) * 4 + 3] > 100, t = new THREE.Color(), T = 0.55 / 16
  const quad = (n: number[], ...p: number[][]) => { for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...p[i]); nor.push(...n); col.push(t.r, t.g, t.b) } }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (!on(x, y)) continue
    const i = (y * N + x) * 4, x0 = x / N - 0.5, x1 = x0 + 1 / N, y1 = 0.5 - y / N, y0 = y1 - 1 / N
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
/** A mesh for anything that can sit in a hand or on the ground. `res` is how fine flat things are with the realistic pack. */
export function itemMesh(id: string, block: THREE.Material, model: THREE.Material, res = 32): THREE.Object3D | null {
  const i = itemInfo(id); if (!i) return null
  if (i.tool) return new THREE.Mesh(toolGeometry(i.tool.icon), model)
  if (isCarved(id)) return carvedMesh(id, block)
  { const d = readGun(id); if (d) { // true to size, with the grip at its middle
    const l = gunLook(d), m = new THREE.Mesh(gunGeometry(d), model), o = new THREE.Group(); m.scale.setScalar(UNIT / PX); o.add(m); o.userData.gun = l; return o
  } }
  const ft = flatTile(i), art = hasArt(id)
  if (art || ft >= 0) { const m = new THREE.Mesh(pixelGeometry(id, art ? -1 : ft, res), model), o = new THREE.Group(); o.add(m); o.userData.flat = true; return o }
  const g = new THREE.Group(), d = defOf(i.state), put = (s: number, x: number, y: number, z: number) => { const m = new THREE.Mesh(quadGeometry(blockMesh(s)), block); m.position.set(x, y, z); m.frustumCulled = false; g.add(m) }
  if (d.shape === 'door') { for (let c = 0; c < 2; c++) for (let r = 0; r < 4; r++) put(i.state | (c << 3) | (r << 4), c - 1, r - 2, -0.1); g.scale.setScalar(0.35) }
  else if (d.shape === 'door1') { put(i.state, -0.5, -1, -0.1); put(i.state | 16, -0.5, 0, -0.1); g.scale.setScalar(0.6) }
  else if (d.shape === 'bed') { put(i.state, -0.5, -0.3, -1); put(i.state | 4, -0.5, -0.3, 0); g.scale.setScalar(0.6) }
  else if (d.shape === 'bed2') { for (let c = 0; c < 2; c++) for (let r = 0; r < 4; r++) put(i.state | (c << 2) | (r << 3), c - 1, -0.6, r - 2); g.scale.setScalar(0.31) }
  else if (d.shape === 'trapdoor') { for (let c = 0; c < 2; c++) for (let r = 0; r < 2; r++) put(i.state | (c << 3) | (r << 4), c - 1, -0.9, r - 1); g.scale.setScalar(0.5) }
  else if (d.shape === 'text') return itemMesh('enamel_yellow_slab', block, model)
  else put(d.shape === 'button' || d.shape === 'lever' ? i.state | 2 : i.state, -0.5, -0.5, -0.5)
  const o = new THREE.Group(); o.add(g); return o
}
export function freeMesh(o: THREE.Object3D | null) { if (!o) return; o.removeFromParent(); o.traverse((m) => { const g = (m as THREE.Mesh).geometry; if (g && !g.userData.shared) g.dispose() }) }

const shapes = new Map<string, THREE.BufferGeometry>()
function gunGeometry(d: Gun) { const id = gunId({ ...d, name: undefined }); let g = shapes.get(id); if (!g) { if (shapes.size > 60) { for (const q of shapes.values()) q.dispose(); shapes.clear() } shapes.set(id, (g = boxGeometry(gunLook(d).boxes.map((b) => ({ b, c: ['', ''] }))))); g.userData.shared = true } return g }

const STEP = 1 / 60
/** Items lying in the world. Everyone simulates the same throw. */
export class DropsView {
  private v = new Map<number, { o: THREE.Object3D; d: Drop; from: [number, number, number]; rest: boolean; t: number; due: number }>()
  constructor(private r: Renderer, private block: THREE.Material, private model: THREE.Material) {}
  /** Items lying on things that move. */
  carried: Carried | null = null
  /** Builds every model anew, after the texture pack changed. */
  redo() { for (const e of this.v.values()) freeMesh(e.o); this.v.clear() }
  update(dt: number, drops: Map<number, Drop>, w: World, me: { x: number; y: number; z: number }, pid: number, wants: (d: Drop) => boolean, take: (d: number) => void) {
    const S = w.scale
    for (const [k, e] of this.v) if (!drops.has(k)) { freeMesh(e.o); this.v.delete(k) }
    for (const [k, d] of drops) {
      if (Date.now() - d.at > 300000) { drops.delete(k); continue }
      let e = this.v.get(k)
      if (!e) { const o = itemMesh(d.id, this.block, this.model); if (!o) { drops.delete(k); continue } o.scale.setScalar((o.userData.gun ? 0.85 : o.userData.flat ? 0.4 : 0.25) * S); this.r.models.add(o); this.v.set(k, (e = { o, d: { ...d }, from: [d.x, d.y, d.z], rest: false, t: 0, due: 0 })) }
      e.t += dt
      const q = e.d
      if (!e.rest) {
        if (!w.has(Math.floor(q.x), Math.floor(q.z))) continue
        // Steps of equal length: an item has to come to rest at the same spot for everyone, however fast their computer draws.
        for (e.due = Math.min(e.due + dt, 0.5); e.due >= STEP && !e.rest; e.due -= STEP) { e.from = [q.x, q.y, q.z]; e.rest = this.slide(q, w, S) }
      } else if (this.carried?.of(q)) { this.carried.lift(q); if (!this.carried.blocked(q.x, q.y - 0.05, q.z, 0.1 * S, 0.2 * S)) e.rest = false; e.from = [q.x, q.y, q.z] }
      else if (!overlaps(w, q.x, q.y - 0.05, q.z, 0.1 * S, 0.2 * S) || this.carried?.near(q)) e.rest = false
      const k1 = e.rest ? 1 : e.due / STEP, at = (a: number, b: number) => a + (b - a) * k1
      e.o.position.set(at(e.from[0], q.x), at(e.from[1], q.y) + (0.2 + Math.sin(e.t * 2.4) * 0.04) * S, at(e.from[2], q.z)); e.o.rotation.y = e.t * 1.4
      const dist = Math.hypot(q.x - me.x, q.y - me.y - 0.6 * S, q.z - me.z)
      if (e.t > (d.by === pid ? 1.6 : 0.5) && dist < 1.5 * S && wants(d)) { e.t = -1; take(k) }
    }
  }
  /** A blast sends what lies around flying, the same way for everyone. */
  push(x: number, y: number, z: number, p: number) { for (const e of this.v.values()) { const d = e.d, a = d.x - x, b = d.y + 0.4 - y, c = d.z - z, l = Math.hypot(a, b, c), far = p * 2.4 + 1; if (l > far) continue; const k = ((1 - l / far) * (4 + p * 2.4)) / (l || 1); d.vx += a * k; d.vy += Math.abs(b) * k + (1 - l / far) * 4; d.vz += c * k; if (e.rest) { e.rest = false; e.from = [d.x, d.y, d.z] } } }
  /** One step of a thrown item. Returns whether it has come to rest. */
  private slide(q: Drop, w: World, S: number) {
    const dt = STEP, from = this.carried?.lift(q)
    let rest = false
    const wet = fluidAt(w, q.x, q.y + 0.1 * S, q.z)
    if (wet) { const [fx, fz] = flowAt(w, q.x, q.y + 0.1, q.z); q.vy += ((fluidAt(w, q.x, q.y + 0.3 * S, q.z) ? 1.6 : 0) * S - q.vy) * Math.min(1, dt * 4); q.vx += (fx * 1.4 * S - q.vx) * Math.min(1, dt * 2); q.vz += (fz * 1.4 * S - q.vz) * Math.min(1, dt * 2) } else q.vy -= 20 * S * dt
    for (const a of ['x', 'z', 'y'] as const) { const n = { x: q.x, y: q.y, z: q.z }; n[a] += (a === 'x' ? q.vx : a === 'y' ? q.vy : q.vz) * dt; if (!overlaps(w, n.x, n.y, n.z, 0.1 * S, 0.2 * S)) q[a] = n[a]; else if (a === 'y') { if (q.vy < 0) { q.vx *= 0.8; q.vz *= 0.8; if (Math.hypot(q.vx, q.vz) < 0.3) rest = true } q.vy = 0 } else if (a === 'x') q.vx = 0; else q.vz = 0 }
    if (from && this.carried!.near(q)) { const b = Object.assign(q, { w: 0.2 * S, h: 0.2 * S, ground: false }); this.carried!.land(b, from, dt, 0); if (this.carried!.of(q)) { q.vx *= 0.8; q.vz *= 0.8; return b.ground && Math.hypot(q.vx, q.vz) < 0.3 } }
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
