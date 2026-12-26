import * as THREE from 'three'
import { B, BOXES, BURN, DIR6, defOf, dyedAs, isLava, isWater, SOLID, variantOf } from '../content/blocks'
import { breakTime, dropsOf, mineOf } from '../content/survival'
import { isBits } from '../engine/fine'
import { fluidAt, overlaps, type Hit } from '../engine/physics'
import { BatchBuilder, posKey } from '../engine/world'
import { flood } from './editor/ops'
import { TANK } from '../works/power'
import type { Person } from '../net/codec'
import { F } from '../net/session'
import { BED_HEAD, turn } from '../net/use'
import { sound } from './audio'
import { dustAt } from '../weapons/nuke'
import { throwable } from './guns'
import type { Target } from './cast'
import type { Game } from './game'
import { hud, toast } from './hud.svelte'
import { ARMOR0 } from './inventory'
import { itemInfo, raftWood, SMELT } from './items'
import { breakCells } from './placing'

const HOSTILE = new Set(['mob', 'arrow', 'blast', 'ember'])
const CAUSE: Record<string, string> = { fall: 'fell from a high place', crash: 'did not survive the crash', drown: 'drowned', lava: 'tried to swim in lava', fire: 'burned to a crisp', cactus: 'hugged a cactus', wall: 'was squeezed into a wall', hunger: 'starved', blast: 'was blown up', void: 'fell out of the world', campfire: 'stood in a campfire', kill: 'gave up', nuke: 'was caught in a nuclear blast', rays: 'died of radiation' }

/** Health, hunger and everything a player does with their hands in survival. Each player's own game decides about their own body. */
/** Sparks where a blow meets the blade. */
const g0 = (g: Game, f: { x: number; y: number; z: number }) => g.parts.emit(g.p.body.x + f.x * 0.7, g.p.eye - 0.25, g.p.body.z + f.z * 0.7, [255, 226, 150], 7, 0.12, 2, 0.06, 2.2)
export class Survive {
  hp = 20; food = 20; sat = 5; air = 15
  private tired = 0; private regenT = 0; private starveT = 0; private fireT = 0; private burnT = 0; private airT = 0; private safeT = 0; private lastHit = 0
  fire = 0
  effects = new Map<string, number>()
  dead = false
  asleep: { x: number; y: number; z: number; t: number } | null = null
  spawn: [number, number, number] | null = null
  /** Block being dug, and how far along it is (0–1). */
  dig: { x: number; y: number; z: number; s: number; at: number; id: string } | null = null
  private crack: THREE.Mesh; private crackTex: THREE.CanvasTexture[]
  private rest = 0; private chipT = 0
  /** What the right hand is busy with, and for how long. */
  using: { kind: 'eat' | 'bow' | 'guard' | 'spy'; t: number; slot: number; id: string } | null = null
  private cool = 9; private hurtAt = -9
  bob: { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; bite: number; wet: boolean } | null = null
  private line: THREE.Line; private cork: THREE.Mesh

  constructor(private g: Game) {
    this.crackTex = cracks(!!g.r.pack)
    this.crack = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ map: this.crackTex[0], transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, blending: THREE.MultiplyBlending, premultipliedAlpha: true }))
    this.crack.visible = false; this.crack.renderOrder = 9; g.r.root.add(this.crack)
    this.line = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(39), 3)), new THREE.LineBasicMaterial({ color: 0x20242c })); this.line.frustumCulled = false; this.line.visible = false; g.r.root.add(this.line)
    this.cork = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.14), new THREE.MeshBasicMaterial({ color: 0xd8453c })); this.cork.visible = false; g.r.root.add(this.cork)
  }
  /** Survival rules apply to this player right now. */
  get on() { return this.g.mode === 'survival' }
  get diff(): number { return this.g.rules.diff ?? 2 }
  private get w() { return this.g.session.world }

  load(p: Person | undefined) {
    this.hp = p?.hp ?? 20; this.food = p?.food ?? 20; this.sat = p?.sat ?? 5; this.spawn = p?.spawn ?? null
    if (this.hp <= 0) { this.hp = 20; this.food = 20; this.sat = 5 }
    this.show()
  }
  armor() { let a = 0, t = 0; for (let i = 0; i < 4; i++) { const s = this.g.inv.slots[ARMOR0 + i], d = s && itemInfo(s.id); if (d) { a += d.armor ?? 0; t += d.tough ?? 0 } } return [a, t] }
  show() { hud.hp = this.hp; hud.food = this.food; hud.sat = this.sat; hud.air = this.air; hud.armor = this.armor()[0]; hud.burning = this.fire > 0; hud.effects = [...this.effects.keys()] }

  // ------------------------------------------------------------ getting hurt
  /** `kx`, `kz` is the direction of the push. Returns whether anything happened. */
  hurt(n: number, kind: string, o: { pierce?: number; kx?: number; kz?: number; kb?: number; by?: string; fire?: number; from?: [number, number]; effect?: [string, number] } = {}): boolean {
    const now = performance.now() / 1000, b = this.g.p.body
    if (this.dead || !this.on || n <= 0) return false
    if ((kind === 'lava' || kind === 'fire' || kind === 'campfire' || kind === 'ember') && this.effects.has('fireproof')) return false
    if (HOSTILE.has(kind)) { if (this.diff === 0) return false; if (kind !== 'blast' || o.by) n = this.diff === 1 ? Math.min(n / 2 + 1, n) : this.diff === 3 ? n * 1.5 : n }
    // A raised shield stops what comes from the front.
    if (this.using?.kind === 'guard' && this.using.t > 0.15 && o.from) {
      const dx = o.from[0] - b.x, dz = o.from[1] - b.z, f = this.g.p.forward(), l = Math.hypot(dx, dz) || 1
      const sword = itemInfo(this.using.id)?.kind === 'sword'
      if (sword && (dx * f.x + dz * f.z) / l > 0.1) { n = Math.max(0.5, n * 0.5); if (o.kb) o = { ...o, kb: o.kb * 0.5 }; this.wearSlot(this.using.slot, 1); sound.fx('parry'); g0(this.g, f) }
      else if (kind === 'shot' && o.pierce && (dx * f.x + dz * f.z) / l > 0.1) { n *= 0.5; this.wearSlot(this.using.slot, 2); sound.fx('shield') }
      else if ((dx * f.x + dz * f.z) / l > 0.1) { if (n >= 3) this.wearSlot(this.using.slot, 1 + Math.floor(n)); sound.fx('shield'); if (o.kb) { b.vx += (o.kx ?? 0) * 2; b.vz += (o.kz ?? 0) * 2 } return false }
    }
    // Bullets come faster than blows, and every one of them counts.
    if (kind === 'shot') { this.lastHit = Math.max(n, now - this.hurtAt < 0.5 ? this.lastHit : 0); this.hurtAt = now } else if (now - this.hurtAt < 0.5) { if (n <= this.lastHit) return false; const x = n; n -= this.lastHit; this.lastHit = x } else { this.lastHit = n; this.hurtAt = now }
    if (!['fall', 'drown', 'hunger', 'void', 'fire', 'wall', 'kill', 'rays'].includes(kind)) {
      const [a0, t] = this.armor(), a = o.pierce ? a0 * 0.35 : a0
      if (a) { const r = n; n *= 1 - Math.min(20, Math.max(a / 5, a - (4 * n) / (t + 8))) / 25; for (let i = 0; i < 4; i++) if (this.g.inv.slots[ARMOR0 + i]) this.wearSlot(ARMOR0 + i, Math.max(1, Math.floor(r / 4))) }
    }
    this.hp = Math.max(0, this.hp - n); this.exhaust(0.1); this.rest = 0
    if (o.kb) { const k = 7 * o.kb; b.vx = b.vx * 0.5 + (o.kx ?? 0) * k; b.vz = b.vz * 0.5 + (o.kz ?? 0) * k; b.vy = Math.max(b.vy, Math.min(7, 5.2 * Math.min(1.3, o.kb))); b.ground = false }
    if (o.fire) this.fire = Math.max(this.fire, o.fire)
    if (o.effect) this.effect(...o.effect)
    hud.hurt = Date.now(); this.g.shake = Math.min(1, 0.3 + n * 0.08); sound.fx('hurt'); this.g.session.send({ t: 'ouch' })
    if (this.using?.kind === 'eat') this.using = null
    if (this.asleep) this.wake()
    if (this.hp <= 0) this.die(kind, o.by)
    this.show()
    return true
  }
  /** Radiation taken in, 0 to 100, and how much of it there is right here once walls and roofs have kept some out. */
  dose = 0; exposed = 0; private rayT = 0; private lookT = 0; private cover = 1
  irradiate(n: number) { if (this.on && !this.dead) this.dose = Math.min(100, this.dose + n * this.suit() * (this.effects.has('iodine') ? 0.6 : 1)) }
  /** How much gets through what somebody wears. */
  private suit() { let n = 0; for (let i = 0; i < 4; i++) if (this.g.inv.slots[ARMOR0 + i]?.id.startsWith('hazmat_')) n++; return n === 4 ? 0.05 : 1 - n * 0.2 }
  private rays(dt: number) {
    const g = this.g, b = g.p.body, S = g.session
    if ((this.lookT -= dt) <= 0) {
      this.lookT = 0.5; const n = S.dust.length ? dustAt(S.dust, b.x, b.z) : 0; let c = 1
      if (n > 0.01) { const x = Math.floor(b.x), y = Math.floor(b.y + 1.5), z = Math.floor(b.z); for (let i = 1; i < 40 && c > 0.02; i++) { const s = this.w.get(x, y + i, z); if (SOLID[s]) c *= defOf(s).sound === 'leaves' || defOf(s).sound === 'glass' ? 0.85 : c === 1 ? 0.4 : 0.7 } if (g.p.deck && c === 1) c = 0.6 }
      this.cover = n * c
    }
    this.exposed = this.cover; const got = this.exposed > 0.02 ? this.exposed * this.suit() * (this.effects.has('iodine') ? 0.4 : 1) * 2.1 : 0
    this.dose = Math.max(0, Math.min(100, this.dose + (got - (got < 0.1 ? (this.effects.has('iodine') ? 1 : 0.3) : 0)) * dt)); const d = Math.round(this.dose); if (d !== hud.dose) hud.dose = d
    if (this.dose > 40 && this.diff > 0) { this.rayT += dt; if (this.rayT > (this.dose > 95 ? 1 : this.dose > 70 ? 2.2 : 5)) { this.rayT = 0; this.hurt(this.dose > 95 ? 2 : 1, 'rays') } } else this.rayT = 0
  }
  effect(k: string, sec: number) { if (k === 'iodine') this.dose = Math.max(0, this.dose - 60); if (k === 'cure') this.effects.clear(); else this.effects.set(k, Math.max(this.effects.get(k) ?? 0, sec)); this.show() }
  private wearSlot(i: number, n: number) { if (this.g.inv.wear(i, n)) sound.fx('snap') }
  exhaust(n: number) { this.tired += n }
  tire(n: number) { if (this.g.mode === 'survival') this.tired += n }
  end() { if (this.on && !this.dead) this.die('order') }
  private die(kind: string, by?: string) {
    const g = this.g, b = g.p.body
    this.dead = true; this.using = null; this.dig = null; this.reel(); g.dismount(); this.fire = 0; this.effects.clear()
    if (hud.screen === 'inventory') g.closeInv()
    if (!g.rules.keepInv && g.rules.graves !== false) {
      // Everything waits in a gravestone. Whoever runs the world finds the place for it.
      const items = g.inv.bury()
      if (items.some((s) => s)) g.session.send({ t: 'grave', items, x: b.x, y: b.y, z: b.z, yaw: g.p.yaw })
    } else if (!g.rules.keepInv) {
      const list = g.inv.spill().map((s) => ({ id: s.id, n: s.n, w: s.w, x: b.x, y: b.y + 0.8, z: b.z, vx: (Math.random() - 0.5) * 5, vy: 2 + Math.random() * 3, vz: (Math.random() - 0.5) * 5 }))
      if (list.length) g.session.send({ t: 'drop', list })
    }
    const cause = by ? `was ${kind === 'arrow' || kind === 'shot' ? 'shot' : kind === 'blast' || kind === 'nuke' ? 'blown up' : 'beaten'} by ${by}` : CAUSE[kind] ?? 'died'
    g.session.send({ t: 'died', text: `${g.session.me.name} ${cause}` })
    hud.death = `You ${cause.replace(/^was /, 'were ')}`; g.open('dead'); sound.fx('die'); g.keep(true)
  }
  respawn() {
    const g = this.g
    this.dose = this.exposed = 0; hud.dose = 0; this.dead = false; this.hp = 20; this.food = 20; this.sat = 5; this.air = 15; this.tired = 0; this.hurtAt = performance.now() / 1000 + 2
    if (this.spawn && this.w.has(this.spawn[0], this.spawn[2]) && !defOf(this.w.get(...this.spawn)).shape.startsWith('bed')) { this.spawn = null; toast('Your bed is gone') }
    if (this.spawn) { g.p.put(this.spawn[0] + 0.5, this.spawn[1] + 0.6, this.spawn[2] + 0.5); g.settle() } else g.toSpawn()
    this.show(); g.resume(); g.keep(true)
  }

  // ------------------------------------------------------------ every frame
  tick(dt: number) {
    const g = this.g, p = g.p, b = p.body, now = performance.now() / 1000
    this.cool += dt
    this.bobbing(dt)
    if (this.asleep) { this.asleep.t += dt; hud.sleep = Math.min(1, this.asleep.t / 2) }
    for (const [k, t] of this.effects) { if (t - dt <= 0) { this.effects.delete(k); this.show() } else this.effects.set(k, t - dt) }
    if (!this.on) { this.fire = 0; this.dose = 0; this.exposed = g.session.dust.length ? dustAt(g.session.dust, b.x, b.z) : 0; if (hud.dose) hud.dose = 0; if (hud.hp !== 20 || hud.food !== 20) { this.hp = this.food = 20; this.show() } return }
    if (this.dead) return
    const hungry = g.rules.hunger !== false && this.diff > 0, v = p.speed
    // ---- tiredness
    if (hungry) {
      if (p.swim || p.wet >= 2) this.tired += v * dt * 0.01
      else if (p.sprint && b.ground) this.tired += v * dt * 0.075
      if (this.effects.has('hunger')) this.tired += dt * 0.1
      if (this.tired > 4) { this.tired -= 4; if (this.sat > 0) this.sat = Math.max(0, this.sat - 1); else this.food = Math.max(0, this.food - 1); this.show() }
    } else { this.food = Math.min(20, this.food + dt); this.tired = 0 }
    // ---- healing and starving
    this.regenT += dt
    if (this.hp < 20) {
      const quick = this.food >= 20 && this.sat > 0 && hungry, wait = this.effects.has('regen') ? 1.2 : !hungry ? 2 : quick ? 0.8 : 4
      if (this.regenT > wait && (this.food >= 18 || this.effects.has('regen') || !hungry)) {
        // Healing is paid for in food: half a heart costs about what running sixty metres does.
        const n = quick && !this.effects.has('regen') ? Math.min(6, this.sat) / 6 : 1
        this.regenT = 0; this.hp = Math.min(20, this.hp + n); if (hungry && !this.effects.has('regen')) this.tired += (quick ? 4 : 6) * n; this.show()
      }
    } else this.regenT = 0
    if (this.food <= 0) { this.starveT += dt; if (this.starveT > 4) { this.starveT = 0; if (this.hp > (this.diff === 1 ? 10 : this.diff === 2 ? 1 : 0)) this.hurt(1, 'hunger') } } else this.starveT = 0
    // ---- breath
    if (p.wet === 3) { this.air = Math.max(0, this.air - dt); if (this.air <= 0) { this.airT += dt; if (this.airT > 1) { this.airT = 0; this.hurt(2, 'drown') } } } else this.air = Math.min(15, this.air + dt * 4)
    if (Math.ceil(this.air * 10) !== Math.ceil(hud.air * 10)) hud.air = this.air
    // ---- heat
    if (p.lava) { this.fire = 15; this.burnT += dt; if (this.burnT > 0.5) { this.burnT = 0; this.hurt(4, 'lava') } }
    else if (this.fire > 0) { if (p.wet || (g.r.weather === 'rain' && g.lightAt(b.x, b.y + 1.9, b.z)[0] > 0.95)) { this.fire = 0; sound.fx('hiss'); this.show() } else { this.fire -= dt; this.fireT += dt; if (this.fireT > 1) { this.fireT = 0; this.hurt(1, 'fire') } if (this.fire <= 0) this.show() } }
    if (this.effects.has('fireproof')) this.fire = 0
    this.rays(dt)
    // ---- things that sting
    if ((this.safeT += dt) > 0.25) {
      this.safeT = 0
      const r = b.w / 2 + 0.06, X = [Math.floor(b.x - r), Math.floor(b.x + r)], Z = [Math.floor(b.z - r), Math.floor(b.z + r)]
      let cactus = false, camp = false, burning = false
      for (let y = Math.floor(b.y - 0.05); y <= Math.floor(b.y + b.h - 0.1); y++) for (const x of X) for (const z of Z) { const k = defOf(this.w.get(x, y, z)); if (k.shape === 'cactus') cactus = true; if (k.shape === 'campfire' && b.y - y < 0.5) camp = true; if (k.shape === 'fire' && b.y - y < 0.85) burning = true }
      if (cactus) this.hurt(1, 'cactus'); if (camp) this.hurt(1, 'campfire'); if (burning && !this.effects.has('fireproof')) { this.fire = Math.max(this.fire, 8); this.hurt(1, 'fire') }
      if (!p.ride && !this.asleep && overlaps(this.w, b.x, b.y + p.eyeY - 0.12, b.z, 0.1, 0.2) && SOLID[this.w.get(Math.floor(b.x), Math.floor(b.y + p.eyeY), Math.floor(b.z))]) this.hurt(1, 'wall')
      if (b.y < 0.2 && this.w.def.type === 'standard') this.hurt(4, 'void')
    }
    this.rest += dt; void now
  }
  landed(m: number, how = 'fall') {
    const b = this.g.p.body, under = defOf(this.w.get(Math.floor(b.x), Math.floor(b.y - 0.2), Math.floor(b.z)))
    if (under.key === 'farmland' && m > 0.7 && this.g.session.can) { const q = new BatchBuilder(this.w); q.set(Math.floor(b.x), Math.floor(b.y - 0.2), Math.floor(b.z), B.dirt); this.g.session.edit(q.build(this.w)) }
    let n = Math.floor(m - 3 + 0.001)
    if (this.g.rules.falls === false) return
    if (under.key === 'hay' || under.base === 'hay') n = Math.floor(n * 0.2); else if (under.shape === 'bed' || under.shape === 'bed2' || under.sound === 'leaves' || under.key === 'snow' || under.sound === 'cloth') n = Math.floor(n * 0.5)
    if (n > 0 && this.on) { this.hurt(n, how); if (how === 'fall') sound.fx('thud') }
  }

  // ------------------------------------------------------------ digging
  private holding() { const s = this.g.inv.held, i = s ? itemInfo(s.id) : undefined; return { kind: i?.kind, tier: i?.tier } }
  /** Called while the left button is down over a block. */
  digging(dt: number, h: Hit | null) {
    const g = this.g
    if (!h || !g.session.can || this.using) return this.stopDig()
    const id = g.inv.held?.id ?? ''
    if (this.rest0 > 0) { this.rest0 -= dt; return }
    if (!this.dig || this.dig.x !== h.x || this.dig.y !== h.y || this.dig.z !== h.z || this.dig.s !== h.state || this.dig.id !== id) { this.dig = { x: h.x, y: h.y, z: h.z, s: h.state, at: 0, id }; this.chipT = 0.2 }
    const d = defOf(this.g.tiny.material(h)), T = breakTime(d, this.holding(), { water: g.p.wet === 3, air: !g.p.body.ground && !g.p.flying && !g.p.wet && !g.p.climb })
    if (T === Infinity || g.grave(h)) { this.dig.at = 0; g.swing(); return }
    g.swing()
    this.dig.at += T ? dt / T : 1
    this.chipT += dt
    if (this.chipT > 0.22) { this.chipT = 0; sound.block(d.sound, 'dig', { x: h.x + 0.5, y: h.y + 0.5, z: h.z + 0.5 }); g.parts.chip(h.x, h.y, h.z, h.dir, d.shape === defOf(h.state).shape ? h.state : g.tiny.material(h), Math.max(0.25, g.lightAt(h.px, h.py + 0.1, h.pz)[0])) }
    if (this.dig.at >= 1) { this.finish(h); this.stopDig(); if (T > 0.05) this.rest0 = 0.25 }
  }
  private rest0 = 0
  stopDig() { this.dig = null }
  private finish(h: Hit) {
    const g = this.g, w = this.w, hold = this.holding(), d = defOf(g.tiny.material(h)), cells = breakCells(w, h.x, h.y, h.z), hot = hold.tier === 'emberite' && hold.kind !== 'hoe' && hold.kind !== 'sword'
    const q = new BatchBuilder(w); for (const c of cells) q.set(...c)
    const list: { id: string; n: number; w?: number; x: number; y: number; z: number; vx: number; vy: number; vz: number }[] = [], add = (id: string, n: number, x: number, y: number, z: number, wear?: number) => list.push({ id, n, w: wear, x: x + 0.5, y: y + 0.35, z: z + 0.5, vx: (Math.random() - 0.5) * 2.4, vy: 2.2, vz: (Math.random() - 0.5) * 2.4 })
    let one = false
    for (const [x, y, z] of cells) {
      const s = w.get(x, y, z)
      if (cells.length > 1 && one) continue
      const got = isBits(s) ? g.tiny.loot(x, y, z, hold) : dropsOf(cells.length > 1 ? h.state & ~(['bed'].includes(d.shape) ? 4 : ['door1', 'tall'].includes(d.shape) ? (d.shape === 'tall' ? 1 : 16) : 0) : s, hold)
      for (const [id, n] of got) { const sm = hot && SMELT[id] && !['charcoal'].includes(SMELT[id]) ? SMELT[id] : id; add(sm, n, h.x, h.y, h.z) }
      if (cells.length > 1) one = true
    }
    if (BOXES.has(d.key)) g.session.send({ t: 'spillbox', x: h.x, y: h.y, z: h.z })
    const own = g.session.metaAt(h.x, h.y, h.z), flag = own?.flag ?? own?.shell; if (flag) add(flag, 1, h.x, h.y, h.z)
    if (!g.session.edit(q.build(w))) return
    if (list.length) g.session.send({ t: 'drop', list })
    const m = mineOf(d)
    if (hold.tier || hold.kind === 'shears') { if (m.hard > 0 || hold.kind === 'shears') this.wearSlot(g.inv.selected, hold.kind === 'sword' ? 2 : 1) }
    this.exhaust(0.005); g.session.send({ t: 'dug', x: h.x, y: h.y, z: h.z, s: h.state })

  }
  /** Draws the cracks anew, after the texture pack changed. */
  /** Ten pictures of cracks, from a scratch to nearly through. */
  get crackMaps() { return this.crackTex }
  redo() { this.crackTex.forEach((t) => t.dispose()); this.crackTex = cracks(!!this.g.r.pack) }
  /** The cracks on the block being dug. */
  private crackShow() {
    const d = this.dig, on = !!d && d.at > 0.02
    this.crack.visible = on
    if (!on) return
    const b = [0, 0, 0, 16, 16, 16], q = this.g.boxOf(d!.x, d!.y, d!.z, d!.s) ?? b
    this.crack.scale.set((q[3] - q[0]) / 16 + 0.004, (q[4] - q[1]) / 16 + 0.004, (q[5] - q[2]) / 16 + 0.004)
    this.crack.position.set(d!.x + (q[0] + q[3]) / 32, d!.y + (q[1] + q[4]) / 32, d!.z + (q[2] + q[5]) / 32)
    ;(this.crack.material as THREE.MeshBasicMaterial).map = this.crackTex[Math.min(9, Math.floor(d!.at * 10))]
  }

  // ------------------------------------------------------------ fighting
  /** How recovered the arm is, 0–1. */
  get ready() { if (this.g.rules.combat === 'classic') return 1; return Math.min(1, this.cool * (itemInfo(this.g.inv.held?.id ?? '')?.rate ?? 4)) }
  strike(t: Target) {
    const g = this.g, p = g.p, i = itemInfo(g.inv.held?.id ?? ''), k = this.ready, f = p.forward(), h = Math.hypot(f.x, f.z) || 1
    if (g.rules.combat === 'classic' && this.cool < 0.12) return
    let dmg = (i?.dmg ?? 1) * (0.2 + 0.8 * k * k), kb = 1
    const crit = k > 0.9 && !p.body.ground && p.body.vy < 0 && !p.wet && !p.climb && !p.flying && !p.sprint
    if (crit) dmg *= 1.5
    if (p.sprint && k > 0.9) { kb = 1.7; p.sprint = false; p.body.vx *= 0.6; p.body.vz *= 0.6 }
    if (!this.on) dmg = Math.max(dmg, i?.dmg ?? 4)
    this.cool = 0
    g.session.send({ t: 'hit', [t.kind === 'mob' ? 'mob' : 'pid']: t.id, n: dmg, kx: f.x / h, kz: f.z / h, kb })
    sound.fx(crit ? 'crit' : k > 0.8 ? 'smack' : 'tap', { x: t.x, y: t.y, z: t.z })
    if (crit) g.parts.emit(t.x, t.y, t.z, [255, 236, 160], 10, 0.3, 3, 0.09, 1.5)
    this.exhaust(0.1)
    if (this.on && i?.dur && i.dmg) this.wearSlot(g.inv.selected, i.kind === 'sword' ? 1 : 2)
  }
  /** Any swing at the air also needs recovery. */
  miss() { if (this.g.rules.combat !== 'classic') this.cool = Math.min(this.cool, 0) }

  // ------------------------------------------------------------ holding the right button
  /** Whether a meal would do any good. */
  get hungry() { return this.on && this.food < 20 && this.g.rules.hunger !== false }
  /** A meal was just finished with the button still down, so the next one may follow. */
  more = false
  /** Starts eating, drawing, guarding or looking. */
  begin(slot: number): boolean {
    const g = this.g, s = g.inv.slots[slot], i = s && itemInfo(s.id)
    if (!s || !i || this.using) return false
    const go = (kind: 'eat' | 'bow' | 'guard' | 'spy') => { this.using = { kind, t: 0, slot, id: s.id }; return true }
    if (i.kind === 'food') { if (this.on && this.food >= 20 && !i.effect && g.rules.hunger !== false) return false; if (!this.on && !i.effect) return false; return go('eat') }
    if (i.kind === 'bow') { if (this.on && g.inv.has('arrow') < 0) { toast('You need arrows'); return true } return go('bow') }
    if (i.kind === 'shield') return go('guard')
    if (i.kind === 'sword' && g.rules.block !== false && slot === g.inv.selected) return go('guard')
    if (i.kind === 'spyglass') return go('spy')
    return false
  }
  hold(dt: number, down: boolean) {
    const u = this.using, g = this.g
    if (!u) return
    if (g.inv.slots[u.slot]?.id !== u.id) { this.using = null; return }
    u.t += dt
    if (!down) { if (u.kind === 'bow') this.loose(u.t); this.using = null; return }
    if (u.kind === 'eat') {
      if (Math.floor((u.t - dt) / 0.2) !== Math.floor(u.t / 0.2)) { sound.fx('munch'); const f = g.p.forward(); g.parts.crumbs(g.p.body.x + f.x * 0.4, g.p.eye - 0.18 + f.y * 0.4, g.p.body.z + f.z * 0.4, u.id, 3) }
      if (u.t >= 1.6) { this.eat(u.slot); this.using = null; this.more = true }
    }
  }
  /** Bow strength, 0–1. */
  get pull() { const u = this.using; return u?.kind === 'bow' ? Math.min(1, (u.t * u.t + u.t * 2) / 3) : 0 }
  private eat(slot: number) {
    const g = this.g, i = itemInfo(g.inv.slots[slot]!.id)!
    if (i.food) { this.food = Math.min(20, this.food + i.food[0]); this.sat = Math.min(this.food, this.sat + i.food[1]) }
    if (i.effect && (i.id !== 'chicken' || Math.random() < 0.3)) this.effect(...i.effect)
    if (this.on) { if (i.after) { const r = g.inv.turn(slot, i.after); if (r) g.throwItem(r.id, r.n) } else g.inv.use(slot) }
    sound.fx('burp'); this.show()
  }
  private loose(t: number) {
    const g = this.g, f = Math.min(1, (t * t + t * 2) / 3)
    if (f < 0.1) return
    const at = g.inv.has('arrow')
    if (this.on) { if (at < 0) return; g.inv.use(at); this.wearSlot(g.inv.selected, 1) }
    const d = g.p.forward(), v = 60 * f, u = v * g.scale, b = g.p.body
    g.session.send({ t: 'shoot', k: 'arrow', x: b.x + d.x * 0.3, y: g.p.eye - 0.1 + d.y * 0.3, z: b.z + d.z * 0.3, vx: d.x * u + b.vx, vy: d.y * u, vz: d.z * u + b.vz, n: 2 * (v / 20) * (f >= 1 ? 1.25 : 1), keep: this.on })
    sound.fx('twang')
  }

  // ------------------------------------------------------------ fishing
  cast() {
    const g = this.g, f = g.p.forward()
    if (this.bob) return this.pullIn()
    this.bob = { x: g.p.body.x + f.x * 0.5, y: g.p.eye - 0.1, z: g.p.body.z + f.z * 0.5, vx: f.x * 15 * g.scale, vy: (f.y * 15 + 3) * g.scale, vz: f.z * 15 * g.scale, t: 0, bite: 4 + Math.random() * 18 * (g.r.weather === 'rain' ? 0.6 : 1), wet: false }; sound.fx('cast')
  }
  private pullIn() {
    const g = this.g, b = this.bob!, late = b.t - b.bite
    if (b.wet && late > 0 && late < 1.1) {
      const r = Math.random(), P = (l: string[]) => l[Math.floor(Math.random() * l.length)], id = r < 0.55 ? 'trout' : r < 0.83 ? 'salmon' : r < 0.95 ? P(['stick', 'string', 'leather', 'bone', 'bowl', 'lily', 'rotten_flesh', 'clay_ball']) : P(['iron_nugget', 'gold_nugget', 'bow', 'spyglass', 'blink_shard', 'azurite', 'raw_emberite'])
      const left = g.inv.give(id, 1); if (left) g.throwItem(id, 1); toast(`Caught: ${itemInfo(id)!.name}`); sound.fx('splash', b); sound.ui('pop')
    } else if (b.wet && late <= 0) toast('Nothing yet. Wait for the bobber to dip')
    if (this.on) this.wearSlot(g.inv.selected, 1)
    this.reel()
  }
  reel() { if (this.bob) { this.bob = null; this.g.session.send({ t: 'bob' }) } }
  private bobbing(dt: number) {
    const b = this.bob, g = this.g
    this.crackShow()
    this.line.visible = this.cork.visible = !!b
    if (!b) return
    if (g.inv.held?.id !== 'fishing_rod' || Math.hypot(b.x - g.p.body.x, b.z - g.p.body.z) > 34 * g.scale) return this.reel()
    b.t += dt
    const f = fluidAt(this.w, b.x, b.y, b.z)
    if (f === 1) {
      if (!b.wet) { b.wet = true; b.t = 0; sound.fx('splash', b); g.session.send({ t: 'bob', x: b.x, y: b.y, z: b.z }) }
      const slow = 0.9 ** (dt * 60); b.vx *= slow; b.vz *= slow
      const late = b.t - b.bite, dip = late > 0 && late < 1.1
      if (late > 0 && late - dt <= 0) { sound.fx('splash', b); g.parts.emit(b.x, b.y + 0.1, b.z, [190, 220, 255], 10, 0.15, 3, 0.08, 1, 3, 'drop') }
      if (late > 1.1) b.bite = b.t + 4 + Math.random() * 15
      b.vy += ((dip ? -1.5 : 1.4) - b.vy) * Math.min(1, dt * 8)
    } else { b.vy -= (b.wet ? 6 : 20) * g.scale * dt }
    const s = this.w.get(Math.floor(b.x + b.vx * dt), Math.floor(b.y + b.vy * dt), Math.floor(b.z + b.vz * dt))
    if (SOLID[s]) { b.vx = b.vz = 0; b.vy = 0 } else { b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt }
    this.cork.position.set(b.x, b.y + 0.04, b.z)
    const y = g.p.yaw, S = g.p.S, from = new THREE.Vector3(g.p.body.x + (Math.cos(y) * 0.32 - Math.sin(y) * 0.75) * S, g.p.eye + 0.28 * S, g.p.body.z - (Math.sin(y) * 0.32 + Math.cos(y) * 0.75) * S), a = this.line.geometry.attributes.position as THREE.BufferAttribute
    for (let i = 0; i <= 12; i++) { const k = i / 12; a.setXYZ(i, from.x + (b.x - from.x) * k, from.y + (b.y + 0.1 - from.y) * k - Math.sin(k * Math.PI) * 0.5, from.z + (b.z - from.z) * k) }
    a.needsUpdate = true
  }

  // ------------------------------------------------------------ using things on the world
  /** Fills or empties a tank with a bucket. */
  private tank(slot: number, id: string, h: Hit): boolean {
    const g = this.g, key = defOf(h.state).key, engine = key === 'combustion_engine'; if (key !== 'tank' && !engine) return false
    const k = posKey(h.x, h.y, h.z), t = g.session.meta.get(k)?.tank, n = t?.[1] ?? 0, most = engine ? 4 : TANK, what = id.replace('_bucket', '')
    if (id === 'bucket') { if (n < 0.99 || engine) { toast(engine ? 'It takes fuel from a tank, or from a Fuel Bucket' : n > 0.01 ? 'Less than a bucket is left in it' : 'The tank is empty'); return true } if (this.on) { const r = g.inv.turn(slot, `${t![0]}_bucket`); if (r) g.throwItem(r.id, r.n) } g.session.send({ t: 'tank', k, what: t![0], n: -1 }); sound.fx('fill'); g.swing(); return true }
    if (!['oil', 'fuel', 'water'].includes(what) || (engine && what !== 'fuel')) { toast(engine ? 'It only takes fuel' : 'A tank holds water, oil or fuel'); return true }
    if (n > 0.01 && t![0] !== what) { toast(`There is ${t![0]} in it`); return true } if (n > most - 0.99) { toast('It is full'); return true }
    if (this.on) g.inv.turn(slot, 'bucket'); g.session.send({ t: 'tank', k, what, n: 1 }); sound.fx('pour'); g.swing(); return true
  }
  /** Items with a job of their own. True when something was done. */
  apply(slot: number, h: Hit | null, fresh: boolean): boolean {
    const g = this.g, s = g.inv.slots[slot], i = s && itemInfo(s.id), w = this.w, can = g.session.can, spend = () => { if (this.on) g.inv.use(slot) }
    if (!s || !i) return false
    const set = (x: number, y: number, z: number, st: number) => { const q = new BatchBuilder(w); q.set(x, y, z, st); return g.session.edit(q.build(w)) }
    const f = g.p.forward(), b = g.p.body
    switch (i.kind) {
      case 'food': if (i.state && h && defOf(h.state).key === 'farmland' && h.dir === 2) return this.sow(i.state, h, spend); return i.id === 'berries' && h && h.dir === 2 && ['grass', 'dirt', 'podzol', 'coarse', 'snowy_grass', 'moss'].includes(defOf(h.state).key) && g.p.crouch ? this.sow(i.state, h, spend) : false
      case 'seed': return !!h && this.sow(i.state, h, spend)
      case 'handbook': if (fresh) g.read(); return true
      case 'map': if (fresh) void g.readMap(spend); return true
      case 'rod': if (fresh) this.cast(); return true
      case 'hook': if (fresh) g.grapple.use(); return true
      case 'chute': if (fresh && !g.grapple.chute()) toast('Press jump while you fall to open it'); return true
      case 'armor': if (fresh) { const at = ARMOR0 + i.slot!, had = g.inv.slots[at]; g.inv.slots[at] = s; g.inv.slots[slot] = had; g.inv.changed(); sound.fx('equip') } return true
      case 'shell': return fresh && !g.p.crouch && throwable(i.id) ? g.guns.lob(slot) : throwable(i.id) && !g.p.crouch
      case 'throw': if (!fresh) return true; g.session.send({ t: 'shoot', k: i.id, x: b.x + f.x * 0.3, y: g.p.eye - 0.1, z: b.z + f.z * 0.3, vx: f.x * 24 * g.scale + b.vx, vy: (f.y * 24 + 2) * g.scale, vz: f.z * 24 * g.scale + b.vz, n: 0 }); spend(); sound.fx('throw'); return true
      case 'egg': if (h && fresh) { const n = side(h); g.session.send({ t: 'spawn', k: i.mob, x: h.x + n[0] + 0.5 + n[0] * (g.scale - 1) / 2, y: h.y + n[1], z: h.z + n[2] + 0.5 + n[2] * (g.scale - 1) / 2 }); spend() } return true
      case 'raft': {
        if (!fresh) return true
        const q = g.aim(6 * g.scale, false)
        if (q && isWater(q.state)) { g.session.send({ t: 'spawn', k: 'raft', v: raftWood(i.id), x: q.px, y: q.y + 0.9, z: q.pz, yaw: g.p.yaw }); spend(); sound.block('wood', 'place', q) } else toast('Launch it on water')
        return true
      }
      case 'bucket': {
        if (!fresh || !can) return true
        if (h && this.tank(slot, i.id, h)) return true
        if (i.id === 'oil_bucket' || i.id === 'fuel_bucket') { toast(i.id === 'oil_bucket' ? 'Pour it into a tank' : 'Pour it into a tank or a combustion engine'); return true }
        const liquid = i.id !== 'bucket', q = g.aim(5 * g.scale, !liquid ? false : true)
        if (!liquid) {
          if (!q || !(isWater(q.state) || isLava(q.state)) || variantOf(q.state)) return true
          const lava = isLava(q.state)
          if (set(q.x, q.y, q.z, 0)) { if (this.on) { const r = g.inv.turn(slot, lava ? 'lava_bucket' : 'water_bucket'); if (r) g.throwItem(r.id, r.n) } sound.fx(lava ? 'lava' : 'fill') }
          return true
        }
        if (!q) return true
        const d = defOf(q.state), into = d.shape === 'cross' || d.shape === 'fluid', n = into ? [0, 0, 0] : side(q), [x, y, z] = [q.x + n[0], q.y + n[1], q.z + n[2]], old = w.get(x, y, z)
        if ((!old || !SOLID[old]) && w.inside(x, y, z) && set(x, y, z, i.id === 'lava_bucket' ? B.lava : B.water)) { if (this.on) g.inv.turn(slot, 'bucket'); sound.fx(i.id === 'lava_bucket' ? 'lava' : 'pour') }
        return true
      }
      case 'shears': if (h && fresh && defOf(h.state).key === 'kapok_log') { g.session.send({ t: 'tap', x: h.x, y: h.y, z: h.z }); if (this.on) this.wearSlot(slot, 1); sound.block('wood', 'dig', h); g.swing(); return true } return false
      case 'dye': { // colors seats, wings, balloons and lamps; crouching, everything of the kind that hangs together
        if (!h || !fresh || !can) return false
        const hue = i.id.slice(4), to = dyedAs(h.state, hue); if (to === null) return false
        const id = h.state >> 6, list = g.p.crouch ? flood(w, [h.x, h.y, h.z], 2000, (q) => q >> 6 === id) : [[h.x, h.y, h.z] as [number, number, number]], q = new BatchBuilder(w), most = this.on ? s.n * 16 : 2000; let n = 0
        for (const c of list) { const old = w.get(...c), neu = dyedAs(old, hue)!; if (neu === old || n >= most) continue; q.set(...c, neu); n++ }
        if (!n || !g.session.edit(q.build(w))) return true
        if (this.on) g.inv.use(slot, Math.ceil(n / 16)); sound.block('cloth', 'place', h); g.swing(); return true
      }
      case 'hoe': if (h && h.dir !== 3 && can && ['grass', 'dirt', 'path', 'coarse', 'podzol'].includes(defOf(h.state).key) && !w.get(h.x, h.y + 1, h.z)) { set(h.x, h.y, h.z, B.farmland); if (this.on) this.wearSlot(slot, 1); sound.block('dirt', 'break', h); g.swing(); return true } return false
      case 'shovel': if (h && h.dir !== 3 && can && ['grass', 'dirt', 'podzol', 'coarse'].includes(defOf(h.state).key) && !w.get(h.x, h.y + 1, h.z)) { set(h.x, h.y, h.z, B.path); if (this.on) this.wearSlot(slot, 1); sound.block('dirt', 'break', h); g.swing(); return true } return false
      case 'meal': if (h && fresh) { g.session.send({ t: 'meal', x: h.x, y: h.y, z: h.z }); if (/sapling|wheat|carrots|potatoes|stem|berry_bush|grass|mushroom/.test(defOf(h.state).key)) { spend(); g.swing(); sound.fx('grow'); g.parts.emit(h.x + 0.5, h.y + 0.6, h.z + 0.5, [140, 230, 110], 12, 0.4, 1.2, 0.07, 1.4) } return true } return false
      case 'steel': {
        if (!h || !fresh) return false
        sound.fx('spark'); g.swing()
        if (defOf(h.state).key === 'tnt' && can) { g.session.send({ t: 'fuse', x: h.x, y: h.y, z: h.z }); if (this.on) this.wearSlot(slot, 1); return true }
        // A flame needs something to stand on or something to eat.
        const n = side(h), [x, y, z] = defOf(h.state).shape === 'cross' ? [h.x, h.y, h.z] : [h.x + n[0], h.y + n[1], h.z + n[2]], old = w.get(x, y, z)
        if (can && w.inside(x, y, z) && (!old || defOf(old).shape === 'cross') && (SOLID[w.get(x, y - 1, z)] || DIR6.some((d) => BURN[w.get(x + d[0], y + d[1], z + d[2]) >> 6])) && set(x, y, z, B.fire)) { if (this.on) this.wearSlot(slot, 1); g.parts.emit(x + 0.5, y + 0.2, z + 0.5, [255, 210, 120], 8, 0.2, 2, 0.06, 2.4) }
        return true
      }
    }
    return false
  }
  private sow(state: number, h: Hit, spend: () => void) {
    const w = this.w, crop = defOf(state).key !== 'berry_bush'
    if (h.dir !== 2 || w.get(h.x, h.y + 1, h.z) || !this.g.session.can || (crop && defOf(h.state).key !== 'farmland')) return false
    const q = new BatchBuilder(w); q.set(h.x, h.y + 1, h.z, state)
    if (this.g.session.edit(q.build(w))) { spend(); sound.block('plant', 'place', h); this.g.swing() }
    return true
  }

  // ------------------------------------------------------------ beds
  lie(x: number, y: number, z: number) {
    const g = this.g, h = g.hour(), s = this.w.get(x, y, z), v = variantOf(s), off = BED_HEAD[v & 3], wide = defOf(s).shape === 'bed2', S = g.p.S
    // where the head end is, and for wide beds how far the middle is from there
    const [hx, hz] = wide ? turn(-((v >> 2) & 1), 3 - (v >> 3), v & 3).map((q, i) => q + (i ? z : x)) : v & 4 ? [x, z] : [x + off[0], z + off[1]], mid = wide ? turn(0.5, 0, v & 3) : [0, 0]
    if (!this.spawn || this.spawn.join() !== [hx, y, hz].join()) { this.spawn = [hx, y, hz]; toast('You will wake up here from now on'); g.keep(true) }
    if (h > 5.6 && h < 18.8 && g.session.env.weather === 'clear') { toast('You can only sleep at night'); return }
    if (this.on && g.cast.danger(8)) { toast('You cannot sleep now. Something is prowling nearby'); return }
    g.p.flying = false
    this.asleep = { x: hx, y, z: hz, t: 0 }; g.p.put(hx + 0.5 + mid[0] - off[0] * 0.4 * S, y + (wide ? 0.85 : 0.6), hz + 0.5 + mid[1] - off[1] * 0.4 * S); g.p.yaw = Math.atan2(off[0], off[1]); g.p.pitch = 0.3; g.session.send({ t: 'sleep', on: true }); hud.sleep = 0.01
  }
  wake() { if (!this.asleep) return; const a = this.asleep; this.asleep = null; hud.sleep = 0; this.g.session.send({ t: 'sleep', on: false }); this.g.p.put(a.x + 0.5, a.y + 0.62, a.z + 0.5); this.g.p.free() }
  flags() { return (this.asleep ? F.sleep : 0) | (this.using?.kind === 'guard' ? F.guard : 0) | ((this.using && this.using.kind !== 'guard') || this.g.guns.shown ? F.using : 0) | (this.dead ? F.dead : 0) | (this.on ? F.survival : 0) | (this.fire > 0 ? F.fire : 0) }
  dispose() { this.crackTex.forEach((t) => t.dispose()) }
}
/** What each effect says when it is given with a command. */
export const EFFECTS = { regen: 'You heal quickly', swift: 'You run faster', fireproof: 'Fire cannot hurt you', hunger: 'Your stomach turns', venom: 'You are poisoned', iodine: 'Radiation does less to you', cure: 'You are cured of everything' }
export const side = (h: Hit) => [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]][h.dir]

/** Ten stages of cracks, spreading from the middle. */
function cracks(fine: boolean): THREE.CanvasTexture[] {
  let seed = 7
  const R = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  if (fine) { // thin lines that fork, open up and lose splinters
    const Z = 128, segs: [number, number, number, number, number, number][] = [], chips: [number, number, number, number][] = []
    const crack = (x: number, y: number, a: number, age: number, w: number, left: number) => {
      for (; left > 0 && x > -4 && y > -4 && x < Z + 4 && y < Z + 4; left--) {
        const l = 3 + R() * 5, b = a + (R() - 0.5) * 1.1, X = x + Math.cos(b) * l, Y = y + Math.sin(b) * l; segs.push([x, y, X, Y, age, w]); x = X; y = Y; a += (R() - 0.5) * 0.35; age += 0.42; w *= 0.965
        if (R() < 0.24 && left > 3) crack(x, y, a + (R() < 0.5 ? 1 : -1) * (0.5 + R() * 0.8), age + 0.8, w * 0.62, 2 + Math.floor(R() * 6))
        if (R() < 0.22) chips.push([x + (R() - 0.5) * 5, y + (R() - 0.5) * 5, age + 2.4, 1.2 + R() * 2.6])
      }
    }
    for (let k = 0; k < 8; k++) crack(Z / 2 + (R() - 0.5) * 9, Z / 2 + (R() - 0.5) * 9, (k / 8) * 6.283 + R() * 0.5, 0.2 + (k % 4) * 0.9, 1.25, 26)
    return Array.from({ length: 10 }, (_, n) => {
      const c = document.createElement('canvas'); c.width = c.height = Z
      const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, Z, Z); g.lineCap = 'round'
      for (const [wide, col] of [[3.4, 'rgba(70,66,62,0.2)'], [1.5, 'rgba(46,42,40,0.5)'], [0.62, 'rgba(14,12,12,0.95)']] as [number, string][]) { g.strokeStyle = col; for (const [x, y, X, Y, age, w] of segs) if (age <= n + 0.6) { g.lineWidth = Math.max(0.5, w * wide * (0.75 + Math.min(1.5, (n + 0.6 - age) * 0.2))); g.beginPath(); g.moveTo(x, y); g.lineTo(X, Y); g.stroke() } }
      for (const [x, y, age, r] of chips) if (age <= n) { const a = x * 1.7 + y; g.fillStyle = 'rgba(30,27,26,0.62)'; g.beginPath(); for (let k = 0; k < 4; k++) g.lineTo(x + Math.cos(a + k * 1.7) * r * (0.7 + ((k * 7 + x) % 5) * 0.12), y + Math.sin(a + k * 1.7) * r); g.fill() }
      const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t
    })
  }
  const order = new Float32Array(256).fill(99)
  for (let k = 0; k < 9; k++) { // jagged lines from the centre outwards
    let x = 7.5 + R(), y = 7.5 + R(), a = (k / 9) * 6.283 + R() * 0.6
    for (let i = 0; i < 13; i++) { const q = Math.floor(y) * 16 + Math.floor(x); if (x >= 0 && y >= 0 && x < 16 && y < 16) order[q] = Math.min(order[q], i * 0.62 + (k % 3) * 1.6 + 0.4); if (R() < 0.3) { const z = q + (R() < 0.5 ? 1 : 16); if (z < 256) order[z] = Math.min(order[z], i * 0.62 + 3) } a += (R() - 0.5) * 1.1; x += Math.cos(a); y += Math.sin(a) }
  }
  return Array.from({ length: 10 }, (_, n) => {
    const c = document.createElement('canvas'); c.width = c.height = 16
    const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, 16, 16)
    for (let i = 0; i < 256; i++) if (order[i] <= n) { const v = 70 + ((i * 37) % 50); g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(i & 15, i >> 4, 1, 1) }
    const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false
    return t
  })
}
