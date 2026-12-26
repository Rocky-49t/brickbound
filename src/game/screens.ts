import * as THREE from 'three'
import { DIR6, ROT_DIR, variantOf } from '../content/blocks'
import type { Renderer } from '../engine/render/renderer'
import * as S from '../engine/render/shaders'
import { keyPos, posKey } from '../engine/world'
import type { Drive } from '../motion/drive'
import { about, clamp, cross, dot, len, qmul, spin, sub, type Quat, type V3 } from '../motion/math'
import type { Rig } from '../motion/rigs'
import type { Cfg } from '../net/codec'
import { Scopes, type Scan } from '../works/scopes'
import type { Game } from './game'
import { drawMarks } from '../ui/play/marks'

/** What a screen can show. */
export type Look = 'map' | 'radar' | 'sonar' | 'cam' | 'gauge' | 'text'
export const TINTS: Record<string, string> = { green: '#62f59a', amber: '#ffbf4a', blue: '#6fc4ff', red: '#ff6a5c', white: '#eef2f6' }
const PX = 96, FAR = 40, MOST = 14
/** Screens side by side that make up one large one. */
interface Panel { id: string; cells: number[]; r: Rig | null; w: number; h: number; mid: V3; f: V3; q: Quat; d: number; mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.RawShaderMaterial>; c: HTMLCanvasElement; g: CanvasRenderingContext2D; tex: THREE.CanvasTexture; rt: THREE.WebGLRenderTarget | null; t: number; cam: number; shot: number; past: number[]; pastT: number; seen: number }
const card = new THREE.PlaneGeometry(1, 1)
const PICTURE_FS = /* glsl */ `
${S.COMMON}
${S.SKYFN}
uniform sampler2D uMap; uniform float uLit, uFlip; in vec2 vUv; in vec3 vWorld; out vec4 o;
void main() {
  vec3 c = texture(uMap, vec2(vUv.x, mix(vUv.y, 1.0 - vUv.y, uFlip))).rgb; c = mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
  float line = 0.93 + 0.07 * sin(vUv.y * uLit * 6.2832);
  o = vec4(applyFog(c * line * 1.12 / (0.74 + uNight * 0.45) + vec3(0.004, 0.006, 0.008), vWorld, 1.0), 1.0);
}`
const PICTURE_VS = /* glsl */ `
${S.COMMON}
uniform mat4 modelMatrix, viewMatrix, projectionMatrix; in vec3 position; in vec2 uv; out vec2 vUv; out vec3 vWorld;
void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`

/** Screens: they show the map, what radars and sonars find, pictures from cameras, or instruments. */
export class Screens {
  private group = new THREE.Group(); private list = new Map<string, Panel>(); private t = 0; private origin: V3 = [0, 0, 0]; private clock = 0
  constructor(private g: Game, private r: Renderer) { r.models.add(this.group) }
  private get s() { return this.g.session }

  // ------------------------------------------------------------ which screens belong together
  /** All screens that make up one picture with this one, from the lower left to the upper right. */
  joined(k: number): { cells: number[]; w: number; h: number } {
    const w = this.s.world, p = keyPos(k), s = w.get(...p), f = DIR6[ROT_DIR[variantOf(s) & 3]] as V3, right = cross([0, 1, 0], f), at = (u: number, v: number): V3 => [p[0] + right[0] * u, p[1] + v, p[2] + right[2] * u], is = (u: number, v: number) => w.get(...at(u, v)) === s
    const all = new Map<string, [number, number]>([['0,0', [0, 0]]]), todo: [number, number][] = [[0, 0]]
    while (todo.length && all.size < 200) { const [u, v] = todo.pop()!; for (const [a, b] of [[u + 1, v], [u - 1, v], [u, v + 1], [u, v - 1]] as [number, number][]) if (Math.abs(a) < 13 && Math.abs(b) < 9 && !all.has(a + ',' + b) && is(a, b)) { all.set(a + ',' + b, [a, b]); todo.push([a, b]) } }
    // Largest full rectangles first, always the same ones whichever screen is asked.
    const left = new Map(all)
    while (left.size) {
      const l = [...left.values()].sort((a, b) => a[1] - b[1] || a[0] - b[0]); let best = { u: l[0][0], v: l[0][1], W: 1, H: 1 }
      for (const [u, v] of l.slice(0, 40)) { let W = 1; while (W < 12 && left.has(u + W + ',' + v)) W++; let H = 1; for (; W; W--) { let h = 1; while (h < 8 && Array.from({ length: W }, (_, i) => left.has(u + i + ',' + (v + h))).every(Boolean)) h++; H = h; if (W * H > best.W * best.H) best = { u, v, W, H } } }
      const cells: number[] = []; let mine = false; for (let b = 0; b < best.H; b++) for (let a = 0; a < best.W; a++) { const q = [best.u + a, best.v + b] as const; if (!q[0] && !q[1]) mine = true; cells.push(posKey(...at(q[0], q[1]))); left.delete(q.join()) }
      if (mine) return { cells, w: best.W, h: best.H }
    }
    return { cells: [k], w: 1, h: 1 }
  }
  private look() {
    const g = this.g, F = this.s.works.finds, e = g.r.camera.position, found: { k: number; d: number }[] = [], done = new Set<number>()
    for (const k of F.of('screen')) { const p = keyPos(k), q = this.s.rigs.real(p[0] + 0.5, p[1] + 0.5, p[2] + 0.5), d = Math.hypot(q[0] - e.x, q[1] - e.y, q[2] - e.z); if (d < FAR) found.push({ k, d }) }
    found.sort((a, b) => a.d - b.d); const keep = new Set<string>()
    for (const { k, d } of found) {
      if (done.has(k)) continue; if (keep.size >= MOST) break
      const j = this.joined(k); for (const q of j.cells) done.add(q); const id = j.cells[0] + ':' + j.w + 'x' + j.h; keep.add(id)
      const old = this.list.get(id); if (old) { old.d = d; const p = keyPos(k); old.r = this.s.rigs.at(p[0], p[2]) ?? null; continue }
      const p = keyPos(j.cells[0]), last = keyPos(j.cells[j.cells.length - 1]), f = DIR6[ROT_DIR[variantOf(this.s.world.get(...p)) & 3]] as V3, mid: V3 = [(p[0] + last[0]) / 2 + 0.5 - f[0] * 0.306, (p[1] + last[1]) / 2 + 0.5, (p[2] + last[2]) / 2 + 0.5 - f[2] * 0.306]
      const c = document.createElement('canvas'), k0 = Math.min(1, 640 / (Math.max(j.w, j.h) * PX)); c.width = Math.round(j.w * PX * k0); c.height = Math.round(j.h * PX * k0)
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.NoColorSpace; tex.flipY = false; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false
      const mesh = new THREE.Mesh(card, this.r.raw(PICTURE_VS, PICTURE_FS, {}, { uMap: { value: tex }, uLit: { value: j.h * 24 }, uFlip: { value: 1 } })); mesh.scale.set(j.w - 0.13, j.h - 0.13, 1); mesh.userData.noShadow = true; this.group.add(mesh)
      this.list.set(id, { id, ...j, r: this.s.rigs.at(p[0], p[2]) ?? null, mid, f, q: about([0, 1, 0], Math.atan2(f[0], f[2])), d, mesh, c, g: c.getContext('2d')!, tex, rt: null, t: 0, cam: 0, shot: 0, past: [], pastT: 0, seen: 0 })
    }
    for (const [id, p] of this.list) if (!keep.has(id)) { this.drop(p); this.list.delete(id) }
  }
  /** A drawing begins at the top, a picture from a camera at the bottom. */
  private shows(p: Panel, camera: boolean) { const u = p.mesh.material.uniforms; u.uMap.value = camera ? p.rt!.texture : p.tex; u.uFlip.value = camera ? 0 : 1 }
  private drop(p: Panel) { p.mesh.removeFromParent(); p.mesh.material.dispose(); p.tex.dispose(); p.rt?.dispose() }

  // ------------------------------------------------------------ what they show
  /** The settings that count for a picture: those of the first screen that has any. */
  cfg(cells: number[]): Cfg { for (const k of cells) { const c = this.s.meta.get(k)?.cfg; if (c && Object.keys(c).some((q) => q !== 'ports')) return c } return {} }
  /** The strongest signal at any of them. */
  private signal(cells: number[]) { let v: number | undefined; for (const k of cells) { const x = this.s.works.val(k); if (x !== undefined && (v === undefined || Math.abs(x) > Math.abs(v))) v = x } return v }
  /** Machines of a kind that a screen shows: those linked to it, or else the nearest aboard or close by. */
  sources(key: 'radar' | 'sonar' | 'camera', cells: number[]): number[] {
    const S = this.s, set = new Set(cells), p = keyPos(cells[0]), r = S.rigs.at(p[0], p[2]), root = r ? S.rigs.root(r) : null, linked: number[] = [], near: [number, number][] = []
    for (const k of S.works.finds.of(key)) {
      if (S.meta.get(k)?.links?.some((q) => set.has(q))) { linked.push(k); continue }
      const q = keyPos(k), o = S.rigs.at(q[0], q[2]), on = o ? S.rigs.root(o) : null; if (on !== root) continue; const d = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); if (root || d < 32) near.push([d, k])
    }
    return linked.length ? linked.sort((a, b) => a - b) : near.length ? [near.sort((a, b) => a[0] - b[0])[0][1]] : []
  }
  /** What a picture shows when nobody chose. */
  mode(cells: number[], c = this.cfg(cells)): Look {
    if (c.look) return c.look as Look; const set = new Set(cells), S = this.s
    for (const [key, m] of [['camera', 'cam'], ['radar', 'radar'], ['sonar', 'sonar']] as const) for (const k of S.works.finds.of(key)) if (S.meta.get(k)?.links?.some((q) => set.has(q))) return m
    return this.signal(cells) !== undefined ? 'gauge' : 'map'
  }

  update(dt: number) {
    this.clock += dt; if ((this.t -= dt) <= 0) { this.t = 0.4; this.look() }
    if (!this.list.size) return
    const g = this.g, cam = g.r.camera, e: V3 = [cam.position.x, cam.position.y, cam.position.z], look = cam.getWorldDirection(W), o = this.origin, low = g.settings.preset === 'low', wants: Panel[] = []
    if (Math.hypot(e[0] - o[0], e[2] - o[2]) > 64) { o[0] = Math.round(e[0]); o[2] = Math.round(e[2]); this.group.position.set(...o) }
    for (const p of this.list.values()) {
      if (p.r && this.s.rigs.get(p.r.id) !== p.r) { p.mesh.visible = false; continue }
      const at = p.r ? p.r.real(...p.mid) : p.mid, O: Quat = p.r ? qmul(p.r.O, p.q) : p.q, n = p.r ? spin(p.r.O, p.f) : p.f, d = sub(e, at), far = len(d), front = dot(d, n) > 0.02; p.d = far
      p.mesh.position.set(at[0] - o[0], at[1] - o[1], at[2] - o[2]); p.mesh.quaternion.set(...O); const big = Math.max(p.w, p.h)
      const shown = front && (dot(d, [look.x, look.y, look.z]) < big * 0.7); p.mesh.visible = front && (!p.r || !!g.r.bodies.views.get(p.r.id)?.group.visible)
      if (!shown || !p.mesh.visible) continue
      const c = this.cfg(p.cells), m = this.mode(p.cells, c)
      if (m === 'cam') { p.t -= dt; wants.push(p); continue }
      this.shows(p, false)
      if ((p.t -= dt) > 0) continue
      p.t = far > 14 ? 0.5 : m === 'radar' || m === 'sonar' ? (low ? 0.12 : 0.06) : m === 'map' ? (low ? 0.25 : 0.1) : 0.12
      this.draw(p, m, c); p.tex.needsUpdate = true
    }
    if (wants.length) this.pictures(wants, low)
  }

  // ------------------------------------------------------------ pictures from cameras
  /** One camera is live at a time: that of the nearest screen. The others give a new picture now and then. */
  private pictures(l: Panel[], low: boolean) {
    l.sort((a, b) => a.d - b.d); let one = false
    for (const [i, p] of l.entries()) {
      const c = this.cfg(p.cells), from = this.sources('camera', p.cells), v = this.signal(p.cells); if (!from.length) { if (p.t <= 0) { p.t = 0.5; this.shows(p, false); this.blank(p, 'No camera', 'Link one to this screen'); p.tex.needsUpdate = true } continue }
      // A signal chooses between several cameras; without one they take turns.
      const n = v !== undefined && Math.round(Math.abs(v)) >= 1 && Math.abs(v) <= from.length ? Math.round(Math.abs(v)) - 1 : Math.floor(this.clock / clamp(Number(c.each ?? 6), 1, 60)) % from.length, k = from[n], cut = p.cam !== k
      if (p.t > 0 && !cut) continue; if (one) continue; one = true
      p.cam = k; p.t = i || low ? (low ? 4 : 2.5) : 0.1; this.shoot(p, k)
    }
  }
  private shoot(p: Panel, k: number) {
    const g = this.g, h = Math.min(288, p.h * 110), w = Math.round(Math.min(512, (h * p.w) / p.h)); if (!p.rt || p.rt.width !== w) { p.rt?.dispose(); p.rt = new THREE.WebGLRenderTarget(w, Math.round((w * p.h) / p.w), { depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }) }
    const e = this.eye(k); if (!this.s.world.has(Math.floor(e.p[0]), Math.floor(e.p[2]))) { this.blank(p, 'No picture', 'It is too far away'); this.shows(p, false); p.tex.needsUpdate = true; return }
    const a = g.around(e.p); g.r.peek({ p: e.p, q: e.q, fov: clamp(70 / this.zoom(k), 8, 90), to: p.rt, far: g.settings.preset === 'low' ? 80 : 128, medium: a.medium, deep: a.deep, hide: [this.group, g.r.overlay] }, g.time)
    this.shows(p, true)
  }
  zoom(k: number) { return clamp(Number(this.s.meta.get(k)?.cfg?.zoom ?? 1), 1, 8) }
  /** Where a camera is and how it is turned. */
  eye(k: number): { p: V3; q: Quat; d: V3; r: Rig | null } {
    const e = Scopes.eye(this.s, k, 0.52), n = e.r ? (() => { const v = DIR6[variantOf(this.s.world.get(...keyPos(k))) & 7] as V3; return v })() : e.d
    // Level cameras keep the sky above; those that look straight up or down have the front of the vehicle above.
    const own = Math.abs(n[1]) > 0.5 ? qmul(about([0, 1, 0], this.ahead(e.r)), about([1, 0, 0], (n[1] * Math.PI) / 2)) : about([0, 1, 0], Math.atan2(-n[0], -n[2]))
    return { p: e.p, q: e.r ? qmul(e.r.O, own) : own, d: e.d, r: e.r }
  }
  private ahead(r: Rig | null) { const root = r && this.s.rigs.root(r), f = root && this.s.works.drives.get(root.id)?.fwd; return f ? Math.atan2(-f[0], -f[2]) : 0 }

  // ------------------------------------------------------------ drawings
  private font = ''
  private get face() { return (this.font ||= getComputedStyle(document.body).fontFamily) }
  private blank(p: Panel, a: string, b = '') { const { g, c } = p, W = c.width, H = c.height, u = Math.min(W, H) / 96; this.font = ''; g.fillStyle = '#0a0d11'; g.fillRect(0, 0, W, H); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#8b96a5'; this.fit(g, a, W * 0.86, 15 * u, 650); g.fillText(a, W / 2, H / 2 - (b ? 8 * u : 0)); if (b) { g.fillStyle = '#5d6673'; this.fit(g, b, W * 0.88, 9 * u, 500); g.fillText(b, W / 2, H / 2 + 10 * u) } }
  private fit(g: CanvasRenderingContext2D, t: string, w: number, px: number, bold = 600) { g.font = `${bold} ${px}px ${this.face}`; const l = g.measureText(t).width; if (l > w) g.font = `${bold} ${(px * w) / l}px ${this.face}` }
  private craft(p: Panel): { r: Rig; d: Drive } | null { const r = p.r && this.s.rigs.root(p.r), d = r && r.kind !== 'part' ? this.s.works.drives.get(r.id) : undefined; return r && d ? { r, d } : null }
  private draw(p: Panel, m: Look, c: Cfg) {
    const { g } = p, W = p.c.width, H = p.c.height; g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1
    if (m === 'map') this.map(p, W, H, c); else if (m === 'radar' || m === 'sonar') this.scope(p, W, H, c, m); else if (m === 'gauge') this.gauges(p, W, H, c); else this.text(p, W, H, c)
    g.restore()
  }
  private here(p: Panel): V3 { const v = this.craft(p); return v ? v.r.middle() : p.r ? p.r.real(...p.mid) : p.mid }
  /** How far the view is turned so that what lies ahead is up. */
  private turn(p: Panel, c: Cfg) { const v = this.craft(p); if (!v || c.north === true) return 0; const f = spin(v.r.O, v.d.fwd); return -Math.atan2(f[0], -f[2]) }
  private map(p: Panel, W: number, H: number, c: Cfg) {
    const g = p.g, at = this.here(p), far = clamp(Number(c.far ?? 120), 24, 600), z = Math.min(W, H) / 2 / far, a = this.turn(p, c), v = this.craft(p), u = Math.min(W, H) / 96
    g.fillStyle = '#20242f'; g.fillRect(0, 0, W, H); this.g.map.draw(g, W, H, at[0], at[2], z, a)
    const own = v ? -Math.atan2(spin(v.r.O, v.d.fwd)[0], -spin(v.r.O, v.d.fwd)[2]) : 0, to = v?.r.cfg.auto as { on?: boolean; route?: boolean; to?: number[][]; i?: number } | undefined
    if (to?.on && to.route && to.to?.length) { g.strokeStyle = '#ffd35a'; g.lineWidth = 1.6 * u; g.setLineDash([4 * u, 3 * u]); g.beginPath(); g.moveTo(W / 2, H / 2); for (const q of to.to.slice(to.i ?? 0)) { const [x, y] = this.spot(q[0] - at[0], q[1] - at[2], z, a, W, H); g.lineTo(x, y) } g.stroke(); g.setLineDash([]) }
    drawMarks(g, W, H, at[0], at[2], z, a, this.g.marks().filter((q) => !q.me && (!v || q.kind !== 'player' || Math.hypot(q.x - at[0], q.z - at[2]) > v.r.radius)), { clamp: true, k: u * 0.8 })
    const scan = this.scans('radar', p); if (scan) for (const b of scan.l) { const [x, y] = this.spot(b.p[0] - at[0], b.p[2] - at[2], z, a, W, H); if (x < 0 || y < 0 || x > W || y > H) continue; this.blip(g, x, y, b.kind, u * 0.9, '#ff5a4a', b.p[1] - at[1]) }
    if (v) { g.save(); g.translate(W / 2, H / 2); g.rotate(-own + a); g.fillStyle = '#fff'; g.strokeStyle = '#12141b'; g.lineWidth = 1.6 * u; g.beginPath(); g.moveTo(0, -7 * u); g.lineTo(5 * u, 6 * u); g.lineTo(0, 3 * u); g.lineTo(-5 * u, 6 * u); g.closePath(); g.stroke(); g.fill(); g.restore() }
    this.north(g, W, H, a, u)
  }
  private spot(dx: number, dz: number, z: number, a: number, W: number, H: number): [number, number] { const c = Math.cos(a), s = Math.sin(a); return [W / 2 + (dx * c - dz * s) * z, H / 2 + (dx * s + dz * c) * z] }
  private north(g: CanvasRenderingContext2D, W: number, H: number, a: number, u: number) { const R = Math.min(W, H) / 2 - 7 * u, x = W / 2 + Math.sin(a) * R, y = H / 2 - Math.cos(a) * R; g.font = `700 ${9 * u}px ${this.face}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 2.4 * u; g.strokeStyle = 'rgba(8,10,14,.85)'; g.strokeText('N', x, y); g.fillStyle = '#fff'; g.fillText('N', x, y) }
  private scans(key: 'radar' | 'sonar', p: Panel): Scan | null { for (const k of this.sources(key, p.cells)) { const s = this.s.works.scopes.live(k); if (s) return s } return null }
  /** Different shapes for what flies, drives, swims and is about to hit something. */
  private blip(g: CanvasRenderingContext2D, x: number, y: number, kind: number, u: number, color: string, up = 0) {
    g.fillStyle = color; g.beginPath(); const s = 4 * u
    if (kind === 0) { g.moveTo(x, y - s); g.lineTo(x + s, y + s * 0.8); g.lineTo(x - s, y + s * 0.8); g.closePath() } else if (kind === 1) g.rect(x - s * 0.75, y - s * 0.75, s * 1.5, s * 1.5); else if (kind === 2) g.ellipse(x, y, s * 1.1, s * 0.8, 0, 0, 7); else if (kind === 4) { const r = s * 1.7; g.save(); g.fillStyle = Math.floor(this.clock * 5) % 2 ? '#ffd23c' : '#ff4a3a'; g.arc(x, y, r, 0, 7); g.fill(); g.fillStyle = '#14161c'; for (let i = 0; i < 3; i++) { const a = (i * 2 * Math.PI) / 3 - Math.PI / 2; g.beginPath(); g.moveTo(x, y); g.arc(x, y, r * 0.85, a - 0.5, a + 0.5); g.closePath(); g.fill() } g.beginPath(); g.arc(x, y, r * 0.2, 0, 7); g.fill(); g.restore(); return } else { if (Math.floor(this.clock * 6) % 2) return; g.moveTo(x, y - s); g.lineTo(x + s * 0.7, y); g.lineTo(x, y + s); g.lineTo(x - s * 0.7, y); g.closePath() }
    g.fill(); if (kind === 0 && Math.abs(up) > 12) { g.font = `600 ${6.5 * u}px ${this.face}`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(`${up > 0 ? '+' : '−'}${Math.round(Math.abs(up))}`, x + s * 1.5, y) }
  }
  private scope(p: Panel, W: number, H: number, c: Cfg, m: 'radar' | 'sonar') {
    const g = p.g, scan = this.scans(m, p), src = this.sources(m, p.cells); if (!src.length) return this.blank(p, m === 'radar' ? 'No radar' : 'No sonar', 'Build one aboard, or link it')
    if (!scan) return this.blank(p, m === 'radar' ? 'Radar is off' : 'Sonar is off', 'It needs current')
    const tint = TINTS[String(c.tint ?? (m === 'radar' ? 'green' : 'blue'))] ?? TINTS.green, k = src[0], q = keyPos(k), at = this.s.rigs.real(q[0] + 0.5, q[1] + 0.5, q[2] + 0.5), far = Math.min(scan.range, clamp(Number(c.far ?? scan.range), 24, 600)), side = W > H * 1.45, R = Math.min(side ? H : W, H) / 2, u = R / 48, cx = side ? R : W / 2, cy = H / 2, rr = R - 5 * u, z = rr / far, a = this.turn(p, c)
    g.fillStyle = m === 'radar' ? '#06120c' : '#07101c'; g.fillRect(0, 0, W, H); g.strokeStyle = g.fillStyle = tint; g.lineWidth = Math.max(1, 0.7 * u)
    g.globalAlpha = 0.35; for (const n of [1 / 3, 2 / 3, 1]) { g.beginPath(); g.arc(cx, cy, rr * n, 0, 7); g.stroke() } g.globalAlpha = 0.18; g.beginPath(); g.moveTo(cx - rr, cy); g.lineTo(cx + rr, cy); g.moveTo(cx, cy - rr); g.lineTo(cx, cy + rr); g.stroke()
    const turn = m === 'radar' ? (this.clock * 2.4) % (Math.PI * 2) : 0
    if (m === 'radar') { const s = g.createConicGradient(turn - Math.PI / 2, cx, cy); s.addColorStop(0, tint + '00'); s.addColorStop(0.78, tint + '00'); s.addColorStop(1, tint + '66'); g.globalAlpha = 1; g.fillStyle = s; g.beginPath(); g.arc(cx, cy, rr, 0, 7); g.fill() }
    else { const n = ((performance.now() - scan.at) / 1000) % 1; g.globalAlpha = (1 - n) * (scan.ping ? 0.8 : 0.25); g.lineWidth = 1.5 * u; g.beginPath(); g.arc(cx, cy, rr * n, 0, 7); g.stroke() }
    // Blips light up as the beam passes and fade until it comes round again.
    const list = scan.l.map((b) => ({ b, d: Math.hypot(b.p[0] - at[0], b.p[1] - at[1], b.p[2] - at[2]) })).sort((x, y) => x.d - y.d)
    for (const { b } of list) { const C = Math.cos(a), S = Math.sin(a), dx = b.p[0] - at[0], dz = b.p[2] - at[2], X = (dx * C - dz * S) * z, Y = (dx * S + dz * C) * z, n = Math.hypot(X, Y); if (n > rr) continue; const w = m === 'radar' ? ((turn - Math.atan2(X, -Y)) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) : 0; g.globalAlpha = m === 'radar' ? 1 - (w / (Math.PI * 2)) * 0.7 : 0.35 + b.loud * 0.65; this.blip(g, cx + X, cy + Y, b.kind, u, b.kind > 2 ? TINTS.red : tint, m === 'radar' ? b.p[1] - at[1] : 0) }
    g.globalAlpha = 1; g.fillStyle = tint; g.beginPath(); g.arc(cx, cy, 1.8 * u, 0, 7); g.fill()
    g.save(); g.translate(cx - W / 2, 0); this.north(g, W, H, a, u * 0.9); g.restore(); g.fillStyle = tint; g.globalAlpha = 0.7; g.font = `600 ${6.5 * u}px ${this.face}`; g.textAlign = 'right'; g.textBaseline = 'alphabetic'; g.fillText(`${Math.round(far)}`, cx + rr, cy + rr + 2 * u); g.globalAlpha = 1
    if (side) this.found(g, list, W, H, cx + rr + 8 * u, tint, u)
  }
  /** A list beside a wide picture: what is near, and how far. */
  private found(g: CanvasRenderingContext2D, l: { b: Scan['l'][0]; d: number }[], W: number, H: number, x: number, tint: string, u: number) {
    g.textBaseline = 'middle'; g.fillStyle = tint; g.textAlign = 'left'; const px = Math.min(10 * u, (W - x) / 9); g.font = `650 ${px}px ${this.face}`; if (!l.length) { g.globalAlpha = 0.6; g.fillText('Nothing', x, H / 2); g.globalAlpha = 1; return }
    l.slice(0, 6).forEach(({ b, d }, i) => { const y = 11 * u + i * 15 * u; this.blip(g, x + 3 * u, y, b.kind, u * 0.8, b.kind > 2 ? TINTS.red : tint); g.font = `600 ${px}px ${this.face}`; g.textAlign = 'left'; g.fillStyle = tint; const r = b.id ? this.s.rigs.get(b.id) : null, room = W - x - 9 * u - px * 3; let t = b.kind === 4 ? 'NUCLEAR BOMB' : b.kind === 3 ? 'Incoming' : r?.name || 'Vehicle'; while (t.length > 2 && g.measureText(t).width > room) t = t.slice(0, -1); g.fillText(t, x + 9 * u, y); g.textAlign = 'right'; g.fillText(`${Math.round(d)}`, W - 4 * u, y) })
  }
  /** Instruments: those of the vehicle, or a chart of the signal. */
  private gauges(p: Panel, W: number, H: number, c: Cfg) {
    const g = p.g, tint = TINTS[String(c.tint ?? 'amber')] ?? TINTS.amber, v = this.craft(p), x = this.signal(p.cells), u = Math.min(W, H) / 96, name = String(c.label ?? '')
    g.fillStyle = '#0d1014'; g.fillRect(0, 0, W, H); g.textBaseline = 'middle'
    if (x !== undefined || !v) {
      const now = performance.now(), n = x ?? 0; if (now - p.pastT > 250) { p.pastT = now; p.past.push(n); if (p.past.length > 120) p.past.shift() }
      const top = 40 * u, low = H - 6 * u, neg = p.past.some((q) => q < -0.5), y = (q: number) => (neg ? (top + low) / 2 - (q / 100) * ((low - top) / 2) : low - (clamp(q, 0, 100) / 100) * (low - top))
      g.fillStyle = tint; g.textAlign = 'left'; this.fit(g, String(Math.round(n * 10) / 10), W * 0.6, 26 * u, 700); g.fillText(String(Math.round(n * 10) / 10), 7 * u, 21 * u); if (name) { g.textAlign = 'right'; g.globalAlpha = 0.75; this.fit(g, name, W * 0.5, 11 * u, 600); g.fillText(name, W - 6 * u, 13 * u); g.globalAlpha = 1 }
      g.strokeStyle = tint; g.globalAlpha = 0.2; g.lineWidth = Math.max(1, 0.7 * u); for (const q of neg ? [-100, 0, 100] : [0, 50, 100]) { g.beginPath(); g.moveTo(5 * u, y(q)); g.lineTo(W - 5 * u, y(q)); g.stroke() }
      g.globalAlpha = 1; g.lineWidth = 2 * u; g.lineJoin = 'round'; g.beginPath(); const w = (W - 10 * u) / 119; p.past.forEach((q, i) => { const X = W - 5 * u - (p.past.length - 1 - i) * w; if (i) g.lineTo(X, y(q)); else g.moveTo(X, y(q)) }); g.stroke(); return
    }
    const { r, d } = v, f = spin(r.O, d.fwd), head = ((Math.atan2(f[0], -f[2]) * 180) / Math.PI + 360) % 360, fuel = this.s.works.fuel(r), rows: [string, string, number | null][] = [['Speed', `${Math.round(len(r.v))}`, len(r.v) / 45]]
    if (d.tanks.length && d.afloat) rows.push(['Depth', `${Math.max(0, Math.round(d.deep))}`, clamp(d.deep / 40, 0, 1)], ['Ballast', `${Math.round(r.live.heat * 100)}%`, r.live.heat]); else if (d.kind === 'air' || d.kind === 'heli' || d.kind === 'ship') rows.push(['Height', `${Math.round(r.middle()[1])}`, clamp(r.middle()[1] / 250, 0, 1)], ['Climb', `${r.v[1] < -0.5 ? '−' : ''}${Math.abs(Math.round(r.v[1]))}`, null])
    rows.push(['Heading', `${Math.round(head) % 360}° ${['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(head / 45) % 8]}`, null]); if (fuel !== null) rows.push(['Fuel', `${Math.round(fuel)}%`, fuel / 100]); { const a = r.cfg.auto as { on?: boolean; route?: boolean; yaw?: number; i?: number; to?: unknown[] } | undefined; if (a?.on) rows.push(['Autopilot', a.route ? `${(a.i ?? 0) + 1} of ${a.to?.length ?? 0}` : `${a.yaw ?? 0}°`, null]) } if (r.live.wet > 0.5) rows.push(['Water aboard', `${Math.round(r.live.wet)}`, null])
    const cols = W > H * 1.6 ? 2 : 1, per = Math.ceil(rows.length / cols), h = Math.min(34 * u, (H - 6 * u) / per), w = W / cols
    rows.forEach(([a, b, q], i) => { const X = Math.floor(i / per) * w + 7 * u, y = 3 * u + (i % per) * h, R = X + w - 14 * u; g.textAlign = 'left'; g.fillStyle = '#95a0ad'; g.font = `550 ${Math.min(10 * u, h * 0.36)}px ${this.face}`; g.fillText(a, X, y + h * 0.42); g.textAlign = 'right'; g.fillStyle = a === 'Fuel' && q! < 0.15 ? TINTS.red : tint; g.font = `700 ${Math.min(17 * u, h * 0.58)}px ${this.face}`; g.fillText(b, R, y + h * 0.42); if (q !== null) { g.globalAlpha = 0.22; g.fillRect(X, y + h * 0.8, R - X, h * 0.1); g.globalAlpha = 1; g.fillRect(X, y + h * 0.8, (R - X) * clamp(q, 0, 1), h * 0.1) } })
  }
  /** Any words; # stands for the signal. */
  private text(p: Panel, W: number, H: number, c: Cfg) {
    const g = p.g, v = this.signal(p.cells), tint = TINTS[String(c.tint ?? 'white')] ?? TINTS.white, l = (String(c.text ?? '') || 'Write something').replaceAll('#', String(Math.round((v ?? 0) * 10) / 10)).split(/\s*[|\n]\s*/), px = Math.min((H * 0.86) / l.length / 1.15, 60 * (H / 96)); g.fillStyle = '#0a0c10'; g.fillRect(0, 0, W, H); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = tint
    l.forEach((t, i) => { this.fit(g, t, W * 0.9, px, 650); g.fillText(t, W / 2, H / 2 + (i - (l.length - 1) / 2) * px * 1.15) })
  }
  dispose() { for (const p of this.list.values()) this.drop(p); this.list.clear(); this.group.removeFromParent() }
}
const W = new THREE.Vector3()
