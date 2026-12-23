/**
 * Sorts the faces of a chunk by the way they point, so that whole groups which face away can be left out:
 * from any one spot at most three of the six sides of a block can be seen.
 *
 * Order of the groups: faces at an angle, up, east, south, west, north, down. The two sides seen from a corner
 * and the tops then mostly lie next to each other and go out in one piece. Faces that no daylight reaches follow
 * in the same order: the sun never shines on them, so they cannot cast a shadow either.
 */
export const AT = { odd: 0, up: 1, east: 2, south: 3, west: 4, north: 5, down: 6 } as const

/** `per` is the number of words a vertex takes: 2 for ordinary blocks, 4 for small ones. The result says where each group starts, in faces. */
export function byFacing(a: Uint32Array, per: 2 | 4): { data: Uint32Array; cut: number[] } {
  const W = per * 4, n = a.length / W, side = new Uint8Array(n), count = new Uint32Array(15), p = POS
  for (let q = 0; q < n; q++) {
    let day = 0
    for (let v = 0, o = q * W; v < 4; v++, o += per) {
      const w = a[o]; day |= a[o + per - 1] & (31 << 14)
      if (per === 2) { p[v * 3] = w & 1023; p[v * 3 + 1] = (w >>> 10) & 1023; p[v * 3 + 2] = (w >>> 20) & 1023 }
      else { p[v * 3] = w & 65535; p[v * 3 + 1] = w >>> 16; p[v * 3 + 2] = a[o + 1] & 65535 }
    }
    let g: number = AT.odd
    for (let k = 0; k < 3; k++) if (p[k] === p[3 + k] && p[k] === p[6 + k] && p[k] === p[9 + k]) {
      const i = (k + 1) % 3, j = (k + 2) % 3, s = (p[3 + i] - p[i]) * (p[6 + j] - p[j]) - (p[3 + j] - p[j]) * (p[6 + i] - p[i])
      if (s) g = s > 0 ? FRONT[k] : BACK[k]
      break
    }
    if (!day) g += 7
    side[q] = g; count[g + 1]++
  }
  const cut = [0]; for (let g = 1; g < 15; g++) cut.push(cut[g - 1] + count[g])
  const data = new Uint32Array(a.length), at = cut.slice()
  for (let q = 0; q < n; q++) { let o = at[side[q]]++ * W, i = q * W; for (const e = i + W; i < e; ) data[o++] = a[i++] }
  return { data, cut }
}
const POS = new Int32Array(12), FRONT = [AT.east, AT.up, AT.south], BACK = [AT.west, AT.down, AT.north]

/** Which groups can be seen from a place, as bits. The chunk is 32 wide and starts at 0; `m` is how far faces may stray. */
export const seenFrom = (x: number, y: number, z: number, m = 0.25) =>
  (1 | (y > -m ? 2 : 0) | (x > -m ? 4 : 0) | (z > -m ? 8 : 0) | (x < 32 + m ? 16 : 0) | (z < 32 + m ? 32 : 0) | (y < 32 + m ? 64 : 0)) * 129
/** Which are needed for the shadows of light from one direction. */
export const seenAlong = (x: number, y: number, z: number) => 1 | (y > 0 ? 2 : 0) | (x > 0 ? 4 : 0) | (z > 0 ? 8 : 0) | (x < 0 ? 16 : 0) | (z < 0 ? 32 : 0) | (y < 0 ? 64 : 0)

/** Joins the wanted groups into as few runs as possible, as pairs of first face and number of faces. Small gaps are drawn along. */
export function runs(cut: number[], mask: number, out: number[], gap = 40) {
  out.length = 0
  for (let g = 0; g < 14; g++) {
    const a = cut[g], b = cut[g + 1]
    if (a === b || !(mask & (1 << g))) continue
    const n = out.length, end = n ? out[n - 2] + out[n - 1] : -1e9
    if (a - end <= gap) out[n - 1] = b - out[n - 2]; else out.push(a, b - a)
  }
  return out
}
