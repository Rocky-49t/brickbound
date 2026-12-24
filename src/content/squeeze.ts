/*
 * Makes pictures small for the graphics card. It reads both kinds straight from their packed form, sixteen pixels in
 * 16 bytes: colours as BC7 (one line through the colours of each 4×4 pixels, sixteen steps on it), slopes and relief as
 * BC5 (two channels, eight steps each). That is a quarter and a half of what they would take otherwise.
 */
/** One picture and its ever smaller copies: colours, then slopes across and up, then height and shine. */
export interface Level { w: number; color: Uint8Array; slope: Uint8Array; relief: Uint8Array }

const LIN = new Float32Array(256).map((_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 })
const back = (v: number) => Math.round((v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055) * 255)
/** The same picture at half the size. Light adds up as light does, not as the numbers that stand for it. */
function half(d: Uint8Array, w: number, light: boolean): Uint8Array {
  const h = w >> 1, o = new Uint8Array(h * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) {
    const i = (y * 2 * w + x * 2) * 4, j = (y * h + x) * 4, k = i + w * 4
    for (let c = 0; c < 4; c++) o[j + c] = light && c < 3 ? back((LIN[d[i + c]] + LIN[d[i + 4 + c]] + LIN[d[k + c]] + LIN[d[k + 4 + c]]) / 4) : (d[i + c] + d[i + 4 + c] + d[k + c] + d[k + 4 + c] + 2) >> 2
  }
  return o
}

const px = new Float32Array(64), e0 = new Float32Array(4), e1 = new Float32Array(4), ix = new Uint8Array(16)
/** Four by four pixels of colour and opacity in 16 bytes. */
function bc7(d: Uint8Array, w: number, bx: number, by: number, o: Uint8Array, at: number) {
  const m = [0, 0, 0, 0]; let solid = true
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const i = (Math.min(w - 1, by + y) * w + Math.min(w - 1, bx + x)) * 4, j = (y * 4 + x) * 4; for (let c = 0; c < 4; c++) m[c] += px[j + c] = d[i + c]; if (d[i + 3] !== 255) solid = false }
  for (let c = 0; c < 4; c++) m[c] /= 16
  // The line that runs through the cloud of colours lengthwise.
  let c00 = 0, c01 = 0, c02 = 0, c03 = 0, c11 = 0, c12 = 0, c13 = 0, c22 = 0, c23 = 0, c33 = 0
  for (let j = 0; j < 64; j += 4) { const r = px[j] - m[0], g = px[j + 1] - m[1], b = px[j + 2] - m[2], a = px[j + 3] - m[3]; c00 += r * r; c01 += r * g; c02 += r * b; c03 += r * a; c11 += g * g; c12 += g * b; c13 += g * a; c22 += b * b; c23 += b * a; c33 += a * a }
  let r = c00 + 1, g = c11 + 1.1, b = c22 + 1.2, a = c33
  for (let k = 0; k < 6; k++) { const R = c00 * r + c01 * g + c02 * b + c03 * a, G = c01 * r + c11 * g + c12 * b + c13 * a, B = c02 * r + c12 * g + c22 * b + c23 * a, A = c03 * r + c13 * g + c23 * b + c33 * a, n = 1 / (Math.abs(R) + Math.abs(G) + Math.abs(B) + Math.abs(A) + 1e-9); r = R * n; g = G * n; b = B * n; a = A * n }
  const n = Math.hypot(r, g, b, a); let lo = 0, hi = 0
  if (n > 1e-6) { r /= n; g /= n; b /= n; a /= n; lo = 1e9; hi = -1e9; for (let j = 0; j < 64; j += 4) { const t = (px[j] - m[0]) * r + (px[j + 1] - m[1]) * g + (px[j + 2] - m[2]) * b + (px[j + 3] - m[3]) * a; if (t < lo) lo = t; if (t > hi) hi = t } }
  const ax = [r, g, b, a]; for (let c = 0; c < 4; c++) { e0[c] = m[c] + ax[c] * lo; e1[c] = m[c] + ax[c] * hi }
  // Seven bits a channel, and one more that all four share.
  const q = [0, 0, 0, 0, 0, 0, 0, 0], p = [1, 1]
  for (let s = 0; s < 2; s++) {
    const e = s ? e1 : e0; let best = 1e9
    for (let bit = solid ? 1 : 0; bit < 2; bit++) { let err = 0; const v = [0, 0, 0, 0]; for (let c = 0; c < 4; c++) { v[c] = Math.max(0, Math.min(127, Math.round((e[c] - bit) / 2))); const z = v[c] * 2 + bit - e[c]; err += z * z } if (err < best) { best = err; p[s] = bit; for (let c = 0; c < 4; c++) q[s * 4 + c] = v[c] } }
  }
  const dr = q[4] * 2 + p[1] - q[0] * 2 - p[0], dg = q[5] * 2 + p[1] - q[1] * 2 - p[0], db = q[6] * 2 + p[1] - q[2] * 2 - p[0], da = q[7] * 2 + p[1] - q[3] * 2 - p[0], L = 15 / Math.max(1, dr * dr + dg * dg + db * db + da * da)
  for (let i = 0, j = 0; i < 16; i++, j += 4) { const t = ((px[j] - q[0] * 2 - p[0]) * dr + (px[j + 1] - q[1] * 2 - p[0]) * dg + (px[j + 2] - q[2] * 2 - p[0]) * db + (px[j + 3] - q[3] * 2 - p[0]) * da) * L; ix[i] = t < 0 ? 0 : t > 15 ? 15 : (t + 0.5) | 0 }
  const swap = ix[0] > 7, A0 = swap ? 4 : 0, A1 = swap ? 0 : 4 // the first index has to do with three bits
  if (swap) for (let i = 0; i < 16; i++) ix[i] = 15 - ix[i]
  const R0 = q[A0], R1 = q[A1], G0 = q[A0 + 1], G1 = q[A1 + 1], B0 = q[A0 + 2], B1 = q[A1 + 2], a0 = q[A0 + 3], a1 = q[A1 + 3], P0 = p[swap ? 1 : 0], P1 = p[swap ? 0 : 1]
  o[at] = 64 | (R0 << 7); o[at + 1] = (R0 >> 1) | (R1 << 6); o[at + 2] = (R1 >> 2) | (G0 << 5); o[at + 3] = (G0 >> 3) | (G1 << 4); o[at + 4] = (G1 >> 4) | (B0 << 3); o[at + 5] = (B0 >> 5) | (B1 << 2); o[at + 6] = (B1 >> 6) | (a0 << 1); o[at + 7] = a1 | (P0 << 7)
  o[at + 8] = P1 | (ix[0] << 1) | (ix[1] << 4); for (let i = 1; i < 8; i++) o[at + 8 + i] = ix[i * 2] | (ix[i * 2 + 1] << 4)
}
/** One channel of four by four pixels in 8 bytes. */
function bc4(d: Uint8Array, ch: number, w: number, bx: number, by: number, o: Uint8Array, at: number) {
  let lo = 255, hi = 0
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const v = (px[y * 4 + x] = d[(Math.min(w - 1, by + y) * w + Math.min(w - 1, bx + x)) * 4 + ch]); if (v < lo) lo = v; if (v > hi) hi = v }
  o[at] = hi; o[at + 1] = lo; if (hi === lo) { o.fill(0, at + 2, at + 8); return }
  const k = 7 / (hi - lo)
  for (let h = 0; h < 2; h++) { let bits = 0; for (let i = 0; i < 8; i++) { const t = ((hi - px[h * 8 + i]) * k + 0.5) | 0; bits |= (t === 0 ? 0 : t === 7 ? 1 : t + 1) << (i * 3) } o[at + 2 + h * 3] = bits; o[at + 3 + h * 3] = bits >> 8; o[at + 4 + h * 3] = bits >> 16 }
}
/** How many bytes a picture of `w` pixels across takes: colours, slopes, relief. */
export const bytes = (w: number, packed: boolean): [number, number, number] => { const b = Math.max(1, w >> 2) ** 2 * 16; return packed ? [b, b, b] : [w * w * 4, w * w * 2, w * w * 2] }
/** All sizes of one tile. `packed` for cards that read BC7 and BC5, plain bytes otherwise. */
export function squeeze(rgba: Uint8Array, bump: Uint8Array, size: number, packed: boolean): Level[] {
  const out: Level[] = []
  for (let w = size, c = rgba, b = bump; ; w >>= 1) {
    const [n, m] = bytes(w, packed), l: Level = { w, color: new Uint8Array(n), slope: new Uint8Array(m), relief: new Uint8Array(m) }
    if (packed) for (let y = 0, at = 0; y < w; y += 4) for (let x = 0; x < w; x += 4, at += 16) { bc7(c, w, x, y, l.color, at); bc4(b, 0, w, x, y, l.slope, at); bc4(b, 1, w, x, y, l.slope, at + 8); bc4(b, 2, w, x, y, l.relief, at); bc4(b, 3, w, x, y, l.relief, at + 8) }
    else { l.color.set(c); for (let i = 0, j = 0; i < b.length; i += 4, j += 2) { l.slope[j] = b[i]; l.slope[j + 1] = b[i + 1]; l.relief[j] = b[i + 2]; l.relief[j + 1] = b[i + 3] } }
    out.push(l); if (w === 1) return out
    c = half(c, w, true); b = half(b, w, false)
  }
}
/** A tile at half its size, for whatever the graphics card is not asked about. */
export const halved = (rgba: Uint8Array, bump: Uint8Array, size: number) => ({ rgba: half(rgba, size, true), bump: half(bump, size, false) })
