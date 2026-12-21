import type { SoundKind } from '../content/blocks'
import type { Settings } from './settings'
type Bus = 'effects' | 'ambience' | 'music' | 'ui'

/** Every sound is synthesised, so there is nothing to download or license. */
class Sound {
  private c: AudioContext | null = null
  private out!: GainNode
  private bus = {} as Record<Bus, GainNode>
  private noise!: AudioBuffer
  private s: Settings | null = null
  private wind?: GainNode; private rain?: GainNode
  private nextNote = 0; private nextBird = 0
  ear = { x: 0, y: 0, z: 0, yaw: 0 }

  /** Browsers only allow sound after a click or key press. */
  wake() {
    if (this.c) { if (this.c.state === 'suspended') void this.c.resume(); return }
    try { this.c = new AudioContext() } catch { return }
    const c = this.c
    this.out = c.createGain(); const comp = c.createDynamicsCompressor(); this.out.connect(comp).connect(c.destination)
    for (const b of ['effects', 'ambience', 'music', 'ui'] as Bus[]) { this.bus[b] = c.createGain(); this.bus[b].connect(this.out) }
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate)
    const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    if (this.s) this.volumes(this.s)
  }
  volumes(s: Settings) {
    this.s = s
    if (!this.c) return
    const set = (g: GainNode, v: number) => g.gain.setTargetAtTime(v * v, this.c!.currentTime, 0.05)
    set(this.out, s.master); set(this.bus.effects, s.effects); set(this.bus.ambience, s.ambience); set(this.bus.music, s.music); set(this.bus.ui, s.uiVolume)
  }
  private at(bus: Bus, p?: { x: number; y: number; z: number }): AudioNode | null {
    if (!this.c) return null
    if (!p) return this.bus[bus]
    const dx = p.x - this.ear.x, dy = p.y - this.ear.y, dz = p.z - this.ear.z, d = Math.hypot(dx, dy, dz)
    if (d > 60) return null
    const g = this.c.createGain(), n = this.c.createStereoPanner()
    g.gain.value = 1 / (1 + (d / 9) ** 2); n.pan.value = d < 1.5 ? 0 : Math.max(-0.8, Math.min(0.8, (dx * Math.cos(this.ear.yaw) - dz * Math.sin(this.ear.yaw)) / d))
    g.connect(n).connect(this.bus[bus]); return g
  }
  private burst(to: AudioNode, type: BiquadFilterType, f: number, q: number, len: number, vol: number, delay = 0) {
    const c = this.c!, t = c.currentTime + delay, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain()
    s.buffer = this.noise; b.type = type; b.frequency.value = f * (0.88 + Math.random() * 0.24); b.Q.value = q
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0008, t + len)
    s.connect(b).connect(g).connect(to); s.start(t, Math.random() * 1.5, len + 0.05)
  }
  private tone(to: AudioNode, type: OscillatorType, f0: number, f1: number, len: number, vol: number, delay = 0, attack = 0.004) {
    const c = this.c!, t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain()
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len)
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0005, t + len)
    o.connect(g).connect(to); o.start(t); o.stop(t + len + 0.05)
  }
  block(k: SoundKind, act: 'place' | 'break' | 'step', p?: { x: number; y: number; z: number }) {
    const to = this.at('effects', p); if (!to) return
    const v = act === 'step' ? 0.16 : act === 'place' ? 0.5 : 0.6, L = act === 'break' ? 1.7 : act === 'step' ? 0.7 : 1, r = 0.92 + Math.random() * 0.16
    switch (k) {
      case 'stone': this.burst(to, 'bandpass', 1500, 1.1, 0.07 * L, v); this.tone(to, 'triangle', 190 * r, 90, 0.07 * L, v * 0.5); if (act === 'break') this.burst(to, 'bandpass', 900, 1, 0.12, v * 0.6, 0.05); break
      case 'wood': this.tone(to, 'triangle', 260 * r, 120, 0.09 * L, v * 0.9); this.burst(to, 'bandpass', 700, 2, 0.06 * L, v * 0.7); break
      case 'grass': this.burst(to, 'highpass', 2600, 0.6, 0.1 * L, v * 0.5); this.burst(to, 'lowpass', 500, 0.5, 0.06 * L, v * 0.6); break
      case 'sand': this.burst(to, 'bandpass', 2900, 0.5, 0.14 * L, v * 0.55); break
      case 'snow': this.burst(to, 'bandpass', 1900, 0.8, 0.12 * L, v * 0.5); this.burst(to, 'highpass', 4200, 0.8, 0.05, v * 0.25, 0.03); break
      case 'glass': for (const f of [2100, 3150, 4400]) this.tone(to, 'sine', f * r, f * 0.98, (act === 'break' ? 0.3 : 0.09) * L, v * 0.2, Math.random() * (act === 'break' ? 0.09 : 0.01)); if (act === 'break') this.burst(to, 'highpass', 5000, 0.7, 0.2, v * 0.5); break
      case 'metal': for (const f of [430, 1130, 1870]) this.tone(to, 'sine', f * r, f * 0.99, 0.2 * L, v * 0.22); this.burst(to, 'bandpass', 2600, 2, 0.04, v * 0.5); break
      case 'cloth': this.burst(to, 'lowpass', 900, 0.4, 0.09 * L, v * 0.8); break
    }
  }
  door(open: boolean, p: { x: number; y: number; z: number }) { const to = this.at('effects', p); if (to) { this.tone(to, 'triangle', open ? 170 : 230, open ? 240 : 110, 0.16, 0.35); this.burst(to, 'bandpass', 620, 3, 0.09, 0.45, open ? 0 : 0.1) } }
  ui(k: 'click' | 'open' | 'close' | 'chat' | 'error' | 'coin' | 'pop' | 'whoosh' | 'shutter') {
    const to = this.at('ui'); if (!to) return
    if (k === 'click') this.tone(to, 'triangle', 620, 480, 0.05, 0.18)
    else if (k === 'open') { this.tone(to, 'triangle', 380, 560, 0.09, 0.16) } else if (k === 'close') this.tone(to, 'triangle', 520, 340, 0.09, 0.14)
    else if (k === 'chat') { this.tone(to, 'sine', 880, 880, 0.09, 0.14); this.tone(to, 'sine', 1174, 1174, 0.12, 0.12, 0.07) }
    else if (k === 'error') { this.tone(to, 'square', 190, 150, 0.12, 0.08) } else if (k === 'coin') { this.tone(to, 'sine', 988, 988, 0.08, 0.16); this.tone(to, 'sine', 1319, 1319, 0.28, 0.16, 0.08) }
    else if (k === 'pop') this.tone(to, 'sine', 420, 760, 0.07, 0.2)
    else if (k === 'whoosh') this.burst(to, 'bandpass', 900, 0.8, 0.28, 0.4)
    else { this.burst(to, 'highpass', 3000, 0.8, 0.03, 0.5); this.burst(to, 'highpass', 2200, 0.8, 0.04, 0.4, 0.09) }
  }
  /** Call often. Runs wind, rain, birds, crickets and the generative music. */
  ambient(hour: number, wet: number, outdoors: number, snow: boolean) {
    const c = this.c; if (!c || c.state !== 'running') return
    const loop = (type: BiquadFilterType, f: number) => { const s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true; b.type = type; b.frequency.value = f; g.gain.value = 0; s.connect(b).connect(g).connect(this.bus.ambience); s.start(); return g }
    this.wind ??= loop('lowpass', 320); this.rain ??= loop('highpass', 1700)
    const t = c.currentTime
    this.wind.gain.setTargetAtTime((0.05 + 0.03 * Math.sin(t * 0.21) + (snow ? wet * 0.08 : 0)) * (0.3 + 0.7 * outdoors), t, 0.6)
    this.rain.gain.setTargetAtTime(snow ? 0 : wet * 0.13 * (0.25 + 0.75 * outdoors), t, 0.6)
    const day = hour > 5.5 && hour < 19.5
    if (t > this.nextBird && wet < 0.3) {
      this.nextBird = t + (day ? 3 + Math.random() * 9 : 0.9 + Math.random() * 1.4)
      const g = c.createGain(), p = c.createStereoPanner(); g.gain.value = 0.35 * outdoors; p.pan.value = Math.random() * 1.6 - 0.8; g.connect(p).connect(this.bus.ambience)
      if (day) { const f = 2300 + Math.random() * 1700, n = 2 + Math.floor(Math.random() * 4); for (let i = 0; i < n; i++) this.tone(g, 'sine', f * (1 + Math.random() * 0.25), f * (0.85 + Math.random() * 0.4), 0.09, 0.09, i * 0.13, 0.02) }
      else for (let i = 0; i < 4; i++) this.tone(g, 'sine', 4300, 4250, 0.035, 0.05, i * 0.055, 0.01)
    }
    if (t > this.nextNote) this.phrase(day, t)
  }
  private phrase(day: boolean, t: number) {
    const c = this.c!, root = [146.83, 130.81, 164.81, 110][Math.floor(t / 95) % 4], scale = day ? [0, 2, 4, 7, 9, 12, 14, 16] : [0, 3, 5, 7, 10, 12, 15, 17]
    // Phrases with long rests, so it never becomes wallpaper.
    if (Math.random() < 0.28) { this.nextNote = t + 14 + Math.random() * 16; return }
    const verb = c.createDelay(1), fb = c.createGain(), mix = c.createGain(); verb.delayTime.value = 0.37; fb.gain.value = 0.42; mix.connect(this.bus.music); mix.connect(verb); verb.connect(fb).connect(verb); fb.connect(this.bus.music)
    const f = (i: number) => root * 2 ** (scale[i % 8] / 12), k = Math.floor(Math.random() * 3)
    for (const i of [0, 2 + k % 2, 4]) this.tone(mix, 'sine', f(i), f(i), 7, 0.075, 0, 2.2)
    let i = 3 + k, at = 0.8
    for (let n = 0; n < 5 + Math.floor(Math.random() * 5); n++) { this.tone(mix, 'triangle', f(i) * 2, f(i) * 2, 1.7, 0.06, at, 0.015); this.tone(mix, 'sine', f(i) * 4, f(i) * 4, 0.7, 0.014, at, 0.01); i = Math.max(0, Math.min(7, i + Math.floor(Math.random() * 5) - 2)); at += [0.37, 0.74, 0.74, 1.11][Math.floor(Math.random() * 4)] }
    setTimeout(() => mix.disconnect(), 16000); setTimeout(() => { verb.disconnect(); fb.disconnect() }, 22000)
    this.nextNote = t + at + 3
  }
  quiet() { if (!this.c) return; const t = this.c.currentTime; this.wind?.gain.setTargetAtTime(0, t, 0.2); this.rain?.gain.setTargetAtTime(0, t, 0.2); this.nextNote = t + 5 }
}
export const sound = new Sound()
