import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate'
import { AIR, blocks, boxesOf, byKey, connectMask, OPAQUE } from '../../content/blocks'
import { tileColor } from '../../content/textures'
import { b64, unb64 } from '../../net/codec'
import { isBits, mainOf } from '../../engine/fine'
import { rotateClip, SKIP, type Clip } from './ops'
import { boxesIn, clipSpace } from './scale'

/** Clips are stored with block keys, so they survive new blocks being added. */
export function packClip(c: Clip): string {
  const pal: string[] = [], at = new Map<number, number>(), data = new Uint16Array(c.data.length)
  c.data.forEach((s, i) => { if (s === SKIP) { data[i] = SKIP; return } const id = s >> 6; if (!at.has(id)) { at.set(id, pal.length); pal.push(blocks[id].key) } data[i] = (at.get(id)! << 6) | (s & 63) })
  const head = strToU8(JSON.stringify({ v: 1, size: c.size, pal, meta: c.meta, sink: c.sink, base: c.base })), out = new Uint8Array(4 + head.length + data.length * 2)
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
  return { size: h.size, data, meta: h.meta ?? [], sink: h.sink, base: h.base }
}
/** A small isometric picture made straight from block colors. */
export function drawClip(c: Clip, w = 240, h = 180): string {
  const cv = document.createElement('canvas'), g = cv.getContext('2d')!, [sx, sy, sz] = c.size
  cv.width = w; cv.height = h
  const k = Math.min((w - 12) / ((sx + sz) * 0.866), (h - 12) / ((sx + sz) * 0.5 + sy)), step = Math.max(1, Math.ceil(1.2 / k))
  const at = (x: number, y: number, z: number) => (x < 0 || y < 0 || z < 0 || x >= sx || y >= sy || z >= sz ? 0 : (c.data[(y * sz + z) * sx + x] === SKIP ? 0 : c.data[(y * sz + z) * sx + x]))
  const sp = clipSpace(c), ox = w / 2 - ((sx - sz) * 0.866 * k) / 2, oy = h / 2 + ((sy - (sx + sz) * 0.5) * k) / 2
  const P = (x: number, y: number, z: number): [number, number] => [ox + (x - z) * 0.866 * k, oy + ((x + z) * 0.5 - y) * k]
  const face = (col: string, ps: [number, number][]) => { g.fillStyle = g.strokeStyle = col; g.lineWidth = 0.6; g.beginPath(); ps.forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b))); g.closePath(); g.fill(); g.stroke() }
  for (let y = 0; y < sy; y += step) for (let z = 0; z < sz; z += step) for (let x = 0; x < sx; x += step) {
    const s = at(x, y, z); if (!s) continue
    const small = isBits(s), d = blocks[(small ? mainOf(sp.fineAt(x, y, z)) : s) >> 6], full = step > 1 || !!OPAQUE[s] || d.shape === 'cube', hid = (a: number, b: number, e: number) => { const n = at(a, b, e); return n && (step > 1 || OPAQUE[n] || (n === s && full)) }
    if (full && hid(x, y + step, z) && hid(x, y, z + step) && hid(x + step, y, z)) continue
    const rgb = (f: number, m: number) => `rgb(${tileColor(f === 2 ? d.top : d.side).map((v) => Math.round(v * m)).join(',')})`
    const boxes = full ? [[0, 0, 0, 16 * step, 16 * step, 16 * step]] : small ? boxesIn(sp, x, y, z, s).map((b) => [...b]).sort((a, b) => a[0] + a[1] + a[2] - b[0] - b[1] - b[2]) : d.shape === 'cross' ? [[3, 0, 3, 13, 12, 13]] : boxesOf(s, connectMask(at, x, y, z, s)).map((b) => [...b]).sort((a, b) => a[0] + a[1] + a[2] - b[0] - b[1] - b[2])
    for (const b of boxes) {
      const [x0, y0, z0, x1, y1, z1] = [x + b[0] / 16, y + b[1] / 16, z + b[2] / 16, x + b[3] / 16, y + b[4] / 16, z + b[5] / 16]
      if (!full || !hid(x, y + step, z)) face(rgb(2, 1), [P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)])
      if (!full || !hid(x, y, z + step)) face(rgb(4, 0.8), [P(x0, y1, z1), P(x1, y1, z1), P(x1, y0, z1), P(x0, y0, z1)])
      if (!full || !hid(x + step, y, z)) face(rgb(0, 0.62), [P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1), P(x1, y0, z0)])
    }
  }
  return cv.toDataURL('image/png')
}

const shots = new Map<string, Promise<string>>()
let line: Promise<unknown> = Promise.resolve()
/** Pictures of the built-in assets, drawn one at a time so that the window stays quick. */
export function assetShot(id: string, make: () => Clip): Promise<string> {
  let p = shots.get(id)
  if (!p) { p = line.then(() => new Promise<string>((r) => setTimeout(() => r(drawClip(rotateClip(rotateClip(make())), 176, 132)), 0))); line = p.catch(() => {}); shots.set(id, p) }
  return p
}
