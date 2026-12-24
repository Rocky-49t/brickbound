import { keyPos, posKey } from '../engine/world'
import { packRel, SKIP, type Clip } from '../game/editor/ops'
import type { V3 } from '../motion/math'
import type { Rig } from '../motion/rigs'
import type { Meta } from '../net/codec'
import type { Session } from '../net/session'
import { homeOf, tipMeta } from './movers'

interface Piece { p: V3; s: number; m?: Meta; k: number }
/** Everything a vehicle is made of, with what moves on it back in its place. */
function pieces(S: Session, r: Rig): Piece[] | null {
  const c = S.rigs.of(r), l: Piece[] = []
  for (let i = 0; i < c.n; i++) { const p = c.pos(i) as V3, k = posKey(...p); l.push({ p, s: c.st[i], m: S.meta.get(k), k }) }
  for (const kid of S.rigs.kids(r.id)) {
    const inner = pieces(S, kid), t = kid.cfg.free ? Math.round(kid.t / 90) * 90 : 0, h = homeOf(S.world, S.rigs, kid, t); if (!inner || !h) return null
    const own = l.find((q) => q.k === kid.at); if (own?.m?.cfg?.t) { const { t: _, ...cfg } = own.m.cfg; own.m = { ...own.m, cfg } }
    // What sits on a moving part of a moving part goes along with the block it is fixed to.
    const first = h.cells[0], a = keyPos(first) as V3, b = h.to.get(first)!
    for (const q of inner) {
      const to = h.to.get(posKey(...q.p)) ?? (h.quarters ? null : ([q.p[0] - a[0] + b[0], q.p[1] - a[1] + b[1], q.p[2] - a[2] + b[2]] as V3)); if (!to) return null
      l.push({ p: to, s: h.st.get(posKey(...q.p)) ?? q.s, m: q.m && h.quarters ? tipMeta(q.m, h.nx, h.quarters) : q.m, k: q.k })
    }
  }
  return l
}
/** A copy of a whole vehicle that can be saved and put down again. Nothing if a part of it stands too crooked. */
export function copyRig(S: Session, r: Rig): Clip | null {
  const l = pieces(S, S.rigs.root(r)); if (!l?.length) return null
  const lo: V3 = [...l[0].p], hi: V3 = [...l[0].p]; for (const q of l) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], q.p[i]); hi[i] = Math.max(hi[i], q.p[i]) }
  const size = hi.map((v, i) => v - lo[i] + 1) as V3; if (size[0] * size[1] * size[2] > 2_000_000) return null
  const c: Clip = { size, data: new Uint16Array(size[0] * size[1] * size[2]).fill(SKIP), meta: [] }, now = new Map(l.map((q) => [q.k, q.p]))
  for (const q of l) {
    const i = ((q.p[1] - lo[1]) * size[2] + q.p[2] - lo[2]) * size[0] + q.p[0] - lo[0]; c.data[i] = q.s; if (!q.m) continue
    const { tie: _, hook: __, links, ends, ...m } = q.m, L: number[] = [], E: [string, string][] = []
    links?.forEach((k, j) => { const t = now.get(k); if (!t) return; L.push(packRel(t[0] - q.p[0], t[1] - q.p[1], t[2] - q.p[2])); E.push(ends?.[j] ?? ['', '']) })
    c.meta.push([i, { ...m, ...(L.length ? { links: L, ...(ends ? { ends: E } : {}) } : {}) }])
  }
  return c
}
