import { B, defOf, FLUID, SOLID } from '../content/blocks'
import { kindOf, M, MOB, MOBS, type MobDef } from '../content/mobs'
import { biomes } from '../engine/gen/biomes'
import { flowAt, moveBody, overlaps, type Body } from '../engine/physics'
import { colKey, posKey, type World } from '../engine/world'
import type { MobSave } from '../net/codec'
import { F, type Player } from '../net/session'
import { itemInfo, SMELT } from '../game/items'
import { direct, findPath, ground, isDoor, sees, spot, type P3, type Walker } from './path'

/** What creatures need from the rest of the simulation. */
export interface Realm {
  world: World
  light(x: number, y: number, z: number): number
  biome(x: number, z: number): number
  hour(): number
  wet(): boolean
  diff(): number
  spawning(): boolean
  players(): Player[]
  all(m: { t: string; [k: string]: unknown }): void
  tell(p: Player, m: { t: string; [k: string]: unknown }): void
  spill(id: string, n: number, x: number, y: number, z: number): void
  boom(x: number, y: number, z: number, power: number, by: string): void
  shoot(k: string, from: Mob, x: number, y: number, z: number, vx: number, vy: number, vz: number, n: number): void
  door(x: number, y: number, z: number, open: boolean): void
}
type Foe = { p: Player } | { m: Mob }
const R = Math.random, rr = (a: number, b: number) => a + R() * (b - a), pick = <T,>(a: readonly T[]) => a[Math.floor(R() * a.length)]
const turn = (a: number, b: number, k: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * Math.min(1, k)
const HERD = new Set(['cow', 'sheep', 'goat', 'horse', 'boar', 'wolf', 'duck', 'pig', 'rabbit', 'fish', 'chicken'])
const PREY: Record<string, string[]> = { wolf: ['sheep', 'rabbit', 'chicken', 'duck'], bear: ['fish'], golem: ['rotter', 'rattler', 'skitter', 'mirewight', 'ashling', 'fizzler'], rotter: ['villager'], mirewight: ['duck'] }
const TIPS = [
  'Emberite hides in the deepest stone, right beside the lava. Bring a diamond pickaxe.', 'A Hollow only minds you if you stare at it. Look at its feet.', 'Fizzlers cannot stand being hit first. Strike, step back, strike again.', 'Farmland dries out more than four blocks from water.',
  'Sleep in a bed and you will wake up there next time, too.', 'Rotters and Rattlers burn at sunrise. Stay indoors until then.', 'A glider and a tall tower beat walking any day.', 'Wolves leave you alone until you hurt one. Then you meet the whole pack.', 'Copper pickaxes mine iron just fine, and copper is everywhere.',
  'Never dig straight down. My cousin did.', 'Two animals, their favourite food, a little patience. That is all farming is.', 'Charcoal burns as well as coal. Put a log in a furnace.', 'Skitters mostly ignore you in daylight.', 'Pour water on lava and you get obsidian. Pour lava on water and you get stone. Mind your toes.', 'Raw poultry will turn your stomach. Cook it.',
  'Ember stew lets you wade through lava. Do not stay too long.', 'Bone meal wakes up any sapling.', 'The golem is friendly. Keep it that way.', 'Rafts carry two. Whoever sits in front steers.', 'I heard of a red forest where the leaves never fall. Lovely spot for a house.', 'Pressing against a wall of vines will take you up it.', 'If something bites the line, pull at once. Fish do not wait.', 'A shield stops arrows, and Fizzlers too if you face them.',
  'Blast charges clear a lot of stone. Throw, then run.', 'Desert temples hold gold. They also hold other things.',
]

export class Mob implements Body {
  vx = 0; vy = 0; vz = 0; w: number; h: number; ground = false
  yaw = R() * 6.28; head = 0; pitch = 0
  hp: number; v = 0; baby = 0; bare = false
  path: P3[] = []; at = 0; run = false
  goal = 'idle'; goalT = rr(0, 4); think = R() * 0.5
  foe: Foe | null = null; angry = 0; fear = 0; from: [number, number] = [0, 0]
  cool = 0; hurtT = 0; fire = 0; love = 0; bred = 0; nap = false; eat = 0; prime = -1; shots = 0; burst = 0
  home: P3 | null = null
  seats: number[] = []
  peak: number; blocked = false; stuck = 0; lay = rr(200, 500); flash = 0; still = 0
  /** Things that make it worth remembering when the world is saved. */
  kept = false
  born = 0
  walker: Walker
  look: [number, number, number] | null = null; lookT = 0
  doorAt: P3 | null = null
  steer: [number, number] | null = null
  constructor(public id: number, public kind: string, public def: MobDef, public x: number, public y: number, public z: number) {
    this.w = def.w; this.h = def.h; this.hp = def.hp; this.peak = y; this.v = Math.floor(R() * def.looks)
    this.walker = { tall: Math.ceil(def.h - 0.05), fire: def.fireproof, doors: def.key === 'villager', dry: !def.swims && def.mood !== 'hostile', drop: def.key === 'golem' ? 5 : 3 }
  }
  get S() { return this.baby > 0 ? 0.55 : 1 }
  get eye() { return this.y + this.h * 0.86 }
  size() { this.w = this.def.w * (this.baby > 0 ? 0.6 : 1); this.h = this.def.h * this.S }
  flags(day: boolean) {
    void day
    return (this.angry > 0 || (this.foe && this.def.mood === 'hostile') ? M.angry : 0) | (this.eat > 0 ? M.eat : 0) | (this.nap ? M.sleep : 0) | (this.baby > 0 ? M.baby : 0) | (this.fire > 0 ? M.fire : 0) | (this.prime >= 0 ? M.primed : 0) | (this.bare ? M.bare : 0) | (this.love > 0 ? M.love : 0) | (this.ground ? M.ground : 0) | (this.seats.length ? M.ridden : 0)
  }
}
const pos = (f: Foe) => ('p' in f ? f.p : f.m)
const D2 = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z)
const D3 = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

/** Every creature in the loaded world, and the rules by which they live. Runs only on the host. */
export class Creatures {
  list = new Map<number, Mob>()
  /** Creatures waiting in land that is not loaded, by column. */
  asleep = new Map<number, MobSave[]>()
  private next = 1
  private t = 0
  private budget = 0
  private spawnT = 3
  private herdT = 20
  cages = new Map<number, { x: number; y: number; z: number; kind: string; t: number }>()
  constructor(private r: Realm) {}

  // ------------------------------------------------------------ coming and going
  add(kind: string, x: number, y: number, z: number, o: Partial<Mob> = {}): Mob | null {
    const d = MOB.get(kind)
    if (!d || this.list.size > 260) return null
    while (this.list.has(this.next)) this.next = (this.next % 65000) + 1
    const m = Object.assign(new Mob(this.next, kind, d, x, y, z), o)
    this.next = (this.next % 65000) + 1
    m.size(); m.born = this.t; this.list.set(m.id, m)
    if (kind === 'villager' && !m.home) m.home = [Math.floor(x), Math.floor(y), Math.floor(z)]
    return m
  }
  private keep(m: Mob): MobSave {
    const q = (n: number) => Math.round(n * 10) / 10, d: Record<string, unknown> = {}
    if (m.v) d.v = m.v; if (m.baby > 0) d.b = Math.round(m.baby); if (m.bare) d.s = 1; if (m.home) d.o = m.home; if (m.kept) d.k = 1
    return { k: m.kind, x: q(m.x), y: q(m.y), z: q(m.z), ...(m.hp < m.def.hp ? { h: q(m.hp) } : {}), ...(Object.keys(d).length ? { d } : {}) }
  }
  private wake(s: MobSave) { const d = (s.d ?? {}) as { v?: number; b?: number; s?: number; o?: P3; k?: number }, m = this.add(s.k, s.x, s.y, s.z, { v: d.v ?? 0, baby: d.b ?? 0, bare: !!d.s, home: d.o ?? null, kept: !!d.k }); if (m && s.h) m.hp = s.h }
  load(l: MobSave[]) { this.list.clear(); this.asleep.clear(); for (const s of l) this.store(s); for (const k of this.asleep.keys()) if (this.r.world.cols.has(k)) this.column(k) }
  private store(s: MobSave) { const k = colKey(Math.floor(s.x) >> 5, Math.floor(s.z) >> 5); let a = this.asleep.get(k); if (!a) this.asleep.set(k, (a = [])); a.push(s) }
  /** A column arrived: whoever was waiting there wakes up. */
  column(k: number) { const l = this.asleep.get(k); if (!l) return; this.asleep.delete(k); for (const s of l) this.wake(s) }
  /** A column is leaving: animals wait there, monsters vanish. */
  drop(k: number) { for (const m of [...this.list.values()]) if (colKey(Math.floor(m.x) >> 5, Math.floor(m.z) >> 5) === k) { this.list.delete(m.id); if (m.def.mood !== 'hostile' || m.kept) this.store(this.keep(m)) } }
  save(): MobSave[] {
    const out: MobSave[] = []
    for (const m of this.list.values()) if (m.def.mood !== 'hostile' || m.kept) out.push(this.keep(m))
    for (const l of this.asleep.values()) out.push(...l)
    if (out.length <= 900) return out
    return out.sort((a, b) => +!!b.d?.k - +!!a.d?.k).slice(0, 900)
  }

  // ------------------------------------------------------------ being hurt
  /** Everyone nearby hears it. Loud things frighten, others only wake or draw attention. */
  noise(x: number, y: number, z: number, r: number, loud = false) {
    for (const m of this.list.values()) {
      const d = Math.hypot(m.x - x, m.y - y, m.z - z)
      if (d > r) continue
      if (m.nap) { m.nap = false; m.goalT = rr(2, 5); m.goal = 'idle' }
      if (loud && m.def.mood !== 'hostile' && m.kind !== 'golem') this.scare(m, x, z, rr(3, 6))
      else if (m.def.mood === 'hostile' && !m.foe && m.kind !== 'hollow' && R() < 0.6) { m.goal = 'seek'; m.goalT = 8; this.go(m, x, y, z, false) }
      else if (!m.look) { m.look = [x, y + 1, z]; m.lookT = 2 }
    }
  }
  scare(m: Mob, x: number, z: number, t: number) { if (m.def.gait === 'none') return; m.nap = false; m.fear = Math.max(m.fear, t); m.from = [x, z]; m.goal = 'flee'; m.path = []; m.eat = 0; m.think = Math.min(m.think, R() * 0.15) }
  strike(m: Mob, n: number, o: { by?: Foe | null; kx?: number; kz?: number; kb?: number; fire?: number; kind?: string }): boolean {
    if (!this.list.has(m.id) || n <= 0) return false
    if (m.def.fireproof && (o.kind === 'fire' || o.kind === 'lava' || o.kind === 'ember')) return false
    if (m.hurtT > 0 && o.kind !== 'fire') return false
    if (m.kind === 'hollow' && o.kind === 'arrow') { this.blink(m); return false }
    if (m.def.armor) n *= 1 - m.def.armor * 0.04
    m.hp -= n; m.hurtT = 0.45; m.nap = false; m.eat = 0
    if (o.kb && m.kind !== 'golem' && m.def.gait !== 'none') { const k = 6.4 * o.kb * (m.baby > 0 ? 1.3 : 1); m.vx = m.vx * 0.4 + (o.kx ?? 0) * k; m.vz = m.vz * 0.4 + (o.kz ?? 0) * k; m.vy = Math.max(m.vy, 5.4 * Math.min(1.25, o.kb)); m.ground = false; m.still = 0.28 }
    if (o.fire) m.fire = Math.max(m.fire, o.fire)
    const by = o.by ?? null
    if (m.hp <= 0) { this.kill(m, by); return true }
    this.r.all({ t: 'mob', id: m.id, e: 'hurt' })
    this.react(m, by)
    return true
  }
  private react(m: Mob, by: Foe | null) {
    if (m.def.gait === 'none') return
    const a = by ? pos(by) : null
    if (m.def.mood === 'passive') {
      this.scare(m, a?.x ?? m.x + rr(-1, 1), a?.z ?? m.z + rr(-1, 1), rr(4.5, 7))
      if (a) for (const q of this.list.values()) {
        if (q !== m && q.kind === m.kind && D2(q, m) < 11) this.scare(q, a.x, a.z, rr(2, 4))
        if (m.kind === 'villager' && q.kind === 'golem' && by && D2(q, m) < 28) this.rage(q, by, 30)
      }
      return
    }
    if (!by || !this.fair(by)) return
    if ('m' in by && by.m.kind === m.kind) return
    this.rage(m, by, 26)
    if (m.def.mood === 'neutral' && m.kind !== 'golem') { for (const q of this.list.values()) if (q !== m && q.kind === m.kind && !q.foe && D2(q, m) < 18) this.rage(q, by, 20); this.r.all({ t: 'mob', id: m.id, e: 'call' }) }
  }
  private rage(m: Mob, f: Foe, t: number) { if (m.baby > 0) return this.scare(m, pos(f).x, pos(f).z, 5); m.foe = f; m.angry = t; m.nap = false; m.goal = 'hunt'; m.eat = 0; m.think = 0 }
  /** May this one be attacked at all? */
  private fair(f: Foe) { if ('m' in f) return this.list.has(f.m.id); const p = f.p; return this.r.diff() > 0 && !!(p.flags & F.survival) && !(p.flags & (F.dead | F.hidden | F.editor)) && this.r.players().includes(p) }
  private kill(m: Mob, by: Foe | null) {
    this.list.delete(m.id)
    for (const id of m.seats) { const p = this.r.players().find((q) => q.pid === id); if (p) this.r.tell(p, { t: 'ride', id: 0 }) }
    this.r.all({ t: 'mob', id: m.id, e: 'die', x: m.x, y: m.y, z: m.z })
    if (m.baby > 0) return
    for (const [id, a, b, c = 1] of m.def.loot) {
      if (R() > c || (c < 0.1 && !(by && 'p' in by)) || (m.bare && id === 'wool')) continue
      const n = a + Math.floor(R() * (b - a + 1)), it = m.fire > 0 && SMELT[id] && itemInfo(id)?.kind === 'food' ? SMELT[id] : id
      if (n > 0) this.r.spill(it, n, m.x, m.y + 0.4, m.z)
    }
  }

  // ------------------------------------------------------------ finding the way
  private go(m: Mob, x: number, y: number, z: number, run: boolean, max = 240): boolean {
    m.run = run; m.stuck = 0
    if (m.ground && direct(this.r.world, m.x, m.y, m.z, x, z, m.walker) && Math.abs(y - m.y) < 2.2) { m.path = [[x - 0.5, y, z - 0.5]]; m.at = 0; return true }
    if (this.budget <= 0) return false
    this.budget--
    const w = this.r.world, a: P3 = [Math.floor(m.x), Math.floor(m.y + 0.2), Math.floor(m.z)], gy = ground(w, a[0], a[1], a[2], m.walker, 1, 3)
    if (gy === null) { m.path = []; return false }
    a[1] = gy
    const ty = ground(w, Math.floor(x), Math.floor(y + 0.2), Math.floor(z), m.walker, 3, 5) ?? Math.floor(y)
    const p = findPath(w, a, [Math.floor(x), ty, Math.floor(z)], m.walker, max)
    m.path = p ?? []; m.at = 0
    return !!p
  }
  /** Somewhere to walk to, no further than `d`, liking what `score` likes. */
  private stroll(m: Mob, d: number, score?: (x: number, y: number, z: number) => number, tries = 7): P3 | null {
    let best: P3 | null = null, bs = -Infinity
    for (let i = 0; i < tries; i++) {
      const a = R() * 6.283, l = rr(2, d), x = Math.floor(m.x + Math.cos(a) * l), z = Math.floor(m.z + Math.sin(a) * l), y = ground(this.r.world, x, Math.floor(m.y), z, m.walker, 4, 5)
      if (y === null || (m.walker.dry && spot(this.r.world, x, y, z, m.walker) === 2)) continue
      const s = (score?.(x, y, z) ?? 0) + R() * 0.5
      if (s > bs) { bs = s; best = [x, y, z] }
    }
    return best
  }
  private flee(m: Mob) {
    const [fx, fz] = m.from, away = this.stroll(m, 12, (x, _y, z) => Math.hypot(x - fx, z - fz) * 0.4 - Math.hypot(x - m.x, z - m.z) * 0.05, 10)
    if (away) this.go(m, away[0] + 0.5, away[1], away[2] + 0.5, true, 160)
  }

  // ------------------------------------------------------------ deciding
  private decide(m: Mob, near: Player | null, nd: number) {
    const w = this.r.world, h = this.r.hour(), night = h > 19.3 || h < 5.4, d = m.def, k = m.kind
    if (d.gait === 'none') return
    if (d.gait === 'fish') return this.swim(m, near, nd)
    // ---- picking a fight
    if (m.foe && (!this.fair(m.foe) || (m.angry <= 0 && d.mood !== 'hostile') || D3(pos(m.foe), m) > (d.mood === 'hostile' ? 34 : 26))) { m.foe = null; m.angry = 0; m.prime = -1; m.path = []; m.goal = 'idle'; m.goalT = 1 }
    if (d.mood === 'hostile' && k !== 'hollow' && !(m.foe && 'p' in m.foe)) {
      const calm = k === 'skitter' && (this.r.light(Math.floor(m.x), Math.floor(m.y + 0.5), Math.floor(m.z)) >> 4) - (night ? 11 : 0) > 11 && m.angry <= 0
      if (!calm) for (const p of this.r.players()) {
        const q = D3(p, m), quiet = !!(p.flags & F.crouch), range = quiet ? 9 : p.flags & F.sprint ? 26 : 19
        if (q > range || !this.fair({ p })) continue
        if (q < 4 || sees(w, m.x, m.eye, m.z, p.x, p.y + 1.5, p.z)) { m.foe = { p }; m.goal = 'hunt'; this.r.all({ t: 'mob', id: m.id, e: 'spot' }); break }
      }
    }
    if (k === 'hollow' && !(m.foe && 'p' in m.foe)) for (const p of this.r.players()) {
      const q = D3(p, m)
      if (q > 42 || !this.fair({ p })) continue
      const c = Math.cos(p.pitch), dx = m.x - p.x, dy = m.y + 2.5 - (p.y + 1.6), dz = m.z - p.z, l = Math.hypot(dx, dy, dz)
      if ((-Math.sin(p.yaw) * c * dx + Math.sin(p.pitch) * dy - Math.cos(p.yaw) * c * dz) / l > 1 - 0.03 / Math.max(1, l * 0.5) && sees(w, p.x, p.y + 1.6, p.z, m.x, m.y + 2.5, m.z)) { this.rage(m, { p }, 40); this.r.all({ t: 'mob', id: m.id, e: 'scream' }) }
    }
    const prey = PREY[k]
    if (!m.foe && prey && m.baby <= 0 && (k === 'golem' || k === 'rotter' || R() < 0.012)) { let bd = k === 'golem' ? 18 : 14, b: Mob | null = null; for (const q of this.list.values()) if (prey.includes(q.kind)) { const e = D3(q, m); if (e < bd && (k !== 'golem' || sees(w, m.x, m.eye, m.z, q.x, q.eye, q.z))) { bd = e; b = q } } if (b) { m.foe = { m: b }; m.angry = 14; m.goal = 'hunt' } }
    // A mother bear keeps people away from her cubs.
    if (k === 'bear' && !m.foe && m.baby <= 0 && near && nd < 7 && this.fair({ p: near })) for (const q of this.list.values()) if (q.kind === 'bear' && q.baby > 0 && D2(q, near) < 6) { this.rage(m, { p: near }, 18); break }
    if (k === 'goat' && !m.foe && near && nd < 9 && nd > 3 && this.fair({ p: near }) && R() < 0.006) this.rage(m, { p: near }, 5)

    // ---- fear comes first
    if (d.mood !== 'hostile' && k !== 'golem') for (const q of this.list.values()) {
      if (q === m || D3(q, m) > 9) continue
      const threat = (k === 'villager' && q.def.mood === 'hostile') || (q.foe && 'm' in q.foe && q.foe.m === m) || (PREY[q.kind]?.includes(k) && q.kind === 'wolf' && D2(q, m) < 6)
      if (threat) { this.scare(m, q.x, q.z, 3); break }
    }
    if (k === 'rabbit' && near && nd < 5.5 && !(near.flags & F.crouch) && !d.food.includes(near.held) && m.love <= 0) this.scare(m, near.x, near.z, 2)
    if (m.fear > 0) { if (m.path.length === 0 || m.at >= m.path.length) this.flee(m); return }
    if (m.foe) return this.hunt(m)
    // ---- burning: water, or at least shade
    if (d.sun && (m.fire > 0 || (!night && h > 5.6))) {
      if (m.goal !== 'shade') { const s = this.stroll(m, 16, (x, y, z) => (FLUID[w.get(x, y, z)] === 1 ? 14 : 15 - (this.r.light(x, y + 1, z) >> 4)), 26); if (s) { m.goal = 'shade'; m.goalT = 14; this.go(m, s[0] + 0.5, s[1], s[2] + 0.5, true) } }
      if (m.goal === 'shade' && m.at >= m.path.length) { m.goalT = 3; if (this.r.light(Math.floor(m.x), Math.floor(m.y + 1), Math.floor(m.z)) >> 4 > 13) m.goal = 'idle' }
      return
    }
    // ---- courting
    if (m.love > 0) {
      let b: Mob | null = null, bd = 12
      for (const q of this.list.values()) if (q !== m && q.kind === k && q.love > 0 && q.baby <= 0) { const e = D2(q, m); if (e < bd) { bd = e; b = q } }
      if (b) {
        m.goal = 'mate'
        if (bd < 1.7) {
          m.love = b.love = 0; m.bred = b.bred = 300
          const c = this.add(k, (m.x + b.x) / 2, m.y, (m.z + b.z) / 2, { baby: 1200, v: R() < 0.5 ? m.v : b.v, kept: true }); m.kept = b.kept = true
          if (c) this.r.all({ t: 'mob', id: c.id, e: 'born', x: c.x, y: c.y, z: c.z })
        } else this.go(m, b.x, b.y, b.z, false)
        return
      }
    }
    // ---- the way to an animal's heart
    if (near && nd < 9 && d.food.includes(near.held) && d.mood !== 'hostile') {
      m.nap = false; m.goal = 'follow'; m.goalT = 1; m.look = [near.x, near.y + 1.5, near.z]; m.lookT = 0.8
      if (nd > 2.4) this.go(m, near.x, near.y, near.z, nd > 6 && k !== 'cow'); else m.path = []
      return
    }
    if (m.goal === 'follow') { m.goal = 'idle'; m.goalT = 1; m.path = [] }
    if (m.baby > 0) { let b: Mob | null = null, bd = 20; for (const q of this.list.values()) if (q.kind === k && q.baby <= 0) { const e = D2(q, m); if (e < bd) { bd = e; b = q } } if (b && bd > 4) { m.goal = 'wander'; m.goalT = 3; m.nap = false; this.go(m, b.x, b.y, b.z, bd > 8); return } if (R() < 0.05) { const s = this.stroll(m, 5); if (s) this.go(m, s[0] + 0.5, s[1], s[2] + 0.5, true) } }
    // ---- people of the village
    if (k === 'villager') return this.live(m, near, nd, night, h)
    // ---- nights and rain
    const sky = this.r.light(Math.floor(m.x), Math.floor(m.y + 0.5), Math.floor(m.z)) >> 4
    if (d.mood !== 'hostile' && k !== 'golem') {
      const owl = k === 'wolf', rest = owl ? h > 10 && h < 16 : h > 20.6 || h < 5.2
      if (rest) { if (!m.nap && m.goal !== 'bed' && R() < 0.06) { m.goal = 'bed'; m.goalT = 6; const s = this.stroll(m, 7, (x, y, z) => 8 - (this.r.light(x, y, z) >> 4) * 0.3 - this.apart(m, x, z) * 0.12); if (s) this.go(m, s[0] + 0.5, s[1], s[2] + 0.5, false) } if (m.goal === 'bed' && m.at >= m.path.length) { m.nap = m.ground; m.goalT = 5 } if (m.nap && near && nd < 4 && near.flags & F.sprint) { m.nap = false; this.scare(m, near.x, near.z, 2) } if (m.nap) return }
      else m.nap = false
      if (this.r.wet() && sky > 13 && m.goal !== 'shelter' && k !== 'duck' && R() < 0.08) { const s = this.stroll(m, 14, (x, y, z) => 15 - (this.r.light(x, y, z) >> 4), 20); if (s && this.r.light(s[0], s[1], s[2]) >> 4 < 13) { m.goal = 'shelter'; m.goalT = 25; this.go(m, s[0] + 0.5, s[1], s[2] + 0.5, true); return } }
    }
    if (m.goalT > 0 || (m.at < m.path.length && m.goal !== 'idle')) return
    // ---- nothing pressing
    const roll = R()
    if (d.mood !== 'hostile' && k !== 'golem' && roll < 0.36 && m.ground && defOf(w.get(Math.floor(m.x), Math.floor(m.y - 0.1), Math.floor(m.z))).sound === 'grass') { m.goal = 'graze'; m.goalT = rr(2.5, 6); m.eat = m.goalT - 0.4; m.path = []; if (m.bare && R() < 0.3) { m.bare = false; this.r.all({ t: 'mob', id: m.id, e: 'wool' }) } }
    else if (roll < 0.8) {
      const far = HERD.has(k) && m.baby <= 0 ? this.apart(m, m.x, m.z) : 0
      const s = this.stroll(m, d.mood === 'hostile' ? 12 : 9, (x, y, z) => (d.mood === 'hostile' ? (15 - (this.r.light(x, y, z) >> 4)) * 0.06 : (defOf(w.get(x, y - 1, z)).sound === 'grass' ? 1 : 0) + (k === 'duck' && FLUID[w.get(x, y, z)] ? 2.5 : 0)) - (far > 7 ? this.apart(m, x, z) * 0.2 : 0) - (m.home ? Math.hypot(x - m.home[0], z - m.home[2]) * 0.1 : 0))
      m.goal = 'wander'; m.goalT = rr(1, 4)
      if (s) this.go(m, s[0] + 0.5, s[1], s[2] + 0.5, k === 'horse' && R() < 0.15, 140)
    } else { m.goal = 'idle'; m.goalT = rr(2, 6); if (near && nd < 9 && R() < 0.6) { m.look = [near.x, near.y + 1.5, near.z]; m.lookT = rr(1.5, 4) } else { const a = R() * 6.28; m.look = [m.x + Math.cos(a) * 5, m.eye + rr(-1, 1), m.z + Math.sin(a) * 5]; m.lookT = rr(1, 3) } }
  }
  /** How far a place is from the rest of the herd. */
  private apart(m: Mob, x: number, z: number) { let sx = 0, sz = 0, n = 0; for (const q of this.list.values()) if (q !== m && q.kind === m.kind && D2(q, m) < 26) { sx += q.x; sz += q.z; n++ } return n ? Math.hypot(x - sx / n, z - sz / n) : 0 }

  /** Villagers keep hours: out and about by day, home by dusk. */
  private live(m: Mob, near: Player | null, nd: number, night: boolean, h: number) {
    const H = m.home!
    if (night || h > 18.6 || this.r.wet()) {
      const d = Math.hypot(H[0] + 0.5 - m.x, H[2] + 0.5 - m.z)
      if (d > 1.4) { if (m.goal !== 'home' || m.at >= m.path.length) { m.goal = 'home'; m.nap = false; this.go(m, H[0] + 0.5, H[1], H[2] + 0.5, h > 19.5 || h < 5, 700) } }
      else if (night && !m.nap) { const bed = defOf(this.r.world.get(H[0], H[1], H[2])).shape === 'bed'; m.path = []; m.nap = true; if (bed) { m.x = H[0] + 0.5; m.z = H[2] + 0.5; m.y = H[1] + 0.6 } }
      return
    }
    m.nap = false
    if (near && nd < 5 && m.goal !== 'chat' && R() < 0.1) { m.goal = 'chat'; m.goalT = rr(2, 5); m.path = []; m.look = [near.x, near.y + 1.6, near.z]; m.lookT = m.goalT }
    if (m.goalT > 0 || (m.at < m.path.length && m.goal !== 'idle')) { if (m.goal === 'chat' && near) { m.look = [near.x, near.y + 1.6, near.z] } return }
    const q = R()
    if (q < 0.3) for (const o of this.list.values()) if (o !== m && o.kind === 'villager' && D2(o, m) < 14 && o.goal !== 'chat') { m.goal = 'chat'; m.goalT = 9; this.go(m, o.x + rr(-1, 1), o.y, o.z + rr(-1, 1), false); m.look = [o.x, o.eye, o.z]; m.lookT = 9; if (D2(o, m) < 3) { o.goal = 'chat'; o.goalT = 6; o.path = []; o.look = [m.x, m.eye, m.z]; o.lookT = 6 } return }
    if (q < 0.85) { const s = this.stroll(m, 14, (x, y, z) => (this.r.world.get(x, y - 1, z) === B.path ? 2.5 : 0) - Math.max(0, Math.hypot(x - H[0], z - H[2]) - 22) * 0.4, 9); m.goal = 'wander'; m.goalT = rr(1, 4); if (s) this.go(m, s[0] + 0.5, s[1], s[2] + 0.5, false, 420) } else { m.goal = 'idle'; m.goalT = rr(2, 6) }
  }
  private swim(m: Mob, near: Player | null, nd: number) {
    const w = this.r.world, wet = (x: number, y: number, z: number) => FLUID[w.get(Math.floor(x), Math.floor(y), Math.floor(z))] === 1
    if (near && nd < 3.5 && Math.abs(near.y - m.y) < 3) m.fear = 1.2
    if (m.goalT > 0 && m.fear <= 0 && m.look && wet(...m.look)) return
    m.goalT = rr(1.5, 5); m.run = m.fear > 0
    let cx = 0, cy = 0, cz = 0, n = 0
    for (const q of this.list.values()) if (q !== m && q.kind === 'fish' && D3(q, m) < 9) { cx += q.x; cy += q.y; cz += q.z; n++ }
    for (let i = 0; i < 9; i++) {
      const a = m.fear > 0 && near ? Math.atan2(m.z - near.z, m.x - near.x) + rr(-0.8, 0.8) : n && R() < 0.6 ? Math.atan2(cz / n - m.z, cx / n - m.x) + rr(-1.2, 1.2) : R() * 6.28, l = rr(3, 8), p: P3 = [m.x + Math.cos(a) * l, m.y + rr(-2, 2), m.z + Math.sin(a) * l]
      if (wet(...p) && wet(p[0], p[1] + 0.6, p[2])) { m.look = p; m.lookT = 99; return }
    }
    m.look = null
  }

  // ------------------------------------------------------------ fighting
  private hunt(m: Mob) {
    const t = pos(m.foe!), d = D3(t, m), k = m.kind, th = 'p' in m.foe! ? 1.8 : m.foe!.m.h, can = sees(this.r.world, m.x, m.eye, m.z, t.x, t.y + th * 0.8, t.z)
    m.look = [t.x, t.y + th * 0.85, t.z]; m.lookT = 0.8; m.goal = 'hunt'; m.nap = false
    if (d < 40 && can) m.goalT = 7 // remembers for a while after losing sight
    else if (m.goalT <= 0 && m.def.mood === 'hostile') { m.foe = null; m.path = []; m.goal = 'idle'; return }
    if (k === 'rattler' || k === 'ashling') {
      const near = k === 'rattler' ? 6 : 7, far = k === 'rattler' ? 13 : 12
      if (can && d < far && d > near) { m.path = []; const s = (Math.floor(this.t / 2.2 + m.id) & 1 ? 1 : -1) * 0.7, a = Math.atan2(t.z - m.z, t.x - m.x); m.steer = [-Math.sin(a) * s, Math.cos(a) * s]; return }
      m.steer = null
      if (can && d <= near) { const s = this.stroll(m, 9, (x, _y, z) => Math.hypot(x - t.x, z - t.z) * 0.4, 8); if (s) this.go(m, s[0] + 0.5, s[1], s[2] + 0.5, true, 120); return }
    }
    if (k === 'hollow') { if ((d > 11 && R() < 0.12) || (!can && R() < 0.06)) this.blink(m, t); if (FLUID[this.r.world.get(Math.floor(m.x), Math.floor(m.y + 0.3), Math.floor(m.z))] === 1) { this.strike(m, 1, { kind: 'water' }); this.blink(m) } }
    if (k === 'fizzler' && m.prime >= 0) { m.path = []; return }
    const end = m.path[m.path.length - 1]
    if (!end || m.at >= m.path.length || Math.hypot(end[0] + 0.5 - t.x, end[2] + 0.5 - t.z) > Math.min(3, 0.8 + d * 0.15)) this.go(m, t.x, t.y, t.z, true, d < 18 ? 420 : 260)
  }
  private fight(m: Mob, dt: number) {
    const f = m.foe
    if (!f || !this.fair(f)) { if (m.prime >= 0) m.prime = -1; return }
    const t = pos(f), th = 'p' in f ? 1.8 : f.m.h, tw = 'p' in f ? 0.6 : f.m.w, flat = D2(t, m) - (tw + m.w) / 2, dy = t.y - m.y, d = D3(t, m), k = m.kind, dx = (t.x - m.x) / Math.max(0.01, D2(t, m)), dz = (t.z - m.z) / Math.max(0.01, D2(t, m))
    if (k === 'fizzler') {
      if (m.prime < 0) { if (flat < 1.9 && Math.abs(dy) < 2.6 && sees(this.r.world, m.x, m.eye, m.z, t.x, t.y + 1, t.z)) { m.prime = 0; this.r.all({ t: 'mob', id: m.id, e: 'fuse' }) } }
      else if (flat > 6.2) m.prime = -1
      else { m.prime += dt; if (m.prime > 1.5) { this.list.delete(m.id); this.r.all({ t: 'mob', id: m.id, e: 'pop' }); this.r.boom(m.x, m.y + 0.6, m.z, 3, 'a Fizzler') } }
      return
    }
    if (m.cool > 0) return
    if (k === 'rattler') {
      if (d > 17 || !sees(this.r.world, m.x, m.eye, m.z, t.x, t.y + 1.2, t.z)) return
      const v = 30, T = d / v, L = 'p' in f ? 0 : 0, off = [0, 0.13, 0.09, 0.055][this.r.diff()], ax = t.x + L - m.x, ay = t.y + th * 0.62 - (m.y + 1.5) + 10 * T * T, az = t.z - m.z, l = Math.hypot(ax, ay, az)
      this.r.shoot('arrow', m, m.x + dx * 0.4, m.y + 1.5, m.z + dz * 0.4, (ax / l + rr(-off, off)) * v, (ay / l + rr(-off, off)) * v, (az / l + rr(-off, off)) * v, m.def.dmg + R())
      m.cool = rr(1.9, 2.9) - this.r.diff() * 0.2; this.r.all({ t: 'mob', id: m.id, e: 'shoot' }); return
    }
    if (k === 'ashling') {
      if (d > 16 || !sees(this.r.world, m.x, m.eye, m.z, t.x, t.y + 1.2, t.z)) return
      const v = 13, T = d / v, ax = t.x - m.x, ay = t.y + th * 0.6 - (m.y + 1) + 1.6 * T * T, az = t.z - m.z, l = Math.hypot(ax, ay, az)
      this.r.shoot('ember', m, m.x + dx * 0.5, m.y + 1, m.z + dz * 0.5, (ax / l + rr(-0.05, 0.05)) * v, (ay / l + rr(-0.04, 0.04)) * v, (az / l + rr(-0.05, 0.05)) * v, m.def.dmg)
      m.burst = (m.burst + 1) % 3; m.cool = m.burst ? 0.32 : rr(2.6, 3.6); this.r.all({ t: 'mob', id: m.id, e: 'shoot' }); return
    }
    if (k === 'skitter' && flat > 1.4 && flat < 4.5 && m.ground && R() < dt * 1.6) { m.vx = dx * 7.5; m.vz = dz * 7.5; m.vy = 6.2; m.ground = false; m.still = 0.5 }
    if (flat > m.def.reach * 0.75 || dy > m.h + 0.4 || dy < -th - 0.3) return
    m.cool = k === 'golem' ? 1.2 : k === 'goat' ? 4 : 1
    this.r.all({ t: 'mob', id: m.id, e: 'swing' })
    const kb = k === 'golem' ? 1.6 : k === 'goat' ? 2 : k === 'boar' || k === 'bear' ? 1.35 : 1
    if ('m' in f) { this.strike(f.m, m.def.dmg, { by: { m }, kx: dx, kz: dz, kb: kb * 0.8 }); if (k === 'golem') f.m.vy = 9 }
    else this.r.tell(f.p, { t: 'hurt', n: m.def.dmg, kind: 'mob', by: `a ${m.def.name}`, kx: dx, kz: dz, kb, from: [m.x, m.z], ...(m.fire > 0 ? { fire: 3 } : {}), ...(k === 'mirewight' ? { effect: ['slow', 4] } : {}) })
    if (k === 'goat') { m.foe = null; m.angry = 0; m.path = [] }
  }
  private blink(m: Mob, near?: { x: number; y: number; z: number }) {
    for (let i = 0; i < 14; i++) {
      const a = R() * 6.283, l = near ? rr(3, 8) : rr(8, 22), x = Math.floor((near ?? m).x + Math.cos(a) * l), z = Math.floor((near ?? m).z + Math.sin(a) * l), y = ground(this.r.world, x, Math.floor((near ?? m).y), z, m.walker, 6, 8)
      if (y === null || spot(this.r.world, x, y, z, m.walker) !== 1) continue
      this.r.all({ t: 'mob', id: m.id, e: 'blink', x: m.x, y: m.y, z: m.z, to: [x + 0.5, y, z + 0.5] })
      m.x = x + 0.5; m.y = y; m.z = z + 0.5; m.vx = m.vy = m.vz = 0; m.path = []; m.peak = y
      return
    }
  }

  // ------------------------------------------------------------ hands on
  /** A player uses what they hold on a creature. */
  touch(p: Player, id: number, item: string): void {
    const m = this.list.get(id)
    if (!m || D3(p, m) > 7) return
    const did = (what: string, x: Record<string, unknown> = {}) => this.r.tell(p, { t: 'did', what, id, item, ...x }), k = m.kind
    if (k === 'raft') { if (m.seats.length < 2 && !m.seats.includes(p.pid)) { m.seats.push(p.pid); this.r.all({ t: 'ride', id, seats: m.seats, x: m.x, y: m.y, z: m.z, yaw: m.yaw }) } return }
    if (item === 'bucket' && (k === 'cow' || k === 'goat') && m.baby <= 0) return did('milk')
    if (item === 'shears' && k === 'sheep' && !m.bare && m.baby <= 0) { m.bare = true; m.kept = true; this.r.spill('wool', 1 + Math.floor(R() * 3), m.x, m.y + 1, m.z); this.r.all({ t: 'mob', id, e: 'shear' }); return did('shear') }
    if (item === 'flint_steel') { m.fire = 6; this.react(m, { p }); return did('light') }
    if (m.def.food.includes(item)) {
      if (m.baby > 0) { m.baby = Math.max(1, m.baby * 0.9); m.kept = true; this.r.all({ t: 'mob', id, e: 'love' }); return did('feed') }
      if (m.hp < m.def.hp) { m.hp = Math.min(m.def.hp, m.hp + 3); m.kept = true; if (m.foe && 'p' in m.foe && m.foe.p === p) { m.foe = null; m.angry = 0 } this.r.all({ t: 'mob', id, e: 'love' }); return did('feed') }
      if (m.love <= 0 && m.bred <= 0 && !m.foe) { m.love = 30; m.nap = false; m.kept = true; this.r.all({ t: 'mob', id, e: 'love' }); return did('feed') }
      return
    }
    if (k === 'villager' && !m.fear) { m.nap = false; m.look = [p.x, p.y + 1.6, p.z]; m.lookT = 5; m.goal = 'chat'; m.goalT = 5; m.path = []; this.r.tell(p, { t: 'say', id, text: pick(TIPS) }) }
  }
  off(p: Player) { for (const m of this.list.values()) if (m.seats.includes(p.pid)) { m.seats = m.seats.filter((q) => q !== p.pid); this.r.all({ t: 'ride', id: m.id, seats: m.seats, x: m.x, y: m.y, z: m.z, yaw: m.yaw }) } }
  /** The one steering says where the raft is. */
  row(p: Player, id: number, x: number, y: number, z: number, yaw: number) { const m = this.list.get(id); if (m && m.seats[0] === p.pid && Math.hypot(x - m.x, z - m.z) < 12) { m.vx = (x - m.x) / 0.066; m.vz = (z - m.z) / 0.066; m.x = x; m.y = y; m.z = z; m.yaw = yaw } }

  // ------------------------------------------------------------ time passes
  step(dt: number) {
    this.t += dt; this.budget = 5
    const ps = this.r.players(), w = this.r.world, day = this.r.hour() > 5.8 && this.r.hour() < 18.6
    for (const m of [...this.list.values()]) {
      let near: Player | null = null, nd = Infinity
      for (const p of ps) { const d = D3(p, m); if (d < nd) { nd = d; near = p } }
      if (this.r.diff() === 0 && m.def.mood === 'hostile') { this.list.delete(m.id); continue }
      if (m.def.mood === 'hostile' && !m.kept) { if (nd > 100 || (nd > 40 && !m.foe && this.t - m.born > 30 && R() < dt / 35)) { this.list.delete(m.id); continue } }
      if (nd > 84 || !w.has(Math.floor(m.x), Math.floor(m.z))) continue
      m.think -= dt
      if (m.think <= 0) { m.think = m.foe || m.fear > 0 ? rr(0.18, 0.34) : nd > 48 ? rr(1.2, 2) : rr(0.35, 0.7); this.decide(m, near, nd); if (!this.list.has(m.id)) continue }
      if (m.foe) { this.fight(m, dt); if (!this.list.has(m.id)) continue }
      this.live1(m, dt, day); if (!this.list.has(m.id)) continue
      this.walk(m, dt)
    }
    this.crowd(dt)
    if ((this.spawnT -= dt) < 0) { this.spawnT = 0.7; if (this.r.spawning()) { this.hostiles(); if ((this.herdT -= 0.7) < 0) { this.herdT = 35; this.herds() } } this.caged(0.7) }
  }
  /** Clocks, fire and growing up. */
  private live1(m: Mob, dt: number, day: boolean) {
    m.goalT -= dt; m.cool -= dt; m.hurtT -= dt; m.angry -= dt; m.fear -= dt; m.eat -= dt; m.lookT -= dt; m.love -= dt; m.bred -= dt; m.still -= dt
    if (m.lookT <= 0 && m.def.gait !== 'fish') m.look = null
    if (m.baby > 0) { m.baby -= dt; m.size(); if (m.baby <= 0) m.size() }
    if ((m.kind === 'chicken' || m.kind === 'duck') && m.baby <= 0 && (m.lay -= dt) < 0) { m.lay = rr(300, 600); this.r.spill('egg', 1, m.x, m.y + 0.3, m.z); this.r.all({ t: 'mob', id: m.id, e: 'lay' }) }
    const x = Math.floor(m.x), z = Math.floor(m.z), s = this.r.world.get(x, Math.floor(m.y + 0.3), z), f = FLUID[s]
    if (f === 2 && !m.def.fireproof && m.kind !== 'raft') { m.fire = 8; if ((m.flash += dt) > 0.5) { m.flash = 0; this.strike(m, 4, { kind: 'lava' }) } }
    else if (m.fire > 0) { if (f === 1 || (this.r.wet() && this.r.light(x, Math.floor(m.y + 1), z) >> 4 > 14)) m.fire = 0; else { m.fire -= dt; if ((m.flash += dt) > 1) { m.flash = 0; this.strike(m, 1, { kind: 'fire' }) } } }
    if (m.def.sun && day && !this.r.wet() && m.fire < 1 && f !== 1 && this.r.light(x, Math.floor(m.eye), z) >> 4 > 14) m.fire = 6
    if (m.y < -4) this.list.delete(m.id)
    if (m.def.wet && f !== 1 && m.ground && (m.flash += dt) > 2) { m.flash = 0; this.strike(m, 1, { kind: 'air' }) }
    if (m.hp < m.def.hp && m.def.mood !== 'hostile' && R() < dt * 0.05) m.hp = Math.min(m.def.hp, m.hp + 1)
  }
  private walk(m: Mob, dt: number) {
    const w = this.r.world, d = m.def, fl = FLUID[w.get(Math.floor(m.x), Math.floor(m.y + 0.25), Math.floor(m.z))], mid = FLUID[w.get(Math.floor(m.x), Math.floor(m.y + m.h * 0.6), Math.floor(m.z))]
    if (d.gait === 'none') return this.drift(m, dt)
    let tx = 0, tz = 0, v = 0, ny = m.y
    if (d.gait === 'fish') {
      if (fl === 1) {
        const l = m.look, sp = m.fear > 0 ? d.run : d.walk
        if (l) { const q = Math.hypot(l[0] - m.x, l[1] - m.y, l[2] - m.z) || 1; if (q < 0.7) { m.look = null; m.goalT = 0 } const k = Math.min(1, dt * 2.4); m.vx += ((l[0] - m.x) / q * sp - m.vx) * k; m.vy += ((l[1] - m.y) / q * sp * 0.6 - m.vy) * k; m.vz += ((l[2] - m.z) / q * sp - m.vz) * k } else { m.vx *= 1 - dt; m.vz *= 1 - dt; m.vy *= 1 - dt * 2 }
        if (!mid && m.vy > 0) m.vy = -0.4
        m.yaw = turn(m.yaw, Math.atan2(-m.vx, -m.vz), dt * 6); m.pitch = Math.atan2(m.vy, Math.hypot(m.vx, m.vz) + 0.1)
      } else { m.vy -= 24 * dt; if (m.ground && R() < dt * 3) { m.vy = 4; m.vx = rr(-2, 2); m.vz = rr(-2, 2) } }
      this.shift(m, dt, 0); return
    }
    if (m.at < m.path.length && m.still <= 0 && !m.nap) {
      const p = m.path[m.at], px = p[0] + 0.5, pz = p[2] + 0.5, q = Math.hypot(px - m.x, pz - m.z), last = m.at === m.path.length - 1
      ny = p[1]
      if (q < (last ? 0.35 : 0.42 + m.w * 0.15) && Math.abs(p[1] - m.y) < 1.6) { m.at++; m.stuck = 0 } else { tx = (px - m.x) / q; tz = (pz - m.z) / q; v = m.run || m.foe ? d.run : d.walk; m.stuck += dt; if (m.stuck > 2.4) { m.path = []; m.at = 0; m.stuck = 0; m.goalT = 0 } }
      if (d.key === 'villager') this.doors(m, p)
      // Animals stop at arm's length from whoever feeds them; fighters just outside their target.
      if (m.foe) { const t = pos(m.foe); if (D2(t, m) < (m.w + 0.6) / 2 + d.reach * 0.3 && Math.abs(t.y - m.y) < 1.2) v = 0 }
    } else if (m.steer && m.foe && m.still <= 0) { const X = m.x + m.steer[0] * 1.2, Z = m.z + m.steer[1] * 1.2; if (spot(w, Math.floor(X), Math.floor(m.y + 0.1), Math.floor(Z), m.walker) === 1) { [tx, tz] = m.steer; v = d.walk * 1.4 } }
    if (!m.foe) m.steer = null
    if (d.mood === 'hostile' && v && !m.foe) v = d.walk
    if (m.baby > 0) v *= 1.15
    if (fl) v *= d.swims ? 0.9 : 0.55
    const k = Math.min(1, dt * (m.still > 0 ? 1.2 : m.ground ? 11 : fl ? 4 : 3))
    if (m.still <= 0 || m.ground) { m.vx += (tx * v - m.vx) * k; m.vz += (tz * v - m.vz) * k }
    // ---- up and down
    if (fl) {
      const [fx, fz] = flowAt(w, m.x, m.y + 0.2, m.z); m.vx += fx * 1.6 * dt * 4; m.vz += fz * 1.6 * dt * 4
      const deep = FLUID[w.get(Math.floor(m.x), Math.floor(m.y + (d.swims ? 0.45 : m.h * 0.72)), Math.floor(m.z))]
      m.vy += ((deep ? 2.1 : -0.5) - m.vy) * Math.min(1, dt * 5); if (m.blocked && v) m.vy = 5
      m.peak = m.y
    } else {
      const slow = d.gait === 'bird' ? -2.4 : d.gait === 'float' ? -1.8 : -50
      m.vy = Math.max(slow, m.vy - 32 * dt)
      if (m.blocked && v && m.ground && !m.nap) m.vy = ny > m.y + 0.3 || m.foe || m.fear > 0 ? 8.7 : 8.2
      if (d.climbs && m.blocked && v && m.foe) { m.vy = 3.2; m.peak = m.y }
      if (d.gait === 'hop' && m.ground && v > 0.5) m.vy = v > 3 ? 5.4 : 3.6
    }
    this.shift(m, dt, 0.6)
    // ---- facing
    const go = Math.hypot(m.vx, m.vz), f = m.foe ? pos(m.foe) : null, face = f && (D2(f, m) < 5 || m.steer) ? Math.atan2(m.x - f.x, m.z - f.z) : go > 0.25 && m.still <= 0 ? Math.atan2(-m.vx, -m.vz) : null
    if (face !== null) m.yaw = turn(m.yaw, face, dt * (m.foe || m.fear > 0 ? 10 : 6))
    if (m.look && !m.nap) {
      const dx = m.look[0] - m.x, dy = m.look[1] - m.eye, dz = m.look[2] - m.z, want = Math.atan2(-dx, -dz), rel = Math.atan2(Math.sin(want - m.yaw), Math.cos(want - m.yaw))
      m.head = turn(m.head, Math.max(-1.2, Math.min(1.2, rel)), dt * 7); m.pitch += (Math.max(-0.8, Math.min(0.8, Math.atan2(dy, Math.hypot(dx, dz)))) - m.pitch) * Math.min(1, dt * 6)
      if (Math.abs(rel) > 1.2 && go < 0.3) m.yaw = turn(m.yaw, want, dt * 3)
    } else { m.head = turn(m.head, 0, dt * 4); m.pitch *= 1 - Math.min(1, dt * 4) }
  }
  private shift(m: Mob, dt: number, step: number) {
    const w = this.r.world, was = m.ground, ox = m.vx, oz = m.vz, n = Math.max(1, Math.ceil(dt * Math.max(Math.abs(m.vx), Math.abs(m.vy), Math.abs(m.vz)) / 0.4))
    m.blocked = false
    for (let i = 0; i < n; i++) { const a = m.vx, b = m.vz; moveBody(w, m, dt / n, step); if ((Math.abs(a) > 0.2 && !m.vx) || (Math.abs(b) > 0.2 && !m.vz)) m.blocked = true }
    if (m.blocked && !m.ground) { m.vx = ox * 0.6; m.vz = oz * 0.6 }
    if (m.ground) { const fell = m.peak - m.y; if (!was && fell > 3.4 && !['chicken', 'duck', 'skitter', 'golem', 'hollow', 'ashling', 'goat'].includes(m.kind)) this.strike(m, Math.floor(fell - 3), { kind: 'fall' }); m.peak = m.y } else m.peak = Math.max(m.peak, m.y)
  }
  private doors(m: Mob, p: P3) {
    const w = this.r.world
    for (const c of [[Math.floor(m.x), Math.floor(m.y + 0.1), Math.floor(m.z)] as P3, p]) { const s = w.get(...c); if (isDoor(s) && !(s & 4)) { this.r.door(c[0], c[1], c[2], true); m.doorAt = [...c] } }
    if (m.doorAt && Math.hypot(m.doorAt[0] + 0.5 - m.x, m.doorAt[2] + 0.5 - m.z) > 1.7) { this.r.door(...m.doorAt, false); m.doorAt = null }
  }
  /** Rafts without a rower float along with the water. */
  private drift(m: Mob, dt: number) {
    if (m.seats.length) return
    const w = this.r.world, X = Math.floor(m.x), Z = Math.floor(m.z), fl = FLUID[w.get(X, Math.floor(m.y + 0.1), Z)]
    let top = -1
    for (let y = Math.floor(m.y) + 1; y >= Math.floor(m.y) - 1; y--) if (FLUID[w.get(X, y, Z)] && !FLUID[w.get(X, y + 1, Z)]) { top = y + 0.76; break }
    if (top > 0 && (fl || m.y < top + 0.3)) { const [fx, fz] = flowAt(w, m.x, m.y + 0.1, m.z), k = Math.min(1, dt * 0.9); m.vy = Math.max(-3, Math.min(3, (top - m.y) * 6)); m.vx += (fx * 1.5 - m.vx) * k; m.vz += (fz * 1.5 - m.vz) * k } else { m.vy -= 24 * dt; if (m.ground) { m.vx *= 0.8; m.vz *= 0.8 } }
    if (Math.abs(m.vx) + Math.abs(m.vy) + Math.abs(m.vz) > 0.01) this.shift(m, dt, 0)
    m.peak = m.y
  }
  /** Nobody stands inside anybody else. */
  private crowd(dt: number) {
    const l = [...this.list.values()].filter((m) => m.def.gait !== 'none')
    for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) {
      const a = l[i], b = l[j], dx = b.x - a.x, dz = b.z - a.z, r = (a.w + b.w) * 0.5
      if (Math.abs(dx) > r || Math.abs(dz) > r || Math.abs(a.y - b.y) > 1.2) continue
      const d = Math.hypot(dx, dz) || 0.01
      if (d < r) { const k = (r - d) * 5 * dt * 8; a.vx -= (dx / d) * k; a.vz -= (dz / d) * k; b.vx += (dx / d) * k; b.vz += (dz / d) * k }
    }
  }

  // ------------------------------------------------------------ arriving
  private dark(x: number, y: number, z: number) { const l = this.r.light(x, y, z), h = this.r.hour(), sun = h > 19.2 || h < 5 ? 11 : h > 18.2 || h < 6 ? 6 : this.r.wet() ? 3 : 0; return (l & 15) === 0 && (l >> 4) - sun <= Math.floor(R() * 8) }
  private hostiles() {
    if (this.r.diff() === 0) return
    const ps = this.r.players().filter((p) => p.flags & F.survival), w = this.r.world
    if (!ps.length) return
    let n = 0
    for (const m of this.list.values()) if (m.def.mood === 'hostile') n++
    if (n >= 20 + ps.length * 8 + this.r.diff() * 3) return
    for (const p of ps) for (let i = 0; i < 3; i++) {
      const a = R() * 6.283, l = rr(24, 58), x = Math.floor(p.x + Math.cos(a) * l), z = Math.floor(p.z + Math.sin(a) * l)
      if (!w.has(x, z)) continue
      const top = w.top(x, z, SOLID), y0 = R() < 0.45 ? top + 1 : Math.floor(rr(Math.max(3, p.y - 26), Math.min(top + 1, p.y + 26)))
      let y = y0
      while (y > 2 && !SOLID[w.get(x, y - 1, z)] && y0 - y < 12) y--
      if (y < 3 || SOLID[w.get(x, y, z)] || !SOLID[w.get(x, y - 1, z)] || FLUID[w.get(x, y, z)] || !this.dark(x, y, z)) continue
      if (ps.some((q) => Math.hypot(q.x - x, q.y - y, q.z - z) < 24)) continue
      const kind = this.choose(x, y, z), d = MOB.get(kind)!, pack = kind === 'hollow' || kind === 'fizzler' ? 1 : 1 + Math.floor(R() * 3)
      for (let j = 0; j < pack; j++) {
        const X = x + (j ? Math.floor(rr(-3, 4)) : 0), Z = z + (j ? Math.floor(rr(-3, 4)) : 0), Y = ground(w, X, y, Z, { tall: Math.ceil(d.h), drop: 3 }, 2, 3)
        if (Y === null || spot(w, X, Y, Z, { tall: Math.ceil(d.h), drop: 3 }) !== 1 || overlaps(w, X + 0.5, Y, Z + 0.5, d.w / 2, d.h) || !this.dark(X, Y, Z)) continue
        this.add(kind, X + 0.5, Y, Z + 0.5)
      }
      break
    }
  }
  private choose(x: number, y: number, z: number): string {
    const b = biomes[this.r.biome(x, z)]?.key ?? 'plains', deep = y < 60, swamp = b === 'swamp' || b === 'river'
    const t: [string, number][] = [['rotter', b === 'desert' ? 60 : 100], ['rattler', b.includes('snow') || b === 'glacier' ? 140 : 95], ['fizzler', 75], ['skitter', b === 'dark_forest' || b === 'jungle' ? 130 : 85], ['hollow', deep ? 14 : 9], ['mirewight', swamp ? 170 : 0], ['ashling', b === 'ashlands' ? 220 : y < 34 ? 70 : 0]]
    let r = R() * t.reduce((s, q) => s + q[1], 0)
    for (const [k, v] of t) if ((r -= v) < 0) return k
    return 'rotter'
  }
  /** Now and then a new herd wanders in where few animals are left. */
  private herds() {
    const w = this.r.world
    for (const p of this.r.players()) {
      let n = 0
      for (const m of this.list.values()) if (m.def.mood !== 'hostile' && m.kind !== 'villager' && m.kind !== 'raft' && D2(m, p) < 80) n++
      if (n >= 10) continue
      for (let i = 0; i < 12; i++) {
        const a = R() * 6.283, l = rr(28, 60), x = Math.floor(p.x + Math.cos(a) * l), z = Math.floor(p.z + Math.sin(a) * l), b = biomes[this.r.biome(x, z)]
        if (!w.has(x, z) || !b?.fauna.length) continue
        const kind = pick(b.fauna), wet = kind === 'fish', y = w.top(x, z, SOLID) + 1
        if (wet ? FLUID[w.get(x, y + 1, z)] !== 1 : FLUID[w.get(x, y, z)] || !['grass', 'snow', 'sand'].includes(defOf(w.get(x, y - 1, z)).sound)) continue
        for (let j = 0; j < 2 + R() * 3; j++) { const X = x + Math.floor(rr(-3, 4)), Z = z + Math.floor(rr(-3, 4)), Y = wet ? y + 1 : ground(w, X, y, Z, { tall: 2, drop: 3 }); if (Y !== null && w.has(X, Z)) this.add(kind, X + 0.5, Y, Z + 0.5, R() < 0.12 && !wet ? { baby: 1200 } : {}) }
        break
      }
    }
  }
  /** Old cages in dungeons call up monsters while someone is near. */
  private caged(dt: number) {
    if (this.r.diff() === 0) return
    for (const [k, c] of this.cages) {
      if (this.r.world.get(c.x, c.y, c.z) >> 6 !== B.cage >> 6) { this.cages.delete(k); continue }
      if (!this.r.players().some((p) => p.flags & F.survival && Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z) < 16) || (c.t -= dt) > 0) continue
      c.t = rr(10, 28)
      let n = 0; for (const m of this.list.values()) if (m.kind === c.kind && Math.hypot(m.x - c.x, m.z - c.z) < 9) n++
      for (let i = 0; i < 3 && n < 6; i++) { const X = c.x + Math.floor(rr(-4, 5)), Z = c.z + Math.floor(rr(-4, 5)), Y = ground(this.r.world, X, c.y, Z, { tall: 2, drop: 3 }, 1, 2); if (Y !== null && (this.r.light(X, Y, Z) & 15) < 8 && this.add(c.kind, X + 0.5, Y, Z + 0.5)) { n++; this.r.all({ t: 'puff', x: X + 0.5, y: Y + 0.8, z: Z + 0.5 }) } }
    }
  }
  cage(x: number, y: number, z: number, kind: string) { this.cages.set(posKey(x, y, z), { x, y, z, kind, t: rr(1, 4) }) }

  // ------------------------------------------------------------ telling the others
  /** Everything within sight of a player, packed small. */
  pack(p: Player): Uint8Array {
    const l = [...this.list.values()].filter((m) => D3(m, p) < 98), d = new Uint8Array(3 + l.length * 22), v = new DataView(d.buffer), day = true
    d[0] = 5; v.setUint16(1, l.length)
    l.forEach((m, i) => {
      const o = 3 + i * 22, ang = (a: number) => Math.round((((a / 6.283185) % 1) + 1) * 256) & 255
      v.setUint16(o, m.id); d[o + 2] = kindOf(m.kind); v.setFloat32(o + 3, m.x); v.setFloat32(o + 7, m.y); v.setFloat32(o + 11, m.z)
      d[o + 15] = ang(m.yaw); d[o + 16] = ang(m.head); v.setInt8(o + 17, Math.max(-127, Math.min(127, Math.round(m.pitch * 80)))); v.setUint16(o + 18, m.flags(day)); d[o + 20] = m.v; d[o + 21] = Math.min(255, Math.round((m.def.gait === 'fish' ? Math.hypot(m.vx, m.vy, m.vz) : Math.hypot(m.vx, m.vz)) * 16))
    })
    return d
  }
}
/** Reads what `pack` wrote. */
export interface Seen { id: number; kind: string; x: number; y: number; z: number; yaw: number; head: number; pitch: number; flags: number; v: number; speed: number }
export function unpackMobs(d: Uint8Array): Seen[] {
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength), out: Seen[] = [], n = v.getUint16(1), a = (b: number) => (b / 256) * 6.283185
  for (let i = 0; i < n; i++) { const o = 3 + i * 22; out.push({ id: v.getUint16(o), kind: MOBS[d[o + 2]]?.key ?? 'cow', x: v.getFloat32(o + 3), y: v.getFloat32(o + 7), z: v.getFloat32(o + 11), yaw: a(d[o + 15]), head: d[o + 16] > 128 ? a(d[o + 16]) - 6.283185 : a(d[o + 16]), pitch: v.getInt8(o + 17) / 80, flags: v.getUint16(o + 18), v: d[o + 20], speed: d[o + 21] / 16 }) }
  return out
}
