import { tiles } from './blocks'
import { hdTile } from './hd'
/** Draws every nth tile of the realistic pack away from the game's own thread. */
onmessage = (e: MessageEvent<{ size: number; from: number; step: number }>) => {
  const { size, from, step } = e.data
  for (let i = from; i < tiles.length; i += step) { const t = hdTile(tiles[i], size); (postMessage as any)({ i, rgba: t.rgba, bump: t.bump }, [t.rgba.buffer, t.bump.buffer]) }
  ;(postMessage as any)({ done: true })
}
