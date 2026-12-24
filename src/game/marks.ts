import * as THREE from 'three'
import { keyPos, posKey } from '../engine/world'
import type { Renderer } from '../engine/render/renderer'
import { spin, type Quat, type V3 } from '../motion/math'

/** The outline of a heap of cells: only edges where its surface bends. */
export function edgesOf(cells: Iterable<number>): Float32Array {
  const set = cells instanceof Set ? (cells as Set<number>) : new Set(cells), out: number[] = [], done = new Set<string>(); let o: V3 | null = null
  for (const k of set) {
    const p = keyPos(k); o ??= [p[0], p[1], p[2]]
    for (let ax = 0; ax < 3; ax++) { const a = (ax + 1) % 3, b = (ax + 2) % 3
      for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const e = [...p] as V3; e[a] += i; e[b] += j; const id = ax + ':' + e.join(); if (done.has(id)) continue; done.add(id)
        const has = (u: number, v: number) => { const q = [...e] as V3; q[a] += u - 1; q[b] += v - 1; return q[1] >= 0 && set.has(posKey(...q)) }, c = [has(0, 0), has(1, 0), has(0, 1), has(1, 1)], n = c.filter(Boolean).length
        if (n === 0 || n === 4 || (n === 2 && !(c[0] && c[3]) && !(c[1] && c[2]))) continue
        const f = [...e] as V3; f[ax]++; out.push(e[0] - o![0], e[1] - o![1], e[2] - o![2], f[0] - o![0], f[1] - o![1], f[2] - o![2])
      }
    }
  }
  return Float32Array.from(out)
}
interface Mark { line: THREE.LineSegments; at: V3; rig: (() => { real: (x: number, y: number, z: number) => V3; O: Quat } | null) | null }
/** Outlines, lines and balls that help while building: what belongs together, where the weight is, what leads where. */
export class Marks {
  group = new THREE.Group()
  private list = new Map<string, Mark>()
  private strokes: { a: V3; b: V3; c: THREE.Color }[] = []; private seg: THREE.LineSegments | null = null
  private balls: THREE.Mesh[] = []; private used = 0
  private sphere = new THREE.IcosahedronGeometry(1, 2)
  constructor(private r: Renderer) { r.overlay.add(this.group) }
  /** Draws around cells. Those of the yard follow whatever they belong to. */
  around(id: string, cells: Iterable<number> | null, color = '#ffd35a', rig: Mark['rig'] = null, front = true, opacity = 0.95) {
    const old = this.list.get(id); if (old) { this.group.remove(old.line); old.line.geometry.dispose(); (old.line.material as THREE.Material).dispose(); this.list.delete(id) }
    const l = cells && [...cells]; if (!l?.length) return
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(edgesOf(l), 3))
    const m = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false, depthTest: !front })); m.renderOrder = 30; m.frustumCulled = false; this.group.add(m)
    this.list.set(id, { line: m, at: keyPos(l[0]) as V3, rig })
  }
  has(id: string) { return this.list.has(id) }
  line(a: V3, b: V3, color: string) { this.strokes.push({ a, b, c: new THREE.Color(color) }) }
  arrow(a: V3, d: V3, color: string) { const b: V3 = [a[0] + d[0], a[1] + d[1], a[2] + d[2]], l = Math.hypot(...d) || 1, u: V3 = Math.abs(d[1]) / l > 0.8 ? [1, 0, 0] : [0, 1, 0]; this.line(a, b, color); for (const s of [1, -1]) this.line(b, [b[0] - d[0] * 0.25 + (s * u[0] * l) * 0.14, b[1] - d[1] * 0.25 + (s * u[1] * l) * 0.14, b[2] - d[2] * 0.25 + (s * u[2] * l) * 0.14], color) }
  ball(p: V3, r: number, color: string) {
    let m = this.balls[this.used]; if (!m) { m = new THREE.Mesh(this.sphere, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85, depthTest: false, depthWrite: false })); m.renderOrder = 31; this.balls.push(m); this.group.add(m) }
    this.used++; m.visible = true; m.position.set(...p); m.scale.setScalar(r); (m.material as THREE.MeshBasicMaterial).color.set(color)
  }
  /** Once a frame, after everything was asked for. */
  draw() {
    for (const m of this.list.values()) { const r = m.rig?.(); if (r) { const p = r.real(...m.at); m.line.position.set(...p); m.line.quaternion.set(...r.O) } else { m.line.position.set(...m.at); m.line.quaternion.identity() } }
    for (let i = this.used; i < this.balls.length; i++) this.balls[i].visible = false
    this.used = 0
    const n = this.strokes.length
    if (n || this.seg?.visible) {
      const o = n ? this.strokes[0].a : ([0, 0, 0] as V3), pos = new Float32Array(n * 6), col = new Float32Array(n * 6)
      this.strokes.forEach((s, i) => { for (let j = 0; j < 3; j++) { pos[i * 6 + j] = s.a[j] - o[j]; pos[i * 6 + 3 + j] = s.b[j] - o[j] } for (const j of [0, 3]) { col[i * 6 + j] = s.c.r; col[i * 6 + j + 1] = s.c.g; col[i * 6 + j + 2] = s.c.b } })
      if (!this.seg) { this.seg = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false })); this.seg.frustumCulled = false; this.seg.renderOrder = 32; this.group.add(this.seg) }
      this.seg.geometry.dispose(); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); this.seg.geometry = g; this.seg.position.set(...o); this.seg.visible = n > 0
    }
    this.strokes = []
  }
  clear() { for (const id of [...this.list.keys()]) this.around(id, null) }
  dispose() { this.clear(); this.r.overlay.remove(this.group); this.sphere.dispose() }
}
export { spin }
