import { B, defOf } from '../../src/content/blocks'
import { posKey } from '../../src/engine/world'
import { ASSETS } from '../../src/game/editor/assets'
import { Painter, pasteClip, rotateClip, type V3 } from '../../src/game/editor/ops'
import '../../src/game/editor/presets'
import type { Rig } from '../../src/motion/rigs'
import { shop as kit } from './rigkit'

/** Places something from the library in an empty world, and gives its own coordinates a meaning there. */
export async function place(id: string, o: { seed?: number; turns?: number; at?: V3; /** Leaves everything as it was just placed. */ now?: boolean; before?: (k: Awaited<ReturnType<typeof kit>>) => void; /** A world to put it into, instead of an empty one. */ k?: Awaited<ReturnType<typeof kit>> } = {}) {
  const k = o.k ?? (await kit()), a = ASSETS.find((q) => q.id === id); if (!a) throw new Error('No asset ' + id)
  let c = a.make(o.seed ?? 0); const from = c.from!, size0 = c.size, turns = (o.turns ?? 0) & 3; for (let i = 0; i < turns; i++) c = rotateClip(c)
  const at: V3 = o.at ?? [0, 64, 0], org: V3 = [at[0] - (c.size[0] >> 1), at[1] - (c.sink ?? 0), at[2] - (c.size[2] >> 1)]
  k.load(at[0], at[2], 4); o.before?.(k)
  const p = new Painter(k.w, 'all', { x: false, z: false, rot: false, sx: 0, sz: 0 }), m = pasteClip(p, c, org); k.go(0.1)
  k.s.worldEdit(p.done()); k.s.worldMeta([...m, ...p.bits])
  /** From the drawing board into the world. */
  const real = (x: number, y: number, z: number): V3 => { let q: [number, number] = [x - from[0], z - from[2]], sz = [size0[0], size0[2]]; for (let i = 0; i < turns; i++) { q = [sz[1] - 1 - q[1], q[0]]; sz = [sz[1], sz[0]] } return [org[0] + q[0], org[1] + y - from[1], org[2] + q[1]] }
  const get = (x: number, y: number, z: number) => k.w.get(...real(x, y, z)), key = (x: number, y: number, z: number) => defOf(get(x, y, z)).key, id2 = (x: number, y: number, z: number) => posKey(...real(x, y, z))
  /** Throws a lever, or presses a button, which comes out by itself. */
  const lever = (x: number, y: number, z: number, on: boolean) => { const s = get(x, y, z); if (!/lever|button/.test(defOf(s).key)) throw new Error('No switch at ' + [x, y, z] + ' but ' + defOf(s).key); k.build((put) => put(...real(x, y, z), on ? s | 8 : s & ~8)) }
  const press = (x: number, y: number, z: number) => { lever(x, y, z, true); k.go(0.2) }
  const out = (x: number, y: number, z: number, o2 = '') => k.works.signals!.output(id2(x, y, z), o2), val = (x: number, y: number, z: number) => k.works.val(id2(x, y, z)) ?? 0
  const stand = (x: number, y: number, z: number) => { const q = real(0, 0, 0); void q; const [X, Y, Z] = real(Math.floor(x), Math.floor(y), Math.floor(z)); Object.assign(k.who, { x: X + 0.5, y: Y, z: Z + 0.5, flags: 0 }) }
  k.who.x = 500; k.who.y = 100; k.who.z = 500; k.who.flags = 0
  if (!o.now) k.go(0.3)
  return { k, clip: c, real, get, key, lever, press, out, val, stand, id: id2, B }
}
export type Placed = Awaited<ReturnType<typeof place>>
/** Sets a vehicle going and puts somebody into its driver's seat. */
export function board(q: Placed, r: Rig) { const k = q.k, c = k.rigs.of(r), l = c.list('seat'), i = l.find((j) => k.meta.get(posKey(...c.pos(j)))?.cfg?.role === 'driver') ?? l[0]; const at = r.real(...(c.mid(i) as [number, number, number])); Object.assign(k.who, { x: at[0], y: at[1], z: at[2], flags: 0 }); k.fleet.sit(k.who, ...c.pos(i)); return r }
