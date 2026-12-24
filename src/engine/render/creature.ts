import * as THREE from 'three'
import { M, MOB, type Limb, type MobDef } from '../../content/mobs'
import type { ABox } from '../../content/avatar'
import { boxGeometry, PX } from './figure'
import type { Renderer } from './renderer'

const BONES = 14
/** What each creature is covered with, for the realistic pack: 10 short hair, 11 fur, 12 wool, 13 feathers, 14 scales, 15 rock, 16 moss, 17 horn and bone, 18 rotten or slimy skin, 19 wood, 20 shell, 21 eyes, and the stuffs of `MAT`. */
const HIDE: Record<string, number> = { cow: 10, horse: 10, goat: 11, boar: 11, wolf: 11, bear: 11, rabbit: 11, sheep: 12, pig: 1, chicken: 13, duck: 13, fish: 14, villager: 2, golem: 15, rotter: 2, rattler: 17, fizzler: 18, skitter: 20, mirewight: 18, ashling: 15, hollow: 5, raft: 19 }
/** Colours that stand for something else than the rest of the creature. */
const PART_OF: Record<string, number> = {}
for (const [m, list] of [
  [21, '#ffffff #1a1b20 #17181c #16171b #101114 #0e0e10 #2a2523 #e9c55a #e8c55a #f0d060 #1c2016 #17131a #1d1226 #0c0b14 #1b2216 #2a1c1a'], [17, '#2b2320 #2c2523 #38302b #1c1715 #e9dfc4 #fbf4de #7a7068 #8d8278 #9d9186 #f1ead4 #fff8e6 #e9e2d2 #f0a62c #e9b22e #eaa030 #e58a2c #e7ddc4 #d8c9a8 #f0e6d2 #d8cdb8 #ece8f2 #efe6cf'],
  [1, '#e6a59c #d98d84 #e2b6a2 #8a5a50 #7a4f45 #e5c4ad #d6b096 #d98d8a #e6b0a8 #a0746a #8d4a4b ' + '#e5ac7c #c98a58 #f6c9a3 #a66a3e #d9a06f #b97a4c #f0bd92 #8a5533'], [5, '#8a4b2a #5f3019 #c5333a #5a3c26 #6b4a30 #33261d #cf3a33 #d8453c'], [4, '#c9ced6 #e3c25a #ffd95e #e9bd49'], [2, '#3f6f9a #5a3040 #31454a'],
  [16, '#5f8f3c #79ab4b #4d8f3a #6f8a3f #4f8f45'], [18, '#7d9a5e #5d7845 #c4574a #3c4a2c'], [19, '#7b4e29 #5a3a20'], [10, '#d8b79a #55504c #2c2523 #3a3432'],
] as [number, string][]) for (const c of list.split(' ')) PART_OF[c] = m
/** The same colour can mean different things on different creatures. */
const OWN: Record<string, Record<string, number>> = { sheep: { '#2c2523': 10 }, raft: { '#efe6cf': 2, '#e6dcc2': 2 }, ashling: { '#2c2523': 15 }, chicken: { '#ffffff': 13 }, rabbit: { '#ffffff': 11 }, hollow: { '#1b1a2a': 2, '#100f1a': 2 }, mirewight: { '#1b2216': 21 } }
const hideOf = (kind: string, c: string) => (c[0] === '!' ? 0 : OWN[kind]?.[c] ?? PART_OF[c] ?? HIDE[kind] ?? 0)
const cache = new Map<string, { g: THREE.BufferGeometry; limbs: Limb[] }>()
/** All parts of a creature in one mesh; each vertex knows which part it moves with. */
function geometry(d: MobDef, v: number, bare: boolean) {
  const k = `${d.key}/${v}/${+bare}`
  let e = cache.get(k)
  if (e) return e
  const limbs = d.parts(v, bare), gs = limbs.map((l) => boxGeometry(l.b.map((b) => ({ b: [...b.slice(0, 7), hideOf(d.key, b[6])] as unknown as ABox, c: ['#fff', '#fff'] as [string, string] })))), n = gs.reduce((a, g) => a + g.attributes.position.count, 0)
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), cell = new Float32Array(n * 4), part = new Float32Array(n)
  let o = 0
  gs.forEach((g, i) => { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); col.set(g.attributes.color.array, o * 3); cell.set(g.attributes.cell.array, o * 4); part.fill(i, o, (o += g.attributes.position.count)); g.dispose() })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('cell', new THREE.BufferAttribute(cell, 4)); g.setAttribute('part', new THREE.BufferAttribute(part, 1))
  g.userData.shared = true
  cache.set(k, (e = { g, limbs }))
  return e
}
export interface Look { speed: number; flags: number; head: number; pitch: number; v: number }

/** One animated creature, drawn in a single call. */
export class Creature {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.RawShaderMaterial>
  def: MobDef
  private root = new THREE.Object3D()
  private nodes: THREE.Object3D[] = []
  private by = new Map<string, THREE.Object3D>()
  private at: THREE.Vector3[] = []
  private bones = Array.from({ length: BONES }, () => new THREE.Matrix4())
  private key = ''
  private t = Math.random() * 20; private phase = Math.random() * 6; private move = 0; private calm = 0; private anger = 0; private nap = 0; private sit = 0
  private hops = 0; private oars = 0; private stroke = 0
  /** Measures for lying down, in pixels: where the belly is, how thick a leg is, how long the back is and how far the chin may sink. */
  private lie = { belly: 0, thick: 0, back: 0, head: 0 }
  flash = 0; swing = 1; dying = -1
  constructor(r: Renderer, public kind: string, v: number, bare = false) {
    this.def = MOB.get(kind)!
    const mat = r.modelMaterial(); mat.defines = { ...mat.defines, BONES }; mat.uniforms.uBones = { value: this.bones }; mat.uniforms.uGrain.value = kind === 'raft' ? 0.16 : 0.13
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat); this.mesh.frustumCulled = false; this.mesh.userData.depth = r.boneDepth(this.bones, BONES)
    this.shape(v, bare)
  }
  shape(v: number, bare: boolean) {
    const k = v + '/' + bare; if (k === this.key) return
    this.key = k
    const { g, limbs } = geometry(this.def, v % this.def.looks, bare)
    this.mesh.geometry = g; this.nodes = []; this.at = []; this.by.clear(); this.root.clear()
    for (const l of limbs) { const o = new THREE.Object3D(); o.position.set(l.at[0] * PX, l.at[1] * PX, l.at[2] * PX); (l.p ? this.by.get(l.p)! : this.root).add(o); this.nodes.push(o); this.at.push(o.position.clone()); this.by.set(l.n, o) }
    const B = limbs.find((l) => l.n === 'body')!.b[0] as unknown as number[], leg = limbs.find((l) => l.n === 'leg0')?.b[0] as unknown as number[] | undefined, H = limbs.find((l) => l.n === 'head' && !l.p)
    this.lie = { belly: B[1], thick: leg ? (leg[3] - leg[0]) / 2 : 1, back: B[5] - B[2], head: H ? H.at[1] + (H.b[0] as unknown as number[])[1] - B[1] - 0.6 : 0 }
  }
  get light() { return this.mesh.material.uniforms.uLight.value as THREE.Vector2 }
  hit() { this.flash = 1 }
  /** Positions every part. Speed is in metres per second. */
  update(dt: number, o: Look) {
    const f = o.flags, baby = !!(f & M.baby), t = (this.t += dt), damp = (a: number, b: number, k = 8) => a + (b - a) * Math.min(1, dt * k), P = (n: string) => this.by.get(n), d = this.def
    this.move = damp(this.move, Math.min(1, o.speed / 1.6)); this.calm = damp(this.calm, f & M.eat ? 1 : 0, 5); this.anger = damp(this.anger, f & M.angry ? 1 : 0, 6); this.nap = damp(this.nap, f & M.sleep ? 1 : 0, 3)
    this.phase += dt * (2.2 + o.speed * (d.h < 0.8 ? 6 : 3.4) / Math.max(0.6, d.h)) * (this.move > 0.03 ? 1 : 0)
    this.swing = Math.min(1, this.swing + dt * 3.4); this.flash = Math.max(0, this.flash - dt * 3)
    const s = Math.sin(this.phase), c = Math.cos(this.phase), m = this.move, R = this.root, sw = this.swing < 1 ? Math.sin(Math.sqrt(this.swing) * Math.PI) : 0, br = Math.sin(t * 1.7)
    this.nodes.forEach((n, i) => { n.position.copy(this.at[i]); n.rotation.set(0, 0, 0); n.scale.setScalar(1) })
    R.position.set(0, 0, 0); R.rotation.set(0, 0, 0); R.scale.setScalar(0.5 * (d.grow ?? 1) * (baby ? 0.52 : 1))
    const head = P('head'), body = P('body')!
    if (head) { head.rotation.set(-o.pitch, o.head, 0, 'YXZ'); if (baby) head.scale.setScalar(1.45) }
    const amp = 0.62 * m * Math.min(1.35, 0.7 + o.speed * 0.12)
    switch (d.gait) {
      case 'quad': {
        const gallop = o.speed > 3.4 ? 1 : 0, off = gallop ? [0, 0.5, 2.9, 3.4] : [0, Math.PI, Math.PI, 0]
        for (let i = 0; i < 4; i++) P('leg' + i)!.rotation.x = Math.sin(this.phase + off[i]) * amp
        body.position.y += (Math.abs(c) * 0.4 * m + br * 0.12) * PX
        if (gallop) { body.rotation.x = s * 0.05 }
        this.sit = damp(this.sit, f & M.sit ? 1 : 0, 7)
        if (this.sit > 0.01) { const q = this.sit; R.rotation.x = -0.6 * q; R.position.y -= 1.05 * PX * q; P('leg0')!.rotation.x = P('leg1')!.rotation.x = 0.6 * q; P('leg2')!.rotation.x = P('leg3')!.rotation.x = -0.9 * q; if (head) head.rotation.x += 0.6 * q }
        const tail = P('tail'); if (tail) tail.rotation.set(0.16 + m * 0.35 + (d.key === 'wolf' ? 0.7 - this.anger * 0.5 : 0), 0, Math.sin(t * 2.3) * 0.22)
        const neck = P('neck'); if (neck) { neck.rotation.x = 0.55 + this.calm * 1.05 + s * 0.06 * m; if (head) head.rotation.x += 0.2 - this.calm * 0.5 }
        else if (head) { head.position.y -= this.calm * 6 * PX; head.position.z += this.calm * 1.5 * PX; head.rotation.x += this.calm * (0.85 + Math.sin(t * 7) * 0.08) }
        if (d.key === 'fizzler') { const k = f & M.primed ? 1 : 0; this.anger = damp(this.anger, k, 4); const q = 1 + this.anger * (0.22 + Math.abs(Math.sin(t * 14)) * 0.1); body.scale.set(q, q, q); this.flash = Math.max(this.flash, k && Math.sin(t * 18) > 0 ? 0.7 : 0) }
        if (sw) { body.rotation.x -= sw * 0.16; if (head) head.rotation.x += sw * 0.5 }
        if (this.nap > 0.01) {
          // Lies down on its belly with all four legs folded under it, still joined to the body.
          const q = this.nap, half = this.lie.thick
          for (let i = 0; i < 4; i++) { const l = P('leg' + i)!, side = Math.sign(this.at[this.nodes.indexOf(l)].x), front = i < 2; l.rotation.x = l.rotation.x * (1 - q) - (Math.PI / 2) * q; l.scale.y = 1 - 0.42 * q; l.position.y += (this.lie.belly + half * 0.75 - l.position.y / PX) * PX * q; l.position.z += (front ? -this.lie.back * 0.42 : this.lie.back * 0.1) * PX * q; l.position.x += side * (front ? 0.2 : 0.9) * half * PX * q }
          R.position.y -= this.lie.belly * PX * R.scale.y * q
          if (neck) neck.rotation.x += 0.3 * q
          if (head) { head.rotation.x += (neck ? 0.1 : 0.35) * q; if (!neck) head.position.y -= Math.max(0, this.lie.head) * PX * q }
          if (tail) { tail.rotation.x += 0.5 * q; tail.rotation.z += 0.35 * q }
        }
        break
      }
      case 'biped': {
        const slow = d.key === 'golem' ? 0.7 : 1, [l0, l1, aL, aR] = [P('leg0')!, P('leg1')!, P('armL')!, P('armR')!]
        l0.rotation.x = s * amp * 1.15 * slow; l1.rotation.x = -s * amp * 1.15 * slow; body.position.y += Math.abs(c) * 0.5 * m * PX; body.rotation.z = s * 0.03 * m
        aL.rotation.set(s * amp * 0.9, 0, 0.07 + br * 0.02); aR.rotation.set(-s * amp * 0.9, 0, -0.07 - br * 0.02)
        const A = this.anger
        if (d.key === 'rotter') { body.rotation.x = 0.12; aL.rotation.x += -0.3 - A * 1.05 + Math.sin(t * 2.1) * 0.06; aR.rotation.x += -0.5 - A * 1.0 + Math.cos(t * 1.9) * 0.06; if (head) head.rotation.z = Math.sin(t * 0.7) * 0.1 }
        else if (d.key === 'rattler') { aL.rotation.x = aL.rotation.x * (1 - A) - 1.5 * A; aL.rotation.y = -0.1 * A; aR.rotation.x = aR.rotation.x * (1 - A) - 1.45 * A; aR.rotation.y = 0.75 * A; if (f & M.primed) aR.rotation.y += 0.25 }
        else if (d.key === 'mirewight') { body.rotation.x = 0.2; aL.rotation.x += -0.35 - A * 0.8; aR.rotation.x += -0.35 - A * 0.8; aL.rotation.z += Math.sin(t * 1.3) * 0.08 }
        else if (d.key === 'hollow') { body.rotation.x = 0.05 + A * 0.12; if (head) head.rotation.z = A * Math.sin(t * 23) * 0.05; aL.rotation.x += -A * 0.9; aR.rotation.x += -A * 0.9 }
        else if (d.key === 'villager') { const idle = (1 - m) * 0.55; aL.rotation.x -= idle; aR.rotation.x -= idle; aL.rotation.y -= idle * 0.7; aR.rotation.y += idle * 0.7 }
        if (sw) { aR.rotation.x -= sw * 1.4; if (d.key === 'golem' || d.key === 'mirewight' || d.key === 'rotter') aL.rotation.x -= sw * 1.4; body.rotation.x += sw * 0.12 }
        if (body.rotation.x) for (const n of [head, aL, aR]) if (n) { const y = n.position.y - 11 * PX * (d.h / 1.8); n.position.z += Math.sin(body.rotation.x) * y }
        if (this.nap > 0.02) { for (const a of [aL, aR]) { a.rotation.x *= 1 - this.nap; a.rotation.y *= 1 - this.nap } R.rotation.x = -Math.PI / 2 * this.nap; R.position.set(0, 0.14 * this.nap, 0.9 * this.nap) }
        break
      }
      case 'bird': {
        P('leg0')!.rotation.x = s * amp * 1.3; P('leg1')!.rotation.x = -s * amp * 1.3
        const fly = f & M.ground ? 0 : 1, flap = fly ? Math.sin(t * 34) * 0.9 + 1 : sw * 0.6
        P('wingL')!.rotation.z = flap; P('wingR')!.rotation.z = -flap
        if (head) { head.position.z += Math.sin(this.phase * 2) * 0.6 * m * PX; head.position.y -= this.calm * 4.6 * PX; head.position.z += this.calm * 2.2 * PX; head.rotation.x += this.calm * (1 + Math.sin(t * 11) * 0.25) }
        if (this.nap > 0.02) { R.position.y -= this.nap * 0.09; if (head) { head.rotation.y += this.nap * 2.2; head.position.y -= this.nap * 1.5 * PX } }
        break
      }
      case 'hop': {
        // One hop after another: quicker and higher the faster it runs.
        this.hops = (this.hops + dt * (m > 0.05 ? 1.9 + o.speed * 0.42 : 0)) % 1
        const k = this.hops, up = m > 0.1 ? Math.sin(Math.min(1, k * 1.25) * Math.PI) : 0, w = Math.max(0, up)
        R.position.y += w * (0.14 + Math.min(0.2, o.speed * 0.035)) * m; R.rotation.x = Math.cos(Math.min(1, k * 1.25) * Math.PI) * -0.3 * m
        P('leg0')!.rotation.x = P('leg1')!.rotation.x = -w * 0.9 * m; P('leg2')!.rotation.x = P('leg3')!.rotation.x = w * 1.1 * m
        const tw = Math.sin(t * 0.9) > 0.93 ? 0.3 : 0; P('earL')!.rotation.set(-0.12 - w * 0.6, 0, -0.1 - tw); P('earR')!.rotation.set(-0.12 - w * 0.6, 0, 0.1)
        if (head) { head.position.y -= this.calm * 2 * PX; head.rotation.x += this.calm * 0.7; P('earL')!.position.y -= this.calm * 1.4 * PX; P('earR')!.position.y -= this.calm * 1.4 * PX }
        if (this.nap > 0.02) R.scale.y *= 1 - this.nap * 0.25
        break
      }
      case 'bug': {
        for (let i = 0; i < 8; i++) { const l = P('leg' + i)!, side = i & 1 ? 1 : -1, row = i >> 1, off = (row + (i & 1)) % 2 ? Math.PI : 0, q = Math.sin(this.phase * 1.4 + off), h = Math.max(0, Math.cos(this.phase * 1.4 + off)); l.rotation.set(0, side * (row - 1.5) * -0.42 * -1 + q * 0.34 * m, side * (0.28 + h * 0.36 * m), 'YXZ') }
        body.position.y += (Math.abs(c) * 0.3 * m + br * 0.2) * PX
        if (sw) { body.rotation.x = -sw * 0.3; if (head) head.rotation.x -= sw * 0.4 }
        break
      }
      case 'fish': { const q = t * (6 + o.speed * 3); P('tail')!.rotation.y = Math.sin(q) * 0.5; body.rotation.y = Math.sin(q - 0.8) * 0.12; if (f & M.ground) { R.rotation.z = Math.PI / 2; R.position.y += Math.abs(Math.sin(t * 9)) * 0.18 } R.rotation.x = -o.pitch; break }
      case 'float': {
        const y = Math.sin(t * 1.9) * 1.6 * PX; body.position.y += y; body.rotation.set(-o.pitch * 0.6, o.head, sw * 0.4)
        for (let i = 0; i < 4; i++) { const b = P('orb' + i)!; b.position.y += y + Math.sin(t * 2.4 + i * 1.7) * 1.2 * PX; b.rotation.y = t * (1.2 + this.anger * 3.2) + (i * Math.PI) / 2 }
        for (let i = 0; i < 3; i++) { const b = P('wisp' + i)!; b.position.y += y * 0.7; b.position.x += Math.sin(t * 3 - i) * (0.6 + i * 0.4) * PX; b.rotation.y = -t * 2 + i }
        break
      }
      case 'none': {
        // Calm strokes: the blades go back through the water and come forward above it. Without anyone rowing they trail.
        const row = (this.oars = damp(this.oars, f & M.ridden ? Math.min(1, o.speed / 1.5) : 0, 2.5)); this.stroke += dt * (1.6 + Math.min(8, o.speed) * 0.34) * row
        const a = this.stroke, sweep = -Math.cos(a) * 0.46 * row - 0.35 * (1 - row), dip = -0.2 - (0.17 * Math.sin(a) + 0.02) * row
        P('oarL')!.rotation.set(0, sweep, dip, 'YXZ'); P('oarR')!.rotation.set(0, -sweep, -dip, 'YXZ')
        R.scale.setScalar(0.5); R.position.y += Math.sin(t * 1.3) * 0.02; R.rotation.set(Math.sin(t * 1.1) * 0.015, 0, Math.sin(t * 0.8) * 0.02)
      }
    }
    if (this.dying >= 0) { this.dying += dt; R.rotation.z = Math.min(1, this.dying * 2.6) * (Math.PI / 2); R.position.y += Math.min(1, this.dying * 2.6) * d.w * 0.35; this.flash = 0.6 }
    R.updateMatrixWorld(true)
    this.nodes.forEach((n, i) => this.bones[i].copy(n.matrixWorld))
    this.mesh.material.uniforms.uFlash.value = this.flash
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.material.dispose(); (this.mesh.userData.depth as THREE.Material).dispose() }
}
