import { B, S } from '../../content/blocks'
import type { Rng } from './noise'
import { Op, Site } from './site'
import type { Structure } from './structures'
import type { Terrain } from './terrain'

// Abandoned mines: a timbered hall, shafts to other levels, galleries that bridge caves, and rooms that tell what went on there.
export function mine(st: Structure, t: Terrain, X: number, Y: number, Z: number, r: Rng, loot: number, vault: number) {
  const b = t.biomeAt(X, Z), k = b.snow || b.key.includes('pine') ? 'pine' : b.terrace ? 'acacia' : b.key === 'jungle' ? 'kapok' : b.key === 'redwoods' ? 'redwood' : b.key === 'dark_forest' ? 'walnut' : 'oak'
  const P = B[k + '_planks'], F = B[k + '_planks_fence'], L = B[k + '_log'], slab = (v = 0) => S(k + '_planks_slab', v)
  const boxes: number[][] = [], clash = (x: number, y: number, z: number, R: number) => boxes.some((q) => Math.abs(q[0] - x) < q[3] + R && Math.abs(q[2] - z) < q[3] + R && Math.abs(q[1] - y) < 6)
  const lantern = (s: Site, x: number, y: number, z: number, drop: number) => { for (let i = 0; i < drop; i++) s.put(x, y - i, z, F); s.put(x, y - drop, z, B.lantern) }

  // The hall, open over two storeys with a gallery around it
  const root = new Site(st.rec, X, Y, Z), R = 6
  root.box(-R, 0, -R, R, 7, R, 0, Op.Dig); root.box(-R, -1, -R, R, -1, R, () => (r.chance(0.86) ? P : r.chance(0.5) ? B.coarse : B.gravel))
  for (const x of [-R, -2, 2, R]) for (const z of [-R, -2, 2, R]) if (Math.abs(x) === R || Math.abs(z) === R) { root.put(x, -1, z, L, Op.Pillar); root.box(x, 0, z, x, 7, z, L) }
  for (let i = -R; i <= R; i++) for (const e of [-R, R]) { root.put(i, 7, e, L | 1); root.put(e, 7, i, L | 2) }
  root.box(-R, 3, -R, R, 3, R, (x, _, z) => (Math.max(Math.abs(x), Math.abs(z)) >= R - 1 && r.chance(0.93) ? slab(1) : -1)); for (let i = -R + 2; i <= R - 2; i++) for (const e of [-R + 1, R - 1]) { if (r.chance(0.85)) root.put(i, 4, e, F, Op.Soft); if (r.chance(0.85)) root.put(e, 4, i, F, Op.Soft) }
  for (let y = 0; y <= 3; y++) root.put(R - 1, y, R - 2, S('ladder', 1)); root.put(R - 1, 4, R - 2, 0); root.put(R, 0, R - 2, L); root.put(R, 1, R - 2, L); root.put(R, 2, R - 2, L)
  lantern(root, 0, 7, 0, 2); lantern(root, -4, 7, 4, 1); root.chest(R - 1, 0, -3, 1, loot); root.chest(-R + 1, 4, 0, 3, loot); root.put(-R + 1, 0, 3, B.craft); root.put(-R + 1, 0, 2, S('furnace', 3)); root.put(-R + 1, 0, 1, S('furnace', 3)); root.put(3, 0, 5, S('barrel', loot << 2)); root.put(4, 0, 5, B.crate); root.put(4, 1, 5, B.barrel); root.put(-4, 0, -5, B.coal_block); root.put(-3, 0, -5, B.crate)
  if (r.chance(0.5)) { root.put(-3, 0, 3, B.bone_block | 1); root.put(-2, 0, 3, B.pebbles | 1) }
  boxes.push([X, Y, Z, R + 1])

  const rooms = ['store', 'bunks', 'lode', 'nest', 'fallen', 'powder', 'crystals', 'flooded', 'lode', 'store'], used = new Set<string>()
  let budget = r.range(20, 30)
  /** A chamber at the end of a gallery. The door is at z = 0, the room goes back to z = 8. */
  const chamber = (x: number, y: number, z: number, rot: number): boolean => {
    const s = new Site(st.rec, x, y, z, rot), [cx, cz] = s.world(0, 5)
    if (clash(cx, y, cz, 5) || y < 16 || y > t.land(cx, cz) - 14) return false
    let kind = r.pick(rooms); if (used.has(kind)) kind = r.pick(rooms); used.add(kind)
    boxes.push([cx, y, cz, 5])
    s.box(-4, 0, 1, 4, 4, 9, 0, Op.Dig); s.box(-1, 0, 0, 1, 2, 1, 0, Op.Dig); s.box(-4, -1, 1, 4, -1, 9, () => (r.chance(0.4) ? P : -1), Op.Soft)
    for (const i of [-4, 4]) for (const j of [1, 9]) s.box(i, 0, j, i, 4, j, L); for (let i = -4; i <= 4; i++) for (const j of [1, 5, 9]) s.put(i, 4, j, L | 1)
    switch (kind) {
      case 'store': for (let i = 0; i < 14; i++) { const a = r.range(-3, 3), c = r.range(4, 8), q = r.next(); s.put(a, 0, c, q < 0.35 ? S('barrel', r.chance(0.4) ? loot << 2 : 0) : q < 0.75 ? B.crate : B.hay); if (r.chance(0.35)) s.put(a, 1, c, B.crate) } s.chest(3, 0, 2, 1, loot); s.put(0, 3, 5, B.hand_lantern | 1); break
      case 'bunks': for (const a of [-3, 3]) for (const c of [3, 6]) { s.bed(a, 0, c); if (r.chance(0.7)) { s.box(a, 2, c, a, 2, c + 1, slab()); s.put(a < 0 ? -4 : 4, 2, c, F) } } s.put(0, 0, 5, B.campfire); s.put(-1, 0, 7, L | 1); s.put(1, 0, 7, L | 1); s.put(0, 0, 8, B.craft); s.chest(-1, 0, 8, 2, loot); s.put(2, 0, 8, B.shelf); break
      case 'lode': { // a seam they never finished
        const o = y < 34 ? [B.deep_diamond_ore, B.deep_gold_ore, B.deep_azurite_ore] : y < 64 ? [B.deep_iron_ore, B.deep_gold_ore, B.deep_azurite_ore] : [B.iron_ore, B.copper_ore, B.coal_ore, B.gold_ore], A = r.pick(o), C = r.pick(o)
        s.box(-4, -1, 7, 4, 5, 11, (a, h, c) => { const q = Math.hypot(a * 0.8, (h - 2) * 0.9, c - 10); return q < 4.4 && c >= 8 ? (r.chance(0.2) ? A : r.chance(0.1) ? C : -1) : -1 })
        for (let i = 0; i < 9; i++) s.put(r.range(-3, 3), 0, r.range(5, 7), r.chance(0.5) ? B.cobble : B.pebbles | r.int(4), Op.Soft)
        s.box(-3, 2, 6, 3, 2, 7, slab(1)); for (const a of [-3, 0, 3]) s.box(a, 0, 6, a, 1, 6, F); s.put(2, 0, 3, S('barrel', loot << 2)); s.put(-2, 3, 7, B.lantern); break
      }
      case 'nest': for (let i = 0; i < 40; i++) s.put(r.range(-4, 4), r.range(0, 4), r.range(1, 9), B.web, Op.Soft); s.put(0, 0, 5, B.cage | 2); s.chest(0, 0, 8, 2, loot); break
      case 'fallen': for (let a = -4; a <= 4; a++) for (let c = 2; c <= 9; c++) { const h = Math.round((c - 2) * 0.7 + r.next() * 1.4 - 1); for (let q = 0; q < Math.min(5, h); q++) s.put(a, q, c, r.chance(0.55) ? B.gravel : r.chance(0.5) ? B.cobble : B.stone) } s.chest(r.range(-2, 2), 0, 4, 2, loot); s.put(-2, 0, 3, L | 1); s.put(1, 1, 4, F); break
      case 'powder': s.box(-3, -1, 3, 3, -1, 8, B.cobble); for (let i = 0; i < 7; i++) { const a = r.range(-3, 3), c = r.range(5, 8); s.put(a, 0, c, B.tnt ?? B.barrel); if (r.chance(0.3)) s.put(a, 1, c, B.tnt ?? B.barrel) } s.put(3, 0, 3, S('barrel', loot << 2)); s.chest(-3, 0, 3, 3, loot); s.put(0, 3, 2, B.hand_lantern | 1); break
      case 'crystals': s.box(-5, -2, 4, 5, 6, 11, (a, h, c) => { const q = Math.hypot(a * 0.85, (h - 1.5) * 1.1, c - 7.5); return q < 3.4 ? 0 : q < 4.5 ? (r.chance(0.72) ? B.crystal_block : B.limestone) : q < 5.2 ? B.basalt : -1 }); s.box(-1, 0, 1, 1, 2, 5, 0, Op.Set); for (let i = 0; i < 12; i++) s.put(r.range(-2, 2), -1, r.range(6, 9), B.crystal, Op.Soft); s.chest(2, 0, 2, 1, vault); break
      default: s.box(-3, -3, 3, 3, -1, 8, (a, h, c) => (h === -3 || Math.abs(a) === 3 || c === 3 || c === 8 ? B.stone : B.water)); s.box(-3, -1, 3, 3, -1, 8, (a, _, c) => (Math.abs(a) === 3 || c === 3 || c === 8 ? P : B.water)); s.put(0, 0, 8, S('barrel', loot << 2)); s.put(-3, 0, 5, F); s.put(-3, 1, 5, B.torch); for (let i = 0; i < 3; i++) s.put(r.range(-2, 2), 0, r.range(4, 7), B.lily, Op.Soft)
    }
    return true
  }
  /** A ladder shaft down to another level. */
  const shaft = (x: number, y: number, z: number, rot: number, depth: number) => {
    const drop = r.range(9, 17), y1 = y - drop
    if (y1 < 18) return
    const s = new Site(st.rec, x, y, z, rot)
    s.box(-1, -drop, 1, 1, 2, 3, 0, Op.Dig); for (let i = -drop; i <= 0; i++) { s.put(0, i, 4, i % 3 ? B.stone : L); s.put(0, i, 3, S('ladder', 2)) }
    for (let i = -drop; i < 2; i += 4) for (const a of [-1, 1]) for (const c of [1, 3]) s.put(a, i, c, F, Op.Soft)
    s.box(-1, -1, 1, 1, -1, 2, (a, _, c) => (c === 1 || a ? slab(1) : 0))
    for (const q of [0, 1, 3]) if (r.chance(0.7)) { const [bx, bz] = s.world(0, 2), [ax, az] = new Site(st.rec, bx, y1, bz, (rot + q) % 4).world(0, 2); gallery(ax, y1, az, (rot + q) % 4, depth + 1) }
  }
  const gallery = (x: number, y: number, z: number, rot: number, depth: number) => {
    if (budget-- < 0 || depth > 6) return
    const n = r.range(3, 7) * 4, s = new Site(st.rec, x, y, z, rot), slope = r.chance(0.22) && y > 24 ? -1 : 0, rails = !slope && r.chance(0.55), [mx, mz] = s.world(0, n)
    if (Math.abs(mx - X) > 92 || Math.abs(mz - Z) > 92 || y > t.land(mx, mz) - 12) return
    const lvl = (i: number) => (slope ? -Math.floor(i / 2) : 0), fallen = r.chance(0.12) ? r.range(6, n - 3) : -1
    s.box(-1, 0, 0, 1, slope ? 3 : 2, n, 0, Op.Dig)
    for (let i = 0; i <= n; i++) {
      const y = lvl(i), [wx, wz] = s.world(0, i), gap = t.cave(wx, s.Y + y - 2, wz) > 0
      if (slope) s.box(-1, y, i, 1, y + 3, i, 0, Op.Dig)
      for (let q = -1; q <= 1; q++) { if (!gap || r.chance(0.9)) s.put(q, y - 1, i, P, Op.Soft); if (slope && i % 2) s.put(q, y, i, 0, Op.Dig) }
      if (gap) { for (const q of [-1, 1]) { if (r.chance(0.75)) s.put(q, y, i, F, Op.Soft); if (i % 5 === 0) s.put(q, y - 2, i, L, Op.Pillar) } continue } // a bridge with a railing, on long legs
      if (rails && r.chance(0.86)) s.put(0, y, i, B.rail, Op.Soft)
      if (slope && i % 2 === 0 && i) s.put(0, y, i, slab())
      if (i % 4 === 2) { s.box(-1, y, i, -1, y + 1, i, F); s.box(1, y, i, 1, y + 1, i, F); s.box(-1, y + 2, i, 1, y + 2, i, P); if (r.chance(0.28)) s.put(r.chance(0.5) ? -1 : 1, y + 1, i + 1, B.web) }
      else if (i % 8 === 5 && r.chance(0.4)) s.put(r.chance(0.5) ? -1 : 1, y + 2, i, B.web)
      if (i % 8 === 4 && r.chance(0.4)) s.put(-1, y + 1, i, S('torch', 4)); if (r.chance(0.05)) s.put(r.pick([-1, 1]), y, i, r.chance(0.5) ? B.barrel : B.pebbles | r.int(4), Op.Soft)
      if (Math.abs(i - fallen) < 2) for (let q = -1; q <= 1; q++) for (let h = 0; h < 3; h++) if (r.chance(h ? 0.6 : 0.9) && !(q === 1 && h < 2)) s.put(q, y + h, i, r.chance(0.6) ? B.gravel : B.cobble)
    }
    if (r.chance(0.24)) s.chest(1, lvl(n - 2), n - 2, 1, loot)
    if (r.chance(0.08)) { s.put(0, lvl(n - 3), n - 3, B.cage | 2); for (let i = 0; i < 9; i++) s.put(r.range(-1, 1), lvl(n - 3) + r.range(0, 2), n - 3 + r.range(-2, 2), B.web, Op.Soft) }
    const ey = y + lvl(n), q = r.next()
    if (q < 0.34 && depth > 0 && chamber(mx, ey, mz, rot)) { if (r.chance(0.6)) gallery(mx, ey, mz, (rot + 1) % 4, depth + 1); return }
    if (q > 0.86 && depth < 4) { shaft(mx, ey, mz, rot, depth); return }
    for (const d of [0, 1, 3]) if (r.chance(d ? 0.52 : 0.64)) gallery(mx, ey, mz, (rot + d) % 4, depth + 1)
  }
  for (let a = 0; a < 4; a++) if (r.chance(0.9)) { const [x, z] = new Site(st.rec, X, Y, Z, a).world(0, R + 1); gallery(x, Y, z, a, 0) }
  if (r.chance(0.6) && Y > 40) { const [x, z] = root.world(0, 1); shaft(x, Y, z, 0, 1) }
}
