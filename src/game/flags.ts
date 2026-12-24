import * as THREE from 'three'
import { defOf, variantOf } from '../content/blocks'
import { flagPixels, flagSprite, height, readFlag, SIZES, width } from '../content/flags'
import { readTag, tagsIn, type Tag } from '../engine/fine'
import type { Renderer } from '../engine/render/renderer'
import * as S from '../engine/render/shaders'
import { keyPos, type World } from '../engine/world'
import type { MetaMap } from '../net/codec'
import type { Rigs } from '../motion/rigs'
import { boarded, ride, type Aboard } from './fx'

const cloth = new THREE.PlaneGeometry(1, 1, 24, 8)
cloth.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 0.95)
const textures = new Map<string, THREE.DataTexture>()
/** The picture of a flag, shared by all flags that look the same. */
export function flagTexture(id: string): THREE.DataTexture | null {
  let t = textures.get(id)
  const f = readFlag(id)
  if (t || !f) return t ?? null
  if (textures.size > 300) { for (const q of textures.values()) q.dispose(); textures.clear() }
  t = new THREE.DataTexture(new Uint8Array(flagPixels(f).buffer), width(f), height(f)); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true
  textures.set(id, t)
  return t
}
const urls = new Map<string, string>()
/** A small picture of the flag item for slots and lists. */
export function flagUrl(id: string): string {
  let u = urls.get(id)
  if (u) return u
  const c = document.createElement('canvas'); c.width = c.height = 32
  c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(flagSprite(id, 32)), 32, 32), 0, 0)
  if (urls.size > 600) urls.clear()
  urls.set(id, (u = c.toDataURL()))
  return u
}
/** Metres across and down as it hangs, after `turn` quarter turns. */
export function flagSize(id: string, turn = 0): [number, number] {
  const f = readFlag(id)!, a = SIZES[f.size].w, b = (a * 2) / 3
  return f.tall !== !!(turn & 1) ? [b, a] : [a, b]
}
function pole(parts: [number, number, number, number, number, number, number][]) { // centre, size, colour
  const pos: number[] = [], nor: number[] = [], col: number[] = [], c = new THREE.Color()
  for (const [x, y, z, w, h, d, hex] of parts) {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(), p = g.attributes.position, n = g.attributes.normal; c.set(hex)
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i) + x, p.getY(i) + y, p.getZ(i) + z); nor.push(n.getX(i), n.getY(i), n.getZ(i)); col.push(c.r, c.g, c.b) }
    g.dispose()
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  return g
}
interface Made { sig: string; o: THREE.Group; cloth: THREE.Mesh<THREE.PlaneGeometry, THREE.RawShaderMaterial>; wood: THREE.Mesh<THREE.BufferGeometry, THREE.RawShaderMaterial> | null; p: THREE.Vector3; far: number; on?: Aboard }
/** Every flag that stands, hangs or lies in the loaded land. */
export class Flags {
  private made = new Map<string, Made>()
  private t = 0
  constructor(private r: Renderer) {}
  /** Does anything small fly a flag? */
  get small() { for (const k of this.made.keys()) if (k.includes('/')) return true; return false }
  private drop(k: string) { const e = this.made.get(k); if (!e) return; if (this.rim?.parent === e.cloth) this.mark(null); e.o.removeFromParent(); e.cloth.material.dispose(); e.wood?.geometry.dispose(); e.wood?.material.dispose(); this.made.delete(k) }
  sync(meta: MetaMap, w: World) {
    const seen = new Set<string>()
    for (const [k, m] of meta) {
      if (!m.flag && !m.bits?.includes('~')) continue
      const [x, y, z] = keyPos(k), s = w.get(x, y, z)
      if (!w.has(x, z)) { for (const q of this.made.keys()) if (parseInt(q) === k) seen.add(q); continue }
      if (m.flag) { if (defOf(s).shape === 'flag') { seen.add(String(k)); this.one(String(k), m, s, x, y, z, 1, w) } }
      else for (const q of tagsIn(m.bits)) { const t = readTag(q.p.t), id = `${k}/${q.x},${q.y},${q.z}`; if (t.flag && defOf(q.p.s).shape === 'flag') { seen.add(id); this.one(id, t, q.p.s, x + q.x / 16, y + q.y / 16, z + q.z / 16, q.n / 16, w) } }
    }
    for (const k of [...this.made.keys()]) if (!seen.has(k)) this.drop(k)
  }
  /** One flag whose cell has its corner at x, y, z and is `K` blocks wide. */
  private one(k: string, m: Tag, s: number, x: number, y: number, z: number, K: number, w: World) {
    {
      const sig = m.flag! + (m.turn ?? 0) + ':' + s
      if (this.made.get(k)?.sig === sig) return
      this.drop(k)
      const map = flagTexture(m.flag!)
      if (!map) return
      const v = variantOf(s), mode = v >> 4, G = w.scale, turn = m.turn ?? 0, [W, H] = flagSize(m.flag!, turn).map((n) => n * G), o = new THREE.Group()
      const mat = this.r.raw(S.FLAG_VS, S.FLAG_FS, { side: THREE.DoubleSide }, { uMap: { value: map }, uLight: { value: new THREE.Vector2(1, 0) }, uMode: { value: mode }, uTurn: { value: turn }, uSpan: { value: new THREE.Vector2(W, H) }, uSeed: { value: (x * 1.7 + z * 2.3 + y) % 6.28 } })
      const c = new THREE.Mesh(cloth, mat); c.scale.set(W, H, 1)
      const wood = 0x8a6236, gold = 0xe0b040, T = 0.07 * G
      let parts: [number, number, number, number, number, number, number][] = []
      if (mode === 0) { // on a pole
        const up = (W > 4 * G ? 2.4 : W > 2 * G || H > 2 * G ? 1.5 : 1) * G, top = up + H + 0.12 * G
        parts = [[0, top / 2, 0, T, top, T, wood], [0, top + T, 0, T * 1.9, T * 1.9, T * 1.9, gold]]
        c.position.set(W / 2 + T / 2, up + H / 2, 0)
      } else if (mode === 3) { c.rotation.x = -Math.PI / 2; c.position.y = 0.035 }
      else { // from a bar on the wall or under the ceiling
        const y1 = 0.94, z1 = mode === 1 ? -0.42 : 0
        parts = [[0, y1, z1, W + 0.16 * G, T, T, wood], [-W / 2 - 0.1 * G, y1, z1, T * 1.5, T * 1.5, T * 1.5, gold], [W / 2 + 0.1 * G, y1, z1, T * 1.5, T * 1.5, T * 1.5, gold]]
        if (mode === 2 && W > 1.2) for (const q of [-1, 1]) parts.push([q * W * 0.36, 1 - (1 - y1) / 2, 0, T * 0.6, 1 - y1 + 0.02, T * 0.6, 0x5c646e])
        c.position.set(0, y1 - H / 2, z1 + (mode === 1 ? 0.03 : 0))
      }
      o.position.set(x + 0.5 * K, y, z + 0.5 * K); o.scale.setScalar(K); o.rotation.y = -(v & 15) * (Math.PI / 8); o.add(c)
      let stick: Made['wood'] = null
      if (parts.length) { stick = new THREE.Mesh(pole(parts), this.r.modelMaterial()); o.add(stick) }
      this.r.models.add(o)
      this.made.set(k, { sig, o, cloth: c, wood: stick, p: o.position, far: (60 + W * 26) * Math.sqrt(K), on: boarded(o) })
      this.t = 0
    }
  }
  private ray = new THREE.Raycaster()
  private rim: THREE.LineSegments | null = null
  /** The flag looked at, wherever on its cloth or pole: its cell, the corner of the small piece in sixteenths if it is one, and how far away it is. */
  aim(o: { x: number; y: number; z: number }, d: { x: number; y: number; z: number }, max: number): { key: string; x: number; y: number; z: number; piece?: [number, number, number]; dist: number } | null {
    let best: Made | null = null, key = '', dist = max
    this.ray.ray.origin.set(o.x, o.y, o.z); this.ray.ray.direction.set(d.x, d.y, d.z)
    for (const [k, e] of this.made) {
      if (!e.o.visible || e.p.distanceTo(this.ray.ray.origin) > max + 9 * e.o.scale.x) continue
      e.o.updateMatrixWorld()
      for (const h of this.ray.intersectObjects(e.wood ? [e.cloth, e.wood] : [e.cloth], false)) if (h.distance < dist) { dist = h.distance; best = e; key = k }
    }
    if (!best) return null
    const [c, q] = key.split('/'), [x, y, z] = keyPos(+c)
    return { key, x, y, z, piece: q ? (q.split(',').map(Number) as [number, number, number]) : undefined, dist }
  }
  /** Draws a line around the cloth of the flag that is about to be taken down. */
  mark(key: string | null, color = 0xffffff) {
    const e = key ? this.made.get(key) : null
    if (!e) { if (this.rim) { this.rim.removeFromParent(); this.rim.geometry.dispose(); (this.rim.material as THREE.Material).dispose(); this.rim = null } return }
    if (this.rim?.parent === e.cloth) return
    this.mark(null)
    this.rim = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(1.03, 1.03)), new THREE.LineBasicMaterial({ color })); this.rim.position.z = 0.02; e.cloth.add(this.rim)
  }
  update(dt: number, eye: THREE.Vector3, lightAt: (x: number, y: number, z: number) => [number, number], rigs: Rigs) {
    for (const e of this.made.values()) ride(e.o, e.on, rigs)
    const fresh = (this.t -= dt) <= 0
    if (fresh) this.t = 0.7
    for (const e of this.made.values()) {
      const d = e.p.distanceTo(eye)
      e.o.visible = d < e.far
      if (!fresh || !e.o.visible) continue
      const h = e.cloth.position.y * e.o.scale.x, L = lightAt(e.p.x, e.p.y + Math.max(0.5, h), e.p.z)
      ;(e.cloth.material.uniforms.uLight.value as THREE.Vector2).set(L[0], L[1]); if (e.wood) (e.wood.material.uniforms.uLight.value as THREE.Vector2).set(L[0], L[1])
    }
  }
}
