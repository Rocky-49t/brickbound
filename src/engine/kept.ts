import { colPos } from './world'

// Sets of columns as text: 32 by 32 of them to a square, "x,z:bits" joined by semicolons. The map of explored land is kept the same way.
const RC = 32
export type Squares = Map<string, Uint8Array>

export function readSquares(s = '', into: Squares = new Map()): Squares {
  for (const e of s.split(';')) {
    const [k, d] = e.split(':'); if (!d) continue
    let b: Uint8Array; try { b = Uint8Array.from(atob(d), (c) => c.charCodeAt(0)) } catch { continue }
    if (b.length !== (RC * RC) / 8) continue
    const a = into.get(k); if (a) b.forEach((v, i) => (a[i] |= v)); else into.set(k, b)
  }
  return into
}
export const writeSquares = (m: Squares) => [...m].map(([k, a]) => k + ':' + btoa(String.fromCharCode(...a))).join(';')
const spot = (cx: number, cz: number) => [`${Math.floor(cx / RC)},${Math.floor(cz / RC)}`, (cz & (RC - 1)) * RC + (cx & (RC - 1))] as const
export const inSquares = (m: Squares, cx: number, cz: number) => { const [k, i] = spot(cx, cz); return !!((m.get(k)?.[i >> 3] ?? 0) & (1 << (i & 7))) }
export function addSquare(m: Squares, cx: number, cz: number) { const [k, i] = spot(cx, cz); let a = m.get(k); if (!a) m.set(k, (a = new Uint8Array((RC * RC) / 8))); a[i >> 3] |= 1 << (i & 7) }
/** Everything somebody has changed or has on their map, with the land right beside it. */
export function touched(cols: Iterable<number>, maps: Iterable<string | undefined>): string {
  const m: Squares = new Map(), out: Squares = new Map(); for (const s of maps) readSquares(s, m); for (const k of cols) { const [x, z] = colPos(k); addSquare(m, x, z) }
  for (const [k, a] of m) { const [X, Z] = k.split(',').map(Number); for (let i = 0; i < RC * RC; i++) if (a[i >> 3] & (1 << (i & 7))) for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) addSquare(out, X * RC + (i % RC) + x, Z * RC + Math.floor(i / RC) + z) }
  return writeSquares(out)
}
