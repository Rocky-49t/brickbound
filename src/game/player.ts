import * as THREE from 'three'
import { B, defOf, SOLID } from '../content/blocks'
import { SEATS } from '../content/mobs'
import { climbing, flowAt, fluidAt, isFluid, moveBody, overlaps, type Body } from '../engine/physics'
import { YARD, type World } from '../engine/world'
import { spin, unspin, yawOf, type V3 } from '../motion/math'
import type { Rig, Rigs } from '../motion/rigs'
import { F } from '../net/session'

export interface Input { x: number; z: number; jump: boolean; sneak: boolean; hold: boolean }
export interface Ride {
  id: number; seat: number; x: number; y: number; z: number; yaw: number; kind: string
  /** Whether the rider steers; an untamed or unsaddled horse goes where it likes. */
  drive: boolean; pace: number; leap: number
  /** How far a jump is wound up, height still to be eased after a step, and the last fall. */
  charge: number; lift: number; fell: number; peak: number
  /** How well the animal is, and how well it could be. */
  hp: number; full: number
}

/** The local player's body: walking, swimming, climbing, gliding, flying and riding. Sizes are in metres × `S`. */
export class Player {
  body: Body = { x: 0, y: 64, z: 0, vx: 0, vy: 0, vz: 0, w: 0.6, h: 1.8, ground: true }
  yaw = 0; pitch = 0
  flying = false; sprint = false; crouch = false; swim = false; glide = false; climb = false
  /** 0 dry, 1 feet, 2 body, 3 eyes under. */
  wet = 0; lava = 0
  eyeY = 1.62; smoothY = 0; bob = 0
  /** How much lower the eyes are while sitting or lying down for fun. */
  rest = 0
  /** Highest point since leaving the ground. */
  peak = 0
  ride: Ride | null = null
  /** Under an open parachute. */
  chute = false
  /** A rope that holds the body: to where, how long, and how fast that end moves. */
  rope: { to: V3; len: number; v: V3 } | null = null
  /** Walking speed multiplier from what is being done. */
  slow = 1
  /** The part of that which comes from a heavy load. Only a very heavy one keeps from running. */
  pace = 1
  private stepDist = 0
  private strokes = 0
  /** Set by the game: what the rules allow. */
  rule = { speed: 1, jump: 1, gravity: 1, sprint: true, autoJump: false, glider: false }
  on: { land: (metres: number) => void; step: () => void; splash: (v: number) => void; stroke: () => void; jumped: () => void; bounce: () => void } = { bounce() {}, land() {}, step() {}, splash() {}, stroke() {}, jumped() {} }

  constructor(public world: World) {}
  /** 1 is the usual size. */
  size = 1
  get S() { return this.world.scale * this.size }
  fit() { const S = this.S; this.body.w = 0.6 * S; this.body.h = 1.8 * S; this.eyeY = 1.62 * S }
  get eye() { return this.smoothY + this.eyeY }
  get speed() { return Math.hypot(this.body.vx, this.body.vz) }
  flags() { const b = this.body; return (this.crouch ? F.crouch : 0) | (this.flying ? F.fly : 0) | (b.ground ? F.ground : 0) | (this.sprint ? F.sprint : 0) | (this.swim ? F.swim : 0) | (this.glide ? F.glide : 0) | (this.chute ? F.chute : 0) | (this.ride || this.seat ? F.raft : 0) }
  forward() { const c = Math.cos(this.pitch); return new THREE.Vector3(-Math.sin(this.yaw) * c, Math.sin(this.pitch), -Math.cos(this.yaw) * c) }
  put(x: number, y: number, z: number) { Object.assign(this.body, { x, y, z, vx: 0, vy: 0, vz: 0 }); this.smoothY = y; this.peak = y; this.seat = null; this.leave() }
  /** Whether the land all around the body is there. Missing land counts as solid. */
  landed() { const b = this.body, r = b.w / 2 + 0.1; return [-r, r].every((i) => [-r, r].every((k) => this.world.has(Math.floor(b.x + i), Math.floor(b.z + k)))) }
  /** Moves up until nothing is in the way. */
  free() { const b = this.body, w = this.world; let n = 0; while (this.landed() && overlaps(w, b.x, b.y, b.z, b.w / 2, b.h) && b.y < 500 && n++ < 1200) b.y += 0.5 * Math.min(1, this.size); this.smoothY = this.peak = b.y }

  /** Free flight through everything, for the editor. */
  ghost(dt: number, i: Input, up: number, v: number) {
    this.leave(); this.seat = null
    const b = this.body, f = this.forward(), s = Math.sin(this.yaw), c = Math.cos(this.yaw), k = Math.min(1, dt * 12), q = this.world.bounds
    b.vx += ((f.x * i.z + c * i.x) * v - b.vx) * k; b.vy += ((f.y * i.z + up) * v - b.vy) * k; b.vz += ((f.z * i.z - s * i.x) * v - b.vz) * k
    b.x = Math.max(q.x0 - 60, Math.min(q.x1 + 60, b.x + b.vx * dt)); b.y = Math.max(1, Math.min(560, b.y + b.vy * dt)); b.z = Math.max(q.z0 - 60, Math.min(q.z1 + 60, b.z + b.vz * dt))
    this.smoothY = this.peak = b.y; this.rest = 0; this.crouch = this.swim = this.glide = false; this.eyeY = 1.62 * this.S
  }

  // ------------------------------------------------------------ on things that move
  /** Everything that moves in this world. */
  rigs: Rigs | null = null
  /** What the feet are on, if that moves. The body itself always stays in real coordinates. */
  deck: Rig | null = null
  /** The seat someone is in: its cell, in the yard or in the world. */
  seat: { x: number; y: number; z: number; yaw: number; /** Looks at one place in the world instead of turning along. */ loose?: boolean; /** What turns the view along, when that is not the seat itself. */ base?: Rig | null; was?: Rig | null } | null = null
  /** Whether a real place is inside a hull that keeps the water out. */
  dry: (x: number, y: number, z: number) => boolean = () => false
  /** Hit by something that moves, at a speed. */
  onRam: (v: number, r: Rig) => void = () => {}
  /** Place and speed on the deck, how the deck was turned, and the speed it lent. */
  private at: V3 = [0, 0, 0]; private lv: V3 = [0, 0, 0]; private heading = 0; private lent: V3 = [0, 0, 0]
  /** Where the body was in the grid of each thing nearby. */
  private rel = new Map<number, V3>()
  private pressed: Rig | null = null
  private fluid(x: number, y: number, z: number): 0 | 1 | 2 {
    const f = fluidAt(this.world, x, y, z)
    if (x < YARD) return f && this.rigs?.size && this.dry(x, y, z) ? 0 : f
    if (f || !this.deck) return f
    const q = this.deck.real(x, y, z), g = fluidAt(this.world, ...q)
    return g && this.dry(...q) ? 0 : g
  }
  /** Where the body is on what it stands on, for others to see it there. */
  aboard(): { rig: number; lx: number; ly: number; lz: number } { const d = this.deck, a = this.seat && d ? d.local(this.body.x, this.body.y, this.body.z) : this.at; return d ? { rig: d.id, lx: a[0], ly: a[1], lz: a[2] } : { rig: 0, lx: 0, ly: 0, lz: 0 } }
  /** Steps onto something that moves. */
  board(r: Rig, at?: V3) {
    const b = this.body, c = r.speedAt(b.x, b.y, b.z)
    this.deck = r; this.at = at ?? r.local(b.x, b.y, b.z); this.lv = unspin(r.O, [b.vx - c[0], b.vy - c[1], b.vz - c[2]]); this.heading = yawOf(r.O); this.lent = [b.vx, b.vy, b.vz]; this.rel.clear()
  }
  leave() { this.deck = null; this.rel.clear() }
  move(dt: number, i: Input) {
    const R = this.rigs, b = this.body
    if (this.deck && R?.get(this.deck.id) !== this.deck) this.leave()
    if (this.seat) { this.sitting(dt); return }
    if (!R?.size || this.ride || dt <= 0) { this.deck = null; this.walk(dt, i); return }
    if (this.deck && (this.flying || spin(this.deck.O, [0, 1, 0])[1] < 0.55)) this.leave()
    const from: V3 = [b.x, b.y, b.z], step = this.flying || this.glide ? 0 : 0.6 * this.size * this.world.scale
    this.pressed = null
    if (this.deck) this.onDeck(dt, i, from, step)
    else this.walk(dt, i)
    const near = R.near(b.x, b.y + b.h / 2, b.z, 2.5 + b.h)
    for (const id of this.rel.keys()) if (!near.some((r) => r.id === id)) this.rel.delete(id)
    for (const r of near) if (r !== this.deck) this.meet(r, dt, from, step)
  }
  /** Walks in the grid of what carries the body, and then goes along with it. */
  private onDeck(dt: number, i: Input, from: V3, step: number) {
    const r = this.deck!, b = this.body, h = yawOf(r.O), turn = Math.atan2(Math.sin(h - this.heading), Math.cos(h - this.heading)), hit = unspin(r.O, [b.vx - this.lent[0], b.vy - this.lent[1], b.vz - this.lent[2]]), up = this.at[1] - b.y
    b.x = this.at[0]; b.y = this.at[1]; b.z = this.at[2]; b.vx = this.lv[0] + hit[0]; b.vy = this.lv[1] + hit[1]; b.vz = this.lv[2] + hit[2]
    this.yaw += turn - h; this.smoothY += up; this.peak += up; this.heading = h
    this.walk(dt, i)
    // Nobody keeps their footing on a deck that lies very crooked.
    const tilt = unspin(r.O, [0, -1, 0]), lean = Math.hypot(tilt[0], tilt[2]); if (lean > 0.42 && b.ground) { b.vx += tilt[0] * 26 * dt; b.vz += tilt[2] * 26 * dt; b.x += tilt[0] * (lean - 0.36) * 9 * dt; b.z += tilt[2] * (lean - 0.36) * 9 * dt }
    this.at = [b.x, b.y, b.z]; this.lv = [b.vx, b.vy, b.vz]
    const T = r.real(b.x, b.y, b.z), c = r.speedAt(...T), v = spin(r.O, this.lv), onIt = b.ground, dy = T[1] - b.y
    this.yaw += h; this.smoothY += dy; this.peak += dy
    // The land is in the way too: quays, tunnels, trees.
    const g = { ...b, x: from[0], y: from[1], z: from[2], vx: (T[0] - from[0]) / dt, vy: (T[1] - from[1]) / dt, vz: (T[2] - from[2]) / dt, ground: true }
    if (Math.hypot(g.vx, g.vy, g.vz) < 90) moveBody(this.world, g, dt, step); else Object.assign(g, { x: T[0], y: T[1], z: T[2], ground: false })
    const off = Math.hypot(g.x - T[0], g.y - T[1], g.z - T[2])
    b.x = g.x; b.y = g.y; b.z = g.z
    if (off > 0.004) { this.at = r.local(g.x, g.y, g.z); this.smoothY += g.y - T[1] }
    b.vx = v[0] + c[0]; b.vy = v[1] + c[1]; b.vz = v[2] + c[2]; this.lent = [b.vx, b.vy, b.vz]; b.ground = onIt || g.ground
    const q = r.box, m = 0.9
    if ((!onIt && g.ground && g.y >= T[1] - 0.004) || (this.wet >= 2 && !this.climb) || (!onIt && (this.at[0] < q[0] - m || this.at[0] > q[3] + m || this.at[2] < q[2] - m || this.at[2] > q[5] + m || this.at[1] < q[1] - m || this.at[1] > q[4] + 5))) { if (onIt || g.ground) { b.vx = v[0]; b.vy = 0; b.vz = v[2] } this.leave() }
  }
  /** Bumps into, is pushed by, or steps onto something that moves. */
  private meet(r: Rig, dt: number, from: V3, step: number) {
    const b = this.body, was = this.rel.get(r.id) ?? r.local(...from), now = r.local(b.x, b.y, b.z), q: Body = { x: was[0], y: was[1], z: was[2], vx: (now[0] - was[0]) / dt, vy: (now[1] - was[1]) / dt, vz: (now[2] - was[2]) / dt, w: b.w, h: b.h, ground: b.ground }
    const level = spin(r.O, [0, 1, 0])[1] > 0.75, v0 = Math.hypot(q.vx, q.vy, q.vz)
    if (v0 > 120) { this.rel.set(r.id, now); return }
    const vx = q.vx, vy = q.vy, vz = q.vz, n = Math.max(1, Math.ceil((v0 * dt) / 0.4))
    for (let k = 0; k < n; k++) moveBody(this.world, q, dt / n, level ? step : 0, false, 0)
    const off = Math.hypot(q.x - now[0], q.y - now[1], q.z - now[2]), side = (vx && !q.vx) || (vz && !q.vz)
    this.rel.set(r.id, [q.x, q.y, q.z])
    const ladder = level && !this.flying && !this.deck && climbing(this.world, q)
    if (off > 0.002) {
      const T = r.real(q.x, q.y, q.z), c = r.speedAt(...T), g: Body = { ...b, vx: (T[0] - b.x) / dt, vy: (T[1] - b.y) / dt, vz: (T[2] - b.z) / dt }
      moveBody(this.world, g, dt, 0)
      const y0 = b.y, l = unspin(r.O, [b.vx - c[0], b.vy - c[1], b.vz - c[2]]), hard = Math.hypot(vx && !q.vx ? l[0] : 0, vy > 0 && !q.vy ? l[1] : 0, vz && !q.vz ? l[2] : 0)
      if (vx && !q.vx) l[0] = 0; if (vy && !q.vy) l[1] = 0; if (vz && !q.vz) l[2] = 0
      const v = spin(r.O, l); b.x = g.x; b.y = g.y; b.z = g.z; b.vx = v[0] + c[0]; b.vy = v[1] + c[1]; b.vz = v[2] + c[2]
      if (Math.abs(b.y - y0) < 0.7) this.smoothY += b.y - y0
      if (side) { this.pressed = r; this.blocked = true; const ram = Math.hypot(...c) > 5 ? hard : 0; if (ram > 6) this.onRam(ram, r) }
    }
    if (((q.ground && vy <= 0.01) || ladder) && level && !this.flying && !(this.deck && this.body.ground)) {
      const fell = (this.peak - b.y) / this.S, stood = b.ground
      this.board(r, [q.x, q.y, q.z]); b.ground = q.ground; if (q.ground) { this.lv[1] = 0; if (!stood && fell > 0.4 && !this.wet) { if (fell > 0.9) this.on.step(); this.on.land(fell) } this.peak = b.y }
    }
  }
  /** Fixed to a seat, which may itself be on the move. */
  private sitting(dt: number) {
    const q = this.seat!, b = this.body, r = this.rigs?.at(q.x, q.z) ?? null, [x, y, z] = [q.x + 0.5, q.y + 0.36, q.z + 0.5], T: V3 = r ? r.real(x, y, z) : [x, y, z], c: V3 = r ? r.speedAt(...T) : [0, 0, 0]
    // The view turns with whatever carries one, but not with a turret that one turns by looking.
    const t = q.base === undefined ? r : q.base, h = t ? yawOf(t.O) : 0
    if (this.deck !== r || q.was !== t) { this.deck = r; q.was = t; this.heading = h }
    if (!q.loose) this.yaw += Math.atan2(Math.sin(h - this.heading), Math.cos(h - this.heading))
    this.heading = h; if (r) this.at = [x, y, z]
    b.x = T[0]; b.y = T[1]; b.z = T[2]; b.vx = c[0]; b.vy = c[1]; b.vz = c[2]; this.lent = c; this.lv = [0, 0, 0]; b.ground = true; b.h = 1.3 * this.S
    this.crouch = this.swim = this.glide = this.flying = this.sprint = this.climb = false; const f = this.fluid(b.x, b.y + 0.9 * this.S, b.z); this.wet = f === 1 ? 3 : 0; this.lava = f === 2 ? 1 : 0; this.smoothY = this.peak = b.y; this.eyeY += (1.02 * this.S - this.eyeY) * Math.min(1, dt * 10)
  }
  /** Gets up, onto a place next to the seat that is free. */
  rise() {
    const q = this.seat; if (!q) return
    this.seat = null; const r = this.rigs?.at(q.x, q.z), b = this.body, w = this.world; this.fit()
    const c = Math.cos(q.yaw), s = Math.sin(q.yaw), ways = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-2, 0], [2, 0], [0, 0]]
    for (const up of [0.02, 1.02, 2.02, -0.98]) for (const [a, k] of ways) {
      const l: V3 = [q.x + 0.5 + a * c - k * s, q.y + up, q.z + 0.5 - a * s - k * c], T = r ? r.real(...l) : l
      if (overlaps(w, ...l, 0.29 * this.S, 1.8 * this.S) || (r && overlaps(w, ...T, 0.29 * this.S, 1.8 * this.S))) continue
      if (up > 1.5 || up < 0) { if (!overlaps(w, l[0], l[1] - 0.6, l[2], 0.29 * this.S, 0.5) && up < 0) continue }
      b.x = T[0]; b.y = T[1]; b.z = T[2]; b.ground = false; this.smoothY = this.peak = b.y; if (r) { const v = r.speedAt(...T); b.vx = v[0]; b.vy = v[1]; b.vz = v[2]; this.board(r, l) } else b.vx = b.vy = b.vz = 0
      return
    }
  }

  /** A taut rope: the body cannot get farther away, and is drawn in when the rope gets shorter. */
  private tether(dt: number, g: number) {
    const b = this.body, r = b.x >= YARD ? this.deck : null, q = this.rope!, to = r ? r.local(...q.to) : q.to, c = r ? r.speedAt(...q.to) : ([0, 0, 0] as V3), u: V3 = [q.v[0] - c[0], q.v[1] - c[1], q.v[2] - c[2]], v = r ? unspin(r.O, u) : u
    const d: V3 = [to[0] - b.x, to[1] - b.y - b.h * 0.6, to[2] - b.z], l = Math.hypot(...d); if (l <= q.len || l < 0.05) return
    const n: V3 = [d[0] / l, d[1] / l, d[2] / l], want = Math.min(12 * this.S, (l - q.len) * 9), has = (b.vx - v[0]) * n[0] + (b.vy - v[1]) * n[1] + (b.vz - v[2]) * n[2]
    if (has < want) { const k = want - has; b.vx += n[0] * k; b.vy += n[1] * k; b.vz += n[2] * k; if (n[1] * k > 0.5) b.ground = false }
    const fall = Math.min(0, b.vy); this.peak = Math.min(this.peak, b.y + (fall * fall) / (2 * g)); void dt
  }
  private walk(dt: number, i: Input) {
    const b = this.body, w = this.world, S = this.S, R = this.rule
    if (!w.has(Math.floor(b.x), Math.floor(b.z)) && w.inside(Math.floor(b.x), 1, Math.floor(b.z))) { b.vx = b.vy = b.vz = 0; return } // wait for the land to arrive
    const l = Math.hypot(i.x, i.z) || 1, s = Math.sin(this.yaw), c = Math.cos(this.yaw), dx = (i.x * c - i.z * s) / l, dz = (-i.x * s - i.z * c) / l, moving = i.x || i.z ? 1 : 0
    if (this.ride) { this.riding(dt, i, dx * moving, dz * moving); return }
    const at = (h: number) => this.fluid(b.x, b.y + h * S, b.z), flat = this.swim && b.h < 1.2 * S, feet = at(flat ? 0.08 : 0.2), waist = at(flat ? 0.3 : 0.75), head = this.fluid(b.x, b.y + this.eyeY - 0.05 * S, b.z), was = this.wet
    this.wet = head === 1 ? 3 : waist === 1 ? 2 : feet === 1 ? 1 : 0
    this.lava = feet === 2 || waist === 2 ? 1 : 0
    if (!was && this.wet && b.vy < -3 * S) this.on.splash(-b.vy / S)
    const deep = this.wet >= 2 || (this.lava && waist === 2), fluid = this.wet > 0 || this.lava > 0
    this.climb = !this.flying && climbing(w, b)
    if (!i.z || i.z < 0 || !R.sprint || this.slow < 0.9 * this.pace || this.pace < 0.8) this.sprint = false
    // ---- height: standing, crouching, or stretched out
    this.swim = !this.flying && this.wet >= 2 && this.sprint && !b.ground && (this.wet === 3 || this.swim)
    const roomy = (h: number) => !overlaps(w, b.x, b.y, b.z, b.w / 2, h), TALL = 1.8 * S, LOW = 1.5 * S, FLAT = 0.6 * S
    this.crouch = i.sneak && !this.flying && !deep && !this.glide
    let want = this.swim ? FLAT : this.crouch ? LOW : TALL
    if (want > b.h + 0.01 && !roomy(want)) want = want === TALL && b.h >= LOW - 0.01 ? LOW : want === TALL && roomy(LOW) ? LOW : b.h
    b.h = want
    const low = b.h < LOW - 0.01, bent = b.h < TALL - 0.01
    if (low && !this.swim) this.swim = true // crawling
    // ---- gliding
    if (this.glide && (b.ground || fluid || this.flying || this.climb || !R.glider)) this.glide = false
    if (this.chute && (b.ground || fluid || this.flying || this.climb)) this.chute = false
    const web = w.get(Math.floor(b.x), Math.floor(b.y + 0.4 * S), Math.floor(b.z)) >> 6 === B.web >> 6
    // Small legs are a little quicker for their length than long ones.
    const M = Math.max(0.3, Math.min(4, R.speed)) * this.world.scale * this.size ** (this.size < 1 ? 0.85 : 0.92), g = 32 * S * Math.max(0.1, Math.min(3, R.gravity)), up0 = b.vy
    const blockedSide = this.blocked
    if (this.flying) {
      const v = (this.sprint ? 22 : 11) * M, k = Math.min(1, dt * 7), up = +i.jump - +i.sneak
      b.vx += (dx * v * moving - b.vx) * k; b.vz += (dz * v * moving - b.vz) * k; b.vy += (up * (this.sprint ? 17 : 9) * S - b.vy) * Math.min(1, dt * 9)
    } else if (this.glide) {
      const f = this.forward(), v = Math.min(20, Math.max(7, 9.5 - this.pitch * 11)) * S, k = Math.min(1, dt * 1.6), sink = (-1.7 - Math.max(0, -this.pitch) * 7 + Math.max(0, this.pitch) * 0.9) * S, h = Math.hypot(f.x, f.z) || 1
      b.vx += ((f.x / h) * v - b.vx) * k; b.vz += ((f.z / h) * v - b.vz) * k; b.vy += (sink - b.vy) * Math.min(1, dt * 3)
      this.peak = b.y
    } else if (this.chute) {
      const k = Math.min(1, dt * 1.8), v = 5.2 * S; b.vx += (dx * v * moving - b.vx) * k; b.vz += (dz * v * moving - b.vz) * k; b.vy += ((i.sneak ? -7 : -3.4) * S - b.vy) * Math.min(1, dt * 3.2); this.peak = b.y
    } else if (deep) {
      const lavaSlow = this.lava ? 0.5 : 1, cruise = (this.swim ? 4.3 : this.sprint ? 2.6 : 1.95) * M * lavaSlow * this.slow, k = Math.min(1, dt * (this.lava ? 3 : 4.2)), [fx, fz] = flowAt(w, b.x, b.y + 0.4 * S, b.z)
      let ty = i.jump ? 2.9 * S * lavaSlow : i.sneak ? -3 * S : -0.9 * S, tx = dx * cruise * moving, tz = dz * cruise * moving
      // Forward is wherever the eyes look, up and down too. Without swimming flat out that only counts below the surface.
      const f = this.forward()
      if (i.z > 0 && this.swim) { const side = i.x * cruise * 0.5; tx = f.x * cruise + c * side; tz = f.z * cruise - s * side; ty = f.y * cruise + (i.jump ? 2 : i.sneak ? -2 : 0) * S }
      else if (i.z > 0 && (this.wet === 3 || f.y < -0.5) && Math.abs(f.y) > 0.2 && !i.jump && !i.sneak) ty = f.y * cruise * 1.25
      if (this.wet < 3 && ty > 0 && !i.jump) ty = Math.min(ty, 0.5 * S) // looking up at the surface keeps the head out, no more
      b.vx += (tx + fx * 1.5 * S - b.vx) * k; b.vz += (tz + fz * 1.5 * S - b.vz) * k; b.vy += (ty - b.vy) * Math.min(1, dt * 5)
      if (this.wet < 3 && this.bank(dx, dz, moving, blockedSide)) b.vy = Math.max(b.vy, 5.6 * S)
      this.peak = b.y
      if (moving || i.jump) { this.strokes += dt; if (this.strokes > 0.75) { this.strokes = 0; this.on.stroke() } }
    } else {
      const [fx, fz] = this.wet || this.lava ? flowAt(w, b.x, b.y + 0.2 * S, b.z) : [0, 0]
      const v = (bent ? (low ? 1.3 : 1.31) : this.sprint ? 5.75 : 4.32) * M * this.slow * (this.wet ? (this.sprint ? 0.45 : 0.5) : 1) * (this.lava ? 0.4 : 1) * (web ? 0.2 : 1), slip = b.ground && defOf(w.get(Math.floor(b.x), Math.floor(b.y - this.probe), Math.floor(b.z))).key.includes('ice') && this.world.def.type !== 'flat'
      const k = Math.min(1, dt * (b.ground ? (slip ? 2.2 : 15) : this.rope ? 0.7 : 3.2))
      b.vx += (dx * v * moving + fx * 1.3 * S - b.vx) * k; b.vz += (dz * v * moving + fz * 1.3 * S - b.vz) * k
      if (this.climb) {
        this.peak = b.y
        const lim = 3 * S; b.vx = Math.max(-lim, Math.min(lim, b.vx)); b.vz = Math.max(-lim, Math.min(lim, b.vz))
        if (i.jump || (blockedSide && moving)) b.vy = 2.6 * S
        else b.vy = i.sneak ? 0 : Math.max(b.vy - g * dt, -3 * S)
      } else {
        const auto = R.autoJump && b.ground && moving && blockedSide && !this.crouch && this.canHop(dx, dz)
        if ((i.jump || auto) && b.ground) { b.vy = 8.95 * S * Math.sqrt(Math.max(0.25, Math.min(4, R.jump))); b.ground = false; if (this.sprint) { b.vx += dx * 1.6 * S; b.vz += dz * 1.6 * S } this.on.jumped() }
        else if (fluid && !b.ground && this.bank(dx, dz, moving, blockedSide)) b.vy = Math.max(b.vy, this.leap)
        else if (i.jump && fluid && !b.ground) b.vy = Math.max(b.vy, Math.min(3 * S, b.vy + 26 * S * dt))
        // Half the pull before moving and half after, so that a jump reaches as high on a slow computer as on a fast one.
        this.pull = g * (fluid ? 0.35 : 1) * dt * 0.5; b.vy = Math.max((fluid ? -3 : web ? -1 : -56) * S, b.vy - this.pull)
        if (web) this.peak = b.y
        if (this.lava) this.peak = b.y
      }
    }
    if (this.rope) this.tether(dt, g)
    // ---- motion, in slices so that nothing tunnels
    const vx0 = b.vx, vz0 = b.vz, hop = !b.ground && !this.flying && !this.glide && !deep && !this.climb && !!moving, y0 = b.y, stood = b.ground, px = b.x, pz = b.z, wx = b.vx * dt, wz = b.vz * dt
    const n = Math.max(1, Math.ceil((dt * Math.max(Math.abs(b.vx), Math.abs(b.vy), Math.abs(b.vz))) / (0.45 * Math.min(1, this.size)))), step = this.flying || this.glide ? 0 : Math.max(0.07, (this.world.scale === 2 ? 1.05 : 0.6) * this.size)
    let bx = false
    for (let j = 0; j < n; j++) { const ax = b.vx, az = b.vz; moveBody(w, b, dt / n, step, this.crouch, hop && b.vy < 3.5 * S ? 0.17 * this.size * this.world.scale : 0); if ((ax && !b.vx) || (az && !b.vz)) bx = true }
    this.blocked = bx || (Math.hypot(b.x - px, b.z - pz) < Math.hypot(wx, wz) * 0.35 && Math.hypot(wx, wz) > 0.004)
    if (this.pull && b.vy && !b.ground) b.vy -= this.pull
    this.pull = 0
    // Pressed against a block in the middle of a jump, the push is kept, so that it carries over the edge as soon as the feet are high enough.
    if (hop && !b.ground) { if (!b.vx) b.vx = vx0; if (!b.vz) b.vz = vz0 }
    if (this.flying && b.ground && up0 < -1.5 * S) this.flying = false
    const spring = !stood && b.ground && !this.crouch && !this.wet && (this.peak - b.y) / S > 0.3 && defOf(w.get(Math.floor(b.x), Math.floor(b.y - this.probe), Math.floor(b.z))).key === 'gel_block'
    if (spring) { b.vy = Math.sqrt(2 * g * Math.min(60 * S, (this.peak - b.y) * (i.jump ? 1.02 : 0.72))); b.ground = false; this.peak = b.y; this.on.bounce() }
    else if (!stood && b.ground) { const fell = (this.peak - b.y) / S; if (fell > 0.9) { this.on.step(); this.smoothY -= Math.min(0.3 * S, fell * 0.09 * S) } if (fell > 0 && !this.wet) this.on.land(fell) }
    if (b.ground || this.flying) this.peak = b.y; else this.peak = Math.max(this.peak, b.y)
    // ---- what the camera sees
    this.smoothY = b.ground && ((stood && Math.abs(b.y - y0) > 0.02) || Math.abs(this.smoothY - b.y) > 0.01) ? this.smoothY + (b.y - this.smoothY) * Math.min(1, dt * 16) : b.y
    if (Math.abs(this.smoothY - b.y) > 0.8 * S) this.smoothY = b.y
    const v = Math.hypot(b.vx, b.vz)
    if ((b.ground || (this.climb && Math.abs(b.vy) > S)) && (v > 0.5 * S || this.climb)) { this.stepDist += (this.climb ? Math.abs(b.vy) : v) * dt; this.bob += v * dt; if (this.stepDist > (this.climb ? 1.1 : 2.1) * S) { this.stepDist = 0; if (!this.crouch) this.on.step() } }
    if (moving || i.jump || i.sneak || low || bent || fluid || this.flying || !b.ground) this.rest = 0
    this.eyeY += ((low ? 0.42 : bent ? 1.32 : 1.62 - this.rest) * S - this.eyeY) * Math.min(1, dt * (this.rest ? 6 : 14))
  }
  /** How far below the feet to look for the floor. */
  private get probe() { return this.size < 1 ? 0.02 : 0.1 }
  private blocked = false
  private pull = 0
  private leap = 0
  /** Pushing against a shore while afloat: is there room on top of it? Sets how hard to push off to get there. */
  private bank(dx: number, dz: number, moving: number, against: boolean) {
    if (!moving || !against) return false
    const b = this.body, S = this.S, x = b.x + dx * 0.4 * S, z = b.z + dz * 0.4 * S
    const r = this.pressed, free = (h: number) => !overlaps(this.world, x, b.y + h * S, z, b.w / 2, b.h) && (!r || !overlaps(this.world, ...r.local(x, b.y + h * S, z), b.w / 2, b.h))
    for (let h = 0.25; h <= 2.3; h += 0.25) if (free(h)) { this.leap = Math.sqrt(2 * 32 * (h + 0.2)) * S * 0.96; return true }
    return false
  }
  private canHop(dx: number, dz: number) { const b = this.body, S = this.S, x = b.x + dx * 0.5 * S, z = b.z + dz * 0.5 * S; return overlaps(this.world, x, b.y, z, b.w / 2, 0.9 * S) && !overlaps(this.world, x, b.y + 1.02 * S, z, b.w / 2, b.h) && !overlaps(this.world, b.x, b.y + 0.2 * S, b.z, b.w / 2, b.h + 0.85 * S) }

  /** On horseback. Holding the jump key winds up a jump, letting go leaps. */
  private gallop(dt: number, i: Input, dx: number, dz: number) {
    const r = this.ride!, b = this.body, w = this.world
    if (!w.has(Math.floor(r.x), Math.floor(r.z))) { b.vx = b.vz = this.fallV = 0; return }
    const U = w.scale, wet = fluidAt(w, r.x, r.y + 1.1 * U, r.z) > 0, legs = fluidAt(w, r.x, r.y + 0.3 * U, r.z) > 0, v = (i.z > 0 ? r.pace : i.z < 0 ? r.pace * 0.3 : r.pace * 0.45) * (legs ? 0.4 : 1) * this.rule.speed * U, k = Math.min(1, dt * (this.hoof ? (dx || dz ? 4 : 7) : 1.4))
    b.vx += (dx * v - b.vx) * k; b.vz += (dz * v - b.vz) * k
    if (this.hoof && !legs) { if (i.jump) r.charge = Math.min(1, r.charge + dt / 0.75); else if (r.charge > 0) { this.fallV = Math.sqrt(2 * 32 * r.leap * (0.3 + 0.7 * r.charge)) * Math.sqrt(this.rule.jump) * U; r.charge = 0; this.hoof = false; this.on.jumped() } } else r.charge = 0
    if (wet) this.fallV += (1.9 * U - this.fallV) * Math.min(1, dt * 5); else if (legs) this.fallV += (-U - this.fallV) * Math.min(1, dt * 5); else this.fallV = Math.max(-50 * U, this.fallV - 32 * U * this.rule.gravity * dt)
    const was = this.hoof, y0 = r.y, q: Body = { x: r.x, y: r.y, z: r.z, vx: b.vx, vy: this.fallV, vz: b.vz, w: 1.24 * U, h: 1.9 * U, ground: this.hoof }
    // Small steps, so that a fast horse never jumps through a wall.
    const n = Math.max(1, Math.ceil(dt * Math.max(Math.hypot(b.vx, b.vz), Math.abs(this.fallV)) / 0.35))
    for (let j = 0; j < n; j++) moveBody(w, q, dt / n, 1.05 * U)
    if (legs && !q.vx && !q.vz && (dx || dz)) this.fallV = 6.5 * U // climbs out onto the bank
    b.vx = q.vx; b.vz = q.vz; if (q.ground || q.vy === 0) this.fallV = Math.min(0, this.fallV) * (q.ground ? 0 : 1)
    this.hoof = q.ground
    if (was && q.ground && Math.abs(q.y - y0) > 0.15) r.lift -= q.y - y0
    r.lift *= 1 - Math.min(1, dt * 11)
    r.x = q.x; r.y = q.y; r.z = q.z
    if (legs) r.peak = r.y
    else if (q.ground) { const fell = (r.peak - r.y) / U; if (!was && fell > 0.8) { r.fell = Math.max(r.fell, fell); if (fell > 6) this.on.land(3 + (fell - 6) * 0.5) } r.peak = r.y } else r.peak = Math.max(r.peak, r.y)
    const go = Math.hypot(b.vx, b.vz) / U
    r.yaw += Math.atan2(Math.sin(this.yaw - r.yaw), Math.cos(this.yaw - r.yaw)) * Math.min(1, dt * (dx || dz ? 7 : 2))
    if (q.ground && go > 0.5 && (this.stepDist += go * dt) > (go > 4 ? 1.3 : 0.8)) { this.stepDist = 0; this.on.step() }
  }
  private hoof = true
  /** On a raft the person at the front steers and the others come along. On a horse there is only one. */
  private riding(dt: number, i: Input, dx: number, dz: number) {
    const r = this.ride!, b = this.body, w = this.world, U = w.scale
    this.crouch = this.swim = this.glide = this.flying = false; this.eyeY += (1.25 * this.S - this.eyeY) * Math.min(1, dt * 10)
    b.h = 1.4 * this.S
    if (r.kind === 'horse') { if (r.drive) this.gallop(dt, i, dx, dz); else { b.vx = b.vz = this.fallV = 0; r.charge = r.lift = 0; r.peak = r.y } }
    else if (r.seat === 0) {
      const surf = surface(w, r.x, r.y, r.z), afloat = surf !== null
      const v = (afloat ? 7.4 * (i.hold ? 0.35 : 1) : 1.1) * U, k = Math.min(1, dt * (dx || dz ? 1.5 : 0.8)), [fx, fz] = afloat ? flowAt(w, r.x, surf! - 0.3, r.z) : [0, 0]
      b.vx += (dx * v + fx * 1.6 * U - b.vx) * k; b.vz += (dz * v + fz * 1.6 * U - b.vz) * k
      const q: Body = { x: r.x, y: r.y, z: r.z, vx: b.vx, vy: afloat ? Math.max(-3, Math.min(3, (surf! - 0.12 * U - r.y) * 8)) : (this.fallV = Math.max(-30 * U, this.fallV - 24 * U * dt)), vz: b.vz, w: 1.5 * U, h: 0.5 * U, ground: false }
      if (afloat) this.fallV = 0
      moveBody(w, q, dt, 0)
      b.vx = q.vx; b.vz = q.vz; if (q.ground) this.fallV = 0
      r.x = q.x; r.y = q.y; r.z = q.z
      if (Math.hypot(b.vx, b.vz) > 0.6) { const to = Math.atan2(-b.vx, -b.vz); r.yaw += Math.atan2(Math.sin(to - r.yaw), Math.cos(to - r.yaw)) * Math.min(1, dt * 2.6) }
    }
    const seats = SEATS[r.kind] ?? SEATS.raft, [off, up] = seats[r.seat] ?? seats[0]
    b.x = r.x + Math.sin(r.yaw) * off * U; b.z = r.z + Math.cos(r.yaw) * off * U; b.y = r.y + up * U; b.ground = true
    this.smoothY = b.y + r.lift; this.peak = b.y; this.wet = this.lava = 0
  }
  private fallV = 0
}
/** Height of the water a floating thing sits on, or null when there is none. */
export function surface(w: World, x: number, y: number, z: number): number | null {
  const X = Math.floor(x), Z = Math.floor(z)
  for (let Y = Math.floor(y) + 1; Y >= Math.floor(y) - 1; Y--) { const s = w.get(X, Y, Z); if (isFluid(s) && !isFluid(w.get(X, Y + 1, Z))) return Y + 0.875; if (SOLID[s]) return null }
  return null
}
