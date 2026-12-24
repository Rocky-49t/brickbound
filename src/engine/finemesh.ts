import { blocks, connectMask, CUBE, defOf, OPAQUE } from '../content/blocks'
import { isBits, Mini, propsOf, type Fine, type Space } from './fine'
import { AX, CU, CV, FLIP, faceTile, hiBits, oneThing, shapeMesh, VertexBuf } from './mesher'

/**
 * Vertices of small blocks, four uint32 each: x16 y16 (1/256 block), z16 ao2, u16 v16 (1/64 tile), and the second
 * word of an ordinary vertex. Unlike ordinary ones they carry their own place on the picture.
 */
export class FineBuf {
  a = new Uint32Array(1 << 10)
  n = 0
  v(x: number, y: number, z: number, ao: number, u: number, v: number, hi: number) {
    if (this.n + 4 > this.a.length) { const b = new Uint32Array(this.a.length * 2); b.set(this.a); this.a = b }
    this.a[this.n++] = (x | (y << 16)) >>> 0; this.a[this.n++] = (z | (ao << 16)) >>> 0; this.a[this.n++] = ((u & 65535) | (v << 16)) >>> 0; this.a[this.n++] = hi >>> 0
  }
  done() { return this.a.slice(0, this.n) }
}

const R = 18, R2 = R * R
const cell = (x: number, y: number, z: number) => ((y + 1) * R + z + 1) * R + x + 1
const CSTEP = [1, R2, R]
/** What fills each part of the cell and the rim around it: 0 nothing, 1 blocks the view, 2 and up a see-through material. */
const full = new Uint16Array(R * R2)
const key = new Int32Array(256)
let tmp: VertexBuf // made on first use, since the mesher and this file need each other
const ao = [3, 3, 3, 3], p = [0, 0, 0]
const code = (s: number) => (blocks[s >> 6].pass === 0 ? 1 : 2 + (s >> 6))

/** Fills in the rim from the cells next door. */
function surround(sp: Space, f: Fine, X: number, Y: number, Z: number) {
  const kind = f.pal.map((q, i) => (i && q.raw ? code(q.s) : 0))
  full.fill(0)
  for (let y = 0, i = 0; y < 16; y++) for (let z = 0; z < 16; z++) for (let x = 0, o = cell(0, y, z); x < 16; x++, i++, o++) full[o] = kind[f.vox[i]]
  for (let dy = -1; dy < 2; dy++) for (let dz = -1; dz < 2; dz++) for (let dx = -1; dx < 2; dx++) {
    if (!dx && !dy && !dz) continue
    const s = sp.get(X + dx, Y + dy, Z + dz)
    if (!s) continue
    const g = isBits(s) ? sp.fineAt(X + dx, Y + dy, Z + dz) : null
    if (!g && !CUBE[s]) continue
    const k = g ? g.pal.map((q, i) => (i && q.raw ? code(q.s) : 0)) : null, c = OPAQUE[s] ? 1 : code(s)
    for (let y = dy < 0 ? -1 : dy ? 16 : 0, y1 = dy < 0 ? 0 : dy ? 17 : 16; y < y1; y++) for (let z = dz < 0 ? -1 : dz ? 16 : 0, z1 = dz < 0 ? 0 : dz ? 17 : 16; z < z1; z++) for (let x = dx < 0 ? -1 : dx ? 16 : 0, x1 = dx < 0 ? 0 : dx ? 17 : 16; x < x1; x++) full[cell(x, y, z)] = k ? k[g!.vox[((y & 15) << 8) | ((z & 15) << 4) | (x & 15)]] : c
  }
}

/**
 * Meshes one cell of small blocks at x, y, z in its chunk; `base` is the chunk's corner in the world.
 * `light` is the light in the cell itself and `next` that of the cell in a direction.
 */
export function fineMesh(out: FineBuf[], f: Fine, x: number, y: number, z: number, base: number[], sp: Space, light: number, next: (dir: number) => number) {
  tmp ??= new VertexBuf()
  const X = base[0] + x, Y = base[1] + y, Z = base[2] + z, props = propsOf(f), at = [x, y, z]
  surround(sp, f, X, Y, Z)
  // Light arrives from the open side, so that a wall thinner than a block is not lit from behind.
  let around = light
  for (let d = 0; d < 6; d++) { const l = next(d); around = Math.max(around & 31, l & 31) | (Math.max(around >> 5, l >> 5) << 5) }
  const lit = [0, 1, 2, 3, 4, 5].map((d) => { const [i, j, k] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]][d], s = sp.get(X + i, Y + j, Z + k); if (OPAQUE[s]) return light || around; const l = next(d); return Math.max(l & 31, (light & 31) - 6) | (Math.max(l >> 5, light >> 5) << 5) })
  for (let dir = 0; dir < 6; dir++) {
    const [na, ua, va] = AX[dir], sn = CSTEP[na] * (dir & 1 ? -1 : 1), su = CSTEP[ua], sv = CSTEP[va], L = lit[dir]
    for (let n = 0; n < 16; n++) {
      let count = 0
      for (let v = 0, m = 0; v < 16; v++) for (let u = 0, i = cell(0, 0, 0) + n * CSTEP[na] + v * sv; u < 16; u++, m++, i += su) {
        key[m] = -1
        const k = full[i]
        if (!k) continue
        const q = i + sn, b = full[q]
        if (b === 1 || b === k) continue
        const o = [0, 0, 0]; o[na] = n; o[ua] = u; o[va] = v
        const w = f.vox[(o[1] << 8) | (o[2] << 4) | o[0]]
        let a = 0
        if (blocks[f.pal[w].s >> 6].emit > 14) a = 0xff
        else for (let c = 0; c < 4; c++) { const r = q + (CU[c] ? su : -su), t = q + (CV[c] ? sv : -sv), e = r + (CV[c] ? sv : -sv), oa = full[r] === 1 ? 1 : 0, ob = full[t] === 1 ? 1 : 0; a |= (oa && ob ? 0 : 3 - oa - ob - (full[e] === 1 ? 1 : 0)) << (c * 2) }
        key[m] = (w << 8) | a; count++
      }
      if (!count) continue
      for (let v = 0; v < 16; v++) for (let u = 0; u < 16;) {
        const m = v * 16 + u, k = key[m]
        if (k < 0) { u++; continue }
        for (let c = 0; c < 4; c++) ao[c] = (k >> (c * 2)) & 3
        let w = 1, h = 1
        if (ao[0] === ao[1] && ao[3] === ao[2]) while (u + w < 16 && key[m + w] === k) w++
        if (ao[0] === ao[3] && ao[1] === ao[2]) grow: while (v + h < 16) { for (let q = 0; q < w; q++) if (key[m + h * 16 + q] !== k) break grow; h++ }
        for (let j = 0; j < h; j++) key.fill(-1, m + j * 16, m + j * 16 + w)
        const q = f.pal[k >> 8], d = defOf(q.s), [t, turn] = faceTile(q.s, dir), start = ao[0] + ao[2] > ao[1] + ao[3] ? 0 : 1, light = d.emit > 14 ? L | (31 << 5) : L
        const hi = (hiBits(dir, t, light, { ...d, sway: d.sway === 1 ? 0 : d.sway }, turn, dir === 3 && d.tint === 1 ? 0 : d.tint) | (start << 31)) >>> 0, b = out[d.pass]
        for (let c = 0; c < 4; c++) {
          const i = (FLIP[dir] ? start + 4 - c : start + c) & 3
          p[na] = n + (dir & 1 ? 0 : 1); p[ua] = u + CU[i] * w; p[va] = v + CV[i] * h
          const px = at[0] * 16 + p[0], py = at[1] * 16 + p[1], pz = at[2] * 16 + p[2], k = 2 ** (q.l + 2) // sixteenths to 1/64 tile
          // a giant's picture starts at its own corner, not at that of the grid
          const o = q.o ?? 0, ux = q.l < 0 ? (o & 3) * 16 + p[0] : px, uy = q.l < 0 ? ((o >> 2) & 3) * 16 + p[1] : py, uz = q.l < 0 ? (o >> 4) * 16 + p[2] : pz
          b.v(px * 16, py * 16, pz * 16, ao[i], (dir < 2 ? uz : ux) * k, (dir >> 1 === 1 ? uz : uy) * k, hi)
        }
        u += w
      }
    }
  }
  for (const q of props) {
    const d = defOf(q.p.s), l = q.p.l, view = new Mini(sp, l), k = q.n, MX = X * (1 << l) + q.x / k, MY = Y * (1 << l) + q.y / k, MZ = Z * (1 << l) + q.z / k
    tmp.n = 0
    const hide = (dir: number) => { const s = view.get(MX + (dir === 0 ? 1 : dir === 1 ? -1 : 0), MY + (dir === 2 ? 1 : dir === 3 ? -1 : 0), MZ + (dir === 4 ? 1 : dir === 5 ? -1 : 0)); return !!OPAQUE[s] || ((d.pass === 2 || d.shape === 'pane') && s >> 6 === q.p.s >> 6 && (d.shape !== 'pane' || dir >> 1 !== 1)) || (s >> 6 === q.p.s >> 6 && oneThing(q.p.s, s, dir)) }
    shapeMesh(tmp, d.sway === 1 ? q.p.s : q.p.s, 0, 0, 0, connectMask(view.get, MX, MY, MZ, q.p.s), around, hide, () => around)
    const b = out[d.pass]
    for (let i = 0; i < tmp.n; i += 2) {
      const a = tmp.a[i], hi = tmp.a[i + 1], vx = a & 1023, vy = (a >> 10) & 1023, vz = (a >> 20) & 1023, n = hi & 15
      const u = n < 2 ? vz : vx, w = n < 2 || (n > 3 && n < 6) ? vy : vz
      // small plants keep still: the wind would carry them off their spot
      b.v((x * 16 + q.x) * 16 + vx * k, (y * 16 + q.y) * 16 + vy * k, (z * 16 + q.z) * 16 + vz * k, a >>> 30, u * 4, w * 4, ((hi >>> 25) & 3) === 1 ? (hi & ~(3 << 25)) >>> 0 : hi)
    }
  }
}
