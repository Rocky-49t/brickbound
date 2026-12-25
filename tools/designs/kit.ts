import { Rng } from '../../src/engine/gen/noise'
import { Model } from '../../src/game/editor/assets'
import { Bench } from '../../src/game/editor/bench'
import type { Clip } from '../../src/game/editor/ops'

// What the drawings in this folder share. They are drawn on the same board as the vehicles in the library, but they are
// not part of the game: `node tools/designs/build.mjs` turns each of them into a file that is opened from inside the game.

export interface Design { file: string; name: string; text: string; /** Raises the drawing, for things on wheels. */ up?: number; draw: (b: Bench) => void }
export function make(d: Design): Clip { const m = new Model(), b = new Bench(m, new Rng(13), 0); if (d.up) b.shifted(0, d.up, 0, d.draw); else d.draw(b); b.done(); return m.clip(false) }

/** Letters five dots high, three wide unless they need more. */
const DOTS: Record<string, string> = {
  A: '.#.|#.#|###|#.#|#.#', B: '##.|#.#|##.|#.#|##.', C: '.##|#..|#..|#..|.##', D: '##.|#.#|#.#|#.#|##.', E: '###|#..|##.|#..|###', F: '###|#..|##.|#..|#..', G: '.##|#..|#.#|#.#|.##', H: '#.#|#.#|###|#.#|#.#', I: '#|#|#|#|#', K: '#.#|#.#|##.|#.#|#.#',
  L: '#..|#..|#..|#..|###', M: '#...#|##.##|#.#.#|#...#|#...#', N: '#..#|##.#|#.##|#..#|#..#', O: '.#.|#.#|#.#|#.#|.#.', P: '##.|#.#|##.|#..|#..', R: '##.|#.#|##.|#.#|#.#', S: '.##|#..|.#.|..#|##.', T: '###|.#.|.#.|.#.|.#.', U: '#.#|#.#|#.#|#.#|###', V: '#.#|#.#|#.#|#.#|.#.', W: '#...#|#...#|#.#.#|##.##|#...#', X: '#.#|#.#|.#.|#.#|#.#', Y: '#.#|#.#|.#.|.#.|.#.',
  0: '###|#.#|#.#|#.#|###', 1: '.#|##|.#|.#|.#', 2: '##.|..#|.#.|#..|###', 3: '##.|..#|.#.|..#|##.', 4: '#.#|#.#|###|..#|..#', 5: '###|#..|##.|..#|##.', 6: '.##|#..|###|#.#|###', 7: '###|..#|.#.|.#.|.#.', 8: '###|#.#|###|#.#|###', 9: '###|#.#|###|..#|##.', '-': '..|..|##|..|..', ' ': '..|..|..|..|..',
}
/** A word as a grid of dots: `at(across, down)`, and how wide it is. */
export function word(s: string): { wide: number; at: (u: number, v: number) => boolean } {
  const cols: string[] = []; for (const c of s) { const r = (DOTS[c] ?? DOTS[' ']).split('|'); for (let i = 0; i < r[0].length; i++) cols.push(r.map((l) => l[i]).join('')); cols.push('.....') }
  cols.pop(); return { wide: cols.length, at: (u, v) => cols[u]?.[v] === '#' }
}
/** A number between 0 and 1 that is always the same for the same place. */
export const chance = (a: number, b: number, c = 0) => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return s - Math.floor(s) }
