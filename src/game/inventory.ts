import type { Slots } from '../net/codec'
import { fuelOf, itemInfo, SMELT, STACK } from './items'
import { MILL, MILL_IN } from '../works/makes'
import { mostIn, takes } from '../factory/slots'
import { ROOM } from '../content/blocks'
import { craft, leftover, type Recipe, options, type Ing } from './recipes'

/** `w` is wear: uses already spent on a tool. */
export type Stack = { id: string; n: number; w?: number } | null
export type BoxKind = 'chest' | 'chest2' | 'barrel' | 'furnace' | 'grave' | 'mill' | 'hold'
export const HOTBAR = 9
export const SLOTS = 36 // 0–8 hotbar, 9–35 backpack
export const ARMOR0 = 36, OFF = 40, GRID = 41, OUT = 50, BOX = 60, ALL = BOX + 54

const maxOf = (id: string) => itemInfo(id)?.max ?? STACK
const st = (id: string, n: number, w?: number): Stack => (n > 0 ? (w ? { id, n, w } : { id, n }) : null)
const same = (a: Stack, b: Stack) => !!a && !!b && a.id === b.id && !a.w && !b.w

/** Everything someone carries or has open, as numbered slots, with no UI attached. */
export class Inventory {
  slots: Stack[] = new Array(ALL).fill(null)
  cursor: Stack = null
  selected = 0
  /** 2 in the inventory, 3 at a crafting table. */
  grid = 2
  box: BoxKind | null = null
  /** Which machine is open, for those that take only certain things. */
  key = ''
  /** Called after any change. */
  changed: () => void = () => {}
  /** Called when the open container changed, or something was crafted. */
  boxed: () => void = () => {}
  crafted: (id: string, n: number) => void = () => {}
  private inBatch = false

  get held() { return this.slots[this.selected] }
  get off() { return this.slots[OFF] }
  private done(i = -1) { if (i >= GRID && i < OUT) this.result(); if (i >= BOX) this.boxed(); if (!this.inBatch) this.changed() }

  /** May this slot hold that item? */
  takes(i: number, id: string) {
    const t = itemInfo(id)
    if (!t) return false
    if (i >= ARMOR0 && i < OFF) return t.kind === 'armor' && t.slot === i - ARMOR0
    if (i === OUT) return false
    if (this.box === 'grave' && i >= BOX) return false // things only come out of it
    if (this.box === 'mill' && i >= BOX) return i < BOX + MILL_IN
    if (this.box === 'hold' && i >= BOX) return i < BOX + this.room0 && takes(this.key, i - BOX, id, this.boxItems())
    if (this.box === 'furnace' && i >= BOX) return i === BOX ? true : i === BOX + 1 ? fuelOf(id) > 0 : false
    return true
  }
  /** Slots that things only come out of. */
  private outAt(i: number) { return this.box === 'furnace' ? i === BOX + 2 : this.box === 'mill' ? i >= BOX + MILL_IN && i < BOX + MILL : false }
  private room(i: number, id: string) { return i >= ARMOR0 && i < OFF ? 1 : this.box === 'hold' && i >= BOX ? mostIn(this.key, id) : maxOf(id) }

  // ------------------------------------------------------------ crafting
  private made: ReturnType<typeof craft> = null
  private result() { this.made = craft(this.slots.slice(GRID, GRID + this.grid * this.grid), this.grid); this.slots[OUT] = this.made ? st(this.made.out.id, this.made.out.n, this.made.out.w) : null }
  /** Uses up one set of ingredients. */
  private spend() { for (let i = GRID; i < GRID + this.grid * this.grid; i++) { const s = this.slots[i]; if (!s) continue; const rest = leftover(s.id); this.slots[i] = st(s.id, s.n - 1) ?? (rest ? st(rest, 1) : null) } this.result() }
  private takeOut(all: boolean) {
    const o = this.slots[OUT], c = this.cursor
    if (!o) return
    if (all) {
      const id = o.id
      let total = 0
      while (this.slots[OUT]?.id === id && this.fits(this.slots[OUT]!)) { const x = this.slots[OUT]!; this.insertAny(x); total += x.n; this.spend(); if (total >= 576) break }
      if (total) this.crafted(id, total)
      return this.done()
    }
    if (c && !(same(c, o) && c.n + o.n <= maxOf(o.id))) return
    this.cursor = c ? st(c.id, c.n + o.n) : { ...o }
    this.spend(); this.crafted(o.id, o.n); this.done()
  }
  /** Lays a recipe out in the grid from what is carried. More clicks add more. */
  fillRecipe(r: Recipe, all = false): boolean {
    if (!r.loose && (r.w > this.grid || r.h > this.grid)) return false
    if (r.loose && r.cells.length > this.grid * this.grid) return false
    this.inBatch = true
    const cur = this.made?.recipe === r
    if (!cur) this.emptyGrid()
    let n = 0
    for (let k = 0; k < (all ? 64 : 1); k++) {
      const want: [number, number][] = [], left = new Map<number, number>()
      let ok = true
      const cells = r.cells.map((c, j) => [c, GRID + (r.loose ? j : Math.floor(j / r.w) * this.grid + (j % r.w))] as [Ing | null, number]).filter((c) => c[0]) as [Ing, number][]
      for (const [ing, slot] of cells) {
        const now = this.slots[slot], ids = now ? [now.id] : options(ing)
        if (now && now.n >= maxOf(now.id)) { ok = false; break }
        let from = -1
        for (const id of ids) { from = this.slots.findIndex((s, i) => i < SLOTS && s?.id === id && s.n - (left.get(i) ?? 0) > 0); if (from >= 0) break }
        if (from < 0) { ok = false; break }
        left.set(from, (left.get(from) ?? 0) + 1); want.push([from, slot])
      }
      if (!ok) break
      for (const [f, t] of want) { const s = this.slots[f]!, c = this.slots[t]; this.slots[t] = st(s.id, (c?.n ?? 0) + 1); this.slots[f] = st(s.id, s.n - 1) }
      n++
    }
    this.result(); this.inBatch = false; this.changed()
    return n > 0
  }
  /** Puts the crafting grid back into the pack. Returns what does not fit. */
  emptyGrid(): NonNullable<Stack>[] {
    const rest: NonNullable<Stack>[] = []
    for (let i = GRID; i < OUT; i++) { const s = this.slots[i]; if (s) { this.slots[i] = null; const r = this.insertAny(s); if (r) rest.push(r) } }
    this.result()
    return rest
  }

  // ------------------------------------------------------------ clicks
  left(i: number) {
    if (i === OUT) return this.takeOut(false)
    const s = this.slots[i], c = this.cursor
    if (this.outAt(i)) { if (s && (!c || (same(c, s) && c.n + s.n <= maxOf(s.id)))) { this.cursor = st(s.id, (c?.n ?? 0) + s.n); this.slots[i] = null; this.done(i) } return }
    if (c && !this.takes(i, c.id)) return
    if (c && s && same(s, c) && this.room(i, s.id) > 1) {
      const move = Math.min(c.n, this.room(i, s.id) - s.n)
      this.slots[i] = st(s.id, s.n + move); this.cursor = st(c.id, c.n - move)
    } else if (c && this.room(i, c.id) < c.n) { if (!s) { const n = this.room(i, c.id); this.slots[i] = st(c.id, n, c.w); this.cursor = st(c.id, c.n - n) } } else { this.slots[i] = c; this.cursor = s }
    this.done(i)
  }
  right(i: number) {
    if (i === OUT) return this.takeOut(false)
    const s = this.slots[i], c = this.cursor
    if (this.outAt(i)) return this.left(i)
    if (c && !this.takes(i, c.id)) return
    if (!c) { if (s) { const take = Math.ceil(s.n / 2); this.cursor = st(s.id, take, s.w); this.slots[i] = st(s.id, s.n - take) } }
    else if (!s) { this.slots[i] = st(c.id, 1, c.w); this.cursor = st(c.id, c.n - 1) }
    else if (same(s, c)) { if (s.n < this.room(i, s.id)) { this.slots[i] = st(s.id, s.n + 1); this.cursor = st(c.id, c.n - 1) } }
    else { this.slots[i] = c; this.cursor = s }
    this.done(i)
  }
  /** Shift-click: to wherever the item is most likely wanted. */
  quickMove(i: number) {
    if (i === OUT) return this.takeOut(true)
    const s = this.slots[i]
    if (!s) return
    const t = itemInfo(s.id)
    this.slots[i] = null
    let left: Stack = s
    if (i >= SLOTS) left = this.insert(this.insert(s, HOTBAR, SLOTS), 0, HOTBAR)
    else if (this.box === 'furnace') { if (SMELT[s.id]) left = this.insert(left, BOX, BOX + 1); if (left && fuelOf(s.id)) left = this.insert(left, BOX + 1, BOX + 2); if (left === s) left = i < HOTBAR ? this.insert(s, HOTBAR, SLOTS) : this.insert(s, 0, HOTBAR); this.boxed() }
    else if (this.box && this.box !== 'grave') { left = this.insert(s, BOX, BOX + this.room0); this.boxed() }
    else if (t?.kind === 'armor' && !this.slots[ARMOR0 + t.slot!]) { this.slots[ARMOR0 + t.slot!] = s; left = null }
    else if (t?.kind === 'shield' && !this.slots[OFF]) { this.slots[OFF] = s; left = null }
    else left = i < HOTBAR ? this.insert(s, HOTBAR, SLOTS) : this.insert(s, 0, HOTBAR)
    this.slots[i] = left
    this.done(i)
  }
  private insert(s: Stack, from: number, to: number): Stack {
    if (!s) return null
    let n = s.n
    const max = maxOf(s.id)
    if (!s.w) for (let i = from; i < to && n; i++) { const t = this.slots[i]; if (t && same(t, s) && t.n < Math.min(max, this.room(i, s.id))) { const m = Math.min(n, this.room(i, s.id) - t.n); this.slots[i] = st(s.id, t.n + m); n -= m } }
    for (let i = from; i < to && n; i++) if (!this.slots[i] && this.takes(i, s.id)) { const m = Math.min(n, max, this.room(i, s.id)); this.slots[i] = st(s.id, m, s.w); n -= m }
    return st(s.id, n, s.w)
  }
  private insertAny(s: Stack) { return this.insert(s, 0, SLOTS) }
  private fits(s: NonNullable<Stack>) { let n = s.n; for (let i = 0; i < SLOTS && n > 0; i++) { const t = this.slots[i]; if (!t) n -= maxOf(s.id); else if (same(t, s)) n -= maxOf(s.id) - t.n } return n <= 0 }
  /** Adds items anywhere; returns how many did not fit. */
  give(id: string, n: number, w = 0) {
    if (!itemInfo(id)) return n
    const left = this.insertAny({ id, n, w })
    this.changed()
    return left?.n ?? 0
  }
  /** Could at least one more of these be carried? */
  canHold(id: string, w = 0) { return this.slots.some((s, i) => i < SLOTS && (!s || (!w && same(s, { id, n: 1 }) && s.n < maxOf(id)))) }
  /** Which of the dragged-over slots can take the held item. */
  spreadTargets(over: number[]) {
    const c = this.cursor
    if (!c) return []
    return over.filter((i) => { const s = this.slots[i]; return i !== OUT && !this.outAt(i) && this.takes(i, c.id) && (!s || (same(s, c) && s.n < this.room(i, c.id))) }).slice(0, c.n)
  }
  /** Preview or apply a drag. Left spreads evenly, right places one each. */
  spread(over: number[], button: 0 | 2, apply = true): Map<number, number> {
    const c = this.cursor, out = new Map<number, number>()
    if (!c) return out
    const ts = this.spreadTargets(over), each = button === 2 ? 1 : Math.floor(c.n / Math.max(1, ts.length))
    let n = c.n
    for (const i of ts) {
      const have = this.slots[i]?.n ?? 0, m = Math.min(each, this.room(i, c.id) - have, n)
      out.set(i, have + m); n -= m
      if (apply) this.slots[i] = st(c.id, have + m, c.w)
    }
    if (apply) { this.cursor = st(c.id, n, c.w); this.result(); if (ts.some((i) => i >= BOX)) this.boxed(); this.changed() }
    return out
  }
  /** Double-click: gather matching items onto the cursor, smallest stacks first. */
  collect() {
    const c = this.cursor
    if (!c || c.w) return
    const max = maxOf(c.id)
    let n = c.n, box = false
    for (const i of this.slots.map((s, i) => [s, i] as const).filter(([s, i]) => i !== OUT && same(s, c)).sort((a, b) => a[0]!.n - b[0]!.n).map((x) => x[1])) {
      if (n >= max) break
      const s = this.slots[i]!, m = Math.min(s.n, max - n)
      n += m; this.slots[i] = st(s.id, s.n - m); box ||= i >= BOX
    }
    this.cursor = st(c.id, n); this.result(); if (box) this.boxed(); this.changed()
  }
  /** Number key over a slot. */
  swapHotbar(i: number, h: number) {
    if (i === OUT) return this.takeOut(true)
    const a = this.slots[i], b = this.slots[h]
    if (b && (!this.takes(i, b.id) || this.room(i, b.id) < b.n)) return
    this.slots[i] = b; this.slots[h] = a; this.done(i)
  }
  /** Middle-click in creative: a full stack on the cursor. */
  clone(i: number) { const s = this.slots[i]; if (s && !this.cursor) { this.cursor = st(s.id, maxOf(s.id)); this.changed() } }
  /** Removes one item or the stack and returns what left. */
  take(i: number, all: boolean): Stack {
    const s = this.slots[i]
    if (!s || i === OUT) return null
    const n = all ? s.n : 1
    this.slots[i] = st(s.id, s.n - n, s.w); this.done(i)
    return st(s.id, n, s.w)
  }
  /** Uses items up from a slot. */
  use(i: number, n = 1) { const s = this.slots[i]; if (s) { this.slots[i] = st(s.id, s.n - n, s.w); this.changed() } }
  /** Wears a tool or armour down. True when it broke. */
  wear(i: number, n = 1): boolean {
    const s = this.slots[i], d = s && itemInfo(s.id)?.dur
    if (!s || !d) return false
    const w = (s.w ?? 0) + n
    this.slots[i] = w >= d ? null : { ...s, w }
    this.changed()
    return w >= d
  }
  /** Swaps what is in a slot for something else, such as an empty bucket. */
  turn(i: number, id: string): Stack {
    const s = this.slots[i]
    if (!s) return null
    if (s.n > 1) { this.slots[i] = st(s.id, s.n - 1); const rest = this.insertAny({ id, n: 1 }); this.changed(); return rest }
    this.slots[i] = { id, n: 1 }; this.changed(); return null
  }
  /** How many of something are carried. */
  count(id: string) { let n = 0; for (let i = 0; i < SLOTS; i++) if (this.slots[i]?.id === id) n += this.slots[i]!.n; if (this.slots[OFF]?.id === id) n += this.slots[OFF]!.n; return n }
  /** Takes that many away, from wherever they are. */
  pay(id: string, n: number) { for (let i = OFF; i >= 0 && n > 0; i--) { const s = this.slots[i]; if (!s || s.id !== id || (i >= SLOTS && i !== OFF)) continue; const k = Math.min(n, s.n); this.slots[i] = st(s.id, s.n - k, s.w); n -= k } this.changed() }
  has(id: string) { return this.slots.findIndex((s, i) => i <= OFF && s?.id === id) }
  takeCursor(all: boolean): Stack {
    const c = this.cursor
    if (!c) return null
    const n = all ? c.n : 1
    this.cursor = st(c.id, c.n - n, c.w); this.changed()
    return st(c.id, n, c.w)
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
  pick(id: string, create = true) {
    const h = this.slots.findIndex((s, i) => i < HOTBAR && s?.id === id)
    if (h >= 0) this.selected = h
    else {
      const free = this.slots.findIndex((s, i) => i < HOTBAR && !s), to = this.held && free >= 0 ? free : this.selected
      const b = this.slots.findIndex((s, i) => i < SLOTS && s?.id === id)
      if (b >= 0) [this.slots[to], this.slots[b]] = [this.slots[b], this.slots[to]]
      else if (create) this.slots[to] = st(id, maxOf(id))
      else return
      this.selected = to
    }
    this.changed()
  }
  /** Main hand and other hand trade places. */
  swapOff() { [this.slots[this.selected], this.slots[OFF]] = [this.slots[OFF], this.slots[this.selected]]; this.changed() }

  // ------------------------------------------------------------ opening and closing
  open(o: { grid?: number; box?: BoxKind | null; items?: Slots; key?: string }) {
    this.grid = o.grid ?? 2; this.box = o.box ?? null; this.key = o.key ?? ''
    for (let i = BOX; i < ALL; i++) { const e = o.items?.[i - BOX]; this.slots[i] = e && itemInfo(e[0]) ? st(e[0], e[1], e[2]) : null }
    this.result(); this.changed()
  }
  /** How many slots the open container has. */
  private get room0() { return this.box === 'furnace' ? 3 : this.box === 'chest2' ? 54 : this.box === 'grave' ? GRID : this.box === 'mill' ? MILL : this.box === 'hold' ? ROOM[this.key] ?? 1 : 27 }
  /** Contents of the open container, for saving. */
  boxItems(): Slots { return this.slots.slice(BOX, BOX + this.room0).map(pack) }
  /** Closing the window returns the cursor stack and the grid; whatever does not fit is returned for dropping. */
  close(): NonNullable<Stack>[] {
    const c = this.cursor, rest = this.emptyGrid()
    this.cursor = null
    const r = c ? this.insertAny(c) : null
    if (r) rest.push(r)
    this.box = null; this.grid = 2
    for (let i = GRID; i < ALL; i++) this.slots[i] = null
    this.changed()
    return rest
  }
  /** Everything carried, slot by slot from the hotbar to the other hand, for a gravestone. Leaves nothing behind. */
  bury(): Slots { const c = this.cursor; this.cursor = null; if (c) this.insertAny(c); this.emptyGrid(); const all = this.save(0, GRID); this.clear(); return all }
  /** Takes everything out of a gravestone. Things go back to the slots they were in, or anywhere there is room. */
  takeAll() {
    this.inBatch = true
    for (let i = 0; i < GRID; i++) { const s = this.slots[BOX + i]; if (s && !this.slots[i]) { this.slots[i] = s; this.slots[BOX + i] = null } }
    for (let i = 0; i < GRID; i++) if (this.slots[BOX + i]) this.slots[BOX + i] = this.insertAny(this.slots[BOX + i])
    this.inBatch = false
    this.boxed(); this.changed()
  }
  clear() { this.slots.fill(null); this.cursor = null; this.changed() }
  /** Takes everything out, for when someone dies. */
  spill(): NonNullable<Stack>[] { const all = this.slots.slice(0, GRID).filter(Boolean) as NonNullable<Stack>[]; if (this.cursor) all.push(this.cursor); for (let i = GRID; i < OUT; i++) if (this.slots[i]) all.push(this.slots[i]!); this.clear(); return all }
  save(from = 0, to = SLOTS): Slots { return this.slots.slice(from, to).map(pack) }
  load(d: unknown, from = 0, to = SLOTS) {
    if (!Array.isArray(d)) return
    for (let i = from; i < to; i++) { const e = d[i - from]; this.slots[i] = Array.isArray(e) && itemInfo(e[0]) ? st(e[0], Math.max(0, Math.min(maxOf(e[0]), e[1] | 0)), e[2] | 0) : null }
    this.changed()
  }
  /** How many of each item are carried, for the recipe book. */
  counts() { const m = new Map<string, number>(); for (let i = 0; i < OUT; i++) { const s = this.slots[i]; if (s && (i < SLOTS || i >= GRID)) m.set(s.id, (m.get(s.id) ?? 0) + s.n) } return m }
}
const pack = (s: Stack) => (s ? (s.w ? [s.id, s.n, s.w] : [s.id, s.n]) : null) as Slots[number]

