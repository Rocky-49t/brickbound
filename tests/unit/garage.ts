import { keyPos, posKey } from '../../src/engine/world'
import { REST, type Ctl } from '../../src/motion/drive'
import { len, norm, spin, sub, type V3 } from '../../src/motion/math'
import type { Rig } from '../../src/motion/rigs'
import { KEYS } from '../../src/works/signals'
import { board, place } from './presetkit'

export const upright = (r: Rig) => spin(r.O, [0, 1, 0])[1]
/** Puts somebody into the seat at a place, and lets them look around, click, and press keys. They stay in it wherever it goes. */
export function man(k: Awaited<ReturnType<typeof place>>['k'], at: V3, pid = 1) {
  if (!k.s.players.get(pid)) k.s.players.set(pid, { ...k.who, pid, name: 'Player ' + pid }); const p = k.s.players.get(pid)!, mid = (c: V3, up: number): V3 => { const q = c.map((v, i) => v + (i === 1 ? up : 0.5)) as V3, r = k.rigs.at(c[0], c[2]); return r ? r.real(...q) : q }, set = (q: V3, flags: number) => Object.assign(p, { x: q[0], y: q[1], z: q[2], flags })
  if (k.s.seats.get(pid) !== posKey(...at)) { set(mid(at, 0.5), 0); k.fleet.sit(p, ...at) } if (k.s.seats.get(pid) !== posKey(...at)) throw new Error('Cannot sit there: ' + k.s.said.at(-1))
  const eye = () => { const a = mid(keyPos(k.s.seats.get(pid)!) as V3, 0.3); set(a, 2048); return [a[0], a[1] + 1.2, a[2]] as V3 }
  const look = (to: V3) => { const o = eye(), d = sub(to, o); k.works.arms!.aim(p, { o, d: norm(d), n: len(d) }) }, click = (l: string) => { let m = 0; for (const q of l.split(' ').filter((q) => q)) m |= 1 << KEYS.indexOf(q as (typeof KEYS)[number]); k.works.signals!.press(k.s.seats.get(pid)!, m); k.works.arms!.press(pid, m) }
  return { p, look, aim: (to: V3, sec: number) => k.go(sec, () => look(to)), click, tap: (l: string, sec = 0.3) => { click(l); k.go(sec); click(''); k.go(0.1) }, leave: () => k.fleet.stand(p) }
}
/** Places a vehicle from the library ready to go, as the editor does. */
export async function garage(id: string, o: Parameters<typeof place>[1] = {}) {
  const q = await place(id, { now: true, ...o }), k = q.k, c = q.clip, at = q.real(...(c.from as [number, number, number])), box = [Math.min(at[0], at[0]), at[1], at[2], at[0] + c.size[0], at[1] + c.size[1], at[2] + c.size[2]]
  const helms: [number, number, number][] = []; for (let y = box[1]; y < box[4]; y++) for (let z = box[2]; z < box[5]; z++) for (let x = box[0]; x < box[3]; x++) if (k.key(x, y, z) === 'helm') helms.push([x, y, z])
  const names = helms.map((h) => String(k.meta.get(posKey(...h))?.cfg?.name ?? ''))
  let solid = 0; for (const s of c.data) if (s !== 0 && s !== 0xffff) solid++
  const rigs = helms.map((h, i) => { const r = k.fleet.launch(k.who, h, names[i] || id, box); if (!r) throw new Error('Not launched: ' + k.s.said.at(-1)); return r })
  const left: string[] = []; for (let y = box[1]; y < box[4]; y++) for (let z = box[2]; z < box[5]; z++) for (let x = box[0]; x < box[3]; x++) if (y >= 64 && k.w.get(x, y, z)) left.push(`${k.key(x, y, z)}@${x - at[0] + c.from![0]},${y - at[1] + c.from![1]},${z - at[2] + c.from![2]}`)
  let r = rigs[0]; const count = rigs.reduce((n, a) => n + k.rigs.of(a).n, 0)
  /** Sits down at the wheel of one of them. */
  const drive = (n = r) => { r = n; board(q, r); k.go(0.1); return k.works.drive(r) }
  const ctl = (c: Partial<Ctl> = {}) => Object.assign(k.s.ctl, REST, { driver: true, brake: 0 }, c)
  const seat = () => k.s.seats.get(1)!
  /** Holds keys down for a while. */
  const keys = (l: string, sec = 0.3) => { let m = 0; for (const e of l.split(' ')) { const i = KEYS.indexOf(e as (typeof KEYS)[number]); if (i < 0) throw new Error('No key ' + e); m |= 1 << i } k.works.signals!.press(seat(), m); k.go(sec); k.works.signals!.press(seat(), 0); k.go(0.1) }
  /** Everything of one kind aboard, with what it is set to. */
  const find = (key: string, n = r) => { const l: { k: number; at: [number, number, number]; v: number; cfg: Record<string, unknown>; rig: Rig }[] = []; for (const f of k.rigs.family(n)) { const c = k.rigs.of(f); for (let i = 0; i < c.n; i++) { const p = c.pos(i) as [number, number, number]; if (k.key(...p) === key) l.push({ k: posKey(...p), at: p, v: k.w.get(...p) & 63, cfg: (k.meta.get(posKey(...p))?.cfg ?? {}) as Record<string, unknown>, rig: f }) } } return l }
  /** Where something stands seen from one of them, in the coordinates it was drawn in. */
  const seen = (p: [number, number, number], n = r) => n.local(...p).map((v: number, i: number) => v - n.box[i]) as [number, number, number]
  /** Puts somebody into a seat with a role of its own, the nth of them, and lets them look at a place and click. */
  const crew = (role: string, nth = 0, pid = 1, n = r) => {
    const e = find('seat', n).filter((f) => f.cfg.role === role)[nth]; if (!e) throw new Error('No seat for ' + role); return man(k, e.at, pid)
  }
  /** Whoever `drive` has put at the wheel, able to look, click and press keys. */
  const pilot = () => man(k, keyPos(seat()) as V3, 1)
  return { ...q, left, rigs, seen, solid, count, drive, ctl, keys, find, crew, pilot, keyPos, get r() { return r } }
}
type Kit = Awaited<ReturnType<typeof garage>>['k']
/** A lake or a sea, 14 deep, with its surface at 64. */
export const lake = (z0 = -170, x = 34, z1 = 40) => (k: Kit) => { for (let z = z1 - 40; z > z0 - 64; z -= 64) k.load(0, z, 5); k.build((p) => { for (let y = 50; y < 64; y++) for (let a = -x; a <= x; a++) for (let z = z0; z <= z1; z++) p(a, y, z, k.B.water) }) }
/** Ground that stays flat a long way ahead. */
export const field = (z0 = -200) => (k: Kit) => { for (let z = 0; z > z0 - 64; z -= 64) k.load(0, z, 5) }
