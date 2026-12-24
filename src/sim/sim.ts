import { aquatic, B, BOXES, MILLS, byKey, chestTwin, defOf, FLUID, hanging, isWater, OPAQUE, S, SOLID, stateOf, variantOf, WOODS } from '../content/blocks'
import { dropsOf, FALLS, mineOf } from '../content/survival'
import { MOB } from '../content/mobs'
import { biomes, type TreeKind } from '../engine/gen/biomes'

import { grow, isLeaf } from '../engine/gen/flora'
import { CAGED, type Spawn } from '../engine/gen/structures'
import { fallBody, raycast } from '../engine/physics'
import { batchSize, chunkKey, colKey, colPos, CS, CY, forBatch, inYard, isShared, keyPos, posKey, WY, type Batch } from '../engine/world'
import { itemInfo } from '../game/items'
import { breakCells, facing, soft } from '../game/placing'
import { leafCells } from '../net/use'
import type { Meta, MobSave, Slots } from '../net/codec'
import { F, hourOf, type Player, type Session } from '../net/session'
import { Blaze } from './blaze'
import { Carried } from '../motion/carry'
import { Creatures, raftItem, type Mob } from './creatures'
import { Fluids } from './fluids'
import { burning, idle, smelt } from './furnace'
import { Draft, Planter } from './grid'
import { rollLoot } from './loot'

const R = Math.random, SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const WALL = [[0, -1], [1, 0], [0, 1], [-1, 0]] // where the block behind a wall torch of each rotation is
/** Blocks that change by themselves. */
const LIVELY = new Uint8Array(1024)
for (const [k, d] of byKey) if (k.endsWith('_sapling') || d.shape === 'crop' || ['grass', 'farmland', 'reeds', 'cactus', 'dirt', 'lava'].includes(k)) LIVELY[d.id] = 1
const TREE: Record<string, [TreeKind, number][]> = { oak: [['oak', 5], ['bigoak', 1]], birch: [['birch', 5], ['tallbirch', 1]], walnut: [['walnut', 1]], pine: [['pine', 6], ['bigpine', 1]], redwood: [['redwood', 1]], maple: [['maple', 1]], cherry: [['cherry', 1]], kapok: [['jungle', 5], ['junglebig', 1]], acacia: [['acacia', 1]], palm: [['palm', 1]], willow: [['willow', 1]] }
/** How many blocks from its wood a leaf of each kind grows. */
const HOLD: Record<string, number> = { oak_leaves: 4, birch_leaves: 2, walnut_leaves: 4, pine_leaves: 3, redwood_leaves: 4, maple_leaves: 3, cherry_leaves: 5, kapok_leaves: 5, acacia_leaves: 3, palm_leaves: 4 }
/** Lands without rain. */
const DRY = new Set(['desert', 'badlands', 'ashlands', 'oasis'])
const SOIL = new Set(['grass', 'dirt', 'coarse', 'podzol', 'snowy_grass', 'moss', 'mud', 'farmland'])

/** A list of item piles from another player's game, with everything odd taken out. */
const clean = (l: any[], n: number): Slots => Array.from({ length: n }, (_, i) => { const e = l[i]; return Array.isArray(e) && itemInfo(e[0]) && e[1] > 0 ? (e[2] ? [e[0], Math.min(64, e[1] | 0), e[2] | 0] : [e[0], Math.min(64, e[1] | 0)]) : null })
interface Shot { id: number; k: string; x: number; y: number; z: number; vx: number; vy: number; vz: number; n: number; by: Player | null; m: Mob | null; keep: boolean; t: number }
export const GRAV: Record<string, number> = { arrow: 20, ember: 3.2, egg: 12, snowball: 12, blink_shard: 12, charge: 14 }

/** The parts of the world that move on their own. Only the host runs one. */
export class Sim {
  draft: Draft
  fluids: Fluids
  blaze: Blaze
  mobs: Creatures
  private pop = new Map<number, Uint32Array>()
  private t = 0
  private soon: { t: number; f: () => void }[] = []
  private falls = new Set<number>()
  private fallT = 0
  private locks = new Map<number, number>()
  private fires = new Set<number>()
  private furnaceT = 0
  private shots = new Map<number, Shot>()
  private shotId = 1
  private sleepers = new Map<number, number>()
  private wx = 0
  private quiet = false
  private popped = false
  private lively = new Map<number, number>()

  constructor(private s: Session) {
    this.draft = new Draft(s.world)
    this.fluids = new Fluids(this.draft, {
      washed: (x, y, z, st) => { if (this.physics) for (const [id, n] of dropsOf(st, {})) this.s.spill(id, n, x + 0.5, y + 0.3, z + 0.5) },
      hiss: (x, y, z) => this.s.all({ t: 'hiss', x: x + 0.5, y: y + 1, z: z + 0.5 }),
    })
    this.blaze = new Blaze(this.draft, {
      wet: (x, y, z) => this.rained(x, y, z), spreads: () => this.rules.fire !== false, prime: (x, y, z) => this.prime(x, y, z, 4, ''),
      whole: (x, y, z) => breakCells(this.s.world, x, y, z).map((c) => [c[0], c[1], c[2]]), hiss: (x, y, z) => this.s.all({ t: 'hiss', x: x + 0.5, y: y + 0.5, z: z + 0.5, g: 0.4 }),
    })
    this.mobs = new Creatures({
      world: s.world, light: (x, y, z) => s.lightAt(x, y, z), biome: (x, z) => s.biomeAt(x, z), hour: () => hourOf(s.env), wet: () => s.env.weather !== 'clear', diff: () => (this.rules.mode === 'survival' || this.rules.diff !== undefined ? this.rules.diff ?? 2 : 2),
      horde: () => ([0.4, 1, 2][this.rules.horde ?? 1] ?? 1),
      spawning: () => this.creatures && this.rules.mode === 'survival' || (this.creatures && this.players.some((p) => p.flags & F.survival)),
      players: () => this.players, all: (m) => s.all(m), tell: (p, m) => s.tell(p, m), spill: (id, n, x, y, z) => s.spill(id, n, x, y, z, (R() - 0.5) * 2, 2.6, (R() - 0.5) * 2),
      boom: (x, y, z, p, by) => this.explode(x, y, z, p, by, this.rules.grief !== false), shoot: (k, m, x, y, z, vx, vy, vz, n) => { const u = s.world.scale; this.fire(k, x, y, z, vx * u, vy * u, vz * u, n, null, m) }, door: (x, y, z, open) => this.door(x, y, z, open),
    })
    this.mobs.carried = new Carried(s.world, s.rigs)
  }
  get rules() { return this.s.game.rules }
  private roll: Player[] = []
  /** Everyone here, as a list made anew only when someone comes or goes. It is asked for very often. */
  private get players() { const m = this.s.players, l = this.roll; let i = 0; for (const p of m.values()) if (l[i++] !== p) return (this.roll = [...m.values()]); return l.length === i ? l : (this.roll = [...m.values()]) }
  /** Unsupported things fall and break. */
  get physics() { return (this.rules.physics ?? this.rules.mode === 'survival') && this.s.world.scale === 1 }
  get creatures() { return this.rules.mobs !== false && this.s.world.scale === 1 && (this.s.world.def.type === 'standard' || this.rules.mode === 'survival') }

  // ------------------------------------------------------------ saving
  load(mobs: MobSave[], pop: string[]) {
    this.pop.clear(); this.fresh.clear(); this.locks.clear(); this.fires.clear(); this.fluids.clear(); this.blaze.clear()
    for (const p of pop) { const [k, d] = p.split(':'), b = Uint8Array.from(atob(d), (c) => c.charCodeAt(0)); this.pop.set(+k, new Uint32Array(b.buffer)) }
    this.mobs.load(mobs)
    for (const [k, m] of this.s.meta) if (m.items?.length === 3 && !idle(m)) this.fires.add(k)
    for (const k of this.s.world.cols) { const [x, z] = colPos(k); this.column(x, z, this.s.spawnsAt(x, z)) }
  }
  saveMobs() { return this.mobs.save() }
  savePop() { return [...this.pop].map(([k, a]) => `${k}:${btoa(String.fromCharCode(...new Uint8Array(a.buffer)))}`) }
  /** Whether a column's first inhabitants have been placed. Marks it. */
  private first(cx: number, cz: number) {
    const k = ((cx >> 5) + 200) * 1000 + ((cz >> 5) + 200), i = ((cz & 31) << 5) | (cx & 31)
    let a = this.pop.get(k)
    if (!a) this.pop.set(k, (a = new Uint32Array(32)))
    if (a[i >> 5] & (1 << (i & 31))) return false
    a[i >> 5] |= 1 << (i & 31); this.popped = true
    return true
  }
  /** Land arrived around someone. */
  column(cx: number, cz: number, spawns: Spawn[]) {
    const k = colKey(cx, cz)
    this.lively.delete(k); this.blaze.column(this.s.world, cx, cz)
    if (this.s.world.def.type !== 'standard') return
    if (spawns.length) this.fresh.set(k, spawns)
    for (let cy = 0; cy < 5; cy++) { const a = this.s.world.chunks.get(chunkKey(cx, cy, cz)); if (!a || isShared(a)) continue; CAGED.forEach((kind, v) => { let i = -1; while ((i = a.indexOf(S('cage', v), i + 1)) >= 0) this.mobs.cage(cx * CS + (i & 31), cy * CS + (i >> 10), cz * CS + ((i >> 5) & 31), kind) }) }
  }
  /** Inhabitants of loaded land that nobody has come close to since it was loaded. */
  private fresh = new Map<number, Spawn[]>()
  private meetT = 0
  /** Creatures wake up when somebody comes within about a hundred blocks, not as soon as their land is loaded. */
  private meet(dt: number) {
    if ((this.meetT -= dt) > 0) return
    this.meetT = 0.35
    for (const p of this.players) {
      const px = Math.floor(p.x) >> 5, pz = Math.floor(p.z) >> 5
      for (let z = pz - 3; z <= pz + 3; z++) for (let x = px - 3; x <= px + 3; x++) {
        const k = colKey(x, z)
        if (!this.s.world.cols.has(k)) continue
        this.mobs.column(k)
        const l = this.creatures && this.fresh.get(k)
        if (l) { this.fresh.delete(k); if (this.first(x, z)) this.mobs.settle(l); else if (l.some((q) => q.kind === 'villager')) this.mobs.refill(l) }
      }
    }
  }
  dropped(cx: number, cz: number) { this.blaze.dropped(cx, cz); this.fresh.delete(colKey(cx, cz)); this.mobs.drop(colKey(cx, cz)); this.lively.delete(colKey(cx, cz)) }
  left(p: Player) { for (const [k, pid] of this.locks) if (pid === p.pid) this.locks.delete(k); this.mobs.off(p); this.sleepers.delete(p.pid) }

  // ------------------------------------------------------------ after a change
  /** `moved` means that the blocks only changed places, as when a vehicle is launched: nothing breaks off for want of support. */
  edited(b: Batch, before: Batch | null = null, moved = false) {
    if (this.quiet) return
    if (moved) { if (this.rules.flow !== false) forBatch(b, (x, y, z) => { if (!inYard(x)) this.fluids.touch(x, y, z) }); this.flush(); return }
    if (before) forBatch(before, (x, y, z, s) => { // half of a double chest is gone: the other half stands alone again
      if (defOf(s).key !== 'chest2' || defOf(this.s.world.get(x, y, z)).key === 'chest2') return
      const [i, k] = [[1, 0], [0, 1], [-1, 0], [0, -1]][s & 3], q = s & 4 ? -1 : 1, X = x + i * q, Z = z + k * q, n = this.s.world.get(X, y, Z)
      if (n === (s ^ 4)) this.draft.set(X, y, Z, S('chest', s & 3))
    })
    if (before && this.decay) forBatch(before, (x, y, z, s) => { if (defOf(s).shape === 'log' && defOf(this.s.world.get(x, y, z)).shape !== 'log') this.felled.add(posKey(x, y, z)) })
    const n = batchSize(b), w = this.s.world
    if (n > 60000) return
    const flow = this.rules.flow !== false, phys = this.physics
    forBatch(b, (x, y, z, s) => {
      if (n < 100 && defOf(s).key === 'sponge') this.soak(x, y, z)
      if (flow && (n < 4000 || FLUID[s])) this.fluids.touch(x, y, z)
      if (n < 4000 || s === B.fire) this.blaze.touch(x, y, z, s)
      if (!phys || n > 4000) return
      if (FALLS.has(s >> 6)) this.falls.add(posKey(x, y, z))
      if (FALLS.has(w.get(x, y + 1, z) >> 6)) this.falls.add(posKey(x, y + 1, z))
      this.after(x, y, z, s)
    })
    this.flush()
  }
  /** Sends what has piled up in the draft. */
  private flush() { const b = this.draft.flush(); if (b) { this.s.worldEdit(b) } }
  private later(t: number, f: () => void) { this.soon.push({ t: this.t + t, f }) }
  /** Neighbours that may have lost what held them up. */
  private after(x: number, y: number, z: number, s: number) {
    if (SOLID[s]) { if (!s) return }
    for (const [i, j, k] of [[0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 0, 0]]) { const X = x + i, Y = y + j, Z = z + k, q = this.draft.get(X, Y, Z); if (q && !this.held(q, X, Y, Z)) this.break(X, Y, Z) }
  }
  /** Breaks a block as if by hand. */
  private break(x: number, y: number, z: number) {
    const s = this.draft.get(x, y, z)
    this.draft.set(x, y, z, 0)
    for (const [id, n] of dropsOf(s, {})) this.s.spill(id, n, x + 0.5, y + 0.3, z + 0.5, (R() - 0.5) * 2, 2, (R() - 0.5) * 2)
  }
  /** Does this block still have what it stands on or hangs from? */
  private held(s: number, x: number, y: number, z: number): boolean {
    const d = defOf(s), v = variantOf(s), get = this.draft.get, under = get(x, y - 1, z)
    if (!this.s.world.has(x, z)) return true
    switch (d.shape) {
      case 'torch': if (!v) return !!SOLID[under]; { const [i, k] = WALL[(v - 1) & 3]; return !!SOLID[get(x + i, y, z + k)] || !!SOLID[get(x - i, y, z - k)] }
      case 'cross': if (d.key === 'reeds') return under >> 6 === s >> 6 || ((SOIL.has(defOf(under).key) || defOf(under).sound === 'sand')); if (aquatic(d.key)) return !!SOLID[under] || under >> 6 === s >> 6; if (hanging(d.key)) { const up = get(x, y + 1, z); return !!SOLID[up] || up >> 6 === s >> 6 } if (d.key === 'stalagmite' || d.key === 'crystal') return !!SOLID[under]; if (d.key.includes('mushroom') || d.key === 'web') return d.key === 'web' || !!SOLID[under]; if (d.key === 'dead_bush') return !!SOLID[under]; return SOIL.has(defOf(under).key) || defOf(under).sound === 'sand' || defOf(under).sound === 'grass' || defOf(under).sound === 'dirt'
      case 'tall': return v & 1 ? under >> 6 === s >> 6 : !!SOLID[under] && get(x, y + 1, z) >> 6 === s >> 6
      case 'crop': return d.key === 'berry_bush' ? SOIL.has(defOf(under).key) : defOf(under).key === 'farmland'
      case 'candle': return !!SOLID[under]
      case 'layer': case 'flat': case 'track': case 'rocks': return d.key === 'lily' ? isWater(under) : !!SOLID[under]
      case 'cactus': return under >> 6 === s >> 6 || defOf(under).sound === 'sand'
      case 'door1': return v & 16 ? under >> 6 === s >> 6 && !!(variantOf(under) & 16) === false : !!SOLID[under] && get(x, y + 1, z) >> 6 === s >> 6
      case 'bed': { const o = [[0, 1], [-1, 0], [0, -1], [1, 0]][v & 3], q = v & 4 ? -1 : 1; return get(x + o[0] * q, y, z + o[1] * q) >> 6 === s >> 6 }
      case 'ladder': return SIDES.some(([i, k]) => !!SOLID[get(x + i, y, z + k)]) || get(x, y + 1, z) >> 6 === s >> 6
      default: return true
    }
  }

  // ------------------------------------------------------------ falling sand
  private drop(dt: number) {
    if ((this.fallT += dt) < 0.12 || !this.falls.size) return
    this.fallT = 0
    const list: number[] = [], w = this.s.world, ks = [...this.falls].sort((a, b) => (a % 512) - (b % 512))
    this.falls.clear()
    for (const k of ks.slice(0, 400)) {
      const [x, y, z] = keyPos(k), s = this.draft.get(x, y, z)
      if (!FALLS.has(s >> 6) || !w.has(x, z)) continue
      const open = (q: number) => q === 0 || !!FLUID[q] || (!SOLID[q] && defOf(q).shape !== 'slab')
      let to = y
      while (to > 0 && open(this.draft.get(x, to - 1, z))) to--
      if (to === y) continue
      this.draft.set(x, y, z, 0); this.draft.set(x, to, z, s); list.push(x, y, to, z, s)
      if (FALLS.has(this.draft.get(x, y + 1, z) >> 6)) this.falls.add(posKey(x, y + 1, z))
    }
    for (const k of ks.slice(400)) this.falls.add(k)
    if (list.length) { if (list.length < 500) this.s.all({ t: 'fall', list }); this.flush() }
  }

  // ------------------------------------------------------------ leaves without a tree
  get decay() { return this.s.world.scale === 1 && (this.rules.decay ?? (this.s.world.def.type === 'standard' || this.rules.mode === 'survival')) }
  /** Places where a log was taken away and nobody has looked at the leaves yet. */
  private felled = new Set<number>()
  /** Leaves on their way out, and when each one goes. */
  private rot = new Map<number, number>()
  private rotT = 0
  private leaves(dt: number) {
    if ((this.rotT += dt) < 0.2) return
    this.rotT = 0
    // One look at a time: it takes about a millisecond, and a felled tree is only a handful of logs.
    for (const k of this.felled) { this.felled.delete(k); this.prune(...keyPos(k)); break }
    if (!this.rot.size) return
    let n = 0
    const spill = this.physics
    for (const [k, t] of this.rot) {
      if (t > this.t) continue
      this.rot.delete(k)
      const [x, y, z] = keyPos(k), s = this.draft.get(x, y, z)
      if (!isLeaf(s) || !this.s.world.has(x, z)) continue
      if (spill) { this.break(x, y, z); if (++n >= 30) break; continue }
      // Where nothing else drops, a tree still leaves the odd sapling behind to plant again.
      this.draft.set(x, y, z, 0)
      for (const [id, c] of dropsOf(s, {})) if (id.endsWith('_sapling')) this.s.spill(id, c, x + 0.5, y + 0.3, z + 0.5, (R() - 0.5) * 2, 1, (R() - 0.5) * 2)
      if (++n >= 30) break
    }
  }
  /** Marks the leaves around a missing log that no other log holds any more. */
  private prune(x: number, y: number, z: number) {
    const w = this.s.world, r = 10, W = 21, dist = new Int8Array(W * W * W).fill(-1), q: number[] = []
    for (let j = 0, n = 0; j < W; j++) for (let k = 0; k < W; k++) for (let i = 0; i < W; i++, n++) { const s = w.get(x + i - r, y + j - r, z + k - r); if (!s) continue; if (defOf(s).shape === 'log') { dist[n] = 0; q.push(n) } else if (isLeaf(s)) dist[n] = 99 }
    for (let h = 0; h < q.length; h++) {
      const n = q[h], d = dist[n] + 1, i = n % W, k = ((n / W) | 0) % W, j = (n / W / W) | 0
      if (d > 5) continue
      for (let b = Math.max(0, j - 1); b <= Math.min(W - 1, j + 1); b++) for (let c = Math.max(0, k - 1); c <= Math.min(W - 1, k + 1); c++) for (let a = Math.max(0, i - 1); a <= Math.min(W - 1, i + 1); a++) { const m = (b * W + c) * W + a; if (dist[m] > d) { dist[m] = d; q.push(m) } }
    }
    for (let j = 5; j <= 15; j++) for (let k = 5; k <= 15; k++) for (let i = 5; i <= 15; i++) {
      const d = dist[(j * W + k) * W + i]
      if (d < 3) continue
      const X = x + i - r, Y = y + j - r, Z = z + k - r, s = w.get(X, Y, Z), key = posKey(X, Y, Z)
      // Leaves placed by hand carry a mark and stay.
      if (!isLeaf(s) || variantOf(s) || d <= (HOLD[defOf(s).key] ?? 4) || this.rot.has(key)) continue
      this.rot.set(key, this.t + 1 + R() * 13)
    }
  }

  // ------------------------------------------------------------ growth
  private random(dt: number) {
    const w = this.s.world, seen = new Set<number>()
    if (w.scale !== 1 || this.rules.growth === 0) return
    // 3 looks per 16³ blocks, 20 times a second, as in the game this follows.
    const per = Math.min(140, Math.round(3 * 8 * 20 * dt * (this.rules.growth ?? 1)))
    for (const p of this.players) {
      const px = Math.floor(p.x) >> 5, pz = Math.floor(p.z) >> 5, py = Math.floor(p.y) >> 5
      for (let cz = pz - 2; cz <= pz + 2; cz++) for (let cx = px - 2; cx <= px + 2; cx++) for (let cy = Math.max(0, py - 2); cy <= Math.min(CY - 1, py + 2); cy++) {
        const k = chunkKey(cx, cy, cz)
        if (seen.has(k)) continue
        seen.add(k)
        const a = w.chunks.get(k)
        if (!a || isShared(a)) continue
        for (let i = 0; i < per; i++) { const j = (R() * 32768) | 0; if (LIVELY[a[j] >> 6]) this.tick(cx * CS + (j & 31), cy * CS + (j >> 10), cz * CS + ((j >> 5) & 31)) }
      }
    }
  }
  private tick(x: number, y: number, z: number) {
    const g = this.draft, s = g.get(x, y, z), d = defOf(s), v = variantOf(s), up = g.get(x, y + 1, z), lit = () => { const l = this.s.lightAt(x, y + (SOLID[s] ? 1 : 0), z); return Math.max((l >> 4) - (hourOf(this.s.env) > 19 || hourOf(this.s.env) < 5 ? 11 : 0), l & 15) }
    if (d.key === 'lava') { if (!v) this.blaze.spark(x, y, z); return }
    if (d.key === 'grass') { if (OPAQUE[up] || (FLUID[up] && !variantOf(up))) g.set(x, y, z, B.dirt); return }
    if (d.key === 'dirt') { if (up && (OPAQUE[up] || FLUID[up])) return; if (lit() >= 9) for (let i = 0; i < 4; i++) { const X = x + Math.floor(R() * 3) - 1, Z = z + Math.floor(R() * 3) - 1, Y = y + Math.floor(R() * 4) - 2; if ((X !== x || Z !== z) && g.get(X, Y, Z) === B.grass) { g.set(x, y, z, B.grass); return } } return }
    if (d.key === 'farmland') {
      let wet = this.s.env.weather === 'rain' && this.s.lightAt(x, y + 1, z) >> 4 > 14
      for (let k = -4; k <= 4 && !wet; k++) for (let i = -4; i <= 4 && !wet; i++) if (isWater(g.get(x + i, y, z + k)) || isWater(g.get(x + i, y + 1, z + k))) wet = true
      if (wet) { if (!v) g.set(x, y, z, stateOf(d.id, 1)) } else if (v) g.set(x, y, z, stateOf(d.id, 0)); else if (defOf(up).shape !== 'crop') g.set(x, y, z, B.dirt)
      return
    }
    if (d.key === 'reeds' || d.key === 'cactus') { if (up) return; let n = 1; while (g.get(x, y - n, z) >> 6 === s >> 6) n++; if (n < 3 && R() < 0.065) { if (d.key === 'cactus' && SIDES.some(([i, k]) => SOLID[g.get(x + i, y + 1, z + k)])) return; g.set(x, y + 1, z, s) } return }
    if (d.shape === 'crop') {
      if (d.key === 'berry_bush') { if (v < 7 && R() < 0.2) g.set(x, y, z, s + 1); return }
      if (lit() < 9) return
      const soil = variantOf(g.get(x, y - 1, z)) ? 1 / 4 : 1 / 9
      if (R() > soil) return
      if (v < 7) { g.set(x, y, z, s + 1); return }
      if (d.key === 'melon_stem' || d.key === 'pumpkin_stem') this.fruit(x, y, z, d.key === 'melon_stem' ? S('melon') : S('pumpkin', Math.floor(R() * 4)))
      return
    }
    if (d.key.endsWith('_sapling') && lit() >= 9 && R() < 1 / 9) this.tree(x, y, z)
  }
  private fruit(x: number, y: number, z: number, what: number) { for (const [i, k] of SIDES) if (this.draft.get(x + i, y, z + k) >> 6 === what >> 6) return; const [i, k] = SIDES[Math.floor(R() * 4)]; if (!this.draft.get(x + i, y, z + k) && SOIL.has(defOf(this.draft.get(x + i, y - 1, z + k)).key)) this.draft.set(x + i, y, z + k, what) }
  /** Turns a sapling into a tree if there is room above it. */
  private tree(x: number, y: number, z: number): boolean {
    const s = this.draft.get(x, y, z), kinds = TREE[defOf(s).key.replace('_sapling', '')]
    if (!kinds) return false
    for (let i = 1; i < 6; i++) { const q = this.draft.get(x, y + i, z); if (q && !isLeaf(q)) return false }
    let r = R() * kinds.reduce((a, k) => a + k[1], 0)
    const kind = kinds.find((k) => (r -= k[1]) < 0)![0]
    this.draft.set(x, y, z, 0)
    grow(new Planter(this.draft), { x, y, z, kind, seed: Math.floor(R() * 1e9) })
    return true
  }
  private meal(p: Player, x: number, y: number, z: number) {
    const g = this.draft, s = g.get(x, y, z), d = defOf(s), v = variantOf(s)
    if (!this.near(p, x, y, z)) return
    if (d.shape === 'crop' && v < 7) g.set(x, y, z, stateOf(d.id, Math.min(7, v + 2 + Math.floor(R() * 3))))
    else if (d.key.endsWith('_sapling')) { if (R() < 0.45) this.tree(x, y, z) }
    else if (d.key === 'grass') { const f = ['tuft', 'tuft', 'tuft', 'tall_grass', 'poppy', 'daisy', 'bluebell', 'tulip', 'fern']; for (let i = 0; i < 34; i++) { const X = x + Math.round((R() + R() - 1) * 4), Z = z + Math.round((R() + R() - 1) * 4); for (let Y = y + 2; Y >= y - 2; Y--) if (g.get(X, Y, Z) === B.grass && !g.get(X, Y + 1, Z)) { const k = f[Math.floor(R() * f.length)], q = byKey.get(k); if (!q) break; if (q.shape === 'tall') { if (!g.get(X, Y + 2, Z)) { g.set(X, Y + 1, Z, q.id << 6); g.set(X, Y + 2, Z, stateOf(q.id, 1)) } } else g.set(X, Y + 1, Z, q.id << 6); break } } }
    this.flush()
  }

  // ------------------------------------------------------------ chests and furnaces
  private near(p: Player, x: number, y: number, z: number, d = 9) { if (inYard(x)) { const q = this.s.rigs.real(x + 0.5, y, z + 0.5); x = q[0] - 0.5; y = q[1]; z = q[2] - 0.5 } return Math.hypot(p.x - x - 0.5, p.y + 1 - y, p.z - z - 0.5) < d * this.s.world.scale }
  /** Contents of a container, rolled the first time anyone looks. */
  private box(x: number, y: number, z: number): Meta | null {
    const w = this.s.world, s = w.get(x, y, z), d = defOf(s), k = posKey(x, y, z)
    if (!BOXES.has(d.key)) return null
    let m = this.s.meta.get(k)
    if (m?.items) return m
    if (d.key === 'grave') return null // only to look at
    const v = variantOf(s), loot = d.key === 'chest' ? v >> 2 : MILLS.has(d.key) ? 0 : d.key === 'barrel' ? v >> 2 : 0, furnace = d.key.startsWith('furnace')
    m = { ...m, items: loot && !furnace && d.key !== 'chest2' ? rollLoot(loot, w.def.seed, x, y, z) : new Array(furnace ? 3 : MILLS.has(d.key) ? 6 : 27).fill(null) }
    if (loot && !furnace) { this.quiet = true; this.draft.set(x, y, z, stateOf(d.id, v & 3)); this.flush(); this.quiet = false }
    this.s.worldMeta([[k, m]])
    return m
  }
  /** What a container holds, for machines. Nothing while somebody has it open. */
  stock(x: number, y: number, z: number): Slots | null { const s = this.s.world.get(x, y, z), key = defOf(s).key; if (!BOXES.has(key) || key === 'grave') return null; const o = this.main(x, y, z); if (this.locks.has(posKey(...o)) && this.s.players.has(this.locks.get(posKey(...o))!)) return null; return this.box(x, y, z)?.items ?? null }
  /** Has somebody got this open? */
  busy(x: number, y: number, z: number) { const k = posKey(x, y, z); return this.locks.has(k) && this.s.players.has(this.locks.get(k)!) }
  /** Hurts whoever is under a press. */
  squash(x: number, y: number, z: number, R: number, n: number) {
    for (const p of this.players) if (Math.hypot(p.x - x, p.z - z) < R && Math.abs(p.y + 0.5 - y) < 1.2) this.s.tell(p, { t: 'hurt', n, kind: 'press', from: [x, z] })
    for (const m of [...this.mobs.list.values()]) if (Math.hypot(m.x - x, m.z - z) < R && Math.abs(m.y + 0.4 - y) < 1.2) this.mobs.strike(m, n, { kind: 'press' })
  }
  private taps = new Map<number, number>()
  /** Rubber runs out of kapok logs, a little at a time. */
  private tap(p: Player, x: number, y: number, z: number) {
    const k = posKey(x, y, z), now = performance.now(); if (!this.near(p, x, y, z) || defOf(this.s.world.get(x, y, z)).key !== 'kapok_log') return
    if ((this.taps.get(k) ?? 0) > now) return this.s.tell(p, { t: 'note', text: 'This log has to rest for a while' })
    this.taps.set(k, now + 240e3); const d = Math.hypot(p.x - x - 0.5, p.z - z - 0.5) || 1; this.s.spill('rubber_item', 1 + (R() < 0.4 ? 1 : 0), x + 0.5 + ((p.x - x - 0.5) / d) * 0.75, y + 0.5, z + 0.5 + ((p.z - z - 0.5) / d) * 0.75, ((p.x - x - 0.5) / d) * 1.5, 1, ((p.z - z - 0.5) / d) * 1.5)
  }
  /** Puts back what a machine has changed in there. */
  restock(x: number, y: number, z: number, items: Slots) { const k = posKey(x, y, z), m = this.s.meta.get(k), q = { ...m, items }; this.s.worldMeta([[k, q]]); if (defOf(this.s.world.get(x, y, z)).key.startsWith('furnace') && !idle(q)) this.fires.add(k) }
  /** The half of a double chest that speaks for both. */
  private main(x: number, y: number, z: number): [number, number, number] { const w = this.s.world, t = chestTwin(w.get, x, y, z); return t && w.get(x, y, z) & 4 ? t : [x, y, z] }
  private open(p: Player, x: number, y: number, z: number) {
    if (!this.near(p, x, y, z)) return
    [x, y, z] = this.main(x, y, z)
    const k = posKey(x, y, z), who = this.locks.get(k), twin = chestTwin(this.s.world.get, x, y, z)
    if (who && who !== p.pid && this.s.players.has(who)) return this.s.tell(p, { t: 'busy', by: this.s.players.get(who)!.name })
    const m = this.box(x, y, z), other = twin && this.box(...twin)
    if (!m) return
    this.locks.set(k, p.pid)
    const key = defOf(this.s.world.get(x, y, z)).key
    if (MILLS.has(key)) { this.s.tell(p, { t: 'box', x, y, z, kind: 'mill', key, items: m.items, heat: m.heat ?? 0, cook: m.cook ?? 0 }); return }
    this.s.tell(p, { t: 'box', x, y, z, kind: other ? 'chest2' : defOf(this.s.world.get(x, y, z)).key.replace('_lit', '').replace('chest2', 'chest'), items: other ? [...m.items!, ...other.items!] : m.items, fire: m.fire ?? 0, heat: m.heat ?? 0, cook: m.cook ?? 0, who: m.text })
    this.s.all({ t: 'lid', x, y, z, on: true })
  }
  private put(p: Player, m: any, shut: boolean) {
    const [x, y, z] = [m.x | 0, m.y | 0, m.z | 0], k = posKey(x, y, z)
    if (this.locks.get(k) !== p.pid) return
    const key = defOf(this.s.world.get(x, y, z)).key
    if (Array.isArray(m.items) && MILLS.has(key)) this.s.worldMeta([[k, { ...this.s.meta.get(k), items: clean(m.items, 6), heat: +m.heat || 0, cook: +m.cook || 0 }]])
    else if (Array.isArray(m.items) && BOXES.has(key)) {
      const n = key.startsWith('furnace') ? 3 : key === 'grave' ? 41 : m.items.length > 27 ? 54 : 27, items = clean(m.items, n), q: Meta = { items }
      if (n === 41) {
        const had = this.s.meta.get(k)
        if (items.every((e) => !e)) { // nothing left to look after
          this.locks.delete(k); this.quiet = true; this.draft.set(x, y, z, 0); this.flush(); this.quiet = false; this.s.worldMeta([[k, null]])
          this.s.tell(p, { t: 'boxgone' }); this.s.all({ t: 'puff', x: x + 0.5, y, z: z + 0.5, k: 'grave' })
          return
        }
        if (had) { q.text = had.text; q.at = had.at }
      }
      if (n === 3) { q.fire = +m.fire || 0; q.heat = +m.heat || 0; q.cook = +m.cook || 0; if (!idle(q)) this.fires.add(k); this.glow(x, y, z, burning(q)) }
      const twin = n === 54 && chestTwin(this.s.world.get, x, y, z)
      if (twin) this.s.worldMeta([[k, { items: items.slice(0, 27) }], [posKey(...twin), { items: items.slice(27) }]])
      else this.s.worldMeta([[k, n === 54 ? { items: items.slice(0, 27) } : q]])
    }
    if (shut) { this.locks.delete(k); if (!MILLS.has(key)) this.s.all({ t: 'lid', x, y, z, on: false }) }
  }
  private glow(x: number, y: number, z: number, on: boolean) { const s = this.s.world.get(x, y, z), key = defOf(s).key, want = on ? 'furnace_lit' : 'furnace'; if (key.startsWith('furnace') && key !== want) { this.quiet = true; this.draft.set(x, y, z, S(want, variantOf(s))); this.flush(); this.quiet = false } }
  private furnaces(dt: number) {
    if ((this.furnaceT += dt) < 1) return
    const d = this.furnaceT; this.furnaceT = 0
    for (const k of [...this.fires]) {
      if (this.locks.has(k) && this.s.players.has(this.locks.get(k)!)) continue // whoever has it open runs it
      const m = this.s.meta.get(k), [x, y, z] = keyPos(k)
      if (!m?.items || !defOf(this.s.world.get(x, y, z)).key.startsWith('furnace')) { if (this.s.world.has(x, z)) this.fires.delete(k); continue }
      const was = burning(m), moved = smelt(m, d)
      if (moved) this.s.worldMeta([[k, m]])
      if (was !== burning(m)) this.glow(x, y, z, burning(m))
      if (idle(m)) this.fires.delete(k)
    }
  }
  private spillBox(p: Player, x: number, y: number, z: number) {
    if (!this.near(p, x, y, z) || defOf(this.s.world.get(x, y, z)).key === 'grave') return
    const m = this.box(x, y, z), k = posKey(x, y, z), lock = posKey(...this.main(x, y, z)), who = this.locks.get(lock)
    if (!m) return
    if (who && who !== p.pid) { const q = this.s.players.get(who); if (q) this.s.tell(q, { t: 'boxgone' }) }
    this.locks.delete(lock); this.fires.delete(k)
    for (const e of m.items ?? []) if (e) this.s.spill(e[0], e[1], x + 0.5, y + 0.4, z + 0.5, (R() - 0.5) * 4, 2 + R() * 2, (R() - 0.5) * 4, 0, e[2])
    this.s.worldMeta([[k, null]])
  }
  /** Puts up a gravestone holding what someone carried, as near as there is room to where they fell. */
  private bury(p: Player, m: any) {
    const items = clean(Array.isArray(m.items) ? m.items : [], 41), w = this.s.world, X = Math.floor(+m.x), Z = Math.floor(+m.z), Y = Math.max(1, Math.min(WY - 2, Math.floor(+m.y + 0.2)))
    if (items.every((e) => !e) || ![X, Y, Z].every(Number.isFinite)) return
    const free = (x: number, y: number, z: number) => { const s = w.get(x, y, z); return soft(s) && FLUID[s] !== 2 }
    let at: [number, number, number] | null = null
    for (let r = 0; r < 5 && !at; r++) for (let i = -r; i <= r && !at; i++) for (let k = -r; k <= r && !at; k++) {
      const x = X + i, z = Z + k
      if (Math.max(Math.abs(i), Math.abs(k)) !== r || !w.inside(x, Y, z) || !w.has(x, z)) continue
      let y = Y
      if (free(x, y, z)) while (y > 1 && free(x, y - 1, z)) y--; else while (y < WY - 2 && y < Y + 40 && !free(x, y, z)) y++
      if (free(x, y, z)) at = [x, y, z]
    }
    if (!at) { for (const e of items) if (e) this.s.spill(e[0], e[1], +m.x, +m.y + 0.8, +m.z, (R() - 0.5) * 5, 2 + R() * 3, (R() - 0.5) * 5, 0, e[2]); return }
    for (const [a, b, c] of breakCells(w, ...at)) this.draft.set(a, b, c, 0)
    this.draft.set(...at, S('grave', (facing(+m.yaw || 0) + 2) & 3)); this.flush()
    this.s.worldMeta([[posKey(...at), { items, text: p.name, at: Date.now() }]])
    this.s.tell(p, { t: 'grave', x: at[0], y: at[1], z: at[2] }); this.s.touchSave()
  }
  private door(x: number, y: number, z: number, open: boolean) {
    const w = this.s.world, s = w.get(x, y, z), d = defOf(s)
    if ((d.shape !== 'door1' && d.shape !== 'door') || !!(s & 4) === open) return
    this.quiet = true
    for (const c of leafCells(w, x, y, z)) { const q = w.get(...c); this.draft.set(...c, open ? q | 4 : q & ~4) }
    this.flush(); this.quiet = false
    this.s.all({ t: 'creak', x: x + 0.5, y: y + 1, z: z + 0.5, open })
  }

  // ------------------------------------------------------------ things that fly
  private fire(k: string, x: number, y: number, z: number, vx: number, vy: number, vz: number, n: number, by: Player | null, m: Mob | null, keep = false) {
    if (!GRAV[k] || ![x, y, z, vx, vy, vz].every(Number.isFinite) || this.shots.size > 120) return
    const id = this.shotId++
    this.shots.set(id, { id, k, x, y, z, vx, vy, vz, n, by, m, keep, t: 0 })
    this.s.all({ t: 'shot', id, k, x, y, z, vx, vy, vz, pid: by?.pid ?? 0 })
    if (k === 'arrow' && by) this.mobs.noise(x, y, z, 9)
  }
  private fly(dt: number) {
    const w = this.s.world
    for (const s of [...this.shots.values()]) {
      s.t += dt
      const wet = FLUID[w.get(Math.floor(s.x), Math.floor(s.y), Math.floor(s.z))], drag = Math.pow(wet ? 0.55 : 0.99, dt * 20)
      s.vy -= GRAV[s.k] * w.scale * dt; s.vx *= drag; s.vy *= drag; s.vz *= drag
      const l = Math.hypot(s.vx, s.vy, s.vz) * dt, d = [s.vx * dt / l, s.vy * dt / l, s.vz * dt / l]
      if (s.t > 30 || s.y < -10 || !w.has(Math.floor(s.x), Math.floor(s.z)) || !(l > 0)) { this.shots.delete(s.id); this.s.all({ t: 'land', id: s.id }); continue }
      const h = raycast(w, s.x, s.y, s.z, d[0], d[1], d[2], l, (q) => !SOLID[q])
      let best = h ? h.dist : l, who: Player | Mob | null = null
      const test = (o: { x: number; y: number; z: number }, r: number, tall: number) => { // slab test against an upright box
        let a = 0, b = best
        for (const [p, v, lo, hi] of [[s.x, d[0], o.x - r, o.x + r], [s.y, d[1], o.y - 0.1, o.y + tall + 0.1], [s.z, d[2], o.z - r, o.z + r]]) { if (Math.abs(v) < 1e-6) { if (p < lo || p > hi) return false; continue } let t0 = (lo - p) / v, t1 = (hi - p) / v; if (t0 > t1) [t0, t1] = [t1, t0]; a = Math.max(a, t0); b = Math.min(b, t1); if (a > b) return false }
        best = a; return true
      }
      for (const m of this.mobs.list.values()) if (m !== s.m && m.def.gait !== 'none' && Math.abs(m.x - s.x) < l + 2 * w.scale && Math.abs(m.z - s.z) < l + 2 * w.scale && test(m, m.w / 2 + 0.15, m.h)) who = m
      for (const p of this.players) if ((p !== s.by || s.t > 0.4) && !(p.flags & (F.hidden | F.dead | F.editor)) && test(p, 0.42 * w.scale, 1.8 * w.scale)) who = p
      s.x += d[0] * best; s.y += d[1] * best; s.z += d[2] * best
      if (who || h) { this.shots.delete(s.id); this.hit(s, who, !!h && !who, h?.dir ?? 0) }
    }
  }
  private hit(s: Shot, who: Player | Mob | null, wall: boolean, dir: number) {
    const v = Math.hypot(s.vx, s.vz) || 1, kx = s.vx / v, kz = s.vz / v, mob = who && 'def' in who ? who : null, p = who && !mob ? (who as Player) : null
    this.s.all({ t: 'land', id: s.id, x: s.x, y: s.y, z: s.z, on: who ? (mob ? 'mob' : 'player') : wall ? 'block' : '', dir })
    const by = s.by ? { p: s.by } : s.m ? { m: s.m } : null, name = s.by?.name ?? (s.m ? `a ${s.m.def.name}` : ''), kb = s.k === 'arrow' ? 0.6 : 0.35
    if (s.k === 'charge') { this.explode(s.x, s.y, s.z, 3.4, name, true, true); return }
    if (s.k === 'blink_shard') { if (s.by) this.s.tell(s.by, { t: 'blink', x: s.x - kx * 0.4, y: s.y + 0.1, z: s.z - kz * 0.4 }); return }
    if (s.k === 'egg' && R() < 0.125) this.mobs.add('chicken', s.x, s.y + 0.1, s.z, { baby: 1200 })
    if (s.k === 'ember' && wall) {
      if (s.m) this.s.all({ t: 'puff', x: s.x, y: s.y, z: s.z, k: 'ember' })
      const l = Math.hypot(s.vx, s.vy, s.vz) || 1
      if (this.rules.grief !== false && this.rules.fire !== false && this.blaze.light(Math.floor(s.x - (s.vx / l) * 0.2), Math.floor(s.y - (s.vy / l) * 0.2), Math.floor(s.z - (s.vz / l) * 0.2))) this.flush()
    }
    const n = s.k === 'arrow' ? s.n : s.k === 'ember' ? s.n : 0
    if (mob) { if (n) this.mobs.strike(mob, n, { by, kx, kz, kb, kind: s.k, fire: s.k === 'ember' ? 4 : 0 }); else if (by) { this.mobs.noise(s.x, s.y, s.z, 5); this.mobs.strike(mob, 0.01, { by, kx, kz, kb, kind: s.k }) } }
    else if (p && (!s.by || this.pvp)) this.s.tell(p, { t: 'hurt', n: n || 0.01, kind: s.k === 'ember' ? 'ember' : 'arrow', by: name, kx, kz, kb, from: [s.x - s.vx, s.z - s.vz], ...(s.k === 'ember' ? { fire: 4 } : {}) })
    else if (s.k === 'arrow' && s.keep && wall) this.s.spill('arrow', 1, s.x - kx * 0.15, s.y, s.z - kz * 0.15)
  }
  get pvp() { return this.rules.pvp ?? this.rules.mode === 'survival' }
  /** Rain that reaches this place. Deserts have none. */
  private rained(x: number, y: number, z: number) {
    if (this.s.env.weather === 'clear' || this.s.lightAt(x, y, z) >> 4 < 15) return false
    return this.s.world.def.type !== 'standard' || !DRY.has(biomes[this.s.biomeAt(x, z)]?.key ?? '')
  }
  /** Rays outwards from the middle, each losing strength to what it passes through. */
  explode(x: number, y: number, z: number, power: number, by: string, grief: boolean, all = false) {
    const w = this.s.world, gone = new Map<number, [number, number, number, number]>()
    if (grief && !FLUID[w.get(Math.floor(x), Math.floor(y), Math.floor(z))]) for (let a = 0; a < 12; a++) for (let b = 0; b < 12; b++) for (let c = 0; c < 12; c++) {
      if (a && a < 11 && b && b < 11 && c && c < 11) continue
      let dx = a / 5.5 - 1, dy = b / 5.5 - 1, dz = c / 5.5 - 1, f = power * (0.7 + R() * 0.6)
      const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l
      for (let X = x, Y = y, Z = z; f > 0; f -= 0.225, X += dx * 0.3, Y += dy * 0.3, Z += dz * 0.3) {
        const i = Math.floor(X), j = Math.floor(Y), k = Math.floor(Z), s = w.get(i, j, k)
        if (!s || !w.inside(i, j, k)) continue
        const h = defOf(s).key === 'grave' && this.s.meta.get(posKey(i, j, k))?.items ? -1 : mineOf(defOf(s)).hard, res = FLUID[s] ? 100 : h < 0 ? 1e9 : h >= 50 ? 1200 : h >= 1.5 ? 6 : h
        f -= (res + 0.3) * 0.3
        if (f > 0 && FLUID[s] === 0) gone.set(posKey(i, j, k), [i, j, k, s])
      }
    }
    this.s.all({ t: 'boom', x, y, z, p: power })
    const cover = (o: { x: number; y: number; z: number }, h: number) => { let n = 0; for (const q of [0.1, 0.5, 0.95]) { const d = Math.hypot(o.x - x, o.y + h * q - y, o.z - z); if (!raycast(w, x, y, z, (o.x - x) / d, (o.y + h * q - y) / d, (o.z - z) / d, d, (s) => !SOLID[s])) n++ } return n / 3 }
    const dmg = (d: number, c: number) => { const i = Math.max(0, 1 - d / (power * 2)) * c; return Math.floor(((i * i + i) / 2) * 7 * power * 2 + (i > 0 ? 1 : 0)) }
    for (const p of this.players) { const d = Math.hypot(p.x - x, p.y + 0.9 - y, p.z - z); if (d < power * 2) { const n = dmg(d, cover(p, 1.8)), h = Math.hypot(p.x - x, p.z - z) || 1; if (n) this.s.tell(p, { t: 'hurt', n, kind: 'blast', by: by || undefined, kx: (p.x - x) / h, kz: (p.z - z) / h, kb: 1 + (1 - d / (power * 2)), from: [x, z] }) } }
    for (const m of [...this.mobs.list.values()]) { const d = Math.hypot(m.x - x, m.y + m.h / 2 - y, m.z - z); if (d < power * 2) { const n = dmg(d, cover(m, m.h)), h = Math.hypot(m.x - x, m.z - z) || 1; m.hurtT = 0; if (n) this.mobs.strike(m, n, { kx: (m.x - x) / h, kz: (m.z - z) / h, kb: 1.3, kind: 'blast' }) } }
    this.mobs.noise(x, y, z, 32, true)
    let n = 0
    for (const [i, j, k, s] of gone.values()) { if (defOf(s).key === 'tnt') { this.prime(i, j, k, 0.5 + R(), by); continue } this.draft.set(i, j, k, 0); if (defOf(s).key === 'flag') { const id = this.s.meta.get(posKey(i, j, k))?.flag; if (id && n++ < 90) this.s.spill(id, 1, i + 0.5, j + 0.4, k + 0.5) } if (BOXES.has(defOf(s).key)) { const m = this.box(i, j, k); for (const e of m?.items ?? []) if (e) this.s.spill(e[0], e[1], i + 0.5, j + 0.4, k + 0.5, 0, 2, 0, 0, e[2]); this.s.worldMeta([[posKey(i, j, k), null]]) } if ((all || R() < 1 / power) && n++ < 90) for (const [id, c] of dropsOf(s, { kind: mineOf(defOf(s)).tool, tier: 'diamond' })) this.s.spill(id, c, i + 0.5, j + 0.4, k + 0.5, (R() - 0.5) * 3, 2, (R() - 0.5) * 3) }
    this.flush()
  }

  // ------------------------------------------------------------ TNT
  private lit = new Map<number, { x: number; y: number; z: number; vy: number; t: number; by: string }>()
  private litId = 1
  /** Sets a block of TNT going. It drops like sand while it burns down. */
  prime(x: number, y: number, z: number, fuse: number, by: string) {
    if (defOf(this.draft.get(x, y, z)).key !== 'tnt' || this.lit.size > 400) return
    this.draft.set(x, y, z, 0)
    const id = this.litId++
    this.lit.set(id, { x: x + 0.5, y, z: z + 0.5, vy: 2.4, t: fuse, by })
    this.s.all({ t: 'prime', id, x: x + 0.5, y, z: z + 0.5, fuse })
  }
  private burn(dt: number) {
    let n = 0
    for (const [id, q] of this.lit) {
      const w = this.s.world, S = w.scale
      if (!w.has(Math.floor(q.x), Math.floor(q.z))) { this.lit.delete(id); continue }
      fallBody(w, q, dt)
      if ((q.t -= dt) > 0 || n > 3) continue // a few at a time, so that a big stack does not stop the world
      n++; this.lit.delete(id)
      this.explode(q.x, q.y + 0.5, q.z, 4 * S, q.by, this.rules.grief !== false, true)
    }
  }

  // ------------------------------------------------------------ sponges
  /** Drinks up the water around it. */
  private soak(x: number, y: number, z: number) {
    const seen = new Set<number>([posKey(x, y, z)]), list: [number, number, number, number][] = [[x, y, z, 0]]
    let n = 0
    for (let i = 0; i < list.length && n < 260; i++) {
      const [a, b, c, d] = list[i]
      if (d >= 7) continue
      for (const [i2, j, k] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
        const X = a + i2, Y = b + j, Z = c + k, key = posKey(X, Y, Z), s = this.draft.get(X, Y, Z)
        if (seen.has(key) || !isWater(s)) continue
        seen.add(key); this.draft.set(X, Y, Z, 0); n++; list.push([X, Y, Z, d + 1])
      }
    }
    if (n) this.s.all({ t: 'hiss', x: x + 0.5, y: y + 1, z: z + 0.5 })
  }

  // ------------------------------------------------------------ what players ask for
  request(p: Player, m: any, rank: number) {
    const [x, y, z] = [+m.x, +m.y, +m.z]
    switch (m.t) {
      case 'open': return this.open(p, x | 0, y | 0, z | 0)
      case 'box': return this.put(p, m, false)
      case 'shut': return this.put(p, m, true)
      case 'grave': if (this.rules.graves !== false && this.near(p, x, y, z, 16)) this.bury(p, m); return
      case 'tap': return this.tap(p, x | 0, y | 0, z | 0)
      case 'spillbox': return this.spillBox(p, x | 0, y | 0, z | 0)
      case 'hit': {
        const n = Math.max(0, Math.min(40, +m.n || 0)), kx = +m.kx || 0, kz = +m.kz || 0, kb = Math.min(3, +m.kb || 0)
        if (m.mob) { const q = this.mobs.list.get(m.mob | 0); if (q && Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) < 9 * this.s.world.scale) this.mobs.strike(q, n, { by: { p }, kx, kz, kb }); return }
        const q = this.s.players.get(m.pid | 0)
        if (!q || q === p || !this.pvp || Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) > 8 * this.s.world.scale) return
        return this.s.tell(q, { t: 'hurt', n, kind: 'sword', by: p.name, kx, kz, kb, from: [p.x, p.z] })
      }
      case 'touch': return this.mobs.touch(p, m.id | 0, String(m.item ?? ''))
      case 'row': return this.mobs.row(p, m.id | 0, x, y, z, +m.yaw || 0, +m.fell || 0)
      case 'off': return this.mobs.off(p)
      case 'deal': return this.mobs.deal(p, m.id | 0, m.i | 0, Math.max(1, Math.min(64, m.n | 0)))
      case 'bye': return this.mobs.bye(p)
      case 'shoot': { if (Math.hypot(+m.vx, +m.vy, +m.vz) > 90 * this.s.world.scale || !this.near(p, x, y, z, 6)) return; return this.fire(String(m.k), x, y, z, +m.vx, +m.vy, +m.vz, Math.min(12, +m.n || 0), p, null, !!m.keep) }
      case 'spawn': { const k = String(m.k); if (!MOB.has(k) || !this.near(p, x, y, z, 12) || (k !== 'raft' && rank < 1)) return; const q = this.mobs.add(k, x, y, z, { kept: true, yaw: +m.yaw || 0, ...(k === 'raft' ? { v: Math.max(0, Math.min(WOODS.length - 1, Math.floor(+m.v) || 0)) } : {}) }); if (!q) { this.s.tell(p, { t: 'chat', kind: 'info', from: '', text: 'There are too many creatures around already', own: true }); if (k === 'raft') this.s.spill(raftItem(Math.floor(+m.v) || 0), 1, x, y, z) } this.s.touchSave(); return }
      case 'fuse': { const q = [x | 0, y | 0, z | 0] as const; if (rank < 1 || !this.near(p, ...q)) return; this.prime(...q, 4, p.name); this.flush(); return }
      case 'meal': return this.meal(p, x | 0, y | 0, z | 0)
      case 'sleep': {
        if (!m.on) { this.sleepers.delete(p.pid); return }
        this.sleepers.set(p.pid, this.t)
        const l = this.players.filter((q) => q.flags & F.survival || this.sleepers.has(q.pid)), n = l.filter((q) => !this.sleepers.has(q.pid)).length
        if (this.players.length > 1) this.s.all({ t: 'chat', kind: 'info', from: '', text: `${p.name} is asleep${n ? `. ${n} more ${n > 1 ? 'have' : 'has'} to sleep before morning comes` : ''}` })
        return
      }
      case 'died': return this.s.all({ t: 'chat', kind: 'info', from: '', text: String(m.text ?? '').slice(0, 120) })
      case 'ouch': return this.s.all({ t: 'ouch', pid: p.pid }, p.pid)
      case 'dug': this.mobs.noise(x, y, z, 8); return
      case 'bob': return this.s.all({ t: 'bob', pid: p.pid, x: m.x, y: m.y, z: m.z }, p.pid)
      case 'way': { const to = (Array.isArray(m.to) ? m.to.slice(0, 40) : [m.to]).map((n: unknown) => String(n).toLowerCase()); if (!m.way || ![m.way.x, m.way.y, m.way.z].every((v) => Number.isFinite(+v)) || !/^#[0-9a-f]{6}$/i.test(m.way.color)) return; for (const q of this.players) if (q.pid !== p.pid && (to.includes('*') || to.includes(q.name.toLowerCase()))) this.s.tell(q, { t: 'way', from: p.name, way: { name: String(m.way.name).slice(0, 30), x: +m.way.x, y: +m.way.y, z: +m.way.z, color: String(m.way.color).slice(0, 9) } }); return }
      case 'mode': for (const q of this.players) if ((m.who === '*' || q.name.toLowerCase() === String(m.who).toLowerCase()) && rank >= 2 && ['survival', 'creative'].includes(m.mode)) { this.s.tell(q, { t: 'mode', mode: m.mode }); this.s.tell(p, { t: 'chat', kind: 'info', from: '', text: `${q.name} is now in ${m.mode} mode`, own: true }) } return
      case 'douse': if (rank >= 1) { const n = this.blaze.douse(); this.s.tell(p, { t: 'chat', kind: 'info', from: '', text: n ? `Put out ${n} ${n === 1 ? 'fire' : 'fires'}` : 'Nothing is burning', own: true }) } return
      case 'clearmobs': if (rank >= 2) { let n = 0; for (const q of [...this.mobs.list.values()]) if (m.what === 'all' || q.def.mood === 'hostile') { this.mobs.list.delete(q.id); n++ } this.s.tell(p, { t: 'chat', kind: 'info', from: '', text: `Removed ${n} creatures`, own: true }) } return
    }
  }

  // ------------------------------------------------------------ time passes
  step(dt: number) {
    this.t += dt
    if (this.soon.length) { const now = this.soon.filter((q) => q.t <= this.t); if (now.length) { this.soon = this.soon.filter((q) => q.t > this.t); for (const q of now) q.f() } }
    if (this.rules.flow !== false) this.fluids.step(dt)
    this.random(dt); this.leaves(dt); this.blaze.step(dt)
    this.flush()
    this.drop(dt); this.furnaces(dt); this.fly(dt); this.burn(dt)
    this.meet(dt); this.mobs.step(dt)
    if (this.mobs.list.size || this.hadMobs) { this.hadMobs = this.mobs.list.size > 0; for (const p of this.players) { const d = this.mobs.pack(p); if (p.pid === this.s.pid) this.s.local(d); else this.s.raw(p, d) } }
    this.night(); this.sky(dt)
    if (this.popped) { this.popped = false; this.s.touchSave() }
  }
  private hadMobs = false
  /** Morning comes at once when everybody in survival sleeps. Nobody waits for builders, but where there are only builders, half of them must sleep. */
  private night() {
    if (!this.sleepers.size) return
    const l = this.players.filter((p) => !(p.flags & F.dead)), hardy = l.filter((p) => p.flags & F.survival), beds = this.sleepers
    if (hardy.some((p) => !beds.has(p.pid)) || (!hardy.length && beds.size * 2 < l.length) || [...beds.values()].some((t) => this.t - t < 2.2)) return
    this.sleepers.clear()
    this.s.env.off += (((6.6 - hourOf(this.s.env)) % 24) + 24) % 24
    if (this.rules.weather == null) { this.s.env.weather = 'clear'; this.wx = 900 + R() * 1200 }
    this.s.all({ t: 'env', env: this.s.env }); this.s.all({ t: 'morning' })
  }
  private sky(dt: number) {
    if (this.rules.weather || (this.s.world.def.type !== 'standard' && this.rules.weather !== null)) return
    if (!this.wx) this.wx = 500 + R() * 1500
    if ((this.wx -= dt) > 0) return
    const rain = this.s.env.weather === 'clear'
    this.s.env.weather = rain ? 'rain' : 'clear'; this.wx = rain ? 260 + R() * 480 : 700 + R() * 1800
    this.s.all({ t: 'env', env: this.s.env })
  }
}
