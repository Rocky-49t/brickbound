import * as THREE from 'three'
import type { Avatar } from '../../content/avatar'
import { blocks, defOf, tiles as TILES } from '../../content/blocks'
import { paintTiles } from '../../content/textures'
import { paintSprite } from '../../content/sprites'
import { hdTile } from '../../content/hd'
import { hdSprite } from '../../content/hditems'
import { litTile, type Pack } from './pack'
import { ALL_ITEMS, flatTile, hasArt, type ItemInfo } from '../../game/items'
import { blockMesh } from '../mesher'
import { Figure } from './figure'
import { quadGeometry } from './renderer'
import { open } from './pack'

const material = () => new THREE.RawShaderMaterial({
  glslVersion: THREE.GLSL3, side: THREE.DoubleSide,
  vertexShader: `precision highp float; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; in vec3 position, normal, color; out vec3 c, n; void main() { c = color; n = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }`,
  fragmentShader: `precision highp float; in vec3 c, n; out vec4 o; void main() { vec3 m = normalize(n); vec3 k = c.r > 1.5 ? (c - 2.0) * 1.1 : c * (0.62 + 0.24 * m.y + 0.42 * max(dot(m, normalize(vec3(0.45, 0.55, 0.85))), 0.0)); o = vec4(pow(clamp(k, 0.0, 1.0), vec3(1.0 / 2.2)), 1.0); }`,
})

/** Turntable preview for the avatar page. */
export class Turntable {
  private gl: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private cam = new THREE.PerspectiveCamera(28, 1, 0.1, 50)
  fig: Figure
  spin = 0.35
  pitch = 0
  private raf = 0
  private last = performance.now()
  constructor(canvas: HTMLCanvasElement, a: Avatar) {
    this.gl = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true })
    this.fig = new Figure(material(), a); this.scene.add(this.fig.root)
    this.cam.position.set(0, 2.5, 9.6); this.cam.lookAt(0, 1.85, 0)
    let down = false
    canvas.onpointerdown = (e) => { down = true; canvas.setPointerCapture(e.pointerId) }
    canvas.onpointerup = () => { down = false }
    canvas.onpointermove = (e) => { if (down) this.spin += e.movementX * 0.012 }
    const loop = () => {
      this.raf = requestAnimationFrame(loop)
      const w = canvas.clientWidth, h = canvas.clientHeight, d = Math.min(devicePixelRatio, 2), now = performance.now()
      if (!w) return
      if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) { this.gl.setPixelRatio(d); this.gl.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix() }
      this.fig.root.rotation.y = this.spin
      this.fig.update(Math.min(0.05, (now - this.last) / 1000), { speed: 0, pitch: -this.pitch }); this.last = now
      this.gl.render(this.scene, this.cam)
    }
    loop()
  }
  dispose() { cancelAnimationFrame(this.raf); this.fig.dispose(); this.gl.dispose(); this.gl.forceContextLoss() }
}

// Head-and-shoulders portraits, drawn once each by a shared off-screen renderer.
let shot: { gl: THREE.WebGLRenderer; scene: THREE.Scene; cam: THREE.PerspectiveCamera; fig: Figure } | null = null
const shots = new Map<string, string>()
export function portrait(a: Avatar, full = false): string {
  const k = (full ? 'f' : '') + JSON.stringify(a)
  let u = shots.get(k)
  if (u) return u
  if (!shot) {
    const gl = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true }); gl.setSize(144, 144, false)
    const cam = new THREE.PerspectiveCamera(24, 1, 0.1, 50)
    shot = { gl, scene: new THREE.Scene(), cam, fig: new Figure(material(), a) }
    shot.scene.add(shot.fig.root)
  }
  if (full) { shot.cam.position.set(2.3, 2.9, 10.4); shot.cam.lookAt(0, 1.86, 0) } else { shot.cam.position.set(1.7, 3.45, 5.2); shot.cam.lookAt(0, 2.92, 0) }
  shot.fig.dress(a); shot.fig.update(0, { speed: 0 }); shot.gl.render(shot.scene, shot.cam)
  u = shot.gl.domElement.toDataURL('image/png')
  shots.set(k, u)
  return u
}

export const ICON_COLS = 28
/** What the menus are made of with the realistic pack: planks, brushed steel and slate, as pictures for style rules. */
const MENU: Record<string, [string, number]> = { wood: ['walnut_planks', 0.92], pale: ['birch_planks', 1.02], steel: ['steel', 0.9], slate: ['slate', 0.95], cloth: ['smooth_stone', 1] }
let dressed = 0
export async function dressMenus(p: Pack | null) {
  if (!p || dressed === p.full) return
  dressed = p.full
  const Z = p.full, c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = c.height = Z
  for (const [k, [tile, light]] of Object.entries(MENU)) {
    await breath(); const d = hdTile(tile, Z); g.putImageData(new ImageData(litTile(d.rgba, d.bump, Z, false, 0, light), Z, Z), 0, 0)
    const b = await new Promise<Blob | null>((r) => c.toBlob(r)); if (b) document.documentElement.style.setProperty('--tex-' + k, `url(${URL.createObjectURL(b)})`)
  }
}
/**
 * One sheet with a picture for every item: small isometric models for blocks, plain pixel art for the rest.
 * It lives behind a short blob address: hundreds of slots repeating a megabyte-long data address once froze the page.
 */
interface Sheet { blob: Blob; index: Map<string, number>; rows: number }
// Built files are named after what is in them, so a sheet kept from an earlier version is never taken for the current one.
const KEEP = import.meta.env.DEV ? '' : `icons|${new URL(import.meta.url).pathname}|`
export async function iconSheet(pack: Pack | null = null): Promise<{ url: string; index: Map<string, number>; rows: number }> {
  const key = KEEP + (pack?.full ?? 0), use = (s: Sheet) => ({ url: URL.createObjectURL(s.blob), index: s.index, rows: s.rows })
  if (KEEP) try { const db = await open(), s = await new Promise<Sheet | undefined>((ok, no) => { const q = db.transaction('p').objectStore('p').get(key); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error) }); db.close(); if (s?.blob?.size) return use(s) } catch { /* a private window */ }
  const s = await drawSheet(pack)
  if (KEEP) try { const db = await open(), t = db.transaction('p', 'readwrite'), o = t.objectStore('p'), all = o.getAllKeys(); all.onsuccess = () => { for (const k of all.result) if (String(k).startsWith('icons|') && !String(k).startsWith(KEEP)) o.delete(k); o.put(s, key) }; t.oncomplete = () => db.close() } catch { /* drawn again next time */ }
  return use(s)
}
/** Lets the page breathe between pieces of a longer job. */
const breath = () => new Promise<void>((r) => setTimeout(r, 0))
async function drawSheet(pack: Pack | null): Promise<Sheet> {
  const ICON = pack ? 80 : 48
  const items = ALL_ITEMS.filter((i) => !i.tool), rows = Math.ceil(items.length / ICON_COLS), W = ICON * ICON_COLS, H = ICON * rows
  const out = document.createElement('canvas'), g2 = out.getContext('2d')!; out.width = W; out.height = H; g2.imageSmoothingEnabled = false
  const small = document.createElement('canvas'), s2 = small.getContext('2d')!; small.width = small.height = 16
  const index = new Map<string, number>(), px = paintTiles(), models: [ItemInfo, number, number][] = []
  items.forEach((it, i) => {
    const x = (i % ICON_COLS) * ICON, y = Math.floor(i / ICON_COLS) * ICON, ft = flatTile(it); index.set(it.id, i)
    if (!hasArt(it.id) && ft < 0) { models.push([it, x, y]); return }
    if (pack) {
      const own = hasArt(it.id), Z = own ? pack.full : pack.size, B = Z * Z * 4, d = own ? hdSprite(paintSprite(it.id), Z, it.id) : null
      if (small.width !== Z) small.width = small.height = Z
      s2.putImageData(new ImageData(d ? litTile(d.rgba, d.bump, Z, false) : litTile(pack.color, pack.bump, Z, true, ft * B), Z, Z), 0, 0)
      g2.imageSmoothingEnabled = true; g2.imageSmoothingQuality = 'high'; g2.drawImage(small, x + 1, y + 1, ICON - 2, ICON - 2); return
    }
    const d = s2.createImageData(16, 16); d.data.set(hasArt(it.id) ? paintSprite(it.id) : px[ft]); s2.putImageData(d, 0, 0); g2.drawImage(small, x + 1, y + 1, ICON - 2, ICON - 2)
  })
  const gl = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true }), R = Math.ceil(models.length / ICON_COLS)
  gl.setSize(W, ICON * R, false); gl.autoClear = false; gl.setClearColor(0, 0); gl.clear()
  const TS = pack?.size ?? 16, data = pack ? new Uint8Array(pack.color.length) : new Uint8Array(px.length * 1024)
  if (pack) px.forEach((_, i) => { const B = TS * TS * 4; data.set(litTile(pack.color, pack.bump, TS, false, i * B), i * B) }) // relief and light painted in; the first row stays at the bottom
  else px.forEach((d, i) => { for (let y = 0; y < 16; y++) data.set(d.subarray((15 - y) * 64, (16 - y) * 64), i * 1024 + y * 64) })
  const t = new THREE.DataArrayTexture(data, TS, TS, px.length); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true
  if (pack) { t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4 }
  const mat = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, side: THREE.DoubleSide, transparent: true, uniforms: { t: { value: t } },
    vertexShader: `precision highp float; precision highp int; uniform mat4 viewMatrix, projectionMatrix, modelMatrix; in uvec2 data; out vec3 uv; flat out float s;
      void main() { vec3 p = vec3(float(data.x & 1023u), float((data.x >> 10) & 1023u), float((data.x >> 20) & 1023u)) / 16.0; uint n = data.y & 15u;
      vec2 q = n < 2u ? p.zy : (n < 4u || n > 5u) ? p.xz : p.xy; if (((data.y >> 24) & 1u) == 1u) q = q.yx; uv = vec3(q, float((data.y >> 4) & 1023u));
      s = ((data.y >> 27) & 1u) == 1u ? 1.0 : n == 2u ? 1.0 : n < 2u ? 0.62 : n < 6u ? 0.8 : 0.94; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0); }`,
    fragmentShader: `precision highp float; precision highp sampler2DArray; uniform sampler2DArray t; in vec3 uv; flat in float s; out vec4 o; void main() { vec4 c = texture(t, uv); if (c.a < 0.1) discard; o = vec4(c.rgb * s, max(c.a, 0.75)); }`,
  })
  const cam = new THREE.OrthographicCamera(-0.86, 0.86, 0.86, -0.86, 0.1, 10); cam.position.set(-2.5, 2.35, -2.5); cam.lookAt(0, 0, 0)
  const scene = new THREE.Scene(), at: [number, number][] = []
  gl.setScissorTest(true)
  let due = performance.now() + 10
  for (let i = 0; i < models.length; i++) {
    if (performance.now() > due) { await breath(); due = performance.now() + 10 }
    const it = models[i][0], d = defOf(it.state), g = new THREE.Group()
    const put = (s: number, x: number, y: number, z: number) => { const m = new THREE.Mesh(quadGeometry(blockMesh(s)), mat); m.position.set(x, y, z); m.frustumCulled = false; g.add(m) }
    let k = 1
    if (d.shape === 'door') { for (let c = 0; c < 2; c++) for (let r = 0; r < 4; r++) put(it.state | (c << 3) | (r << 4), c - 1, r - 2, 0); k = 0.36 }
    else if (d.shape === 'door1') { put(it.state, -0.5, -1, -0.5); put(it.state | 16, -0.5, 0, -0.5); k = 0.66 }
    else if (d.shape === 'trapdoor') { for (let c = 0; c < 2; c++) for (let r = 0; r < 2; r++) put(it.state | (c << 3) | (r << 4), c - 1, -1, r - 1); k = 0.5 }
    else if (d.shape === 'bed') { put(it.state | 1, 0, -0.35, -0.5); put(it.state | 5, -1, -0.35, -0.5); k = 0.62 }
    else if (d.shape === 'bed2') { for (let c = 0; c < 2; c++) for (let r = 0; r < 4; r++) put(it.state | 1 | (c << 2) | (r << 3), 1 - r, -0.6, c - 1); k = 0.32 }
    else if (d.shape === 'button' || d.shape === 'lever') { put(it.state | 2, -0.5, -0.4, -0.5); k = 1.5 }
    else if (d.shape === 'text') { put((blocks.find((b) => b.key === 'enamel_yellow')!.id) << 6, -0.5, -0.5, -0.5); k = 0.4 }
    // Things with a front look at the viewer.
    else put(['chest', 'front', 'stairs', 'slope', 'campfire'].includes(d.shape) ? it.state | 0 : d.shape === 'gate' ? it.state | 1 : it.state, -0.5, -0.5, -0.5)
    if (d.shape === 'smalllamp' || d.shape === 'torch') k = 1.35
    g.scale.setScalar(k); scene.add(g)
    const x = (i % ICON_COLS) * ICON, y = Math.floor(i / ICON_COLS) * ICON; at.push([x, y])
    gl.setViewport(x, ICON * R - y - ICON, ICON, ICON); gl.setScissor(x, ICON * R - y - ICON, ICON, ICON); gl.render(scene, cam)
    scene.remove(g); g.children.forEach((m) => (m as THREE.Mesh).geometry.dispose())
  }
  models.forEach(([, x, y], i) => g2.drawImage(gl.domElement, at[i][0], at[i][1], ICON, ICON, x, y, ICON, ICON))
  t.dispose(); gl.dispose(); gl.forceContextLoss()
  const blob = await new Promise<Blob | null>((r) => out.toBlob(r)); out.width = small.width = 0
  return { blob: blob ?? new Blob(), index, rows }
}
