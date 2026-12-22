import { B, defOf, S } from '../../content/blocks'
import { BUILDINGS, HOUSE_A, HOUSE_B, lampPost, ONCE, STYLES, well, type Style } from './buildings'
import { hash, hash01, Rng } from './noise'
import { Op, Record3, Site } from './site'
import type { Pad, Terrain } from './terrain'

export interface Spawn { kind: string; x: number; y: number; z: number }
export interface Structure { key: string; x: number; y: number; z: number; rec: Record3; pads: Pad[]; clear: Pad[]; spawns: Spawn[] }
export const STRUCTURES: [string, string][] = [['villages', 'Villages'], ['ruins', 'Ruins'], ['towers', 'Watchtowers'], ['temples', 'Temples'], ['mineshafts', 'Mineshafts'], ['dungeons', 'Dungeons'], ['shipwrecks', 'Shipwrecks'], ['camps', 'Camps']]
/** Loot tables, by the number stored in a chest. */
export const LOOT = ['', 'village', 'smithy', 'temple', 'dungeon', 'mine', 'ship', 'camp', 'tower', 'ruin'] as const
const [, , , TEMPLE, DUNGEON, MINE, SHIP, CAMP, TOWER, RUIN] = LOOT.map((_, i) => i)
/** Creature that a cage makes, by its variant. */
export const CAGED = ['rotter', 'rattler', 'skitter'] as const

const GRIDS: [string, number, number, number][] = [ // key, spacing, chance, furthest reach
  ['villages', 352, 0.8, 90], ['ruins', 176, 0.62, 14], ['towers', 320, 0.6, 10], ['temples', 384, 0.7, 20], ['mineshafts', 288, 0.62, 80], ['dungeons', 72, 0.6, 8], ['shipwrecks', 224, 0.8, 16], ['camps', 208, 0.62, 12],
]
const STYLE_OF: Record<string, string> = { plains: 'oak', flower_fields: 'birch', oak_forest: 'oak', birch_forest: 'birch', maple_forest: 'birch', meadow: 'oak', cherry_grove: 'cherry', lavender: 'cherry', moor: 'pine', pine_forest: 'pine', snowy_plains: 'pine', snowy_pines: 'pine', savanna: 'acacia', scrubland: 'acacia', desert: 'sand', oasis: 'sand', badlands: 'sand', wooded_mesa: 'acacia' }

export class Structures {
  private cache = new Map<string, Structure | null>()
  constructor(private t: Terrain) {}
  /** Everything that may reach into an area. */
  around(x0: number, z0: number, x1: number, z1: number): Structure[] {
    const out: Structure[] = []
    for (const [key, sp, chance, reach] of GRIDS) {
      if (this.t.o.structures[key] === false) continue
      for (let gx = Math.floor((x0 - reach) / sp); gx <= Math.floor((x1 + reach) / sp); gx++) for (let gz = Math.floor((z0 - reach) / sp); gz <= Math.floor((z1 + reach) / sp); gz++) {
        const s = this.get(key, gx, gz, sp, chance, reach)
        if (s && s.rec.x1 + 8 >= x0 && s.rec.x0 - 8 <= x1 && s.rec.z1 + 8 >= z0 && s.rec.z0 - 8 <= z1) out.push(s)
      }
    }
    return out
  }
  /** Nearest structures of a kind, for maps and tests. */
  list(key: string, x: number, z: number, rings = 3): Structure[] {
    const g = GRIDS.find((q) => q[0] === key)!, out: Structure[] = [], cx = Math.floor(x / g[1]), cz = Math.floor(z / g[1])
    for (let i = -rings; i <= rings; i++) for (let j = -rings; j <= rings; j++) { const s = this.get(key, cx + i, cz + j, g[1], g[2], g[3]); if (s) out.push(s) }
    return out.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))
  }
  private get(key: string, gx: number, gz: number, sp: number, chance: number, reach: number): Structure | null {
    const id = `${key},${gx},${gz}`
    let s = this.cache.get(id)
    if (s !== undefined) return s
    const n = GRIDS.findIndex((g) => g[0] === key), r = new Rng(hash(gx, gz, (this.t.def.seed | 0) + n * 101 + 7))
    s = null
    if (r.chance(chance)) {
      const m = Math.min(reach, sp * 0.3), x = Math.floor(gx * sp + m + r.next() * (sp - 2 * m)), z = Math.floor(gz * sp + m + r.next() * (sp - 2 * m))
      const b = this.t.def.size / 2
      if (!b || (Math.abs(x) < b - 12 && Math.abs(z) < b - 12)) s = this.plan(key, x, z, r)
    }
    if (this.cache.size > 900) { let k = 0; for (const q of this.cache.keys()) { this.cache.delete(q); if (++k > 300) break } }
    this.cache.set(id, s)
    return s
  }
  private plan(key: string, x: number, z: number, r: Rng): Structure | null {
    const t = this.t, y = Math.round(t.height(x, z)), biome = t.biomeAt(x, z).key
    const s: Structure = { key, x, y, z, rec: new Record3(), pads: [], clear: [], spawns: [] }
    const slope = (R: number) => { let lo = 999, hi = -999; for (const [dx, dz] of [[-R, -R], [R, -R], [-R, R], [R, R], [0, 0], [R, 0], [-R, 0], [0, R], [0, -R]]) { const h = t.height(x + dx, z + dz); lo = Math.min(lo, h); hi = Math.max(hi, h) } return [lo, hi] }
    const pad = (x0: number, z0: number, x1: number, z1: number, Y: number, ease = 6) => { const p = { x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1), y: Y, ease }; s.pads.push(p); s.clear.push(p) }
    const dry = (m = 1) => y > t.sea + m
    switch (key) {
      case 'villages': return STYLE_OF[biome] && dry() && this.village(s, r, STYLES[STYLE_OF[biome]], biome) ? s : null
      case 'ruins': { const [lo, hi] = slope(6); if (hi - lo > 7 || y < t.sea - 14) return null; const Y = Math.round((lo + hi) / 2); if (dry(-1)) pad(x - 6, z - 6, x + 6, z + 6, Y); this.ruin(new Site(s.rec, x, dry(-1) ? Y : Math.floor(lo), z, r.int(4)), r, biome); return s }
      case 'towers': { const [lo, hi] = slope(4); if (hi - lo > 8 || !dry() || biome === 'jungle') return null; pad(x - 4, z - 4, x + 4, z + 4, y); this.tower(new Site(s.rec, x, y, z, r.int(4)), r, s); return s }
      case 'temples': {
        const [lo, hi] = slope(10)
        if (!dry(0) || hi - lo > 16) return null
        const st = new Site(s.rec, x, y, z, r.int(4))
        if (biome === 'desert' || biome === 'badlands') { pad(x - 11, z - 11, x + 11, z + 11, y, 8); this.pyramid(st, r) }
        else if (biome === 'jungle' || biome === 'swamp') { pad(x - 7, z - 8, x + 7, z + 8, y); this.jungleTemple(st, r) }
        else if (['cherry_grove', 'lavender', 'maple_forest', 'meadow', 'redwoods', 'snowy_plains', 'moor'].includes(biome)) { pad(x - 7, z - 7, x + 7, z + 7, y); this.shrine(st, r) }
        else return null
        return s
      }
      case 'camps': { const [lo, hi] = slope(6); if (hi - lo > 6 || !dry() || t.biomeAt(x, z).key.includes('river')) return null; pad(x - 6, z - 6, x + 6, z + 6, y, 5); this.camp(new Site(s.rec, x, y, z, r.int(4)), r, s); return s }
      case 'shipwrecks': { if (y > t.sea + 2 || y < t.sea - 45 || (!biome.includes('ocean') && !biome.includes('beach'))) return null; this.ship(new Site(s.rec, x, y - 1, z, r.int(4)), r); return s }
      case 'dungeons': { const Y = r.range(18, Math.min(110, y - 18)); s.y = Y; this.dungeon(new Site(s.rec, x, Y, z), r); return s }
      case 'mineshafts': { if (y < t.sea - 4) return null; const Y = r.range(40, Math.min(108, y - 24)); s.y = Y; this.mine(s, x, Y, z, r); return s }
    }
    return null
  }

  // ---------------------------------------------------------------- villages
  private village(s: Structure, r: Rng, st: Style, biome: string): boolean {
    const t = this.t, { x, z } = s, used: Pad[] = [], h = (a: number, b: number) => Math.round(t.height(a, b))
    let lo = 999, hi = -999
    for (let i = 0; i < 16; i++) { const a = i / 16 * 6.28, q = h(x + Math.cos(a) * 30, z + Math.sin(a) * 30); lo = Math.min(lo, q); hi = Math.max(hi, q) }
    if (hi - lo > 20 || lo < t.sea - 6) return false
    const Y = h(x, z)
    s.pads.push({ x0: x - 4, z0: z - 4, x1: x + 4, z1: z + 4, y: Y, ease: 8 }); used.push(s.pads[0])
    well(new Site(s.rec, x, Y, z), st)
    s.spawns.push({ kind: 'golem', x: x + 2, y: Y, z: z + 2 })
    // roads: a crossing with a few side lanes
    const roads: [number, number, number, number][] = [], long = r.range(30, 46)
    const lane = (a: number, b: number, dx: number, dz: number, n: number) => roads.push([a, b, a + dx * n, b + dz * n])
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { if (roads.length > 1 && r.chance(0.2)) continue; const n = long + r.range(-8, 8); lane(x + dx * 3, z + dz * 3, dx, dz, n); if (r.chance(0.55)) { const k = r.range(14, 24), side = r.chance(0.5) ? 1 : -1; lane(x + dx * k, z + dz * k, dz * side, dx * side, r.range(14, 26)) } }
    const hits = (p: Pad, m = 1) => used.some((q) => p.x0 - m <= q.x1 && p.x1 + m >= q.x0 && p.z0 - m <= q.z1 && p.z1 + m >= q.z0)
    const roadPads = roads.map(([a, b, c, d]) => ({ x0: Math.min(a, c) - 1, z0: Math.min(b, d) - 1, x1: Math.max(a, c) + 1, z1: Math.max(b, d) + 1, y: 0, ease: 0 }))
    used.push(...roadPads)
    const once = new Set<unknown>(), total = BUILDINGS.reduce((n, q) => n + q[3], 0)
    let homes = 0, count = 0
    const build = (cx: number, cz: number, rot: number, first = false) => { // cx, cz: middle of the front edge
      let pick = BUILDINGS[0]
      for (let k = 0; k < 8; k++) { let v = r.next() * total; pick = BUILDINGS.find((q) => (v -= q[3]) < 0) ?? BUILDINGS[0]; if (first || (count > 5 && homes < 3)) { const want = r.chance(0.5) ? HOUSE_A : HOUSE_B; pick = BUILDINGS.find((q) => q[0] === want)! } if (!once.has(pick[0])) break }
      const [draw, w, d] = pick, off = Math.floor(w / 2), corner = new Site(s.rec, cx, 0, cz, rot), [ax, az] = corner.world(-off, 0), [bx, bz] = corner.world(w - 1 - off, d - 1), [mx, mz] = corner.world(0, d / 2)
      const p: Pad = { x0: Math.min(ax, bx), z0: Math.min(az, bz), x1: Math.max(ax, bx), z1: Math.max(az, bz), y: 0, ease: 5 }
      if (hits(p)) return
      const e = [h(ax, az), h(bx, bz), h(ax, bz), h(bx, az)], Y = Math.round((h(cx, cz) * 2 + h(Math.round(mx), Math.round(mz))) / 3)
      if (Math.max(...e) - Math.min(...e) > 9 || Y <= t.sea + 0) return
      if (ONCE.has(draw)) once.add(draw)
      p.y = Y; s.pads.push(p); used.push(p); count++
      const [ox, oz] = corner.world(-off, 0), site = new Site(s.rec, ox, Y, oz, rot), b = draw(site, st, r)
      if (b.beds.length) homes++
      for (const [i, j, k] of b.beds) { const [X, Z] = site.world(i, k); s.spawns.push({ kind: 'villager', x: X, y: Y + j, z: Z }) }
      if (w === 9 && d === 7 && !b.beds.length) { const kind = r.pick(['cow', 'sheep', 'pig', 'chicken']); for (let i = 0; i < 3; i++) { const [X, Z] = site.world(2 + i * 2, 3); s.spawns.push({ kind, x: X, y: Y, z: Z }) } }
    }
    for (const [a, b, c, d] of roads) {
      const dx = Math.sign(c - a), dz = Math.sign(d - b), n = Math.max(Math.abs(c - a), Math.abs(d - b))
      for (let i = 0; i <= n; i++) for (let k = -1; k <= 1; k++) { const X = a + dx * i + dz * k, Z = b + dz * i + dx * k; if (!hits({ x0: X, x1: X, z0: Z, z1: Z, y: 0, ease: 0 }, 0) || roadPads.some((q) => X >= q.x0 && X <= q.x1 && Z >= q.z0 && Z <= q.z1)) if (k === 0 || hash01(X, Z, 5) > 0.22) s.rec.put(X, 0, Z, st.path, Op.Top) }
      let k = r.range(3, 6), side = 1
      for (let g = 0; k < n + 4 && g < 40; g++) { // both sides of the road, facing it
        const X = a + dx * k + (dz ? 3 * side : 0), Z = b + dz * k + (dx ? 3 * side : 0)
        build(X, Z, dx ? (side > 0 ? 0 : 2) : side > 0 ? 3 : 1, count === 0)
        side = -side; if (side > 0) k += r.range(4, 7)
      }
      for (let i = 7; i < n; i += 12) { const X = a + dx * i + (dz ? 2 : 0), Z = b + dz * i + (dx ? 2 : 0), p = { x0: X, x1: X, z0: Z, z1: Z, y: h(X, Z), ease: 1 }; if (!hits(p, 0)) { s.pads.push(p); lampPost(new Site(s.rec, X, p.y, Z), st) } }
    }
    s.clear = [...s.pads.map((p) => ({ ...p, x0: p.x0 - 2, z0: p.z0 - 2, x1: p.x1 + 2, z1: p.z1 + 2 })), ...roadPads]
    void biome
    return homes > 1
  }

  // ---------------------------------------------------------------- landmarks
  private ruin(s: Site, r: Rng, biome: string) {
    const sand = biome === 'desert' || biome === 'badlands' || biome.includes('beach'), W = sand ? [B.sandstone, B.sandstone, B.limestone] : [B.stone_brick, B.cracked_brick, B.mossy_brick, B.mossy_cobble], w = r.range(3, 5), d = r.range(3, 5), kind = r.int(3)
    const mat = () => r.pick(W)
    if (kind === 2) { // ring of columns
      for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283, x = Math.round(Math.cos(a) * 5), z = Math.round(Math.sin(a) * 5), h = r.range(1, 6); s.put(x, -1, z, mat(), Op.Pillar); for (let y = 0; y < h; y++) s.put(x, y, z, y === h - 1 && h > 4 ? B.chiseled : mat()) }
      s.box(-2, -1, -2, 2, -1, 2, mat); s.put(0, 0, 0, B.chiseled); s.chest(0, 0, 1, 0, RUIN)
      return
    }
    s.box(-w, -1, -d, w, -1, d, () => (r.chance(0.75) ? mat() : -1))
    for (let x = -w; x <= w; x++) for (let z = -d; z <= d; z++) {
      if (Math.abs(x) !== w && Math.abs(z) !== d) continue
      const h = Math.max(0, Math.round((hash01(s.X + (x >> 1), s.Z + (z >> 1), 3) * 6) - (r.chance(0.3) ? 2 : 0)))
      s.put(x, -1, z, mat(), Op.Pillar)
      for (let y = 0; y < h; y++) if (!(y === 1 && (x + z) % 3 === 0)) s.put(x, y, z, mat())
      if (h > 0 && r.chance(0.3)) s.put(x, h, z, S(sand ? 'sandstone_slab' : 'stone_brick_slab'))
    }
    s.box(-1, 0, -d, 0, 2, -d, 0); s.chest(w - 1, 0, d - 1, 2, RUIN)
    for (let i = 0; i < 5; i++) s.put(r.range(1 - w, w - 2), 0, r.range(1 - d, d - 2), r.chance(0.4) ? B.web : S(sand ? 'sandstone_slab' : 'cobble_slab'), Op.Soft)
    if (kind === 1) s.put(1 - w, 0, 1 - d, B.cage | r.int(3))
  }
  private tower(s: Site, r: Rng, st: Structure) {
    const h = r.range(11, 16), M = [B.stone_brick, B.stone_brick, B.cracked_brick, B.mossy_brick, B.cobble]
    s.base(-3, -3, 3, 3, B.cobble); s.air(-4, 0, -4, 4, h + 7, 4)
    for (let y = 0; y < h; y++) for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) { const e = Math.max(Math.abs(x), Math.abs(z)), c = Math.abs(x) === 3 && Math.abs(z) === 3; if (e === 3 && !c) s.put(x, y, z, (x === 0 || z === 0) && y % 5 === 3 ? 0 : r.pick(M)) }
    for (let y = 4; y < h; y += 5) s.box(-2, y, -2, 2, y, 2, B.oak_planks)
    s.box(-4, h, -4, 4, h, 4, (x, _, z) => (Math.abs(x) === 4 && Math.abs(z) === 4 ? -1 : r.pick(M))); s.walls(-4, h + 1, -4, 4, h + 1, 4, (x, _, z) => (Math.abs(x) === 4 && Math.abs(z) === 4 ? -1 : (x + z) % 2 ? B.stone_brick : S('stone_brick_slab')))
    for (const x of [-3, 3]) for (const z of [-3, 3]) s.box(x, h + 1, z, x, h + 3, z, B.oak_planks_fence)
    for (let i = 0; i < 4; i++) s.walls(-4 + i, h + 4 + i, -4 + i, 4 - i, h + 4 + i, 4 - i, (x, _, z) => S('oak_planks_stairs', z === -4 + i ? 0 : z === 4 - i ? 2 : x < 0 ? 3 : 1)); s.put(0, h + 8, 0, B.oak_planks_fence); s.put(0, h + 3, 0, B.lantern)
    for (let y = 0; y <= h; y++) s.put(-2, y, 2, S('ladder', 2)); for (let y = 0; y <= h; y++) s.put(-2, y, 3, r.pick(M))
    s.door(0, 0, -3, 'oak'); s.chest(2, h + 1, 2, 2, TOWER); s.put(2, 0, 2, S('barrel', TOWER << 2)); s.put(1, 5, 2, B.crate); s.put(-2, 2, -2, S('torch', 4)); s.put(2, h + 1, -2, B.campfire)
    const [x, z] = s.world(0, 0); for (let i = 0; i < 2; i++) st.spawns.push({ kind: 'rattler', x: x + i, y: s.Y + h + 1, z })
  }
  private pyramid(s: Site, r: Rng) {
    const R = 10
    s.base(-R, -R, R, R, B.sandstone)
    for (let y = 0; y <= R; y++) { const q = R - y; s.box(-q, y, -q, q, y, q, (x, _, z) => (Math.max(Math.abs(x), Math.abs(z)) === q ? (hash01(x, z, y) < 0.12 ? B.limestone : B.sandstone) : 0)) }
    s.box(-R, -1, -R, R, -1, R, (x, _, z) => (Math.abs(x) + Math.abs(z) < 4 ? ((x + z) & 1 ? B.terra_orange : B.enamel_blue) : B.sandstone))
    for (const x of [-5, 5]) for (const z of [-5, 5]) s.box(x, 0, z, x, 4, z, B.terra_orange)
    for (const x of [-9, 9]) { s.box(x - 1, 0, -R - 1, x + 1, 9, -R + 1, B.sandstone); s.box(x, 10, -R, x, 11, -R, B.terra_orange); s.put(x, 12, -R, B.torch) } // gate towers
    s.box(-1, 0, -R, 1, 3, -R + 3, 0); s.box(-2, 0, -R, -2, 4, -R, B.terra_orange); s.box(2, 0, -R, 2, 4, -R, B.terra_orange); s.box(-1, 4, -R, 1, 4, -R, B.enamel_blue)
    // treasure below the pattern in the floor
    s.walls(-2, -12, -2, 2, -2, 2, B.sandstone); s.box(-1, -12, -1, 1, -2, 1, 0); s.box(-2, -13, -2, 2, -13, 2, B.sandstone); s.put(0, -12, 0, B.cage | 0); s.chest(-1, -12, 0, 3, TEMPLE); s.chest(1, -12, 0, 1, TEMPLE); s.chest(0, -12, 1, 2, TEMPLE); s.chest(0, -12, -1, 0, TEMPLE)
    for (const x of [-6, 6]) { s.put(x, 0, 6, B.lantern); s.put(x, 0, -4, S('barrel', RUIN << 2)) } void r
  }
  private jungleTemple(s: Site, r: Rng) {
    const M = () => (r.chance(0.55) ? B.mossy_cobble : r.chance(0.3) ? B.mossy_brick : B.cobble)
    s.base(-6, -7, 6, 7, B.cobble); s.air(-7, 0, -8, 7, 12, 8)
    s.box(-6, 0, -7, 6, 0, 7, M); s.walls(-5, 1, -6, 5, 5, 6, (x, y) => (y === 3 && x % 3 === 0 ? 0 : M())); s.box(-6, 6, -7, 6, 6, 7, M); s.walls(-3, 7, -4, 3, 9, 4, (x, y) => (y === 8 && x === 0 ? 0 : M())); s.box(-4, 10, -5, 4, 10, 5, M); s.box(-2, 11, -3, 2, 11, 3, M)
    s.box(-1, 1, -6, 1, 4, -6, 0); s.box(-1, 0, -7, 1, 0, -7, S('cobble_stairs', 0)); for (const x of [-3, 3]) for (const z of [-3, 0, 3]) s.box(x, 1, z, x, 5, z, r.chance(0.5) ? B.chiseled : B.mossy_brick)
    s.box(-2, 0, 2, 2, 0, 5, 0); s.box(-2, -4, 2, 2, -4, 5, M); s.walls(-3, -4, 1, 3, -1, 6, M); s.box(-2, -3, 2, 2, -1, 5, 0); for (let i = 0; i < 3; i++) s.put(-2, -1 - i, 2, S('ladder', 0))
    s.chest(2, -3, 5, 2, TEMPLE); s.chest(0, -3, 5, 2, TEMPLE); s.put(1, -3, 3, B.cage | 2); s.put(4, 1, 5, B.lantern); s.put(-4, 1, 5, S('barrel', TEMPLE << 2))
    for (let i = 0; i < 34; i++) { const x = r.pick([-6, 6]), z = r.range(-6, 6), y = r.range(2, 5); s.put(x, y, z, S('vine', x < 0 ? 3 : 1), Op.Soft) }
  }
  private shrine(s: Site, r: Rng) {
    s.base(-6, -6, 6, 6, B.stone_brick); s.air(-7, 0, -7, 7, 12, 7); s.box(-6, 0, -6, 6, 0, 6, (x, _, z) => (Math.max(Math.abs(x), Math.abs(z)) === 6 ? S('stone_brick_stairs', z === -6 ? 0 : z === 6 ? 2 : x < 0 ? 3 : 1) : B.marble))
    for (const x of [-4, 0, 4]) for (const z of [-4, 0, 4]) if (x || z) { s.put(x, 1, z, B.chiseled); s.box(x, 2, z, x, 4, z, B.marble); s.put(x, 5, z, B.chiseled) }
    s.box(-5, 6, -5, 5, 6, 5, (x, _, z) => (Math.abs(x) < 3 && Math.abs(z) < 3 ? 0 : B.slate_brick)); for (let i = 0; i < 3; i++) s.walls(-5 + i, 7 + i, -5 + i, 5 - i, 7 + i, 5 - i, (x, _, z) => S('slate_brick_stairs', z === -5 + i ? 0 : z === 5 - i ? 2 : x < 0 ? 3 : 1)); s.box(-2, 10, -2, 2, 10, 2, B.frosted)
    s.box(-1, 1, -1, 1, 1, 1, S('stone_brick_slab')); s.put(0, 1, 0, B.gold); s.put(0, 2, 0, B.hand_lantern); s.chest(0, 1, 3, 2, TEMPLE); void r
  }
  private camp(s: Site, r: Rng, st: Structure) {
    const c = r.pick(['red', 'green', 'tan', 'navy', 'rust']), W = B[`enamel_${c}`], tents = r.range(1, 3)
    s.box(-6, -1, -6, 6, -1, 6, (x, _, z) => (Math.hypot(x, z) < 3.2 + hash01(x, z, 4) * 1.4 ? B.coarse : -1), Op.Set)
    s.put(0, 0, 0, B.campfire); for (const [x, z, a] of [[-2, 0, 2], [2, 0, 2], [0, -2, 1]]) s.put(x, 0, z, B.oak_log | a)
    for (let i = 0; i < tents; i++) { // canvas over a ridge pole
      const [ox, oz, rot] = [[0, 3, 0], [-3, -1, 1], [3, 1, 3]][i], q = new Site(s.out, ...(() => { const [a, b] = s.world(ox, oz); return [a, s.Y, b] as const })(), (s.rot + rot) % 4)
      for (let z = 0; z < 4; z++) { q.put(-2, 0, z, S(`enamel_${c}_stairs`, 3)); q.put(2, 0, z, S(`enamel_${c}_stairs`, 1)); q.put(-1, 1, z, S(`enamel_${c}_stairs`, 3)); q.put(1, 1, z, S(`enamel_${c}_stairs`, 1)); q.put(0, 2, z, S(`enamel_${c}_slab`)); for (const x of [-1, 0, 1]) q.put(x, 0, z, z === 3 ? W : 0); q.put(0, 1, z, z === 3 ? W : 0) }
      q.bed(i % 2 ? -1 : 1, 0, 1); if (i === 0) q.chest(-1, 0, 2, 0, CAMP); else q.put(-1, 0, 2, S('barrel', CAMP << 2))
    }
    s.put(3, 0, -3, B.hay); s.put(-3, 0, -4, B.craft); s.box(4, 0, -4, 4, 1, -4, B.oak_planks_fence); s.put(4, 2, -4, B.lantern)
    if (r.chance(0.5)) { const [x, z] = s.world(1, -1); st.spawns.push({ kind: 'villager', x, y: s.Y, z }) }
  }
  private ship(s: Site, r: Rng) {
    const L = 9, P = r.pick([B.oak_planks, B.walnut_planks, B.pine_planks]), hole = () => r.chance(0.13)
    for (let z = -L; z <= L; z++) {
      const k = Math.abs(z) / L, w = Math.round(3.4 * Math.sqrt(1 - k * k * 0.9)), low = z > L - 3 ? 1 : 0
      for (let y = low; y < 4; y++) { const q = Math.max(0, w - (y === 0 ? 2 : y === 1 ? 1 : 0)); for (let x = -q; x <= q; x++) { const edge = Math.abs(x) === q || y === low; if (y === 3 ? !hole() : edge && !hole()) s.put(x, y, z, y === 3 && Math.abs(x) < q ? S(blockKey(P) + '_slab', 1) : P); else if (!edge) s.put(x, y, z, B.water, Op.Soft) } }
      if (!hole() && w > 1) { s.put(-w, 4, z, B.oak_planks_fence, Op.Soft); s.put(w, 4, z, B.oak_planks_fence, Op.Soft) }
      s.put(0, 0, z, B.walnut_log | 2)
    }
    s.box(-2, 4, 5, 2, 6, 8, (x, y, z) => ((Math.abs(x) === 2 || z === 5 || z === 8 || y === 6) && !hole() ? P : -1)) // cabin
    const mast = r.range(4, 9); s.box(0, 1, -1, 0, mast, -1, B.pine_log); if (mast > 6) s.box(-3, mast - 1, -1, 3, mast - 1, -1, (x) => (x ? B.pine_log | 1 : -1)); s.box(1, 0, -6, 1, 0, -4, B.pine_log | 2)
    s.chest(1, 1, 3, 1, SHIP); s.chest(-1, 4, 7, 3, SHIP); s.put(-1, 1, -3, S('barrel', SHIP << 2)); s.put(1, 1, -2, B.barrel)
  }
  private dungeon(s: Site, r: Rng) {
    const w = r.range(3, 4), d = r.range(3, 4), M = () => (r.chance(0.45) ? B.mossy_cobble : B.cobble)
    s.box(-w - 1, -1, -d - 1, w + 1, 4, d + 1, (x, y, z) => (y === -1 || y === 4 || Math.abs(x) === w + 1 || Math.abs(z) === d + 1 ? M() : 0))
    s.put(0, 0, 0, B.cage | r.int(3))
    s.chest(-w, 0, r.range(-1, 1), 3, DUNGEON); s.chest(r.range(-1, 1), 0, d, 2, DUNGEON); if (r.chance(0.5)) s.put(w, 0, d, S('barrel', DUNGEON << 2))
    for (let i = 0; i < 5; i++) s.put(r.range(-w, w), 3, r.range(-d, d), B.web)
    // a way in on one side
    const L = r.range(5, 7), a = r.int(4), q = new Site(s.out, s.X, s.Y, s.Z, a); q.box(0, 0, 3, 0, 1, 4 + L, 0, Op.Dig); q.box(0, 0, 4, 0, 1, 5, 0)
  }
  private mine(st: Structure, X: number, Y: number, Z: number, r: Rng) {
    const b = this.t.biomeAt(X, Z), k = b.snow || b.key.includes('pine') ? 'pine' : b.terrace ? 'acacia' : b.key === 'jungle' ? 'kapok' : 'oak', P = B[k + '_planks'], F = B[k + '_planks_fence']
    const root = new Site(st.rec, X, Y, Z); root.box(-4, 0, -4, 4, 5, 4, 0, Op.Dig); root.box(-4, -1, -4, 4, -1, 4, P); for (const x of [-4, 4]) for (const z of [-4, 4]) root.box(x, 0, z, x, 5, z, B[k + '_log']); root.put(0, 5, 0, B.lantern); root.chest(3, 0, 0, 1, MINE); root.put(-3, 0, 1, B.craft); root.put(-3, 0, 0, S('furnace', 3))
    let budget = 17
    const dig = (x: number, y: number, z: number, rot: number, depth: number) => {
      if (budget-- < 0 || depth > 4) return
      const n = r.range(3, 6) * 4, s = new Site(st.rec, x, y, z, rot), slope = r.chance(0.25) && y > 24 ? -1 : 0
      const lvl = (i: number) => (slope ? -Math.floor(i / 2) : 0)
      s.box(-1, 0, 0, 1, slope ? 3 : 2, n, 0, Op.Dig)
      for (let i = 0; i <= n; i++) {
        const y = lvl(i)
        if (slope) s.box(-1, y, i, 1, y + 3, i, 0, Op.Dig)
        for (let q = -1; q <= 1; q++) { s.put(q, y - 1, i, P, Op.Soft); if (slope && i % 2) s.put(q, y, i, 0, Op.Dig) }
        if (slope && i % 2 === 0 && i) s.put(0, y, i, S(k + '_planks_slab'))
        if (i % 4 === 2) { s.box(-1, y, i, -1, y + 1, i, F); s.box(1, y, i, 1, y + 1, i, F); s.box(-1, y + 2, i, 1, y + 2, i, P); if (r.chance(0.4)) s.put(0, y + 1, i + 1, 0); if (r.chance(0.28)) s.put(r.chance(0.5) ? -1 : 1, y + 1, i + 1, B.web); if (r.chance(0.2)) s.put(0, y + 1, i, 0) }
        else if (i % 8 === 5 && r.chance(0.45)) s.put(r.chance(0.5) ? -1 : 1, y + 2, i, B.web)
        if (i % 8 === 4 && r.chance(0.5)) s.put(-1, y + 1, i, S('torch', 4))
      }
      if (r.chance(0.28)) s.chest(1, lvl(n - 2), n - 2, 1, MINE)
      if (r.chance(0.1)) { s.put(0, lvl(n - 3), n - 3, B.cage | 2); for (let i = 0; i < 9; i++) s.put(r.range(-1, 1), lvl(n - 3) + r.range(0, 2), n - 3 + r.range(-2, 2), B.web, Op.Soft) }
      const [ex, ez] = s.world(0, n), ey = y + lvl(n)
      for (const t of [0, 1, 3]) if (r.chance(t ? 0.55 : 0.62)) dig(ex, ey, ez, (rot + t) % 4, depth + 1)
    }
    for (let a = 0; a < 4; a++) if (r.chance(0.85)) { const [x, z] = new Site(st.rec, X, Y, Z, a).world(0, 5); dig(x, Y, z, a, 0) }
  }
}
const blockKey = (s: number) => defOf(s).key
