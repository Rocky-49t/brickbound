import { Pen, isLeaf, isSoft } from '../engine/gen/flora'
import { B } from '../content/blocks'
import { BatchBuilder, WY, type World } from '../engine/world'

/** The world with a pile of changes on top that have not been sent yet. */
export class Draft {
  b: BatchBuilder
  constructor(public w: World) { this.b = new BatchBuilder(w) }
  get = (x: number, y: number, z: number) => { if (this.b.count) { const v = this.b.get(x, y, z); if (v >= 0) return v } return this.w.get(x, y, z) }
  set(x: number, y: number, z: number, s: number) { this.b.set(x, y, z, s) }
  flush() { const b = this.b; if (!b.count) return null; this.b = new BatchBuilder(this.w); const r = b.build(this.w); return r.size ? r : null }
}
/** Grows trees into the live world. */
export class Planter extends Pen {
  constructor(private d: Draft) { super() }
  get(x: number, y: number, z: number) { return this.d.w.has(x, z) ? this.d.get(x, y, z) : -1 }
  set(x: number, y: number, z: number, s: number) { if (y > 0 && y < WY && this.d.w.has(x, z)) this.d.set(x, y, z, s) }
  wood(x: number, y: number, z: number, s: number) { const c = this.get(x, y, z); if (c >= 0 && (isSoft(c) || isLeaf(c) || c === B.water || c === B.grass || c === B.dirt || c === B.podzol)) this.set(x, y, z, s) }
  leaf(x: number, y: number, z: number, s: number) { const c = this.get(x, y, z); if (c >= 0 && isSoft(c)) this.set(x, y, z, s) }
}
