import { readFileSync } from 'node:fs'
import { ASSETS } from '../../src/game/editor/assets'
import { readBrick } from '../../src/game/editor/brick'

/** A blueprint from the folder of the same name. */
export const file = (name: string) => readFileSync(new URL(`../../blueprints/${name}.brick`, import.meta.url), 'utf8')
/** Lets the tests place a blueprint as if it were in the library, which it is not. */
export function shelve(name: string) {
  if (ASSETS.some((a) => a.id === name)) return name; const q = readBrick(file(name))
  ASSETS.push({ id: name, name: q.name, group: 'Working vehicles', base: false, goes: true, make: () => { const [x, , z] = q.clip.size; return { ...q.clip, from: [-(x >> 1), -(q.clip.sink ?? 0), -(z >> 1)] } } }); return name
}
