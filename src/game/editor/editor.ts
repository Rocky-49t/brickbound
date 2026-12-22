import * as THREE from 'three'
import { AIR, defOf, DIR6 } from '../../content/blocks'
import { tileColor } from '../../content/textures'
import { isFluid, raycast, type Hit } from '../../engine/physics'
import { batchSize, GROUND, posKey } from '../../engine/world'
import type { Meta } from '../../net/codec'
import { sound } from '../audio'
import type { Game } from '../game'
import { ed, hud, toast, type EdTool } from '../hud.svelte'
import { itemInfo, stateForItem, itemForState } from '../items'
import { brush, copyRegion, flood, LIMIT, mirrorClip, mixer, Painter, pasteClip, regionOf, rotateClip, sameBlock, shapeCells, sizeOf, SKIP, trimClip, volumeOf, type Brush, type Clip, type Region, type ShapeKind, type Symmetry, type V3 } from './ops'

const SHAPES: EdTool[] = ['box', 'sphere', 'cylinder', 'cone', 'pyramid', 'wall', 'line', 'floor'], TALL: EdTool[] = ['select', 'box', 'cylinder', 'cone', 'pyramid', 'wall'], BRUSH: EdTool[] = ['paint', 'raise', 'lower', 'smooth', 'scatter', 'erase']
export const isShape = (t: EdTool) => SHAPES.includes(t)
export const isBrush = (t: EdTool) => BRUSH.includes(t)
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
  private stroke: { before: Map<number, number>; after: Map<number, number>; last: string; t: number } | null = null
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
    for (const c of [AXC[0], AXC[2]]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(512, 60), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.09, side: THREE.DoubleSide, depthWrite: false })); p.renderOrder = 21; this.planes.add(p) }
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
    else { this.cancel(); this.g.flying = this.wasFlying || b.y > GROUND + 1; b.vx = b.vy = b.vz = 0; this.g.teleportSafe(); this.g.lock() }
    sound.ui(ed.on ? 'open' : 'close')
  }
  pick(t: EdTool) { this.cancel(); ed.tool = t; if (t === 'stamp' && !this.clip) { ed.tool = 'select'; toast('Copy something or choose a prefab first') } this.dirty = true; sound.ui('click') }
  /** Options changed in the panel. */
  touch() { this.dirty = true }
  private cancel() { this.region = null; this.grab = null; this.painting = false; this.stroke = null; ed.phase = ed.tool === 'stamp' ? 'stamp' : 'idle'; this.dirty = true }
  escape() { if (ed.confirm) { ed.confirm = null; return true } if (ed.phase === 'drag' || ed.phase === 'height' || ed.phase === 'pending') { this.cancel(); return true } if (ed.tool === 'stamp') { ed.tool = 'select'; this.cancel(); return true } if (ed.region) { ed.region = null; this.dirty = true; return true } return false }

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
    if (isBrush(t)) { this.painting = true; this.stroke = { before: new Map(), after: new Map(), last: '', t: 0 }; this.seed = Math.floor(Math.random() * 1e9); this.dab(); return }
    if (isShape(t) && ed.exact && t !== 'line' && t !== 'wall') { this.region = this.exactRegion(); this.finish(); return }
    this.a = this.b = this.at; this.dir = this.hit.dir; ed.phase = 'drag'; this.dirty = true
  }
  up(e: MouseEvent) {
    if (e.button === 2) { if (this.looking) { this.looking = false; this.g.unlock() } return }
    if (e.button !== 0) return
    if (this.grab) { this.grab = null; return }
    if (this.painting) { this.endStroke(); return }
    if (ed.phase === 'drag') {
      if (TALL.includes(ed.tool)) { ed.phase = 'height'; this.snapY = 0 } else this.finish()
    }
  }
  private sample() { if (this.hit) { ed.mix = [{ id: itemForState(this.hit.state), weight: 100 }]; toast(`Building with ${itemInfo(ed.mix[0].id)?.name}`); this.dirty = true } }
  private aim() {
    this.ray.setFromCamera(this.mouse, this.g.r.camera)
    const o = this.ray.ray.origin, d = this.ray.ray.direction
    let h = raycast(this.w, o.x, o.y, o.z, d.x, d.y, d.z, 420, isFluid)
    if (!h && d.y < 0) { const t = (GROUND - o.y) / d.y, x = Math.floor(o.x + d.x * t), z = Math.floor(o.z + d.z * t); if (t > 0 && this.w.inside(x, GROUND, z)) h = { x, y: GROUND - 1, z, dir: 2, state: 64, dist: t, px: 0, py: 0, pz: 0 } }
    this.hit = h
    if (!h) { this.at = null; return }
    const n = DIR6[h.dir], inside = ed.tool === 'select' || isBrush(ed.tool) || ed.tool === 'flood' || (isShape(ed.tool) && ed.mask === 'solid') || (isShape(ed.tool) && ed.erase)
    this.at = inside ? [h.x, h.y, h.z] : [h.x + n[0], h.y + n[1], h.z + n[2]]
  }
  /** Where the mouse ray meets the plane the shape is being drawn on. */
  private onPlane(ax: number, v: number): V3 | null {
    const o = this.ray.ray.origin.toArray(), d = this.ray.ray.direction.toArray()
    if (Math.abs(d[ax]) < 1e-4) return null
    const t = (v - o[ax]) / d[ax]; if (t < 0 || t > 900) return null
    const p = o.map((q, i) => Math.floor(q + d[i] * t)) as V3
    return p.map((q, i) => Math.max(0, Math.min([511, 255, 511][i], q))) as V3
  }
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
    if (c === 'Enter') { if (ed.confirm) { const f = ed.confirm.go; ed.confirm = null; f() } else if (ed.phase === 'pending') this.commitShape(); return true }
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
    if (ed.phase === 'pending' && this.region) this.region = mv(this.region)
    else if (ed.region) { // carry the blocks along
      const c = this.take(ed.region); if (!c) return
      const to = mv(ed.region), p = this.painter(false); this.each(ed.region, (x, y, z) => p.put(x, y, z, AIR))
      const m = pasteClip(p, c, to.min); if (this.g.commit(p.done(), 'move', m)) ed.region = to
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
      const ax = ed.tool === 'wall' ? 1 : this.dir >> 1
      const q = ed.tool === 'line' ? n : this.onPlane(ax, this.a[ax] + (ax === this.dir >> 1 && !(this.dir & 1) ? 0 : 0.5)); if (q) { if (ed.tool !== 'line') q[ax] = this.a[ax]; this.b = q }
    }
    if (ed.phase === 'height') { const ax = ed.tool === 'wall' ? 1 : this.dir >> 1; const v = Math.floor(this.axisParam(ax, this.b)); this.snapY = v - this.a[ax] }
    if (ed.phase === 'drag' || ed.phase === 'height') this.region = this.drawn()
    const shown = this.region ?? (ed.exact && isShape(ed.tool) && n && !['line', 'wall'].includes(ed.tool) && ed.phase === 'idle' ? this.exactRegion() : ed.tool === 'select' && ed.phase === 'idle' ? ed.region : null)
    if (ed.tool === 'stamp' && this.clip && n) { const r = this.stampRegion(n); this.frame.color(0x7fe0ff); this.frame.set(r, cam); this.preview('stamp' + n.join() + this.dirty, () => this.clipCells(r.min)) }
    else if (shown) {
      this.frame.color(ed.erase && isShape(ed.tool) ? 0xff5a4e : ed.tool === 'select' ? 0x7fe0ff : 0xffb45a); this.frame.set(shown, cam)
      const s = sizeOf(shown), d = `${s[0]} × ${s[1]} × ${s[2]}`; if (ed.dims !== d) ed.dims = d
      if (ed.tool === 'select') this.ghost.visible = false
      else this.preview(ed.tool + JSON.stringify([shown, this.a, this.b, ed.hollow, ed.thickness, ed.caps, ed.mix, ed.erase, ed.phase === 'idle']), () => volumeOf(shown) > 90_000 ? [] : this.collect(shown))
    } else { this.frame.g.visible = false; this.ghost.visible = false; this.lastKey = ''; if (ed.dims) ed.dims = '' }
    if (n && !this.looking && (ed.phase === 'idle' || ed.phase === 'stamp') && !this.active() || (n && ed.tool === 'select' && ed.phase === 'idle' && !this.grab)) { const r = isBrush(ed.tool) ? ed.size : 0; if (ed.tool !== 'stamp') this.cursor.set({ min: n!.map((v) => v - (r ? r - 1 : 0)) as V3, max: n!.map((v) => v + (r ? r - 1 : 0)) as V3 }, cam); else this.cursor.g.visible = false } else this.cursor.g.visible = false
    const act = this.active(), hov = act ? this.handleAt() : -1
    this.handles.forEach((h, i) => { h.visible = !!act; if (!act) return; const c = act.min.map((v, k) => (v + act.max[k] + 1) / 2), ax = i >> 1, s = Math.max(0.5, cam.distanceTo(new THREE.Vector3(...(c as V3))) * 0.021); c[ax] = (i & 1 ? act.min[ax] - s * 1.2 : act.max[ax] + 1 + s * 1.2); h.position.set(c[0], c[1], c[2]); h.scale.setScalar(s * (hov === i || this.grab?.i === i ? 1.35 : 1)) })
    this.planes.children[0].visible = ed.symX || ed.symRot; this.planes.children[1].visible = ed.symZ || ed.symRot
    this.planes.children[0].position.set((ed.sym[0] + 1) / 2, GROUND + 26, 256); this.planes.children[1].position.set(256, GROUND + 26, (ed.sym[1] + 1) / 2)
    this.g.canvas.style.cursor = hov >= 0 ? 'grab' : 'crosshair'
    this.dirty = false
  }
  private mouseCenter() { this.mouse.set(0, 0) }
  private drawn(): Region {
    const ax = ed.tool === 'wall' ? 1 : this.dir >> 1, sign = this.dir & 1 ? -1 : 1, a = [...this.a] as V3, b = [...this.b] as V3
    if (ed.tool === 'sphere') {
      const r = Math.max(...a.map((v, i) => Math.abs(b[i] - v))), lo = a.map((v) => v - r) as V3, hi = a.map((v) => v + r) as V3
      if (sign > 0) { lo[ax] = a[ax]; hi[ax] = a[ax] + 2 * r } else { hi[ax] = a[ax]; lo[ax] = a[ax] - 2 * r }
      return { min: lo, max: hi }
    }
    if (ed.tool === 'floor') { b[ax] = a[ax] + sign * (ed.thickness - 1); return regionOf(a, b) }
    if (ed.phase === 'height') b[ax] = Math.max(0, Math.min([511, 255, 511][ax], a[ax] + this.snapY))
    return regionOf(a, b)
  }
  private drag() {
    const g = this.grab!, ax = g.i >> 1, d = Math.round(this.axisParam(ax) - g.start), r: Region = structuredClone(g.from)
    // axisParam moves with the region, so measure against where the drag began.
    const whole = this.g.keys.has('ShiftLeft') || this.g.keys.has('ShiftRight')
    if (whole) { r.min[ax] += d; r.max[ax] += d } else if (g.i & 1) r.min[ax] = Math.min(r.max[ax], r.min[ax] + d); else r.max[ax] = Math.max(r.min[ax], r.max[ax] + d)
    for (let i = 0; i < 3; i++) { r.min[i] = Math.max(0, r.min[i]); r.max[i] = Math.min([511, 255, 511][i], r.max[i]) }
    if (ed.phase === 'pending') this.region = r; else ed.region = r
  }

  // ------------------------------------------------------------ preview
  private preview(key: string, cells: () => [number, number, number, number][]) {
    this.ghost.visible = true
    if (key === this.lastKey && !this.dirty) return
    this.lastKey = key
    const cs = cells(), set = new Map<number, number>(), pos: number[] = [], col: number[] = [], cc = new Map<number, number[]>()
    for (const c of cs) set.set(posKey(c[0] & 1023, c[1] & 255, c[2] & 511), c[3])
    const SH = [0.8, 0.8, 1, 0.55, 0.9, 0.9], Q = [[[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]]]
    for (const [x, y, z, s] of cs) {
      let rgb = cc.get(s); if (!rgb) { rgb = ed.erase && ed.tool !== 'stamp' ? [0.9, 0.08, 0.05] : tileColor(defOf(s).side).map((v) => (v / 255) ** 2.2); cc.set(s, rgb) }
      for (let d = 0; d < 6; d++) { const n = DIR6[d]; if (set.has(posKey((x + n[0]) & 1023, (y + n[1]) & 255, (z + n[2]) & 511))) continue; for (const k of [0, 1, 2, 0, 2, 3]) { const q = Q[d][k]; pos.push(x + q[0], y + q[1], z + q[2]); col.push(rgb[0] * SH[d], rgb[1] * SH[d], rgb[2] * SH[d]) } }
    }
    const g = this.ghost.geometry; g.dispose(); const n = new THREE.BufferGeometry(); n.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); n.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); this.ghost.geometry = n
  }
  private mix() { const m = ed.mix.map((i) => ({ state: stateForItem(i.id), weight: i.weight })); return ed.erase ? () => AIR : mixer(m, 7) }
  private collect(r: Region) { const out: [number, number, number, number][] = [], m = this.mix(); shapeCells(ed.tool as ShapeKind, r, this.opts(), (x, y, z) => { if (this.w.inside(x, y, z)) out.push([x, y, z, m(x, y, z)]) }); return out }
  private opts() { return { hollow: ed.hollow, thickness: ed.thickness, caps: ed.caps, ...(this.region && (ed.tool === 'line' || ed.tool === 'wall') ? { from: this.a, to: this.b } : {}) } }
  private clipCells(at: V3) { const out: [number, number, number, number][] = [], c = this.clip!; if (c.data.length > 400_000) return out; let i = 0; for (let y = 0; y < c.size[1]; y++) for (let z = 0; z < c.size[2]; z++) for (let x = 0; x < c.size[0]; x++, i++) if (c.data[i] !== SKIP) out.push([at[0] + x, at[1] + y, at[2] + z, c.data[i]]); return out }

  // ------------------------------------------------------------ doing things
  private symmetry(): Symmetry { return { x: ed.symX, z: ed.symZ, rot: ed.symRot, sx: ed.sym[0], sz: ed.sym[1] } }
  private painter(sym = true) { return new Painter(this.w, sym ? ed.mask : 'all', sym ? this.symmetry() : { x: false, z: false, rot: false, sx: 0, sz: 0 }) }
  private guard(n: number, go: () => void) { if (n > LIMIT) return toast(`That is ${(n / 1e6).toFixed(1)} million blocks. The limit is 2 million.`); if (n > 250_000) ed.confirm = { n, go }; else go() }
  private each(r: Region, f: (x: number, y: number, z: number) => void) { for (let y = r.min[1]; y <= r.max[1]; y++) for (let z = r.min[2]; z <= r.max[2]; z++) for (let x = r.min[0]; x <= r.max[0]; x++) f(x, y, z) }
  private finish() {
    const r = this.region ?? this.drawn()
    if (ed.tool === 'select') { ed.region = r; this.cancel(); sound.ui('click'); return }
    this.region = r
    if (ed.adjust && !['line', 'wall'].includes(ed.tool)) { ed.phase = 'pending'; return }
    this.commitShape()
  }
  commitShape() {
    const r = this.region; if (!r) return
    const o = this.opts(), tool = ed.tool as ShapeKind
    this.guard(volumeOf(r), () => { const p = this.painter(), m = this.mix(); shapeCells(tool, r, o, (x, y, z) => p.put(x, y, z, m(x, y, z))); this.apply(p, tool) })
    this.cancel()
  }
  private apply(p: Painter, label: string, meta: [number, Meta | null][] = []) { const b = p.done(), n = batchSize(b); if (this.g.commit(b, label, meta)) { sound.block(defOf(stateForItem(ed.mix[0].id)).sound, 'place'); if (n > 1) toast(`${n.toLocaleString()} blocks changed`) } }
  private dab() {
    const s = this.stroke!; s.t = performance.now()
    if (!this.at) return
    const k = this.at.join(); if (k === s.last && ed.tool !== 'raise' && ed.tool !== 'lower' && ed.tool !== 'smooth') return
    if (k === s.last && performance.now() % 3 > 1.5) return
    s.last = k; this.seed++
    const p = this.painter(); brush(ed.tool as Brush, this.w, p, this.at, ed.size, ed.cube, ed.strength / 100, this.mix(), this.seed)
    const b = p.done(); if (!b.size) return
    const before = this.w.capture(b)
    if (!this.g.session.edit(b)) { this.painting = false; return }
    for (const [ci, c] of before) c.idx.forEach((i, j) => { const q = ci * 32768 + i; if (!s.before.has(q)) s.before.set(q, c.val[j]); s.after.set(q, b.get(ci)!.val[j]) })
  }
  private endStroke() {
    this.painting = false
    const s = this.stroke; this.stroke = null
    if (!s?.after.size) return
    const pack = (m: Map<number, number>) => { const by = new Map<number, [number, number][]>(); for (const [k, v] of m) { const c = Math.floor(k / 32768); if (!by.has(c)) by.set(c, []); by.get(c)!.push([k % 32768, v]) } return new Map([...by].map(([c, l]) => { l.sort((a, b) => a[0] - b[0]); return [c, { idx: Uint16Array.from(l, (e) => e[0]), val: Uint16Array.from(l, (e) => e[1]) }] as const })) }
    this.g.history.push(pack(s.before), pack(s.after), [], [], ed.tool + ' brush'); ed.undo = this.g.history.past.length; ed.redo = 0
  }
  private floodFill() { const h = this.hit; if (!h) return; const c = flood(this.w, [h.x, h.y, h.z]); if (c.length >= 100_000) toast('Stopped at 100,000 blocks'); const p = this.painter(), m = this.mix(); for (const q of c) p.put(...q, m(...q)); this.apply(p, 'fill connected') }

  // Selection actions -----------------------------------------------------
  private sel(): Region | null { if (!ed.region) { toast('Select an area first'); return null } return plain(ed.region) }
  private take(r: Region) { if (volumeOf(r) > LIMIT) { toast('That area is too large'); return null } return copyRegion(this.w, this.g.session.meta, r) }
  fill(id?: string) { const r = this.sel(); if (!r) return; if (id) { if (!itemInfo(id) || id.startsWith('tool:')) return toast(`No block called ${id}`) } this.guard(volumeOf(r), () => { const p = this.painter(), m = id ? () => stateForItem(id) : this.mix(); this.each(r, (x, y, z) => p.put(x, y, z, m(x, y, z))); this.apply(p, 'fill') }) }
  replace(from?: string, to?: string) {
    const r = this.sel(); if (!r) return
    if (from && !itemInfo(from) || to && !itemInfo(to)) return toast('No such block')
    const f = from ? stateForItem(from) : this.hit?.state ?? 0
    this.guard(volumeOf(r), () => { const p = this.painter(), m = to ? () => stateForItem(to) : this.mix(); this.each(r, (x, y, z) => { if (sameBlock(this.w.get(x, y, z), f)) p.put(x, y, z, m(x, y, z)) }); this.apply(p, 'replace') })
  }
  /** Which materials the selection contains, most common first. */
  contents() { const r = ed.region, m = new Map<string, number>(); if (!r || volumeOf(r) > 600_000) return []; this.each(r, (x, y, z) => { const s = this.w.get(x, y, z); if (s) { const k = itemForState(s); m.set(k, (m.get(k) ?? 0) + 1) } }); return [...m].sort((a, b) => b[1] - a[1]).slice(0, 12) }
  remove() { const r = this.sel(); if (!r) return; this.guard(volumeOf(r), () => { const p = this.painter(false); this.each(r, (x, y, z) => p.put(x, y, z, AIR)); this.apply(p, 'delete') }) }
  hollow() { const r = this.sel(); if (!r) return; const p = this.painter(false), full = (x: number, y: number, z: number) => this.w.get(x, y, z) !== AIR; this.each(r, (x, y, z) => { if (full(x, y, z) && DIR6.every(([a, b, c]) => full(x + a, y + b, z + c))) p.put(x, y, z, AIR) }); this.apply(p, 'hollow') }
  walls() { const r = this.sel(); if (!r) return; const p = this.painter(), m = this.mix(); this.each(r, (x, y, z) => { if (x === r.min[0] || x === r.max[0] || z === r.min[2] || z === r.max[2]) p.put(x, y, z, m(x, y, z)) }); this.apply(p, 'walls') }
  copy() { const r = this.sel(); if (!r) return; const c = this.take(r), t = c && trimClip(c); if (!t) return toast('There is nothing in that area'); this.clip = t; ed.clip = true; toast('Copied. Ctrl+V to paste.') }
  cut() { this.copy(); if (this.clip && ed.region) this.remove() }
  stack(n: number, dir: V3) { const r = this.sel(); if (!r) return; const c = this.take(r); if (!c) return; const s = sizeOf(r); this.guard(volumeOf(r) * n, () => { const p = this.painter(false); let m: [number, Meta][] = []; for (let i = 1; i <= n; i++) m = m.concat(pasteClip(p, c, r.min.map((v, k) => v + dir[k] * s[k] * i) as V3)); this.apply(p, 'stack', m) }) }
  stackForward(n: number) { this.stack(n, this.camAxis(0)) }
  stackUp(n: number) { this.stack(n, [0, 1, 0]) }
  private transform(f: (c: Clip) => Clip, name: string) {
    if (ed.tool === 'stamp' && this.clip) { this.clip = f(this.clip); this.dirty = true; sound.ui('click'); return }
    const r = this.sel(); if (!r) return
    const c = this.take(r); if (!c) return
    const t = f(c), at = r.min.map((v, i) => v + Math.floor((c.size[i] - t.size[i]) / 2)) as V3, p = this.painter(false)
    this.each(r, (x, y, z) => p.put(x, y, z, AIR)); const m = pasteClip(p, t, at); this.apply(p, name, m); ed.region = { min: at, max: at.map((v, i) => v + t.size[i] - 1) as V3 }
  }
  rotate() { this.transform(rotateClip, 'rotate') }
  mirror(axis?: 0 | 1 | 2) { this.transform((c) => mirrorClip(c, axis ?? (this.camAxis(1)[0] ? 0 : 2)), 'mirror') }
  private stampRegion(n: V3): Region { const s = this.clip!.size, d = DIR6[this.hit!.dir], min = n.map((v, i) => (d[i] > 0 ? v : d[i] < 0 ? v - s[i] + 1 : v - Math.floor(s[i] / 2))) as V3; return { min, max: min.map((v, i) => v + s[i] - 1) as V3 } }
  private stamp() { const p = this.painter(), m = pasteClip(p, this.clip!, this.stampRegion(this.at!).min); this.apply(p, 'paste', m) }
  setClip(c: Clip) { this.clip = c; ed.clip = true; if (!ed.on) this.toggle(); if (ed.on) { ed.tool = 'stamp'; ed.phase = 'stamp'; this.dirty = true } }
  centerSymmetry() { const c = this.at ?? [Math.floor(this.g.body.x), 0, Math.floor(this.g.body.z)]; ed.sym = ed.region ? [ed.region.min[0] + ed.region.max[0], ed.region.min[2] + ed.region.max[2]] : [c[0] * 2, c[2] * 2]; toast('Symmetry centre moved') }
  dispose() { ed.on = false; ed.region = null; ed.phase = 'idle'; ed.confirm = null; ed.undo = ed.redo = 0; ed.clip = false }
}
/** Plain copy of a reactive object. */
function plain(r: Region): Region { return { min: [...r.min] as V3, max: [...r.max] as V3 } }
