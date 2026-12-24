import { B, blocks } from '../content/blocks'
import { ALL_MACHINES } from '../content/machines'
import { chunkPos, posKey, type Batch, type World } from '../engine/world'
import { rails } from '../motion/rails'

/** Blocks that are looked after one by one: every machine, and what sets off or shows a signal. */
export const WATCHED = new Uint8Array(1024)
{ const keys = new Set([...ALL_MACHINES.map((m) => m.key), 'seat', 'flap', 'rail_switch', 'button', 'lever']); keys.delete('cable_bundle'); for (const b of blocks) if (keys.has(b.key) || b.shape === 'button' || b.shape === 'lever') WATCHED[b.id] = 1 }

/** Where every machine stands, on the ground and on whatever moves. Only blocks that somebody placed can be one, so only those are looked through. */
export class Finds {
  kinds = new Map<string, Set<number>>()
  at = new Map<number, number>()
  /** Told of everything that comes, goes or changes. */
  seen: ((k: number, id: number, was: number) => void)[] = []
  constructor(private w: () => World) {}
  private put(k: number, id: number) {
    const was = this.at.get(k) ?? 0
    if (was === id) return was
    if (was) this.kinds.get(blocks[was].key)?.delete(k)
    if (id) { this.at.set(k, id); const key = blocks[id].key; let l = this.kinds.get(key); if (!l) this.kinds.set(key, (l = new Set())); l.add(k) } else this.at.delete(k)
    return was
  }
  /** Looks through the whole world, after it was loaded. */
  load() {
    this.kinds.clear(); this.at.clear()
    for (const [ci, m] of this.w().mods) { const [cx, cy, cz] = chunkPos(ci); m.each((i, s) => { if (WATCHED[s >> 6]) this.put(posKey((cx << 5) + (i & 31), (cy << 5) + (i >> 10), (cz << 5) + ((i >> 5) & 31)), s >> 6) }) }
  }
  change(b: Batch) {
    for (const [ci, { idx, val }] of b) {
      let o: [number, number, number] | null = null
      for (let i = 0; i < idx.length; i++) {
        const id = val[i] >> 6, w = WATCHED[id]; if (id === RAIL || id === SWITCH) rails.rev++; else if (!id && rails.used) rails.rev++; if (!w && !this.at.size) continue
        o ??= chunkPos(ci) as [number, number, number]
        const k = posKey((o[0] << 5) + (idx[i] & 31), (o[1] << 5) + (idx[i] >> 10), (o[2] << 5) + ((idx[i] >> 5) & 31)), was = this.put(k, w ? id : 0)
        if (w || was) for (const f of this.seen) f(k, w ? id : 0, was)
      }
    }
  }
  of(key: string): Iterable<number> { return this.kinds.get(key) ?? NONE }
  is(k: number, key: string) { return !!this.kinds.get(key)?.has(k) }
  count(key: string) { return this.kinds.get(key)?.size ?? 0 }
}
const NONE: number[] = [], RAIL = B.rail >> 6, SWITCH = B.rail_switch >> 6
