import { tile } from './blocks'
import { hdTile } from './hd'
import { GREEN_SIDES } from './textures'
import { halved, squeeze } from './squeeze'
/** Draws tiles of the realistic pack away from the game's own thread. A name that begins with `~` is the side of a ground block that looks like its top. */
onmessage = (e: MessageEvent<{ size: number; packed: boolean; tiles: string[]; names: string[] }>) => {
  const { size, packed, names } = e.data, L = size * 4
  for (const t of e.data.tiles) tile(t) // some are only named by the code that draws blocks, which is not here
  // Graphics cards count rows from the bottom.
  const turn = (d: Uint8Array) => { const o = new Uint8Array(d.length); for (let y = 0; y < size; y++) o.set(d.subarray(y * L, y * L + L), (size - 1 - y) * L); return o }
  for (const name of names) {
    const g = name[0] === '~' ? GREEN_SIDES.find(([s]) => s === name.slice(1))! : null, t = hdTile(g ? g[1] : name, size), c = turn(t.rgba), b = turn(t.bump)
    if (g) for (let i = 0; i < c.length; i += 4) { c[i] *= g[2]; c[i + 1] *= g[2]; c[i + 2] *= g[2] }
    const levels = squeeze(c, b, size, packed), s = size > 64 ? halved(c, b, size) : { rgba: c, bump: b }
    ;(postMessage as any)({ name, levels, small: s }, [...levels.flatMap((l) => [l.color.buffer, l.slope.buffer, l.relief.buffer]), s.rgba.buffer, s.bump.buffer])
  }
  ;(postMessage as any)({ done: true })
}
