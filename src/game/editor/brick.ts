import { Inflate } from 'fflate'
import { blocks } from '../../content/blocks'
import { unb64 } from '../../net/codec'
import { packClip, unpackClip } from './prefab'
import { SKIP, type Clip } from './ops'

// Blueprints as files: whatever can be kept in the library can be saved to a file, sent to somebody, or read from a link.
// The file is plain text, so that one can see what it is. What is inside is the same as in the library.

export const BRICK = '.brick'
/** Longer files are not read. The biggest build that fits into the library is a good deal smaller. */
export const MOST_FILE = 6_000_000
/** How much a file may unpack to: the two million cells of a clip, and what is written about them. */
const MOST_OPEN = 40_000_000

export interface Brick { name: string; /** What it does, and which keys do what. */ text: string; clip: Clip; /** As the library stores it. */ data: string; count: number; /** Blocks this version of the game does not know. */ strange: string[] }

const line = (v: unknown, most: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u0009\u000b-\u001f]/g, '').trim().slice(0, most) : '')
export const countOf = (c: Clip) => { let n = 0; for (const s of c.data) if (s && s !== SKIP) n++; return n }

export function writeBrick(o: { name: string; text?: string; clip: Clip }): string {
  return JSON.stringify({ brickbound: 'blueprint', v: 1, name: o.name, text: o.text ?? '', size: o.clip.size, blocks: countOf(o.clip), data: packClip(o.clip) }, null, 1) + '\n'
}
/** Looks whether something unpacks to a sensible size before anybody believes it. */
function weigh(data: string) {
  let n = 0; const z = new Inflate((d) => { n += d.length; if (n > MOST_OPEN) throw new Error('This blueprint is too large') }), b = unb64(data)
  for (let i = 0; i < b.length; i += 32768) z.push(b.subarray(i, i + 32768), i + 32768 >= b.length)
}
/** Reads a file, or only the data out of one. Says in plain words what is wrong with it. */
export function readBrick(s: string): Brick {
  s = s.replace(/^\ufeff/, '').trim(); if (!s) throw new Error('There is nothing in it'); if (s.length > MOST_FILE) throw new Error('This blueprint is too large')
  let o: Record<string, unknown> = { data: s }
  if (s[0] === '{') { try { o = JSON.parse(s) } catch { throw new Error('This blueprint is damaged') } if (o.brickbound !== 'blueprint') throw new Error('This is not a blueprint for Brickbound'); if (Number(o.v) > 1) throw new Error('This blueprint was made with a newer version of the game') }
  const data = typeof o.data === 'string' ? o.data.replace(/\s/g, '') : ''; if (!/^[A-Za-z0-9+/]{16,}=*$/.test(data)) throw new Error('This is not a blueprint for Brickbound')
  let clip: Clip
  try { weigh(data); clip = unpackClip(data) } catch (e) { throw /large/.test((e as Error).message) ? e : new Error('This blueprint is damaged') }
  if (clip.size.length !== 3 || !clip.size.every((v) => Number.isInteger(v) && v > 0) || !Array.isArray(clip.meta)) throw new Error('This blueprint is damaged')
  const count = countOf(clip); if (!count) throw new Error('There is nothing in it')
  return { name: line(o.name, 40) || 'Blueprint', text: line(o.text, 1200), clip, data, count, strange: strangers(data) }
}
/** Blocks it uses that are not in this version of the game: they are left out. */
function strangers(data: string): string[] { const l = palette(data), known = new Set(blocks.map((b) => b.key)); return l.filter((k) => !known.has(k)) }
function palette(data: string): string[] {
  // The names stand at the very beginning, so the rest need not be unpacked again.
  const got: Uint8Array[] = []; let n = 0, head = -1; const z = new Inflate((d) => { got.push(d); n += d.length }), b = unb64(data)
  const all = () => { const a = new Uint8Array(n); let i = 0; for (const g of got) { a.set(g, i); i += g.length } return a }
  for (let i = 0; i < b.length; i += 16384) { z.push(b.subarray(i, i + 16384), i + 16384 >= b.length); if (head < 0 && n >= 4) head = new DataView(all().buffer).getUint32(0, true); if (head >= 0 && n >= head + 4) break }
  try { const h = JSON.parse(new TextDecoder().decode(all().subarray(4, 4 + head))); return Array.isArray(h.pal) ? h.pal.map(String) : [] } catch { return [] }
}

/** The page of a file on GitHub shows the file; what is wanted is the file itself. */
export function rawLink(url: string): string {
  let u: URL; try { u = new URL(url.trim()) } catch { throw new Error('This is not a link') }
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && /^(localhost|127\.0\.0\.1)$/.test(u.hostname))) throw new Error('The link has to begin with https://')
  const m = u.hostname === 'github.com' && u.pathname.match(/^\/([^/]+)\/([^/]+)\/(?:blob|raw)\/(.+)$/)
  return m ? `https://raw.githubusercontent.com/${m[1]}/${m[2]}/${m[3]}` : u.href
}
export async function fetchBrick(url: string): Promise<Brick> {
  const at = rawLink(url); let r: Response
  try { r = await fetch(at, { credentials: 'omit', referrerPolicy: 'no-referrer' }) } catch { throw new Error('This link cannot be read from here. Save the file and choose it instead') }
  if (!r.ok) throw new Error(r.status === 404 ? 'There is nothing at this link' : `The link answers with ${r.status}`)
  if (Number(r.headers.get('content-length') ?? 0) > MOST_FILE) throw new Error('This blueprint is too large')
  return readBrick(await r.text())
}
/** What to call the file. */
export const fileName = (name: string) => (name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'blueprint') + BRICK
/** Hands a blueprint to the browser to be saved. */
export function saveFile(o: { name: string; text?: string; clip: Clip }) {
  const a = document.createElement('a'), u = URL.createObjectURL(new Blob([writeBrick(o)], { type: 'application/json' })); a.href = u; a.download = fileName(o.name); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 10000)
}
