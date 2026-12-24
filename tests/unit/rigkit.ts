import { B, defOf } from '../../src/content/blocks'
import { readFine } from '../../src/engine/fine'
import { BatchBuilder, posKey, World, type WorldDef } from '../../src/engine/world'
import { Fleet } from '../../src/motion/fleet'
import type { Shift } from '../../src/motion/gather'
import { Physics, loadRapier } from '../../src/motion/physics'
import { Rigs, type Rig, type RigSave } from '../../src/motion/rigs'
import type { Meta, MetaMap } from '../../src/net/codec'

/** A small flat world with everything that moves in it, without a browser or a network. */
export async function kit(def: Partial<WorldDef> = {}) {
  await loadRapier()
  const w = new World(); w.setup({ type: 'flat', scale: 1, size: 0, seed: 1, ...def })
  const meta: MetaMap = new Map(), rigs = new Rigs(w), said: string[] = []
  w.fineAt = (x, y, z) => readFine(meta.get(posKey(x, y, z))?.bits)
  const load = (x: number, z: number, r = 3) => { for (let i = -r; i <= r; i++) for (let k = -r; k <= r; k++) { const cx = (x >> 5) + i, cz = (z >> 5) + k; if (!w.has(cx << 5, cz << 5)) w.install(cx, cz, w.source!(cx, cz).slice()) } }
  load(0, 0)
  const yard = () => { const l = new Set<number>(); for (const r of rigs) rigs.cols(r, l); for (const k of l) { const cx = (k >> 13) - 4096, cz = (k & 8191) - 4096; if (!w.has(cx << 5, cz << 5)) w.clear(cx, cz) } }
  const setMeta = (l: [number, Meta | null][]) => { for (const [k, v] of l) if (v) meta.set(k, v); else meta.delete(k) }
  const phys = new Physics(w, rigs)
  const s: any = {
    world: w, meta, rigs, env: { locked: false, off: 0, fixed: 12, weather: 'clear', speed: 1 }, game: { rules: { mode: 'creative' } }, players: new Map(), said, log: [],
    tell: (_: unknown, m: any) => { said.push(m.text) }, all: (m: any) => { if (m.t === 'unrig') rigs.remove(m.id); if (m.t === 'rig') rigs.add(m.r); s.log.push(m) },
    worldEdit: (b: any) => { w.apply(b); rigs.touched(b); phys.touched(b) }, worldMeta: (l: any) => setMeta(l), touchSave() {}, spill: (id: string, n: number) => s.log.push({ t: 'spill', id, n }),
    shift(o: { add?: RigSave[]; gone?: number[] }, x: Shift) { const b = x.cells.build(w); for (const r of o.add ?? []) rigs.add(r); yard(); w.apply(b); rigs.touched(b); phys.touched(b); setMeta(x.meta); for (const id of o.gone ?? []) rigs.remove(id); s.log.push({ t: 'shift', ...o }) },
  }
  const fleet = (s.fleet = new Fleet(s)), who: any = { pid: 1, name: 'Test', role: 'owner', admin: false }
  s.players.set(1, who); s.pid = 1; s.hosting = true
  const build = (f: (put: (x: number, y: number, z: number, s: number) => void) => void) => { const b = new BatchBuilder(w); f((x, y, z, q) => b.set(x, y, z, q)); s.worldEdit(b.build(w)) }
  const box = (put: (x: number, y: number, z: number, s: number) => void, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, q: number, hollow = false) => { for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (!hollow || x === x0 || x === x1 || y === y0 || z === z0 || z === z1) put(x, y, z, q) }
  const free = () => [...rigs].filter((r) => !r.parent), run = (sec: number, each?: (t: number) => void) => { for (let i = 0; i < sec * 60; i++) { const l = free(); for (const r of l) load(Math.floor(r.P[0]), Math.floor(r.P[2]), 2); phys.step(1 / 60, l, []); rigs.settle(); each?.(i / 60) } }
  const launch = (x: number, y: number, z: number): Rig => { const r = fleet.launch(who, [x, y, z]); if (!r) throw new Error('Not launched: ' + said.at(-1)); return r }
  return { w, meta, rigs, fleet, phys, s, who, build, box, launch, run, load, yard, setMeta, B, key: (x: number, y: number, z: number) => defOf(w.get(x, y, z)).key }
}
