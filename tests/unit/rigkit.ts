import { B, BOXES, defOf, ROOM } from '../../src/content/blocks'
import { readFine } from '../../src/engine/fine'
import { BatchBuilder, posKey, World, type WorldDef } from '../../src/engine/world'
import { Crashes } from '../../src/motion/crash'
import { Fleet } from '../../src/motion/fleet'
import { Carried } from '../../src/motion/carry'
import { Loose } from '../../src/sim/loose'
import type { Shift } from '../../src/motion/gather'
import { Physics, loadRapier } from '../../src/motion/physics'
import { Rigs, type Rig, type RigSave } from '../../src/motion/rigs'
import type { Meta, MetaMap, Slots } from '../../src/net/codec'
import { MAKES, MILL } from '../../src/works/makes'
import { REST } from '../../src/motion/drive'
import { Ties } from '../../src/motion/ties'
import { cargo } from '../../src/motion/weights'
import { Works } from '../../src/works/works'

/** A small flat world with everything that moves in it, without a browser or a network. */
export async function kit(def: Partial<WorldDef> = {}) {
  await loadRapier()
  const w = new World(); w.setup({ type: 'flat', scale: 1, size: 0, seed: 1, ...def })
  const meta: MetaMap = new Map(), rigs = new Rigs(w, (x, y, z) => cargo(meta.get(posKey(x, y, z)))), said: string[] = []
  w.fineAt = (x, y, z) => readFine(meta.get(posKey(x, y, z))?.bits)
  const load = (x: number, z: number, r = 3) => { for (let i = -r; i <= r; i++) for (let k = -r; k <= r; k++) { const cx = (x >> 5) + i, cz = (z >> 5) + k; if (!w.has(cx << 5, cz << 5)) w.install(cx, cz, w.source!(cx, cz).slice()) } }
  load(0, 0)
  const yard = () => { const l = new Set<number>(); for (const r of rigs) rigs.cols(r, l); for (const k of l) { const cx = (k >> 13) - 4096, cz = (k & 8191) - 4096; if (!w.has(cx << 5, cz << 5)) w.clear(cx, cz) } }
  const setMeta = (l: [number, Meta | null][]) => { for (const [k, v] of l) if (v) meta.set(k, v); else meta.delete(k) }
  const phys = new Physics(w, rigs)
  const s: any = {
    may: () => true, world: w, meta, rigs, dust: [], env: { locked: false, off: 0, fixed: 12, weather: 'clear', speed: 1 }, game: { rules: { mode: 'creative' } }, players: new Map(), said, log: [],
    tell: (_: unknown, m: any) => { said.push(m.text) }, all: (m: any) => { if (m.t === 'unrig') rigs.remove(m.id); if (m.t === 'rig') rigs.add(m.r); if (m.t === 'taken') s.drops.delete(m.d); s.log.push(m) }, cast() {}, loose: new Loose(),
    worldEdit: (b: any) => { w.apply(b); rigs.touched(b); phys.touched(b) }, worldMeta: (l: any) => setMeta(l), touchSave() {}, spill: (id: string, n: number, x = 0, y = -99, z = 0, vx = 0, vy = 0, vz = 0, _by = 0, wear = 0) => {
      s.log.push({ t: 'spill', id, n }); if (y < 0 || !id) return
      if (x > 100000) { const r = rigs.at(x, z); if (!r) return; [x, y, z] = r.real(x, y, z) }
      for (const o of s.drops.values()) if (o.id === id && o.n + n <= 64 && Math.abs(o.x - x) + Math.abs(o.y - y) + Math.abs(o.z - z) < 1.6) { o.n += n; return }
      const d = ++s.seq; s.drops.set(d, { d, id, n, x, y, z, vx, vy, vz, by: 0, at: Date.now(), ...(wear ? { w: wear } : {}) })
    }, seq: 0,
    shift(o: { add?: RigSave[]; gone?: number[] }, x: Shift) { const b = x.cells.build(w); for (const r of o.add ?? []) rigs.add(r); yard(); w.apply(b); rigs.touched(b); phys.touched(b); setMeta(x.meta); for (const id of o.gone ?? []) rigs.remove(id); s.log.push({ t: 'shift', ...o }) },
  }
  // Signals, power and movers, for tests that ask for them.
  s.loose.carried = new Carried(w, rigs)
  const works: Works = (s.works = new Works(s)); s.ties = new Ties(s); s.seats = new Map(); s.ctl = { ...REST }; s.drops = new Map(); s.lightAt = () => 0xf0; s.hosting = true; s.tellSeats = () => {}; s.mine = () => true
  s.crashes = new Crashes(s); s.shove = (r: Rig, v: number[], q: number[]) => { r = rigs.root(r); for (let i = 0; i < 3; i++) { r.v[i] += v[i]; r.w[i] += q[i] } r.still = 0; const h = phys.held.get(r.id); if (h) phys.throw(h) }
  { const e = s.worldEdit, m = s.worldMeta, h = s.shift; s.worldEdit = (b: any) => { e(b); works.change(b) }; s.worldMeta = (l: any) => { m(l); works.meta(l) }; s.shift = (o: any, x: Shift) => { const b = x.cells.build(w); works.moved(x.to); h(o, x); works.change(b); works.meta(x.meta); works.arrived() } }
  const fleet = (s.fleet = new Fleet(s)), who: any = { pid: 1, name: 'Test', role: 'owner', admin: false, x: 0, y: 900, z: 0, flags: 0 }
  s.players.set(1, who); s.pid = 1; s.hosting = true
  s.send = (m: any) => { if (m.t === 'rig') fleet.request(who, m) }
  const build = (f: (put: (x: number, y: number, z: number, s: number) => void) => void) => { const b = new BatchBuilder(w); f((x, y, z, q) => b.set(x, y, z, q)); s.worldEdit(b.build(w)) }
  const box = (put: (x: number, y: number, z: number, s: number) => void, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, q: number, hollow = false) => { for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (!hollow || x === x0 || x === x1 || y === y0 || z === z0 || z === z1) put(x, y, z, q) }
  const free = () => [...rigs].filter((r) => !r.parent), run = (sec: number, each?: (t: number) => void) => { for (let i = 0; i < sec * 60; i++) { const l = free(); for (const r of l) load(Math.floor(r.P[0]), Math.floor(r.P[2]), Math.max(2, Math.ceil(r.radius / 32) + 1)); phys.step(1 / 60, l, []); rigs.settle(); each?.(i / 60) } }
  /** Runs everything together, as in the game. */
  const go = (sec: number, each?: (t: number) => void) => { phys.ties = () => s.ties.list; phys.under = (r) => works.drive(r).gives; if (!works.signals) works.start(); phys.forces = (h, dt) => works.drive(h.r).forces(h, dt, phys); for (let i = 0; i < sec * 60; i++) { const l = free().filter((r) => r.kind !== 'part'); for (const r of l) load(Math.floor(r.P[0]), Math.floor(r.P[2]), Math.max(2, Math.ceil(r.radius / 32) + 1)); works.update(1 / 60); phys.step(1 / 60, l, free().filter((r) => r.kind === 'part')); rigs.settle(); each?.(i / 60) } }
  const launch = (x: number, y: number, z: number): Rig => { const r = fleet.launch(who, [x, y, z]); if (!r) throw new Error('Not launched: ' + said.at(-1)); return r }
  return { w, meta, rigs, fleet, phys, s, who, build, box, launch, run, go, works, load, yard, setMeta, B, key: (x: number, y: number, z: number) => defOf(w.get(x, y, z)).key }
}
/** The same, with somebody who looks after what is in chests, as the host does. */
export async function shop(k0?: Awaited<ReturnType<typeof kit>>) {
  const k = k0 ?? (await kit()), M = k.meta
  k.s.sim = {
    stock: (x: number, y: number, z: number) => { const d = defOf(k.w.get(x, y, z)); if (!BOXES.has(d.key)) return null; const q = posKey(x, y, z), m = M.get(q); if (!m?.items) M.set(q, { ...m, items: new Array(ROOM[d.key] ?? (MAKES[d.key] ? MILL : 27)).fill(null) }); return M.get(q)!.items },
    restock: (x: number, y: number, z: number, items: Slots) => k.s.worldMeta([[posKey(x, y, z), { ...M.get(posKey(x, y, z)), items }]]), busy: () => false, squash: () => {}, pvp: true, flush: () => {}, blaze: { light: (x: number, y: number, z: number) => { k.s.log.push({ t: 'lit', x, y, z }); return true } },
    mobs: { list: new Map(), noise: () => {}, strike: (m: any, n: number) => { m.hp = (m.hp ?? 20) - n; return true } },
    wreck: (l: [number, number, number, number][]) => k.build((p) => { for (const [x, y, z] of l) p(x, y, z, 0) }),
  }
  return k
}
