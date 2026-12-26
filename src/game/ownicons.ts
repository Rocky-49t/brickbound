import { paintSprite } from '../content/sprites'
import { hdSprite } from '../content/hditems'
import { litTile } from '../engine/render/pack'
import { itemInfo } from './items'

const urls = new Map<string, string>()
/** Whether an item is one of the shells and guns people put together, which the shared sheet of pictures cannot hold. */
export const isOwn = (id: string) => id.startsWith('shell:') || id.startsWith('nuke:') || id.startsWith('gun:')
/** The picture of one for slots and lists. `size` is that of the realistic pack, or 0. */
export function ownUrl(id: string, size = 0): string {
  const key = size + id; let u = urls.get(key); if (u !== undefined) return u; if (!itemInfo(id)) return ''
  const N = size ? 64 : 16, c = document.createElement('canvas'), px = paintSprite(id); c.width = c.height = N; const g = c.getContext('2d')!, d = g.createImageData(N, N); if (size) { const h = hdSprite(px, N, id); d.data.set(litTile(h.rgba, h.bump, N, false)) } else d.data.set(px); g.putImageData(d, 0, 0)
  if (urls.size > 500) urls.clear(); urls.set(key, (u = c.toDataURL())); return u
}
