import { B, defOf, FLUID, SOLID } from '../content/blocks'
import { keyPos, posKey, slotAt, WY } from '../engine/world'
import { soft } from '../game/placing'
import type { Player, Session } from '../net/session'
import { carry, gather, MOST, refill, WIDEST, type Shift } from './gather'
import { len, NOTURN, quarter, spin, type V3 } from './math'
import { CORNER, FLOOR, type Rig, type RigSave } from './rigs'

/** What one hears when something cannot be done. */
const TOO = { many: `That is more than ${MOST.toLocaleString('en')} blocks. The Glue Brush can part it from whatever it touches.`, wide: `That is more than ${WIDEST} blocks across. The Glue Brush can part it from whatever it touches.` }
/** Turns a place by quarters around the vertical: +x to +z. */
export const quarterTurn = (x: number, z: number, r: number): [number, number] => { for (let i = 0; i < (r & 3); i++) [x, z] = [-z, x]; return [x, z] }

/** Launches, sets down and looks after everything that moves. Only the host runs one. */
export class Fleet {
  constructor(private s: Session) {}
  get w() { return this.s.world }
  get rigs() { return this.s.rigs }
  private say(p: Player, text: string) { this.s.tell(p, { t: 'chat', kind: 'info', from: '', text, own: true }) }
  private no(p: Player, text: string) { this.s.tell(p, { t: 'refused', text }) }
  get allowed() { return this.s.game.rules.vehicles !== false && this.w.scale === 1 }

  request(p: Player, m: any, rank: number) {
    if (rank < 1 || (this.s.env.locked && rank < 2)) return this.no(p, 'Only builders can do that')
    switch (m.op) {
      case 'launch': return this.launch(p, [m.x | 0, m.y | 0, m.z | 0], m.name)
      case 'dock': { const r = this.rigs.get(m.id | 0); if (r) this.dock(p, this.rigs.root(r)); return }
      case 'name': { const r = this.rigs.get(m.id | 0); if (r) { r.name = String(m.name ?? '').slice(0, 40); this.tell(r) } return }
      case 'cfg': { const r = this.rigs.get(m.id | 0); if (r && m.cfg && typeof m.cfg === 'object' && JSON.stringify(m.cfg).length < 4000) { r.cfg = { ...r.cfg, ...m.cfg }; this.tell(r) } return }
    }
  }
  left(p: Player) { for (const r of this.rigs) if (r.owner === p.pid) { r.owner = 0; this.tell(r) } }
  /** Tells everyone what is written about a rig. */
  tell(r: Rig) { this.s.all({ t: 'rig', r: r.save(), own: r.owner }) }

  /** Where the first corner of a new rig goes in the yard. */
  corner(id: number, wide: number, deep: number): V3 { const [x, z] = slotAt(id); return [x + CORNER + (wide <= 24 ? 4 : 0), FLOOR, z + CORNER + (deep <= 24 ? 4 : 0)] }

  launch(p: Player, at: V3, name?: string): Rig | null {
    if (!this.allowed) { this.no(p, this.w.scale === 1 ? 'Vehicles are turned off in this world' : 'Vehicles need full-size blocks'); return null }
    if (defOf(this.w.get(...at)).key !== 'helm' || this.rigs.at(at[0], at[2])) return null
    const f = gather(this.w, this.s.meta, [at])
    if (f.over) { this.no(p, TOO[f.over]); return null }
    return this.lift(f.cells, f.box, { kind: 'craft', name, by: p.name })
  }
  /** Takes cells out of the world and makes a rig of them, standing exactly where they stood. */
  lift(cells: number[], box: number[], o: Partial<RigSave>, more: { [k: string]: unknown } = {}): Rig | null {
    const id = this.rigs.free(); if (!id) return null
    const c = this.corner(id, box[3] - box[0], box[5] - box[2]), d: V3 = [c[0] - box[0], c[1] - box[1], c[2] - box[2]]
    const water = refill(this.w, cells, box as [number, number, number, number, number, number])
    const x = carry(this.w, this.s.meta, cells, (a, b, e) => [a + d[0], b + d[1], e + d[2]], 0, water.leave)
    for (const q of water.also) if (!x.cells.has(...q)) x.cells.set(...q, B.water)
    const mid: V3 = [(box[0] + box[3]) / 2, (box[1] + box[4]) / 2, (box[2] + box[5]) / 2], pv: V3 = o.pv ?? [mid[0] + d[0], mid[1] + d[1], mid[2] + d[2]]
    const r: RigSave = { id, kind: 'craft', q: [...NOTURN], ...o, pv, p: o.p ?? [pv[0] - d[0], pv[1] - d[1], pv[2] - d[2]] }
    this.s.shift({ add: [r], ...more }, x)
    return this.rigs.get(id) ?? null
  }

  /** Lines a vehicle up with the grid and turns it back into ordinary blocks. */
  dock(p: Player | null, r: Rig): boolean {
    const no = (t: string) => { if (p) this.no(p, t); return false }
    if (this.rigs.kids(r.id).length) return no('Something on it is still moving')
    if (len(r.v) > 1.5 || len(r.w) > 0.6) return no('It has to stand still first')
    if (spin(r.O, [0, 1, 0])[1] < 0.93) return no('It lies too crooked. Right it first.')
    const c = this.rigs.of(r); if (!c.n) return false
    const turn = quarter(r.O), first = c.mid(0), [fx, fz] = quarterTurn(first[0] - r.pv[0], first[2] - r.pv[2], turn), base: V3 = [r.P[0] + fx, r.P[1] + first[1] - r.pv[1], r.P[2] + fz]
    const put = (P: V3, x: number, y: number, z: number): V3 => { const [a, b] = quarterTurn(x + 0.5 - r.pv[0], z + 0.5 - r.pv[2], turn); return [Math.round(P[0] + a - 0.5), Math.round(P[1] + y + 0.5 - r.pv[1] - 0.5), Math.round(P[2] + b - 0.5)] }
    // The nearest spot where nothing is in the way: as it stands, then a little higher or to the side.
    let P: V3 | null = null
    for (const [i, j, k] of NUDGES) {
      const q: V3 = [r.P[0] + Math.floor(base[0]) + 0.5 - base[0] + i, r.P[1] + Math.round(base[1] - 0.5) + 0.5 - base[1] + j, r.P[2] + Math.floor(base[2]) + 0.5 - base[2] + k]
      let free = true
      for (let n = 0; n < c.n && free; n++) { const t = put(q, ...c.pos(n)); free = this.w.inside(...t) && t[1] > 0 && t[1] < WY && this.w.has(t[0], t[2]) && (soft(this.w.get(...t)) || !!FLUID[this.w.get(...t)]) }
      if (free) { P = q; break }
    }
    if (!P) return no('There is something in the way')
    const cells = Array.from({ length: c.n }, (_, i) => posKey(...c.pos(i))), x = carry(this.w, this.s.meta, cells, (a, b, e) => put(P!, a, b, e), turn)
    this.dry(r, x, P, put)
    const h = -turn * Math.PI / 4
    this.s.shift({ gone: [r.id], at: { p: P, q: [0, Math.sin(h), 0, Math.cos(h)] } }, x)
    return true
  }
  /** Keeps the water out of rooms it could not reach. Filled in with the floating of hulls. */
  dry: (r: Rig, x: Shift, P: V3, put: (P: V3, x: number, y: number, z: number) => V3) => void = () => {}

  private emptyT = 0
  step(dt: number) {
    if ((this.emptyT += dt) < 1) return
    this.emptyT = 0
    for (const r of [...this.rigs]) if (!this.rigs.of(r).n) this.s.all({ t: 'unrig', id: r.id })
  }
}
const NUDGES: V3[] = [[0, 0, 0], [0, 1, 0], [1, 0, 0], [0, 0, 1], [1, 0, 1], [1, 1, 0], [0, 1, 1], [1, 1, 1], [0, 2, 0], [0, -1, 0]]
export { keyPos, SOLID }
