import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate'
import { blocks, byKey } from '../content/blocks'
import { NCHUNK, templateOf, VOL, type Batch, type World } from '../engine/world'

export type Meta = { text?: string; color?: string; size?: number; links?: number[] }
export type MetaMap = Map<number, Meta>

class Out {
  a = new Uint8Array(4096); n = 0
  byte(v: number) { if (this.n === this.a.length) { const b = new Uint8Array(this.n * 2); b.set(this.a); this.a = b } this.a[this.n++] = v }
  int(v: number) { while (v > 127) { this.byte((v & 127) | 128); v >>>= 7 } this.byte(v) }
  bytes(b: Uint8Array) { this.int(b.length); for (const x of b) this.byte(x) }
  done() { return this.a.subarray(0, this.n) }
}
class In {
  n = 0
  constructor(public a: Uint8Array) {}
  int() { let v = 0, s = 0, b; do { if (this.n >= this.a.length) throw new Error('Truncated data'); b = this.a[this.n++]; v |= (b & 127) << s; s += 7 } while (b & 128); return v >>> 0 }
  bytes() { const l = this.int(); const r = this.a.subarray(this.n, this.n + l); this.n += l; return r }
}

/** Runs of consecutive cells sharing a value: gap, length, value. */
export function encodeBatch(b: Batch): Uint8Array {
  const o = new Out(); o.int(b.size)
  for (const [ci, { idx, val }] of b) {
    o.int(ci)
    let runs = 0
    for (let i = 0; i < idx.length; i++) if (!i || idx[i] !== idx[i - 1] + 1 || val[i] !== val[i - 1]) runs++
    o.int(runs)
    let end = 0
    for (let i = 0; i < idx.length;) { let j = i + 1; while (j < idx.length && idx[j] === idx[j - 1] + 1 && val[j] === val[i]) j++; o.int(idx[i] - end); o.int(j - i); o.int(val[i]); end = idx[i] + j - i; i = j }
  }
  const raw = o.done()
  return raw.length > 64 ? prefix(1, deflateSync(raw, { level: 4 })) : prefix(0, raw)
}
const prefix = (p: number, d: Uint8Array) => { const r = new Uint8Array(d.length + 1); r[0] = p; r.set(d, 1); return r }
export function decodeBatch(d: Uint8Array): Batch {
  const r = new In(d[0] ? inflateSync(d.subarray(1)) : d.subarray(1)), out: Batch = new Map(), n = r.int()
  if (n > NCHUNK) throw new Error('Bad batch')
  for (let c = 0; c < n; c++) {
    const ci = r.int(), runs = r.int(), idx = new Uint16Array(VOL), val = new Uint16Array(VOL)
    if (ci >= NCHUNK) throw new Error('Bad chunk')
    let k = 0, pos = 0
    for (let i = 0; i < runs; i++) { pos += r.int(); const len = r.int(), v = r.int(); if (pos + len > VOL || v >> 6 >= blocks.length) throw new Error('Bad run'); for (let j = 0; j < len; j++) { idx[k] = pos++; val[k++] = v } }
    out.set(ci, { idx: idx.slice(0, k), val: val.slice(0, k) })
  }
  return out
}

/** Whole world. Stores block keys, so saves survive changes to the block list. */
export function encodeWorld(w: World, meta: MetaMap): Uint8Array {
  const o = new Out(), pal = new Map<number, number>(), body = new Out()
  let n = 0
  const pid = (s: number) => { let p = pal.get(s >> 6); if (p === undefined) pal.set(s >> 6, (p = pal.size)); return (p << 6) | (s & 63) }
  for (let ci = 0; ci < NCHUNK; ci++) {
    if (!w.owned[ci]) continue
    const c = w.chunks[ci], t = templateOf(ci)
    if (c.every((v, i) => v === t[i])) continue
    n++; body.int(ci)
    for (let i = 0; i < VOL;) { let j = i + 1; while (j < VOL && c[j] === c[i]) j++; body.int(j - i); body.int(pid(c[i])); i = j }
  }
  o.bytes(strToU8(JSON.stringify({ v: 1, palette: [...pal.keys()].map((i) => blocks[i].key), meta: [...meta] })))
  o.int(n)
  const head = o.done(), b = body.done(), all = new Uint8Array(head.length + b.length)
  all.set(head); all.set(b, head.length)
  return deflateSync(all, { level: 6 })
}
export function decodeWorld(d: Uint8Array): { chunks: Map<number, Uint16Array>; meta: MetaMap } {
  const r = new In(inflateSync(d)), h = JSON.parse(strFromU8(r.bytes())), pal: number[] = h.palette.map((k: string) => (byKey.get(k)?.id ?? 0) << 6)
  const chunks = new Map<number, Uint16Array>(), n = r.int()
  for (let c = 0; c < n; c++) {
    const ci = r.int(), a = new Uint16Array(VOL)
    if (ci >= NCHUNK) throw new Error('Bad chunk')
    for (let i = 0; i < VOL;) { const len = r.int(), v = r.int(); if (!len || i + len > VOL) throw new Error('Bad run'); a.fill((pal[v >> 6] ?? 0) | (v & 63), i, i + len); i += len }
    chunks.set(ci, a)
  }
  return { chunks, meta: new Map(h.meta) }
}
/** What must change to turn `w` into a decoded world. */
export function diffWorld(w: World, chunks: Map<number, Uint16Array>): Batch {
  const out: Batch = new Map()
  for (let ci = 0; ci < NCHUNK; ci++) {
    const want = chunks.get(ci) ?? templateOf(ci), have = w.chunks[ci]
    if (want === have) continue
    const idx: number[] = []
    for (let i = 0; i < VOL; i++) if (want[i] !== have[i]) idx.push(i)
    if (idx.length) out.set(ci, { idx: Uint16Array.from(idx), val: Uint16Array.from(idx, (i) => want[i]) })
  }
  return out
}
export const b64 = (d: Uint8Array) => { let s = ''; for (let i = 0; i < d.length; i += 32768) s += String.fromCharCode(...d.subarray(i, i + 32768)); return btoa(s) }
export const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
