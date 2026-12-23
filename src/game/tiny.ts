import * as THREE from 'three'
import { B, boxesOf, connectMask, CUBE, defOf, DIR6, SOLID } from '../content/blocks'
import { carvable, emptyFine, fineBoxes, isBits, mainOf, Mini, packFine, pal, propsOf, readFine, rotateFine, Sculpt, shrinks, sizeOf, type Fine, type Pal } from '../engine/fine'
import { isFluid, overlaps, raycast, type Hit } from '../engine/physics'
import { keyPos, type World } from '../engine/world'
import type { Meta } from '../net/codec'
import { LEAF, leafCells, tapFine } from '../net/use'
import { sound } from './audio'
import { outlineBoxes } from './fx'
import type { Game } from './game'
import { hud, toast } from './hud.svelte'
import { itemForState, itemInfo, stateForItem } from './items'
import { facing, hitsBody, placeCells, type Cell } from './placing'

/** How big a player can be, from a tenth of the usual size to four times it. */
export const SIZES = [0.1, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4]
export const sizeName = (s: number) => ({ 0.1: '1/10', 0.125: '⅛', 0.25: '¼', 0.5: '½', 0.75: '¾', 1.5: '1½' } as Record<number, string>)[s] ?? String(+s.toFixed(2))
/** Name of a block size by its level. */
export const levelName = (l: number) => ['4×', '2×', '1×', '½', '¼', '⅛', '1/16'][l + 2]
const E = 1e-4
const WHOLE = new Set(['text', 'flag', 'sign'])
/** Where in its cell a hit landed, 0–15 each way, just under the surface. */
const dot = (h: Hit) => { const n = DIR6[h.dir]; return ([[h.px, h.x], [h.py, h.y], [h.pz, h.z]] as const).map(([p, c], i) => Math.max(0, Math.min(15, Math.floor((p - n[i] * E - c) * 16)))) as [number, number, number] }

/** Building with blocks smaller and larger than usual, and growing and shrinking to match. */
export class Tiny {
  /** The size of blocks picked by hand, or null to follow the player's own size. */
  chosen: number | null = null
  /** The size of the pieces the chisel works with. */
  bit = 3
  /** What the player is growing or shrinking to. */
  goal = 1
  private marks: THREE.LineSegments[] = []
  private key = ''
  constructor(private g: Game) {}
  private get w() { return this.g.session.world }
  get chisel() { return this.g.inv.held?.id === 'tool:chisel' }
  /** Level of the blocks being built with: 0 for ordinary ones, up to 4 for sixteenths, down to -2 for four times the size. */
  get level() {
    if (this.g.mode !== 'creative' || !this.g.session.can) return 0
    if (this.chisel) return this.bit
    return this.chosen ?? this.follow
  }
  /** The block size that goes with the player's size. */
  get follow() { const s = this.goal; return s > 1 ? -Math.floor(Math.log2(s) + 0.01) : Math.min(3, Math.round(-Math.log2(s))) }
  step(by: number) {
    if (this.g.mode !== 'creative') return toast('Blocks of other sizes are for creative mode')
    if (this.chisel) this.bit = Math.max(1, Math.min(4, this.bit - by))
    else { const l = Math.max(-2, Math.min(4, this.level - by)); this.chosen = l === this.follow ? null : l }
    sound.ui('pop'); this.key = ''; this.show()
    toast(this.chisel ? `Pieces of ${levelName(this.bit)}` : this.level ? `Building with ${levelName(this.level)} blocks` : 'Building with ordinary blocks')
  }
  /** The size someone had when they left. */
  restore(v: number) { const p = this.g.p; this.goal = p.size = Math.max(0.1, Math.min(4, v)); p.fit(); this.g.session.setSize(this.goal); this.show() }
  /** The frames have to be worked out again. */
  stale(gone = false) { this.key = '?'; if (gone && this.marks.length) this.clear() }
  /** How large a held block looks to whoever holds it. */
  get look() { const l = this.level; return l || this.goal !== 1 ? Math.max(0.35, Math.min(1.8, (2 ** -l / this.goal) ** 0.7)) : 1 }
  show() { hud.level = this.level; hud.size = this.goal }

  // ------------------------------------------------------------ growing and shrinking
  /** Changes size if there is room for it. Returns why not, or null. */
  resize(to: number, quiet = false): string | null {
    const g = this.g, b = g.p.body, W = this.w.scale
    to = Math.max(0.1, Math.min(4, to))
    if (Math.abs(to - this.goal) < 0.001) return null
    if (g.p.ride) return 'Get off first'
    if (to > g.p.size && !g.editing) {
      const w = 0.6 * W * to, h = 1.8 * W * to, spots: [number, number, number][] = [[0, 0, 0]]
      for (const d of [0.25, 0.5, 0.8]) for (let a = 0; a < 8; a++) spots.push([Math.cos(a * 0.785) * d * w * 1.4, 0, Math.sin(a * 0.785) * d * w * 1.4])
      const free = [...spots, ...spots.map((s) => [s[0], 0.5 * to, s[2]] as [number, number, number])].find((s) => !overlaps(this.w, b.x + s[0], b.y + s[1] + 0.01, b.z + s[2], w / 2, h))
      if (!free) return 'There is no room to grow here'
      b.x += free[0]; b.y += free[1]; b.z += free[2]
    }
    const up = to > this.goal
    this.goal = to; g.session.setSize(to); this.key = ''; this.show()
    if (!quiet) { sound.fx(up ? 'grown' : 'shrunk'); g.parts.emit(b.x, b.y + 0.9 * g.p.S, b.z, up ? [255, 190, 90] : [120, 220, 255], 22, 0.4 * g.p.S, 2 * g.p.S, 0.07 * g.p.S, 2) }
    return null
  }
  /** One step on the list of sizes. */
  nudge(by: number) {
    const i = SIZES.reduce((n, s, k) => (Math.abs(s - this.goal) < Math.abs(SIZES[n] - this.goal) ? k : n), 0), to = SIZES[i + by]
    if (to === undefined) return toast(by > 0 ? 'You are as big as you can get' : 'You are as small as you can get')
    toast(this.resize(to) ?? (to === 1 ? 'Back to your usual size' : `You are now ${sizeName(to)} of your usual size`))
  }
  update(dt: number) {
    const p = this.g.p
    if (this.g.mode === 'survival' && this.goal !== 1) this.resize(1, true)
    if (p.size === this.goal) return
    const was = p.size, k = Math.min(1, dt * 7), to = Math.exp(Math.log(was) + (Math.log(this.goal) - Math.log(was)) * k)
    p.size = Math.abs(Math.log(to / this.goal)) < 0.01 ? this.goal : to
    const r = p.size / was
    p.body.w *= r; p.body.h *= r; p.eyeY *= r; p.bob *= r
    if (p.size === this.goal) { p.body.w = 0.6 * p.S; if (!p.crouch && !p.swim) p.fit() }
  }

  // ------------------------------------------------------------ what is under the crosshair
  /** The small block or material a hit landed on. */
  thing(h: Hit): { p: Pal; x: number; y: number; z: number } | null {
    const f = isBits(h.state) ? this.w.fineAt(h.x, h.y, h.z) : null
    if (!f) return null
    const [i, j, k] = dot(h), p = f.pal[f.vox[(j << 8) | (k << 4) | i]]
    if (!p?.s) return null
    const l = Math.max(0, p.l), n = sizeOf(l)
    return { p, x: (h.x << l) + Math.floor(i / n), y: (h.y << l) + Math.floor(j / n), z: (h.z << l) + Math.floor(k / n) }
  }
  /** The block's name and size, for the hint above the hotbar. */
  name(h: Hit) { const t = this.thing(h); if (!t) return defOf(h.state).name; return `${defOf(t.p.s).name}${t.p.l ? ` ${levelName(t.p.l)}` : ''}` }
  private corner(h: Hit, l: number): [number, number, number] { const n = sizeOf(l), [i, j, k] = dot(h); return [(h.x << l) + Math.floor(i / n), (h.y << l) + Math.floor(j / n), (h.z << l) + Math.floor(k / n)] }
  /** The cells of the giant block this one belongs to. */
  private giant(x: number, y: number, z: number): [number, number, number][] | null {
    const p = this.w.fineAt(x, y, z)?.pal.find((q, i) => i > 0 && q.l < 0)
    if (!p) return null
    const G = 1 << -p.l, o = p.o ?? 0, a = [x - (o & 3), y - ((o >> 2) & 3), z - (o >> 4)], out: [number, number, number][] = []
    for (let j = 0; j < G; j++) for (let k = 0; k < G; k++) for (let i = 0; i < G; i++) { const c: [number, number, number] = [a[0] + i, a[1] + j, a[2] + k], q = this.w.fineAt(...c)?.pal.find((q, n) => n > 0 && q.l === p.l); if (q && q.s === p.s && (q.o ?? 0) === (i | (j << 2) | (k << 4))) out.push(c) }
    return out
  }
  /** Hits without the grass and flowers in the way, which small blocks replace. */
  aim() { const g = this.g, f = g.p.forward(), b = g.p.body; return raycast(this.w, b.x, g.p.eye, b.z, f.x, f.y, f.z, g.reach, (s) => isFluid(s) || ['cross', 'tall', 'crop'].includes(defOf(s).shape)) }

  // ------------------------------------------------------------ building
  private apply(sc: Sculpt, label: string): boolean {
    const { cells, meta } = sc.done()
    this.quiet = performance.now() + 400
    return (cells.length || meta.length) ? this.g.set(cells, label, meta as [number, Meta | null][]) : false
  }
  private quiet = 0
  /** Others are working on small blocks nearby. */
  heard(keys: number[]) {
    const now = performance.now()
    if (keys.length > 4 || now < this.quiet || !this.g.stream) return
    const [x, y, z] = keyPos(keys[0]), b = this.g.p.body, f = readFine(this.g.session.meta.get(keys[0])?.bits)
    this.quiet = now + 90
    if (f && Math.hypot(x - b.x, y - b.y, z - b.z) < 24) sound.block(defOf(mainOf(f)).sound, 'place', { x: x + 0.5, y: y + 0.5, z: z + 0.5 }, 1.25)
  }
  private dust(s: number, x: number, y: number, z: number, n: number, act: 'break' | 'place') {
    const p = { x: x + n / 2, y: y + n / 2, z: z + n / 2 }
    sound.block(defOf(s).sound, act, p, n < 1 ? 1 + (1 - n) * 0.5 : 1 / (1 + (n - 1) * 0.2))
    if (act === 'break') this.g.parts.block(x, y, z, s, Math.max(0.25, this.g.lightAt(p.x, p.y + 0.6, p.z)[0]), n)
  }
  /** Takes away one block of the size being built with. False leaves it to the ordinary way. */
  cut(h: Hit): boolean {
    const l = this.level, w = this.w
    if (l < 0) {
      const G = 1 << -l, all = this.giant(h.x, h.y, h.z), at = [h.x, h.y, h.z].map((v) => Math.floor(v / G) * G), sc = new Sculpt(w)
      if (all) for (const c of all) sc.whole(...c, 0)
      else for (let j = 0; j < G; j++) for (let k = 0; k < G; k++) for (let i = 0; i < G; i++) { const c = [at[0] + i, at[1] + j, at[2] + k] as [number, number, number], s = w.get(...c); if (!s || isFluid(s)) continue; for (const q of leafCells(w, ...c)) sc.whole(...q, 0); sc.whole(...c, 0) }
      if (this.apply(sc, 'break')) this.dust(isBits(h.state) ? mainOf(w.fineAt(h.x, h.y, h.z)) : h.state, h.x, h.y, h.z, 1, 'break')
      return true
    }
    if (l === 0) { const all = isBits(h.state) ? this.giant(h.x, h.y, h.z) : null; if (!all || this.chosen === 0) return false; const sc = new Sculpt(w), s = mainOf(w.fineAt(h.x, h.y, h.z)); for (const c of all) sc.whole(...c, 0); this.apply(sc, 'break'); this.dust(s, h.x, h.y, h.z, 1, 'break'); return true }
    if (!isBits(h.state) && !carvable(h.state)) return false
    const c = this.corner(h, l), sc = new Sculpt(w), t = this.thing(h), n = 1 / (1 << l), s = t?.p.s ?? h.state
    if (!this.remove(sc, l, ...c)) return false
    if (this.apply(sc, 'carve')) this.dust(s, c[0] * n, c[1] * n, c[2] * n, n, 'break')
    return true
  }
  /** Empties a small block's space, along with the other halves of doors and beds in it. */
  private remove(sc: Sculpt, l: number, X: number, Y: number, Z: number): boolean {
    const f = sc.fineAt(X >> l, Y >> l, Z >> l), n = sizeOf(l), m = (1 << l) - 1, i = (X & m) * n, j = (Y & m) * n, k = (Z & m) * n, more: [number, number, number, number][] = []
    if (f) for (const q of propsOf(f)) {
      if (q.x >= i + n || q.y >= j + n || q.z >= k + n || q.x + q.n <= i || q.y + q.n <= j || q.z + q.n <= k || (q.n > n && carvable(q.p.s))) continue
      const v = new Mini(sc, q.p.l)
      for (const c of leafCells(v, ((X >> l) << q.p.l) + q.x / q.n, ((Y >> l) << q.p.l) + q.y / q.n, ((Z >> l) << q.p.l) + q.z / q.n)) more.push([q.p.l, ...c])
    }
    if (!sc.clear(l, X, Y, Z)) return false
    for (const [q, ...c] of more) sc.clear(q, ...c)
    return true
  }
  /** Which small blocks placing would add, in their own grid. */
  plan(state: number, h: Hit, l: number): { cells: Cell[]; view: Mini } | null {
    const D = 1 << l, view = new Mini(this.w, l), c = this.corner(h, l), here = view.get(...c)
    const q: Hit = { ...h, x: c[0], y: c[1], z: c[2], state: here || B.bits, px: h.px * D, py: h.py * D, pz: h.pz * D }
    const cells = placeCells(view as unknown as World, state, q, this.g.p.yaw, this.g.p.crouch)
    return cells && { cells, view }
  }
  /** Is anyone standing where these blocks would go? */
  private blocked(view: { get: World['get'] }, cells: Cell[], D: number) {
    const k = (b: { x: number; y: number; z: number; w: number; h: number }) => ({ x: b.x * D, y: b.y * D, z: b.z * D, w: b.w * D, h: b.h * D })
    if (hitsBody(view as World, cells, k(this.g.p.body))) return true
    for (const m of this.g.cast.mobs.values()) if (m.gone < 0 && hitsBody(view as World, cells, k({ x: m.x, y: m.y, z: m.z, w: m.c.def.w, h: m.c.def.h }))) return true
    return false
  }
  /** Places what is held at the size being built with. False leaves it to the ordinary way. */
  put(id: string, fresh: boolean): boolean {
    const l = this.level, state = stateForItem(id)
    if (!l || !state) return false
    const h = this.aim()
    if (!h) return true
    const d = defOf(state)
    if (WHOLE.has(d.shape) || !shrinks(state)) { if (fresh) toast(`${d.name} only comes in one size`); return false }
    if (l < 0) return this.big(state, h, l, fresh)
    const p = this.plan(state, h, l)
    if (!p || this.blocked(p.view, p.cells, 1 << l)) return true
    const sc = new Sculpt(this.w)
    for (const [x, y, z, s] of p.cells) if (!sc.set(l, x, y, z, s)) { if (fresh) toast('What is there cannot share its space'); return true }
    if (!this.apply(sc, `place ${itemInfo(id)?.name ?? ''}`)) return true
    const n = 1 / (1 << l), c = p.cells[0]
    this.dust(state, c[0] * n, c[1] * n, c[2] * n, n, 'place'); this.g.swing()
    return true
  }
  /** Where a giant block would go: against the face, in line with the giant next to it or the grid. */
  private bigAt(h: Hit, G: number): [number, number, number] {
    const n = DIR6[h.dir], all = this.giant(h.x, h.y, h.z), near = all && all.length && (1 << -(this.thing(h)?.p.l ?? 0)) === G ? all[0] : null, c = [h.x, h.y, h.z]
    const o = near ? [near[0], near[1], near[2]] : [0, 0, 0]
    return [0, 1, 2].map((i) => (n[i] > 0 ? c[i] + 1 : n[i] < 0 ? c[i] - G : o[i] + Math.floor((c[i] - o[i]) / G) * G)) as [number, number, number]
  }
  private big(state: number, h: Hit, l: number, fresh: boolean): boolean {
    const G = 1 << -l, w = this.w, d = defOf(state)
    if (!giantOk(state)) { if (fresh) toast(`${d.name} cannot be made larger`); return false }
    const a = this.bigAt(h, G), n = DIR6[h.dir], one = placeCells({ get: (x: number, y: number, z: number) => (x === h.x + n[0] && y === h.y + n[1] && z === h.z + n[2] ? 0 : w.get(x, y, z)), inside: () => true, scale: 2 } as unknown as World, state, h, this.g.p.yaw, this.g.p.crouch)
    if (!one || one.length !== 1) return true
    const sc = new Sculpt(w)
    for (const [i, j, k, f] of giantCells(one[0][3], G)) {
      const c = [a[0] + i, a[1] + j, a[2] + k] as [number, number, number], s = w.get(...c)
      if (!w.inside(...c) || c[1] < 1 || (s && SOLID[s])) { if (fresh) toast('There is not enough room for that'); return true }
      sc.put(...c, f)
    }
    const b = this.g.p.body, r = b.w / 2
    for (const c of sc.drafts.values()) for (const q of fineBoxes(sc, c.f, c.x, c.y, c.z, true)) if (c.x + q[0] / 16 < b.x + r && c.x + q[3] / 16 > b.x - r && c.y + q[1] / 16 < b.y + b.h - 0.02 && c.y + q[4] / 16 > b.y + 0.02 && c.z + q[2] / 16 < b.z + r && c.z + q[5] / 16 > b.z - r) return true
    if (this.apply(sc, `place ${d.name}`)) { this.dust(state, a[0], a[1], a[2], G, 'place'); this.g.swing() }
    return true
  }
  /** Puts down a cell that was copied, facing the way it was seen. */
  putCell(id: string, h: Hit): boolean {
    const f = readFine(id.slice(5)), n = DIR6[h.dir], w = this.w
    if (!f) return true
    const at = [h.x + n[0], h.y + n[1], h.z + n[2]] as [number, number, number], s = w.get(...at)
    if (!w.inside(...at) || at[1] < 1 || (s && SOLID[s])) return true
    let q = f
    for (let r = facing(this.g.p.yaw); r > 0; r--) q = rotateFine(q)
    const sc = new Sculpt(w); sc.put(...at, q)
    const b = this.g.p.body, r = b.w / 2
    if (fineBoxes(sc, q, ...at, true).some((c) => at[0] + c[0] / 16 < b.x + r && at[0] + c[3] / 16 > b.x - r && at[1] + c[1] / 16 < b.y + b.h - 0.02 && at[1] + c[4] / 16 > b.y + 0.02 && at[2] + c[2] / 16 < b.z + r && at[2] + c[5] / 16 > b.z - r)) return true
    if (this.apply(sc, 'place carved block')) { this.dust(mainOf(f), ...at, 1, 'place'); this.g.swing() }
    return true
  }
  /** What the pick button takes from a cell: one of its materials, or the whole cell while sneaking. */
  pick(h: Hit): string | null {
    const f = this.w.fineAt(h.x, h.y, h.z)
    if (!f) return null
    if (!this.g.p.crouch) { const t = this.thing(h); return t ? itemForState(t.p.s) : null }
    let q = f
    for (let r = (4 - facing(this.g.p.yaw)) & 3; r > 0; r--) q = rotateFine(q)
    const id = 'bits:' + packFine(q)
    if (id.length > 3800) { toast('This one is too detailed to carry. Copy it with the editor instead'); return null }
    toast('Copied the whole block'); return id
  }
  /** Opens a small door or works a small lever. */
  use(h: Hit): boolean {
    const t = this.thing(h)
    if (!t || t.p.raw || !(LEAF.has(defOf(t.p.s).shape) || ['button', 'lever'].includes(defOf(t.p.s).shape))) return false
    const [i, j, k] = dot(h)
    if (!tapFine(this.w, h.x, h.y, h.z, i, j, k)) return false
    this.quiet = performance.now() + 400
    this.g.session.send({ t: 'use', x: h.x, y: h.y, z: h.z, v: [i, j, k] }); this.g.swing()
    return true
  }

  // ------------------------------------------------------------ outlines
  /** Frames around the piece that would be cut out and the place where the next one would go. */
  outline(h: Hit | null, on: boolean) {
    const l = this.level, id = this.chisel ? this.g.inv.slots[(this.g.inv.selected + 1) % 9]?.id ?? '' : this.g.inv.held?.id ?? '', [i, j, k] = h ? dot(h) : [0, 0, 0], n = sizeOf(l)
    const key = on && h && l ? `${l},${h.x},${h.y},${h.z},${Math.floor(i / n)},${Math.floor(j / n)},${Math.floor(k / n)},${h.dir},${h.state},${id},${facing(this.g.p.yaw)},${this.g.p.crouch}` : ''
    if (key === this.key) return
    this.key = key; this.clear()
    if (!key || !h) return
    const S = this.g.settings, dark = S.colorblind ? 0xffd000 : S.contrast ? 0xffffff : 0x0c0e14, add = (b: number[][], at: number[], color: number, op: number) => { const o = outlineBoxes(b, color, op); o.position.set(at[0], at[1], at[2]); this.g.r.root.add(o); this.marks.push(o) }
    if (l > 0) {
      const t = this.thing(h), c = this.corner(h, l), D = 1 << l, z = 16 / D
      if (isBits(h.state) || carvable(h.state)) {
        if (t && !t.p.raw && (t.p.l >= l || !carvable(t.p.s))) { const q = sizeOf(t.p.l), m = 1 << t.p.l, v = new Mini(this.w, t.p.l); add(boxesOf(t.p.s, connectMask(v.get, t.x, t.y, t.z, t.p.s)).map((b) => b.map((x) => (x * q) / 16)), [t.x / m, t.y / m, t.z / m], dark, 0.7) }
        else add([[0, 0, 0, z, z, z]], c.map((x) => x / D), dark, 0.7)
      } else add(boxesOf(h.state, connectMask(this.w.get, h.x, h.y, h.z, h.state)), [h.x, h.y, h.z], dark, 0.55)
      const state = stateForItem(id), a = state && shrinks(state) ? this.aim() : null, p = a && this.plan(state, a, l)
      if (p) add(p.cells.flatMap(([x, y, w, s]) => boxesOf(s, connectMask(p.view.get, x, y, w, s)).map((b) => [x, y, w, x, y, w].map((v, q) => ((v - p.cells[0][q % 3]) * 16 + b[q]) / D))), p.cells[0].slice(0, 3).map((x) => x / D), 0xffffff, 0.4)
    } else {
      const G = 1 << -l, all = this.giant(h.x, h.y, h.z), a = all?.length ? all[0] : [h.x, h.y, h.z].map((v) => Math.floor(v / G) * G)
      add([[0, 0, 0, G * 16, G * 16, G * 16]], a, dark, 0.7)
      const state = stateForItem(id)
      if (state && giantOk(state)) add([[0, 0, 0, G * 16, G * 16, G * 16]], this.bigAt(h, G), 0xffffff, 0.4)
    }
  }
  /** Does this draw its own frames right now? */
  get framing() { return this.level !== 0 }
  hide(v: boolean) { for (const m of this.marks) m.visible = !v }
  clear() { for (const m of this.marks) { m.removeFromParent(); m.geometry.dispose(); (m.material as THREE.Material).dispose() } this.marks = []; }
}
const GIANT = new Set(['torch', 'smalllamp', 'candle', 'chain', 'rocks'])
/** Blocks that can be made two or four times as large. */
export const giantOk = (s: number) => carvable(s) || GIANT.has(defOf(s).shape)
/** The cells of a block made `G` times as large, with what each of them holds. */
export function giantCells(s: number, G: number, mask = 0): [number, number, number, Fine][] {
  const out: [number, number, number, Fine][] = [], l = -Math.log2(G), boxes = boxesOf(s, mask)
  for (let j = 0; j < G; j++) for (let k = 0; k < G; k++) for (let i = 0; i < G; i++) {
    const f = emptyFine(), v = pal(f, s, l, true, i | (j << 2) | (k << 4))
    let some = false
    if (CUBE[s]) { f.vox.fill(v); some = true }
    else for (const b of boxes) {
      const [x0, y0, z0, x1, y1, z1] = [b[0] * G - i * 16, b[1] * G - j * 16, b[2] * G - k * 16, b[3] * G - i * 16, b[4] * G - j * 16, b[5] * G - k * 16].map((q, n) => (n < 3 ? Math.max(0, q) : Math.min(16, q)))
      for (let y = y0; y < y1; y++) for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) { f.vox[(y << 8) | (z << 4) | x] = v; some = true }
    }
    if (some) out.push([i, j, k, f])
  }
  return out
}
