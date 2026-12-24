import * as THREE from 'three'
import { chunkPos, CS, slotOf } from '../world'
import type { MeshMsg } from '../worker'
import { fineGeometry, quadGeometry, type Renderer } from './renderer'
import * as S from './shaders'

type Piece = THREE.Mesh<THREE.BufferGeometry, THREE.Material>
/** The picture of one thing that moves. Its chunks lie in the yard; the group carries them to where it is. */
export class BodyView {
  group = new THREE.Group()
  /** Wheels, needles and whatever else moves on it by itself, in the coordinates of the yard less the pivot. */
  extra = new THREE.Group()
  pieces = new Map<number, (Piece | undefined)[]>()
  mats: (THREE.RawShaderMaterial | undefined)[] = []
  light = new THREE.Vector2(1, 0)
  placed = false
  constructor(public id: number) { this.group.visible = false; this.group.add(this.extra) }
}

/** Draws everything that moves. Belongs to the renderer. */
export class Bodies {
  views = new Map<number, BodyView>()
  constructor(private r: Renderer) {}
  view(id: number) { let v = this.views.get(id); if (!v) { v = new BodyView(id); this.views.set(id, v); this.r.models.add(v.group) } return v }
  private mat(v: BodyView, i: number) {
    let m = v.mats[i]
    if (!m) {
      const q = this.r.q, d: Record<string, unknown> = { BODY: 1, ...(i > 3 ? { FINE: 1 } : {}), ...(i === 2 || i === 6 ? { BLEND: 1 } : i === 0 || i === 4 ? {} : { CUT: 1 }), ...(q.sway ? { SWAY: 1 } : {}), ...(q.shadows > 1 ? { SOFT: 1 } : {}) }
      m = v.mats[i] = this.r.raw(S.CHUNK_VS, S.CHUNK_FS, { defines: d, transparent: i === 2 || i === 6, depthWrite: true }, { uBody: { value: v.light } })
    }
    return m
  }
  /** New faces for one chunk of the yard. */
  set(m: MeshMsg) {
    const [cx, cy, cz] = chunkPos(m.k), v = this.view(slotOf(cx * CS, cz * CS))
    let l = v.pieces.get(m.k)
    if (!l) { if (!m.passes.some((p) => p.length)) return; v.pieces.set(m.k, (l = [])) }
    m.passes.forEach((d, i) => {
      const old = l![i]
      old?.geometry.dispose()
      if (!d.length) { if (old) { v.group.remove(old); l![i] = undefined } return }
      const g = i > 3 ? fineGeometry(d) : quadGeometry(d)
      if (old) { old.geometry = g; return }
      const n: Piece = new THREE.Mesh(g, this.mat(v, i)); l![i] = n
      n.position.set(cx * CS - this.base(v)[0], cy * CS - this.base(v)[1], cz * CS - this.base(v)[2]); n.matrixAutoUpdate = false; n.updateMatrix()
      if (i === 2 || i === 6) { n.userData.noShadow = true; n.renderOrder = 10 }
      v.group.add(n)
    })
  }
  private bases = new Map<number, [number, number, number]>()
  private base(v: BodyView) { return this.bases.get(v.id) ?? [0, 0, 0] }
  /** The point a body turns around, in the yard. Known before its blocks arrive. */
  pivot(id: number, p: [number, number, number]) {
    const had = this.bases.get(id); if (had && had[0] === p[0] && had[1] === p[1] && had[2] === p[2]) return
    this.bases.set(id, [...p]); const v = this.views.get(id); if (!v) return
    for (const [k, l] of v.pieces) { const [cx, cy, cz] = chunkPos(k); for (const n of l) if (n) { n.position.set(cx * CS - p[0], cy * CS - p[1], cz * CS - p[2]); n.updateMatrix() } }
  }
  /** Where a body is, how it is turned, and how bright it is there. */
  place(id: number, p: readonly number[], q: readonly number[], sky: number, lamp: number) {
    const v = this.view(id); v.group.position.set(p[0], p[1], p[2]); v.group.quaternion.set(q[0], q[1], q[2], q[3]); v.group.visible = true; v.placed = true
    v.light.set(sky, lamp)
  }
  hide(id: number) { const v = this.views.get(id); if (v) v.group.visible = false }
  dropColumn(cx: number, cz: number) {
    const v = this.views.get(slotOf(cx * CS, cz * CS)); if (!v) return
    for (const [k, l] of v.pieces) { const [x, , z] = chunkPos(k); if (x !== cx || z !== cz) continue; for (const n of l) if (n) { n.geometry.dispose(); v.group.remove(n) } v.pieces.delete(k) }
  }
  drop(id: number) {
    const v = this.views.get(id); this.bases.delete(id); if (!v) return
    for (const l of v.pieces.values()) for (const n of l) n?.geometry.dispose()
    for (const m of v.mats) m?.dispose()
    this.r.models.remove(v.group); this.views.delete(id)
  }
  clear() { for (const id of [...this.views.keys()]) this.drop(id) }
  /** The quality changed: the materials are made anew. */
  repaint() { for (const v of this.views.values()) { for (const m of v.mats) m?.dispose(); v.mats = []; for (const l of v.pieces.values()) l.forEach((n, i) => { if (n) n.material = this.mat(v, i) }) } }
}
