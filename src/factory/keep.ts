import { keyPos } from '../engine/world'
import type { Session } from '../net/session'
import type { Works } from '../works/works'

/** Columns of 32 blocks to every side of its own: 96 × 96 blocks in all. */
export const AROUND = 1
/** How many can be at work if nothing else is said. */
export const KEEPERS = 4
export interface Kept { k: number; x: number; z: number }
/** Area Keepers: the land around them stays awake while anyone is in the game. Only the host runs this. They need no power. */
export class Keepers {
  /** Those at work, oldest first, wherever they are. One on a vehicle takes its land along. */
  list: Kept[] = []
  private t = 0
  constructor(private works: Works, private s: Session) {}
  get most() { return Math.max(0, Math.min(16, Math.round(this.s.game.rules.areakeepers ?? KEEPERS))) }
  /** All there are, in the order in which they were placed. */
  all(): number[] { const nr = (k: number) => Number(this.s.meta.get(k)?.cfg?.nr) || Infinity; return [...this.works.finds.of('keeper')].sort((a, b) => nr(a) - nr(b) || a - b) }
  off(k: number) { const v = this.works.val(k); return v !== undefined && Math.abs(v) < 0.5 }
  /** Is this land kept awake? */
  has(x: number, z: number) { const X = Math.floor(x) >> 5, Z = Math.floor(z) >> 5; return this.list.some((q) => Math.abs((Math.floor(q.x) >> 5) - X) <= AROUND && Math.abs((Math.floor(q.z) >> 5) - Z) <= AROUND) }
  clear() { this.list = []; this.t = 0 }
  step(dt: number) {
    if ((this.t -= dt) > 0) return; this.t = 0.5
    if (!this.works.finds.count('keeper')) { if (this.list.length) this.list = []; return }
    const S = this.s, all = this.all(); let top = 0; for (const k of all) top = Math.max(top, Number(S.meta.get(k)?.cfg?.nr) || 0)
    const fresh = all.filter((k) => !S.meta.get(k)?.cfg?.nr); if (fresh.length) S.worldMeta(fresh.map((k) => { const m = S.meta.get(k) ?? {}; return [k, { ...m, cfg: { ...m.cfg, nr: ++top } }] }))
    const on = all.filter((k) => !this.off(k)).slice(0, this.most), G = this.works.signals
    this.list = on.map((k) => { const p = keyPos(k), q = S.rigs.real(p[0] + 0.5, p[1] + 0.5, p[2] + 0.5); return { k, x: q[0], z: q[2] } })
    for (const k of all) { const p = keyPos(k); if (S.world.has(p[0], p[2])) G?.lit(p, S.world.get(...p), on.includes(k)) }
  }
}
