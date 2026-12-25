import * as THREE from 'three'
import { B, boxesOf, connectMask, defOf, DIR6, FLUID, OPAQUE } from '../content/blocks'
import { tileColor } from '../content/textures'
import { isBits, mainOf, readFine } from '../engine/fine'
import { keyPos, posKey } from '../engine/world'
import { unspin, type V3 } from '../motion/math'
import type { Rig } from '../motion/rigs'
import type { Meta } from '../net/codec'
import { clipOf, costOf, fitOf, isIt, MOST_DATA, MOST_PLAN, planned, wantsOf, wantName, type Fit, type Plan, type Want } from '../works/plans'
import { sound } from './audio'
import { copyRegion, SKIP, trimClip, volumeOf, type Clip } from './editor/ops'
import type { Game } from './game'
import { hud, toast } from './hud.svelte'
import { soft, type Cell } from './placing'

const HELM = B.helm >> 6, SHADE = [0.82, 0.82, 1, 0.6, 0.92, 0.92], QUAD = [[[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]]]
/** Blocks that are not there yet, drawn pale and see-through. */
class Ghost {
  mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }))
  o: V3 = [0, 0, 0]
  constructor(private into: THREE.Object3D) { this.mesh.frustumCulled = false; this.mesh.renderOrder = 21; into.add(this.mesh) }
  /** `wrong` cells have something else in them. */
  draw(cells: Cell[], wrong: Set<number>, bits: (k: number) => string | undefined) {
    const at = new Map<number, number>(), pos: number[] = [], col: number[] = [], rgbs = new Map<number, number[]>(); for (const c of cells) at.set(posKey(c[0], c[1], c[2]), c[3])
    const get = (x: number, y: number, z: number) => (y < 0 ? 0 : at.get(posKey(x, y, z)) ?? 0)
    if (cells.length) this.o = [cells[0][0], cells[0][1], cells[0][2]]; const [ox, oy, oz] = this.o
    for (const [x, y, z, s0] of cells) {
      const k = posKey(x, y, z), bad = wrong.has(k), s = isBits(s0) ? mainOf(readFine(bits(k))) || s0 : s0
      let c = bad ? [0.85, 0.1, 0.06] : rgbs.get(s); if (!c) { c = tileColor(defOf(s).side).map((v, i) => (v / 255) ** 2.2 * 0.6 + [0.05, 0.16, 0.42][i]); rgbs.set(s, c) }
      const d = defOf(s), full = !bad && !!OPAQUE[s], boxes = full || isBits(s0) ? [[0, 0, 0, 16, 16, 16]] : bad ? [[-0.4, -0.4, -0.4, 16.4, 16.4, 16.4]] : d.shape === 'cross' ? [[4, 0, 4, 12, 12, 12]] : boxesOf(s, connectMask(get, x, y, z, s))
      for (const b of boxes) for (let f = 0; f < 6; f++) {
        if (full) { const n = DIR6[f], q = get(x + n[0], y + n[1], z + n[2]); if (q && OPAQUE[q]) continue }
        for (const i of [0, 1, 2, 0, 2, 3]) { const q = QUAD[f][i]; pos.push(x - ox + b[q[0] * 3] / 16, y - oy + b[q[1] * 3 + 1] / 16, z - oz + b[q[2] * 3 + 2] / 16); col.push(c[0] * SHADE[f], c[1] * SHADE[f], c[2] * SHADE[f]) }
      }
    }
    this.mesh.geometry.dispose(); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); this.mesh.geometry = g; this.mesh.visible = pos.length > 0; this.n = cells.length
  }
  n = 0
  /** Follows whatever it belongs to. */
  place(r: Rig | null) { if (r) { const p = r.real(...this.o); this.mesh.position.set(...p); this.mesh.quaternion.set(...r.O) } else { this.mesh.position.set(...this.o); this.mesh.quaternion.identity() } }
  dispose() { this.into.remove(this.mesh); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose() }
}
/** An outline: what is wanted, and how much of it is still missing. */
interface Shown { id: unknown; wants: Want[]; cells: Map<number, { q: Want; f: Fit }>; ghost: Ghost; dirty: boolean; t: number; k: number; r: Rig | null }
export interface Progress { total: number; done: number; turned: number; other: number; need: { item: string; name: string; n: number; have: number; box: number }[]; boxes: number }

/** Blueprints and repairs: outlines that one fills with the right blocks. */
export class Plans {
  private tables = new Map<number, Shown>(); private wrecks = new Map<number, Shown>(); private root = new THREE.Group()
  /** The outline cell one points at. */
  aimed: { s: Shown; q: Want; f: Fit; dist: number } | null = null
  constructor(private g: Game) { g.r.overlay.add(this.root) }
  private get w() { return this.g.session.world }
  private get s() { return this.g.session }
  change() { for (const l of [this.tables, this.wrecks]) for (const e of l.values()) e.dirty = true }
  reset() { for (const l of [this.tables, this.wrecks]) { for (const e of l.values()) e.ghost.dispose(); l.clear() } this.held = null; this.corner = null; this.aimed = null }
  private look(e: Shown) {
    e.dirty = false; e.cells.clear(); const cells: Cell[] = [], wrong = new Set<number>(), get = this.w.get
    for (const q of e.wants) { const f = fitOf(get, q); if (f === 'right') continue; for (const c of q.cells) { const k = posKey(c[0], c[1], c[2]); e.cells.set(k, { q, f }); cells.push(c); if (f === 'other' && !soft(get(c[0], c[1], c[2]))) wrong.add(k) } }
    e.ghost.draw(cells, wrong, (k) => e.cells.get(k)?.q.meta.find((m) => m[0] === k)?.[1].bits)
  }
  private show(l: Map<number, Shown>, k: number, id: unknown, wants: () => Want[], r: Rig | null): Shown {
    let e = l.get(k)
    if (!e || e.id !== id) { e?.ghost.dispose(); l.set(k, (e = { id, wants: wants(), cells: new Map(), ghost: new Ghost(this.root), dirty: true, t: 0, k, r })) }
    e.r = r; return e
  }

  // ------------------------------------------------------------ every frame
  update(dt: number) {
    const g = this.g, eye = g.r.camera.position, hide = hud.hidden || g.editing, wrench = g.inv.held?.id === 'tool:wrench', keep = new Set<number>(), keepR = new Set<number>()
    this.root.visible = !hide; if (this.held) this.carry()
    for (const k of this.s.works.finds.of('blueprint_table')) {
      const p = this.s.meta.get(k)?.plan, at = keyPos(k) as V3; if (!p || Math.hypot(at[0] - eye.x, at[2] - eye.z) > 220 || this.s.rigs.at(at[0], at[2]) || this.held?.k === k) continue
      keep.add(k); this.show(this.tables, k, p, () => planned(p, at), null)
    }
    if (wrench || hud.screen === 'machine') for (const r of this.s.rigs) {
      const l = r.cfg.lost as number[] | undefined; if (!l?.length || r.parent) continue; const m = r.middle(); if (Math.hypot(m[0] - eye.x, m[1] - eye.y, m[2] - eye.z) > r.radius + 30) continue
      keepR.add(r.id); this.show(this.wrecks, r.id, l, () => { const c: Cell[] = []; for (let i = 0; i < l.length; i += 4) c.push([l[i], l[i + 1], l[i + 2], l[i + 3]]); return wantsOf(c, new Map((r.cfg.notes as [number, Meta][] | undefined) ?? [])) }, r)
    }
    for (const [l, on] of [[this.tables, keep], [this.wrecks, keepR]] as const) for (const [k, e] of l) { if (!on.has(k)) { e.ghost.dispose(); l.delete(k); continue } if ((e.t -= dt) <= 0 && e.dirty) { this.look(e); e.t = 0.2 + e.cells.size / 6000 } e.ghost.place(e.r) }
    this.aimed = hide || g.pilot.busy ? null : this.aim(wrench)
    this.boxes()
  }
  /** The first missing block along the view that what one holds would fit into, or any with the wrench or empty hands. */
  private aim(wrench: boolean, any = false): Plans['aimed'] {
    const g = this.g, held = g.inv.held?.id, f = g.p.forward(), b = g.p.body, o: V3 = [b.x, g.p.eye, b.z], d: V3 = [f.x, f.y, f.z], max = Math.min(g.reach, (g.hit?.dist ?? 1e9) + 0.07); let best: Plans['aimed'] = null
    if (g.p.crouch && !wrench && !any) return null
    const along = (e: Shown, p: V3, u: V3) => {
      for (let t = 0, last = NaN; t <= max && t < (best?.dist ?? 1e9); t += 0.06) {
        const k = posKey(Math.floor(p[0] + u[0] * t), Math.floor(p[1] + u[1] * t), Math.floor(p[2] + u[2] * t)); if (k === last) continue; last = k
        const c = e.cells.get(k); if (!c || (c.f === 'other' && !wrench)) continue
        if (any || (e.r ? wrench : held === undefined ? !g.hit : isIt(c.q.item, held) || (wrench && c.f === 'turned'))) { best = { s: e, q: c.q, f: c.f, dist: t }; return }
      }
    }
    for (const e of this.tables.values()) if (e.cells.size) along(e, o, d)
    if (wrench) for (const e of this.wrecks.values()) if (e.cells.size && e.r) along(e, e.r.local(...o), unspin(e.r.O, d))
    return best
  }
  /** Takes what an outline needs into the hand. */
  pick(): boolean { const a = this.aim(false, true); if (!a || a.f === 'other' || !a.q.item) return false; const g = this.g, id = a.q.item === '#flag' ? a.q.meta.find((m) => m[1].flag)?.[1].flag ?? '' : a.q.item; g.inv.pick(id, g.mode === 'creative'); if (g.inv.held?.id !== id) toast(`You have no ${wantName(a.q.item)}`); return true }
  /** What to say about the outline one points at. */
  get text() { const a = this.aimed; return !a ? '' : a.f === 'turned' ? 'Turn it the right way round' : a.f === 'other' ? 'Something else is in the way' : `${a.s.r ? 'Put back' : 'Here goes'}: ${wantName(a.q.item) || defOf(a.q.cells[0][3]).name}${a.q.n > 1 ? ` × ${a.q.n}` : ''}` }

  // ------------------------------------------------------------ filling
  /** A click on an outline. Says whether it was used up. */
  click(button: number, fresh: boolean): boolean {
    if (this.corner) { if (fresh) this.point(button); return true }
    if (this.held) { if (fresh) { if (button === 0) { this.held = null; hud.hold = null; this.clearHeld(); sound.ui('click') } else this.drop() } return true }
    const a = this.aimed; if (!a) return false
    if (a.s.r) return this.repair(a.s.r, fresh, this.g.p.crouch ? null : a.q)
    if (button === 0) return false
    const g = this.g, make = g.mode === 'creative', q = a.q
    if (!this.s.can) return false
    if (a.f === 'other') { if (fresh) toast('Take away what is in the way first'); return true }
    if (a.f === 'open' && !g.inv.held) { if (fresh) this.pick(); return true }
    if (g.inWay(q.cells)) return true
    if (a.f === 'open' && !make && q.item) { if (this.count(q.item) < q.n) { if (fresh) toast(`It takes ${q.n} of these`); return true } }
    if (!g.set(q.cells, 'fill in blueprint', q.meta)) return true
    if (a.f === 'open' && !make && q.item) this.pay(q.item, q.n)
    const c = q.cells[0]; sound.block(defOf(c[3]).sound, 'place', { x: c[0] + 0.5, y: c[1] + 0.5, z: c[2] + 0.5 }); g.swing(); this.now(a.s); return true
  }
  private now(e: Shown) { e.dirty = true; e.t = 0 }
  private count(item: string) { const l = this.g.inv.counts(); let n = 0; for (const [id, m] of l) if (isIt(item, id)) n += m; return n }
  private pay(item: string, n: number) { if (item !== '#flag') return this.g.inv.pay(item, n); const id = [...this.g.inv.counts().keys()].find((i) => isIt(item, i)); if (id) this.g.inv.pay(id, n) }
  /** Puts back one missing piece of a vehicle, or all one has the blocks for. */
  repair(r: Rig, fresh: boolean, one: Want | null): boolean {
    if (!fresh && !one) return true
    const e = this.wrecks.get(r.id), make = this.g.mode === 'creative', keys: number[] = [], lack = new Map<string, number>(); if (!e || !this.s.can) return true
    for (const q of one ? [one] : e.wants) { if (fitOf(this.w.get, q) !== 'open') continue; if (!make && q.item) { if (this.count(q.item) < q.n) { lack.set(q.item, (lack.get(q.item) ?? 0) + q.n); continue } this.pay(q.item, q.n) } for (const c of q.cells) keys.push(posKey(c[0], c[1], c[2])) }
    if (keys.length) { this.s.send({ t: 'rig', op: 'mend', id: r.id, k: keys }); const p = this.g.workshop.at(pos(keys[0])); sound.fx('clank', p, 0.6); this.g.swing() }
    if (lack.size && fresh) toast(`You need ${[...lack].slice(0, 3).map(([i, n]) => `${n} ${wantName(i)}`).join(', ')}${lack.size > 3 ? ' and more' : ''}`)
    return true
  }
  /** Blocks a vehicle has lost. */
  lost(r: Rig) { const l = (r.cfg.lost as number[] | undefined) ?? []; let n = 0; for (let i = 0; i < l.length; i += 4) if (!this.w.get(l[i], l[i + 1], l[i + 2])) n++; return n }

  // ------------------------------------------------------------ tables
  plan(k: number) { return this.s.meta.get(k)?.plan }
  progress(k: number): Progress | null {
    const e = this.tables.get(k); if (!e) return null
    const o: Progress = { total: e.wants.length, done: 0, turned: 0, other: 0, need: [], boxes: 0 }, need = new Map<string, number>(), at = keyPos(k), inside = new Map<string, number>()
    for (const [i, j, l] of DIR6) { const s = this.w.get(at[0] + i, at[1] + j, at[2] + l); if (!/^(chest2?|barrel|crate)$/.test(defOf(s).key)) continue; o.boxes++; for (const it of this.s.meta.get(posKey(at[0] + i, at[1] + j, at[2] + l))?.items ?? []) if (it) inside.set(it[0], (inside.get(it[0]) ?? 0) + it[1]) }
    for (const q of e.wants) { const f = fitOf(this.w.get, q); if (f === 'right') { o.done++; continue } if (f === 'turned') { o.turned++; continue } if (f === 'other') o.other++; if (q.item) need.set(q.item, (need.get(q.item) ?? 0) + q.n) }
    const sum = (id: string) => { let n = 0; for (const [i, m] of inside) if (isIt(id, i)) n += m; return n }
    o.need = [...need].map(([item, n]) => ({ item, name: wantName(item), n, have: this.count(item), box: sum(item) })).sort((a, b) => b.n - a.n); return o
  }
  private write(k: number, p: Plan | undefined) { const { plan: _, ...m } = this.s.meta.get(k) ?? {}, n: Meta = p ? { ...m, plan: p } : m; this.g.commit(new Map(), 'blueprint', [[k, Object.keys(n).length ? n : null]]) }
  forget(k: number) { this.write(k, undefined) }
  /** Moves an outline by whole blocks, or turns it. */
  nudge(k: number, d: V3, turn = 0) { const p = this.plan(k); if (!p) return; this.write(k, { ...p, at: [p.at[0] + d[0], p.at[1] + d[1], p.at[2] + d[2]], turns: ((p.turns ?? 0) + turn) & 3 }); sound.ui('click') }
  /** Puts everything down at once, as builders in creative mode may. */
  finish(k: number) {
    const e = this.tables.get(k); if (!e) return; const cells: Cell[] = [], meta: [number, Meta | null][] = [], p = this.plan(k)!, c = clipOf(p)!, at = keyPos(k), full = new Map(c.meta); let here = false
    for (const q of e.wants) { if (fitOf(this.w.get, q) === 'right') continue; for (const l of q.cells) { if (posKey(l[0], l[1], l[2]) === k) here = true; else cells.push(l) } meta.push(...q.meta) }
    // What lies in chests and tanks comes along, since nothing costs anything here.
    let i = 0; const old = new Map(meta)
    for (let y = 0; y < c.size[1]; y++) for (let z = 0; z < c.size[2]; z++) for (let x = 0; x < c.size[0]; x++, i++) { const m = full.get(i); if (!m || (!m.items && !m.tank)) continue; const q = posKey(at[0] + p.at[0] + x, at[1] + p.at[1] + y, at[2] + p.at[2] + z); old.set(q, { ...old.get(q), ...(m.items ? { items: m.items } : {}), ...(m.tank ? { tank: m.tank } : {}) }) }
    if (here) toast('The table stands in the way of its own blueprint'); if (cells.length) { this.g.set(cells, 'finish blueprint', [...old]); sound.ui('pop') }
  }

  // ------------------------------------------------------------ choosing a place
  held: { k: number; plan: Plan; clip: Clip; ghost: Ghost; drawn: number; up: number } | null = null
  private clearHeld() { this.drop0?.dispose(); this.drop0 = null }
  private drop0: Ghost | null = null
  /** Takes a blueprint in hand, to say where its outline goes. */
  /** The closest Blueprint Table within reach of an outline. */
  near(): number | null { const p = this.g.p.body, l = [...this.s.works.finds.of('blueprint_table')].map((k) => { const [x, y, z] = keyPos(k), q = this.s.rigs.at(x, z) ? null : [x, y, z]; return { k, d: q ? Math.hypot(q[0] - p.x, q[1] - p.y, q[2] - p.z) : 1e9 } }).filter((q) => q.d < 64).sort((a, b) => a.d - b.d); return l[0]?.k ?? null }
  hold(k: number, o: { name: string; id?: string; seed?: number; data?: string }, turns?: number) {
    const plan: Plan = { ...o, at: [0, 0, 0], turns: turns ?? Math.round(this.g.p.yaw / (Math.PI / 2)) & 3 }, clip = clipOf(plan)
    if (!clip) return toast('That blueprint cannot be read')
    if ((o.data?.length ?? 0) > MOST_DATA || clip.data.reduce((n, s) => n + (s !== SKIP && s ? 1 : 0), 0) > MOST_PLAN) return toast('That is too big for a Blueprint Table')
    this.clearHeld(); this.held = { k, plan, clip, ghost: (this.drop0 = new Ghost(this.root)), drawn: -1, up: 0 }; hud.hold = { name: o.name }; this.g.resume()
  }
  /** Keys while an outline is held. */
  key(code: string, a?: string) {
    const h = this.held; if (this.corner && code === 'KeyQ') { this.corner = null; hud.hold = null; return true } if (!h) return false
    if (code === 'KeyR') { h.plan = { ...h.plan, turns: ((h.plan.turns ?? 0) + 1) & 3 }; h.clip = clipOf(h.plan)!; h.drawn = -1 } else if (a === 'larger') h.up++; else if (a === 'smaller') h.up--; else return false
    sound.ui('click'); return true
  }
  /** Where it would stand. What has a helm goes onto the water, everything else through it to the ground, unless one is in the water oneself. */
  private onto(c: Clip) { const p = this.g.p, b = p.body; return this.g.aim(48, !c.data.some((s) => s !== SKIP && s >> 6 === HELM) || !!FLUID[this.w.get(Math.floor(b.x), Math.floor(p.eye), Math.floor(b.z))]) }
  /** Draws what is held where one looks. */
  private carry() {
    const h = this.held!, g = this.g, at = keyPos(h.k), c = h.clip, t = this.onto(c); if (defOf(this.w.get(...at)).key !== 'blueprint_table') { this.held = null; hud.hold = null; this.clearHeld(); return }
    if (h.drawn !== (h.plan.turns ?? 0)) { h.drawn = h.plan.turns ?? 0; const cells: Cell[] = []; let i = 0; const m = new Map(c.meta), bits = new Map<number, string>(); for (let y = 0; y < c.size[1]; y++) for (let z = 0; z < c.size[2]; z++) for (let x = 0; x < c.size[0]; x++, i++) { const s = c.data[i]; if (s === SKIP || !s) continue; cells.push([x, y, z, s]); const b = m.get(i)?.bits; if (b) bits.set(posKey(x, y, z), b) } h.ghost.draw(cells, new Set(), (k) => bits.get(k)) }
    if (t && !this.s.rigs.at(t.x, t.z)) {
      const n = DIR6[t.dir], under = soft(t.state) && !FLUID[t.state] ? [0, 0, 0] : n, lo: V3 = [t.x + under[0] - (c.size[0] >> 1), t.y + under[1] - (c.sink ?? 0) + h.up, t.z + under[2] - (c.size[2] >> 1)]
      h.plan = { ...h.plan, at: [lo[0] - at[0], lo[1] - at[1], lo[2] - at[2]] }
    }
    const p = h.plan.at, f = h.ghost.o; h.ghost.mesh.position.set(at[0] + p[0] + f[0], at[1] + p[1] + f[1], at[2] + p[2] + f[2])
  }
  private drop() {
    const h = this.held!, far = Math.hypot(...h.plan.at.map((v, i) => v + (i === 1 ? 0 : h.clip.size[i] / 2)))
    if (far > 96) return toast('Too far from the table')
    this.held = null; hud.hold = null; this.clearHeld(); this.write(h.k, h.plan); sound.ui('pop'); this.g.swing()
    toast(this.g.mode === 'creative' ? 'Fill it in, or open the table to finish it at once' : 'Click the outline with the right blocks, or put them into a chest beside the table')
  }

  // ------------------------------------------------------------ saving
  /** Two corners of what is to be saved. */
  corner: { k: number; a: V3 | null } | null = null
  /** What was just taken, waiting for its name. */
  taken: Clip | null = null
  start(k: number) { this.corner = { k, a: null }; hud.hold = { name: '', corner: 1 }; this.g.resume() }
  private at(): V3 | null { const t = this.g.hit ?? this.g.aim(24, true); return t && !this.s.rigs.at(t.x, t.z) ? [t.x, t.y, t.z] : null }
  private point(button: number) {
    const c = this.corner!, p = this.at(); if (button === 0) { this.corner = null; hud.hold = null; sound.ui('click'); return } if (!p) return toast('Click a block at a corner')
    if (!c.a) { c.a = p; hud.hold = { name: '', corner: 2 }; sound.ui('click'); return }
    const r = { min: c.a.map((v, i) => Math.min(v, p[i])) as V3, max: c.a.map((v, i) => Math.max(v, p[i])) as V3 }; if (volumeOf(r) > 400_000 || r.max.some((v, i) => v - r.min[i] > 127)) return toast('That is too large')
    const clip = trimClip(copyRegion(this.w, this.s.meta, r)); this.corner = null; hud.hold = null; if (!clip) return toast('There is nothing in there')
    this.save(clip, c.k)
  }
  /** Asks for a name for something that was taken. */
  save(c: Clip, k = 0) { this.taken = c; hud.saving = { k, size: c.size }; this.g.open('blueprint') }
  private boxes() { const c = this.corner; if (!c) return; const p = this.at(), M = this.g.workshop.marks; if (!p) return; const a = c.a ?? p, lo = a.map((v, i) => Math.min(v, p[i])) as V3, hi = a.map((v, i) => Math.max(v, p[i]) + 1) as V3; for (let ax = 0; ax < 3; ax++) for (const i of [0, 1]) for (const j of [0, 1]) { const u: V3 = [0, 0, 0], v: V3 = [0, 0, 0]; const [b, d] = [(ax + 1) % 3, (ax + 2) % 3]; u[ax] = lo[ax]; v[ax] = hi[ax]; u[b] = v[b] = i ? hi[b] : lo[b]; u[d] = v[d] = j ? hi[d] : lo[d]; M.line(u, v, '#7db8ff') } }
  dispose() { this.reset(); this.clearHeld(); this.g.r.overlay.remove(this.root) }
}
const pos = (k: number) => { const p = keyPos(k); return { x: p[0], y: p[1], z: p[2] } }
export { costOf }
