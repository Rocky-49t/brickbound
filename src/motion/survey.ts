import { blocks, CURRENT, defOf, LIQUID, TURNS } from '../content/blocks'
import { keyPos, posKey, slotAt, World } from '../engine/world'
import { BatchBuilder } from '../engine/world'
import type { Meta, MetaMap } from '../net/codec'
import { GIVES, SMALL } from '../works/power'
import { combine } from './census'
import { BLADE, PULL, Drive, UNIT } from './drive'
import { turnMeta } from './gather'
import { spunOn } from './groups'
import { add, dot, mul, sub, type V3 } from './math'
import { GRAVITY } from './physics'
import { CORNER, FLOOR, Rigs, type Rig } from './rigs'
import { cargo, WATER } from './weights'

export interface Note { k: 'good' | 'info' | 'bad'; t: string }
/** What one can say about a vehicle before it is launched, or while it is one. Places are real ones. */
export interface Survey {
  n: number; kg: number; size: V3
  notes: Note[]
  /** Centre of weight, of lift, and of the push of the water. */
  com: V3; lift: V3 | null
  /** How deep it sits in water, and the box in which the water line runs. */
  deep: number | null; line: { x0: number; z0: number; x1: number; z1: number; y: number } | null
  /** Where something pushes, and which way. */
  thrust: { at: V3; dir: V3 }[]
  kind: Drive['kind']
  /** Units given and wanted at full power. */
  give: number; need: number
}
const T = (kg: number) => (kg >= 10000 ? `${Math.round(kg / 1000)} tons` : kg >= 1000 ? `${Math.round(kg / 100) / 10} tons` : `${Math.round(kg)} kg`)
const N = (v: number) => (Math.round(v * 10) / 10).toString()

/** Copies cells into a small world of their own, so that a build can be judged as if it had been launched. */
export function mock(w: World, meta: MetaMap, cells: number[], box: number[]): { w: World; meta: MetaMap; rigs: Rigs; r: Rig; off: V3 } {
  const W = new World(), rigs = new Rigs(W, (x, y, z) => cargo(M.get(posKey(x, y, z)))), [sx, sz] = slotAt(1), off: V3 = [sx + CORNER - box[0], FLOOR - box[1], sz + CORNER - box[2]], b = new BatchBuilder(), M: MetaMap = new Map()
  for (let x = (sx + CORNER - 32) >> 5; x <= (sx + CORNER + box[3] - box[0] + 32) >> 5; x++) for (let z = (sz + CORNER - 32) >> 5; z <= (sz + CORNER + box[5] - box[2] + 32) >> 5; z++) W.clear(x, z)
  W.fineAt = (x, y, z) => w.fineAt(x - off[0], y - off[1], z - off[2])
  for (const k of cells) { const p = keyPos(k), m = meta.get(k); b.set(p[0] + off[0], p[1] + off[1], p[2] + off[2], w.get(...p)); if (m) M.set(posKey(p[0] + off[0], p[1] + off[1], p[2] + off[2]), turnMeta(m, 0) as Meta) }
  W.apply(b.build())
  const pv: V3 = [(box[0] + box[3]) / 2 + off[0], (box[1] + box[4]) / 2 + off[1], (box[2] + box[5]) / 2 + off[2]]
  const r = rigs.add({ id: 1, kind: 'craft', pv, p: sub(pv, off), q: [0, 0, 0, 1] }); rigs.of(r)
  return { w: W, meta: M, rigs, r, off }
}

/** Judges a vehicle. `drive` is given where it already is one. */
export function survey(w: World, meta: MetaMap, rigs: Rigs, r: Rig, drive?: Drive, joined?: (k: number) => boolean): Survey {
  const d = drive ?? new Drive(r, w, rigs, (k) => meta.get(k)?.cfg, (q, p, axis) => spunOn(w, meta, rigs, q, p, axis))
  d.scan()
  const fam = rigs.family(r), C = rigs.of(r), all = combine(fam.map((q) => ({ c: rigs.of(q), at: (p: V3): V3 => (q === r ? p : r.local(...q.real(...p))) }))), kg = all.mass, com = all.com, n = fam.reduce((a, q) => a + rigs.of(q).n, 0), size = d.size, notes: Note[] = [], good = (t: string) => notes.push({ k: 'good', t }), bad = (t: string) => notes.push({ k: 'bad', t }), say = (t: string) => notes.push({ k: 'info', t })
  const list = (...k: string[]) => fam.flatMap((q) => { const c = rigs.of(q); return c.list(...k).map((i) => ({ q, i, k: posKey(...c.pos(i)), key: defOf(c.st[i]).key })) })
  // ---- power
  const eng = d.engines.map((e) => defOf(w.get(...keyPos(e.k))).key), give = eng.reduce((a, k) => a + (GIVES[k] ?? 0), 0), was = d.ctl; d.ctl = { gas: 1, steer: 0, up: 1, brake: 0, roll: 0, aim: null, driver: true }; d.demand(); const need = [...d.wants.values()].reduce((a, v) => a + v, 0); d.ctl = was; if (drive) d.demand()
  const wheels = d.wheels.length, props = d.props.filter((p) => p.kind !== 'rotor'), wings = d.wings.length, hull = d.hull, kind: Drive['kind'] = wings >= 4 && d.props.length ? 'air' : hull.hot > 8 ? 'ship' : wheels ? 'land' : d.props.length || hull.rooms.length ? 'water' : 'none'
  // ---- floating: how high the water would stand, lying level
  let deep: number | null = null, line: Survey['line'] = null; const y0 = C.box[1], H = C.box[4] - C.box[1]
  if (hull.bulkN) {
    const at = (l: number, air: (i: number) => boolean) => { let v = 0; for (let i = 0; i < hull.bulkN; i++) { if (!air(i)) continue; const s = l - hull.bulk[i * 4 + 1] + 0.5; if (s > 0) v += hull.bulk[i * 4 + 3] * Math.min(1, s) } return v }
    const find = (air: (i: number) => boolean) => { let lo = y0, hi = y0 + H + 0.01; if (at(hi, air) * WATER < kg) return null; for (let i = 0; i < 30; i++) { const l = (lo + hi) / 2; if (at(l, air) * WATER < kg) lo = l; else hi = l } return hi }
    // Rooms whose edge goes under fill up; what is left has to carry it all.
    const lost = new Set<number>(); let l: number | null = null, leak = ''
    const room = (i: number) => hull.roomAt(Math.floor(hull.bulk[i * 4]), Math.floor(hull.bulk[i * 4 + 1]), Math.floor(hull.bulk[i * 4 + 2]))
    for (let round = 0; round <= hull.rooms.length; round++) {
      l = find((i) => !lost.has(room(i))); if (l === null) break
      const wet = hull.rooms.findIndex((q, i) => { if (lost.has(i + 1)) return false; let lo = 1e9; for (let j = 1; j < q.rim.length; j += 3) lo = Math.min(lo, q.rim[j]); return lo + y0 < l! - 0.02 })
      if (wet < 0) break
      lost.add(wet + 1); leak = 'edge'
    }
    const boat = kind === 'water' || kind === 'none' && hull.rooms.length > 0 || props.some((p) => p.kind === 'paddle')
    if (l !== null) {
      deep = l - y0; line = { x0: C.box[0], x1: C.box[3], z0: C.box[2], z1: C.box[5], y: l }
      const edge = Math.min(...hull.rooms.filter((_, i) => !lost.has(i + 1)).flatMap((q) => { const o: number[] = []; for (let j = 1; j < q.rim.length; j += 3) o.push(q.rim[j]); return o })) + y0 - l
      if (boat || (hull.rooms.length && kind !== 'land' && kind !== 'ship')) { if (lost.size) bad(`Water runs into ${lost.size > 1 ? `${lost.size} rooms` : 'it'}, but it stays afloat, ${N(deep)} deep.`); else good(`Floats ${N(deep)} deep${Number.isFinite(edge) ? `. Its edge stays ${N(edge)} above the water` : ''}.`) } else if (kind !== 'ship') say(`Floats ${N(deep)} deep.`)
    } else if (boat) bad(leak || hull.rooms.length ? `Sinks: ${T(kg - hull.total * WATER > 0 ? kg - hull.total * WATER : kg - at(y0 + H, (i) => !lost.has(room(i))) * WATER)} too heavy. Make the hull higher or wider, or use lighter blocks.` : 'Sinks: there is no space inside that keeps the water out.')
  }
  // ---- air
  let lift: V3 | null = null
  if (kind === 'air') {
    let X: V3 = [0, 0, 0], a = 0; for (const q of d.wings) { const s = Math.abs(q.n[1]); if (s < 0.5) continue; X = add(X, mul(q.r === r ? q.p : r.local(...q.r.real(...q.p)), s)); a += s } if (a) lift = mul(X, 1 / a)
    const off = Math.sqrt((kg * GRAVITY) / Math.max(1, a * 215 * 0.24)), P = Math.min(give || 0, need) * UNIT * PULL, push = (V: number) => Math.min(P / (V + 9), d.props.reduce((s, p) => s + p.blades * BLADE, 0)), drag = (V: number) => 1.7 * d.face[2] * V * V + a * 215 * V * V * 0.012; let top = 0; while (top < 45 && push(top) > drag(top)) top += 0.5
    if (a < 4) bad('The wings stand upright. They need to lie flat to carry it.')
    else if (top < off) bad(give ? `Too heavy to fly: it takes off at ${Math.round(off)} blocks a second and only gets to ${Math.round(top)}. More wings, more power or less weight.` : 'Nothing drives the propellers.')
    else { good(`Takes off at about ${Math.round(off)} blocks a second, after ${Math.round((kg * off * off) / 2 / Math.max(1, push(off * 0.7) - drag(off * 0.7)))} blocks. Top speed about ${Math.round(top)}.`) }
    if (lift) { const x = dot(sub(com, lift), d.fwd), s = dot(sub(com, lift), d.side); if (x < -size[2] * 0.09 - 0.4) bad(`Tail-heavy: the weight lies ${N(-x)} blocks behind the wings.`); else if (x > size[2] * 0.2 + 1) bad(`Nose-heavy: the weight lies ${N(x)} blocks ahead of the wings.`); else good('Weight and wings are in balance.'); if (Math.abs(s) > size[0] * 0.08 + 0.3) bad(`Leans to the ${s > 0 ? 'right' : 'left'}: one side is heavier.`) }
    if (!d.flaps.some((f) => f.pitch)) bad('No flap at the tail to lift the nose.'); if (!d.flaps.some((f) => f.yaw) && !d.flaps.some((f) => f.roll)) bad('Nothing steers this in the air. Add flaps to the wings or an upright one to the tail.')
    if (!wheels && !hull.rooms.length && deep === null) say('It has no wheels to roll on.')
  }
  if (kind === 'ship') {
    lift = [...hull.hotAt]; const can = hull.hot * 135, burn = d.burners.length * 170
    if (can < kg) bad(`Too heavy: the balloon carries ${T(can)}, it weighs ${T(kg)}. About ${Math.ceil((kg - can) / 135)} more blocks of balloon.`); else good(`The balloon carries ${T(can)} and it weighs ${T(kg)}.`)
    const want = Math.ceil(kg / 135 / 170 * 1.15); if (d.burners.length < want) bad(`${d.burners.length ? `Needs ${want} burners, has ${d.burners.length}` : `Needs ${want} burner${want > 1 ? 's' : ''} to heat the balloon`}.`); void burn
    if (!d.props.length) say('Without a propeller it only goes up and down.')
  }
  // ---- wheels
  if (wheels && kind !== 'air') {
    const dr = d.wheels.filter((q) => q.drives), P = Math.min(give, need) * UNIT * 0.85, rest = (V: number) => 11 * d.face[2] * V * V + kg * GRAVITY * 0.012; let top = 0; while (top < 45 && P && Math.min(P / Math.max(3.5, top), kg * GRAVITY * 0.9) > rest(top)) top += 0.5
    if (!give) say(d.sails.length ? `${d.sails.length} blocks of sail move it.` : 'No engine: it rolls only when something pulls it.'); else if (!dr.length) bad('No wheel is driven.'); else good(`Top speed on a road about ${Math.round(top)} blocks a second.`)
    if (give && !d.wheels.some((q) => q.steers || q.track || q.rail)) bad('No wheel steers.')
    const f = d.wheels.map((q) => dot(sub(q.r === r ? q.p : r.local(...q.r.real(...q.p)), com), d.fwd)), s = d.wheels.map((q) => dot(sub(q.r === r ? q.p : r.local(...q.r.real(...q.p)), com), d.side))
    const rail = d.wheels.some((q) => q.rail); if (!rail && (Math.min(...f) > 0 || Math.max(...f) < 0 || Math.min(...s) > 0 || Math.max(...s) < 0)) bad('The weight lies outside its wheels: it tips over.')
    const low = Math.min(...d.wheels.map((q) => (q.r === r ? q.p[1] : r.local(...q.r.real(...q.p))[1]) - q.R)); if (!rail && low > y0 + 0.02) say('Something hangs lower than the wheels and may scrape along the ground.')
  }
  if (kind === 'water' && deep !== null) {
    const P = Math.min(give, need) * UNIT * 0.8, slim = 0.05 + 0.24 * Math.max(0.1, Math.min(1.2, size[0] / Math.max(1, size[2]))); let top = 0; while (top < 45 && P / (top + 4) > 500 * slim * size[0] * deep * top * top + (kg / 1000) * 45 * top) top += 0.5
    if (d.sails.length) good(`${d.sails.length} blocks of sail move it, best with the wind from the side or from behind.`); if (d.props.length && give) good(`Top speed about ${Math.round(top)} blocks a second.`); else if (!d.props.length && !d.sails.length) say('Nothing drives it. A hub with blades below the water line pushes it, or upright slabs of wool as sails.')
    const side = dot(sub(com, [(C.box[0] + C.box[3]) / 2, com[1], (C.box[2] + C.box[5]) / 2]), d.side); if (Math.abs(side) > size[0] * 0.1 + 0.2) bad(`Heavier on the ${side > 0 ? 'right' : 'left'}: it will lie at an angle.`)
  }
  if (d.props.length && !give) bad('There is no engine for its propellers.')
  if (give && need > give * 1.15) say(`Its engines give ${Math.round(give)} of the ${Math.round(need)} units it could use.`)
  if (!list('seat').length) say('There is no seat to drive it from.')
  if (kind === 'none' && !hull.rooms.length) say('Nothing on it makes it go.')
  // ---- what is not joined
  if (n > SMALL) {
    const loose = (joined ? list('wheel', 'hub', 'burner', 'pump', 'winch', 'drill_head').filter((q) => (d.wants.has(q.k) || q.key !== 'hub') && !joined(q.k)) : []); if (loose.length) bad(`${loose.length === 1 ? 'One machine is' : `${loose.length} machines are`} not joined to an engine. Above ${SMALL} blocks, shafts or power cables have to lead there.`); else say(`With more than ${SMALL} blocks, power needs shafts or cables, and fuel needs pipes.`)
  }
  if (eng.includes('combustion_engine') && !list('tank').length) bad('No tank for the fuel.')
  if (eng.includes('motor') && !list('battery').length && !eng.some((k) => k !== 'motor')) bad('No battery for the motor.')
  const R = (p: V3) => r.real(...p)
  return { n, kg, size: [...size], notes, com: R(com), lift: lift && R(lift), deep, line: line && (() => { const a = R([line!.x0, line!.y, line!.z0]), b = R([line!.x1, line!.y, line!.z1]); return { x0: a[0], z0: a[2], x1: b[0], z1: b[2], y: a[1] } })(), thrust: d.props.map((p) => ({ at: p.r.real(...p.p), dir: p.kind === 'prop' ? d.fwd : p.kind === 'rotor' ? [0, 1, 0] : d.fwd })), kind, give, need }
}
export { blocks, CURRENT, LIQUID, TURNS, T as tons }
