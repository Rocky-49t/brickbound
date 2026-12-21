import { itemInfo, STACK } from './items'

export type Stack = { id: string; n: number } | null
export const HOTBAR = 9
export const SLOTS = 36 // 0–8 hotbar, 9–35 backpack

const maxOf = (id: string) => itemInfo(id)?.max ?? STACK
const st = (id: string, n: number): Stack => (n > 0 ? { id, n } : null)

/** Inventory rules with no UI attached. Every method leaves `slots` and `cursor` consistent. */
export class Inventory {
  slots: Stack[] = new Array(SLOTS).fill(null)
  cursor: Stack = null
  selected = 0
  /** Called after any change. */
  changed: () => void = () => {}

  get held() { return this.slots[this.selected] }

  left(i: number) {
    const s = this.slots[i], c = this.cursor
    if (c && s && s.id === c.id && maxOf(s.id) > 1) {
      const move = Math.min(c.n, maxOf(s.id) - s.n)
      this.slots[i] = st(s.id, s.n + move); this.cursor = st(c.id, c.n - move)
    } else { this.slots[i] = c; this.cursor = s }
    this.changed()
  }
  right(i: number) {
    const s = this.slots[i], c = this.cursor
    if (!c) { if (s) { const take = Math.ceil(s.n / 2); this.cursor = st(s.id, take); this.slots[i] = st(s.id, s.n - take) } }
    else if (!s) { this.slots[i] = st(c.id, 1); this.cursor = st(c.id, c.n - 1) }
    else if (s.id === c.id) { if (s.n < maxOf(s.id)) { this.slots[i] = st(s.id, s.n + 1); this.cursor = st(c.id, c.n - 1) } }
    else { this.slots[i] = c; this.cursor = s }
    this.changed()
  }
  /** Shift-click: hotbar ↔ backpack, topping up matching stacks first. */
  quickMove(i: number) {
    const s = this.slots[i]
    if (!s) return
    this.slots[i] = null
    const left = i < HOTBAR ? this.insert(s, HOTBAR, SLOTS) : this.insert(s, 0, HOTBAR)
    this.slots[i] = left
    this.changed()
  }
  private insert(s: NonNullable<Stack>, from: number, to: number): Stack {
    let n = s.n
    const max = maxOf(s.id)
    for (let i = from; i < to && n; i++) { const t = this.slots[i]; if (t && t.id === s.id && t.n < max) { const m = Math.min(n, max - t.n); this.slots[i] = st(s.id, t.n + m); n -= m } }
    for (let i = from; i < to && n; i++) if (!this.slots[i]) { const m = Math.min(n, max); this.slots[i] = st(s.id, m); n -= m }
    return st(s.id, n)
  }
  /** Adds items anywhere; returns how many did not fit. */
  give(id: string, n: number) {
    if (!itemInfo(id)) return n
    let left: Stack = { id, n }
    left = this.insert(left, 0, SLOTS)
    this.changed()
    return left?.n ?? 0
  }
  /** Which of the dragged-over slots can take the held item. */
  spreadTargets(over: number[]) {
    const c = this.cursor
    if (!c) return []
    return over.filter((i) => { const s = this.slots[i]; return !s || (s.id === c.id && s.n < maxOf(c.id)) }).slice(0, c.n)
  }
  /** Preview or apply a drag. Left spreads evenly, right places one each. */
  spread(over: number[], button: 0 | 2, apply = true): Map<number, number> {
    const c = this.cursor, out = new Map<number, number>()
    if (!c) return out
    const ts = this.spreadTargets(over), each = button === 2 ? 1 : Math.floor(c.n / Math.max(1, ts.length))
    let n = c.n
    for (const i of ts) {
      const have = this.slots[i]?.n ?? 0, m = Math.min(each, maxOf(c.id) - have, n)
      out.set(i, have + m); n -= m
      if (apply) this.slots[i] = st(c.id, have + m)
    }
    if (apply) { this.cursor = st(c.id, n); this.changed() }
    return out
  }
  /** Double-click: gather matching items onto the cursor, smallest stacks first. */
  collect() {
    const c = this.cursor
    if (!c) return
    const max = maxOf(c.id)
    let n = c.n
    for (const i of this.slots.map((s, i) => [s, i] as const).filter(([s]) => s?.id === c.id).sort((a, b) => a[0]!.n - b[0]!.n).map((x) => x[1])) {
      if (n >= max) break
      const s = this.slots[i]!, m = Math.min(s.n, max - n)
      n += m; this.slots[i] = st(s.id, s.n - m)
    }
    this.cursor = st(c.id, n); this.changed()
  }
  /** Number key over a slot. */
  swapHotbar(i: number, h: number) { [this.slots[i], this.slots[h]] = [this.slots[h], this.slots[i]]; this.changed() }
  /** Middle-click in creative: a full stack on the cursor. */
  clone(i: number) { const s = this.slots[i]; if (s && !this.cursor) { this.cursor = st(s.id, maxOf(s.id)); this.changed() } }
  /** Removes one item or the stack and returns what left. */
  take(i: number, all: boolean): Stack {
    const s = this.slots[i]
    if (!s) return null
    const n = all ? s.n : 1
    this.slots[i] = st(s.id, s.n - n); this.changed()
    return { id: s.id, n }
  }
  takeCursor(all: boolean): Stack {
    const c = this.cursor
    if (!c) return null
    const n = all ? c.n : 1
    this.cursor = st(c.id, c.n - n); this.changed()
    return { id: c.id, n }
  }
  /** Clicking the endless catalog. */
  catalog(id: string, button: number, shift: boolean) {
    const c = this.cursor
    if (shift) this.give(id, maxOf(id))
    else if (button === 1) this.cursor = st(id, maxOf(id))
    else if (c && c.id !== id) this.cursor = null // the catalog doubles as a bin
    else if (c) this.cursor = button === 2 ? st(id, c.n - 1) : st(id, Math.min(maxOf(id), c.n + 1))
    else this.cursor = st(id, button === 2 ? 1 : maxOf(id))
    this.changed()
  }
  /** Number key over a catalog entry. */
  catalogToHotbar(id: string, h: number) { this.slots[h] = st(id, maxOf(id)); this.changed() }
  /** Pick block: reuse a hotbar slot, else bring it from the backpack, else create it. */
  pick(id: string) {
    const h = this.slots.findIndex((s, i) => i < HOTBAR && s?.id === id)
    if (h >= 0) this.selected = h
    else {
      const free = this.slots.findIndex((s, i) => i < HOTBAR && !s), to = this.held && free >= 0 ? free : this.selected
      const b = this.slots.findIndex((s) => s?.id === id)
      if (b >= 0) [this.slots[to], this.slots[b]] = [this.slots[b], this.slots[to]]
      else this.slots[to] = st(id, maxOf(id))
      this.selected = to
    }
    this.changed()
  }
  /** Closing the window returns the cursor stack; whatever does not fit is returned for dropping. */
  close(): Stack {
    const c = this.cursor
    this.cursor = null
    const rest = c ? this.insert(c, 0, SLOTS) : null
    this.changed()
    return rest
  }
  clear() { this.slots.fill(null); this.cursor = null; this.changed() }
  save() { return this.slots.map((s) => (s ? [s.id, s.n] : 0)) }
  load(d: unknown) {
    if (!Array.isArray(d)) return
    for (let i = 0; i < SLOTS; i++) { const e = d[i]; this.slots[i] = Array.isArray(e) && itemInfo(e[0]) ? st(e[0], Math.max(0, Math.min(maxOf(e[0]), e[1] | 0))) : null }
    this.changed()
  }
}
export const STARTER = ['stone_brick', 'oak_planks', 'plaster', 'roof_tile_slope', 'glass', 'oak_door', 'lantern', 'enamel_blue', 'tool:wand']
