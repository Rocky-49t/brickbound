// Small pixel pictures for the health, hunger, armour and air rows, drawn from text.
const P: Record<string, string> = { k: '#1a1013', r: '#e23b3b', d: '#a81f2c', w: '#ffd9d2', n: '#4a2a2e', o: '#c9762f', b: '#8a4a1c', y: '#f0b765', c: '#f3e6cf', s: '#c9d2df', g: '#8d99ab', l: '#eef3fa', q: '#5a6474', u: '#7fd0ff', v: '#d9f3ff', t: '#2f7fb8', e: '#3b2a1c', m: '#3a4250', f: '#ff9b2f', h: '#ffe08a' }
const ART: Record<string, string[]> = {
  heart: ['.kk...kk.', 'krrk.krrk', 'krwrkrrrk', 'krrrrrrdk', 'krrrrrrdk', '.krrrrdk.', '..krrdk..', '...kdk...', '....k....'],
  food: ['.....kkk.', '....koook', '...kooyok', '..koooyok', '..kooobk.', '..kbobk..', '.kckkk...', 'kcck.....', '.kk......'],
  armor: ['kkk...kkk', 'kslkkkssk', 'ksslsssgk', '.kslssgk.', '.ksssggk.', '.ksssggk.', '.kssgggk.', '..kgggk..', '...kkk...'],
  air: ['..kkkkk..', '.kuuuuuk.', 'kuvvuuutk', 'kuvuuuutk', 'kuuuuuutk', 'kuuuuuttk', 'kuuuutttk', '.kuttttk.', '..kkkkk..'],
}
const dull: Record<string, string> = { heart: 'n', food: 'e', armor: 'm', air: 'q' }
const made = new Map<string, string>()
/** `part`: 1 full, 0.5 half, 0 empty. `hot` recolours hearts while burning. */
export function pip(kind: keyof typeof ART, part: 0 | 0.5 | 1, tone = ''): string {
  const id = kind + part + tone
  let u = made.get(id)
  if (u) return u
  const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = c.height = 9
  ART[kind].forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch === '.') return
    const rtl = kind === 'food' ? x < 5 : x > 4
    let col = ch === 'k' ? P.k : part === 0 || (part === 0.5 && rtl) ? P[dull[kind]] : P[ch]
    if (tone === 'fire' && ch !== 'k' && col !== P[dull[kind]]) col = ch === 'w' ? P.h : ch === 'd' ? '#d0601a' : P.f
    if (tone === 'sick' && ch !== 'k' && col !== P[dull[kind]]) col = ch === 'w' ? '#dcf0a0' : ch === 'd' ? '#5c7a22' : '#86a63a'
    g.fillStyle = col; g.fillRect(x, y, 1, 1)
  }))
  made.set(id, (u = c.toDataURL()))
  return u
}
export const row = (v: number) => Array.from({ length: 10 }, (_, i) => (v >= i * 2 + 2 ? 1 : v >= i * 2 + 1 ? 0.5 : 0) as 0 | 0.5 | 1)
