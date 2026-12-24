import { ALONG, B, cableWay, DIR6, HUE, SIGNAL } from '../content/blocks'
import { keyPos, posKey, type Batch, type World } from '../engine/world'
import { forBatch } from '../engine/world'

/** Cables of one color that hang together. */
export interface Net {
  id: number; hue: number
  /** Cells and which face, or for a bundle which color, of the cell belongs to it. */
  cells: [number, number][]
  /** Machines it ends at, and the side it reaches them from. */
  ends: { k: number; side: number }[]
  /** What each source puts on it. The strongest wins. */
  from: Map<number, number>
  value: number
}
export interface Touch { net: Net; side: number }
const BUNDLE = B.cable_bundle >> 6

/** All signal cables, joined up as they lie. Made when they are asked for. */
export class Cables {
  private cab = new Map<number, (Net | undefined)[]>()
  private touch = new Map<number, Touch[]>()
  private next = 1
  /** Nets that were taken apart, so that whatever hung on them can be looked at again. */
  gone: (n: Net) => void = () => {}
  /** A net was put together: whoever knows adds what its sources give, so that it never drops out for a moment. */
  made: (n: Net) => void = () => {}
  constructor(private w: () => World) {}
  clear() { this.cab.clear(); this.touch.clear() }
  /** The nets that end at a machine. */
  at(k: number): Touch[] {
    let t = this.touch.get(k); if (t) return t
    t = []; this.touch.set(k, t)
    const [x, y, z] = keyPos(k), get = this.w().get
    for (let d = 0; d < 6; d++) {
      const [i, j, l] = DIR6[d], X = x + i, Y = y + j, Z = z + l, s = get(X, Y, Z); if (HUE[s >> 6] < 0) continue
      const q = posKey(X, Y, Z)
      // A cable that lies on the machine, or one along whose run the machine stands.
      for (let f = 0; f < 6; f++) if (s & (1 << f) && f !== d && (f === (d ^ 1) || f >> 1 !== d >> 1)) { const n = this.net(q, f); if (n && !t.some((e) => e.net === n && e.side === d)) t.push({ net: n, side: d }) }
    }
    return t
  }
  net(k: number, slot: number): Net | undefined {
    const had = this.cab.get(k)?.[slot]; if (had) return had
    const [x, y, z] = keyPos(k), get = this.w().get, s = get(x, y, z), id = s >> 6
    if (id === BUNDLE ? slot > 15 : HUE[id] < 0 || !(s & (1 << slot))) return
    return this.flood(k, slot, id === BUNDLE ? slot : HUE[id])
  }
  private flood(k0: number, s0: number, hue: number): Net {
    const w = this.w(), get = w.get, n: Net = { id: this.next++, hue, cells: [], ends: [], from: new Map(), value: 0 }
    const add = (k: number, slot: number) => { let l = this.cab.get(k); if (!l) this.cab.set(k, (l = [])); if (l[slot]) return; l[slot] = n; n.cells.push([k, slot]) }
    const end = (x: number, y: number, z: number, side: number) => { const k = posKey(x, y, z); if (!n.ends.some((e) => e.k === k && e.side === side)) n.ends.push({ k, side }) }
    add(k0, s0)
    for (let i = 0; i < n.cells.length && i < 20000; i++) {
      const [k, slot] = n.cells[i], [x, y, z] = keyPos(k), s = get(x, y, z)
      if (s >> 6 === BUNDLE) {
        for (let d = 0; d < 6; d++) {
          const [a, b, c] = DIR6[d], X = x + a, Y = y + b, Z = z + c, q = get(X, Y, Z), id = q >> 6
          if (id === BUNDLE) add(posKey(X, Y, Z), hue)
          else if (HUE[id] === hue) for (let f = 0; f < 6; f++) if (q & (1 << f) && f !== d && (f === (d ^ 1) || f >> 1 !== d >> 1)) add(posKey(X, Y, Z), f)
        }
        continue
      }
      { const [a, b, c] = DIR6[slot], q = get(x + a, y + b, z + c), id = q >> 6; if (id === BUNDLE) add(posKey(x + a, y + b, z + c), hue); else if (SIGNAL[id]) end(x + a, y + b, z + c, slot ^ 1) }
      for (const d of ALONG[slot]) {
        const way = cableWay(get, x, y, z, s, slot, d), [a, b, c] = DIR6[d]
        if (way === 1) add(k, d)
        else if (way === 2) { const q = get(x + a, y + b, z + c), id = q >> 6; if (id === BUNDLE) add(posKey(x + a, y + b, z + c), hue); else if (id === s >> 6) add(posKey(x + a, y + b, z + c), slot); else end(x + a, y + b, z + c, d ^ 1) }
        else if (way === 3) { const [e, f, g] = DIR6[slot]; add(posKey(x + a + e, y + b + f, z + c + g), d ^ 1) }
      }
    }
    this.made(n)
    return n
  }
  /** Takes apart whatever a change could have joined or cut. */
  change(b: Batch) {
    if (!this.cab.size && !this.touch.size) return
    forBatch(b, (x, y, z, s) => {
      // A lamp that goes on or a door that opens changes nothing about the cables.
      const me = posKey(x, y, z); if (SIGNAL[s >> 6] && HUE[s >> 6] < 0 && s >> 6 !== BUNDLE && !this.cab.has(me) && this.touch.has(me)) return
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let l = -1; l <= 1; l++) {
        if (i && j && l) continue
        const k = posKey(x + i, y + j, z + l), c = this.cab.get(k)
        if (c) for (const n of [...c]) if (n) this.drop(n)
        if (!i || (!j && !l) || !j || !l) this.touch.delete(k)
      }
    })
  }
  private drop(n: Net) {
    for (const [k, s] of n.cells) { const l = this.cab.get(k); if (l) { l[s] = undefined; if (l.every((v) => !v)) this.cab.delete(k) } }
    for (const e of n.ends) this.touch.delete(e.k)
    this.gone(n)
  }
}
