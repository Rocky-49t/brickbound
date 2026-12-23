import * as THREE from 'three'
import { B, blocks } from '../content/blocks'
import { paintTiles } from '../content/textures'
import { fineBoxes, propsOf, readFine, type Fine, type Space } from '../engine/fine'
import { FineBuf, fineMesh } from '../engine/finemesh'
import { faceTile } from '../engine/mesher'
import { fineGeometry } from '../engine/render/renderer'

/** A split block on its own, with nothing around it. */
const alone = (f: Fine): Space => ({ get: (x, y, z) => (x || y || z ? 0 : B.bits), fineAt: (x, y, z) => (x || y || z ? null : f), inside: () => true })

/** A split block to hold or to drop. `block` is the material of ordinary blocks, whose light and looks it shares. */
export function carvedMesh(id: string, block: THREE.Material): THREE.Object3D | null {
  const f = readFine(id.slice(5)), mat = (block.userData.fine ??= block.userData.twin?.()) as THREE.Material | undefined
  if (!f || !mat) return null
  const out = [new FineBuf(), new FineBuf(), new FineBuf()], g = new THREE.Group()
  fineMesh(out, f, 0, 0, 0, [0, 0, 0], alone(f), 31, () => 31)
  for (const b of out) if (b.n) { const m = new THREE.Mesh(fineGeometry(b.done()), mat); m.position.set(-0.5, -0.5, -0.5); m.frustumCulled = false; g.add(m) }
  const o = new THREE.Group(); o.add(g)
  return o
}

const urls = new Map<string, string>()
const N = 56, V = [-0.62, -0.5, -0.62], L = Math.hypot(...V), D = V.map((v) => v / L), R = [Math.SQRT1_2, 0, -Math.SQRT1_2], U = [R[1] * D[2] - R[2] * D[1], R[2] * D[0] - R[0] * D[2], R[0] * D[1] - R[1] * D[0]]
/** A small picture of a split block for slots and lists, drawn without the graphics card. */
export function carvedUrl(id: string): string {
  const had = urls.get(id)
  if (had) return had
  const f = readFine(id.slice(5)), c = document.createElement('canvas'), g = c.getContext('2d')!, img = g.createImageData(N, N), tiles = paintTiles()
  c.width = c.height = N
  if (f) {
    const vox = f.vox.slice()
    if (propsOf(f).length) {
      for (let i = 0; i < 4096; i++) if (!f.pal[vox[i]].raw) vox[i] = 0
      for (const q of propsOf(f)) {
        const one: Fine = { pal: f.pal, vox: new Uint8Array(4096) }
        for (let y = q.y; y < q.y + q.n; y++) for (let z = q.z; z < q.z + q.n; z++) for (let x = q.x; x < q.x + q.n; x++) one.vox[(y << 8) | (z << 4) | x] = q.i
        for (const b of fineBoxes(alone(f), one, 0, 0, 0, false)) for (let y = Math.floor(b[1]); y < Math.ceil(b[4]); y++) for (let z = Math.floor(b[2]); z < Math.ceil(b[5]); z++) for (let x = Math.floor(b[0]); x < Math.ceil(b[3]); x++) if (x >= 0 && y >= 0 && z >= 0 && x < 16 && y < 16 && z < 16) vox[(y << 8) | (z << 4) | x] = q.i
      }
    }
    for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) {
      const a = ((px + 0.5) / N - 0.5) * 27, b = (0.5 - (py + 0.5) / N) * 27 * Math.sign(U[1])
      const o = [0, 1, 2].map((i) => 8 + R[i] * a + U[i] * b - D[i] * 24)
      let t = 0, end = Infinity, face = 0
      for (let i = 0; i < 3; i++) { const t0 = (16 - o[i]) / D[i], t1 = -o[i] / D[i]; if (t0 > t) { t = t0; face = i } end = Math.min(end, t1) }
      for (let step = 0; step < 60 && t < end - 1e-6; step++) {
        const p = [0, 1, 2].map((i) => o[i] + D[i] * (t + 1e-5)), v = p.map((q) => Math.max(0, Math.min(15, Math.floor(q)))), w = vox[(v[1] << 8) | (v[2] << 4) | v[0]]
        if (w) {
          const q = f.pal[w], dir = face * 2, [tile] = faceTile(q.s, dir), k = 2 ** q.l, wrap = (n: number) => ((Math.floor(n * k) % 16) + 16) & 15
          const u = wrap(face === 0 ? 15.99 - p[2] : p[0]), y = wrap(face === 1 ? p[2] : 15.99 - p[1]), j = (y * 16 + u) * 4, T = tiles[tile], pass = blocks[q.s >> 6].pass
          if (T && (pass !== 1 || T[j + 3] > 100)) { const s = [0.78, 1, 0.6][face]; img.data.set([T[j] * s, T[j + 1] * s, T[j + 2] * s, pass === 2 ? 190 : 255], (py * N + px) * 4); break }
        }
        let n = Infinity
        for (let i = 0; i < 3; i++) { const q = (v[i] - o[i]) / D[i]; if (q < n) { n = q; face = i } }
        t = Math.max(n, t + 1e-6)
      }
    }
  }
  g.putImageData(img, 0, 0)
  if (urls.size > 300) urls.clear()
  const u = c.toDataURL(); urls.set(id, u)
  return u
}
