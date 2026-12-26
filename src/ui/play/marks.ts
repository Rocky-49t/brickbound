import type { Mark } from '../../game/map'
import type { Game } from '../../game/game'
import { YIELDS, ringsOf, type Nuke } from '../../weapons/nuke'
/** Draws where fallout lies and how far bombs that are about to go off will reach, below everything else on the map. */
export function drawPeril(g: CanvasRenderingContext2D, W: number, H: number, x: number, z: number, zoom: number, turn: number, game: Game, k: number, plan?: { x: number; z: number; n: Nuke } | null) {
  const N = game.nuke; g.save(); g.translate(W / 2, H / 2); g.rotate(turn); g.scale(zoom, zoom); g.translate(-x, -z)
  for (const q of game.session.dust) {
    const t = q.age / q.life; if (t >= 1) continue; const long = q.r * (0.4 + 2.6 * Math.min(1, q.age / 240)), a = q.p * (1 - t) ** 1.4 * 0.5
    g.save(); g.translate(q.x, q.z); g.rotate(Math.atan2(q.wz, q.wx)); for (const [f, o] of [[1, 0.4], [0.72, 0.5], [0.42, 0.7]]) { const r = q.r * 0.75 * f, e = q.r * 1.05 * f, l = long * (0.55 + 0.45 * f); g.beginPath(); g.moveTo(0, -r); g.lineTo(l, -e); g.arc(l, 0, e, -Math.PI / 2, Math.PI / 2); g.lineTo(0, r); g.arc(0, 0, r, Math.PI / 2, (Math.PI * 3) / 2); g.closePath(); g.fillStyle = `rgba(150,232,72,${a * o})`; g.fill() } g.restore()
  }
  const ring = (X: number, Z: number, r: number, c: string, w = 2) => { g.beginPath(); g.arc(X, Z, r, 0, 7); g.lineWidth = (w * k) / zoom; g.strokeStyle = c; g.stroke() }
  for (const a of N.warned) { const on = Math.floor(Date.now() / 400) % 2; g.beginPath(); g.arc(a.p[0], a.p[2], a.r, 0, 7); g.fillStyle = on ? 'rgba(255,70,50,0.22)' : 'rgba(255,70,50,0.12)'; g.fill(); ring(a.p[0], a.p[2], a.r, '#ffd95e'); ring(a.p[0], a.p[2], a.r * 0.58, '#ff5a36'); if (YIELDS[a.kind].crater > 14) ring(a.p[0], a.p[2], YIELDS[a.kind].crater, '#c02a2a') }
  if (plan) for (const [, r, c] of ringsOf(plan.n)) { g.beginPath(); g.arc(plan.x, plan.z, r, 0, 7); g.globalAlpha = 0.1; g.fillStyle = c; g.fill(); g.globalAlpha = 1; ring(plan.x, plan.z, r, c) }
  for (const f of N.flying) { g.beginPath(); g.arc(f.p[0], f.p[2], (5 * k) / zoom, 0, 7); g.fillStyle = f.armed ? '#ff4a3a' : '#c4ccdb'; g.fill(); ring(f.p[0], f.p[2], (5 * k) / zoom, '#12141b') }
  g.restore()
}
/** Draws players, beds and waypoints over a map centred on (`x`, `z`). Returns where each one ended up. */
export function drawMarks(g: CanvasRenderingContext2D, W: number, H: number, x: number, z: number, zoom: number, turn: number, marks: Mark[], o: { clamp?: boolean; names?: boolean; k?: number } = {}): [number, number, Mark][] {
  const at: [number, number, Mark][] = [], k = o.k ?? 1, c = Math.cos(turn), s = Math.sin(turn), pad = 9 * k
  g.lineJoin = 'round'
  for (const m of marks) {
    const dx = (m.x - x) * zoom, dz = (m.z - z) * zoom
    let X = W / 2 + dx * c - dz * s, Y = H / 2 + dx * s + dz * c, far = false
    if (X < pad || Y < pad || X > W - pad || Y > H - pad) { if (!o.clamp || m.kind === 'player' && !m.me) continue; far = true; const f = Math.min((W / 2 - pad) / Math.max(1, Math.abs(X - W / 2)), (H / 2 - pad) / Math.max(1, Math.abs(Y - H / 2))); X = W / 2 + (X - W / 2) * f; Y = H / 2 + (Y - H / 2) * f }
    at.push([X, Y, m])
    g.save(); g.translate(X, Y); g.fillStyle = m.color; g.strokeStyle = '#12141b'; g.lineWidth = 2 * k
    if (m.kind === 'player') { g.rotate(-(m.yaw ?? 0) + turn); g.beginPath(); g.moveTo(0, -7 * k); g.lineTo(5 * k, 6 * k); g.lineTo(0, 3 * k); g.lineTo(-5 * k, 6 * k); g.closePath() }
    else if (m.kind === 'bed') { g.beginPath(); g.rect(-6 * k, -4 * k, 12 * k, 8 * k) }
    else if (m.kind === 'grave') { const q = (far || m.old ? 0.8 : 1.1) * k; g.beginPath(); g.moveTo(-5 * q, 7 * q); g.lineTo(-5 * q, -2 * q); g.arc(0, -2 * q, 5 * q, Math.PI, 0); g.lineTo(5 * q, 7 * q); g.closePath(); g.stroke(); g.fill(); g.fillStyle = '#12141b'; g.fillRect(-0.9 * q, -4 * q, 1.8 * q, 7 * q); g.fillRect(-2.8 * q, -2.2 * q, 5.6 * q, 1.8 * q); g.beginPath() }
    else { const r = (far ? 3.5 : 5) * k; g.rotate(Math.PI / 4); g.beginPath(); g.rect(-r, -r, r * 2, r * 2) }
    g.stroke(); g.fill(); g.restore()
    if (o.names && m.name && !far) { g.font = `600 ${12 * k}px ${getComputedStyle(document.body).fontFamily}`; g.textAlign = 'center'; g.lineWidth = 3 * k; g.strokeStyle = 'rgba(12,14,20,0.85)'; g.strokeText(m.name, X, Y - 11 * k); g.fillStyle = '#fff'; g.fillText(m.name, X, Y - 11 * k) }
  }
  return at
}
