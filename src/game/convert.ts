import { blocks, boxesOf, byKey, defOf, FLUID, stateOf, variantOf } from '../content/blocks'
import type { Rules } from '../backend'
import { decodeWorld, encodeWorld, noExtras, type MetaMap } from '../net/codec'
import { BED_HEAD } from '../net/use'
import { BatchBuilder, chunkKey, chunkPos, CS, flatColumn, keyPos, LEGACY, posKey, World, type WorldDef } from '../engine/world'

export type Method = 'shrink' | 'keep'
const SUBSTANCE = new Set(['cube', 'log', 'slab', 'stairs', 'slope', 'layer'])

// Which eighths of a block each cut shape fills, so that half-size details become slabs and stairs.
const octants = (s: number) => {
  let m = 0
  const bs = boxesOf(s)
  for (let i = 0; i < 8; i++) { const x = (i & 1) * 8 + 4, y = (i >> 2) * 8 + 4, z = ((i >> 1) & 1) * 8 + 4; if (bs.some((b) => x > b[0] && x < b[3] && y > b[1] && y < b[4] && z > b[2] && z < b[5])) m |= 1 << i }
  return m
}
const cuts = new Map<number, [string, number]>()
{ const sl = byKey.get('oak_planks_slab')!.id, st = byKey.get('oak_planks_stairs')!.id; for (let v = 0; v < 8; v++) cuts.set(octants(stateOf(st, v)), ['_stairs', v]); for (let v = 0; v < 6; v++) cuts.set(octants(stateOf(sl, v)), ['_slab', v]) }

/** Eight half-size blocks (x, then z, then y) become one: the most common material, in the shape they made. */
export function merge(c: ArrayLike<number>): number {
  let mask = 0, best = 0, most = 0, odd = 0, wet = 0, wetN = 0
  const tally = new Map<number, number>()
  for (let i = 0; i < 8; i++) {
    const s = c[i]
    if (!s) continue
    if (FLUID[s]) { wet = s & ~63; wetN++; continue }
    const d = defOf(s)
    if (!SUBSTANCE.has(d.shape)) { if (!odd) odd = s; continue }
    mask |= 1 << i
    const full = byKey.get(d.base)!, id = d.shape === 'log' ? s : full.id << 6, n = (tally.get(id) ?? 0) + (i > 3 ? 1.02 : 1)
    tally.set(id, n); if (n > most) { most = n; best = id }
  }
  const n = [0, 1, 2, 3, 4, 5, 6, 7].filter((i) => mask & (1 << i)).length
  if (n === 8) return best
  if (wetN >= 4 && n < 4) return wet
  const key = blocks[best >> 6].key, cut = cuts.get(mask), shaped = cut && byKey.get(key + cut[0])
  if (n && shaped) return stateOf(shaped.id, cut![1])
  if (n >= 4) return best
  if (odd) return small(odd)
  if (n >= 2) { const f = byKey.get(key + '_fence'); return f ? f.id << 6 : best }
  return 0
}
/** Doors and hatches of half-size blocks have one-block versions; everything else is the same item. */
function small(s: number): number {
  const d = defOf(s), v = variantOf(s)
  if (d.shape === 'door' || d.shape === 'trapdoor') return v & 0b111000 ? 0 : (byKey.get(d.key + '1')?.id ?? 0) << 6 | (v & 7)
  if (d.shape === 'bed2') return v >> 2 ? 0 : (byKey.get(d.key.replace('bed2', 'bed'))?.id ?? 0) << 6 | v
  return s
}

/** Turns a half-size world into one with one-metre blocks. The original is only read. */
export function convert(save: Uint8Array | null, rules: Rules, method: Method): { data: Uint8Array; rules: { world: WorldDef } & Rules } {
  const src = save ? decodeWorld(save) : { ...noExtras(), mods: new Map() }, from = rules.world ?? LEGACY, first = !!from.legacy, k = method === 'shrink' ? 2 : 1, mid = first ? 256 : 0 // the first worlds ran from 0 to 512
  const def: WorldDef = { type: 'flat', scale: 1, size: first || !from.size ? 0 : Math.max(256, Math.ceil(from.size / k)), seed: from.seed ?? 0 }, out = new World(), bb = new BatchBuilder(), old = flatColumn(first), now = flatColumn(false)
  out.setup(def)
  const place = (x: number, y: number, z: number): [number, number, number] => [Math.floor((x - mid) / k), 64 + Math.floor((y - 64) / k), Math.floor((z - mid) / k)]
  const put = (x: number, y: number, z: number, s: number) => { if (y >= 0 && y < 384 && s !== now[y >> 5][((y & 31) << 10) | ((z & 31) << 5) | (x & 31)]) bb.set(x, y, z, s) }
  const tops: [number, number, number, number][] = []
  for (const [ck, b] of src.mods) {
    const [cx, cy, cz] = chunkPos(ck), raw = Uint16Array.from(old[cy]), touched = new Set<number>()
    for (let i = 0; i < b.idx.length; i++) raw[b.idx[i]] = b.val[i]
    if (method === 'keep') { for (let i = 0; i < b.idx.length; i++) { const j = b.idx[i], [X, Y, Z] = place(cx * CS + (j & 31), cy * CS + (j >> 10), cz * CS + ((j >> 5) & 31)); put(X, Y, Z, b.val[i]) } continue }
    for (let i = 0; i < b.idx.length; i++) touched.add(b.idx[i] & ~(1 | (1 << 5) | (1 << 10)))
    const c = new Array<number>(8)
    for (const j of touched) {
      for (let q = 0; q < 8; q++) c[q] = raw[j + (q & 1) + ((q >> 1) & 1) * CS + (q >> 2) * CS * CS]
      const [X, Y, Z] = place(cx * CS + (j & 31), cy * CS + (j >> 10), cz * CS + ((j >> 5) & 31)), s = merge(c)
      put(X, Y, Z, s)
      if (defOf(s).shape === 'door1') tops.push([X, Y + 1, Z, s | 16])
      if (defOf(s).shape === 'bed') { const [i, l] = BED_HEAD[s & 3]; tops.push([X + i, Y, Z + l, s | 4]) }
    }
  }
  // Last, because the cells above a door's foot come out empty.
  for (const [x, y, z, s] of tops) bb.set(x, y, z, s)
  out.apply(bb.build())
  const meta: MetaMap = new Map(), at = (x: number, y: number, z: number) => out.chunk(chunkKey(x >> 5, y >> 5, z >> 5))[((y & 31) << 10) | ((z & 31) << 5) | (x & 31)], move = (p: number) => posKey(...place(...keyPos(p)))
  for (const [p, m] of src.meta) { if (m.look) continue; const q = move(p); if (!meta.has(q) && at(...keyPos(q))) meta.set(q, m.links ? { ...m, links: [...new Set(m.links.map(move))] } : m) }
  const sp = rules.spawn ?? [mid + 0.5, 64, mid + 0.5, 0], spawn: [number, number, number, number] = [(sp[0] - mid) / k, 64 + (sp[1] - 64) / k, (sp[2] - mid) / k, sp[3]]
  return { data: encodeWorld(out, { ...noExtras(), meta }), rules: { world: def, spawn } }
}
