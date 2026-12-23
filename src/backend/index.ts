import type { Backend, Card, Game } from './types'
export * from './types'
export const api: Backend = import.meta.env.MODE === 'offline' ? (await import('./dev')).backend : (await import('./supabase')).backend
export const rpc = api.rpc

// Thumbnails are immutable per revision, so they are cached on disk.
const mem = new Map<string, Promise<string | null>>()
/** Pictures already at hand, by game. */
export const pictures = new Map<string, string>()
export function thumb(g: Pick<Card | Game, 'id' | 'thumb_rev'>): Promise<string | null> {
  if (!g.thumb_rev) return Promise.resolve(null)
  const k = `${g.id}-${g.thumb_rev}`
  if (!mem.has(k)) mem.set(k, (async () => {
    const c = await caches.open('bb-thumbs').catch(() => null), url = `/thumb/${k}`
    const hit = await c?.match(url)
    if (hit) return hit.text()
    const d = await rpc<string | null>('bb_thumb', { p_game: g.id })
    if (d) void c?.put(url, new Response(d)).catch(() => {})
    return d
  })().catch(() => { mem.delete(k); return null }))
  void mem.get(k)!.then((d) => { if (d) pictures.set(g.id, d) })
  return mem.get(k)!
}
