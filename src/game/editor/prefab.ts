import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate'
import { AIR, blocks, byKey } from '../../content/blocks'
import { tileColor } from '../../content/textures'
import { b64, unb64 } from '../../net/codec'
import { SKIP, type Clip } from './ops'

/** Clips are stored with block keys, so they survive new blocks being added. */
export function packClip(c: Clip): string {
  const pal: string[] = [], at = new Map<number, number>(), data = new Uint16Array(c.data.length)
  c.data.forEach((s, i) => { if (s === SKIP) { data[i] = SKIP; return } const id = s >> 6; if (!at.has(id)) { at.set(id, pal.length); pal.push(blocks[id].key) } data[i] = (at.get(id)! << 6) | (s & 63) })
  const head = strToU8(JSON.stringify({ v: 1, size: c.size, pal, meta: c.meta })), out = new Uint8Array(4 + head.length + data.length * 2)
  new DataView(out.buffer).setUint32(0, head.length, true); out.set(head, 4)
  for (let i = 0, p = 4 + head.length; i < data.length; i++) { out[p++] = data[i] & 255; out[p++] = data[i] >> 8 }
  return b64(deflateSync(out, { level: 8 }))
}
export function unpackClip(s: string): Clip {
  const d = inflateSync(unb64(s)), n = new DataView(d.buffer, d.byteOffset).getUint32(0, true), h = JSON.parse(strFromU8(d.subarray(4, 4 + n)))
  const [a, b, c] = h.size as number[], len = a * b * c
  if (!(len > 0 && len <= 2_000_000) || d.length !== 4 + n + len * 2) throw new Error('This prefab is damaged')
  const ids = (h.pal as string[]).map((k) => byKey.get(k)?.id ?? 0), data = new Uint16Array(len)
  for (let i = 0, p = 4 + n; i < len; i++, p += 2) { const v = d[p] | (d[p + 1] << 8); data[i] = v === SKIP ? SKIP : ids[v >> 6] ? (ids[v >> 6] << 6) | (v & 63) : AIR }
  return { size: h.size, data, meta: h.meta ?? [] }
}
/** A small isometric picture made straight from block colors. */
export function drawClip(c: Clip, w = 240, h = 180): string {
  const cv = document.createElement('canvas'), g = cv.getContext('2d')!, [sx, sy, sz] = c.size
  cv.width = w; cv.height = h
  const k = Math.min((w - 12) / ((sx + sz) * 0.866), (h - 12) / ((sx + sz) * 0.5 + sy)), step = Math.max(1, Math.ceil(1.2 / k))
  const at = (x: number, y: number, z: number) => (x < 0 || y < 0 || z < 0 || x >= sx || y >= sy || z >= sz ? 0 : (c.data[(y * sz + z) * sx + x] === SKIP ? 0 : c.data[(y * sz + z) * sx + x]))
  const ox = w / 2 - ((sx - sz) * 0.866 * k) / 2, oy = h / 2 + ((sy - (sx + sz) * 0.5) * k) / 2
  const P = (x: number, y: number, z: number): [number, number] => [ox + (x - z) * 0.866 * k, oy + ((x + z) * 0.5 - y) * k]
  const face = (col: string, ps: [number, number][]) => { g.fillStyle = g.strokeStyle = col; g.lineWidth = 0.6; g.beginPath(); ps.forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b))); g.closePath(); g.fill(); g.stroke() }
  for (let y = 0; y < sy; y += step) for (let z = 0; z < sz; z += step) for (let x = 0; x < sx; x += step) {
    const s = at(x, y, z); if (!s) continue
    const d = blocks[s >> 6], rgb = (f: number, m: number) => `rgb(${tileColor(f === 2 ? d.top : d.side).map((v) => Math.round(v * m)).join(',')})`, e = step
    if (!at(x, y + e, z)) face(rgb(2, 1), [P(x, y + e, z), P(x + e, y + e, z), P(x + e, y + e, z + e), P(x, y + e, z + e)])
    if (!at(x, y, z + e)) face(rgb(4, 0.8), [P(x, y + e, z + e), P(x + e, y + e, z + e), P(x + e, y, z + e), P(x, y, z + e)])
    if (!at(x + e, y, z)) face(rgb(0, 0.62), [P(x + e, y + e, z), P(x + e, y + e, z + e), P(x + e, y, z + e), P(x + e, y, z)])
  }
  return cv.toDataURL('image/png')
}
