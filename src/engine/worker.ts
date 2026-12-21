/// <reference lib="webworker" />
import { Light } from './light'
import { meshChunk } from './mesher'
import { CS, CX, CY, CZ, GROUND, NCHUNK, chunkIndex, chunkPos, World, batchSize, type Batch } from './world'

// Owns a second copy of the world plus its light, and turns edits into meshes.
export type ToWorker = { t: 'edit'; batch: Batch } | { t: 'cam'; x: number; y: number; z: number } | { t: 'start' }
export type FromWorker = { t: 'mesh'; list: { ci: number; passes: Uint32Array[] }[] } | { t: 'idle' } | { t: 'light'; ci: number; data: Uint16Array }[]

const world = new World()
const dirty = new Uint8Array(NCHUNK)
const lit = new Uint8Array(NCHUNK)
let pending = 0
const mark = (x: number, y: number, z: number) => {
  if (x < 0 || y < 0 || z < 0 || x >= CX || y >= CY || z >= CZ) return
  const i = chunkIndex(x, y, z)
  if (!dirty[i]) { dirty[i] = 1; pending++ }
}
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
const light = new Light(world, (x, y, z) => { lit[chunkIndex(x >> 5, y >> 5, z >> 5)] = 1; touch(x, y, z) })
const cam = { x: 256, y: 64, z: 256 }

// Beyond the edge: solid below ground, open sky above, so border chunks draw no cliff.
const get = (x: number, y: number, z: number) => (y < 0 ? 64 * 2 : x < 0 || z < 0 || x >= 512 || z >= 512 ? (y < GROUND ? 64 * 2 : 0) : world.get(x, y, z))
const lightAt = (x: number, y: number, z: number) => light.raw(x, y, z)

function mesh(ci: number) {
  dirty[ci] = 0; pending--
  const [cx, cy, cz] = chunkPos(ci)
  return { ci, passes: meshChunk(get, lightAt, cx * CS, cy * CS, cz * CS).passes as Uint32Array[] }
}
function flush(list: { ci: number; passes: Uint32Array[] }[]) {
  if (list.length) postMessage({ t: 'mesh', list }, list.flatMap((m) => m.passes.map((p) => p.buffer)))
  const ls: { ci: number; data: Uint16Array }[] = []
  for (let i = 0; i < NCHUNK; i++) if (lit[i]) { lit[i] = 0; ls.push({ ci: i, data: light.chunks[i].slice() }) }
  if (ls.length) postMessage({ t: 'light', list: ls }, ls.map((l) => l.data.buffer))
}

const chan = new MessageChannel()
let running = false
const kick = () => { if (!running && pending) { running = true; chan.port2.postMessage(0) } }
chan.port1.onmessage = () => {
  const end = performance.now() + 12
  const order: [number, number][] = []
  for (let i = 0; i < NCHUNK; i++) if (dirty[i]) {
    const [x, y, z] = chunkPos(i)
    order.push([(x * CS + 16 - cam.x) ** 2 + (y * CS + 16 - cam.y) ** 2 + (z * CS + 16 - cam.z) ** 2, i])
  }
  order.sort((a, b) => a[0] - b[0])
  const list = []
  for (const [, i] of order) { list.push(mesh(i)); if (performance.now() > end) break }
  flush(list)
  running = false
  if (pending) kick()
  else postMessage({ t: 'idle' })
}

onmessage = (e: MessageEvent<ToWorker>) => {
  const m = e.data
  if (m.t === 'cam') { cam.x = m.x; cam.y = m.y; cam.z = m.z }
  else if (m.t === 'start') { for (let i = 0; i < CX * CZ * 3; i++) if (!dirty[i]) { dirty[i] = 1; pending++ } kick() }
  else {
    world.apply(m.batch)
    light.update(m.batch)
    for (const [ci, { idx }] of m.batch) {
      const [cx, cy, cz] = chunkPos(ci)
      for (const k of idx) touch(cx * CS + (k & 31), cy * CS + (k >> 10), cz * CS + ((k >> 5) & 31))
    }
    // Small edits land in one message so neighbouring chunks never disagree on screen.
    if (batchSize(m.batch) < 4096 && pending < 12) {
      const list = []
      for (let i = 0; i < NCHUNK; i++) if (dirty[i]) list.push(mesh(i))
      flush(list)
    } else kick()
  }
}
