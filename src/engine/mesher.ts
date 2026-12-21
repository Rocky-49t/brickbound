import { blocks, boxesOf, connectMask, CUBE, defOf, FACEMASK, OPAQUE, ROT_DIR, tile, variantOf, type BlockDef } from '../content/blocks'
import { CS } from './world'

/**
 * Vertex layout, two uint32 per vertex:
 *  a: x10 y10 z10 (1/16 block) ao2
 *  b: normal4 tile10 sky5 lamp5 turn1 sway2 glow1
 * Normals 0-5 are the axes, 6-9 floor slopes and 10-13 ceiling slopes by rotation.
 * Texture coordinates are derived from position in the shader.
 */
export class VertexBuf {
  a = new Uint32Array(1 << 13)
  n = 0
  v(x: number, y: number, z: number, ao: number, hi: number) {
    if (this.n + 2 > this.a.length) { const b = new Uint32Array(this.a.length * 2); b.set(this.a); this.a = b }
    this.a[this.n++] = (x | (y << 10) | (z << 20) | (ao << 30)) >>> 0
    this.a[this.n++] = hi >>> 0
  }
  done() { return this.a.slice(0, this.n) }
}
export interface ChunkMesh { passes: [Uint32Array, Uint32Array, Uint32Array] }

const P = CS + 2, P2 = P * P
const st = new Uint16Array(P * P2)
const li = new Uint16Array(P * P2)
const at = (x: number, y: number, z: number) => ((y + 1) * P + (z + 1)) * P + (x + 1)

const hiBits = (n: number, t: number, light: number, d: BlockDef, turn = 0) =>
  n | (t << 4) | ((light & 31) << 14) | ((light >> 5) << 19) | (turn << 24) | (d.sway << 25) | ((d.emit > 14 ? 1 : 0) << 27)

/** Tile and quarter-turn flag for one face of a block. */
export function faceTile(s: number, dir: number): [number, number] {
  const d = defOf(s), v = variantOf(s)
  if (d.shape === 'log') {
    const axis = v === 1 ? 0 : v === 2 ? 2 : 1
    if (dir >> 1 === axis) return [d.top, 0]
    // grain runs along v (world y) unless turned
    const turn = axis === 1 ? 0 : axis === 0 ? 1 : dir >> 1 === 1 ? 0 : 1
    return [d.side, turn]
  }
  if (d.shape === 'door') return [d.side + (v & 8 ? 4 : 0) + (v >> 4), 0]
  if (d.shape === 'trapdoor') return [d.side + (v & 8 ? 2 : 0) + ((v >> 4) & 1), 0]
  return [dir === 2 ? d.top : dir === 3 ? d.bottom : d.side, 0]
}

// Per direction: the axis (0 x, 1 y, 2 z) of normal, u and v. Quads are wound counter-clockwise from outside.
const AX = [[0, 2, 1], [0, 2, 1], [1, 0, 2], [1, 0, 2], [2, 0, 1], [2, 0, 1]]
const STEP = [1, P2, P] // index step for x, y, z in the padded arrays
const FLIP = [true, false, true, false, false, true]

function quad(out: VertexBuf, dir: number, o: number[], du: number, dv: number, ao: number[], lt: number[], hi: (l: number) => number) {
  const [, ua, va] = AX[dir]
  const c = [[0, 0], [du, 0], [du, dv], [0, dv]]
  // Turn the diagonal so corner shading interpolates evenly.
  const start = ao[0] + ao[2] > ao[1] + ao[3] ? 0 : 1
  for (let k = 0; k < 4; k++) {
    const i = (FLIP[dir] ? start + 4 - k : start + k) & 3
    const p = [o[0], o[1], o[2]]
    p[ua] += c[i][0]; p[va] += c[i][1]
    out.v(p[0], p[1], p[2], ao[i], hi(lt[i]))
  }
}

export function meshChunk(get: (x: number, y: number, z: number) => number, light: (x: number, y: number, z: number) => number, ox: number, oy: number, oz: number): ChunkMesh {
  let any = false, allOpaque = true
  for (let y = -1; y <= CS; y++) for (let z = -1; z <= CS; z++) for (let x = -1, i = at(-1, y, z); x <= CS; x++, i++) {
    const s = get(ox + x, oy + y, oz + z)
    st[i] = s
    if (s) any = true
    if (!OPAQUE[s]) allOpaque = false
  }
  const bufs = [new VertexBuf(), new VertexBuf(), new VertexBuf()]
  const fin = (): ChunkMesh => ({ passes: [bufs[0].done(), bufs[1].done(), bufs[2].done()] })
  if (!any || allOpaque) return fin()
  for (let y = -1; y <= CS; y++) for (let z = -1; z <= CS; z++) for (let x = -1, i = at(-1, y, z); x <= CS; x++, i++) li[i] = light(ox + x, oy + y, oz + z)

  // Full cubes: greedy merged faces.
  const keyT = new Int32Array(CS * CS), keyL = new Int32Array(CS * CS), keyA = new Int32Array(CS * CS), pass = new Uint8Array(CS * CS)
  const corner = [[-1, -1], [1, -1], [1, 1], [-1, 1]]
  const lt = [0, 0, 0, 0], ao = [3, 3, 3, 3]
  for (let dir = 0; dir < 6; dir++) {
    const [na, ua, va] = AX[dir], sgn = dir & 1 ? -1 : 1
    const sn = STEP[na] * sgn, su = STEP[ua], sv = STEP[va]
    for (let n = 0; n < CS; n++) {
      let count = 0
      for (let v = 0; v < CS; v++) for (let u = 0; u < CS; u++) {
        const m = v * CS + u
        keyT[m] = -1
        const p = [0, 0, 0]; p[na] = n; p[ua] = u; p[va] = v
        const i = at(p[0], p[1], p[2]), s = st[i]
        if (!CUBE[s]) continue
        const f = i + sn, ns = st[f]
        if (FACEMASK[ns] & (1 << (dir ^ 1))) continue
        const d = defOf(s)
        if (d.pass && ns >> 6 === s >> 6) continue
        const [t, turn] = faceTile(s, dir)
        // corner light and occlusion
        let same = true
        const base = li[f]
        for (let c = 0; c < 4; c++) {
          const a = f + su * corner[c][0], b = f + sv * corner[c][1], e = a + sv * corner[c][1]
          const oa = OPAQUE[st[a]], ob = OPAQUE[st[b]], oe = OPAQUE[st[e]]
          ao[c] = oa && ob ? 0 : 3 - oa - ob - oe
          let sk = base & 31, bl = base >> 5, k = 1
          if (!oa) { sk += li[a] & 31; bl += li[a] >> 5; k++ }
          if (!ob) { sk += li[b] & 31; bl += li[b] >> 5; k++ }
          if (!oe && !(oa && ob)) { sk += li[e] & 31; bl += li[e] >> 5; k++ }
          lt[c] = Math.round(sk / k) | (Math.round(bl / k) << 5)
          if (d.emit > 14) { lt[c] |= 31 << 5; ao[c] = 3 }
          if (c && (lt[c] !== lt[0] || ao[c] !== ao[0])) same = false
        }
        if (!same) {
          const o = [p[0] * 16, p[1] * 16, p[2] * 16]
          if (sgn > 0) o[na] += 16
          quad(bufs[d.pass], dir, o, 16, 16, ao, lt, (l) => hiBits(dir, t, l, d, turn))
          continue
        }
        keyT[m] = (s << 11) | (t << 1) | turn
        keyL[m] = lt[0]; keyA[m] = ao[0]; pass[m] = d.pass
        count++
      }
      if (!count) continue
      for (let v = 0; v < CS; v++) for (let u = 0; u < CS;) {
        const m = v * CS + u, k = keyT[m]
        if (k === -1) { u++; continue }
        const l = keyL[m], a = keyA[m]
        let w = 1
        while (u + w < CS && keyT[m + w] === k && keyL[m + w] === l && keyA[m + w] === a) w++
        let h = 1
        grow: while (v + h < CS) {
          for (let q = 0; q < w; q++) { const j = m + h * CS + q; if (keyT[j] !== k || keyL[j] !== l || keyA[j] !== a) break grow }
          h++
        }
        for (let y = 0; y < h; y++) keyT.fill(-1, m + y * CS, m + y * CS + w)
        const o = [0, 0, 0]
        o[na] = (n + (sgn > 0 ? 1 : 0)) * 16; o[ua] = u * 16; o[va] = v * 16
        const d = blocks[(k >>> 11) >> 6]
        quad(bufs[pass[m]], dir, o, w * 16, h * 16, [a, a, a, a], [l, l, l, l], (q) => hiBits(dir, (k >> 1) & 1023, q, d, k & 1))
        u += w
      }
    }
  }

  // Everything else.
  const g = (x: number, y: number, z: number) => st[at(x, y, z)]
  for (let y = 0; y < CS; y++) for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
    const i = at(x, y, z), s = st[i]
    if (!s || CUBE[s]) continue
    shapeMesh(bufs[defOf(s).pass], s, x * 16, y * 16, z * 16, connectMask(g, x, y, z, s), li[i], (dir) => {
      const n = st[i + STEP[dir >> 1] * (dir & 1 ? -1 : 1)]
      return (FACEMASK[n] & (1 << (dir ^ 1))) !== 0 || (defOf(s).shape === 'pane' && n >> 6 === s >> 6 && dir >> 1 !== 1) || (defOf(s).pass === 2 && n === s)
    }, (dir) => li[i + STEP[dir >> 1] * (dir & 1 ? -1 : 1)])
  }
  return fin()
}

const max2 = (a: number, b: number) => Math.max(a & 31, b & 31) | (Math.max(a >> 5, b >> 5) << 5)

/** Emits a non-cube block. Also used for icons, held items and previews. */
export function shapeMesh(out: VertexBuf, s: number, x: number, y: number, z: number, mask: number, light: number, hidden: (dir: number) => boolean, nl: (dir: number) => number = () => light) {
  const d = defOf(s), v = variantOf(s)
  const A = [3, 3, 3, 3]
  if (d.shape === 'cross') {
    const l = light, h = (n: number) => hiBits(n, d.side, l, d)
    for (const [x0, z0, x1, z1, n] of [[2, 2, 14, 14, 4], [14, 14, 2, 2, 4], [2, 14, 14, 2, 4], [14, 2, 2, 14, 4]]) {
      out.v(x + x0, y, z + z0, 3, h(n)); out.v(x + x1, y, z + z1, 3, h(n)); out.v(x + x1, y + 16, z + z1, 3, h(n)); out.v(x + x0, y + 16, z + z0, 3, h(n))
    }
    return
  }
  if (d.shape === 'slope') return wedge(out, s, d, v, x, y, z, light, hidden)
  if (d.shape === 'text') return
  for (const b of boxesOf(s, mask)) {
    for (let dir = 0; dir < 6; dir++) {
      const [na, ua, va] = AX[dir], pos = !(dir & 1)
      const edge = pos ? b[na + 3] === 16 : b[na] === 0
      if (edge && hidden(dir)) continue
      const o = [x + b[0], y + b[1], z + b[2]]
      if (pos) o[na] += b[na + 3] - b[na]
      const [t, turn] = d.shape === 'lever' && b[1] === 0 && b[0] === 5 ? [tile('cobble'), 0] : faceTile(s, dir)
      const l = edge ? max2(light, nl(dir)) : light
      quad(out, dir, o, b[ua + 3] - b[ua], b[va + 3] - b[va], A, [l, l, l, l], (q) => hiBits(dir, t, q, d, turn))
    }
  }
}

function wedge(out: VertexBuf, s: number, d: BlockDef, v: number, x: number, y: number, z: number, light: number, hidden: (dir: number) => boolean) {
  const rot = v & 3, up = v & 4
  const p = (px: number, py: number, pz: number) => {
    if (up) py = 16 - py
    for (let i = 0; i < rot; i++) [px, pz] = [16 - pz, px]
    return [x + px, y + py, z + pz]
  }
  const emit = (pts: number[][], n: number, t: number) => {
    const h = hiBits(n, t, light, d)
    const q = up ? [...pts].reverse() : pts
    for (const c of q) out.v(c[0], c[1], c[2], 3, h)
  }
  emit([p(0, 0, 0), p(0, 16, 16), p(16, 16, 16), p(16, 0, 0)], (up ? 10 : 6) + rot, d.top)
  const back = ROT_DIR[rot]
  if (!hidden(back)) emit([p(0, 0, 16), p(16, 0, 16), p(16, 16, 16), p(0, 16, 16)], back, d.side)
  if (!hidden(up ? 2 : 3)) emit([p(0, 0, 0), p(16, 0, 0), p(16, 0, 16), p(0, 0, 16)], up ? 2 : 3, d.bottom)
  const turn = [4, 5, 2, 3, 1, 0]
  let right = 0, left = 1
  for (let i = 0; i < rot; i++) { right = turn[right]; left = turn[left] }
  if (!hidden(right)) emit([p(16, 0, 0), p(16, 16, 16), p(16, 0, 16), p(16, 0, 0)], right, d.side)
  if (!hidden(left)) emit([p(0, 0, 0), p(0, 0, 16), p(0, 16, 16), p(0, 0, 0)], left, d.side)
}

/** Geometry for a single block at the origin, fully lit. */
export function blockMesh(s: number): Uint32Array {
  const out = new VertexBuf(), d = defOf(s), full = 31
  if (CUBE[s]) {
    for (let dir = 0; dir < 6; dir++) {
      const [na] = AX[dir], o = [0, 0, 0]
      if (!(dir & 1)) o[na] = 16
      const [t, turn] = faceTile(s, dir)
      quad(out, dir, o, 16, 16, [3, 3, 3, 3], [full, full, full, full], (l) => hiBits(dir, t, l, d, turn))
    }
  } else shapeMesh(out, s, 0, 0, 0, defOf(s).shape === 'fence' ? 3 : 0, full, () => false)
  return out.done()
}
