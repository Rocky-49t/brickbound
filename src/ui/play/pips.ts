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
export function pip(kind: keyof typeof ART, part: 0 | 0.5 | 1, tone = '', real = false): string {
  const id = kind + part + tone + (real ? '!' : '')
  let u = made.get(id)
  if (u) return u
  if (real) { made.set(id, (u = glossy(kind, part, tone))); return u }
  const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = c.height = 9
  ART[kind].forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch === '.') return
    const rtl = kind === 'food' ? x < 5 : x > 4
    let col = ch === 'k' ? P.k : part === 0 || (part === 0.5 && rtl) ? P[dull[kind]] : P[ch]
    if (tone === 'fire' && ch !== 'k' && col !== P[dull[kind]]) col = ch === 'w' ? P.h : ch === 'd' ? '#d0601a' : P.f
    if (tone === 'sick' && ch !== 'k' && col !== P[dull[kind]]) col = ch === 'w' ? '#dcf0a0' : ch === 'd' ? '#5c7a22' : '#86a63a'
    if (tone === 'mount' && ch !== 'k' && col !== P[dull[kind]]) col = ch === 'w' ? '#ffe9c4' : ch === 'd' ? '#a8641c' : '#e39a3c'
    g.fillStyle = col; g.fillRect(x, y, 1, 1)
  }))
  made.set(id, (u = c.toDataURL()))
  return u
}
/** The same pictures as polished little objects, for the realistic pack. */
const SHAPE: Record<string, string> = {
  heart: 'M32 57C12 42 5 31 5 20 5 11 12 5 19.5 5 25 5 30 8 32 13 34 8 39 5 44.5 5 52 5 59 11 59 20 59 31 52 42 32 57Z',
  armor: 'M7 9L21 5C23 13 41 13 43 5L57 9 60 27 50 30 49 57C38 61 26 61 15 57L14 30 4 27Z',
  air: 'M32 6A26 26 0 1 1 31.9 6Z',
}
function glossy(kind: string, part: number, tone: string): string {
  const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = c.height = 64
  const TONES: Record<string, [string, string, string]> = { heart: ['#ff6a5e', '#c3121f', '#5c0410'], fire: ['#ffd56a', '#f0761c', '#7c2606'], mount: ['#ffd9a0', '#d98a2e', '#6b3a0c'], sick: ['#cfe07a', '#7d9a2c', '#36450e'], armor: ['#f4f7fb', '#98a4b4', '#454f5e'], air: ['#e8f8ff', '#6fbbe8', '#1f5f92'], food: ['#e2a05c', '#a55a24', '#4c2208'] }
  const paint = (path: Path2D, [a, b, d]: string[], dead: boolean) => {
    const f = g.createRadialGradient(22, 18, 2, 32, 32, 38); if (dead) { f.addColorStop(0, '#4b4443'); f.addColorStop(1, '#1d1817') } else { f.addColorStop(0, a); f.addColorStop(0.45, b); f.addColorStop(1, d) }
    g.fillStyle = f; g.fill(path); g.lineWidth = 3.4; g.strokeStyle = 'rgba(12, 7, 6, 0.9)'; g.stroke(path)
    if (!dead) { g.save(); g.clip(path); const s = g.createLinearGradient(0, 4, 0, 32); s.addColorStop(0, 'rgba(255,255,255,0.75)'); s.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = s; g.beginPath(); g.ellipse(22, 16, kind === 'armor' ? 26 : 12, 8, kind === 'heart' ? -0.5 : 0, 0, 7); g.fill(); g.restore() }
  }
  const draw = (dead: boolean) => {
    if (kind === 'food') { // a roast leg with its bone
      const bone = new Path2D('M24 40L12 52C8 49 3 53 6 57 4 61 10 63 12 59 16 62 19 57 15 54L28 44Z'); paint(bone, ['#fffaf0', '#dccfb2', '#8a7a58'], dead)
      paint(new Path2D('M22 45C14 34 20 14 36 7 48 2 60 10 58 24 56 40 36 52 22 45Z'), TONES.food, dead); if (!dead) { g.strokeStyle = 'rgba(70, 28, 6, 0.5)'; g.lineWidth = 2; for (const k of [0, 1, 2]) { g.beginPath(); g.moveTo(34 + k * 7, 14 + k * 4); g.lineTo(27 + k * 7, 30 + k * 3); g.stroke() } }
    } else paint(new Path2D(SHAPE[kind]), TONES[tone || kind] ?? TONES[kind], dead)
  }
  if (part < 1) draw(true)
  if (part > 0) { g.save(); if (part < 1) { g.beginPath(); g.rect(kind === 'food' ? 32 : 0, 0, 32, 64); g.clip() } draw(false); g.restore() }
  return c.toDataURL()
}
export const row = (v: number, n = 10) => Array.from({ length: n }, (_, i) => (v >= i * 2 + 2 ? 1 : v >= i * 2 + 1 ? 0.5 : 0) as 0 | 0.5 | 1)
