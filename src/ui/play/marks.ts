import type { Mark } from '../../game/map'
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
