import { byKey, defOf, DIR6, ROT_DIR, SOLID } from '../content/blocks'
import { fluidAt, raycast } from '../engine/physics'
import { keyPos, posKey, type World } from '../engine/world'
import { GIVES } from '../works/power'
import type { Cfg } from '../net/codec'
import type { Census } from './census'
import { Hull, waterAt } from './hull'
import { floorAt, grip, heightAt } from './land'
import { follow, pace, rails, type Line } from './rails'
import type { Spun } from './groups'
import { about, add, clamp, cross, dot, len, mad, mul, norm, qmul, spin, sub, unspin, type V3 } from './math'
import { GRAVITY, type Held, type Physics } from './physics'
import type { Rig, Rigs } from './rigs'
import { WATER } from './weights'

/** What whoever sits at the helm wants. Everything from −1 to 1. */
export interface Ctl { gas: number; steer: number; up: number; brake: number; roll: number; /** Where they look: the nose of a plane follows it. */ aim: [number, number] | null; driver: boolean }
export const REST: Ctl = { gas: 0, steer: 0, up: 0, brake: 1, roll: 0, aim: null, driver: false }
/** Where the wind blows to: the way the clouds go. */
export const WIND: V3 = [-0.953, 0, -0.303]
/** What a block of sail pulls with, and how fast the wind is. A few pieces of cloth are curtains, not sails. */
export const SAIL = 2400, BREEZE = 13, SAILS = 6
/** One unit of power, as engines are measured, in watts. */
export const UNIT = 20000
const AIR = 215, DENSE = 10
/** What a propeller makes of its power in the air, and the most one blade can pull, in newtons. */
export const PULL = 2.6, BLADE = 50000
/** What a jet engine pushes with, in newtons, and the most a ballast tank takes in, in kilograms. */
export const JET = 220000, BALLAST = 32000
/** How well a rotor makes lift of its power: a large one moves much air slowly, which costs less. */
export const airy = (R: number) => clamp(25 / (R + 1), 3, 12)
/** Units a rotor can make use of: enough for all its blades to pull as hard as they can while it climbs. */
export const thirst = (p: { blades: number; R: number }) => Math.min(300, (p.blades * BLADE * (airy(p.R) + 3.6)) / (PULL * UNIT))

interface Part { r: Rig; p: V3; k: number; cfg: Cfg; /** What turns on it, where it is made of blocks. */ kid?: Rig }
export interface Wheel extends Part { R: number; front: boolean; left: number; steers: number; drives: boolean; auto?: boolean; track: boolean; /** A wheel made of blocks: how well its material grips, how much it gives, and whether it steers by turning slower than those on the other side. */ hold?: number; bounce?: number; skid?: boolean; /** Runs on rails, and the line it is on. */ rail?: boolean; line?: Line | null; /** How much stiffer its spring has become under a load it was not built for, such as a trailer. */ stiff?: number; /** How far it hangs below its middle, how far it has turned, where it steers. */ drop: number; roll: number; angle: number; on: boolean; slip: number; ground: number; at: V3 }
export interface Prop extends Part { axis: V3; blades: number; R: number; kind: 'prop' | 'paddle' | 'rotor' | 'tail'; wet: number; push: number; want: number; /** How far it has turned, and how fast it turns. */ roll: number; rate: number }
/** A jet engine: which way it pushes, how hard it should and does, and whether it holds the whole thing up. */
export interface Jet extends Part { axis: V3; up: boolean; want: number; burn: number }
export interface Flap extends Part { n: V3; pitch: number; roll: number; yaw: number; d: number; wet: boolean }
interface Wing { r: Rig; p: V3; n: V3 }
/** A wheel over a catapult or a cable: the block, what it is on, and where. */
interface Deck { s: number; on: Rig | null; at: V3 }

/** Everything about one vehicle that makes it go, and the forces that follow from it. */
/** Where along its width a wheel feels the ground, and where when it is fast. */
const FEEL = [-1, -0.72, -0.42, 0, 0.42, 0.72, 1], AHEAD = [...FEEL, 1.04, 1.08]
/** How far the body stands above where its wheels were built, so that it does not scrape along the ground. */
export const LIFT = 0.2
/** How high a step a wheel gets over: single blocks with every size, two blocks from size 1.75 on. */
export const climbs = (w: { R: number; track: boolean }) => clamp(w.R * 2, w.track ? 2 : 1.25, 3)
/** How high a step it takes in its stride. Anything higher costs speed. */
const easily = (w: { R: number; track: boolean }) => (w.track ? 1.2 : w.R * 1.3)
/** What a deck can do for planes: a track that throws them, and a cable that stops them. Both by block id. */
const TRACK = byKey.get('catapult')!.id, WIRE = byKey.get('arrester')!.id
/** How hard they do it, in blocks per second squared: a jet is off the bow of a ship after forty blocks. */
const THROW = 22, HAUL = 45
/** How fast a catapult throws and within how many blocks a cable stops, unless they are set. */
export const FLING = 42, RUN = 26
export class Drive {
  hull = new Hull()
  wheels: Wheel[] = []; /** The big wheels of an engine on rails: they turn with it and carry nothing. */ idle: Wheel[] = []; props: Prop[] = []; flaps: Flap[] = []; wings: Wing[] = []; jets: Jet[] = []; /** Ballast tanks. */ tanks: Part[] = []; burners: Part[] = []; engines: Part[] = []; /** Upright cloth. */ sails: Part[] = []; /** How strong the wind is. */ gale = 1
  fwd: V3 = [0, 0, -1]; side: V3 = [1, 0, 0]
  helm: Part | null = null
  ctl: Ctl = { ...REST }
  /** Share of its needs that arrives at a cell, 0–1, and what the cell would take now. */
  got: (k: number) => number = () => 1
  wants = new Map<number, number>()
  /** A signal that reaches a cell and takes over from the driver. */
  sig: (k: number) => number | undefined = () => undefined
  /** How hot the air in the balloon is, or how full the ballast tanks are, 0–1. */
  heat = 0
  /** Rotors or jets carry it. */
  hovers = false
  /** How much of what the rotors could lift is asked of them, how fast they turn by now, 0–1, and how high above the ground it is. */
  use = 0.3; spun = 0; over = 1e9
  /** The height it stays at, and whether it is meant to be under water. */
  private hold: number | null = null; private under = false
  private trim = 0; private area = 1
  /** Any wheel on the ground; in the water; how fast it goes ahead. */
  grounded = false; afloat = false; speed = 0; airborne = false
  /** Below this height, in the yard, the body gives way to steps while the wheels carry it, and the places there that feel the ground. */
  gives: ((x: number, z: number) => number) | null = null; private belly: V3[] = []; /** The highest ground its wheels stand on. */ private stands = 0; private most = 0; /** Which way a wall stands right before its wheels: 1 ahead, −1 behind. */ private wall = 0; private off = 1; private hard = false
  /** Being thrown by a catapult, 0–1, and where. */
  flung = 0; flungAt: V3 = [0, 0, 0]
  /** The cable that holds it back: what that is on, where it was caught there, how fast it came in, and how long the cable is. */
  hook: { on: Rig | null; at: V3; v: number; run: number; /** Where the cable is held at both sides. */ ends: [V3, V3] } | null = null
  /** Its wheels stand on something that can move itself. */
  aboard = false
  /** Couplings to something else, so the brakes stay open. */
  towed = false
  level = 1
  lift = 0
  /** What all engines aboard give at full power. */
  give = 0
  /** What the flaps are told: nose up, roll, turn. */
  cmd: V3 = [0, 0, 0]
  private revs = ''
  size: V3 = [1, 1, 1]
  /** How much of it the wind meets, seen from the side, from above and from ahead, in blocks. */
  face: V3 = [1, 1, 1]
  constructor(public r: Rig, private w: World, private rigs: Rigs, private cfgAt: (k: number) => Cfg | undefined, private bladesOf: (r: Rig, p: V3, axis: V3) => Spun | null) {}

  /** Looks at what there is, after blocks changed. */
  scan() {
    const fam = this.rigs.family(this.r), rev = fam.map((r) => r.id + ':' + r.rev).join()
    this.hull.build(this.w, this.r, this.rigs.of(this.r))
    if (rev === this.revs) return
    this.revs = rev
    const root = this.r, C = this.rigs.of(root), old = new Map([...this.wheels, ...this.idle].map((w) => [w.k, w])), oldP = new Map(this.props.map((w) => [w.k, w])), kid = (k: number) => fam.find((q) => q.at === k)
    this.wheels = []; this.props = []; this.flaps = []; this.wings = []; this.burners = []; this.engines = []; this.sails = []; this.tanks = []; const oldJ = new Map(this.jets.map((j) => [j.k, j])); this.jets = []; this.helm = null
    const part = (r: Rig, i: number): Part => { const c = this.rigs.of(r), p = c.pos(i), k = posKey(...p); return { r, p: c.mid(i), k, cfg: this.cfgAt(k) ?? {} } }
    const facing = (i: number) => DIR6[ROT_DIR[C.st[i] & 3]] as V3
    const h = C.list('helm')[0], s = C.list('seat')[0]
    if (h !== undefined) { this.helm = part(root, h); this.fwd = [...facing(h)] } else if (s !== undefined) this.fwd = [...facing(s)]; else { const b = root.box; this.fwd = b[3] - b[0] > b[5] - b[2] ? [1, 0, 0] : [0, 0, -1] }
    if (this.helm?.cfg.turn) for (let i = 0; i < ((this.helm.cfg.turn as number) & 3); i++) this.fwd = [-this.fwd[2], 0, this.fwd[0]]
    this.side = cross(this.fwd, [0, 1, 0]); const b = root.box; this.size = [Math.abs(this.side[0]) > 0.5 ? b[3] - b[0] : b[5] - b[2], b[4] - b[1], Math.abs(this.fwd[0]) > 0.5 ? b[3] - b[0] : b[5] - b[2]]
    const seen = [new Set<number>(), new Set<number>(), new Set<number>()], sf = Math.abs(this.fwd[0]) > 0.5
    // Blades and wheels made of blocks are no wings, whatever they are made of.
    const spun = new Set<number>()
    const com = C.com, long = this.size[2], wide = this.size[0]
    for (const r of fam) {
      const c = this.rigs.of(r), home = r === root, to = (p: V3): V3 => (home ? p : root.local(...r.real(...p))), dir = (n: V3): V3 => (home ? n : unspin(root.O, spin(r.O, n)))
      for (const i of c.list('wheel')) {
        const p = part(r, i), size = clamp(Number(p.cfg.size ?? 1), 1, 3), d = sub(to(p.p), com), o = old.get(p.k), steer = p.cfg.steer as string | undefined
        this.wheels.push({ ...p, R: size / 2, front: dot(d, this.fwd) > 0, left: dot(d, this.side) < 0 ? 1 : -1, steers: steer === 'yes' ? 1 : steer === 'no' ? 0 : steer === 'back' ? -1 : dot(d, this.fwd) > long * 0.16 ? 1 : 0, drives: p.cfg.drive !== 'no', auto: !p.cfg.drive, track: !!p.cfg.track, drop: o?.drop ?? 0, stiff: o?.stiff, roll: o?.roll ?? 0, angle: o?.angle ?? 0, on: false, slip: 0, ground: 0, at: p.p })
      }
      for (const i of c.list('rail_truck')) {
        const p = part(r, i), d = sub(to(p.p), com), o = old.get(p.k); rails.used = true
        this.wheels.push({ ...p, R: 5 / 16, front: dot(d, this.fwd) > 0, left: dot(d, this.side) < 0 ? 1 : -1, steers: 0, drives: p.cfg.drive !== 'no', track: false, rail: true, line: o?.line ?? null, drop: 0, roll: o?.roll ?? 0, angle: o?.angle ?? 0, on: false, slip: 0, ground: 0, at: p.p })
      }
      for (const i of c.list('hub')) {
        const p = part(r, i), axis = DIR6[c.st[i] & 7] as V3, a = dir(axis), role = p.cfg.role as string | undefined, b = this.bladesOf(r, c.pos(i), axis); if (b) for (const q of b.cells) spun.add(q); if (!b || role === 'aim' || role === 'spin' || ['aim', 'set', 'on'].includes(String(p.cfg.mode))) continue
        const along = Math.abs(dot(a, this.fwd)), across = Math.abs(dot(a, this.side)), d = sub(to(p.p), com)
        if (role === 'wheel' || (!role && across > 0.7 && b.round && dot(d, [0, 1, 0]) <= 0.5 && b.radius >= 1 && !b.blades)) { const o = old.get(p.k); this.wheels.push({ ...p, kid: kid(p.k), R: b.radius, front: dot(d, this.fwd) > 0, left: dot(d, this.side) < 0 ? 1 : -1, steers: 0, drives: true, track: false, drop: o?.drop ?? 0, roll: o?.roll ?? 0, angle: 0, on: false, slip: 0, ground: 0, at: p.p, ...this.rim(b.cells) }); continue }
        if (!b.blades) continue
        const o = oldP.get(p.k); this.props.push({ ...p, kid: kid(p.k), roll: o?.roll ?? 0, rate: o?.rate ?? 0, axis, blades: b.blades, R: b.radius, kind: Math.abs(a[1]) > 0.7 ? 'rotor' : across > along ? 'paddle' : 'prop', wet: 0, push: 0, want: 0 })
      }
      for (const i of c.list('burner')) this.burners.push(part(r, i))
      for (const i of c.list('ballast')) this.tanks.push(part(r, i))
      for (const i of c.list('jet_engine')) { const p = part(r, i), axis = DIR6[c.st[i] & 7] as V3; this.jets.push({ ...p, axis, up: dir(axis)[1] > 0.7, want: 0, burn: oldJ.get(p.k)?.burn ?? 0 }) }
      for (const i of c.list('steam_engine', 'combustion_engine', 'motor', 'crank')) this.engines.push(part(r, i))
    }
    for (const r of fam) for (const i of this.rigs.of(r).list('sail')) if (!spun.has(posKey(...this.rigs.of(r).pos(i)))) this.sails.push(part(r, i))
    if (this.sails.length < SAILS) this.sails = []
    this.give = this.engines.reduce((n, e) => n + (GIVES[defOf(this.w.get(...keyPos(e.k))).key] ?? 0), 0)
    for (const r of fam) {
      const c = this.rigs.of(r), home = r === root, to = (p: V3): V3 => (home ? p : root.local(...r.real(...p))), dir = (n: V3): V3 => (home ? n : unspin(root.O, spin(r.O, n)))
      for (const i of c.list('flap')) {
        const p = part(r, i); if (spun.has(p.k)) continue; const v = c.st[i] & 63, n: V3 = v & 4 ? (([1, 3].includes(v & 3) ? [0, 0, 1] : [1, 0, 0]) as V3) : [0, 1, 0], q = dir(n), d = sub(to(p.p), com), f = dot(d, this.fwd), s = dot(d, this.side), role = p.cfg.role as string | undefined, inv = p.cfg.invert ? -1 : 1
        const flat = Math.abs(q[1]) > 0.7, upright = Math.abs(dot(q, this.side)) > 0.7, sg = flat ? Math.sign(q[1]) : Math.sign(dot(q, this.side)), aileron = flat && Math.abs(s) > Math.max(1, wide * 0.18) && Math.abs(f) < Math.max(3, long * 0.3)
        this.flaps.push({ ...p, n, d: 0, wet: false, pitch: (role ? role === 'pitch' : flat && !aileron) ? (Math.sign(f) || 1) * sg * inv : 0, roll: (role ? role === 'roll' : aileron) ? -Math.sign(s) * sg * inv : 0, yaw: (role ? role === 'yaw' : upright) ? (Math.sign(f) || -1) * sg * inv : 0 })
      }
      for (const i of c.list('wing')) { if (spun.has(posKey(...c.pos(i)))) continue; const f = c.st[i] & 3; this.wings.push({ r, p: c.mid(i), n: f === 0 ? [0, 1, 0] : f === 1 ? [1, 0, 0] : [0, 0, 1] }) }
      for (const i of c.list('wing_slope')) { if (spun.has(posKey(...c.pos(i)))) continue; const d = DIR6[ROT_DIR[c.st[i] & 3]]; this.wings.push({ r, p: c.mid(i), n: norm([-d[0], 1, -d[2]]) }) }
      for (let i = 0; i < c.n; i++) if (c.vol[i] > 0.05 && !spun.has(posKey(...c.pos(i)))) { const p = to(c.mid(i)), x = Math.floor(p[0]) & 511, y = Math.floor(p[1]) & 511, z = Math.floor(p[2]) & 511; seen[0].add((sf ? x : z) * 512 + y); seen[1].add(x * 512 + z); seen[2].add((sf ? z : x) * 512 + y) }
    }
    // With a rotor above, whatever turns sideways holds the tail.
    if (this.props.some((p) => p.kind === 'rotor')) for (const p of this.props) if (p.kind === 'paddle') p.kind = 'tail'
    const weight = fam.reduce((n, r) => n + this.rigs.of(r).mass, 0) * GRAVITY, lifts = this.props.reduce((n, p) => n + (p.kind === 'rotor' ? p.blades * BLADE : 0), 0) + this.jets.reduce((n, j) => n + (j.up ? JET : 0), 0)
    this.hovers = this.hull.hot <= 8 && lifts > weight * 0.5 && !(this.wings.length >= 4 && (this.props.some((p) => p.kind === 'prop') || this.jets.some((j) => !j.up)))
    this.idle = this.wheels.some((w) => w.rail) ? this.wheels.filter((w) => !w.rail && !w.kid) : []; if (this.idle.length) this.wheels = this.wheels.filter((w) => w.rail || w.kid)
    // Wheels made of blocks turn like tracks do, one side against the other, unless something else steers.
    if (!this.wheels.some((w) => w.steers || w.track || w.rail)) for (const w of this.wheels) w.skid = w.hold !== undefined
    // A plane rolls; its propellers do the pulling.
    if (this.hovers || (this.wings.length > 3 && (this.props.length || this.jets.length))) for (const w of this.wheels) if (w.auto) w.drives = false
    this.face = [seen[0].size, seen[1].size, seen[2].size]
    this.feel(C)
  }
  /** How high a step its wheels get over, and where its belly could touch it. */
  private feel(C: Census) {
    this.gives = null; this.belly = []; if (!this.wheels.length || this.wheels.some((w) => w.rail)) return
    const l = this.fwd, s = this.side, W = this.wheels.map((w) => ({ p: w.r === this.r ? w.p : this.r.local(...w.r.real(...w.p)), w })), foot = Math.min(...W.map((q) => q.p[1] - q.w.R)), under = Math.min(...W.map((q) => q.p[1] - q.w.R + climbs(q.w))), most = foot + Math.ceil(under - foot - 0.55) + 0.6, f0 = Math.min(...W.map((q) => dot(q.p, l))), f1 = Math.max(...W.map((q) => dot(q.p, l)))
    this.most = Math.max(...this.wheels.map(climbs))
    // Ahead of the front wheels and behind the rear ones it gives way a little higher up, like a bumper that is cut back.
    const gives = (this.gives = (x: number, z: number) => { const f = x * l[0] + z * l[2], d = Math.max(f - f1, f0 - f), near = Math.min(...W.map((q) => Math.abs(dot(q.p, l) - f))); const y = under + clamp((d - 0.5) * 0.4, 0, 0.6) + (this.wings.length > 3 ? 0 : clamp((near - 2.5) * 0.25, 0, 0.8)); return d > 0 && !this.towed ? Math.min(y, Math.max(under, most)) : y })
    const a: [number, V3][] = []; let lo = 1e9, hi = -1e9, ls = 1e9, hs = -1e9
    const low = new Map<number, number>(); for (let i = 0; i < C.n; i++) if (SOLID[C.st[i]]) { const [x, y, z] = C.pos(i); if (y < gives(x + 0.5, z + 0.5) - 0.02) { const k = posKey(x, 0, z); if ((low.get(k) ?? 1e9) > y) low.set(k, y) } }
    for (const [k, y] of low) { const [x, , z] = keyPos(k), p: V3 = [x + 0.5, y, z + 0.5], f = dot(p, l), g = dot(p, s); lo = Math.min(lo, f); hi = Math.max(hi, f); ls = Math.min(ls, g); hs = Math.max(hs, g); a.push([y, p]) }
    // At most three across and a dozen along, the lowest of each patch.
    const nl = Math.min(12, Math.round(hi - lo) + 1), ns = Math.min(3, Math.round(hs - ls) + 1), best = new Map<number, [number, V3]>()
    for (const q of a) { const i = Math.round(((dot(q[1], l) - lo) / Math.max(0.01, hi - lo)) * (nl - 1)), j = Math.round(((dot(q[1], s) - ls) / Math.max(0.01, hs - ls)) * (ns - 1)), o = best.get(i * 4 + j); if (!o || q[0] < o[0]) best.set(i * 4 + j, q) }
    this.belly = [...best.values()].map((q) => q[1])
  }
  /** Turns propellers and block-built wheels, as a picture only. */
  whirl(dt: number) {
    for (const w of this.idle) w.roll += (this.speed * dt) / w.R
    for (const p of this.props) { const go = p.want * Math.min(1, this.got(p.k) * 1.4) * (this.wants.get(p.k) ? 1 : 0), top = (p.kind === 'paddle' ? 5 : p.kind === 'rotor' ? 34 : 26) / (1 + p.R * 0.22); p.rate += (go * top - p.rate) * Math.min(1, dt * (go ? 1.6 : 0.7)); p.roll = (p.roll + p.rate * dt) % (Math.PI * 2); if (p.kid && Math.abs(p.rate) > 0.01) p.kid.O = qmul(p.kid.O, about(p.axis, p.roll)) }
    const up = spin(this.r.O, [0, 1, 0]); for (const w of this.wheels) if (w.kid) { const a = DIR6[this.w.get(...cell(w.p)) & 7] as V3; w.kid.O = qmul(w.kid.O, about(a, -w.roll * (dot(a, this.side) < 0 ? -1 : 1))); w.kid.P = mad(w.kid.P, up, -w.drop) }
  }
  /** What kind of vehicle this is, by what it has. */
  get kind(): 'land' | 'water' | 'air' | 'heli' | 'ship' | 'none' { return this.hovers ? 'heli' : this.wings.length >= 4 && !this.tanks.length && (this.props.length || this.jets.length) ? 'air' : this.hull.hot > 8 ? 'ship' : this.wheels.length && !this.afloat ? 'land' : this.props.length || this.jets.length || this.hull.rooms.length ? 'water' : this.wheels.length ? 'land' : 'none' }
  /** Notes what each part would draw at the present settings. Also run where the vehicle is not moved, so that fuel is counted. */
  demand() {
    const c = this.ctl, W = this.wants; W.clear()
    const gas = Math.abs(c.gas), dr = this.wheels.filter((w) => w.drives)
    for (const w of dr) { const g = Math.min(1, Math.max(Math.abs(this.sig(w.k) ?? c.gas), w.track ? Math.abs(c.steer) * 0.7 : 0)); if (g > 0.01) { /* Wheels make use of strong engines. */ const own = w.rail ? 32 : 30 + w.R * 20; W.set(w.k, clamp(this.give / dr.length, own, own * (w.rail ? 8 : 2.5)) * g) } }
    for (const j of this.jets) { const s = this.sig(j.k), a = dot(j.axis, this.fwd); j.want = clamp(s !== undefined ? s : j.up ? (this.hovers ? (c.driver ? Math.max(0.02, this.use) : 0) : Math.max(0, c.up)) : Math.abs(a) > 0.5 ? c.gas * Math.sign(a) : 0, 0, 1) }
    // Two rotors turn against each other, so that the body stays still between them.
    if (this.hovers) { let i = 0; for (const p of this.props) if (p.kind === 'rotor' || p.kind === 'tail') { const s = this.sig(p.k), on = s !== undefined ? Math.abs(s) : c.driver ? 1 : 0; p.want = on * (p.kind === 'rotor' && i++ % 2 ? -1 : 1); if (on > 0.01) W.set(p.k, p.kind === 'tail' ? 8 : thirst(p) * Math.max(0.1, this.use) * on) } }
    for (const p of this.props) { if (p.kind === 'tail' || (this.hovers && p.kind === 'rotor')) continue; const s = this.sig(p.k), g = s !== undefined ? Math.abs(s) : p.kind === 'rotor' ? 0.5 + c.up * 0.5 : gas; p.want = s ?? (p.kind === 'rotor' ? (c.driver ? 0.6 + c.up * 0.4 : 0) : c.gas); if (g > 0.01 && (p.kind !== 'rotor' || c.driver || s !== undefined)) W.set(p.k, Math.min(p.kind === 'prop' && p.wet > 0.3 ? 600 : 200, p.blades * 40) * g) }
  }

  /** Whether something stands before its bumper that is too high for it: 1 ahead, −1 behind. */
  private meets(way: number): number {
    const b = this.r.box, l = this.fwd, s = this.side, m: V3 = [(b[0] + b[3]) / 2, b[1], (b[2] + b[5]) / 2], long = Math.abs((b[3] - b[0]) * l[0] + (b[5] - b[2]) * l[2]) / 2 + 0.35, wide = Math.abs((b[3] - b[0]) * s[0] + (b[5] - b[2]) * s[2]) * 0.3, y = Math.floor(this.stands + this.most + 0.2)
    for (const q of [-wide, wide]) { const p = this.r.real(...mad(mad(m, l, long * way), s, q)); if (SOLID[this.w.get(Math.floor(p[0]), y, Math.floor(p[2]))]) return way } return 0
  }
  /** All forces for one step. */
  forces(h: Held, dt: number, phys: Physics, push = (f: V3, at: V3) => phys.push(h, f, at)) {
    const r = this.r, O = r.O, c = this.ctl, m = h.mass, g = GRAVITY, up = spin(O, [0, 1, 0]), fw = spin(O, this.fwd), rt = spin(O, this.side), v = add(r.v, cross(r.w, spin(O, h.com))), V = len(v), n = this.wheels.length
    this.speed = dot(v, fw); this.level = r.cfg.steady ?? 1
    const I = h.inertia, spinUp = (axis: V3) => { const l = unspin(O, axis); return Math.max(1, I[0] * l[0] * l[0] + I[1] * l[1] * l[1] + I[2] * l[2] * l[2] + 2 * (I[3] * l[0] * l[1] + I[4] * l[0] * l[2] + I[5] * l[1] * l[2])) }
    const twist = (t: V3) => { h.t[0] += t[0]; h.t[1] += t[1]; h.t[2] += t[2] }
    let load = 0
    // ---- water
    const mid = r.middle()
    this.hull.step(r, dt, (x, z) => waterAt(this.w, x, z, mid[1], Math.ceil(r.radius) + 3, Math.ceil(r.radius) + 3), push, g, (kg, at) => { load += kg; push([0, -kg * g, 0], r.real(...at)) })
    for (const k of this.rigs.family(r)) if (k !== r) { const q = this.rigs.of(k), a = k.middle(), l = waterAt(this.w, a[0], a[2], a[1], 8, 8); if (l > a[1] - k.radius) for (let i = 0; i < q.n; i += 1) { const p = k.real(...q.mid(i)), s = clamp(l - p[1] + 0.5, 0, 1); if (s > 0 && q.vol[i] > 0.02) push([0, q.vol[i] * s * WATER * g, 0], p) } }
    const sunk = this.hull.sunk, share = this.hull.total ? Math.min(1, sunk / Math.max(1, Math.min(this.hull.total, m / WATER))) : 0
    this.afloat = sunk > 0.4 && sunk * WATER > m * 0.25
    if (sunk > 0) {
      const [wide, high, long] = this.size, deep = clamp(this.hull.depth, 0.1, high), slim = 0.05 + 0.24 * clamp(wide / Math.max(1, long), 0.1, 1.2), vf = dot(v, fw), vs = dot(v, rt), vu = dot(v, up), q = 500, glide = vf > 3 && !this.under ? Math.min(0.5, (q * 0.05 * wide * long * vf * vf * Math.min(1, share * 3)) / (m * g)) : 0
      const cap = (f: number, a: number) => clamp(f, -Math.abs(a) * m * 0.7 / dt, Math.abs(a) * m * 0.7 / dt)
      const F = add(add(mul(fw, -cap(q * slim * wide * deep * vf * Math.abs(vf) * (1 - glide) + sunk * 45 * clamp(14 / long, 0.4, 1) * vf, vf)), mul(rt, -cap(q * 0.75 * long * deep * vs * Math.abs(vs) + sunk * 500 * vs, vs))), mul(up, -cap(q * 0.6 * long * wide * Math.min(1, share) * vu * Math.abs(vu) + sunk * 900 * vu, vu)))
      push(F, h.cw)
      // At speed a flat hull climbs onto the water and glides over it.
      if (glide) push([0, m * g * glide, 0], mad(h.cw, fw, long * 0.04))
      const drag = 1.15 * share * (1 + V * 0.03); for (const [a, k] of [[fw, 1.3], [rt, 1.5], [up, 1.1]] as const) twist(mul(a, -dot(r.w, a) * spinUp(a) * Math.min(drag * k, 0.6 / dt)))
    }
    // ---- wheels
    this.grounded = this.aboard = false
    if (n) { this.rollOn(h, dt, push, { m: m + load, up, fw, v, g, twist, spinUp }); this.slide(h, dt, phys, push, m + load, up, v); if (this.level && this.grounded && !this.aboard && this.gives && (this.wings.length < 4 || Math.abs(this.speed) < 9)) this.lean(h, dt, push, twist, m + load, up, fw, rt, spinUp) }
    if (this.hovers) { this.over = this.height(); if (this.over < 0.35 && up[1] > 0.7) this.grounded = true } else this.over = 1e9
    this.airborne = !this.grounded && !this.afloat
    if (this.tanks.length && !this.hull.hot) this.dive(h, dt, push, m + load, v, twist)
    // ---- air
    const wind = this.wings.length > 3 ? 1.7 : this.afloat ? 3 : 5, [fs, ft, ff] = this.face, dry = 1 - Math.min(1, share) * 0.6
    if (V > 0.05) { const a = (Math.abs(dot(v, fw)) * ff + Math.abs(dot(v, rt)) * fs * 1.3 + Math.abs(dot(v, up)) * ft * 1.3) / V, ship = this.hull.hot > 8 && this.burners.length ? 0.8 : 1, F = Math.min(wind * a * V * V * dry * ship + (V > 43 ? m * (V - 43) * 2.5 : 0), (m * V * 0.5) / dt); push(mul(v, -F / V), h.cw) }
    twist(mul(r.w, -spinUp(norm(len(r.w) > 1e-4 ? r.w : up)) * Math.min(0.35 + V * 0.01, 0.5 / dt)))
    this.fly(h, dt, push, { m: m + load, up, fw, rt, v, V, g, twist, spinUp })
    if (this.sails.length && !this.airborne) this.sail(h, push, twist, fw, rt, v)
    // ---- jets
    for (const j of this.jets) {
      const at = j.r.real(...j.p), go = fluidAt(this.w, ...at) ? 0 : j.want * this.got(j.k); j.burn += clamp(go - j.burn, -dt * 1.6, dt * (j.up ? 1.6 : 0.8)); if (j.burn < 0.01 || (j.up && this.hovers)) continue
      push(mul(spin(j.r.O, j.axis), j.burn * JET), this.level && !j.up ? mad(at, up, -dot(sub(at, h.cw), up) * 0.7) : at)
    }
    if (this.hovers) this.hover(h, dt, push, { m: m + load, up, fw, rt, v, g, twist, spinUp })
    // ---- propellers
    for (const p of this.props) {
      if (this.hovers && (p.kind === 'rotor' || p.kind === 'tail')) { p.push = 0; continue }
      const at = p.r.real(...p.p), axis = spin(p.r.O, p.axis), water = fluidAt(this.w, ...at) === 1, wanted = p.want, power = (this.wants.get(p.k) ?? 0) * this.got(p.k) * UNIT
      const surf = waterAt(this.w, at[0], at[2], at[1], 5, 4); p.wet = water || surf > -1e8 ? clamp((surf - at[1]) / Math.max(1, p.R) * 0.5 + 0.55, 0, 1) : 0; p.push = 0
      if (power < 1 || Math.abs(wanted) < 0.01) continue
      const sign = Math.sign(wanted)
      if (p.kind === 'paddle') { const l = waterAt(this.w, at[0], at[2], at[1], 4, 6); if (l < at[1] - 5) continue; const vf = Math.max(0, dot(v, fw) * sign), T = Math.min((0.6 * power) / (vf + 3), p.blades * 12000); p.push = T * sign; push(mul(fw, T * sign), at); continue }
      const va = add(p.r.v, cross(r.w, sub(at, r.P))), dirs = p.kind === 'rotor' ? mul(axis, Math.sign(axis[1]) || 1) : mul(axis, Math.sign(dot(axis, fw)) || 1), along = Math.max(0, dot(p.r === r ? va : v, dirs) * sign), T = Math.min(((PULL - p.wet * 1.8) * power) / (along + 9 - p.wet * 5), p.blades * BLADE)
      // An engine at the stern swivels a little, so that a boat without a rudder can still be steered.
      const behind = dot(sub(at, h.cw), fw) < -0.5 && p.kind === 'prop' && p.wet > 0.3, d = behind ? norm(add(dirs, mul(rt, -c.steer * 0.3))) : dirs
      p.push = T * sign; push(mul(d, T * sign), p.kind === 'prop' && p.wet < 0.3 && this.level ? mad(at, up, -dot(sub(at, h.cw), up) * 0.6) : at)
    }
    // ---- quiet help
    if (this.level) this.steady(h, { m: m + load, up, fw, rt, V, g, twist, spinUp, share })
    this.wait(h, phys, v, m, push)
  }
  /** How high its lowest point stands above the ground or whatever deck is below it. */
  private height(): number {
    const r = this.r, [x0, y0, z0, x1, , z1] = r.box, others = this.rigs.near(...r.middle(), r.radius + 12).filter((o) => this.rigs.root(o) !== r); let best = 1e9
    for (const [a, b] of FEET) {
      const p = r.real(x0 + (x1 - x0) * a, y0, z0 + (z1 - z0) * b), hit = floorAt(this.w, p[0], p[1] + 1.2, p[2], 40); if (hit) best = Math.min(best, p[1] - hit[0])
      for (const o of others) { const d = unspin(o.O, [0, -1, 0]), t = raycast(this.w, ...o.local(p[0], p[1] + 1.2, p[2]), ...d, 14); if (t && t.dist > 0) best = Math.min(best, t.dist - 1.2) }
    }
    return best
  }
  /** Whether its rotors turn it round: a single one does, as long as nothing holds the tail. */
  get twists() { const n = this.props.filter((p) => p.kind === 'rotor').length; return n === 1 && !this.jets.some((j) => j.up) && !this.props.some((p) => p.kind === 'tail' && p.blades > 1) }
  /** Helicopters, and rockets that stand on their jets: carried from above, moved by leaning over. */
  private hover(h: Held, dt: number, push: (f: V3, at: V3) => void, q: { m: number; up: V3; fw: V3; rt: V3; v: V3; g: number; twist: (t: V3) => void; spinUp: (a: V3) => number }) {
    const { m, up, fw, rt, v, g, twist, spinUp } = q, c = this.ctl, on = c.driver, vy = v[1], down = this.grounded || this.afloat
    const rotors = this.props.filter((p) => p.kind === 'rotor'), jets = this.jets.filter((j) => j.up)
    // ---- what it can lift right now
    let runs = 0, all = 0; const each: { at: V3; f: number; j?: Jet }[] = []
    for (const p of rotors) { const a = this.got(p.k) * Math.min(1, Math.abs(p.want)); runs = Math.max(runs, a > 0.05 ? 1 : 0); const at = p.r.real(...p.p), wet = fluidAt(this.w, ...at) ? 0.15 : 1; const got = this.got(p.k), units = thirst(p) * Math.min(1, Math.abs(p.want)) * (got < 0.99 ? got * Math.max(0.1, this.use) : 1); each.push({ at, f: Math.min((PULL * units * UNIT) / (airy(p.R) + Math.max(0, vy) * 0.45), p.blades * BLADE) * wet * this.spun ** 2 }); all += thirst(p) }
    for (const j of jets) { const at = j.r.real(...j.p), a = fluidAt(this.w, ...at) ? 0 : this.got(j.k); runs = Math.max(runs, a > 0 ? 1 : 0); each.push({ at, f: JET * a * Math.max(this.spun, 0.3), j }) }
    this.spun = clamp(this.spun + ((on && runs ? 1 : 0) - this.spun > 0 ? 0.55 : -0.3) * dt, 0, 1); const can = each.reduce((a, e) => a + e.f, 0)
    // ---- up and down: it stays at its height unless it is told otherwise, and sets down softly
    if (!on || Math.abs(c.up) > 0.05 || down) this.hold = null; else if (this.hold === null && Math.abs(vy) < 0.7) this.hold = h.cw[1]
    const wish = c.up > 0.05 ? c.up * 8 : c.up < -0.05 ? c.up * clamp(1 + this.over * 0.55, 1, 9) : this.hold !== null ? clamp((this.hold - h.cw[1]) * 1.4, -2, 2) : 0
    const need = !on || (down && c.up <= 0.05) ? 0 : clamp(m * g + m * (wish - vy) * (this.level ? 2.4 : 1.2), 0, m * g * 2.2) / Math.max(0.55, up[1])
    const total = Math.min(can, need), part = can > 1 ? total / can : 0, asks = all ? (Math.min(need, rotors.reduce((a, p) => a + p.blades * BLADE, 0)) * (rotors.reduce((a, p) => a + airy(p.R), 0) / rotors.length + Math.max(0, vy) * 0.45)) / (PULL * UNIT * all) : jets.length ? need / (jets.length * JET) : part
    this.use += (clamp(asks, 0, 1) - this.use) * Math.min(1, dt * 7)
    for (const e of each) if (e.f > 1) { const d = sub(e.at, h.cw), flat = sub(d, mul(up, dot(d, up))), F = e.f * part; if (e.j) e.j.burn = clamp(F / JET, 0, 1); push(mul(up, F), sub(e.at, mul(flat, 0.92 * Math.min(1, this.level)))) } else if (e.j) e.j.burn = 0
    // Without power the air keeps the rotors turning, and they let it down gently.
    const free = rotors.length && vy < -2 && !down ? clamp((-vy / (this.over < 6 ? 5 : 8)) ** 2, 0, 1.6) * clamp(1 - total / (m * g), 0, 1) * clamp(up[1], 0, 1) * clamp(rotors.reduce((a, p) => a + p.blades * BLADE, 0) / (m * g), 0, 1) : 0; if (free) push(mul(up, m * g * free), h.cw)
    // ---- leaning
    const grip = clamp(total / (m * g * 0.5), 0, 1) || 0, A = Math.max(grip, Math.min(1, free) * 0.6) * (down ? 0.25 : 1); if (A < 0.02) return
    const l = Math.hypot(fw[0], fw[2]) || 1, f: V3 = [fw[0] / l, 0, fw[2] / l], s: V3 = [-f[2], 0, f[0]], aim = on ? c.aim : null, vf = dot(v, f), vs = dot(v, s), side = aim ? c.steer : c.roll, idle = down || !on
    // The help stops it when nobody pushes it on. Without it the keys only lean it over.
    const lf = idle ? 0 : this.level ? clamp((c.gas * (c.gas < 0 ? 12 : 28) - vf) * 0.05, -0.36, 0.36) : c.gas * 0.4, ls = idle ? 0 : this.level ? clamp((side * 14 - vs) * 0.05, -0.32, 0.32) : side * 0.4
    const U = norm([f[0] * Math.tan(lf) + s[0] * Math.tan(ls), 1, f[2] * Math.tan(lf) + s[2] * Math.tan(ls)]), lean = cross(up, U), k = len(lean); if (k > 1e-4) { const a = mul(lean, 1 / k); twist(mul(a, spinUp(a) * Math.min(k, 0.8) * 9 * A)) }
    const wu = dot(this.r.w, up), w = sub(this.r.w, mul(up, wu)), n = len(w); if (n > 1e-3) twist(mul(w, -spinUp(mul(w, 1 / n)) * 4.5 * A))
    // ---- turning: the nose follows where one looks
    let turn = -wu; const twists = this.twists
    if (aim) { const ax = -Math.sin(aim[0]), az = -Math.cos(aim[0]); turn = clamp(Math.atan2(-ax * f[2] + az * f[0], ax * f[0] + az * f[2]) * 2.4, -1.5, 1.5) } else if (on) turn = c.steer * 1.2; else turn = 0
    if (twists) turn = 0.75 * grip + turn * 0.15
    twist(mul(up, clamp(-(turn + wu) * 4, -4, 4) * spinUp(up) * A * (down ? 0.3 : 1)))
  }
  /** Ballast tanks: they let water in to go down and blow it out to come up, and keep it at the depth it has. */
  private dive(h: Held, dt: number, push: (f: V3, at: V3) => void, m: number, v: V3, twist: (t: V3) => void) {
    const c = this.ctl, up = c.driver ? c.up : 0, cap = this.tanks.length * BALLAST, wet = this.hull.sunk * WATER
    if (up < -0.05 && this.afloat) this.under = true; else if (up > 0.05 && this.hull.sunk < this.hull.total * 0.93) this.under = false
    const deep = this.hull.level - h.cw[1]; if (Math.abs(up) > 0.05 || !this.under) this.hold = null; else if (this.hold === null && Math.abs(v[1]) < 0.4) this.hold = deep
    const wish = Math.abs(up) > 0.05 ? up * 3.4 : this.hold !== null ? clamp((deep - this.hold) * 0.5, -0.8, 0.8) : 0; let off = v[1] - wish; if (up && Math.sign(off) === Math.sign(up)) off = 0
    const fill = this.under && this.afloat ? clamp((wet - m + m * off * 0.15) / cap, 0, 1) : 0; this.heat += clamp(fill - this.heat, -dt * 0.4, dt * 0.3)
    // Under water nothing but its own weight keeps it level. The help shifts some ballast to where it is needed.
    if (this.level && this.under && this.hull.sunk > this.hull.total * 0.8) { const d = sub(this.hull.mid, h.cw); twist(mul(cross([d[0], 0, d[2]], [0, wet * GRAVITY, 0]), -0.95)) }
    let n = 0, all = 0; const own = this.tanks.map((t) => { const s = this.sig(t.k); if (s === undefined) n++; return s === undefined ? -1 : clamp(s, 0, 1) }), rest = n ? this.heat : 0
    // Tanks that stand far to one end would tip it over; the help keeps it level.
    this.tanks.forEach((t, i) => { const kg = (own[i] < 0 ? rest : own[i]) * BALLAST; all += kg; if (kg < 1) return; const at = t.r.real(...t.p), d = sub(at, h.cw); push([0, -kg * GRAVITY, 0], own[i] < 0 && this.level ? [h.cw[0] + d[0] * 0.08, at[1], h.cw[2] + d[2] * 0.08] : at) }); this.sunkBy = all
  }
  /** Somebody else looked after it until now. */
  take(heat: number) { this.heat = heat; this.under = heat > 0.02; this.hold = null }
  /** Meant to be under water, and how far its top is below the surface. */
  get dives() { return this.under }
  get deep() { return this.hull.level > -1e8 ? this.hull.level - this.r.middle()[1] - (this.r.box[4] - this.r.box[1]) / 2 : 0 }
  /** Water in the ballast tanks, in kilograms. */
  sunkBy = 0
  /** Sails, always set as well as they can be: they pull best with the wind from the side or from behind, and a little against it. */
  private sail(h: Held, push: (f: V3, at: V3) => void, twist: (t: V3) => void, fw: V3, rt: V3, v: V3) {
    const c = this.ctl; if (!c.driver || Math.abs(c.gas) < 0.02) return
    const with_ = dot(fw, WIND), most = BREEZE * this.gale, F = this.sails.length * SAIL * this.gale * (0.35 + 0.65 * clamp(1 + with_, 0, 1)) * (c.gas > 0 ? c.gas : c.gas * 0.3) * clamp(1 - (dot(v, fw) * Math.sign(c.gas)) / most, 0, 1)
    push(mul(fw, F), h.cw); let y = 0; for (const s of this.sails) y += s.r.real(...s.p)[1]
    // The wind leans it over a little.
    twist(mul(fw, dot(WIND, rt) * Math.abs(F) * clamp(y / this.sails.length - h.cw[1], 0, 12) * 0.5))
  }
  /** How fast it was before it had to slow down for land that is still on its way. */
  private ease = 0
  /** Slows down whatever is faster than the land arrives, holds it up meanwhile if it flies, and gives it its speed back afterwards. */
  private wait(h: Held, phys: Physics, v: V3, m: number, push: (f: V3, at: V3) => void) {
    const V = Math.hypot(v[0], v[2]); if (V < 8 && !this.ease) return
    const was = this.ease || V, u: V3 = V > 0.5 ? [v[0] / V, 0, v[2] / V] : this.fwd, T = Math.min(1.5, 64 / was), D = Math.max(0, phys.clear(h.cw[0], h.cw[2], u[0], u[2], this.r.radius + V * T + 8) - this.r.radius), short = D < V * T
    if (!short && !this.ease) return
    const fly = this.airborne && this.hull.hot <= 0; this.ease = was
    if (short) push(mul(u, -clamp((V - Math.max(4, D / T)) * 3, 0, 25) * m), h.cw)
    else if (!fly || V > was * 0.96 || this.ctl.gas < 0) { this.ease = 0; return } else push(mul(u, clamp((was - V) * 1.2, 1, 12) * m), h.cw)
    if (fly) push([0, m * clamp(1 - (V / was) ** 2, 0, 1) * (GRAVITY + clamp(-v[1], 0, 5) * 7), 0], h.cw)
  }

  /** The low edge of the body: carried softly over steps while the wheels are down, hard when it lands on its belly. */
  private slide(h: Held, dt: number, phys: Physics, push: (f: V3, at: V3) => void, m: number, up: V3, v: V3) {
    this.off = this.grounded ? 0 : this.off + dt; if (this.off > 0.35 || up[1] < 0.55) this.hard = true; else if (v[1] > -9 && this.off === 0) this.hard = false
    const soft = !this.hard && !!this.gives; phys.rolls(h, soft); if (!soft) return
    for (const p of this.belly) {
      const at = this.r.real(...p), hit = floorAt(this.w, at[0] + v[0] * 0.05, at[1] + 1.05, at[2] + v[2] * 0.05, 1.1); if (!hit) continue
      if ((hit[0] === at[1] + 1.05 ? heightAt(this.w, at[0] + v[0] * 0.05, hit[0], at[2] + v[2] * 0.05, 3.5) : hit[0]) - this.stands > this.most + 0.26) continue
      const deep = hit[0] - at[1]; if (deep <= 0) continue; this.off = Math.min(this.off, 0.2)
      const vy = v[1] + h.r.w[2] * (at[0] - h.cw[0]) - h.r.w[0] * (at[2] - h.cw[2]); push([0, clamp(m * GRAVITY * Math.min(2.2, deep * 2.6) - m * vy * 3, 0, m * 60) / 4, 0], at)
    }
  }

  /** Which way the land goes up and down under it and just ahead, a little behind what it is. */
  private rise = 0
  /** Quiet help on rough land: the nose follows the land ahead, so that it does not run into the other side of a dip. */
  private lean(h: Held, dt: number, push: (f: V3, at: V3) => void, twist: (t: V3) => void, m: number, up: V3, fw: V3, rt: V3, spinUp: (a: V3) => number) {
    const V = this.speed, way = V < -0.5 ? -1 : 1, half = this.size[2] / 2, l = Math.hypot(fw[0], fw[2]) || 1, u = [fw[0] / l, fw[2] / l], c = this.r.middle(), low = c[1] - this.size[1] / 2
    const at = (d: number) => { const q = floorAt(this.w, c[0] + u[0] * d, low + 2.6 + Math.max(0, fw[1] * d), c[2] + u[1] * d, 6); return q && q[0] < low + 2.59 + Math.max(0, fw[1] * d) ? q[0] : null }
    let a = 0, n = 0, b = 0, k = 0, x = 0, y = 0
    for (const e of [0.4, 1, 1.5]) { const d = way * (half + Math.abs(V) * 0.12 * e), q = at(d); if (q !== null) { a += q; x += d; n++ } }
    for (const e of [0.2, 0.6, 0.9]) { const d = -way * half * e, q = at(d); if (q !== null) { b += q; y += d; k++ } }
    if (!n || !k) return
    const want = clamp(Math.atan2((a / n - b / k) * Math.sign(x / n - y / k), Math.abs(x / n - y / k)), -0.7, 0.7); this.rise += (want - this.rise) * Math.min(1, dt * 9)
    const now = Math.asin(clamp(fw[1], -1, 1)), I = spinUp(rt), most = m * GRAVITY * this.size[2] * 0.35; twist(mul(rt, clamp(I * ((this.rise - now) * 40 - dot(h.r.w, rt) * 9), -most, most)))
    // Land that rises steeply right ahead: it slows down before it gets there.
    const steep = (want - now) * way; if (steep > 0.25 && Math.abs(V) > 8) push(mul(fw, -Math.sign(V) * m * Math.min(45, (Math.abs(V) - 7) * steep * 9)), h.cw)
  }

  /** What the outside of a wheel made of blocks is like to roll on: rubber grips, metal slips, cloth bounces. */
  private rim(cells: number[]): { hold: number; bounce: number } {
    let n = 0, hold = 0, bounce = 0
    for (const k of cells) { const d = defOf(this.w.get(...keyPos(k))); if (!d.id) continue; const key = d.key; n++; hold += /^(rubber|gel_block)/.test(key) ? 1.25 : d.sound === 'metal' ? 0.7 : d.sound === 'cloth' ? 0.95 : d.sound === 'wood' ? 0.9 : d.sound === 'glass' || /ice/.test(key) ? 0.4 : 0.85; bounce += /^gel_block/.test(key) ? 1.6 : d.sound === 'cloth' ? 1 : /^rubber/.test(key) ? 0.25 : 0 }
    return n ? { hold: hold / n, bounce: bounce / n } : { hold: 0.9, bounce: 0 }
  }
  /** How much of the weight each wheel carries, so that a vehicle stands level even with something heavy at one end. */
  private loads(h: Held, fw: V3, rt: V3): number[] {
    const n = this.wheels.length, q = this.wheels.map((w) => { const d = sub(w.r.real(...w.p), h.cw); return [dot(d, fw), dot(d, rt)] }); let a = 0, b = 0, xx = 0.01, xz = 0, zz = 0.01
    for (const [x, z] of q) { a += x; b += z; xx += x * x; xz += x * z; zz += z * z }
    a /= n; b /= n; xx = xx / n - a * a; xz = xz / n - a * b; zz = zz / n - b * b; const D = xx * zz - xz * xz; let p = 0, s = 0
    if (D > 0.02) { p = -(a * zz - b * xz) / D; s = -(b * xx - a * xz) / D } else if (xx > 0.1) p = -a / xx; else if (zz > 0.1) s = -b / zz
    const l = q.map(([x, z]) => clamp((1 + p * (x - a) + s * (z - b)) / n, 0.25 / n, 5 / n)), t = l.reduce((c, v) => c + v, 0); return l.map((v) => v / t)
  }
  private rollOn(h: Held, dt: number, push: (f: V3, at: V3) => void, q: { m: number; up: V3; fw: V3; v: V3; g: number; twist: (t: V3) => void; spinUp: (a: V3) => number }) {
    const { m, up, fw, g } = q, c = this.ctl, r = this.r, n = this.wheels.length, V = Math.abs(this.speed), long = Math.max(2, this.size[2]), lim = Math.min(0.62, Math.atan((long * 0.7 * 9) / Math.max(4, V * V)) + 0.015), park = !c.driver && !this.towed
    const others = this.rigs.near(...r.middle(), r.radius + 2).filter((o) => this.rigs.root(o) !== r), brake = park ? 1 : Math.max(c.brake, c.gas && Math.sign(c.gas) !== Math.sign(this.speed) && V > 1.5 ? 0.8 : 0)
    if (up[1] < 0.35) { for (const w of this.wheels) { w.on = false; w.drop *= 0.9 } return }
    const ahead = this.wall || (c.driver && c.gas && V < 3 ? this.meets(Math.sign(c.gas)) : 0); this.stands = -1e9; let tracks = 0, hold = 0, wall = 0; const decks: Deck[] = []; const shares = this.loads(h, fw, norm(cross(up, fw)))
    const on = this.wheels.some((w) => w.rail) ? this.onRails(h, dt, shares, park, q, push) : 0
    for (const [i, w] of this.wheels.entries()) {
      if (w.rail && w.line) continue
      const at = w.r.real(...w.p), soft = clamp(Number(w.cfg.soft ?? 1) + (w.bounce ?? 0) * 0.7, 0, 2.5), S0 = (0.2 + 0.14 * w.R) * (0.6 + soft * 0.4), Rv = Math.max(1.55, w.R * 1.25), reach = w.R + S0 + LIFT + 0.7
      const want = c.steer * w.steers * (w.track ? 0 : lim); w.angle += clamp(want - w.angle, -dt * 2.6, dt * 2.6)
      const f0 = w.angle ? spin(about(up, -w.angle), fw) : fw, flat = norm([f0[0], 0, f0[2]]), side = norm(cross(f0, up))
      let E = -1e9, ground = 0, on: Rig | null = null, y0 = -1e9, y1 = -1e9; const over = Math.max(0.75, w.R)
      // It feels its way as a larger wheel would, and at speed a little ahead as well, for land that rises.
      for (const k of V > 4 ? AHEAD : FEEL) {
        const far = Math.abs(k) > 1, o = far ? Math.sign(this.speed) * (Rv + V * (k - 1)) : k * Rv * 0.985, x = at[0] + flat[0] * o, z = at[2] + flat[2] * o, sag = far ? Math.abs(o) * 0.38 : Rv - Math.sqrt(Math.max(0, Rv * Rv - o * o)), top = at[1] + over + (f0[1] || 0) * o, hit = floorAt(this.w, x, top, z, reach + 1.6)
        let y = hit ? hit[0] : -1e9, s = hit ? hit[1] : 0, u: Rig | null = null
        // What rises higher than this wheel can climb is a wall, and stops it.
        if (k && hit && hit[0] > at[1] - w.R + climbs(w) - 0.9) {
          const near = o - Math.sign(o), b = floorAt(this.w, at[0] + flat[0] * near, top, at[2] + flat[2] * near, reach + 1.6), foot = Math.max(at[1] - w.R - 1, floorAt(this.w, at[0], at[1], at[2], 5)?.[0] ?? -1e9, b && b[0] < top ? b[0] : -1e9)
          if ((hit[0] === top ? heightAt(this.w, x, top, z, 3.5) : hit[0]) - foot > climbs(w) + 0.26) { y = -1e9; s = 0; if (!far) wall = Math.sign(o) }
        }
        for (const g of others) { const d = unspin(g.O, [0, -1, 0]), t = raycast(this.w, ...g.local(x, top, z), ...d, reach + 1.6); if (t && t.dist > 0 && top - t.dist > y) { y = top - t.dist; s = t.state; u = g } }
        if (k === 0) y0 = y; else if (!far && k * this.speed > 0 && y > y1) y1 = y
        if (y - sag > E) { E = y - sag; ground = s; on = u }
      }
      this.stands = Math.max(this.stands, y0, at[1] - w.R - 1); const d = at[1] - E, x = w.R + S0 + LIFT - d, was = w.on; w.on = x > 0 && ground > 0; w.ground = ground
      w.drop += (clamp(d - w.R, -0.6, S0 + LIFT) - w.drop) * Math.min(1, dt * 18)
      if (d < w.R + S0 + LIFT + 0.5 && (ground >> 6 === TRACK || ground >> 6 === WIRE)) decks.push({ s: ground, on, at: [at[0], E, at[2]] })
      if (!w.on) { w.slip = 0; w.stiff = 1 + ((w.stiff ?? 1) - 1) * Math.max(0, 1 - dt); w.roll += ((this.speed * dt) / w.R) * 0.6; continue }
      this.grounded = true; if (on) this.aboard = true
      w.stiff = clamp((w.stiff ?? 1) + clamp(x / S0 - 1, -0.5, 0.5) * dt * 1.2, 0.6, 5)
      const k = (w.stiff * m * g * shares[i]) / S0, vp = sub(add(r.v, cross(r.w, sub(at, r.P))), on ? on.speedAt(at[0], E, at[2]) : [0, 0, 0]), damp = (1.25 - Math.min(1, w.bounce ?? 0) * 0.85) * Math.sqrt(k * m * shares[i]), N = clamp(k * x * (x > S0 * 1.7 ? 1 + (x - S0 * 1.7) * 3 : 1) - damp * vp[1] * (was ? 1 : 0.6), 0, Math.max(5 / n, shares[i] * 4) * Math.max(1, w.stiff) * m * g)
      push([0, N, 0], at)
      const [mu0, drag] = grip(ground), wide = 0.7 + w.R * 0.3, mu = (w.track ? Math.max(0.95, mu0) : mu0 * Math.min(1.15, wide) * (w.hold ?? 1)) * 1.05, max = mu * N, vl = dot(vp, f0), vs = dot(vp, side)
      let F = 0
      const s = this.sig(w.k), gas = s !== undefined ? s : c.gas, pw = (this.wants.get(w.k) ?? 0) * this.got(w.k) * UNIT * 0.85
      const both = w.track || w.skid, go = both ? clamp(gas + c.steer * w.left * (gas < 0 ? -1 : 1) * 0.9, -1, 1) : gas
      if (w.drives && pw > 1 && !w.rail) { const top = w.track ? (gas < 0 ? 7 : 13) : gas < 0 ? 9 : 60; F += Math.sign(go) * Math.min(pw / Math.max(3.5, Math.abs(vl)), max) * (Math.abs(vl) > top && Math.sign(vl) === Math.sign(go) ? 0 : 1) * (both ? Math.abs(go) : 1) * (1 - clamp(c.brake, 0, 1)) }
      // Pushing against a wall with all its might would only make it rear up.
      if (ahead && F * ahead > 0 && V < 3) F *= 1 - clamp((fw[1] * ahead - 0.02) * 12, 0, 0.88)
      if (w.rail) F -= clamp(vl * (m / n) * 9, -N * 0.45, N * 0.45) // off the rails it only scrapes along
      F -= clamp(vl * (m / n) * 3, -N * (0.012 + drag * 0.11 * (w.track ? 0.3 : 1 / wide)), N * (0.012 + drag * 0.11 * (w.track ? 0.3 : 1 / wide)))
      // A step that is high for this wheel takes away speed, but never all of it.
      if (y0 > -1e8 && y1 - y0 > easily(w) && Math.abs(vl) > 5) F -= Math.sign(vl) * Math.min(m * shares[i] * (Math.abs(vl) - 5) * 3.2, max * 3)
      if (brake && w.cfg.brake !== 'no') F -= clamp(vl * (m / n) * 14, -max * brake, max * brake)
      let L = -vs * (m / n) * Math.min(0.55 / dt, 16) * (both && c.steer ? 0.25 : 1)
      const t = Math.hypot(F, L); w.slip = 0; if (t > max * 1.12) { w.slip = Math.min(1, t / max / 1.12 - 1); F *= (max * 1.12) / t; L *= (max * 1.12) / t }
      // Felt a good way up, or every bend would tip the cart over.
      const low: V3 = [at[0], E, at[2]], lever = dot(sub(h.cw, low), up); push(mul(f0, F), mad(low, up, lever * 0.72)); push(mul(side, L), mad(low, up, lever * 0.85))
      w.roll += (vl * dt) / w.R + (F && w.slip > 0.2 ? Math.sign(go || 0) * dt * 6 * w.slip : 0)
      if (both) { tracks++; hold += max }
    }
    this.deck(h, dt, decks, push, q)
    this.wall = wall; if (tracks && c.driver) { const want = -c.steer * 1.15 * (c.gas < 0 ? -1 : 1), I = q.spinUp(up), now = dot(r.w, up); q.twist(mul(up, clamp((want - now) * I * 6, -hold * this.size[0] * 0.5, hold * this.size[0] * 0.5) * (this.got(this.wheels[0].k) || 0))) }
  }

  /** Catapults and arresting cables under its wheels. Both work against the deck they are on, however fast that moves. */
  private deck(h: Held, dt: number, l: Deck[], push: (f: V3, at: V3) => void, q: { m: number; up: V3; fw: V3; twist: (t: V3) => void; spinUp: (a: V3) => number }) {
    const { m, up, fw } = q, c = this.ctl, plane = this.wings.length >= 4, speed = (on: Rig | null) => { const v = add(this.r.v, cross(this.r.w, sub(h.cw, this.r.P))); return on ? sub(v, on.speedAt(...h.cw)) : v }, cell = (d: Deck) => (d.on ? d.on.local(d.at[0], d.at[1] - 0.05, d.at[2]) : [d.at[0], d.at[1] - 0.05, d.at[2]]).map(Math.floor) as V3
    this.flung = Math.max(0, this.flung - dt * 2)
    // ---- thrown: whatever has its throttle open is taken along the arrow, and held in the middle of the track
    if (c.driver && c.gas > 0.5 && !this.hook) {
      const rt = norm(cross(fw, up)); let best: Deck | null = null, off = 1e9
      for (const d of l) if (d.s >> 6 === TRACK) { const e = Math.abs(dot(sub(d.at, h.cw), rt)); if (e < off) { off = e; best = d } }
      if (best) {
        const n = DIR6[ROT_DIR[best.s & 3]] as V3, dir = best.on ? spin(best.on.O, n) : n, k = cell(best), s = this.fired(k, n), v = speed(best.on), along = dot(v, dir), top = clamp(Number(this.cfgAt(posKey(...k))?.speed ?? FLING), 10, 60)
        if (s !== false && dot(dir, fw) > 0.8 && along < top) {
          push(mul(dir, m * THROW * clamp((top - along) / 3, 0, 1)), h.cw); this.flung = 1; this.flungAt = best.at
          const side = norm(cross(dir, [0, 1, 0])), mid: V3 = best.on ? best.on.real(k[0] + 0.5, k[1], k[2] + 0.5) : [k[0] + 0.5, k[1], k[2] + 0.5], e = off < 1.2 ? dot(sub(best.at, mid), side) : 0, turn = Math.asin(clamp(cross(fw, dir)[1], -1, 1))
          push(mul(side, m * clamp(-e * 14 - dot(v, side) * 6, -14, 14)), h.cw); q.twist(mul(up, q.spinUp(up) * clamp(turn * 30 - dot(this.r.w, up) * 9, -6, 6)))
        }
      }
    }
    // ---- caught: a plane that comes in with its throttle back. Full throttle again, and the cable lets go
    if (!this.hook && plane && c.gas < 0.6) for (const d of l) if (d.s >> 6 === WIRE) { const v = speed(d.on), V = Math.hypot(v[0], v[2]); if (V < 9) continue; this.hook = { on: d.on, at: d.on ? d.on.local(...h.cw) : [...h.cw], v: V, run: clamp(Number(this.cfgAt(posKey(...cell(d)))?.run ?? RUN), 10, 80), ends: this.held(cell(d), d.s) }; break }
    const k = this.hook; if (!k) return
    const v = speed(k.on), V = Math.hypot(v[0], v[2]), out = len(sub(h.cw, k.on ? k.on.real(...k.at) : k.at)); if (V < 0.7 || c.gas > 0.6 || out > k.run * 2 || (k.on && this.rigs.get(k.on.id) !== k.on)) { this.hook = null; return }
    const a = Math.min(clamp((k.v * k.v) / (2 * k.run) + Math.max(0, out - k.run) * 2, 5, HAUL), (V * 0.6) / dt); push([(-v[0] / V) * a * m, -m * 5, (-v[2] / V) * a * m], h.cw)
  }
  /** The two ends of a cable, as far as its pieces lie in one line. */
  private held(k: V3, s: number): [V3, V3] { const n = DIR6[ROT_DIR[s & 3]], e = [n[2], n[0]], end = (o: number): V3 => { let i = 0; while (i < 40 && this.w.get(k[0] + e[0] * o * (i + 1), k[1], k[2] + e[1] * o * (i + 1)) >> 6 === WIRE) i++; return [k[0] + 0.5 + e[0] * o * i, k[1] + 1.05, k[2] + 0.5 + e[1] * o * i] }; return [end(-1), end(1)] }
  /** Whether a signal anywhere along a track lets it go. Without one it goes by the throttle alone. */
  private fired(k: V3, n: V3): boolean | undefined { let r: boolean | undefined; for (const e of [1, -1]) for (let i = e > 0 ? 0 : 1; i < 80; i++) { const p: V3 = [k[0] + n[0] * i * e, k[1], k[2] + n[2] * i * e]; if (this.w.get(...p) >> 6 !== TRACK) break; const s = this.sig(posKey(...p)); if (s !== undefined) { if (Math.abs(s) >= 0.5) return true; r = false } } return r }

  /** Trucks on their rails: held to the line, pulled along it, and slowed down in time for bends. Says how many are on one. */
  private onRails(h: Held, dt: number, shares: number[], park: boolean, q: { m: number; up: V3; fw: V3; g: number; twist: (t: V3) => void; spinUp: (a: V3) => number }, push: (f: V3, at: V3) => void): number {
    const { m, up, fw, g } = q, c = this.ctl, r = this.r, held: { t: V3; n: V3; at: V3 }[] = []
    for (const [i, w] of this.wheels.entries()) {
      if (!w.rail) continue
      const at = w.r.real(...w.p), s = follow(this.w, at, w.line ?? null); w.line = s?.line ?? null; w.on = !!s; w.slip = 0; if (!s) continue
      const t = s.t, side = norm(cross(t, [0, 1, 0])), nn = cross(side, t), e = sub(mad(s.p, nn, 0.5), at), es = dot(e, side), en = dot(e, nn); if (Math.abs(es) > 0.9 || en > 0.8 || en < -1.25) { w.line = null; w.on = false; continue }
      const M = m * shares[i], vp = add(r.v, cross(r.w, sub(at, r.P))), vt = dot(vp, t), way = dot(t, fw) >= 0 ? 1 : -1, k = mul(s.bend, vt * vt), W2 = 170, C2 = 20
      this.grounded = true; w.ground = 1; held.push({ t: mul(t, way), n: nn, at })
      push(add(mul(side, clamp(M * (W2 * es - C2 * dot(vp, side) + dot(k, side)), -M * 90, M * 90)), mul(nn, clamp(M * (g * nn[1] + W2 * en - C2 * dot(vp, nn) + dot(k, nn)), -M * 12, M * 90))), at)
      // ---- along the line
      const sg = this.sig(w.k), gas = sg !== undefined ? sg : c.gas, pw = (this.wants.get(w.k) ?? 0) * this.got(w.k) * UNIT * 0.85, V = Math.abs(vt), dir = (vt >= 0 ? 1 : -1) as 1 | -1, top = pace(s.line, dir), go = Math.sign(gas) * way
      let F = 0; const brake = park && w.cfg.drive !== 'no' ? 1 : park ? 0.5 : Math.max(c.brake, c.gas && go !== dir && V > 1.5 ? 0.8 : 0)
      if (w.drives && pw > 1 && !(go === dir && V > Math.min(top, 45) - 0.4)) F += go * Math.min(pw / Math.max(3.5, V), M * g * 0.6) * (1 - clamp(c.brake, 0, 1))
      F -= clamp(vt * M * 2, -M * g * 0.006, M * g * 0.006)
      if (brake) F -= clamp(vt * M * 12, -M * g * 0.55 * brake, M * g * 0.55 * brake)
      if (V > top) F -= dir * M * Math.min(15, (V - top) * 6)
      push(mul(t, F), at); w.roll += (vt * way * dt) / w.R; const f = norm([fw[0], 0, fw[2]]); w.angle = Math.atan2(cross(f, mul(t, way))[1], dot(f, mul(t, way)))
    }
    if (!held.length) return 0
    // Nothing on two rails falls over sideways, and what stands on one truck only looks the way the rail goes.
    let T: V3 = [0, 0, 0], N: V3 = [0, 0, 0], far = 0; for (const a of held) { T = add(T, a.t); N = add(N, a.n); for (const b of held) far = Math.max(far, len(sub(a.at, b.at))) }
    T = norm(T); N = norm(N); const w0 = far < 0.95, lean = add(cross(up, N), w0 ? cross(fw, T) : [0, 0, 0]), I = (a: V3) => q.spinUp(a), about1 = (a: V3) => q.twist(mul(a, clamp(I(a) * (dot(lean, a) * 90 - dot(r.w, a) * 15), -I(a) * 40, I(a) * 40)))
    about1(T); if (w0) { about1(N); about1(norm(cross(T, N))) }
    return held.length
  }

  private fly(h: Held, dt: number, push: (f: V3, at: V3) => void, q: { m: number; up: V3; fw: V3; rt: V3; v: V3; V: number; g: number; twist: (t: V3) => void; spinUp: (a: V3) => number }) {
    const r = this.r, { m, up, fw, rt, V, g } = q, c = this.ctl
    // ---- hot air
    if (this.hull.hot) {
      const lit = this.burners.length ? clamp((this.burners.filter((b) => this.got(b.k) > 0).length * 170) / this.hull.hot, 0, 1) : 0, full = this.hull.hot * 135 * g, vy = q.v[1], up1 = c.driver ? c.up : 0
      const aim = c.driver ? up1 * 6 : this.afloat || this.grounded ? 0 : -1.2, need = m * g + clamp((aim - vy) * m * 1.6, -m * 4, m * 4), most = lit * full
      this.heat += (clamp(need / Math.max(1, full), 0, lit) - this.heat) * Math.min(1, dt * 2.5); this.lift = Math.min(most, this.heat * full)
      if (this.lift > 0) push([0, this.lift, 0], r.real(...this.hull.hotAt))
    } else { this.lift = 0 }
    if (!this.wings.length && !this.flaps.length) return
    // ---- which way the pilot wants to go
    let pitch = 0, yaw = 0, roll = 0; const plane = this.wings.length >= 4, air = !this.grounded && !this.afloat
    const bank = Math.atan2(-dot(rt, [0, 1, 0]), up[1]), wr = dot(r.w, rt), wu = dot(r.w, up), wf = dot(r.w, fw)
    let q1 = 0, r1 = 0, p1 = 0
    if (plane) {
      // Where the nose should go becomes a bank and three turning speeds, the way a pilot flies a bend.
      const nose = Math.asin(clamp(fw[1], -1, 1)), aim = c.driver ? c.aim : null, fl = Math.hypot(fw[0], fw[2]) || 1, sp = Math.max(8, V)
      let turn = 0; if (aim) { const ax = -Math.sin(aim[0]), az = -Math.cos(aim[0]); turn = Math.atan2(-ax * fw[2] / fl + az * fw[0] / fl, (ax * fw[0] + az * fw[2]) / fl) }
      const lean = air ? clamp(clamp((turn + wu * 0.8) * 1.5, -0.85, 0.85) + c.roll * 0.9, -1.1, 1.1) : 0, path = Math.asin(clamp(r.v[1] / Math.max(6, Math.hypot(...r.v)), -1, 1)),
        // Help: nobody climbs steeper than the speed allows, so a pilot who looks up too early does not stall.
        rise = aim ? (this.level ? Math.min(aim[1], air ? Math.max(-0.25, 0.06 + 0.6 * (V / Math.sqrt((m * g) / (Math.max(1, this.area) * AIR * 0.24)) - 1)) : 0.17) : aim[1]) : 0, climb = clamp(aim ? rise - nose + (air ? clamp(rise - path, -0.14, 0.14) * 1.5 : 0) : -0.05 - nose, -0.5, 0.5) * 2.4, most = (g * Math.tan(clamp(Math.abs(bank), 0.12, 1.1)) * 1.15) / sp, w1 = aim ? clamp(turn * 1.3 + c.roll * 0.4, -most, most) : 0
      const cb = Math.cos(bank), sb = Math.sin(bank); q1 = clamp(w1 * sb + climb * cb, -1.2, 1.2); r1 = clamp(w1 * cb - climb * sb, -0.9, 0.9); p1 = clamp((lean - bank) * 2.4, -1.7, 1.7)
      if (air) { this.trim = clamp(this.trim + (q1 - wr) * dt * 1.2, -0.7, 0.7); pitch = clamp(this.trim + (q1 - wr) * 1.4, -1, 1); yaw = clamp((r1 + wu) * 1.5, -1, 1); roll = clamp((p1 - wf) * 0.9, -1, 1) }
      else { this.trim *= 0.98; pitch = clamp(climb * 1.6 - wr * 0.9, -0.15, 1); yaw = clamp(c.steer + wu * 0.4, -1, 1); roll = clamp(-bank * 1.5, -1, 1) }
    } else { yaw = c.steer; pitch = c.up * (this.hull.hot ? 0 : 1); roll = c.roll }
    this.cmd = [pitch, roll, yaw]
    let hand = 0
    for (const f of this.flaps) {
      const s = this.sig(f.k), want = s !== undefined ? s : clamp(f.pitch * pitch + f.roll * roll + f.yaw * yaw, -1, 1); f.d += clamp(want - f.d, -dt * 5, dt * 5)
      const at = f.r.real(...f.p), nn = spin(f.r.O, f.n), vp = add(r.v, cross(r.w, sub(at, r.P))), sp = len(vp); f.wet = fluidAt(this.w, ...at) === 1
      if (sp < 0.3) continue
      const k = AIR * (f.wet ? DENSE : 1.5), F = clamp(k * sp * (sp * Math.sin(f.d * 0.48) - dot(vp, nn)), -(m * g * 0.9) / Math.max(2, Math.sqrt(this.flaps.length) * 1.5), (m * g * 0.9) / Math.max(2, Math.sqrt(this.flaps.length) * 1.5))
      push(mul(nn, F), at); hand++
    }
    if (!plane) return
    // ---- wings
    // Flaps down while they pull up on the runway.
    const rig = 0.075 + (this.level && c.driver && !air ? Math.max(0, pitch) * 0.12 : 0); let area = 0
    for (const w of this.wings) {
      const at = w.r.real(...w.p), nn = spin(w.r.O, w.n), vp = add(r.v, cross(r.w, sub(at, r.P))), sp = len(vp); area += Math.abs(w.n[1])
      if (sp < 1 || (this.afloat && fluidAt(this.w, ...at))) continue
      const vn = dot(vp, nn), a = Math.asin(clamp(vn / sp, -1, 1)), set = w.n[1] > 0.9 ? rig : 0, al = set - a, st = Math.abs(al) < 0.3 ? 1 : Math.max(0.35, 1 - (Math.abs(al) - 0.3) * 1.6)
      const F = AIR * sp * sp * Math.sin(al) * st; push(mul(norm(mad(nn, vp, -vn / (sp * sp))), F), at)
      // What the lift costs in speed.
      push(mul(vp, -AIR * sp * (0.004 + 0.09 * al * al)), at)
    }
    this.area = area
    // ---- help: the nose goes where it should as long as there is wind over something that steers
    if (this.level && air) {
      const wind = clamp((V - 6) / 12, 0, 1) * (hand ? 1 : 0.15) * (0.6 + this.level * 0.5), T = (a: V3, x: number, lim: number) => q.twist(mul(a, clamp(x, -lim, lim) * q.spinUp(a) * wind))
T(rt, (q1 - wr) * 3.2, 3.2); T(up, -(r1 + wu) * 2.4, 2); T(fw, (p1 - wf) * 3, 4)
      // Banked wings carry a plane around the bend; a little of that is given to every build.
      const flat = norm([fw[0], 0, fw[2]]), right: V3 = [-flat[2], 0, flat[0]]; push(mul(right, Math.sin(bank) * m * g * 0.45 * wind), h.cw)
      const vs = dot(q.v, rt); push(mul(rt, -vs * m * 0.9 * wind), h.cw)
      // Wings big enough to carry the weight do so without the pilot minding the angle.
      const can = area * AIR * V * V * 0.24, sinks = -q.v[1] + fw[1] * V; if (can > m * g * 0.75 && c.driver) push([0, clamp(sinks * m * 1.3, 0, Math.min(can - m * g * 0.7, m * g * 0.8)) * wind, 0], h.cw)
    }
  }
  /** Rights what leans, within reason. */
  private steady(h: Held, q: { m: number; up: V3; fw: V3; rt: V3; V: number; g: number; twist: (t: V3) => void; spinUp: (a: V3) => number; share: number }) {
    const r = this.r, { up, m, g, twist, spinUp } = q, lean = cross(up, [0, 1, 0]), s = len(lean), ship = this.hull.hot > 8 && this.lift > 0, plane = this.wings.length >= 4
    const k = this.afloat ? (this.under ? 2.6 : 1.1) : ship ? 2.2 : this.airborne && !plane && !this.hovers && (this.wheels.length || this.props.length) ? 1.4 : 0, max = m * g * (ship ? 1.2 : 0.35) * this.level
    if (k && s > 0.01) { const a = mul(lean, 1 / s), t = Math.min(max, s * spinUp(a) * k * (0.5 + this.level * 0.5)); twist(mul(a, t)) }
    if (k) { const w = sub(r.w, mul(up, dot(r.w, up))), l = len(w); if (l > 0.001) twist(mul(w, -spinUp(mul(w, 1 / l)) * 0.9 * this.level)) }
    if ((ship || this.afloat) && this.ctl.driver) { const now = dot(r.w, up), want = -this.ctl.steer * (ship ? 0.42 : 0.26 * clamp(16 / this.size[2], 0.45, 1) * clamp(Math.abs(this.speed) / 4, 0, 1) * (this.speed < 0 ? -1 : 1)); twist(mul(up, (want - now) * spinUp(up) * (ship ? 1.4 : 2.2))) }
    // Hardly any of it slides sideways, and with nobody pushing it on it comes to rest.
    if (ship) { const side = dot(r.v, q.rt); h.f[0] -= q.rt[0] * side * m * 0.5; h.f[2] -= q.rt[2] * side * m * 0.5; if (Math.abs(this.ctl.gas) < 0.05) { h.f[0] -= r.v[0] * m * 0.18; h.f[2] -= r.v[2] * m * 0.18 } }
  }
}
/** Where a helicopter feels for the ground. */
const FEET = [[0.5, 0.5], [0.2, 0.2], [0.8, 0.2], [0.2, 0.8], [0.8, 0.8]]
const cell = (p: V3): V3 => [Math.floor(p[0]), Math.floor(p[1]), Math.floor(p[2])]
export const quarterOf = (r: Rig) => qmul(r.O, [0, 0, 0, 1])
export const nameOf = (s: number) => defOf(s).key
