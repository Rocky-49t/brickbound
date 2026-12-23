/// <reference lib="webworker" />
import { pack, type Packed, type WorldDef } from '../world'
import type { Generator } from './index'
import { makeGenerator } from './make'
import type { Spawn } from './structures'

// Turns column requests into finished columns. The nearest open request is always done first.
export type ToGen = { t: 'init'; def: WorldDef } | { t: 'want'; list: number[] } // cx, cz, distance triples; replaces the last list
export interface GenColumn { cx: number; cz: number; chunks: Packed[]; tint: Uint8Array; biome: Uint8Array; spawns: Spawn[] }

let gen: Generator | null = null, list: number[] = [], busy = false
const chan = new MessageChannel()
const kick = () => { if (!busy && list.length) { busy = true; chan.port2.postMessage(0) } }
chan.port1.onmessage = () => {
  busy = false
  if (!gen || !list.length) return
  const cx = list.shift()!, cz = list.shift()!; list.shift()
  const c = gen.column(cx, cz), chunks = c.chunks.map(pack), m: GenColumn = { cx, cz, chunks, tint: c.tint, biome: c.biome.slice(), spawns: c.spawns }
  postMessage(m, chunks.flatMap((p) => (typeof p === 'number' ? [] : [p.buffer])).concat([m.tint.buffer, m.biome.buffer]) as Transferable[])
  kick()
}
onmessage = (e: MessageEvent<ToGen>) => {
  const m = e.data
  if (m.t === 'init') gen = makeGenerator(m.def)
  else { list = m.list; kick() }
}
