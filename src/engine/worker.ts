/// <reference lib="webworker" />
import { Light } from './light'
import { meshChunk } from './mesher'
import { isBits, readFine } from './fine'
import { batchSize, posKey, chunkKey, chunkPos, colKey, colPos, CS, CY, isShared, unpack, uniformOf, VOL, World, yardCol, type Batch, type Packed, type WorldDef } from './world'

// Keeps its own copy of the loaded world and its light, and turns columns and edits into meshes.
export type ToWorker =
  | { t: 'init'; def: WorldDef; mods: Batch; fine: [number, string][] }
  /** What cells of small blocks hold, sent before the edit that puts them there. */
  | { t: 'fine'; list: [number, number, number, string | null][] }
  | { t: 'edit'; batch: Batch; n: number }
  | { t: 'cam'; x: number; y: number; z: number; r: number }
  | { t: 'col'; cx: number; cz: number; chunks: Packed[] | null }
  /** Empty columns of the yard, needed before the edit that follows. */
  | { t: 'yard'; list: number[] }
  | { t: 'drop'; list: number[] }
export interface MeshMsg { k: number; passes: Uint32Array[]; cuts: number[][]; vis: number; sky: boolean }
export type FromWorker =
  | { t: 'mesh'; list: MeshMsg[] }
  | { t: 'light'; list: { k: number; data: Uint8Array | number }[] }
  | { t: 'done'; n: number } // an edit is on screen
  | { t: 'near'; done: number; all: number; reach: number }

const world = new World(), fine = new Map<number, string>()
world.fineAt = (x, y, z) => readFine(fine.get(posKey(x, y, z)))
const dirty = new Map<number, number>() // column → chunks to rebuild
const lit = new Set<number>()
const queue = new Map<number, Packed[] | null>() // columns waiting for their first light
const cam = { x: 0, y: 64, z: 0, r: 160 }
/** Chunks no daylight reaches, as bits by column. Whoever flies or drives fast above ground only gets those close by. */
const dim = new Map<number, number>()
const CLOSE = 72
let pace = 0; const last = { x: 0, z: 0, t: 0 }
const skips = () => pace > 16 && !((dim.get(colKey(cam.x >> 5, cam.z >> 5)) ?? 0) & (1 << Math.max(0, Math.min(CY - 1, cam.y >> 5))))
const mark = (cx: number, cy: number, cz: number) => { if (cy < 0 || cy >= CY) return; const k = colKey(cx, cz); if (world.cols.has(k)) dirty.set(k, (dirty.get(k) ?? 0) | (1 << cy)) }
const touch = (x: number, y: number, z: number) => {
  const cx = x >> 5, cy = y >> 5, cz = z >> 5
  const ax = (x & 31) === 0 ? -1 : (x & 31) === 31 ? 1 : 0, ay = (y & 31) === 0 ? -1 : (y & 31) === 31 ? 1 : 0, az = (z & 31) === 0 ? -1 : (z & 31) === 31 ? 1 : 0
  mark(cx, cy, cz)
  if (ax) mark(cx + ax, cy, cz)
  if (ay) mark(cx, cy + ay, cz)
  if (az) mark(cx, cy, cz + az)
  if (ax && ay) mark(cx + ax, cy + ay, cz)
  if (ax && az) mark(cx + ax, cy, cz + az)
  if (ay && az) mark(cx, cy + ay, cz + az)
  if (ax && ay && az) mark(cx + ax, cy + ay, cz + az)
}
let lastLit = -1, lastTouch = -1
const light = new Light(world, (x, y, z) => {
  const k = chunkKey(x >> 5, y >> 5, z >> 5), ex = x & 31, ey = y & 31, ez = z & 31
  if (k !== lastLit) { lastLit = k; lit.add(k) }
  // interior cells only concern their own chunk
  if (ex && ex < 31 && ey && ey < 31 && ez && ez < 31) { if (k !== lastTouch) { lastTouch = k; mark(x >> 5, y >> 5, z >> 5) } } else touch(x, y, z)
})

const ready = (cx: number, cz: number) => { for (let x = -1; x < 2; x++) for (let z = -1; z < 2; z++) if (!light.cols.has(colKey(cx + x, cz + z))) return false; return true }
function mesh(cx: number, cy: number, cz: number): MeshMsg {
  const c = colKey(cx, cz), left = (dirty.get(c) ?? 0) & ~(1 << cy)
  if (left) dirty.set(c, left); else dirty.delete(c)
  lastTouch = -1
  const k = chunkKey(cx, cy, cz), m = meshChunk(world.chunks, light.chunks, cx, cy, cz, world), l = light.chunks.get(k)
  return { k, passes: m.passes, cuts: m.cuts, vis: m.vis, sky: !!l && uniformOf(l) !== 0 }
}
function flush(list: MeshMsg[]) {
  if (list.length) postMessage({ t: 'mesh', list }, list.flatMap((m) => m.passes.filter((p) => p.length).map((p) => p.buffer)))
  if (!lit.size) return
  const ls: { k: number; data: Uint8Array | number }[] = []
  for (const k of lit) {
    const l = light.chunks.get(k); if (!l) continue
    if (isShared(l)) { ls.push({ k, data: ((l[0] & 31) >> 1) << 4 }); continue }
    const d = new Uint8Array(VOL)
    for (let i = 0; i < VOL; i++) { const v = l[i]; d[i] = ((v & 30) << 3) | (v >> 6) }
    ls.push({ k, data: d })
  }
  lit.clear(); lastLit = -1
  if (ls.length) postMessage({ t: 'light', list: ls }, ls.flatMap((l) => (typeof l.data === 'number' ? [] : [l.data.buffer])))
}
const far = (cx: number, cz: number) => yardCol(cx) ? 0 : Math.hypot(cx * CS + 16 - cam.x, cz * CS + 16 - cam.z)

const day = (l: Uint16Array) => { if (isShared(l)) return (l[0] & 31) > 1; for (let i = VOL - 1; i >= 0; i--) if ((l[i] & 31) > 1) return true; return false }
function install(k: number) {
  const p = queue.get(k), [cx, cz] = colPos(k)
  queue.delete(k)
  world.install(cx, cz, p ? p.map(unpack) : world.source!(cx, cz).slice())
  light.load(cx, cz)
  let dark = 0
  for (let cy = 0; cy < CY; cy++) { const c = chunkKey(cx, cy, cz), l = light.chunks.get(c); lit.add(c); if (!l || !day(l)) dark |= 1 << cy }
  dirty.set(k, (1 << CY) - 1); dim.set(k, dark)
}
/** Next chunk worth drawing: the nearest, where depths far above or below count as further away than they are. */
function next(): [number, number, number] | null {
  let best = -1, by = 0, bd = Infinity
  const y = cam.y >> 5, skip = skips()
  for (const [k, all] of dirty) {
    const [cx, cz] = colPos(k), d = far(cx, cz), m = skip && d > CLOSE ? all & ~(dim.get(k) ?? 0) : all
    if (!m || d >= bd || d >= cam.r + 40) continue
    let cy = -1
    for (let i = 0; i < CY; i++) if (m & (1 << i) && (cy < 0 || Math.abs(i - y) < Math.abs(cy - y))) cy = i
    const s = yardCol(cx) ? 0 : d + Math.max(0, Math.abs(cy - y) - 1) * 48
    if (s < bd && ready(cx, cz)) { bd = s; best = k; by = cy }
  }
  if (best < 0) return null
  const [cx, cz] = colPos(best)
  return [cx, by, cz]
}

const chan = new MessageChannel()
let running = false, told = -1
const kick = () => { if (!running) { running = true; chan.port2.postMessage(0) } }
chan.port1.onmessage = () => {
  const end = performance.now() + 9, list: MeshMsg[] = []
  let idle = false
  while (performance.now() < end) {
    let q = -1, qd = Infinity
    for (const k of queue.keys()) { const [cx, cz] = colPos(k), d = far(cx, cz); if (d < qd) { qd = d; q = k } }
    const n = next()
    if (q >= 0 && (!n || far(n[0], n[2]) + 48 > qd)) install(q)
    else if (n) list.push(mesh(...n))
    else { idle = true; break }
  }
  flush(list)
  near()
  running = false
  if (!idle) kick()
}
/** Tells how much of the surroundings is ready, and how far one can look without seeing a gap. Deep caves can wait. */
function near() {
  if (told === 25 && toldReach > cam.r) return
  let done = 0, reach = 1e9
  const cx = cam.x >> 5, cz = cam.z >> 5, y = cam.y >> 5, R = Math.ceil(cam.r / CS), skip = skips(); let layers = 0
  for (let i = Math.max(0, y - 1); i < CY; i++) layers |= 1 << i
  for (let x = -R; x <= R; x++) for (let z = -R; z <= R; z++) {
    const k = colKey(cx + x, cz + z), ok = light.cols.has(k) && !((dirty.get(k) ?? 0) & layers & ~(skip ? dim.get(k) ?? 0 : 0)), n = Math.max(Math.abs(x), Math.abs(z))
    if (ok) { if (n < 3) done++ } else reach = Math.min(reach, Math.hypot(Math.max(0, (cx + x) * CS - cam.x, cam.x - (cx + x + 1) * CS), Math.max(0, (cz + z) * CS - cam.z, cam.z - (cz + z + 1) * CS)))
  }
  if (done !== told || Math.abs(reach - toldReach) > 4) { told = done; toldReach = reach; postMessage({ t: 'near', done, all: 25, reach }) }
}
let toldReach = -1

onmessage = (e: MessageEvent<ToWorker>) => {
  const m = e.data
  if (m.t === 'cam') {
    const now = performance.now(), dt = now - last.t; if (dt > 200) { const v = Math.hypot(m.x - last.x, m.z - last.z) / dt * 1000; pace = last.t && v < 400 ? pace + (v - pace) * Math.min(1, dt / 900) : 0; last.t = now; last.x = m.x; last.z = m.z }
    if (Math.hypot(m.x - cam.x, m.z - cam.z) > 64) { told = -1; toldReach = -1 } cam.x = Math.floor(m.x); cam.y = Math.floor(m.y); cam.z = Math.floor(m.z); cam.r = m.r; if (dirty.size || queue.size || told < 0) kick() }
  else if (m.t === 'init') { world.setup(m.def); light.step = m.def.scale === 2 ? 1 : 2; world.mods.clear(); world.apply(m.mods); fine.clear(); for (const [k, v] of m.fine) fine.set(k, v) }
  else if (m.t === 'fine') {
    const now = new Set<number>()
    lastTouch = -1
    for (const [x, y, z, v] of m.list) {
      const k = posKey(x, y, z)
      if (v) fine.set(k, v); else fine.delete(k)
      if (!isBits(world.get(x, y, z))) continue
      touch(x, y, z)
      if (now.size < 6) { now.add(chunkKey(x >> 5, y >> 5, z >> 5)); for (const [i, j, l] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) if (y + j >= 0 && y + j < CY * CS && isBits(world.get(x + i, y + j, z + l))) now.add(chunkKey((x + i) >> 5, (y + j) >> 5, (z + l) >> 5)) }
    }
    if (m.list.length < 200 && now.size) { const list: MeshMsg[] = []; for (const k of now) { const [cx, cy, cz] = chunkPos(k); if (ready(cx, cz) && far(cx, cz) < cam.r + 40) list.push(mesh(cx, cy, cz)) } flush(list) }
    kick()
  }
  else if (m.t === 'yard') {
    for (const k of m.list) if (!world.cols.has(k)) { const [cx, cz] = colPos(k); world.clear(cx, cz); light.load(cx, cz); for (let cy = 0; cy < CY; cy++) lit.add(chunkKey(cx, cy, cz)); let has = 0; for (let cy = 0; cy < CY; cy++) if (world.mods.has(chunkKey(cx, cy, cz))) has |= 1 << cy; if (has) dirty.set(k, has) }
    kick()
  }
  else if (m.t === 'col') { queue.set(colKey(m.cx, m.cz), m.chunks); kick() }
  else if (m.t === 'drop') for (const k of m.list) { const [cx, cz] = colPos(k); queue.delete(k); dirty.delete(k); dim.delete(k); if (world.cols.has(k)) { world.unload(cx, cz); light.unload(cx, cz) } }
  else {
    world.apply(m.batch)
    light.update(m.batch)
    lastTouch = -1
    const urgent = new Set<number>()
    for (const [k, { idx }] of m.batch) {
      const [cx, cy, cz] = chunkPos(k)
      if (!world.chunks.has(k)) continue
      urgent.add(k)
      for (const i of idx) {
        const x = i & 31, y = i >> 10, z = (i >> 5) & 31
        touch(cx * CS + x, cy * CS + y, cz * CS + z)
        if (idx.length > 300) continue
        // a face may have opened in the chunk next door
        if (x === 0) urgent.add(chunkKey(cx - 1, cy, cz)); else if (x === 31) urgent.add(chunkKey(cx + 1, cy, cz))
        if (z === 0) urgent.add(chunkKey(cx, cy, cz - 1)); else if (z === 31) urgent.add(chunkKey(cx, cy, cz + 1))
        if (y === 0 && cy) urgent.add(chunkKey(cx, cy - 1, cz)); else if (y === 31 && cy < CY - 1) urgent.add(chunkKey(cx, cy + 1, cz))
      }
    }
    // The chunk being built in shows at once; chunks where only light changed follow.
    if (batchSize(m.batch) < 2000 && urgent.size < 6) {
      const list: MeshMsg[] = []
      for (const k of urgent) { const [cx, cy, cz] = chunkPos(k); if (ready(cx, cz) && far(cx, cz) < cam.r + 40) list.push(mesh(cx, cy, cz)) }
      flush(list)
    }
    postMessage({ t: 'done', n: m.n })
    kick()
  }
}
