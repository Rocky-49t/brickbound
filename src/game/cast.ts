import * as THREE from 'three'
import { UNIT, type GunLook } from '../weapons/gunlook'
import { AIR, B, defOf, DIR6, ROT_DIR } from '../content/blocks'
import { M, MOB, SEATS } from '../content/mobs'
import { blockMesh } from '../engine/mesher'
import { fallBody, fluidAt } from '../engine/physics'
import { Creature } from '../engine/render/creature'
import { Figure, GUARD } from '../engine/render/figure'
import { quadGeometry } from '../engine/render/renderer'
import { batchSize, BatchBuilder, forBatch, keyPos, posKey, type Batch } from '../engine/world'
import { F, type Player, type Pose } from '../net/session'
import { qmul, yawOf, type Quat, type V3 } from '../motion/math'
import { GRAV } from '../sim/sim'
import { unpackMobs, type Seen } from '../sim/creatures'
import { sound } from './audio'
import { bubble, freeMesh, freeSprite, itemMesh, nameTag, type Label } from './fx'
import type { Game } from './game'
import { SLIM } from './hand'
import { hud } from './hud.svelte'
import { hasArt, itemInfo } from './items'

/** Something that can be hit or touched. */
export interface Target { kind: 'mob' | 'player'; id: number; x: number; y: number; z: number; dist: number; name: string }
interface Other { who: string; size: number; fig: Figure; tag: Label; bubble: Label | null; bubbleT: number; said: string; held: string; heldObj: THREE.Object3D | null; off: string; offObj: THREE.Object3D | null; mat: THREE.RawShaderMaterial; item: THREE.RawShaderMaterial; x: number; y: number; z: number; speed: number; step: number; dead: number; look: string; cork: { m: THREE.Mesh; l: THREE.Line } | null; bob: [number, number, number] | null; red: number }
interface Actor { c: Creature; buf: { t: number; s: Seen }[]; seen: number; x: number; y: number; z: number; yaw: number; flags: number; voice: number; bubble: Label | null; bubbleT: number; gone: number; pop: number; stride?: number }
interface Shot { k: string; o: THREE.Object3D; x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; stuck: number }
interface Fall { m: THREE.Mesh; x: number; z: number; y: number; to: number; v: number; states: number[] }

const turnOf = (x: number, y: number, z: number) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z))
/** How a tool lies in the fist. Axes and hoes are turned about their handles, so that the blade leads the blow. */
const BARREL = new THREE.Quaternion(0, Math.SQRT1_2, Math.SQRT1_2, 0)
const ALONG = turnOf(0, -Math.PI / 2, 0).multiply(turnOf(0, 0, -Math.PI / 4 + 0.2)), AHEAD = turnOf(0, -Math.PI / 2, 0).multiply(turnOf(0, 0, 0.2)).multiply(turnOf(Math.PI, 0, 0)).multiply(turnOf(0, 0, -Math.PI / 4))
const HANDLE = new Set(['pick', 'axe', 'shovel', 'hoe', 'sword', 'rod', 'bow'])
const turn = (a: number, b: number, k: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k

/** Everyone and everything that moves, apart from the player's own body: others, creatures, rafts, arrows and falling sand. */
/** Where a blocking hand holds its thing: worked out from how the arm is bent, so that shields stand upright and blades lie across the body. */
function braced(up: readonly number[], low: readonly number[], u: THREE.Vector3, n: THREE.Vector3, diagonal: boolean, grip: THREE.Vector3, off: THREE.Vector3) {
  const E = (a: readonly number[]) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(a[0], a[1], a[2])), hand = E(up).multiply(E(low)).invert()
  u.normalize(); n.addScaledVector(u, -n.dot(u)).normalize()
  const w = n.clone().cross(u), R = new THREE.Matrix4().makeBasis(w.clone().negate(), u, n) // `u` is where the picture's up goes
  if (diagonal) R.multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 4)) // tools are drawn from corner to corner
  R.premultiply(hand)
  return { q: new THREE.Quaternion().setFromRotationMatrix(R), p: grip.applyMatrix4(R).negate().add(off.applyMatrix4(hand)) }
}
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const TURN = { shield: [GUARD.right, GUARD.left].map((g, i) => braced(g[0], g[1], V(0, 1, 0), V(0, 0, 1), false, V(0, 0, 0), V(i ? -0.1 : 0.1, 0.02, 0.16))), sword: braced(GUARD.sword[0], GUARD.sword[1], V(0.85, 0.75, 0.15), V(0, 0, 1), true, V(-0.36, -0.36, 0), V(0, 0, 0.1)) }
export class Cast {
  others = new Map<number, Other>()
  mobs = new Map<number, Actor>()
  private shots = new Map<number, Shot>()
  private falls: Fall[] = []
  /** Cells drawn as empty until the block falling into them has landed. */
  private held = new Map<number, [number, number, number]>()
  private dust = 0
  private shotMat: THREE.RawShaderMaterial; private shotItem: THREE.RawShaderMaterial; private shotFall: THREE.RawShaderMaterial; private shotFuse: THREE.RawShaderMaterial
  constructor(private g: Game) { this.shotMat = g.r.modelMaterial(); this.shotItem = g.r.itemMaterial(); this.shotFall = g.r.itemMaterial(); this.shotFuse = g.r.itemMaterial() }
  private get w() { return this.g.session.world }
  private get S() { return this.w.scale }

  // ------------------------------------------------------------ players
  sync() {
    const ps = this.g.session.players, S = this.S
    // Numbers are handed out anew when another player takes over the room, so a figure belongs to whoever it was made for.
    for (const [pid, o] of this.others) { const p = ps.get(pid); if (!p || `${p.id}|${p.name}|${p.admin}` !== o.who) { this.free(o); this.others.delete(pid) } }
    for (const p of ps.values()) if (!this.others.has(p.pid)) {
      const mat = this.g.r.modelMaterial(), item = this.g.r.itemMaterial(), fig = new Figure(mat, p.avatar), tag = nameTag(this.g.r, p.name, 0.0034 * S, p.admin ? '#ffc56b' : '#fff')
      fig.root.scale.setScalar(S / 2); this.g.r.models.add(fig.root); tag.visible = false; fig.root.visible = false
      this.others.set(p.pid, { who: `${p.id}|${p.name}|${p.admin}`, fig, tag, bubble: null, bubbleT: 0, said: '', held: '-', heldObj: null, off: '-', offObj: null, mat, item, x: p.x, y: p.y, z: p.z, speed: 0, step: 0, dead: 0, look: '', cork: null, bob: null, red: 0, size: p.size })
    }
  }
  private free(o: Other) { o.fig.dispose(); o.fig.root.removeFromParent(); freeMesh(o.heldObj); freeMesh(o.offObj); freeSprite(o.tag); freeSprite(o.bubble); this.uncork(o) }
  private uncork(o: Other) { if (o.cork) { for (const q of [o.cork.m, o.cork.l]) { q.removeFromParent(); q.geometry.dispose() } o.cork = null } }
  say(pid: number, text: string) { const o = this.others.get(pid); if (o) { freeSprite(o.bubble); o.said = text; o.bubble = bubble(this.g.r, text, 0.0031 * this.S); o.bubbleT = Math.min(10, 4 + text.length * 0.06) } }
  /** After the interface style changed: names and bubbles are pictures, so they are drawn again. */
  /** Builds what everyone holds anew, after the texture pack changed. */
  redo() { for (const o of this.others.values()) { freeMesh(o.heldObj); freeMesh(o.offObj); o.heldObj = o.offObj = null; o.held = o.off = '-' } }
  restyle() {
    for (const [pid, o] of this.others) { const p = this.g.session.players.get(pid); if (!p) continue; freeSprite(o.tag); o.tag = nameTag(this.g.r, p.name, 0.0034 * this.S, p.admin ? '#ffc56b' : '#fff'); o.tag.visible = false; if (o.bubble) { const t = o.bubbleT; this.say(pid, o.said); o.bubbleT = t } }
    for (const a of this.mobs.values()) if (a.bubble) { freeSprite(a.bubble); a.bubble = null }
  }
  dress(pid: number) { const o = this.others.get(pid); if (o) o.look = '' }
  /** Who sits on what, by creature number. */
  riders = new Map<number, number[]>()
  private mount = ''; private saddle: { kind: string; yaw: number } | null = null
  /** Others who ride are drawn on what they ride, however late their own news arrives. */
  private seated(pid: number, q: Pose): Pose {
    let a: Actor | undefined, seat = 0
    for (const [id, l] of this.riders) if (l.includes(pid)) { a = this.mobs.get(id); seat = l.indexOf(pid) }
    if (!a) { let bd = 5 * this.S; for (const m of this.mobs.values()) if (SEATS[m.c.kind]) { const d = Math.hypot(m.x - q.x, m.y - q.y, m.z - q.z); if (d < bd) { bd = d; a = m } } }
    this.mount = a?.c.kind ?? ''; this.saddle = a ? { kind: a.c.kind, yaw: a.yaw } : null
    const s = a && SEATS[a.c.kind]?.[seat]
    return a && s ? { ...q, x: a.x + Math.sin(a.yaw) * s[0] * this.S, y: a.y + s[1] * this.S, z: a.z + Math.cos(a.yaw) * s[0] * this.S } : q
  }
  /** Whoever sits is exactly where their seat is, and leans with it. */
  private chair(pid: number): { at: V3; q: Quat; yaw: number } | null {
    const s = this.g.session, k = s.seats.get(pid); if (k === undefined) return null
    const [x, y, z] = keyPos(k), st = s.world.get(x, y, z), r = s.rigs.at(x, z); if (defOf(st).key !== 'seat') return null
    const f = DIR6[ROT_DIR[st & 3]], yaw = Math.atan2(-f[0], -f[2]), a = yaw + Math.PI, q: Quat = [0, Math.sin(a / 2), 0, Math.cos(a / 2)]
    return { at: s.rigs.real(x + 0.5, y + 0.36, z + 0.5), q: r ? qmul(r.O, q) : q, yaw: yaw + (r ? yawOf(r.O) : 0) }
  }
  private pose(p: Player, now: number): Pose {
    const b = p.buf, t = now - (this.g.session.relayed || p.relayed ? 480 : 140)
    if (b.length < 2) return p
    let i = b.length - 1; while (i > 0 && b[i - 1].t > t) i--
    const c = b[i], a = b[Math.max(0, i - 1)]
    if (c.p.rig && this.g.session.rigs.get(c.p.rig)) return this.onDeck(a.p.rig === c.p.rig ? a : c, c, t)
    if (a === c || t >= c.t) return c.p
    const k = Math.max(0, (t - a.t) / Math.max(1, c.t - a.t)), l = (u: number, v: number) => u + (v - u) * k
    if (Math.hypot(a.p.x - c.p.x, a.p.y - c.p.y, a.p.z - c.p.z) > 6 * this.S * Math.max(1, p.size)) return c.p
    return { x: l(a.p.x, c.p.x), y: l(a.p.y, c.p.y), z: l(a.p.z, c.p.z), yaw: turn(a.p.yaw, c.p.yaw, k), pitch: l(a.p.pitch, c.p.pitch), flags: c.p.flags, hp: c.p.hp }
  }
  /** Someone on something that moves, drawn where they are on it. */
  private onDeck(a: { t: number; p: Pose }, c: { t: number; p: Pose }, t: number): Pose {
    const r = this.g.session.rigs.get(c.p.rig!)!, k = a === c ? 1 : Math.max(0, Math.min(1, (t - a.t) / Math.max(1, c.t - a.t))), l = (u: number, v: number) => u + (v - u) * k
    const [x, y, z] = r.real(l(a.p.lx!, c.p.lx!), l(a.p.ly!, c.p.ly!), l(a.p.lz!, c.p.lz!))
    return { ...c.p, x, y, z, yaw: turn(a.p.lyaw ?? 0, c.p.lyaw ?? 0, k) + yawOf(r.O), pitch: l(a.p.pitch, c.p.pitch) }
  }
  private hold(o: Other, id: string, left: boolean) {
    const m = itemMesh(id, o.item, o.mat, 64), i = itemInfo(id)
    if (!m || !i) return null
    const s = left ? -1 : 1
    if (m.userData.gun) { m.scale.setScalar(2.1); m.quaternion.copy(BARREL); m.position.set(0, -0.1, 0.12) } // the barrel goes on where the forearm ends
    else if (i.tool) { m.scale.setScalar(1); m.position.set(0, -0.12, 0.22); m.rotation.x = 1.3 }
    else if (i.kind === 'shield') { m.scale.setScalar(1.25); m.position.set(-0.3 * s, 0.2, 0.02); m.rotation.set(0.1, -Math.PI / 2 * s, 0, 'YXZ') } // strapped to the outside of the arm
    else if (i.kind === 'bow') { m.scale.setScalar(1.05); m.rotation.set(0, -Math.PI / 2, Math.PI * 0.75, 'YXZ'); m.position.set(0, 0, 0.12) }
    else if (i.kind && HANDLE.has(i.kind)) { m.scale.setScalar(1.3); m.quaternion.copy(i.kind === 'axe' || i.kind === 'hoe' ? AHEAD : ALONG); m.position.set(0, 0.07, 0.44) } // the fist closes round the lower end of the handle
    else if (hasArt(id) || m.userData.flat) { m.scale.setScalar(0.62); m.rotation.set(0, -Math.PI / 2, 0); m.position.set(0, 0.02, 0.2) }
    else { m.scale.setScalar(0.42 * Math.min(1.7, SLIM[defOf(i.state).shape] ?? 1)); m.position.set(0, -0.06, 0.2); m.rotation.set(0.5, 0.75, 0, 'XYZ') }
    m.userData.p = m.position.clone(); m.userData.q = m.quaternion.clone(); m.userData.k = 0
    ;(left ? o.fig.hand2 : o.fig.hand).add(m)
    return m
  }
  /** Where the barrel of the gun in somebody's hand ends. */
  muzzle(pid: number): [number, number, number] | null { const o = this.others.get(pid), m = o?.heldObj, l = m?.userData.gun as GunLook | undefined; if (!m || !l || !o!.fig.root.visible) return null; m.updateWorldMatrix(true, false); const v = new THREE.Vector3(0, l.muzzle[0] * UNIT, l.muzzle[1] * UNIT).applyMatrix4(m.matrixWorld); return [v.x, v.y, v.z] }
  /** Shields swing round to the front and swords lie across the body while blocking. */
  grip(o: Pick<Other, 'heldObj' | 'offObj'>, held: string, off: string, guard: number, dt: number) {
    for (const [m, id, on, s] of [[o.heldObj, held, guard >= 2, 1], [o.offObj, off, guard === 1, -1]] as const) {
      if (!m?.userData.q) continue
      const kind = itemInfo(id)?.kind, k = (m.userData.k += ((on ? 1 : 0) - m.userData.k) * Math.min(1, dt * 16))
      if (kind !== 'shield' && kind !== 'sword') continue
      const t = kind === 'shield' ? TURN.shield[s > 0 ? 0 : 1] : TURN.sword
      m.quaternion.slerpQuaternions(m.userData.q, t.q, k); m.position.lerpVectors(m.userData.p, t.p, k)
    }
  }
  private players(dt: number, now: number) {
    const g = this.g, cam = g.r.camera.position
    for (const [pid, o] of this.others) {
      const p = g.session.players.get(pid)!, mine = pid === g.session.pid, me = g.p
      if (mine) o.size = me.size; else if (o.size !== p.size) { o.size *= (p.size / o.size) ** Math.min(1, dt * 7); if (Math.abs(o.size / p.size - 1) < 0.01) o.size = p.size }
      const S = this.S * o.size, tall = 1.8 * S; o.fig.root.scale.setScalar(S / 2)
      const q = mine ? { x: me.body.x, y: me.smoothY, z: me.body.z, yaw: me.yaw, pitch: me.pitch, flags: g.session.pose.flags } : g.session.seats.has(pid) ? this.pose(p, now) : p.flags & F.raft ? this.seated(pid, this.pose(p, now)) : this.pose(p, now), fl = q.flags, chair = this.chair(pid); if (chair) { q.x = chair.at[0]; q.y = chair.at[1]; q.z = chair.at[2] }
      const sp = Math.hypot(q.x - o.x, q.z - o.z, fl & F.swim ? q.y - o.y : 0) / Math.max(dt, 0.001) / S; o.speed += (Math.min(sp, 16) - o.speed) * Math.min(1, dt * 14)
      o.x = q.x; o.y = q.y; o.z = q.z
      o.dead = fl & F.dead ? o.dead + dt : 0
      const away = Math.hypot(q.x - cam.x, q.y + tall / 2 - cam.y, q.z - cam.z), low = !!(fl & (F.swim | F.sleep))
      const show = !(fl & F.hidden) && o.dead < 1.1 && (mine ? (g.pilot.through ? true : g.pilot.at ? g.pilot.outside : g.view !== 0) && !g.editing : away > (low ? 0.6 : 1.05) * S && away < g.r.q.viewDistance * 1.1) // never look out from inside someone
      if (o.dead >= 1.1 && o.dead - dt < 1.1 && !mine) g.parts.smoke(q.x, q.y + 0.4 * S, q.z, 14, 0.4 * S, 0.95, 0.24 * S)
      if (o.bubble && (o.bubbleT -= dt) <= 0) { freeSprite(o.bubble); o.bubble = null } // also while nobody can see it
      o.fig.root.visible = show; o.tag.visible = !mine && show && !hud.hidden && !(fl & F.dead)
      if (mine && !me.rest) o.fig.stand()
      if (!show) { if (o.bubble) o.bubble.visible = false; if (o.cork) o.cork.m.visible = o.cork.l.visible = false; continue }
      const look = p.gear.slice(0, 4).join() + '|' + JSON.stringify(p.avatar)
      if (look !== o.look) { o.look = look; o.fig.dress(p.avatar, p.gear) }
      if (p.held !== o.held) { freeMesh(o.heldObj); o.held = p.held; o.heldObj = this.hold(o, p.held, false) }
      const off = p.gear[4] ?? ''; if (off !== o.off) { freeMesh(o.offObj); o.off = off; o.offObj = this.hold(o, off, true) }
      const root = o.fig.root
      // Riders face the way their horse goes and turn only their heads.
      const mount = !(fl & F.raft) ? null : mine ? me.ride : this.mount === 'horse' ? this.saddle : null, on = mount?.kind === 'horse' ? mount : null
      root.position.set(q.x, q.y, q.z); if (chair) root.quaternion.set(...chair.q); else { if (root.rotation.x || root.rotation.z) root.rotation.set(0, q.yaw + Math.PI, 0); root.rotation.y = on ? on.yaw + Math.PI : turn(root.rotation.y, q.yaw + Math.PI, Math.min(1, dt * 16)) }
      const L = g.lightAt(q.x, q.y + tall / 2, q.z); (o.mat.uniforms.uLight.value as THREE.Vector2).set(L[0], L[1]); (o.item.uniforms.uHeldLight.value as THREE.Vector2).set(L[0], L[1])
      o.red = Math.max(0, o.red - dt * 3); o.mat.uniforms.uFlash.value = o.red * 0.7
      const kind = itemInfo(p.held)?.kind, guard = fl & F.guard ? (kind === 'shield' ? 2 : itemInfo(p.gear[4] ?? '')?.kind === 'shield' ? 1 : 3) : 0, use = fl & F.using ? (kind === 'bow' || kind === 'gun' ? 2 : 1) : 0
      o.fig.update(dt, { speed: o.speed, pitch: q.pitch, crouch: !!(fl & F.crouch), fly: !!(fl & (F.fly | F.editor)), ground: !!(fl & F.ground), holding: !!p.held, swim: !!(fl & F.swim), wet: !(fl & (F.swim | F.ground | F.raft | F.fly)) && !!fluidAt(g.session.world, q.x, q.y + 0.7 * S, q.z), lie: !!(fl & F.sleep), sit: !!(fl & F.raft), astride: !!on, turn: on || chair ? Math.max(-1.2, Math.min(1.2, Math.atan2(Math.sin(q.yaw - (on ?? chair!).yaw), Math.cos(q.yaw - (on ?? chair!).yaw)))) : 0, glide: !!(fl & F.glide), hang: !!(fl & F.chute) || (!(fl & F.ground) && p.held === 'grappling_hook' && (mine ? !!me.rope : !!o.bob)), guard: guard as 0 | 1 | 2 | 3, use: use as 0 | 1 | 2, dead: !!(fl & F.dead) })
      if (!mine && fl & F.ground && !(fl & (F.fly | F.crouch | F.raft))) { o.step += sp * dt; if (o.step > 2.1) { o.step = 0; g.footstep(q.x, q.y, q.z, o.size) } }
      if (fl & F.fire && this.dust <= 0) g.parts.flame(q.x, q.y + Math.random() * tall * 0.8, q.z, 0.3 * S)
      const top = q.y + (low ? 0.8 : fl & F.crouch ? 1.55 : fl & F.raft ? 1.35 : 1.8) * S + 0.2 * S, d = cam.distanceTo(root.position), k = Math.max(1, d / (6 * S)) * Math.min(1, d / (3 * S))
      o.tag.size(0.0034 * S * k); o.tag.position.set(q.x, top + (k - 1) * 0.08 * S, q.z); if (d > 80 * S || (fl & F.crouch && d > 12 * S)) o.tag.visible = false
      this.grip(o, p.held, off, guard, dt)
      if (o.heldObj) o.heldObj.visible = !(fl & F.glide && p.held === 'glider')
      if (o.bubble) {
        { o.bubble.visible = !hud.hidden && d < 70 * S; o.bubble.size(0.0031 * S * k); const tagTop = o.tag.visible ? o.tag.position.y + o.tag.scale.y * 0.5 + 0.015 * S * k : top - 0.1 * S; o.bubble.position.set(q.x, tagTop + o.bubble.scale.y / 2, q.z); o.bubble.opacity = Math.min(1, o.bubbleT * 2) }
      }
      this.fishing(o, q.yaw)
    }
  }
  private fishing(o: Other, yaw: number) {
    if (!o.bob || o.held !== 'fishing_rod') return this.uncork(o)
    if (!o.cork) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.14), new THREE.MeshBasicMaterial({ color: 0xd8453c })), l = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(27), 3)), new THREE.LineBasicMaterial({ color: 0x20242c })); l.frustumCulled = false; this.g.r.root.add(m, l); o.cork = { m, l } }
    const [x, y, z] = o.bob, a = o.cork.l.geometry.attributes.position as THREE.BufferAttribute, f = [o.x - Math.sin(yaw) * 1.1 + Math.cos(yaw) * 0.35, o.y + 1.9, o.z - Math.cos(yaw) * 1.1 - Math.sin(yaw) * 0.35]
    o.cork.m.position.set(x, y + 0.04 + Math.sin(this.g.time * 3) * 0.03, z); o.cork.m.visible = o.cork.l.visible = true
    for (let i = 0; i <= 8; i++) { const k = i / 8; a.setXYZ(i, f[0] + (x - f[0]) * k, f[1] + (y + 0.1 - f[1]) * k - Math.sin(k * Math.PI) * 0.4, f[2] + (z - f[2]) * k) }
    a.needsUpdate = true
  }

  // ------------------------------------------------------------ creatures
  take(d: Uint8Array) {
    const now = performance.now()
    for (const s of unpackMobs(d)) {
      let a = this.mobs.get(s.id)
      if (a && a.c.kind !== s.kind) { this.drop(s.id); a = undefined }
      if (!a) {
        const c = new Creature(this.g.r, s.kind, s.v, !!(s.flags & M.bare)); c.mesh.scale.setScalar(this.S); this.g.r.models.add(c.mesh)
        this.mobs.set(s.id, (a = { c, buf: [], seen: now, x: s.x, y: s.y, z: s.z, yaw: s.yaw, flags: s.flags, voice: 2 + Math.random() * c.def.voice.every, bubble: null, bubbleT: 0, gone: -1, pop: 0 }))
      }
      if (a.gone >= 0) continue
      a.seen = now; a.buf.push({ t: now, s }); if (a.buf.length > 10) a.buf.shift()
    }
  }
  private drop(id: number) { const a = this.mobs.get(id); if (a) { a.c.dispose(); freeSprite(a.bubble); this.mobs.delete(id) } }
  /** News about one creature. */
  event(m: any) {
    const a = this.mobs.get(m.id), g = this.g
    if (!a) return
    const v = a.c.def.voice, h = a.c.def.h * this.S, at = { x: a.x, y: a.y + h / 2, z: a.z }, baby = !!(a.flags & M.baby)
    switch (m.e) {
      case 'hurt': a.c.hit(); sound.mob(v, 'hurt', at, baby); break
      case 'die': if (a.c.kind === 'raft') { this.drop(m.id); sound.block('wood', 'break', at); g.parts.emit(at.x, at.y, at.z, [150, 110, 70], 16, 0.6, 3, 0.12); break } a.gone = 0; a.c.dying = 0; sound.mob(v, 'die', at, baby); break
      case 'call': sound.mob(v, 'call', at, baby); break
      case 'spot': sound.mob(v, 'idle', at, baby); break
      case 'scream': sound.mob({ ...v, f: v.f * 2.2 }, 'call', at); if (Math.hypot(at.x - g.p.body.x, at.z - g.p.body.z) < 30) g.shake = Math.max(g.shake, 0.25); break
      case 'swing': a.c.swing = 0; sound.fx('swing', at, 0.7); break
      case 'shoot': a.c.swing = 0; sound.fx(a.c.kind === 'rattler' ? 'twang' : 'puff', at); break
      case 'fuse': sound.fx('fuse', at); break
      case 'pop': this.drop(m.id); break
      case 'blink': sound.fx('blink', at); for (const q of [[m.x, m.y, m.z], m.to]) if (q) g.parts.emit(q[0], q[1] + 1.2, q[2], [120, 90, 210], 18, 0.5, 0.6, 0.09, 1.6); a.buf = []; break
      case 'love': case 'born': g.parts.emit(at.x, a.y + h + 0.2, at.z, [240, 90, 120], 7, 0.35, 1.8, 0.2, 1.3, 1.4, 'heart'); if (m.e === 'born') sound.mob(v, 'idle', at, true); break
      case 'munch': sound.fx('chew', at); g.parts.emit(at.x, a.y + h + 0.1, at.z, [240, 90, 120], 5, 0.35, 1.6, 0.2, 1.3, 1.4, 'heart'); break
      case 'shear': sound.fx('shear', at); g.parts.emit(at.x, at.y, at.z, [240, 240, 235], 12, 0.4, 2, 0.1); break
      case 'wool': sound.block('cloth', 'place', at); break
      case 'no': g.parts.emit(at.x, a.y + h + 0.1, at.z, [120, 120, 126], 7, 0.3, 1, 0.16, 1, 1, 'smoke'); break
      case 'buck': sound.mob(v, 'call', at); g.parts.emit(at.x, a.y + 0.3, at.z, [180, 160, 130], 10, 0.6, 1.4, 0.12); break
      case 'rank': sound.fx('grow', at); sound.mob(v, 'idle', at); g.parts.emit(at.x, a.y + h * 0.7, at.z, [120, 230, 110], 22, 0.45, 1.8, 0.09, 1.8); break
      case 'lay': sound.fx('tap', at); sound.mob(v, 'idle', at); break
    }
  }
  /** A villager talks to you. */
  speak(id: number, text: string) { const a = this.mobs.get(id); if (!a) return; freeSprite(a.bubble); a.bubble = bubble(this.g.r, text, 0.0031); a.bubbleT = 4 + text.length * 0.06; sound.mob(a.c.def.voice, 'idle', a) }
  private creatures(dt: number, now: number) {
    const g = this.g, cam = g.r.camera.position, f = g.r.camera.getWorldDirection(new THREE.Vector3()), far = Math.min(g.r.q.viewDistance, 128), lag = g.session.hosting ? 75 : g.session.relayed ? 480 : 140, me = g.p.ride, U = this.S
    for (const [id, a] of this.mobs) {
      const tall = a.c.def.h * U, broad = a.c.def.w * U
      if (a.gone >= 0) { a.gone += dt; if (a.gone > 0.95) { g.parts.smoke(a.x, a.y + 0.3 * U, a.z, 14, broad * 0.5, 0.95 * U, 0.24 * U, Math.max(0.3, ...g.lightAt(a.x, a.y + 0.5, a.z))); this.drop(id); continue } }
      else if (now - a.seen > (g.session.relayed ? 2600 : 900)) { this.drop(id); continue }
      const b = a.buf, t = now - lag
      if (!b.length) continue
      let i = b.length - 1; while (i > 0 && b[i - 1].t > t) i--
      const c = b[i].s, p = b[Math.max(0, i - 1)], k = p.s === c ? 1 : Math.max(0, Math.min(1, (t - p.t) / Math.max(1, b[i].t - p.t))), far2 = Math.hypot(p.s.x - c.x, p.s.z - c.z) > 5 * U, l = (u: number, v: number) => (far2 ? v : u + (v - u) * k)
      a.x = l(p.s.x, c.x); a.y = l(p.s.y, c.y); a.z = l(p.s.z, c.z); a.yaw = turn(p.s.yaw, c.yaw, k); a.flags = c.flags
      let yaw = a.yaw, sp = c.speed
      if (me && me.id === id) { if (me.seat === 0 && me.drive) { a.x = me.x; a.y = me.y + me.lift; a.z = me.z; yaw = me.yaw; sp = g.p.speed / U } else { me.x = a.x; me.y = a.y; me.z = a.z; me.yaw = yaw } }
      const m = a.c.mesh, dx = a.x - cam.x, dy = a.y - cam.y, dz = a.z - cam.z, d = Math.hypot(dx, dy, dz)
      a.voice -= dt; if (a.voice < 0) { a.voice = a.c.def.voice.every * (0.6 + Math.random()); if (d < 26 && a.gone < 0 && !(c.flags & M.sleep)) sound.mob(a.c.def.voice, 'idle', { x: a.x, y: a.y + tall, z: a.z }, !!(c.flags & M.baby)) }
      m.visible = d < far && (d < 9 * U || dx * f.x + dy * f.y + dz * f.z > d * 0.3)
      if (a.bubble) { a.bubbleT -= dt; if (a.bubbleT <= 0) { freeSprite(a.bubble); a.bubble = null } else { a.bubble.visible = m.visible && !hud.hidden && d < 24; a.bubble.size(0.0031 * Math.max(1, d / 9) * Math.min(1, d / 3)); a.bubble.position.set(a.x, a.y + tall + 0.12 * U + a.bubble.scale.y / 2, a.z); a.bubble.opacity = Math.min(1, a.bubbleT * 2) } }
      if (a.c.kind === 'horse' && d < 22 && c.flags & M.ground && sp > 0.6 && !(me && me.id === id && me.drive) && (a.stride = (a.stride ?? 0) + sp * dt) > (sp > 4 ? 1.3 : 0.8)) { a.stride = 0; g.hoof(a.x, a.y, a.z, c.flags & M.baby ? 0.25 : 0.55) }
      if (!m.visible) continue
      a.c.shape(c.v, !!(c.flags & M.bare))
      m.position.set(a.x, a.y, a.z); m.rotation.y = yaw + Math.PI
      const L = g.lightAt(a.x, a.y + tall * 0.6, a.z); a.c.light.set(L[0], L[1])
      a.c.update(dt, { speed: sp, flags: c.flags, head: p.s.head + (c.head - p.s.head) * k, pitch: c.pitch, v: c.v })
      if (this.dust <= 0 && d < 40) {
        if (c.flags & M.fire) g.parts.flame(a.x, a.y + Math.random() * tall, a.z, broad * 0.4)
        if (c.flags & M.love && Math.random() < 0.12) g.parts.emit(a.x, a.y + tall + 0.2, a.z, [240, 90, 120], 1, 0.3, 1.4, 0.2, 1.3, 1, 'heart')
        if (a.c.kind === 'hollow' && Math.random() < 0.35) g.parts.emit(a.x, a.y + Math.random() * tall, a.z, [110, 80, 190], 1, 0.4, 0.2, 0.07, 1.4)
        if (a.c.kind === 'raft' && sp > 2) g.parts.emit(a.x, a.y + 0.15, a.z, [200, 226, 250], 2, 0.7, 1, 0.08, 1, 3, 'drop')
      }
    }
  }

  // ------------------------------------------------------------ things that fly and fall
  shot(m: any) {
    const g = this.g, o = new THREE.Group()
    if (m.k === 'arrow') { const a = itemMesh('arrow', this.shotItem, this.shotMat)!; a.scale.setScalar(0.75); a.rotation.set(0, -Math.PI / 2, Math.PI / 4, 'YXZ'); a.position.z = 0.2; o.add(a) }
    else if (m.k === 'ember') { const e = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.32), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.25, 0.3) })); o.add(e) }
    else { const a = itemMesh(m.k, this.shotItem, this.shotMat); if (a) { a.scale.setScalar(0.5); o.add(a) } }
    o.scale.setScalar(this.S); g.r.models.add(o)
    this.shots.set(m.id, { k: m.k, o, x: m.x, y: m.y, z: m.z, vx: m.vx, vy: m.vy, vz: m.vz, t: 0, stuck: 0 })
    if (m.pid !== g.session.pid) sound.fx(m.k === 'arrow' ? 'twang' : 'throw', m)
  }
  land(m: any) {
    const s = this.shots.get(m.id), g = this.g
    if (!s) return
    if (m.x === undefined) { this.lose(m.id); return }
    s.x = m.x; s.y = m.y; s.z = m.z
    const P = { x: m.x, y: m.y, z: m.z }
    if (s.k === 'arrow') { sound.fx(m.on === 'block' ? 'arrow' : 'smack', P); if (m.on === 'block') { s.stuck = 0.01; return } }
    else if (s.k === 'egg' || s.k === 'snowball') { sound.block(s.k === 'egg' ? 'ceramic' : 'snow', 'dig', P); g.parts.emit(m.x, m.y, m.z, s.k === 'egg' ? [245, 230, 180] : [245, 250, 255], 9, 0.12, 1.8, 0.08) }
    else if (s.k === 'blink_shard') { sound.fx('blink', P); g.parts.emit(m.x, m.y + 0.6, m.z, [90, 220, 240], 26, 0.5, 1, 0.09, 1.7) }
    else if (s.k === 'ember') { sound.fx('hiss', P, 0.6); g.parts.emit(m.x, m.y, m.z, [255, 150, 50], 12, 0.2, 2, 0.09, 2) }
    this.lose(m.id)
  }
  private lose(id: number) { const s = this.shots.get(id); if (s) { freeMesh(s.o); this.shots.delete(id) } }
  private flying(dt: number) {
    const g = this.g
    for (const [id, s] of this.shots) {
      s.t += dt
      if (s.stuck) { s.stuck += dt; if (s.stuck > 12) { this.lose(id); continue } }
      else {
        const drag = Math.pow(fluidAt(this.w, s.x, s.y, s.z) ? 0.55 : 0.99, dt * 20)
        s.vy -= (GRAV[s.k] ?? 12) * this.S * dt; s.vx *= drag; s.vy *= drag; s.vz *= drag; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt
        if (s.t > 32) { this.lose(id); continue }
        if (s.k === 'ember' && Math.random() < 0.6) g.parts.emit(s.x, s.y, s.z, [255, 140, 40], 1, 0.08, 0.6, 0.08, 2)
        if (s.k === 'charge' && Math.random() < 0.7) g.parts.emit(s.x, s.y + 0.15, s.z, [255, 210, 120], 1, 0.03, 1, 0.05, 2)
        if (s.k === 'blink_shard' && Math.random() < 0.5) g.parts.emit(s.x, s.y, s.z, [90, 220, 240], 1, 0.05, 0.4, 0.06, 1.6)
      }
      s.o.position.set(s.x, s.y, s.z)
      if (s.k === 'arrow') { s.o.rotation.set(-Math.atan2(s.vy, Math.hypot(s.vx, s.vz)), Math.atan2(s.vx, s.vz), 0, 'YXZ') } else { s.o.rotation.x += dt * 7; s.o.rotation.y += dt * 5 }
      const L = g.lightAt(s.x, s.y, s.z)
      ;(this.shotMat.uniforms.uLight.value as THREE.Vector2).set(L[0], L[1]); (this.shotItem.uniforms.uHeldLight.value as THREE.Vector2).set(L[0], L[1])
    }
  }
  /** TNT burning down, flashing faster and faster. */
  private fuses = new Map<number, { o: THREE.Group; glow: THREE.Mesh; x: number; y: number; z: number; vy: number; t: number; fuse: number }>()
  prime(m: any) {
    const o = new THREE.Group(), b = new THREE.Mesh(quadGeometry(blockMesh(B.tnt)), this.shotFuse), glow = new THREE.Mesh(new THREE.BoxGeometry(1.012, 1.012, 1.012), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false }))
    b.position.set(-0.5, 0, -0.5); b.frustumCulled = false; glow.position.y = 0.5; o.add(b, glow); this.g.r.models.add(o)
    this.fuses.set(m.id, { o, glow, x: m.x, y: m.y, z: m.z, vy: 2.4, t: 0, fuse: m.fuse }); sound.fx('fuse', m)
  }
  private fusing(dt: number) {
    for (const [id, q] of this.fuses) {
      q.t += dt
      if (q.t > q.fuse) { q.o.removeFromParent(); (q.o.children[0] as THREE.Mesh).geometry.dispose(); q.glow.geometry.dispose(); (q.glow.material as THREE.Material).dispose(); this.fuses.delete(id); continue }
      fallBody(this.w, q, dt)
      const left = q.fuse - q.t, L = this.g.lightAt(q.x, q.y + 0.6, q.z)
      q.glow.visible = Math.floor(q.t * (left < 1.2 ? 10 : 4)) % 2 === 0
      q.o.scale.setScalar(left < 0.3 ? 1 + (0.3 - left) * 0.7 : 1); q.o.position.set(q.x, q.y, q.z); (this.shotFuse.uniforms.uHeldLight.value as THREE.Vector2).set(L[0], L[1])
      if (Math.random() < dt * 24) this.g.parts.emit(q.x, q.y + 1.08, q.z, [255, 200, 90], 1, 0.05, 1.6, 0.06, 1.8)
    }
  }
  /** Sand and gravel start to fall: `[x, from, to, z, state…]`. The world already holds them at the bottom. */
  fall(list: number[][]) {
    for (const [x, y0, y1, z, ...states] of list.slice(0, 160)) {
      if (!states.length || Math.hypot(x - this.g.p.body.x, z - this.g.p.body.z) > 64) continue
      states.forEach((s, i) => {
        const m = new THREE.Mesh(quadGeometry(blockMesh(s)), this.shotFall); m.frustumCulled = false; this.g.r.models.add(m)
        this.falls.push({ m, x, z, y: y0 + i, to: y1 + i, v: 0, states: [s] }); this.held.set(posKey(x, y1 + i, z), [x, y1 + i, z])
      })
    }
  }
  /** The change as it should be drawn right now, with blocks still in the air left out. */
  mask(b: Batch): Batch {
    if (!this.held.size) return b
    let hit = false; forBatch(b, (x, y, z, s) => { if (s && this.held.has(posKey(x, y, z))) hit = true })
    if (!hit) return b
    const q = new BatchBuilder(); forBatch(b, (x, y, z, s) => q.set(x, y, z, s && this.held.has(posKey(x, y, z)) ? AIR : s)); return q.build()
  }
  /** Shows new blocks at once, for the few frames until the chunk around them has been rebuilt. */
  private fresh: { n: number; m: THREE.Mesh }[] = []
  private freshMat: THREE.RawShaderMaterial | null = null
  preview(b: Batch, n: number) {
    if (batchSize(b) > 4) return
    forBatch(b, (x, y, z, s) => {
      const d = defOf(s), e = this.g.p.body
      if (!s || d.tint || !['cube', 'log', 'slab', 'stairs', 'slope'].includes(d.shape) || Math.hypot(x - e.x, y - e.y, z - e.z) > 12 * this.g.scale) return
      const mat = (this.freshMat ??= this.g.r.itemMaterial(false, false, true)), m = new THREE.Mesh(quadGeometry(blockMesh(s)), mat), L = [0, 0]
      for (const [i, j, k] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) { const l = this.g.lightAt(x + i + 0.5, y + j + 0.5, z + k + 0.5); L[0] = Math.max(L[0], l[0]); L[1] = Math.max(L[1], l[1]) }
      ;(mat.uniforms.uHeldLight.value as THREE.Vector2).set(L[0], L[1])
      m.frustumCulled = false; m.position.set(x, y, z); this.g.r.models.add(m); this.fresh.push({ n, m })
    })
  }
  shown(n: number) { if (this.fresh.length) this.fresh = this.fresh.filter((f) => { if (f.n > n) return true; freeMesh(f.m); return false }) }
  private falling(dt: number) {
    if (!this.falls.length) return
    const done = new BatchBuilder(), g = this.g
    let n = 0
    this.falls = this.falls.filter((f) => {
      f.v = Math.min(40, f.v + 28 * dt); f.y -= f.v * dt
      if (f.y > f.to) { f.m.position.set(f.x, f.y, f.z); return true }
      freeMesh(f.m); this.held.delete(posKey(f.x, f.to, f.z)); done.set(f.x, f.to, f.z, this.w.get(f.x, f.to, f.z)); n++
      if (n < 4) { const d = defOf(f.states[0]); sound.block(d.sound, 'place', { x: f.x, y: f.to, z: f.z }) }
      return false
    })
    if (n) { const b = done.build(); this.preview(b, g.stream.edit(b)) }
    const f = this.falls[0]; if (f) { const L = g.lightAt(f.x, f.y + 1, f.z); (this.shotFall.uniforms.uHeldLight.value as THREE.Vector2).set(L[0], L[1]) }
  }

  // ------------------------------------------------------------ every frame
  update(dt: number, now: number) {
    this.creatures(dt, now); this.players(dt, now); this.flying(dt); this.fusing(dt); this.falling(dt)
    this.dust = this.dust <= 0 ? 0.05 : this.dust - dt
  }
  /** The creature or player under the crosshair, no further than `max` blocks. */
  target(max: number): Target | null {
    const g = this.g, f = g.p.forward(), o = [g.p.body.x, g.p.eye, g.p.body.z], d = [f.x, f.y, f.z]
    let best: Target | null = null
    const test = (x: number, y: number, z: number, r: number, h: number, make: () => Omit<Target, 'dist' | 'x' | 'y' | 'z'>) => {
      let a = 0, b = best?.dist ?? max
      for (const [i, lo, hi] of [[0, x - r, x + r], [1, y, y + h], [2, z - r, z + r]]) { if (Math.abs(d[i]) < 1e-6) { if (o[i] < lo || o[i] > hi) return; continue } let t0 = (lo - o[i]) / d[i], t1 = (hi - o[i]) / d[i]; if (t0 > t1) [t0, t1] = [t1, t0]; a = Math.max(a, t0); b = Math.min(b, t1); if (a > b) return }
      best = { ...make(), x: o[0] + d[0] * a, y: o[1] + d[1] * a, z: o[2] + d[2] * a, dist: a }
    }
    for (const [id, a] of this.mobs) if (a.gone < 0 && id !== g.p.ride?.id) { const k = (a.flags & M.baby ? 0.55 : 1) * this.S, D = a.c.def; test(a.x, a.y, a.z, (D.w / 2) * k + 0.08, D.h * k + 0.08, () => ({ kind: 'mob', id, name: a.c.kind })) }
    for (const [pid, q] of this.others) if (pid !== g.session.pid && q.fig.root.visible && !q.dead) test(q.x, q.y, q.z, 0.34 * this.S * q.size, 1.8 * this.S * q.size, () => ({ kind: 'player', id: pid, name: g.session.players.get(pid)?.name ?? '' }))
    return best
  }
  /** Is something hostile this close? */
  danger(r: number) { const b = this.g.p.body; for (const a of this.mobs.values()) if (a.gone < 0 && (MOB.get(a.c.kind)?.mood === 'hostile' || a.flags & M.angry) && Math.hypot(a.x - b.x, a.z - b.z) < r && Math.abs(a.y - b.y) < 6) return true; return false }
  /** Leaves rafts and creatures alone but forgets everything in the air, for a new world. */
  clear() { for (const id of [...this.mobs.keys()]) this.drop(id); for (const id of [...this.shots.keys()]) this.lose(id); for (const f of this.falls) freeMesh(f.m); this.falls = []; this.held.clear() }
  dispose() { this.clear(); for (const o of this.others.values()) this.free(o); this.others.clear() }
}
