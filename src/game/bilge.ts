import * as THREE from 'three'
import type { Drive } from '../motion/drive'
import { spin, unspin, type V3 } from '../motion/math'
import type { Renderer } from '../engine/render/renderer'
import type { Game } from './game'

/** Keeps the sea out of the picture inside hulls: tells the water shader which cells of the nearest ones are dry. */
export class Bilge {
  private tex: THREE.Data3DTexture | null = null
  private sig = ''; private t = 0
  private list: Drive[] = []
  constructor(private g: Game, private r: Renderer) { this.fresh(1, 1, 1) }
  private fresh(x: number, y: number, z: number) { this.tex?.dispose(); const t = new THREE.Data3DTexture(new Uint8Array(x * y * z), x, y, z); t.format = THREE.RedFormat; t.type = THREE.UnsignedByteType; t.minFilter = t.magFilter = THREE.NearestFilter; t.unpackAlignment = 1; t.needsUpdate = true; this.tex = t; this.r.u.uDry.value = t }
  update(dt: number) {
    const W = this.g.session.works, cam = this.r.camera.position, u = this.r.u
    if ((this.t -= dt) <= 0) {
      this.t = 0.25
      const far = (d: Drive) => { const m = d.r.middle(); return Math.hypot(m[0] - cam.x, m[1] - cam.y, m[2] - cam.z) - d.r.radius }
      this.list = [...W.drives.values()].filter((d) => d.hull.rooms.length && this.g.session.rigs.get(d.r.id) === d.r && far(d) < 160).sort((a, b) => far(a) - far(b)).slice(0, 3)
      const sig = this.list.map((d) => d.r.id + ':' + d.hull.rev + ':' + d.hull.rooms.map((q) => q.wet.size + '/' + Math.round(q.level * 4)).join()).join(' ')
      if (sig !== this.sig) {
        this.sig = sig; const b = this.list.map((d) => d.hull.span), X = Math.max(1, ...b.map((s) => s.n[0])), Y = Math.max(1, ...b.map((s) => s.n[1])), Z = Math.max(1, b.reduce((a, s) => a + s.n[2], 0)), i = this.tex!.image
        if (i.width !== X || i.height !== Y || i.depth !== Z) this.fresh(X, Y, Z)
        const a = this.tex!.image.data as Uint8Array; a.fill(0); let z0 = 0
        this.list.forEach((d, k) => {
          const n = d.hull.span.n; (u.uDryB.value[k] as THREE.Vector4).set(n[0], n[1], n[2], z0)
          for (const q of d.hull.rooms) for (let c = 0; c < q.cells.length; c += 3) { const [x, y, z] = [q.cells[c], q.cells[c + 1], q.cells[c + 2]]; a[((z0 + z) * Y + y) * X + x] = 255 }
          z0 += n[2]
        })
        this.tex!.needsUpdate = true
      }
    }
    const o = u.uOrigin.value as THREE.Vector3; let n = 0
    for (const d of this.list) {
      const r = d.r, c = d.hull.span.o, m = u.uDryM.value[n++] as THREE.Matrix4, ax = unspin(r.O, [1, 0, 0]), ay = unspin(r.O, [0, 1, 0]), az = unspin(r.O, [0, 0, 1]), t = unspin(r.O, [o.x - r.P[0], o.y - r.P[1], o.z - r.P[2]])
      m.set(ax[0], ay[0], az[0], t[0] + r.pv[0] - c[0], ax[1], ay[1], az[1], t[1] + r.pv[1] - c[1], ax[2], ay[2], az[2], t[2] + r.pv[2] - c[2], 0, 0, 0, 1)
    }
    u.uDryN.value = n
  }
  /** The water that got in: places on its surface, for the nearest hulls. */
  *pools(): Iterable<{ p: V3; yaw: V3; d: Drive }> {
    for (const d of this.list) for (const q of d.hull.rooms) {
      if (q.water < 0.05) continue
      const r = d.r, o = d.hull.span.o, up = unspin(r.O, [0, 1, 0]), yaw = spin(r.O, [1, 0, 0]), base = r.real(o[0] + 0.5, o[1] + 0.5, o[2] + 0.5)[1]
      for (let c = 0; c < q.cells.length; c += 3) { const h = base + q.cells[c] * up[0] + q.cells[c + 1] * up[1] + q.cells[c + 2] * up[2]; if (q.level - h > 0.5 || q.level - h <= -0.5) continue; const p = r.real(o[0] + q.cells[c] + 0.5, o[1] + q.cells[c + 1] + 0.5, o[2] + q.cells[c + 2] + 0.5); yield { p: [p[0], q.level - 0.1, p[2]], yaw, d } }
    }
  }
  dispose() { this.tex?.dispose() }
}
