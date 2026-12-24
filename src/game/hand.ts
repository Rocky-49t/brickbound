import * as THREE from 'three'
import type { Avatar } from '../content/avatar'
import { defOf } from '../content/blocks'
import { Figure } from '../engine/render/figure'
import type { Renderer } from '../engine/render/renderer'
import { freeMesh, itemMesh } from './fx'
import { hasArt, itemInfo } from './items'
import { UNIT, type GunLook } from '../weapons/gunlook'

const V = new THREE.Vector3(), ACROSS = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.18, 0.42, 1.74)), ACROSS_AT = new THREE.Vector3(0.13, -0.2, -0.8)
/** Thin blocks are held larger, or there would be nothing to see. */
export const SLIM: Record<string, number> = { torch: 2.1, candle: 1.7, smalllamp: 1.7, button: 2, lever: 1.8, pot: 1.35, chain: 1.6, rocks: 1.4 }
/** Guns are held this much larger than they are. */
const BIG = 1.12
export type Use = '' | 'eat' | 'bow' | 'guard' | 'spy'
const HANDLE = new Set(['pick', 'axe', 'shovel', 'hoe', 'sword', 'rod', 'bow'])

/** What the player sees of themselves in first person: an arm, or the thing it holds. */
export class Hand {
  group = new THREE.Group()
  private mat: THREE.RawShaderMaterial
  private item: THREE.RawShaderMaterial
  private right = new THREE.Group(); private left = new THREE.Group()
  private base = new THREE.Group(); private sleeve: Figure
  private obj: [THREE.Object3D | null, THREE.Object3D | null] = [null, null]
  private ids = ['-', '-']
  private raise = [1, 1]
  private swingT = 1
  private useT = 0
  private block = 0
  constructor(private r: Renderer, avatar: Avatar) {
    this.mat = r.modelMaterial(true); this.item = r.itemMaterial(true)
    r.camera.add(this.group); this.group.add(this.right, this.left); this.group.renderOrder = 25
    this.sleeve = new Figure(this.mat, avatar)
    const arm = this.sleeve.limbs().arm; arm.position.set(0, 0, 0); arm.rotation.set(0, 0, 0)
    this.base.add(arm); this.right.add(this.base)
    // The forearm comes in from the lower right, knuckles towards the middle of the view.
    this.base.position.set(0.8, -0.8, -0.6); this.base.rotation.set(1.92, 0.32, 0.28, 'YXZ'); this.base.scale.set(0.5, 0.52, 0.5)
  }
  dress(a: Avatar) { this.sleeve.dress(a) }
  /** Builds what is held anew, after the texture pack changed. */
  redo() { this.ids = ['-', '-'] }
  swing() { if (this.swingT > 0.35) this.swingT = 0 }
  get swinging() { return this.swingT < 1 }
  /** `cool` is how ready the next blow is, 0–1. */
  update(dt: number, o: { ids: [string, string]; bob: number; amp: number; light: [number, number]; use: Use; pull: number; cool: number; show: boolean; shrunk?: number; gun?: { up: number; kick: number; load: number; run: boolean; scoped: boolean } }) {
    this.group.visible = o.show
    this.swingT = Math.min(1, this.swingT + dt * 3.9)
    this.useT += ((o.use ? 1 : 0) - this.useT) * Math.min(1, dt * 12)
    for (const h of [0, 1] as const) {
      const id = o.ids[h]
      if (id !== this.ids[h]) {
        freeMesh(this.obj[h]); this.ids[h] = id; this.raise[h] = 0
        const m = (this.obj[h] = itemMesh(id, this.item, this.mat, 128)), g = h ? this.left : this.right
        if (!h) this.base.visible = !m
        if (m) { this.pose(m, id, h === 1); m.userData.p = m.position.clone(); m.userData.q = m.quaternion.clone(); g.add(m) }
      }
      this.raise[h] = Math.min(1, this.raise[h] + dt * 6)
    }
    for (const m of this.obj) if (m?.userData.z) { const to = m.userData.z * (o.shrunk ?? 1), k = m.scale.x + (to - m.scale.x) * Math.min(1, dt * 14); m.scale.setScalar(k) }
    const q = Math.sin(this.swingT * Math.PI), sw = Math.sin(Math.sqrt(this.swingT) * Math.PI), a = o.amp, bx = Math.sin(o.bob * 0.74) * 0.022 * a, by = -Math.abs(Math.cos(o.bob * 0.74)) * 0.024 * a, t = performance.now() / 1000
    const low = (1 - this.raise[0]) * 0.5 + (1 - o.cool) * 0.16
    this.right.position.set(-sw * 0.3 + bx, by + sw * 0.1 - low + Math.sin(t * 1.4) * 0.004, -q * 0.24); this.right.rotation.set(-sw * 0.55, sw * 0.26, -sw * 0.08)
    this.left.position.set(bx, by - (1 - this.raise[1]) * 0.5, 0); this.left.rotation.set(0, 0, 0)
    const k = this.useT
    if (o.use === 'eat' || o.use === 'spy') { const chew = o.use === 'eat' ? Math.abs(Math.sin(t * 13)) * 0.045 : 0; this.right.position.lerp(new THREE.Vector3(-0.42, 0.02 + chew, 0.12), k); this.right.rotation.set(-0.15 * k, 0.5 * k, 0.12 * k) }
    else if (o.use === 'bow') { this.right.position.lerp(new THREE.Vector3(-0.34, 0.1, 0.02 + o.pull * 0.05), k); this.right.position.x += o.pull >= 1 ? Math.sin(t * 55) * 0.004 : 0; this.right.rotation.set(0.02 * k, 0.3 * k, -0.7 * k) }
    else if (o.use === 'guard' && itemInfo(o.ids[0])?.kind === 'sword' && itemInfo(o.ids[1])?.kind !== 'shield') { this.right.position.lerp(V.set(0, 0, 0), k); this.right.rotation.set(0, 0, 0) }
    else if (o.use === 'guard') { const g = itemInfo(o.ids[0])?.kind === 'shield' ? this.right : this.left; g.position.lerp(new THREE.Vector3(g === this.right ? -0.3 : 0.3, 0.2, 0.05), k); g.rotation.set(0, (g === this.right ? -0.35 : 0.35) * k, 0) }
    if (this.obj[0]?.userData.gun && o.gun) this.shoulder(dt, this.obj[0], o.gun, bx, by, low, t, a)
    const m = this.obj[0]
    if (m && itemInfo(o.ids[0])?.kind === 'sword') { // the blade goes across the view
      this.block += ((o.use === 'guard' && itemInfo(o.ids[1])?.kind !== 'shield' ? 1 : 0) - this.block) * Math.min(1, dt * 18)
      m.quaternion.slerpQuaternions(m.userData.q, ACROSS, this.block); m.position.lerpVectors(m.userData.p, ACROSS_AT, this.block)
    }
    ;(this.mat.uniforms.uLight.value as THREE.Vector2).set(...o.light); (this.item.uniforms.uHeldLight.value as THREE.Vector2).set(...o.light)
  }
  private run = 0; private tuck = 0
  /** A gun: low at the right, or up at the eye so that one looks along its sight. */
  private shoulder(dt: number, m: THREE.Object3D, g: NonNullable<Parameters<Hand['update']>[1]['gun']>, bx: number, by: number, low: number, t: number, amp: number) {
    const l = m.userData.gun as GunLook, k = g.up * g.up * (3 - 2 * g.up), hip = 1 - k, u = UNIT * BIG, load = g.load < 0 ? 0 : Math.sin(Math.min(1, g.load * 1.02) * Math.PI) ** 0.6
    this.run += ((g.run && k < 0.1 && g.load < 0 && g.kick < 0.05 ? 1 : 0) - this.run) * Math.min(1, dt * 9); this.tuck += ((g.load < 0 ? 0 : load) - this.tuck) * Math.min(1, dt * 14)
    const r = this.run, q = this.tuck, breath = Math.sin(t * 1.5) * 0.0016 * (1 + hip)
    this.right.position.set(bx * (0.25 + hip * 0.75), by * (0.2 + hip * 0.8) - low * 0.8, 0); this.right.rotation.set(0, 0, 0)
    m.scale.setScalar(BIG)
    m.position.set(0.235 * hip - 0.05 * r - 0.03 * q, (-0.2 * hip) - l.sight * u * k + breath - 0.05 * r - 0.1 * q - g.kick * 0.012 * hip, -0.42 * hip - (0.13 + l.eye * u) * k + g.kick * (0.035 + 0.03 * hip) + 0.05 * q)
    m.rotation.set(0.02 * hip + g.kick * (0.028 + 0.05 * hip) + 0.32 * q - 0.12 * r + Math.sin(t * 1.1) * 0.002, (0.055 + 0.62 * r) * hip + 0.18 * q, -0.55 * q + 0.1 * r + bx * 0.4 * amp * hip, 'YXZ'); m.visible = !g.scoped
  }
  /** Where the barrel in hand ends, in the world. */
  muzzle(): [number, number, number] | null { const m = this.obj[0], l = m?.userData.gun as GunLook | undefined; if (!m || !l || !this.group.visible) return null; m.updateWorldMatrix(true, false); const v = V.set(0, l.muzzle[0] * UNIT, l.muzzle[1] * UNIT).applyMatrix4(m.matrixWorld); return [v.x, v.y, v.z] }
  private pose(m: THREE.Object3D, id: string, left: boolean) {
    const i = itemInfo(id)!, s = left ? -1 : 1
    if (m.userData.gun) { m.scale.setScalar(BIG); m.position.set(0.3 * s, -0.26, -0.5); m.rotation.set(0.1, 0.1 * s, 0); return }
    if (i.tool) { m.scale.setScalar(0.5); m.position.set(0.5 * s, -0.42, -0.86); m.rotation.set(-0.35, 0.3 * s, -0.12 * s) }
    else if (i.kind === 'shield') { m.scale.setScalar(0.5); m.position.set(0.66 * s, -0.5, -0.88); m.rotation.set(0.05, -0.25 * s, 0) }
    else if (i.kind && HANDLE.has(i.kind)) { m.scale.setScalar(0.6); m.position.set(0.72 * s, -0.36, -1.02); m.rotation.set(0.12, (left ? 0.55 : -1.15), 0.42, 'YXZ') }
    else if (hasArt(id)) { m.scale.setScalar(0.4); m.position.set(0.52 * s, -0.36, -0.85); m.rotation.set(0, left ? 0.5 : -0.5, 0.05) }
    else { const big = SLIM[defOf(i.state).shape] ?? 1; m.scale.setScalar(m.userData.z = m.userData.flat ? 0.42 : 0.19 * big); m.position.set((big > 1 ? 0.62 : 0.72) * s, big > 1 ? -0.36 : left ? -0.42 : -0.5, -0.95); m.rotation.set(0, m.userData.flat ? -0.5 : 0.72 * s, 0) }
  }
  dispose() { this.sleeve.dispose(); freeMesh(this.obj[0]); freeMesh(this.obj[1]) }
}
