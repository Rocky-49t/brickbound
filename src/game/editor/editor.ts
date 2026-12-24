import * as THREE from 'three'
import { AIR, B, CUBE, defOf, DIR6, OPAQUE } from '../../content/blocks'
import { tileColor } from '../../content/textures'
import { emptyFine, fineBoxes, isBits, mainOf, pal, simple, type Fine } from '../../engine/fine'
import { isFluid, raycast, type Hit } from '../../engine/physics'
import { dye, emptyLook, lookKey, packLook, readLook, type Look } from '../../engine/looks'
import { batchSize, forBatch, GROUND, keyPos as unpos, posKey, WY } from '../../engine/world'
import type { Meta } from '../../net/codec'
import { sound } from '../audio'
import type { Game } from '../game'
import { ed, hud, toast, type EdTool } from '../hud.svelte'
import { itemInfo, itemForState, partName, stateForItem } from '../items'
import { assetOf } from './assets'
import './presets'
import { boxesIn, clipSpace, growClip, shrinkClip } from './scale'
import { type Also, archLine, brush, columns, columnsIn, copyRegion, dressAs, flatten, flood, footing, gradient, groundAt, LIMIT, mirrorClip, mixer, Painter, pasteClip, pathCells, regionOf, rotateClip, shapeCells, sizeOf, SKIP, swapAt, swapper, through, trimClip, tube, volumeOf, type Brush, type Clip, type Region, type ShapeKind, type Symmetry, type V3 } from './ops'

const SHAPES: EdTool[] = ['box', 'sphere', 'cylinder', 'cone', 'pyramid', 'wall', 'line', 'floor', 'arch'], TALL: EdTool[] = ['select', 'box', 'cylinder', 'cone', 'pyramid', 'wall', 'arch'], BRUSH: EdTool[] = ['paint', 'biome', 'swap', 'raise', 'lower', 'smooth', 'flatten', 'scatter', 'erase'], FREE: EdTool[] = ['line', 'wall', 'arch']
export const isShape = (t: EdTool) => SHAPES.includes(t)
/** Tools that go from point to point. */
export const isTrail = (t: EdTool) => t === 'path' || t === 'curve'
export const isBrush = (t: EdTool) => BRUSH.includes(t) && !byArea(t)
/** Tools that can also be used on an area that is dragged out. */
export const canArea = (t: EdTool) => t === 'swap' || t === 'biome'
export const byArea = (t: EdTool) => ed.area && canArea(t)
/** Shapes that look better when made in small steps. */
export const isRound = (t: EdTool) => ['sphere', 'cylinder', 'cone', 'pyramid', 'line', 'arch', 'curve'].includes(t)
const FINEST = 6_000_000 // steps in one shape
const AXC = [0xff5a4e, 0x7bd44f, 0x4f9dff]

/** Box drawn with real thickness, since WebGL lines are always one pixel. */
class Frame {
  g = new THREE.Group()
  private m: THREE.MeshBasicMaterial
  constructor(color: number) {
    this.m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false })
    const u = new THREE.BoxGeometry(1, 1, 1)
    for (let i = 0; i < 12; i++) { const b = new THREE.Mesh(u, this.m); b.renderOrder = 40; b.frustumCulled = false; this.g.add(b) }
    this.g.visible = false
  }
  color(c: number) { this.m.color.set(c) }
  set(r: Region, cam: THREE.Vector3) {
    const a = r.min, b = r.max.map((v) => v + 1), c = a.map((v, i) => (v + b[i]) / 2), s = a.map((v, i) => b[i] - v), t = Math.max(0.025, Math.min(0.3, cam.distanceTo(new THREE.Vector3(...(c as V3))) * 0.0022))
    let i = 0
    for (let ax = 0; ax < 3; ax++) for (const p of [0, 1]) for (const q of [0, 1]) {
      const o = this.g.children[i++], u = (ax + 1) % 3, v = (ax + 2) % 3, pos = [0, 0, 0], sc = [t, t, t]
      pos[ax] = c[ax]; pos[u] = p ? b[u] : a[u]; pos[v] = q ? b[v] : a[v]; sc[ax] = s[ax] + t
      o.position.set(pos[0], pos[1], pos[2]); o.scale.set(sc[0], sc[1], sc[2])
    }
    this.g.visible = true
  }
}

export class Editor {
  looking = false
  speed = 26
  clip: Clip | null = null
  private root = new THREE.Group()
  private frame = new Frame(0xffb45a)
  private cursor = new Frame(0xffffff)
  private handles: THREE.Mesh[] = []
  private ghost: THREE.Mesh
  private planes = new THREE.Group()
  private region: Region | null = null // the shape being drawn
  private a: V3 = [0, 0, 0]
  private b: V3 = [0, 0, 0]
  private dir = 2
  private at: V3 | null = null // cell under the mouse
  private hit: Hit | null = null
  private mouse = new THREE.Vector2()
  private ray = new THREE.Raycaster()
  private grab: { i: number; start: number; from: Region } | null = null
  private stroke: { before: Map<number, number>; after: Map<number, number>; last: string; t: number; level: number; done: Set<number>; stood: V3[]; put: [number, number, number][]; was: Map<number, Meta | null>; now: Map<number, Meta | null> } | null = null
  private pts: V3[] = []
  private asset: { id: string; seed: number; turns: number } | null = null
  private made = new Map<string, Clip>()
  private sized = new Map<string, Clip | null>()
  private sizedOf: Clip | null = null
  private painting = false
  private dirty = true
  private seed = 1
  private lastKey = ''
  private wasFlying = false
  private down0 = { x: 0, y: 0 }
  private snapY = 0

  constructor(private g: Game) {
    this.ghost = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.62, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }))
    this.ghost.frustumCulled = false; this.ghost.renderOrder = 22
    for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.2, 14), new THREE.MeshBasicMaterial({ color: AXC[i >> 1], depthTest: false, transparent: true })); m.renderOrder = 41; m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...DIR6[i])); m.visible = false; this.handles.push(m); this.root.add(m) }
    for (const c of [AXC[0], AXC[2]]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(400, 120), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.09, side: THREE.DoubleSide, depthWrite: false })); p.renderOrder = 21; this.planes.add(p) }
    this.planes.children[0].rotation.y = Math.PI / 2
    this.root.add(this.frame.g, this.cursor.g, this.ghost, this.planes); this.root.visible = false
    g.r.root.add(this.root)
  }
  private get w() { return this.g.session.world }
  helpers(v: boolean) { this.root.visible = v && ed.on }
  toggle() {
    if (!ed.on && !this.g.session.can) return toast(this.g.session.env.locked ? 'Building is locked right now' : 'Only builders can use the editor here')
    ed.on = !ed.on; this.root.visible = ed.on; this.looking = false; this.dirty = true
    const b = this.g.body
    if (ed.on) { this.wasFlying = this.g.flying; this.g.unlock(); this.g.flying = true; ed.sym = [Math.floor(b.x) * 2, Math.floor(b.z) * 2]; const h = this.g.inv.held; if (h && !h.id.startsWith('tool:') && ed.mix.length === 1) ed.mix[0].id = h.id; if (hud.screen !== 'none') hud.screen = 'none' }
    else { this.cancel(); this.g.flying = this.g.mode === 'creative' && (this.wasFlying || !raycast(this.w, b.x, b.y + 0.5, b.z, 0, -1, 0, 3, isFluid)); b.vx = b.vy = b.vz = 0; this.g.teleportSafe(); this.g.lock() }
    sound.ui(ed.on ? 'open' : 'close')
  }
  pick(t: EdTool) { this.cancel(); ed.tool = t; if (t === 'stamp' && !this.clip) { ed.tool = 'select'; toast('Copy something or choose from the library first') } this.dirty = true; sound.ui('click') }
  /** Options changed in the panel. */
  touch() { this.dirty = true }
  private cancel() { this.region = null; this.pts = []; ed.points = 0; this.grab = null; this.painting = false; this.stroke = null; ed.phase = ed.tool === 'stamp' ? 'stamp' : 'idle'; this.dirty = true }
  escape() { if (ed.confirm) { ed.confirm = null; return true } if (ed.phase === 'drag' || ed.phase === 'height' || ed.phase === 'pending' || ed.phase === 'points') { this.cancel(); return true } if (ed.tool === 'stamp') { ed.tool = 'select'; this.cancel(); return true } if (ed.region) { ed.region = null; this.dirty = true; return true } return false }

  // ------------------------------------------------------------ mouse
  move(e: MouseEvent) { this.mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1) }
  wheel(e: WheelEvent) {
    if (e.ctrlKey || e.altKey) { ed.size = Math.max(1, Math.min(16, ed.size - Math.sign(e.deltaY))); this.dirty = true; return }
    if (this.looking) { this.speed = Math.max(4, Math.min(120, this.speed * (e.deltaY < 0 ? 1.15 : 0.87))); toast(`Fly speed ${Math.round(this.speed)}`); return }
    const d = this.ray.ray.direction, k = -Math.sign(e.deltaY) * Math.min(10, 3 + (this.hit?.dist ?? 30) * 0.12); this.g.body.x += d.x * k; this.g.body.y += d.y * k; this.g.body.z += d.z * k
  }
  down(e: MouseEvent) {
    this.move(e); this.aim()
    ;(document.activeElement as HTMLElement)?.blur?.()
    if (e.button === 2) { this.looking = true; this.g.canvas.requestPointerLock?.(); return }
    if (e.button === 1) { e.preventDefault(); this.sample(); return }
    if (hud.screen !== 'none' || ed.confirm) return
    this.down0 = { x: e.clientX, y: e.clientY }
    const h = this.handleAt(); if (h >= 0) { this.grab = { i: h, start: this.axisParam(h >> 1), from: structuredClone(plain(this.active()!)) }; return }
    if (ed.phase === 'height') { this.finish(); return }
    if (ed.phase === 'pending') return
    if (!this.at || !this.hit) return
    const t = ed.tool
    if (t === 'stamp') { this.stamp(); return }
    if (t === 'flood') { this.floodFill(); return }
    if (isTrail(t)) { const l = this.pts[this.pts.length - 1]; if (l && l.join() === this.at.join()) { this.finishTrail(); return } this.pts.push(this.at); ed.points = this.pts.length; ed.phase = 'points'; this.dirty = true; sound.ui('click'); return }
    if (isBrush(t)) { this.painting = true; this.stroke = { before: new Map(), after: new Map(), last: '', t: 0, level: this.at[1], done: new Set(), stood: [], put: [], was: new Map(), now: new Map() }; this.seed = Math.floor(Math.random() * 1e9); this.dab(); return }
    if (isShape(t) && ed.exact && !FREE.includes(t)) { this.region = this.exactRegion(); this.finish(); return }
    this.a = this.b = this.at; this.dir = this.hit.dir; ed.phase = 'drag'; this.dirty = true
  }
  up(e: MouseEvent) {
    if (e.button === 2) { if (this.looking) { this.looking = false; this.g.unlock() } return }
    if (e.button !== 0) return
    if (this.grab) { this.grab = null; return }
    if (this.painting) { this.endStroke(); return }
    if (ed.phase === 'drag') {
      if (TALL.includes(ed.tool) || (ed.tool === 'swap' && ed.area)) { ed.phase = 'height'; this.snapY = 0 } else this.finish()
    }
  }
  private sample() { if (this.hit) { ed.mix = [{ id: itemForState(this.g.tiny.thing(this.hit)?.p.s ?? this.hit.state), weight: 100 }]; toast(`Building with ${partName(ed.mix[0].id)}`); this.dirty = true } }
  private aim() {
    this.ray.setFromCamera(this.mouse, this.g.r.camera)
    const o = this.ray.ray.origin, d = this.ray.ray.direction
    // Boats go onto the water, everything else through it to the ground. Seen from below the surface there is no surface to hit.
    const float = ed.tool === 'stamp' && ed.afloat && !isFluid(this.w.get(Math.floor(o.x), Math.floor(o.y), Math.floor(o.z)))
    let h = raycast(this.w, o.x, o.y, o.z, d.x, d.y, d.z, 420, float ? undefined : isFluid)
    if (!h && d.y < 0 && this.w.def.type === 'flat') { const t = (GROUND - o.y) / d.y, x = Math.floor(o.x + d.x * t), z = Math.floor(o.z + d.z * t); if (t > 0 && this.w.inside(x, GROUND, z)) h = { x, y: GROUND - 1, z, dir: 2, state: B.grass, dist: t, px: 0, py: 0, pz: 0 } }
    this.hit = h
    if (!h) { this.at = null; return }
    const n = DIR6[h.dir], inside = ed.tool === 'select' || BRUSH.includes(ed.tool) || ed.tool === 'flood' || ed.tool === 'path' || (isShape(ed.tool) && ed.mask === 'solid') || (isShape(ed.tool) && ed.mix.every((m) => m.id === 'air'))
    this.at = inside ? [h.x, h.y, h.z] : [h.x + n[0], h.y + n[1], h.z + n[2]]
    if (byArea(ed.tool) && this.w.get(h.x, h.y - 1, h.z)) for (let i = 0; i < 2 && ['cross', 'tall', 'rocks', 'flat', 'layer'].includes(defOf(this.w.get(...this.at)).shape); i++) this.at[1]-- // from the ground, not from a flower on it
  }
  /** Where the mouse ray meets the plane the shape is being drawn on. */
  private onPlane(ax: number, v: number): V3 | null {
    const o = this.ray.ray.origin.toArray(), d = this.ray.ray.direction.toArray()
    if (Math.abs(d[ax]) < 1e-4) return null
    const t = (v - o[ax]) / d[ax]; if (t < 0 || t > 900) return null
    const p = o.map((q, i) => Math.floor(q + d[i] * t)) as V3
    return this.clamp(p)
  }
  private clamp(p: number[]): V3 { const b = this.w.bounds; return [Math.max(b.x0, Math.min(b.x1 - 1, p[0])), Math.max(0, Math.min(WY - 1, p[1])), Math.max(b.z0, Math.min(b.z1 - 1, p[2]))] }
  /** Position along an axis line nearest to the mouse ray. */
  private axisParam(ax: number, through?: V3): number {
    const r = this.active(), c = through ? new THREE.Vector3(...through).addScalar(0.5) : r ? new THREE.Vector3(...(r.min.map((v, i) => (v + r.max[i] + 1) / 2) as V3)) : new THREE.Vector3()
    const u = new THREE.Vector3().setComponent(ax, 1), d = this.ray.ray.direction, w0 = this.ray.ray.origin.clone().sub(c), b = d.dot(u), den = 1 - b * b
    if (den < 1e-4) return c.getComponent(ax)
    return c.getComponent(ax) + (u.dot(w0) - b * d.dot(w0)) / den
  }
  private exactRegion(): Region {
    const c = this.at!, n = DIR6[this.hit!.dir], s: V3 = [ed.w, ed.tool === 'floor' ? ed.thickness : ed.h, ed.d]
    const min = c.map((v, i) => (n[i] > 0 ? v : n[i] < 0 ? v - s[i] + 1 : v - Math.floor(s[i] / 2))) as V3
    return { min, max: min.map((v, i) => v + s[i] - 1) as V3 }
  }
  private active(): Region | null { return ed.phase === 'pending' ? this.region : ed.phase === 'idle' && ed.tool === 'select' ? ed.region : null }
  private handleAt(): number {
    if (!this.active()) return -1
    let best = -1, bd = 24
    this.handles.forEach((h, i) => { if (!h.visible) return; const p = h.position.clone().project(this.g.r.camera); if (p.z > 1) return; const d = Math.hypot(((p.x - this.mouse.x) * innerWidth) / 2, ((p.y - this.mouse.y) * innerHeight) / 2); if (d < bd) { bd = d; best = i } })
    return best
  }

  // ------------------------------------------------------------ keys
  key(e: KeyboardEvent): boolean {
    const c = e.code, cmd = e.ctrlKey || e.metaKey
    if (cmd) {
      if (c === 'KeyC') { this.copy(); return true } if (c === 'KeyX') { this.cut(); return true } if (c === 'KeyV') { if (this.clip) this.pick('stamp'); else toast('Nothing copied yet'); return true }
      if (c === 'KeyD') { this.copy(); if (this.clip) this.pick('stamp'); return true } if (c === 'KeyA') { ed.region = null; return true }
      return false
    }
    const d = /^Digit(\d)$/.exec(c)
    if (d) { const t = (['flood', 'select', 'box', 'sphere', 'cylinder', 'wall', 'floor', 'line', 'paint', 'raise'] as EdTool[])[+d[1]]; this.pick(t); return true }
    if (c === 'Enter') { if (ed.confirm) { const f = ed.confirm.go; ed.confirm = null; f() } else if (ed.phase === 'pending') this.commitShape(); else if (ed.phase === 'points') this.finishTrail(); return true }
    if (c === 'Backspace' && ed.phase === 'points') { this.pts.pop(); ed.points = this.pts.length; if (!this.pts.length) ed.phase = 'idle'; this.dirty = true; return true }
    if (c === 'Delete' || c === 'Backspace') { this.remove(); return true }
    if (c === 'BracketLeft' || c === 'BracketRight') { const k = c === 'BracketRight' ? 1 : -1; if (isBrush(ed.tool)) ed.size = Math.max(1, Math.min(16, ed.size + k)); else ed.thickness = Math.max(1, Math.min(16, ed.thickness + k)); this.dirty = true; return true }
    if (c === 'KeyR' && (ed.tool === 'stamp' || ed.region)) { this.rotate(); return true }
    if (c === 'KeyM' && (ed.tool === 'stamp' || ed.region)) { this.mirror(); return true }
    if (c === 'KeyH' && isShape(ed.tool)) { ed.hollow = !ed.hollow; this.dirty = true; return true }
    const nudge: Record<string, () => V3> = { ArrowUp: () => this.camAxis(0), ArrowDown: () => this.camAxis(2), ArrowRight: () => this.camAxis(1), ArrowLeft: () => this.camAxis(3), PageUp: () => [0, 1, 0], PageDown: () => [0, -1, 0] }
    if (nudge[c]) { this.nudge(nudge[c](), e.shiftKey ? 8 : 1); return true }
    return false
  }
  private camAxis(k: number): V3 { const a = this.g.yaw - (k * Math.PI) / 2, x = -Math.sin(a), z = -Math.cos(a); return Math.abs(x) > Math.abs(z) ? [Math.sign(x), 0, 0] : [0, 0, Math.sign(z)] }
  private nudge(d: V3, n: number) {
    const mv = (r: Region): Region => ({ min: r.min.map((v, i) => v + d[i] * n) as V3, max: r.max.map((v, i) => v + d[i] * n) as V3 })
    if (ed.phase === 'points' && this.pts.length) { const l = this.pts[this.pts.length - 1]; this.pts[this.pts.length - 1] = this.clamp(l.map((v, i) => v + d[i] * n)) }
    else if (ed.phase === 'pending' && this.region) this.region = mv(this.region)
    else if (ed.region) { // carry the blocks along
      const c = this.take(ed.region); if (!c) return
      const to = mv(ed.region), p = this.painter(false); this.each(ed.region, (x, y, z) => p.put(x, y, z, AIR))
      const m = pasteClip(p, c, to.min); if (this.g.commit(p.done(), 'move', [...m, ...p.bits])) ed.region = to
    }
    this.dirty = true
  }

  // ------------------------------------------------------------ per frame
  update(_dt: number) {
    const cam = this.g.r.camera.position
    if (!this.looking || ed.phase !== 'idle') this.aim()
    if (this.looking) this.mouseCenter()
    if (this.grab) this.drag()
    if (this.painting && performance.now() - this.stroke!.t > 45) this.dab()
    const n = this.at
    if (ed.phase === 'drag' && n) {
      const ax = this.axis()
      const q = ed.tool === 'line' ? n : this.onPlane(ax, this.a[ax] + (ax === this.dir >> 1 && !(this.dir & 1) ? 0 : 0.5)); if (q) { if (ed.tool !== 'line') q[ax] = this.a[ax]; this.b = q }
    }
    if (ed.phase === 'height') { const ax = this.axis(); const v = Math.floor(this.axisParam(ax, this.b)); this.snapY = v - this.a[ax] }
    if (ed.phase === 'drag' || ed.phase === 'height') this.region = this.drawn()
    const shown = this.region ?? (ed.exact && isShape(ed.tool) && n && !FREE.includes(ed.tool) && ed.phase === 'idle' ? this.exactRegion() : ed.tool === 'select' && ed.phase === 'idle' ? ed.region : null)
    if (isTrail(ed.tool) && this.pts.length) {
      const p = n && !this.looking && this.pts[this.pts.length - 1].join() !== n.join() ? [...this.pts, n] : this.pts, r = p.reduce((q, v) => regionOf(q.min.map((k, i) => Math.min(k, v[i])) as V3, q.max.map((k, i) => Math.max(k, v[i])) as V3), { min: p[0], max: p[0] } as Region)
      this.frame.color(0xffb45a); this.frame.set(r, cam); this.preview(ed.tool + JSON.stringify([p, ed.width, ed.smooth, ed.bank, ed.edge, ed.thickness, ed.mix, ed.gradient, ed.detail]), () => (this.fineLevel() ? this.fineGhost(this.fineTrail(p)) : this.trail(p)))
      const d = `${p.length} points`; if (ed.dims !== d) ed.dims = d
    }
    else if (ed.tool === 'stamp' && this.clip && n) {
      const q = this.stampAt(n); this.frame.color(0x7fe0ff)
      if (!q) { this.frame.g.visible = this.ghost.visible = false; if (ed.dims !== 'Too large') ed.dims = 'Too large' }
      else {
        this.frame.set({ min: q.lo, max: q.lo.map((v, i) => v + q.size[i] - 1) as V3 }, cam); this.preview('stamp' + q.lo.join() + ed.scale + this.dirty, () => this.clipCells(q.clip, q.at))
        const d = q.size.map((v) => +v.toFixed(2)).join(' × '); if (ed.dims !== d) ed.dims = d
      }
    }
    else if (shown) {
      this.frame.color(ed.erase && isShape(ed.tool) ? 0xff5a4e : ed.tool === 'select' ? 0x7fe0ff : 0xffb45a); this.frame.set(ed.tool === 'biome' ? { min: shown.min, max: [shown.max[0], shown.max[1] + 1, shown.max[2]] } : shown, cam)
      const s = sizeOf(shown), d = `${s[0]} × ${s[1]} × ${s[2]}`; if (ed.dims !== d) ed.dims = d
      if (ed.tool === 'select' || byArea(ed.tool)) this.ghost.visible = false
      else this.preview(ed.tool + JSON.stringify([shown, this.a, this.b, ed.hollow, ed.thickness, ed.caps, ed.mix, ed.erase, ed.gradient, ed.arch, ed.width, ed.detail, ed.phase === 'idle']), () => { if (volumeOf(shown) > 90_000) return []; const l = this.fineLevel(); return l && volumeOf(shown) << (3 * l) < 300_000 ? this.fineGhost(this.collectFine(shown, l)) : this.collect(shown) })
    } else { this.frame.g.visible = false; this.ghost.visible = false; this.lastKey = ''; if (ed.dims) ed.dims = '' }
    if (n && !this.looking && (ed.phase === 'idle' || ed.phase === 'stamp') && !this.active() || (n && ed.tool === 'select' && ed.phase === 'idle' && !this.grab)) { const r = isBrush(ed.tool) ? ed.size : 0; if (ed.tool !== 'stamp') this.cursor.set({ min: n!.map((v) => v - (r ? r - 1 : 0)) as V3, max: n!.map((v) => v + (r ? r - 1 : 0)) as V3 }, cam); else this.cursor.g.visible = false } else this.cursor.g.visible = false
    const act = this.active(), hov = act ? this.handleAt() : -1
    this.handles.forEach((h, i) => { h.visible = !!act; if (!act) return; const c = act.min.map((v, k) => (v + act.max[k] + 1) / 2), ax = i >> 1, s = Math.max(0.5, cam.distanceTo(new THREE.Vector3(...(c as V3))) * 0.021); c[ax] = (i & 1 ? act.min[ax] - s * 1.2 : act.max[ax] + 1 + s * 1.2); h.position.set(c[0], c[1], c[2]); h.scale.setScalar(s * (hov === i || this.grab?.i === i ? 1.35 : 1)) })
    this.planes.children[0].visible = ed.symX || ed.symRot; this.planes.children[1].visible = ed.symZ || ed.symRot
    this.planes.children[0].position.set((ed.sym[0] + 1) / 2, cam.y, cam.z); this.planes.children[1].position.set(cam.x, cam.y, (ed.sym[1] + 1) / 2)
    this.g.canvas.style.cursor = hov >= 0 ? 'grab' : 'crosshair'
    this.dirty = false
  }
  private mouseCenter() { this.mouse.set(0, 0) }
  private axis() { return ed.tool === 'wall' || ed.tool === 'arch' ? 1 : this.dir >> 1 }
  private drawn(): Region {
    const ax = this.axis(), sign = this.dir & 1 ? -1 : 1, a = [...this.a] as V3, b = [...this.b] as V3
    if (ed.tool === 'sphere') {
      const r = Math.max(...a.map((v, i) => Math.abs(b[i] - v))), lo = a.map((v) => v - r) as V3, hi = a.map((v) => v + r) as V3
      if (sign > 0) { lo[ax] = a[ax]; hi[ax] = a[ax] + 2 * r } else { hi[ax] = a[ax]; lo[ax] = a[ax] - 2 * r }
      return { min: lo, max: hi }
    }
    if (ed.tool === 'floor') { b[ax] = a[ax] + sign * (ed.thickness - 1); return regionOf(a, b) }
    if (ed.phase === 'height') b[ax] = this.clamp(b.map((v, i) => (i === ax ? a[i] + this.snapY : v)))[ax]
    return regionOf(a, b)
  }
  private drag() {
    const g = this.grab!, ax = g.i >> 1, d = Math.round(this.axisParam(ax) - g.start), r: Region = structuredClone(g.from)
    // axisParam moves with the region, so measure against where the drag began.
    const whole = this.g.keys.has('ShiftLeft') || this.g.keys.has('ShiftRight')
    if (whole) { r.min[ax] += d; r.max[ax] += d } else if (g.i & 1) r.min[ax] = Math.min(r.max[ax], r.min[ax] + d); else r.max[ax] = Math.max(r.min[ax], r.max[ax] + d)
    r.min = this.clamp(r.min); r.max = this.clamp(r.max)
    if (ed.phase === 'pending') this.region = r; else ed.region = r
  }

  // ------------------------------------------------------------ preview
  private boxed: [number, number, number, number, number[]][] = [] // pieces that do not fill their cell
  private preview(key: string, cells: () => [number, number, number, number][]) {
    this.ghost.visible = true
    if (key === this.lastKey && !this.dirty) return
    this.lastKey = key; this.boxed = []
    const cs = cells(), set = new Map<number, number>(), pos: number[] = [], col: number[] = [], cc = new Map<number, number[]>()
    for (const c of cs) set.set(posKey(c[0], c[1], c[2]), c[3])
    const SH = [0.8, 0.8, 1, 0.55, 0.9, 0.9], Q = [[[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]]]
    const paint = (s: number) => { let rgb = cc.get(s); if (!rgb) { rgb = !s || (ed.erase && ed.tool !== 'stamp') ? [0.9, 0.08, 0.05] : tileColor(defOf(s).side).map((v) => (v / 255) ** 2.2); cc.set(s, rgb) } return rgb }
    for (const [x, y, z, s, b] of this.boxed) { const rgb = paint(s); for (let d = 0; d < 6; d++) for (const k of [0, 1, 2, 0, 2, 3]) { const q = Q[d][k]; pos.push(x + b[q[0] * 3] / 16, y + b[q[1] * 3 + 1] / 16, z + b[q[2] * 3 + 2] / 16); col.push(rgb[0] * SH[d], rgb[1] * SH[d], rgb[2] * SH[d]) } }
    for (const [x, y, z, s] of cs) {
      const rgb = paint(s)
      for (let d = 0; d < 6; d++) { const n = DIR6[d]; if (set.has(posKey(x + n[0], y + n[1], z + n[2]))) continue; for (const k of [0, 1, 2, 0, 2, 3]) { const q = Q[d][k]; pos.push(x + q[0], y + q[1], z + q[2]); col.push(rgb[0] * SH[d], rgb[1] * SH[d], rgb[2] * SH[d]) } }
    }
    const g = this.ghost.geometry; g.dispose(); const n = new THREE.BufferGeometry(); n.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); n.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); this.ghost.geometry = n
  }
  private parts() { return ed.mix.map((i) => ({ state: stateForItem(i.id), weight: i.weight })) }
  private mix(r?: Region) { return ed.erase ? () => AIR : r ? gradient(this.parts(), ed.gradient, r, 7) : mixer(this.parts(), 7) }
  /** Every cell of the shape being drawn. */
  private cells(r: Region, emit: (x: number, y: number, z: number) => void) {
    if (ed.tool !== 'arch') return shapeCells(ed.tool as ShapeKind, r, this.opts(), emit)
    this.archCells(this.a, [this.b[0], this.a[1], this.b[2]], 1, emit, this.a[1])
  }
  /** An arch, in steps `k` times as small as a block. */
  private archCells(a: V3, b: V3, k: number, emit: (x: number, y: number, z: number) => void, foot: number) {
    const alongX = Math.abs(b[0] - a[0]) >= Math.abs(b[2] - a[2]), w = ed.width * k, lo = -Math.floor((ed.width - 1) / 2) * k - (k >> 1), hi = lo + w - 1, seen = new Set<number>()
    tube(archLine(a, b, this.snapY * k || Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 2), ed.arch), ed.thickness * k, (x, y, z) => { if (y < foot && this.snapY >= 0) return; for (let t = lo; t <= hi; t++) { const p: V3 = [x + (alongX ? 0 : t), y, z + (alongX ? t : 0)], k = posKey(...p); if (!seen.has(k)) { seen.add(k); emit(...p) } } })
  }
  private collect(r: Region) { const out: [number, number, number, number][] = [], m = this.mix(r); this.cells(r, (x, y, z) => { if (this.w.inside(x, y, z)) out.push([x, y, z, m(x, y, z)]) }); return out }
  /** How small the steps of the shape being drawn are. Only whole blocks can be cut into steps. */
  private fineLevel() { return isRound(ed.tool) && (ed.erase || ed.mix.every((m) => { const s = stateForItem(m.id); return !s || CUBE[s] })) ? ed.detail : 0 }
  /** Every cell of a shape drawn in small steps. */
  private collectFine(r: Region, l: number) {
    const k = 1 << l, out = new Map<number, Fine>(), m = this.mix(r), R: Region = { min: r.min.map((v) => v * k) as V3, max: r.max.map((v) => v * k + k - 1) as V3 }, mid = (v: V3) => v.map((q) => q * k + (k >> 1)) as V3, put = this.finePut(out, l, m)
    if (ed.tool === 'arch') this.archCells(mid(this.a), mid([this.b[0], this.a[1], this.b[2]]), k, put, this.a[1] * k)
    else { const o = this.opts(); shapeCells(ed.tool as ShapeKind, R, { ...o, thickness: ed.thickness * k, ...(o.from ? { from: mid(o.from), to: mid(o.to!) } : {}) }, put) }
    return out
  }
  private finePut(out: Map<number, Fine>, l: number, m: (x: number, y: number, z: number) => number) {
    const n = 16 >> l, k = (1 << l) - 1
    let last = NaN, f: Fine | null = null, v = 0
    return (X: number, Y: number, Z: number) => {
      const x = X >> l, y = Y >> l, z = Z >> l; if (!this.w.inside(x, y, z)) return
      const key = posKey(x, y, z)
      if (key !== last) { last = key; f = out.get(key) ?? null; if (!f) out.set(key, (f = emptyFine())); v = pal(f, m(x, y, z) || B.stone, 0, true) }
      const i = (X & k) * n, j = (Y & k) * n, w = (Z & k) * n
      for (let b = j; b < j + n; b++) for (let c = w; c < w + n; c++) f!.vox.fill(v, (b << 8) | (c << 4) | i, ((b << 8) | (c << 4) | i) + n)
    }
  }
  private fineTrail(p: V3[], l = this.fineLevel()) {
    const k = 1 << l, out = new Map<number, Fine>(), line = through(p.map((v) => v.map((q) => q * k + (k >> 1)) as V3), ed.smooth); if (line.length > 12000) return out
    const r = p.reduce((q, v) => regionOf(q.min.map((a, i) => Math.min(a, v[i])) as V3, q.max.map((a, i) => Math.max(a, v[i])) as V3), { min: p[0], max: p[0] } as Region)
    tube(line, ed.thickness * k, this.finePut(out, l, this.mix(r))); return out
  }
  private fineGhost(m: Map<number, Fine>) {
    const out: [number, number, number, number][] = [], sp = { get: () => 0, inside: () => false, fineAt: () => null }
    for (const [k, f] of m) { const [x, y, z] = unpos(k), s = simple(f); if (s > 0) out.push([x, y, z, s]); else for (const b of fineBoxes(sp, f, x, y, z, false)) this.boxed.push([x, y, z, mainOf(f), b]) }
    return out
  }
  private putFine(p: Painter, m: Map<number, Fine>) { const cut = ed.erase || ed.mix.every((i) => i.id === 'air'); for (const [k, f] of m) p.fine(...unpos(k), f, cut ? 'cut' : 'add') }
  /** Blocks of a path or curve through some points. */
  private trail(p: V3[]) {
    const out: [number, number, number, number][] = [], line = through(p, ed.smooth); if (line.length > 6000) return out
    const r = p.reduce((q, v) => regionOf(q.min.map((k, i) => Math.min(k, v[i])) as V3, q.max.map((k, i) => Math.max(k, v[i])) as V3), { min: p[0], max: p[0] } as Region), m = this.mix(r)
    if (ed.tool === 'curve') tube(line, ed.thickness, (x, y, z) => out.push([x, y, z, m(x, y, z)]))
    else pathCells(this.w, line, ed.width, ed.bank, ed.edge ? stateForItem(ed.edge) : 0, m, (x, y, z, s) => out.push([x, y, z, s]))
    return out
  }
  private finishTrail() { const p = this.pts, name = ed.tool; if (p.length < 2) { toast('Click at least two places'); return } const l = this.fineLevel(), c = l ? [] : this.trail(p), q = this.painter(); if (l) this.putFine(q, this.fineTrail(p)); for (const v of c) q.put(...v); this.apply(q, name); this.cancel() }
  private opts() { return { hollow: ed.hollow, thickness: ed.thickness, caps: ed.caps, ...(this.region && (ed.tool === 'line' || ed.tool === 'wall') ? { from: this.a, to: this.b } : {}) } }
  private clipCells(c: Clip, at: V3) { const out: [number, number, number, number][] = [], sp = clipSpace(c); if (c.data.length > 400_000) return out; let i = 0; for (let y = 0; y < c.size[1]; y++) for (let z = 0; z < c.size[2]; z++) for (let x = 0; x < c.size[0]; x++, i++) if (c.data[i] && c.data[i] !== SKIP) { const s = c.data[i]; if (!isBits(s)) out.push([at[0] + x, at[1] + y, at[2] + z, s]); else { const m = mainOf(sp.fineAt(x, y, z)); if (this.boxed.length < 40_000) for (const b of boxesIn(sp, x, y, z, s)) this.boxed.push([at[0] + x, at[1] + y, at[2] + z, m, b]) } } return out }

  // ------------------------------------------------------------ doing things
  private symmetry(): Symmetry { return { x: ed.symX, z: ed.symZ, rot: ed.symRot, sx: ed.sym[0], sz: ed.sym[1] } }
  private painter(sym = true) { return new Painter(this.w, sym ? ed.mask : 'all', sym ? this.symmetry() : { x: false, z: false, rot: false, sx: 0, sz: 0 }) }
  private guard(n: number, go: () => void) { if (n > LIMIT) return toast(`That is ${(n / 1e6).toFixed(1)} million blocks. The limit is 2 million.`); if (n > 250_000) ed.confirm = { n, go }; else go() }
  private each(r: Region, f: (x: number, y: number, z: number) => void) { for (let y = r.min[1]; y <= r.max[1]; y++) for (let z = r.min[2]; z <= r.max[2]; z++) for (let x = r.min[0]; x <= r.max[0]; x++) f(x, y, z) }
  /** Builds what has been drawn so far. */
  finish() {
    if (ed.phase === 'points') return this.finishTrail()
    const r = this.region ?? this.drawn()
    if (ed.tool === 'select') { ed.region = r; this.cancel(); sound.ui('click'); return }
    if (byArea(ed.tool)) { const t = ed.tool; this.cancel(); if (t === 'swap') this.swapIn(r); else this.dressIn(r); return }
    this.region = r
    if (ed.adjust && !FREE.includes(ed.tool)) { ed.phase = 'pending'; return }
    this.commitShape()
  }
  commitShape() {
    const r = this.region; if (!r) return
    const p0 = ed.tool, go = () => { const p = this.painter(), m = this.mix(r); this.cells(r, (x, y, z) => p.put(x, y, z, m(x, y, z))); this.apply(p, p0) }
    const l = this.fineLevel()
    if (l) { let n = l; while (n && volumeOf(r) << (3 * n) > FINEST) n--; if (n !== l) toast(n ? 'So large a shape gets larger steps' : 'That is too large for small steps'); if (n) { const p = this.painter(); this.putFine(p, this.collectFine(r, n)); this.apply(p, p0); this.cancel(); return } }
    if (volumeOf(r) > 250_000 && !FREE.includes(p0)) { const o = this.opts(); this.guard(volumeOf(r), () => { const p = this.painter(), m = this.mix(r); shapeCells(p0 as ShapeKind, r, o, (x, y, z) => p.put(x, y, z, m(x, y, z))); this.apply(p, p0) }) } else go()
    this.cancel()
  }
  private apply(p: Painter, label: string, meta: [number, Meta | null][] = [], also?: Also) { const b = p.done(), n = batchSize(b); if (this.g.commit(b, label, p.bits.size ? [...meta, ...p.bits] : meta, also)) { also?.redo(); sound.block(defOf(stateForItem(ed.mix[0].id)).sound, 'place'); if (n > 1) toast(`${n.toLocaleString()} blocks changed`) } }
  private dab() {
    const s = this.stroke!; s.t = performance.now()
    if (!this.at) return
    const k = this.at.join(); if (k === s.last && ed.tool !== 'raise' && ed.tool !== 'lower' && ed.tool !== 'smooth' && !(ed.tool === 'scatter' && ed.assets.length)) return
    if (k === s.last && performance.now() % 3 > 1.5) return
    s.last = k; this.seed++
    const p = this.painter(), t = ed.tool
    if (t === 'biome') {
      if (ed.land && ed.look) dressAs(ed.look, this.w, p, columns(this.at, ed.size, ed.cube), this.at[1], ed.trees, 5, s.done, s.stood)
      const l = this.hues(columns(this.at, ed.size, ed.cube)), meta = this.g.session.meta
      for (const [k, m] of l) { if (!s.was.has(k)) s.was.set(k, meta.get(k) ?? null); s.now.set(k, m) }
      this.g.session.editMeta(l)
    }
    else if (t === 'flatten') flatten(this.w, p, this.at, ed.size, ed.cube, s.level, s.done)
    else if (t === 'scatter' && ed.assets.length) this.strew(p)
    else brush(t as Brush, this.w, p, this.at, ed.size, ed.cube, ed.strength / 100, this.mix(), this.seed, t === 'swap' ? this.swapper() : undefined)
    const b = p.done(); if (!b.size) return
    const before = this.w.capture(b), meta = this.g.session.meta
    if (meta.size) forBatch(b, (x, y, z) => { const k = posKey(x, y, z), m = meta.get(k); if (!s.was.has(k) && (m || p.bits.has(k))) s.was.set(k, m ?? null); if (s.now.has(k)) s.now.delete(k) })
    for (const [k, m] of p.bits) { if (!s.was.has(k)) s.was.set(k, null); s.now.set(k, m) }
    if (p.bits.size) this.g.session.editMeta([...p.bits])
    if (!this.g.session.edit(b)) { this.painting = false; return }
    for (const [ci, c] of before) c.idx.forEach((i, j) => { const q = ci * 32768 + i; if (!s.before.has(q)) s.before.set(q, c.val[j]); s.after.set(q, b.get(ci)!.val[j]) })
  }
  /** Paints the colours of grass, leaves and water in the patches that hold these columns. */
  private hues(where: Iterable<[number, number]>): [number, Meta | null][] {
    if (!ed.hues.some((v) => v)) return []
    const by = new Map<number, Look>(), old = new Map<number, string>(), seen = new Set<number>()
    for (const [x, z] of where) {
      const c = posKey(x >> 2, 0, z >> 2); if (seen.has(c) || !this.w.inside(x, 1, z)) continue
      seen.add(c)
      const k = lookKey(x >> 5, z >> 5); let l = by.get(k)
      if (!l) { const s = this.g.session.meta.get(k)?.look ?? ''; old.set(k, s); by.set(k, (l = readLook(s) ?? emptyLook())) }
      ed.hues.forEach((v, i) => { if (v) dye(l!, i, (x & 31) >> 2, (z & 31) >> 2, ed.look) })
    }
    return [...by].map(([k, l]) => [k, packLook(l)] as const).filter(([k, s]) => s !== old.get(k)).map(([k, s]) => [k, s ? { look: s } : null])
  }
  private dressIn(r: Region) {
    this.guard((r.max[0] - r.min[0] + 1) * (r.max[2] - r.min[2] + 1), () => {
      const p = this.painter(), l = this.hues(columnsIn(r)); if (ed.land && ed.look) dressAs(ed.look, this.w, p, columnsIn(r), r.min[1], ed.trees, 5, new Set(), [])
      this.apply(p, 'biome look', l)
    })
  }
  private swapIn(r: Region) { const f = this.swapper(); this.guard(volumeOf(r), () => { const p = this.painter(); this.each(r, (x, y, z) => swapAt(p, x, y, z, this.w.get(x, y, z), f)); this.apply(p, 'replace') }) }
  private swapper() { if (ed.any) return swapper(ed.small ? 'every' : 'all', ed.to.map((t) => ({ state: stateForItem(t.id), weight: t.weight })), ed.swapShapes, 7); return swapper(ed.from.map((f) => stateForItem(f.id)), ed.to.map((t) => ({ state: stateForItem(t.id), weight: t.weight })), ed.swapShapes, 7) }
  /** The clip at the chosen size, moved by `off` small blocks. Null when it would be too large. */
  private at0(c: Clip, off: V3 = [0, 0, 0]): Clip | null {
    if (!ed.scale) return c
    if (this.sizedOf !== c) { this.sizedOf = c; this.sized.clear() }
    const k = ed.scale + ':' + off.join(); let o = this.sized.get(k)
    if (o === undefined) { if (this.sized.size > 40) this.sized.clear(); this.sized.set(k, (o = ed.scale > 0 ? shrinkClip(c, ed.scale, off) : growClip(c, 1 << -ed.scale))) }
    return o
  }
  private build(id: string, seed: number, turns: number): Clip {
    const k = `${id},${seed},${turns}`; let c = this.made.get(k); if (c) return c
    c = turns ? rotateClip(this.build(id, seed, turns - 1)) : assetOf(id)!.make(seed)
    if (this.made.size > 160) this.made.clear()
    this.made.set(k, c); return c
  }
  /** Sets down a few of the chosen assets inside the brush, never on top of each other. */
  private strew(p: Painter) {
    const s = this.stroke!, at = this.at!, R = Math.random, first = !s.put.length
    for (let i = 0; i < (first ? 1 : 1 + ed.size / 5); i++) {
      const a = assetOf(ed.assets[Math.floor(R() * ed.assets.length)]); if (!a) continue
      const c = this.at0(this.build(a.id, ed.vary ? Math.floor(R() * 10) : 0, ed.spin ? Math.floor(R() * 4) : 0)), q = R() * 6.28
      if (!c) { toast('That would be too large'); return }
      const d = first ? 0 : Math.sqrt(R()) * ed.size, x = Math.round(at[0] + Math.cos(q) * d), z = Math.round(at[2] + Math.sin(q) * d)
      const f = (Math.max(c.size[0], c.size[2]) / 2) * (a.group === 'Trees' ? 0.6 : a.group === 'Plants' ? 0.8 : 1.05) * (2.1 - ed.strength / 80)
      if (s.put.some(([X, Z, F]) => Math.hypot(X - x, Z - z) < f + F)) continue
      const g = groundAt(this.w, x, at[1], z); if (g < 1 || isFluid(this.w.get(x, g + 1, z))) continue
      const o: V3 = [x - (c.size[0] >> 1), g + 1 - (c.sink ?? 0), z - (c.size[2] >> 1)]; pasteClip(p, c, o, ed.scale > 0); if (c.base) footing(p, c, o); s.put.push([x, z, f])
    }
  }
  private endStroke() {
    this.painting = false
    const s = this.stroke; this.stroke = null
    if (!s || (!s.after.size && !s.now.size)) return
    const pack = (m: Map<number, number>) => { const by = new Map<number, [number, number][]>(); for (const [k, v] of m) { const c = Math.floor(k / 32768); if (!by.has(c)) by.set(c, []); by.get(c)!.push([k % 32768, v]) } return new Map([...by].map(([c, l]) => { l.sort((a, b) => a[0] - b[0]); return [c, { idx: Uint16Array.from(l, (e) => e[0]), val: Uint16Array.from(l, (e) => e[1]) }] as const })) }
    this.g.history.push(pack(s.before), pack(s.after), [...s.was], [...s.now], ed.tool + ' brush'); ed.undo = this.g.history.past.length; ed.redo = 0
  }
  private floodFill() { const h = this.hit; if (!h) return; const c = flood(this.w, [h.x, h.y, h.z]); if (c.length >= 100_000) toast('Stopped at 100,000 blocks'); const p = this.painter(), m = this.mix(); for (const q of c) p.put(...q, m(...q)); this.apply(p, 'fill connected') }

  // Selection actions -----------------------------------------------------
  private sel(): Region | null { if (!ed.region) { toast('Select an area first'); return null } return plain(ed.region) }
  private take(r: Region) { if (volumeOf(r) > LIMIT) { toast('That area is too large'); return null } return copyRegion(this.w, this.g.session.meta, r) }
  fill(id?: string) { const r = this.sel(); if (!r) return; if (id) { if (id !== 'air' && (!itemInfo(id)?.state)) return toast(`No block called ${id}`) } this.guard(volumeOf(r), () => { const p = this.painter(), m = id ? () => stateForItem(id) : this.mix(r); this.each(r, (x, y, z) => p.put(x, y, z, m(x, y, z))); this.apply(p, 'fill') }) }
  replace(from?: string, to?: string) {
    const r = this.sel(); if (!r) return
    const any = from === 'all' || from === '*'
    for (const id of [any ? '' : from, to]) if (id && id !== 'air' && !itemInfo(id)?.state) return toast(`No block called ${id}`)
    const f = from ? swapper(any ? 'all' : [stateForItem(from)], to ? [{ state: stateForItem(to), weight: 1 }] : this.parts(), ed.swapShapes, 7) : this.swapper()
    this.guard(volumeOf(r), () => { const p = this.painter(false); this.each(r, (x, y, z) => swapAt(p, x, y, z, this.w.get(x, y, z), f)); this.apply(p, 'replace') })
  }
  /** Which materials the selection contains, most common first. */
  contents() { const r = ed.region, m = new Map<string, number>(); if (!r || volumeOf(r) > 600_000) return []; this.each(r, (x, y, z) => { const q = this.w.get(x, y, z), s = isBits(q) ? mainOf(this.w.fineAt(x, y, z)) : q; if (s) { const k = itemForState(s); m.set(k, (m.get(k) ?? 0) + 1) } }); return [...m].sort((a, b) => b[1] - a[1]).slice(0, 12) }
  remove() { const r = this.sel(); if (!r) return; this.guard(volumeOf(r), () => { const p = this.painter(false); this.each(r, (x, y, z) => p.put(x, y, z, AIR)); this.apply(p, 'delete') }) }
  hollow() { const r = this.sel(); if (!r) return; const p = this.painter(false), full = (x: number, y: number, z: number) => this.w.get(x, y, z) !== AIR; this.each(r, (x, y, z) => { if (full(x, y, z) && DIR6.every(([a, b, c]) => full(x + a, y + b, z + c))) p.put(x, y, z, AIR) }); this.apply(p, 'hollow') }
  walls() { const r = this.sel(); if (!r) return; const p = this.painter(), m = this.mix(r); this.each(r, (x, y, z) => { if (x === r.min[0] || x === r.max[0] || z === r.min[2] || z === r.max[2]) p.put(x, y, z, m(x, y, z)) }); this.apply(p, 'walls') }
  copy() { const r = this.sel(); if (!r) return; const c = this.take(r), t = c && trimClip(c); if (!t) return toast('There is nothing in that area'); this.clip = t; this.asset = null; ed.goes = false; ed.afloat = t.data.some((s) => s !== SKIP && defOf(s).key === 'helm'); ed.clip = true; toast('Copied. Ctrl+V to paste.') }
  cut() { this.copy(); if (this.clip && ed.region) this.remove() }
  stack(n: number, dir: V3) { const r = this.sel(); if (!r) return; const c = this.take(r); if (!c) return; const s = sizeOf(r); this.guard(volumeOf(r) * n, () => { const p = this.painter(false); let m: [number, Meta][] = []; for (let i = 1; i <= n; i++) m = m.concat(pasteClip(p, c, r.min.map((v, k) => v + dir[k] * s[k] * i) as V3)); this.apply(p, 'stack', m) }) }
  stackForward(n: number) { this.stack(n, this.camAxis(0)) }
  stackUp(n: number) { this.stack(n, [0, 1, 0]) }
  private transform(f: (c: Clip) => Clip, name: string) {
    if (ed.tool === 'stamp' && this.clip) { if (this.asset && f === rotateClip) this.asset.turns = (this.asset.turns + 1) % 4; this.clip = f(this.clip); this.dirty = true; sound.ui('click'); return }
    const r = this.sel(); if (!r) return
    const c = this.take(r); if (!c) return
    const t = f(c), at = r.min.map((v, i) => v + Math.floor((c.size[i] - t.size[i]) / 2)) as V3, p = this.painter(false)
    this.each(r, (x, y, z) => p.put(x, y, z, AIR)); const m = pasteClip(p, t, at); this.apply(p, name, m); ed.region = { min: at, max: at.map((v, i) => v + t.size[i] - 1) as V3 }
  }
  rotate() { this.transform(rotateClip, 'rotate') }
  mirror(axis?: 0 | 1 | 2) { this.transform((c) => mirrorClip(c, axis ?? (this.camAxis(1)[0] ? 0 : 2)), 'mirror') }
  /** What would be put down with the mouse where it is: the clip at its size, the cell it goes to, and its real corner and size. */
  private stampAt(n: V3): { clip: Clip; at: V3; lo: V3; size: V3 } | null {
    const c = this.clip!, d = DIR6[this.hit!.dir], l = ed.scale, put = (n: number[], s: V3, sink: number) => { const o = n.map((v, i) => (d[i] > 0 ? v : d[i] < 0 ? v - s[i] + 1 : v - Math.floor(s[i] / 2))) as V3; if (d[1] > 0) o[1] -= sink; return o }
    if (l <= 0) { const o = this.at0(c); if (!o) return null; const at = put(n, o.size, o.sink ?? 0); return { clip: o, at, lo: at, size: o.size } }
    // Small things line up with small blocks.
    const k = 1 << l, o = this.ray.ray.origin, e = this.ray.ray.direction, t = this.hit!.dist, p = [o.x + e.x * t, o.y + e.y * t, o.z + e.z * t].map((v, i) => Math.floor((v + d[i] * 0.02) * k)), q = put(p, c.size, c.sink ?? 0), at = q.map((v) => Math.floor(v / k)) as V3
    const clip = this.at0(c, q.map((v, i) => v - at[i] * k) as V3); return clip && { clip, at, lo: q.map((v) => v / k) as V3, size: c.size.map((v) => v / k) as V3 }
  }
  /** Changes the size of what is being pasted. */
  resize(l: number) { ed.scale = l; this.dirty = true; sound.ui('click') }
  private stamp() {
    const q = this.stampAt(this.at!); if (!q) return toast('That would be too large')
    const p = this.painter(), m = pasteClip(p, q.clip, q.at, ed.scale > 0), a = this.asset && assetOf(this.asset.id); if (q.clip.base) footing(p, q.clip, q.at)
    this.apply(p, a ? a.name.toLowerCase() : 'paste', m, ed.goes && ed.ready ? this.starts(p, a?.name ?? '', q.at, q.clip.size) : undefined); if (this.asset) this.next()
  }
  /** Sets every vehicle going that is about to be placed, and takes it away again when that is undone. */
  private starts(p: Painter, name: string, at: V3, size: V3): Also | undefined {
    const l: V3[] = [], tag = crypto.randomUUID().slice(0, 12); forBatch(p.done(), (x, y, z, s) => { if (defOf(s).key === 'helm') l.push([x, y, z]) }); if (!l.length) return
    const one = !ed.symX && !ed.symZ && !ed.symRot, box = one ? [...at, at[0] + size[0], at[1] + size[1], at[2] + size[2]] : undefined, meta = this.g.session.meta
    return { undo: () => this.g.session.send({ t: 'rig', op: 'untag', tag }), redo: () => { for (const [x, y, z] of l) this.g.session.send({ t: 'rig', op: 'launch', x, y, z, tag, name: String(meta.get(posKey(x, y, z))?.cfg?.name ?? name), ...(box ? { box } : {}) }) } }
  }
  /** Picks how the next copy of an asset looks. */
  private next() { const a = this.asset!, g = assetOf(a.id)!.group; if (ed.vary) a.seed = Math.floor(Math.random() * 10); if (ed.spin && (g === 'Trees' || g === 'Plants' || g === 'Rocks and land')) a.turns = Math.floor(Math.random() * 4); this.clip = this.build(a.id, a.seed, a.turns); this.dirty = true }
  /** Holds something from the built-in library, ready to be placed. */
  place(id: string) { if (!ed.on) this.toggle(); if (!ed.on) return; this.cancel(); this.asset = { id, seed: 0, turns: 0 }; this.clip = this.build(id, 0, 0); ed.goes = !!assetOf(id)?.goes; ed.afloat = ed.goes || /boat|ship/.test(id); ed.clip = false; ed.tool = 'stamp'; ed.phase = 'stamp'; this.dirty = true }
  setClip(c: Clip) { this.clip = c; this.asset = null; ed.goes = ed.afloat = c.data.some((s) => s !== SKIP && defOf(s).key === 'helm'); ed.clip = true; if (!ed.on) this.toggle(); if (ed.on) { ed.tool = 'stamp'; ed.phase = 'stamp'; this.dirty = true } }
  centerSymmetry() { const c = this.at ?? [Math.floor(this.g.body.x), 0, Math.floor(this.g.body.z)]; ed.sym = ed.region ? [ed.region.min[0] + ed.region.max[0], ed.region.min[2] + ed.region.max[2]] : [c[0] * 2, c[2] * 2]; toast('Symmetry centre moved') }
  dispose() { ed.on = false; ed.region = null; ed.phase = 'idle'; ed.confirm = null; ed.undo = ed.redo = 0; ed.clip = false }
}
/** Plain copy of a reactive object. */
function plain(r: Region): Region { return { min: [...r.min] as V3, max: [...r.max] as V3 } }
