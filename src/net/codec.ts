import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate'
import { blocks, byKey } from '../content/blocks'
import type { RigSave } from '../motion/rigs'
import type { Zone } from '../weapons/nuke'
import type { Plan } from '../works/plans'
import { chunkKey, chunkPos, flatColumn, posKey, VOL, yardCol, type Batch, type World } from '../engine/world'

/** One pile of items: key, how many, and wear for tools. */
export type Stack = [string, number, number?]
export type Slots = (Stack | null)[]
/** Extra data attached to a block: text, wiring, or what is inside it. */
export type Meta = { /** How cracked it is, 1 to 9. */ hurt?: number; /** The design of a shell that lies there. */ shell?: string; text?: string; color?: string; size?: number; links?: number[]; /** For each link the output it starts from and the input it leads to; missing means the plain one. */ ends?: [string, string][]; /** What a tank or battery holds, and how much. */ tank?: [string, number]; /** What is on a belt: item, how many, how far along, from which side, and wear. */ load?: [id: string, n: number, t: number, from: number, wear?: number][]; items?: Slots; fire?: number; heat?: number; cook?: number; at?: number; /** The design of a flag, and its quarter turns. */ flag?: string; turn?: number; /** Smaller blocks inside this one; see engine/fine.ts. */ bits?: string; /** Painted colours of grass, leaves and water; see engine/looks.ts. */ look?: string; /** Glue: bits 0–5 join it to the neighbour on that side, bits 6–11 part them. */ g?: number; /** What a machine is set to; see works/forms.ts. */ cfg?: Cfg; /** What a Blueprint Table wants to have built; see works/plans.ts. */ plan?: Plan; /** The other coupling this one holds on to, or the cell a winch has on its hook, and where in that cell. */ tie?: number; hook?: [number, number, number] }
export type Cfg = Record<string, unknown>
export type MetaMap = Map<number, Meta>
export interface Waypoint { id: number; name: string; x: number; y: number; z: number; color: string; from?: string; /** Not shown in the world or on the compass for now. */ off?: boolean; /** Marks a gravestone, with the moment of death. */ grave?: number }
/** What a world remembers about each player. */
export interface Person { name: string; size?: number; mode?: 'creative' | 'survival'; inv?: Slots; armor?: Slots; off?: Stack | null; hp?: number; food?: number; sat?: number; pos?: [number, number, number, number]; spawn?: [number, number, number]; ways?: Waypoint[]; seen?: string }
export interface MobSave { k: string; x: number; y: number; z: number; h?: number; d?: Record<string, unknown> }
/** Everything in a save apart from the blocks. */
export interface Extras { meta: MetaMap; people: Record<string, Person>; mobs: MobSave[]; pop: string[]; time?: number; /** Everything that moves; its blocks are among the others. */ rigs?: RigSave[]; /** Columns of an older world that keep the rock they had. */ kept?: string; /** Fallout. */ dust?: Zone[] }
/** A line of chat as it is remembered: when, who, what, and what kind of line it was. */
export interface Said { at: number; from: string; text: string; kind: 'chat' | 'info' | 'announce'; role?: 'owner' | 'coowner' | 'builder' | 'visitor' }
export const noExtras = (): Extras => ({ meta: new Map(), people: {}, mobs: [], pop: [] })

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
function writeBatch(o: Out, b: Batch, map = (s: number) => s) {
  o.int(b.size)
  let last = 0
  for (const ci of [...b.keys()].sort((p, q) => p - q)) {
    const { idx, val } = b.get(ci)!
    o.int(ci - last); last = ci
    let runs = 0
    for (let i = 0; i < idx.length; i++) if (!i || idx[i] !== idx[i - 1] + 1 || val[i] !== val[i - 1]) runs++
    o.int(runs)
    let end = 0
    for (let i = 0; i < idx.length;) { let j = i + 1; while (j < idx.length && idx[j] === idx[j - 1] + 1 && val[j] === val[i]) j++; o.int(idx[i] - end); o.int(j - i); o.int(map(val[i])); end = idx[i] + j - i; i = j }
  }
}
export function encodeBatch(b: Batch): Uint8Array {
  const o = new Out(); writeBatch(o, b)
  const raw = o.done()
  return raw.length > 64 ? prefix(1, deflateSync(raw, { level: 4 })) : prefix(0, raw)
}
const prefix = (p: number, d: Uint8Array) => { const r = new Uint8Array(d.length + 1); r[0] = p; r.set(d, 1); return r }
const MAXK = 1 << 30
function readBatch(r: In, map: (v: number) => number): Batch {
  const out: Batch = new Map(), n = r.int()
  if (n > 200000) throw new Error('Bad batch')
  const idx = new Uint16Array(VOL), val = new Uint16Array(VOL)
  let ci = 0
  for (let c = 0; c < n; c++) {
    ci += r.int()
    const runs = r.int()
    if (ci >= MAXK || (ci & 15) > 11) throw new Error('Bad chunk')
    let k = 0, pos = 0
    for (let i = 0; i < runs; i++) { pos += r.int(); const len = r.int(), v = map(r.int()); if (pos + len > VOL) throw new Error('Bad run'); for (let j = 0; j < len; j++) { idx[k] = pos++; val[k++] = v } }
    out.set(ci, { idx: idx.slice(0, k), val: val.slice(0, k) })
  }
  return out
}
export function decodeBatch(d: Uint8Array): Batch {
  return readBatch(new In(d[0] ? inflateSync(d.subarray(1)) : d.subarray(1)), (v) => { if (v >> 6 >= blocks.length) throw new Error('Bad block'); return v })
}

/** A save: only what differs from the untouched land, with block keys so that saves survive changes to the block list. */
export function encodeWorld(w: World, x: Extras): Uint8Array {
  const pal = new Map<number, number>(), body = new Out(), o = new Out(), mods = w.changes()
  if (w.def.type === 'flat') { // the untouched land is known, so cells put back to normal need no space
    const col = flatColumn(w.def.legacy)
    for (const [k, c] of mods) { if (yardCol(chunkPos(k)[0])) continue; const t = col[k & 15], keep: number[] = []; for (let i = 0; i < c.idx.length; i++) if (c.val[i] !== t[c.idx[i]]) keep.push(i); if (!keep.length) mods.delete(k); else if (keep.length < c.idx.length) mods.set(k, { idx: Uint16Array.from(keep, (i) => c.idx[i]), val: Uint16Array.from(keep, (i) => c.val[i]) }) }
  }
  writeBatch(body, mods, (s) => { let p = pal.get(s >> 6); if (p === undefined) pal.set(s >> 6, (p = pal.size)); return (p << 6) | (s & 63) })
  o.bytes(strToU8(JSON.stringify({ v: 2, palette: [...pal.keys()].map((i) => blocks[i].key), ...x, meta: [...x.meta] })))
  const head = o.done(), b = body.done(), all = new Uint8Array(head.length + b.length)
  all.set(head); all.set(b, head.length)
  return deflateSync(all, { level: 6 })
}
export interface Saved extends Extras { mods: Batch }
export function decodeWorld(d: Uint8Array): Saved {
  const r = new In(inflateSync(d)), h = JSON.parse(strFromU8(r.bytes())), pal: number[] = h.palette.map((k: string) => (byKey.get(k)?.id ?? 0) << 6), map = (v: number) => (pal[v >> 6] ?? 0) | (v & 63)
  if (h.v !== 1) return { ...noExtras(), ...h, meta: new Map(h.meta), mods: readBatch(r, map) }
  // First version: whole chunks of a 512-block square, numbered y, z, x.
  const flat = flatColumn(true), mods: Batch = new Map(), n = r.int()
  for (let c = 0; c < n; c++) {
    const ci = r.int(), a = new Uint16Array(VOL), cy = ci >> 8
    if (ci >= 2048) throw new Error('Bad chunk')
    for (let i = 0; i < VOL;) { const len = r.int(), v = r.int(); if (!len || i + len > VOL) throw new Error('Bad run'); a.fill(map(v), i, i + len); i += len }
    const idx: number[] = []
    for (let i = 0; i < VOL; i++) if (a[i] !== flat[cy][i]) idx.push(i)
    if (idx.length) mods.set(chunkKey(ci & 15, cy, (ci >> 4) & 15), { idx: Uint16Array.from(idx), val: Uint16Array.from(idx, (i) => a[i]) })
  }
  const old = (k: number) => posKey(k % 512, Math.floor(k / 262144), Math.floor(k / 512) % 512)
  return { ...noExtras(), mods, meta: new Map((h.meta as [number, Meta][]).map(([k, m]) => [old(k), m.links ? { ...m, links: m.links.map(old) } : m])) }
}
/** What must change to turn `w` into the world of a save. */
export function diffWorld(w: World, mods: Batch): Batch {
  const out: Batch = new Map()
  for (const k of new Set([...w.mods.keys(), ...mods.keys()])) {
    const want = mods.get(k), have = w.mods.get(k), idx: number[] = [], val: number[] = [], cells = new Map<number, number>()
    if (want) for (let i = 0; i < want.idx.length; i++) cells.set(want.idx[i], want.val[i])
    for (const [i, v] of cells) if (have?.get(i) !== v) { idx.push(i); val.push(v) }
    if (have) { let raw: Uint16Array | undefined; for (const i of have.cells().idx) if (!cells.has(i)) { raw ??= pristine(w, k); idx.push(i); val.push(raw[i]) } }
    if (idx.length) { const o = idx.map((_, i) => i).sort((a, b) => idx[a] - idx[b]); out.set(k, { idx: Uint16Array.from(o, (i) => idx[i]), val: Uint16Array.from(o, (i) => val[i]) }) }
  }
  return out
}
const pristine = (w: World, k: number) => { const [cx, cy, cz] = chunkPos(k); return w.source && !yardCol(cx) ? w.source(cx, cz)[cy] : new Uint16Array(VOL) }
export { b64, unb64 } from './b64'
