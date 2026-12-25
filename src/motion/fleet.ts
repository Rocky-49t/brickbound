import { B, defOf, FLUID, SOLID } from '../content/blocks'
import { BatchBuilder, keyPos, posKey, slotAt, WY } from '../engine/world'
import { soft } from '../game/placing'
import type { Player, Session } from '../net/session'
import { carry, gather, loose, MOST, natural, part, refill, soil, WIDEST, type Shift } from './gather'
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
  private no(p: Player, text: string) { this.s.tell(p, { t: 'note', text }) }
  get allowed() { return this.s.game.rules.vehicles !== false && this.w.scale === 1 }

  request(p: Player, m: any) {
    if (!this.s.may(p)) return this.no(p, 'Only builders can do that')
    switch (m.op) {
      case 'launch': return this.launch(p, [m.x | 0, m.y | 0, m.z | 0], m.name, Array.isArray(m.box) && m.box.length === 6 ? m.box.map(Number) : undefined, typeof m.tag === 'string' ? m.tag.slice(0, 40) : undefined)
      // Taking back what was placed ready to go.
      case 'untag': { for (const r of [...this.rigs]) if (m.tag && r.cfg.tag === m.tag && !r.parent) this.remove(r); return }
      case 'dock': { const r = this.rigs.get(m.id | 0); if (r) this.dock(p, this.rigs.root(r)); return }
      case 'right': { const r = this.rigs.get(m.id | 0); if (r) this.right(p, this.rigs.root(r)); return }
      case 'mend': { const r = this.rigs.get(m.id | 0); if (r && Array.isArray(m.k)) this.s.crashes.mend(r, m.k.slice(0, 200).map(Number)); return }
      case 'remove': { const r = this.rigs.get(m.id | 0); if (r) this.remove(this.rigs.root(r)); return }
      case 'name': { const r = this.rigs.get(m.id | 0); if (r) { r.name = String(m.name ?? '').slice(0, 40); this.tell(r) } return }
      case 'cfg': { const r = this.rigs.get(m.id | 0); if (r && m.cfg && typeof m.cfg === 'object' && !('lost' in m.cfg) && JSON.stringify(m.cfg).length < 4000) { r.cfg = { ...r.cfg, ...m.cfg }; this.tell(r) } return }
    }
  }
  left(p: Player) { this.stand(p); for (const r of this.rigs) if (r.owner === p.pid) { r.pilot = 0; this.give(r, 0) } }
  /** Goes on from where its driver last said it was. */
  back(r: Rig) { const h = r.heard[r.heard.length - 1]; if (h) { r.p = [...h.p]; r.q = [...h.q]; r.heard = []; this.rigs.place(r) } }
  /** Hands a vehicle to someone else's computer, or back to the host's. */
  give(r: Rig, pid: number, by = 0) { if (r.owner === pid && r.towed === by) return; r.towed = by; if (r.owner && r.owner !== this.s.pid) this.back(r); r.owner = pid; r.still = 0; this.tell(r) }

  // ------------------------------------------------------------ seats
  sit(p: Player, x: number, y: number, z: number) {
    const k = posKey(x, y, z), S = this.s, s = this.w.get(x, y, z); if (defOf(s).key !== 'seat') return
    const at = this.rigs.real(x + 0.5, y + 0.5, z + 0.5); if (Math.hypot(at[0] - p.x, at[1] - p.y - 0.9, at[2] - p.z) > 12) return
    for (const [q, e] of S.seats) if (e === k && q !== p.pid) return this.no(p, 'Someone is sitting there')
    this.stand(p, true); S.seats.set(p.pid, k); S.tellSeats()
    const r = this.rigs.at(x, z); if (r) { this.lead(this.rigs.root(r)); if (S.meta.get(k)?.cfg?.role === 'driver') { if (!this.allowed) this.no(p, 'Vehicles are turned off in this world'); else if (!S.may(p)) this.no(p, 'You can ride along. Only builders can drive') } }
    S.works.signals?.touch(k)
  }
  /** Throws out whoever sits there. */
  eject(k: number) { for (const [pid, q] of [...this.s.seats]) { const p = q === k && this.s.players.get(pid); if (p) { this.stand(p, true); this.s.tellSeats(pid) } } }
  stand(p: Player, quiet = false) {
    const S = this.s, k = S.seats.get(p.pid); if (k === undefined) return
    S.seats.delete(p.pid); S.works.signals?.press(k, 0); S.works.signals?.touch(k); if (!quiet) S.tellSeats()
    const o = keyPos(k), r = this.rigs.at(o[0], o[2]); if (r) this.lead(this.rigs.root(r))
  }
  /** Finds out who drives: whoever sits in the driver's seat, or else the first one aboard whose seat allows it. */
  lead(r: Rig) {
    if (r.kind === 'part') return
    const S = this.s, l: [number, string][] = []
    for (const [pid, k] of S.seats) { const o = keyPos(k), q = this.rigs.at(o[0], o[2]), p = S.players.get(pid); if (q && p && S.may(p) && this.rigs.root(q) === r) l.push([pid, String(S.meta.get(k)?.cfg?.role ?? '')]) }
    const d = l.find((e) => e[1] === 'driver') ?? l.find((e) => e[0] === r.owner && !e[1]) ?? l.find((e) => !e[1]) ?? l.find((e) => e[1] === 'eject')
    r.pilot = this.allowed ? d?.[0] ?? 0 : 0; const all = S.ties.chain(r)
    if (all.length < 2) return this.give(r, r.pilot)
    // Things that hang together are moved by one computer: that of whoever drove first.
    const first = all.find((q) => q.pilot && q.owner === q.pilot && !q.towed) ?? all.find((q) => q.pilot); for (const q of all) this.give(q, first?.pilot ?? 0, first && q !== first ? first.id : 0)
  }
  /** Tells everyone what is written about a rig. */
  tell(r: Rig) { this.s.all({ t: 'rig', r: r.save(), own: r.owner, tow: r.towed }) }

  /** Where the first corner of a new rig goes in the yard. */
  corner(id: number, wide: number, deep: number): V3 { const [x, z] = slotAt(id); return [x + CORNER + (wide <= 24 ? 4 : 0), FLOOR, z + CORNER + (deep <= 24 ? 4 : 0)] }

  /** `box` keeps it from taking along what lies outside, `tag` marks it, to be found again. */
  launch(p: Player, at: V3, name?: string, box?: number[], tag?: string): Rig | null {
    if (!this.allowed) { this.no(p, this.w.scale === 1 ? 'Vehicles are turned off in this world' : 'Vehicles need full-size blocks'); return null }
    if (defOf(this.w.get(...at)).key !== 'helm' || this.rigs.at(at[0], at[2])) return null
    const f = gather(this.w, this.s.meta, [at], box ? { stop: (x, y, z) => x < box[0] || y < box[1] || z < box[2] || x >= box[3] || y >= box[4] || z >= box[5] } : {})
    if (f.over) { this.no(p, TOO[f.over]); return null }
    const left = this.behind(f.cells, f.box), r = this.lift(f.cells, f.box, { kind: 'craft', name, by: p.name, cfg: { whole: f.cells.length, ...(tag ? { tag } : {}) } })
    if (r) this.s.works.drafts.gone(f.cells)
    if (r && left && !box) this.no(p, `${left === 1 ? 'One block touches' : `${left} blocks touch`} nothing on it and ${left === 1 ? 'stays' : 'stay'} behind`)
    return r
  }
  /** Blocks in the midst of it that are not joined to anything. */
  private behind(cells: number[], box: number[]): number {
    if ((box[3] - box[0]) * (box[4] - box[1]) * (box[5] - box[2]) > 40000) return 0
    const own = new Set(cells); let n = 0
    for (let y = box[1]; y < box[4]; y++) for (let z = box[2]; z < box[5]; z++) for (let x = box[0]; x < box[3]; x++) { const s = this.w.get(x, y, z); if (s && !own.has(posKey(x, y, z)) && loose(s) && SOLID[s] && !natural(this.w, x, y, z) && !soil(this.w, x, y, z, s)) n++ }
    return n > 40 ? 0 : n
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

  /** Puts a vehicle back on its feet, where it lies. */
  right(p: Player | null, r: Rig) {
    if (len(r.v) > 3) { if (p) this.no(p, 'It has to stand still first'); return }
    if (r.owner && r.owner !== this.s.pid) this.back(r)
    const lean = 1 - spin(r.O, [0, 1, 0])[1], y = Math.atan2(2 * (r.O[3] * r.O[1] + r.O[0] * r.O[2]), 1 - 2 * (r.O[1] ** 2 + r.O[0] ** 2)), h = (r.box[4] - r.box[1]) / 2, w = Math.hypot(r.box[3] - r.box[0], r.box[5] - r.box[2]) / 2
    r.p = [r.P[0], r.P[1] + (lean > 0.02 ? Math.max(0.6, Math.min(w, h * 1.2)) : 0.6), r.P[2]]; r.q = [0, Math.sin(y / 2), 0, Math.cos(y / 2)]; r.v = [0, 0, 0]; r.w = [0, 0, 0]; r.heard = []; r.still = 0; this.rigs.settle(); this.tell(r)
  }
  /** Lines a vehicle up with the grid and turns it back into ordinary blocks. */
  dock(p: Player | null, r: Rig): boolean {
    const no = (t: string) => { if (p) this.no(p, t); return false }
    if (this.rigs.kids(r.id).length && !this.s.works.movers?.fold(r)) return no('Something on it is still moving')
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
    this.dry(r, x, P, put); part(this.w, this.s.meta, x)
    const h = -turn * Math.PI / 4
    this.s.shift({ gone: [r.id], at: { p: P, q: [0, Math.sin(h), 0, Math.cos(h)] } }, x)
    return true
  }
  /** Takes a vehicle and all that moves on it out of the world. */
  remove(r: Rig) {
    const all = this.rigs.family(r), b = new BatchBuilder(this.w), meta: [number, null][] = []
    for (const [pid, k] of [...this.s.seats]) { const o = keyPos(k), q = this.rigs.at(o[0], o[2]), p = this.s.players.get(pid); if (p && q && all.includes(q)) this.stand(p) }
    for (const q of all) { const c = this.rigs.of(q); for (let i = 0; i < c.n; i++) { const p = c.pos(i); b.set(...p, 0); const k = posKey(...p); if (this.s.meta.has(k)) meta.push([k, null]) } }
    this.s.shift({ gone: all.map((q) => q.id) }, { cells: b, meta, to: new Map() })
  }
  /** Keeps the water out of rooms that were dry, and leaves it in those it had got into. */
  private dry(r: Rig, x: Shift, P: V3, put: (P: V3, x: number, y: number, z: number) => V3) {
    const h = this.s.works.drive(r).hull; h.build(this.w, r, this.rigs.of(r))
    for (const q of h.rooms) for (let i = 0; i < q.cells.length; i += 3) {
      const a: V3 = [q.cells[i] + h.span.o[0], q.cells[i + 1] + h.span.o[1], q.cells[i + 2] + h.span.o[2]], t = put(P, ...a); if (x.cells.has(...t)) continue
      const s = this.w.get(...t), dry = h.dry(...a); if (dry && FLUID[s] === 1) x.cells.set(...t, 0); else if (!dry && !s) x.cells.set(...t, B.water)
    }
  }

  private emptyT = 0
  private could = ''
  step(dt: number) {
    // When a world rule or somebody's role changes, whoever drives lets go of the wheel or takes it again.
    const can = `${this.allowed}` + [...this.s.seats.keys()].filter((pid) => { const p = this.s.players.get(pid); return p && !this.s.may(p) }).join()
    if (this.could !== can) {
      this.could = can
      for (const r of [...this.rigs]) { const was = r.pilot; this.lead(r); const p = was && !r.pilot && this.s.seats.has(was) && this.s.players.get(was); if (p) this.no(p, this.allowed ? 'You can ride along. Only builders can drive' : 'Vehicles are turned off in this world') }
    }
    if ((this.emptyT += dt) < 1) return
    this.emptyT = 0; this.s.crashes.tidy(1)
    for (const r of [...this.rigs]) {
      if (!this.rigs.of(r).n) { this.s.all({ t: 'unrig', id: r.id }); continue }
      // Whatever has been built onto a vehicle belongs to it from then on.
      if (r.kind === 'craft') { const n = this.rigs.family(r).reduce((a, q) => a + q.count, 0); if (n > Number(r.cfg.whole ?? 0)) { const first = !r.cfg.whole; r.cfg.whole = n; if (!first) this.tell(r) } }
    }
  }
}
const NUDGES: V3[] = [[0, 0, 0], [0, 1, 0], [1, 0, 0], [0, 0, 1], [1, 0, 1], [1, 1, 0], [0, 1, 1], [1, 1, 1], [0, 2, 0], [0, -1, 0]]
export { keyPos, SOLID }
