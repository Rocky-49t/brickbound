import type { SoundKind } from '../content/blocks'
import type { Settings } from './settings'
type Bus = 'effects' | 'ambience' | 'music' | 'ui'

export type Fx = 'nuke' | 'alarm' | 'geiger' | 'servo' | 'ping' | 'shot0' | 'shot1' | 'shot2' | 'shot3' | 'hush' | 'dry' | 'magout' | 'magin' | 'round' | 'bolt' | 'struck' | 'felled' | 'thwip' | 'ping' | 'grown' | 'shrunk' | 'boing' | 'parry' | 'hurt' | 'die' | 'thud' | 'crash' | 'smack' | 'crit' | 'tap' | 'swing' | 'shield' | 'snap' | 'hiss' | 'munch' | 'burp' | 'twang' | 'arrow' | 'cast' | 'throw' | 'splash' | 'swim' | 'fill' | 'pour' | 'lava' | 'bubble' | 'equip' | 'grow' | 'spark' | 'fuse' | 'boom' | 'chest' | 'chestshut' | 'puff' | 'blink' | 'milk' | 'shear' | 'heart' | 'bed' | 'fire' | 'glide' | 'chute' | 'eject' | 'clank' | 'ratchet' | 'page' | 'chew' | 'hoof' | 'clop' | 'gun1' | 'gun2' | 'gun3' | 'launch' | 'jet' | 'hit' | 'crack' | 'whizz' | 'seek' | 'locked' | 'deep'

/** Sounds that go on for as long as something keeps asking for them. */
export type Hum = 'horn' | 'whistle' | 'siren' | 'beep' | 'note' | 'diesel' | 'steam' | 'motor' | 'prop' | 'drill' | 'wind' | 'skid' | 'winch' | 'rails' | 'water' | 'road' | 'loose' | 'planks' | 'tracks' | 'jet' | 'chop'
interface Voice {
  /** Tones: shape, times the pitch, loudness, cents off. */
  osc?: [OscillatorType, number, number, number?][]
  /** Hiss: filter, hertz, sharpness, loudness, and whether it follows the pitch. */
  air?: [BiquadFilterType, number, number, number, boolean?][]
  /** Beats in the loudness: shape, times a second, how deep, whether they follow the pitch. */
  beat?: [OscillatorType, number, number, boolean?]
  /** Glides up and down: times a second, cents. */
  wail?: [number, number]
  low?: number; slow?: number
}
const VOICES: Record<Hum, Voice> = {
  horn: { osc: [['sawtooth', 1, 0.2], ['sawtooth', 1.26, 0.17, 6], ['square', 0.5, 0.05], ['sawtooth', 1.498, 0.1, -5]], low: 1500, slow: 0.035 },
  whistle: { osc: [['triangle', 1, 0.2], ['triangle', 1.26, 0.17], ['triangle', 1.5, 0.15], ['sine', 2, 0.06]], air: [['bandpass', 1900, 1.2, 0.3], ['highpass', 4200, 0.6, 0.1]], slow: 0.12 },
  siren: { osc: [['sawtooth', 1, 0.14], ['square', 1, 0.05, 8]], wail: [0.32, 700], low: 2600, slow: 0.1 },
  beep: { osc: [['square', 1, 0.1], ['sine', 2, 0.05]], beat: ['square', 2.6, 1], low: 4000, slow: 0.01 },
  note: { osc: [['triangle', 1, 0.3], ['sine', 2, 0.08], ['sine', 3, 0.03]], slow: 0.03 },
  diesel: { osc: [['sawtooth', 1, 0.3], ['square', 0.5, 0.2, 9], ['triangle', 2, 0.14]], air: [['bandpass', 240, 0.8, 0.5]], beat: ['sawtooth', 0.5, 0.45, true], low: 420, slow: 0.15 },
  steam: { air: [['bandpass', 520, 0.7, 0.9], ['highpass', 2600, 0.5, 0.16]], beat: ['sine', 1, 1, true], slow: 0.2 },
  motor: { osc: [['sawtooth', 1, 0.05], ['sine', 4, 0.1], ['sine', 6.03, 0.05]], low: 2400, slow: 0.2 },
  prop: { osc: [['sawtooth', 1, 0.16]], air: [['bandpass', 480, 0.5, 0.7]], beat: ['sine', 1, 0.6, true], low: 900, slow: 0.25 },
  drill: { osc: [['square', 1, 0.08], ['sawtooth', 1.51, 0.08]], air: [['bandpass', 1500, 0.8, 0.45], ['lowpass', 260, 0.8, 0.5]], beat: ['triangle', 0.25, 0.5, true], low: 2200, slow: 0.1 },
  wind: { air: [['bandpass', 520, 0.6, 0.7, true]], slow: 0.4 },
  skid: { osc: [['sawtooth', 1, 0.05]], air: [['bandpass', 1250, 5, 0.5], ['bandpass', 2100, 7, 0.2]], slow: 0.05 },
  winch: { osc: [['sawtooth', 1, 0.05], ['triangle', 2.5, 0.05]], air: [['bandpass', 2600, 3, 0.16]], beat: ['square', 0.12, 0.8, true], low: 3000, slow: 0.05 },
  rails: { air: [['bandpass', 380, 0.7, 0.8, true], ['bandpass', 2900, 5, 0.06]], slow: 0.25 },
  road: { air: [['bandpass', 520, 0.6, 0.6, true], ['lowpass', 170, 0.7, 0.8], ['highpass', 3600, 0.5, 0.05]], slow: 0.2 },
  loose: { air: [['bandpass', 900, 0.7, 0.55, true], ['highpass', 3100, 0.6, 0.22], ['lowpass', 210, 0.8, 0.6]], beat: ['sawtooth', 0.031, 0.45, true], slow: 0.12 },
  planks: { air: [['lowpass', 240, 1.4, 1], ['bandpass', 640, 2.2, 0.35]], beat: ['triangle', 0.02, 0.75, true], slow: 0.12 },
  tracks: { osc: [['square', 0.25, 0.03]], air: [['bandpass', 1900, 3.2, 0.4], ['bandpass', 420, 1.6, 0.7]], beat: ['square', 0.03, 0.7, true], low: 3400, slow: 0.08 },
  jet: { osc: [['sawtooth', 1, 0.035], ['sine', 1.007, 0.05]], air: [['bandpass', 340, 0.5, 1], ['bandpass', 1700, 0.8, 0.5, true], ['highpass', 4200, 0.6, 0.14], ['lowpass', 120, 0.8, 0.9]], low: 5200, slow: 0.35 },
  chop: { osc: [['sawtooth', 4, 0.05], ['triangle', 2, 0.1]], air: [['lowpass', 190, 1.2, 1.3], ['bandpass', 620, 0.8, 0.45]], beat: ['sawtooth', 1, 0.85, true], low: 1100, slow: 0.2 },
  water: { air: [['lowpass', 620, 0.7, 0.8], ['bandpass', 1700, 0.8, 0.2]], beat: ['sine', 0.7, 0.35], slow: 0.4 },
}
interface Live { out: GainNode; pan: StereoPannerNode; vol: GainNode; follow: ((f: number) => void)[]; ends: AudioScheduledSourceNode[]; t: number; slow: number }

/** Every sound is synthesised, so there is nothing to download or license. */
class Sound {
  private c: AudioContext | null = null
  private out!: GainNode
  private bus = {} as Record<Bus, GainNode>
  private noise!: AudioBuffer
  private s: Settings | null = null
  private wind?: GainNode; private rain?: GainNode
  private nextNote = 0; private nextBird = 0; private nextDrip = 0; private muffle?: BiquadFilterNode
  ear = { x: 0, y: 0, z: 0, yaw: 0 }
  /** Where a place really is; blocks of moving things are given by their place in the yard. */
  where: (x: number, y: number, z: number) => [number, number, number] = (x, y, z) => [x, y, z]

  /** Browsers only allow sound after a click or key press. */
  wake() {
    if (this.c) { if (this.c.state === 'suspended') void this.c.resume(); return }
    try { this.c = new AudioContext() } catch { return }
    const c = this.c
    this.out = c.createGain(); const comp = c.createDynamicsCompressor(); this.muffle = c.createBiquadFilter(); this.muffle.type = 'lowpass'; this.muffle.frequency.value = 20000; this.out.connect(this.muffle).connect(comp).connect(c.destination)
    for (const b of ['effects', 'ambience', 'music', 'ui'] as Bus[]) { this.bus[b] = c.createGain(); this.bus[b].connect(this.out) }
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate)
    const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    if (this.s) this.volumes(this.s)
  }
  private muted = false
  /** For the frame of the two-player test that is not in use. */
  mute(on: boolean) { this.muted = on; if (this.s) this.volumes(this.s) }
  volumes(s: Settings) {
    this.s = s
    if (!this.c) return
    const set = (g: GainNode, v: number) => g.gain.setTargetAtTime(v * v, this.c!.currentTime, 0.05)
    set(this.out, this.muted ? 0 : s.master); set(this.bus.effects, s.effects); set(this.bus.ambience, s.ambience); set(this.bus.music, s.music); set(this.bus.ui, s.uiVolume)
  }
  private at(bus: Bus, p?: { x: number; y: number; z: number }): AudioNode | null {
    if (!this.c) return null
    if (!p) return this.bus[bus]
    const q = this.where(p.x, p.y, p.z), dx = q[0] - this.ear.x, dy = q[1] - this.ear.y, dz = q[2] - this.ear.z, d = Math.hypot(dx, dy, dz)
    if (d > 60) return null
    const g = this.c.createGain(), n = this.c.createStereoPanner()
    g.gain.value = 1 / (1 + (d / 9) ** 2); n.pan.value = d < 1.5 ? 0 : Math.max(-0.8, Math.min(0.8, (dx * Math.cos(this.ear.yaw) - dz * Math.sin(this.ear.yaw)) / d))
    g.connect(n).connect(this.bus[bus]); return g
  }
  private live = new Map<string, Live>()
  /** Keeps a sound going. Call it again and again; when nobody does, it fades. `f` is its pitch in hertz. */
  hum(id: string, kind: Hum, p: [number, number, number] | null, f: number, vol: number, far = 48) {
    const c = this.c; if (!c || c.state !== 'running') return
    const dx = p ? p[0] - this.ear.x : 0, dy = p ? p[1] - this.ear.y : 0, dz = p ? p[2] - this.ear.z : 0, d = Math.hypot(dx, dy, dz), near = Math.max(0, 1 - d / far), v = p ? vol * near ** 1.5 / (1 + (d / (far * 0.35)) ** 2) : vol, t = c.currentTime
    let l = this.live.get(id)
    if (!l) {
      if (v < 0.004 || this.live.size >= 18) return
      const V = VOICES[kind], out = c.createGain(), pan = c.createStereoPanner(), vol = c.createGain(), low = c.createBiquadFilter(), into = c.createGain(), follow: Live['follow'] = [], ends: AudioScheduledSourceNode[] = [], slow = V.slow ?? 0.1
      low.type = 'lowpass'; low.frequency.value = V.low ?? 12000; vol.gain.value = 0; into.connect(low).connect(out).connect(vol).connect(pan).connect(this.bus.effects)
      for (const [type, times, g, cents] of V.osc ?? []) { const o = c.createOscillator(), a = c.createGain(); o.type = type; o.detune.value = cents ?? 0; a.gain.value = g; o.connect(a).connect(into); follow.push((f) => o.frequency.setTargetAtTime(Math.min(9000, f * times), c.currentTime, 0.06)); o.frequency.value = Math.min(9000, f * times); o.start(); ends.push(o) }
      if (V.wail) { const w = c.createOscillator(), a = c.createGain(); w.frequency.value = V.wail[0]; a.gain.value = V.wail[1]; w.connect(a); for (const o of ends) a.connect((o as OscillatorNode).detune); w.start(); ends.push(w) }
      for (const [type, hz, q, g, with_] of V.air ?? []) { const s = c.createBufferSource(), b = c.createBiquadFilter(), a = c.createGain(); s.buffer = this.noise; s.loop = true; b.type = type; b.frequency.value = with_ ? f : hz; b.Q.value = q; a.gain.value = g; s.connect(b).connect(a).connect(into); if (with_) follow.push((f) => b.frequency.setTargetAtTime(Math.min(9000, f), c.currentTime, 0.1)); s.start(0, Math.random()); ends.push(s) }
      if (V.beat) { const [type, hz, deep, with_] = V.beat, b = c.createOscillator(), a = c.createGain(); b.type = type; b.frequency.value = with_ ? f * hz : hz; a.gain.value = deep / 2; out.gain.value = 1 - deep / 2; b.connect(a).connect(out.gain); if (with_) follow.push((f) => b.frequency.setTargetAtTime(f * hz, c.currentTime, 0.06)); b.start(); ends.push(b) }
      this.live.set(id, (l = { out, pan, vol, follow, ends, t, slow }))
    }
    l.t = t; for (const q of l.follow) q(f); l.vol.gain.setTargetAtTime(v, t, l.slow); l.pan.pan.setTargetAtTime(d < 1.5 ? 0 : Math.max(-0.8, Math.min(0.8, (dx * Math.cos(this.ear.yaw) - dz * Math.sin(this.ear.yaw)) / d)), t, 0.08)
  }
  /** Ends the sounds that nobody asks for any more. */
  settle(all = false) {
    const c = this.c; if (!c) return
    for (const [id, l] of this.live) { if (!all && c.currentTime - l.t < 0.2) continue; this.live.delete(id); const t = c.currentTime; l.vol.gain.cancelScheduledValues(t); l.vol.gain.setTargetAtTime(0, t, Math.min(0.12, l.slow)); for (const e of l.ends) e.stop(t + 0.7); setTimeout(() => l.pan.disconnect(), 900) }
  }
  /** One stroke of a bell. */
  bell(p: { x: number; y: number; z: number }, f: number, vol = 1) { const to = this.at('effects', p); if (to) for (const [k, g, l] of [[1, 0.3, 2.6], [2, 0.16, 1.9], [2.4, 0.12, 1.5], [3, 0.08, 1.1], [4.5, 0.05, 0.7], [0.5, 0.12, 3]]) this.tone(to, 'sine', f * k, f * k * 0.998, l, g * vol) }
  /** A hull that works in the waves or in a turn: wood creaks, metal groans. Bigger ones are lower. */
  creak(p: { x: number; y: number; z: number }, metal: boolean, big: number, vol = 1) {
    const to = this.at('effects', p); if (!to) return; const k = (1.35 - Math.min(1, big) * 0.6) * (0.85 + Math.random() * 0.35)
    if (metal) { this.tone(to, 'sawtooth', 74 * k, 58 * k, 1.1, vol * 0.05, 0, 0.3); this.tone(to, 'sine', 231 * k, 196 * k, 1.5, vol * 0.05, 0.05, 0.4); this.tone(to, 'sine', 347 * k, 372 * k, 1.1, vol * 0.022, 0.15, 0.35); return }
    // Wood lets go in little steps that come faster and then slower again.
    const n = 9 + Math.floor(Math.random() * 9); let t = 0; for (let i = 0; i < n; i++) { const u = i / n, f = (300 + Math.sin(u * Math.PI) * 170) * k; this.burst(to, 'bandpass', f, 9, 0.045, vol * 1.3 * Math.sin((u * 0.9 + 0.1) * Math.PI), t); this.tone(to, 'triangle', f * 0.5, f * 0.46, 0.04, vol * 0.12, t); t += 0.05 - Math.sin(u * Math.PI) * 0.026 + Math.random() * 0.008 }
  }
  /** Two axles over the gap between two rails. */
  clack(p: { x: number; y: number; z: number }, vol = 1, gap = 0.13) { const to = this.at('effects', p); if (to) for (const t of [0, gap]) { this.burst(to, 'bandpass', 1500, 2.4, 0.05, vol * 0.4, t); this.tone(to, 'triangle', 150, 74, 0.08, vol * 0.3, t) } }
  /** Small things sound higher and large ones lower. */
  private pitch = 1
  private burst(to: AudioNode, type: BiquadFilterType, f: number, q: number, len: number, vol: number, delay = 0) {
    const c = this.c!, t = c.currentTime + delay, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain()
    s.buffer = this.noise; b.type = type; b.frequency.value = f * this.pitch * (0.88 + Math.random() * 0.24); b.Q.value = q
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0008, t + len)
    s.connect(b).connect(g).connect(to); s.start(t, Math.random() * 1.5, len + 0.05)
  }
  private tone(to: AudioNode, type: OscillatorType, f0: number, f1: number, len: number, vol: number, delay = 0, attack = 0.004) {
    const c = this.c!, t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain()
    o.type = type; o.frequency.setValueAtTime(f0 * this.pitch, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1 * this.pitch), t + len)
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0005, t + len)
    o.connect(g).connect(to); o.start(t); o.stop(t + len + 0.05)
  }
  /** A handful of tiny grains, like crumbling earth or gravel. */
  private grains(to: AudioNode, n: number, f: number, spread: number, len: number, vol: number, over: number, type: BiquadFilterType = 'bandpass', q = 0.9) {
    for (let i = 0; i < n; i++) this.burst(to, type, f * (1 + (Math.random() - 0.5) * spread), q, len * (0.6 + Math.random() * 0.8), vol * (1 - (i / n) * 0.55) * (0.6 + Math.random() * 0.6), (i / n) * over * (0.8 + Math.random() * 0.4))
  }
  block(k: SoundKind, act: 'place' | 'break' | 'step' | 'dig', p?: { x: number; y: number; z: number }, pitch = 1) {
    this.pitch = pitch; try { this.hit(k, act, p) } finally { this.pitch = 1 }
  }
  private hit(k: SoundKind, act: 'place' | 'break' | 'step' | 'dig', p?: { x: number; y: number; z: number }) {
    const to = this.at('effects', p); if (!to) return
    const brk = act === 'break', step = act === 'step', v = step ? 0.15 : act === 'dig' ? 0.26 : act === 'place' ? 0.48 : 0.58, L = brk ? 1.7 : step || act === 'dig' ? 0.75 : 1, r = 0.9 + Math.random() * 0.2
    const N = (n: number) => Math.max(1, Math.round(brk ? n * 1.9 : step || act === 'dig' ? n * 0.6 : n))
    switch (k) {
      case 'stone': this.burst(to, 'bandpass', 1500, 1.1, 0.07 * L, v); this.tone(to, 'triangle', 190 * r, 90, 0.07 * L, v * 0.5); if (brk) this.grains(to, 4, 1100, 0.8, 0.05, v * 0.55, 0.16); break
      case 'deep': this.burst(to, 'bandpass', 760, 1.3, 0.09 * L, v * 1.1); this.tone(to, 'triangle', 120 * r, 58, 0.11 * L, v * 0.8); if (brk) this.grains(to, 4, 600, 0.7, 0.07, v * 0.6, 0.2); break
      case 'brick': this.tone(to, 'square', 520 * r, 300, 0.035 * L, v * 0.16); this.burst(to, 'bandpass', 2100, 1.6, 0.05 * L, v * 0.9); if (brk) this.grains(to, 5, 1700, 0.9, 0.04, v * 0.6, 0.18); break
      case 'ceramic': this.tone(to, 'sine', 1240 * r, 1180, 0.07 * L, v * 0.3); this.tone(to, 'triangle', 640 * r, 520, 0.05 * L, v * 0.4); this.burst(to, 'bandpass', 3000, 2, 0.03 * L, v * 0.6); if (brk) this.grains(to, 5, 3600, 0.7, 0.04, v * 0.5, 0.16); break
      case 'wood': this.tone(to, 'triangle', 260 * r, 120, 0.09 * L, v * 0.9); this.burst(to, 'bandpass', 700, 2, 0.06 * L, v * 0.7); if (brk) this.grains(to, 3, 1300, 0.6, 0.04, v * 0.5, 0.12); break
      case 'dirt': this.tone(to, 'sine', 105 * r, 52, 0.09 * L, v * 0.75); this.grains(to, N(5), 620, 0.9, 0.034, v * 0.85, 0.06 * L, 'bandpass', 0.7); this.grains(to, N(3), 1700, 0.6, 0.016, v * 0.22, 0.07 * L); break
      case 'mud': this.tone(to, 'sine', 210 * r, 70, 0.13 * L, v * 0.6); this.burst(to, 'lowpass', 420, 2.4, 0.14 * L, v * 0.9); this.tone(to, 'sine', 330 * r, 520, 0.05, v * 0.16, 0.08); break
      case 'gravel': this.grains(to, N(8), 1500, 1.1, 0.022, v * 0.85, 0.11 * L, 'bandpass', 1.3); this.burst(to, 'lowpass', 340, 0.6, 0.07 * L, v * 0.6); break
      case 'grass': this.grains(to, N(4), 540, 0.8, 0.036, v * 0.6, 0.06 * L, 'bandpass', 0.7); this.burst(to, 'highpass', 3000, 0.5, 0.1 * L, v * 0.32); break
      case 'plant': this.burst(to, 'highpass', 3400, 0.6, 0.07 * L, v * 0.4); this.burst(to, 'bandpass', 1500, 0.8, 0.05 * L, v * 0.4); break
      case 'leaves': this.grains(to, N(5), 4200, 0.7, 0.03, v * 0.36, 0.12 * L, 'highpass', 0.6); this.burst(to, 'bandpass', 2300, 0.5, 0.11 * L, v * 0.25); break
      case 'sand': this.burst(to, 'bandpass', 2900, 0.5, 0.14 * L, v * 0.5); if (!step) this.burst(to, 'lowpass', 460, 0.5, 0.08 * L, v * 0.45); break
      case 'snow': this.burst(to, 'bandpass', 1900, 0.8, 0.12 * L, v * 0.5); this.grains(to, N(3), 3600, 0.4, 0.025, v * 0.24, 0.08, 'highpass'); break
      case 'glass': for (const f of [2100, 3150, 4400]) this.tone(to, 'sine', f * r, f * 0.98, (brk ? 0.3 : 0.09) * L, v * 0.2, Math.random() * (brk ? 0.09 : 0.01)); if (brk) this.burst(to, 'highpass', 5000, 0.7, 0.2, v * 0.5); break
      case 'crystal': for (const [i, f] of [1568, 2093, 2637, 3136].entries()) this.tone(to, 'sine', f * r, f * r, (brk ? 0.6 : 0.24) * L, v * 0.13, i * (brk ? 0.035 : 0.012)); this.burst(to, 'bandpass', 2600, 2, 0.04, v * 0.4); break
      case 'metal': for (const f of [430, 1130, 1870]) this.tone(to, 'sine', f * r, f * 0.99, 0.2 * L, v * 0.22); this.burst(to, 'bandpass', 2600, 2, 0.04, v * 0.5); break
      case 'cloth': this.burst(to, 'lowpass', 900, 0.4, 0.09 * L, v * 0.8); break
      case 'water': this.fx('splash', p, 0.5); break
    }
  }
  door(open: boolean, p: { x: number; y: number; z: number }) { const to = this.at('effects', p); if (to) { this.tone(to, 'triangle', open ? 170 : 230, open ? 240 : 110, 0.16, 0.35); this.burst(to, 'bandpass', 620, 3, 0.09, 0.45, open ? 0 : 0.1) } }
  /** Everything that is neither a block nor a button. */
  fx(k: Fx, p?: { x: number; y: number; z: number }, g = 1) {
    const to = this.at('effects', p); if (!to) return
    const r = 0.92 + Math.random() * 0.16, B = (t: BiquadFilterType, f: number, q: number, l: number, v: number, d = 0) => this.burst(to, t, f, q, l, v * g, d), T = (t: OscillatorType, a: number, b: number, l: number, v: number, d = 0, at = 0.004) => this.tone(to, t, a * r, b * r, l, v * g, d, at)
    switch (k) {
      case 'hurt': T('sawtooth', 330, 150, 0.16, 0.16); T('triangle', 240, 110, 0.18, 0.4); B('lowpass', 700, 0.8, 0.08, 0.5); break
      case 'die': T('sawtooth', 280, 60, 0.7, 0.16); T('triangle', 200, 45, 0.9, 0.4); B('lowpass', 400, 0.7, 0.4, 0.4); break
      case 'crash': T('sine', 110, 34, 0.4, 0.9); B('lowpass', 700, 0.6, 0.35, 1.1); B('bandpass', 1900, 1.1, 0.2, 0.7, 0.01); T('triangle', 420, 300, 0.18, 0.3); this.grains(to, 7, 1500, 0.5, 0.05, 0.4 * g, 1.1); break
      case 'servo': T('sawtooth', 210, 330, 0.16, 0.035); T('triangle', 420, 640, 0.18, 0.05); B('bandpass', 2400, 2, 0.05, 0.08); break
      case 'thud': T('sine', 120, 45, 0.14, 0.7); B('lowpass', 500, 0.8, 0.1, 0.6); break
      case 'smack': B('bandpass', 1100, 0.8, 0.07, 0.7); T('triangle', 190, 80, 0.09, 0.55); break
      case 'crit': B('bandpass', 1600, 0.8, 0.09, 0.8); T('triangle', 260, 80, 0.12, 0.6); T('square', 900, 1500, 0.06, 0.08); break
      case 'tap': B('bandpass', 700, 0.8, 0.05, 0.35); break
      case 'swing': B('bandpass', 1500, 0.9, 0.12, 0.16); break
      case 'shield': T('triangle', 300, 150, 0.12, 0.6); B('bandpass', 900, 2, 0.1, 0.8); T('sine', 760, 740, 0.22, 0.12); break
      case 'snap': T('square', 700, 180, 0.09, 0.25); B('highpass', 2800, 0.8, 0.12, 0.6); B('bandpass', 1500, 1, 0.08, 0.6, 0.05); break
      case 'hiss': B('highpass', 3600, 0.5, 0.7, 0.45); B('bandpass', 5200, 0.8, 0.45, 0.3, 0.05); break
      case 'munch': this.grains(to, 4, 1500, 0.8, 0.03, 0.4 * g, 0.09); T('triangle', 170, 100, 0.05, 0.2); break
      case 'chew': for (let i = 0; i < 4; i++) { this.grains(to, 3, 900, 0.7, 0.035, 0.34 * g, 0.07, 'bandpass', 1.1); B('lowpass', 380, 1.2, 0.09, 0.3, i * 0.24); B('bandpass', 1250 + (i % 2) * 260, 1.4, 0.06, 0.34, i * 0.24 + 0.05) } break
      case 'hoof': T('sine', 105, 48, 0.1, 0.5); B('lowpass', 420, 0.9, 0.08, 0.5); B('bandpass', 1500, 0.8, 0.03, 0.12, 0.01); break
      case 'clop': T('sine', 820, 560, 0.05, 0.3); T('triangle', 330, 190, 0.06, 0.34); B('bandpass', 1350, 3.5, 0.045, 0.5); B('bandpass', 2700, 3, 0.02, 0.18); break
      case 'burp': T('sawtooth', 120, 85, 0.26, 0.16); T('triangle', 95, 70, 0.28, 0.3); break
      case 'twang': T('triangle', 420, 190, 0.22, 0.4); T('sawtooth', 210, 120, 0.12, 0.12); B('bandpass', 2400, 1.2, 0.1, 0.3); break
      case 'arrow': B('bandpass', 1900, 1.6, 0.05, 0.7); T('triangle', 340, 190, 0.09, 0.45); break
      case 'cast': case 'throw': B('bandpass', 1300, 0.8, 0.2, 0.32); T('sine', 420, 700, 0.12, 0.08); break
      case 'splash': B('lowpass', 1300, 0.7, 0.35, 0.7); B('highpass', 2600, 0.5, 0.5, 0.26, 0.05); this.grains(to, 4, 900, 0.8, 0.05, 0.3 * g, 0.3, 'bandpass', 3); break
      case 'swim': B('lowpass', 700, 0.8, 0.32, 0.28); B('bandpass', 1500, 0.7, 0.2, 0.1, 0.08); break
      case 'fill': for (let i = 0; i < 5; i++) T('sine', 300 + i * 90, 520 + i * 110, 0.07, 0.16, i * 0.05); B('lowpass', 900, 0.7, 0.25, 0.4); break
      case 'pour': for (let i = 0; i < 5; i++) T('sine', 760 - i * 90, 480 - i * 50, 0.07, 0.14, i * 0.05); B('lowpass', 1100, 0.7, 0.3, 0.4); break
      case 'lava': T('sine', 110, 170, 0.18, 0.5); T('sine', 90, 140, 0.16, 0.4, 0.16); B('lowpass', 380, 1.6, 0.4, 0.6); break
      case 'bubble': T('sine', 240 + Math.random() * 200, 620, 0.06, 0.12); break
      case 'page': for (const [d, q] of [[0, 2600], [0.09, 3400], [0.2, 2100]]) B('bandpass', q, 0.9, 0.11, 0.3, d); break
      case 'equip': B('bandpass', 2300, 1.4, 0.05, 0.45); T('triangle', 520, 680, 0.07, 0.2, 0.04); break
      case 'grow': for (let i = 0; i < 3; i++) T('sine', [660, 880, 1100][i], [700, 930, 1180][i], 0.12, 0.12, i * 0.06); break
      case 'spark': B('highpass', 4200, 0.7, 0.05, 0.8); B('highpass', 3000, 0.7, 0.12, 0.4, 0.05); break
      case 'parry': T('triangle', 1450, 1380, 0.22, 0.3); T('sine', 2350, 2290, 0.3, 0.16); T('square', 620, 520, 0.05, 0.16); B('highpass', 4200, 0.8, 0.07, 0.5); break
      case 'grown': T('sine', 210, 640, 0.42, 0.24); T('triangle', 105, 330, 0.42, 0.18, 0.05); B('bandpass', 900, 1.2, 0.3, 0.12, 0.1); break
      case 'shrunk': T('sine', 700, 230, 0.38, 0.24); T('triangle', 1400, 520, 0.3, 0.09, 0.04); B('highpass', 3000, 0.8, 0.22, 0.1, 0.05); break
      case 'boing': T('sine', 150, 420, 0.13, 0.35); T('sine', 420, 230, 0.2, 0.22, 0.12); T('triangle', 90, 60, 0.12, 0.3); break
      case 'fuse': B('highpass', 4000, 0.5, 1.4, 0.4); B('bandpass', 6000, 1, 1.4, 0.2); break
      case 'boom': T('sine', 95, 24, 1.1, 1.1); T('triangle', 60, 22, 1.4, 0.8); B('lowpass', 900, 0.5, 0.9, 1.4); B('lowpass', 260, 0.7, 1.6, 1.2, 0.05); this.grains(to, 9, 900, 1.2, 0.08, 0.4 * g, 0.9); break
      case 'nuke': // a crack, then the wave, then thunder that takes its time to leave
        B('highpass', 1500, 0.5, 0.25, 1.1); T('sine', 78, 20, 4.5, 1.6); T('triangle', 46, 20, 7, 1.1, 0.05); T('sine', 33, 20, 11, 1, 0.5, 0.6); B('lowpass', 950, 0.5, 2.2, 2.2); B('lowpass', 300, 0.7, 6.5, 2, 0.1); B('lowpass', 130, 0.8, 13, 1.9, 0.5); B('bandpass', 520, 0.5, 4.5, 0.7, 1.1); B('lowpass', 190, 0.7, 7, 1.2, 3.2); B('lowpass', 150, 0.7, 8, 0.8, 6.4); this.grains(to, 26, 620, 1, 0.1, 0.5 * g, 3.4); break
      case 'alarm': T('square', 820, 820, 0.16, 0.12); T('square', 615, 615, 0.18, 0.12, 0.19); break
      case 'geiger': T('square', 2600, 1900, 0.006, 0.2); B('highpass', 3200, 0.8, 0.012, 0.6); break
      case 'gun1': T('sine', 170, 46, 0.22, 0.9); B('lowpass', 2400, 0.6, 0.14, 1.2); B('bandpass', 900, 0.8, 0.3, 0.6, 0.02); B('highpass', 3200, 0.7, 0.05, 0.5); break
      case 'gun2': T('sine', 120, 30, 0.6, 1.1); T('triangle', 78, 28, 0.7, 0.5); B('lowpass', 1600, 0.6, 0.3, 1.4); B('lowpass', 420, 0.7, 0.9, 0.9, 0.04); B('highpass', 2600, 0.7, 0.06, 0.4); break
      case 'gun3': T('sine', 84, 20, 1.3, 1.3); T('triangle', 52, 19, 1.5, 0.9); B('lowpass', 1100, 0.5, 0.5, 1.6); B('lowpass', 240, 0.7, 1.9, 1.4, 0.05); B('bandpass', 1700, 0.9, 0.09, 0.5); this.grains(to, 6, 700, 1.2, 0.09, 0.3 * g, 1.2); break
      case 'launch': B('bandpass', 700, 0.6, 1.1, 1); B('lowpass', 500, 0.7, 1.4, 0.9); B('highpass', 2400, 0.6, 0.5, 0.35, 0.04); T('sawtooth', 130, 70, 0.6, 0.14); break
      case 'jet': B('bandpass', 620, 0.5, 0.22, 0.5); B('lowpass', 300, 0.8, 0.26, 0.5); break
      case 'hit': T('sine', 150, 48, 0.16, 0.7); B('bandpass', 1500, 1, 0.1, 0.8); T('square', 420, 180, 0.05, 0.14); this.grains(to, 5, 2100, 0.6, 0.03, 0.4 * g, 0.3); break
      case 'crack': B('highpass', 1900, 0.6, 0.12, 1.1); T('square', 260, 70, 0.1, 0.24); B('lowpass', 1200, 0.7, 0.3, 0.9, 0.01); this.grains(to, 9, 3600, 1.4, 0.025, 0.3 * g, 0.5); break
      case 'shot0': T('sine', 240, 80, 0.09, 0.5); B('lowpass', 3400, 0.7, 0.07, 1); B('highpass', 3600, 0.7, 0.035, 0.55); B('bandpass', 1300, 0.8, 0.16, 0.3, 0.015); break
      case 'shot1': T('sine', 190, 58, 0.14, 0.8); B('lowpass', 2700, 0.6, 0.1, 1.25); B('highpass', 3000, 0.7, 0.04, 0.6); B('bandpass', 800, 0.8, 0.3, 0.42, 0.02); break
      case 'shot2': T('sine', 150, 40, 0.28, 1); T('triangle', 84, 34, 0.32, 0.4); B('lowpass', 2100, 0.6, 0.16, 1.45); B('highpass', 2800, 0.7, 0.05, 0.7); B('lowpass', 620, 0.7, 0.75, 0.6, 0.03); break
      case 'shot3': T('sine', 165, 42, 0.24, 1); B('lowpass', 1800, 0.55, 0.2, 1.5); B('highpass', 2500, 0.7, 0.05, 0.5); B('lowpass', 520, 0.7, 0.5, 0.5, 0.03); break
      case 'hush': T('sine', 170, 90, 0.06, 0.24); B('bandpass', 1100, 0.9, 0.07, 0.34); B('highpass', 4200, 0.8, 0.03, 0.14); break
      case 'dry': T('square', 1300, 900, 0.025, 0.1); B('bandpass', 2600, 2, 0.03, 0.3); break
      case 'magout': B('bandpass', 1700, 1.6, 0.05, 0.4); T('triangle', 420, 260, 0.07, 0.2); B('highpass', 3000, 0.9, 0.08, 0.14, 0.07); break
      case 'magin': B('bandpass', 1300, 1.4, 0.05, 0.55); T('triangle', 250, 160, 0.08, 0.34); B('bandpass', 2700, 2, 0.04, 0.5, 0.11); T('square', 700, 520, 0.03, 0.09, 0.11); break
      case 'round': B('bandpass', 2100, 2, 0.035, 0.45); T('triangle', 620, 430, 0.05, 0.16); break
      case 'bolt': B('bandpass', 1900, 1.8, 0.05, 0.5); T('square', 560, 380, 0.03, 0.08); B('bandpass', 1500, 1.6, 0.05, 0.6, 0.13); T('triangle', 300, 200, 0.06, 0.24, 0.13); break
      case 'struck': T('sine', 1250, 900, 0.05, 0.16); B('highpass', 3800, 0.8, 0.03, 0.2); break
      case 'felled': T('sine', 900, 500, 0.12, 0.2); T('triangle', 1500, 700, 0.09, 0.1, 0.05); break
      case 'thwip': B('bandpass', 2600, 1.4, 0.05, 0.45); T('triangle', 380, 170, 0.05, 0.16); break
      case 'ping': T('sine', 2300, 1500, 0.16, 0.1); T('triangle', 3100, 2100, 0.08, 0.06); B('bandpass', 3200, 2, 0.05, 0.4); break
      case 'whizz': T('sine', 1250, 620, 0.42, 0.13); B('bandpass', 1900, 3.5, 0.4, 0.34); break
      case 'deep': T('sine', 70, 26, 1.2, 1.2); B('lowpass', 260, 0.8, 1.1, 1.3); B('lowpass', 900, 0.6, 1.4, 0.35, 0.12); break
      case 'seek': T('square', 740, 740, 0.05, 0.05); break
      case 'locked': T('square', 1180, 1180, 0.1, 0.05); break
      case 'chest': T('triangle', 150, 230, 0.2, 0.3); B('bandpass', 520, 3, 0.16, 0.4); break
      case 'chestshut': T('triangle', 210, 90, 0.13, 0.45); B('lowpass', 700, 0.8, 0.09, 0.6, 0.03); break
      case 'puff': B('lowpass', 1500, 0.4, 0.3, 0.4); break
      case 'blink': T('sine', 380, 1500, 0.22, 0.16); T('sine', 1500, 500, 0.25, 0.12, 0.12); B('bandpass', 3000, 2, 0.25, 0.2); break
      case 'milk': for (let i = 0; i < 3; i++) B('bandpass', 1900, 1.4, 0.1, 0.3, i * 0.17); break
      case 'shear': for (let i = 0; i < 2; i++) { B('highpass', 3600, 1, 0.05, 0.5, i * 0.13); T('square', 1800, 1500, 0.03, 0.05, i * 0.13) } break
      case 'heart': T('sine', 660, 880, 0.12, 0.12); T('sine', 990, 1180, 0.14, 0.1, 0.1); break
      case 'bed': B('lowpass', 800, 0.4, 0.2, 0.6); break
      case 'fire': this.grains(to, 3, 2100, 1, 0.03, 0.2 * g, 0.4); B('lowpass', 300, 0.6, 0.5, 0.18); break
      case 'chute': B('bandpass', 420, 0.6, 0.45, 0.9); B('lowpass', 260, 0.8, 0.3, 0.8, 0.12); B('bandpass', 1300, 0.7, 0.7, 0.24, 0.2); break
      case 'eject': T('sine', 130, 40, 0.5, 0.9); B('lowpass', 1400, 0.5, 0.7, 1); B('highpass', 2400, 0.5, 0.9, 0.4, 0.05); break
      case 'ping': T('sine', 1180, 1165, 1.5, 0.3); T('sine', 1186, 1170, 1.1, 0.12); T('sine', 1180, 1160, 1.2, 0.09, 0.75, 0.05); T('sine', 1180, 1155, 0.9, 0.04, 1.4, 0.08); break
      case 'clank': T('triangle', 610, 520, 0.16, 0.34); T('sine', 1530, 1490, 0.24, 0.14); T('square', 240, 170, 0.05, 0.2); B('bandpass', 2300, 1.6, 0.06, 0.7); break
      case 'ratchet': B('bandpass', 2900, 3, 0.03, 0.3); T('square', 520, 420, 0.025, 0.06); break
      case 'glide': B('bandpass', 700, 0.6, 0.5, 0.2); break
    }
  }
  /** One stretch of a horse's voice: a few buzzing cords through a long throat, trembling faster or slower, with breath in it. */
  private throat(to: AudioNode, o: { f: [number, number][]; len: number; vol: number; shake: [rate0: number, rate1: number, depth: number]; form: [hz0: number, hz1: number, q: number, g: number][]; breath: number; at?: number; attack?: number }) {
    const c = this.c!, t = c.currentTime + (o.at ?? 0), end = t + o.len, src = c.createGain(), env = c.createGain(), shake = c.createGain()
    for (const [type, cents, g] of [['sawtooth', 0, 0.5], ['sawtooth', 13, 0.3], ['triangle', -9, 0.6]] as [OscillatorType, number, number][]) {
      const s = c.createOscillator(), a = c.createGain(); s.type = type; s.detune.value = cents; a.gain.value = g
      o.f.forEach(([k, hz], i) => (i ? s.frequency.linearRampToValueAtTime(hz, t + o.len * k) : s.frequency.setValueAtTime(hz, t)))
      s.connect(a).connect(src); s.start(t); s.stop(end + 0.05)
    }
    const air = c.createBufferSource(), ag = c.createGain(); air.buffer = this.noise; air.loop = true; ag.gain.value = o.breath; air.connect(ag).connect(src); air.start(t, Math.random()); air.stop(end + 0.05)
    for (const [a, b, q, g] of o.form) { const f = c.createBiquadFilter(), k = c.createGain(); f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(a, t); f.frequency.linearRampToValueAtTime(b, end); k.gain.value = g; src.connect(f).connect(k).connect(env) }
    const l = c.createOscillator(), lg = c.createGain(); l.frequency.setValueAtTime(o.shake[0], t); l.frequency.linearRampToValueAtTime(o.shake[1], end)
    // The trembling grows towards the end, as in a real whinny.
    lg.gain.setValueAtTime(o.shake[2] * 0.15, t); lg.gain.linearRampToValueAtTime(o.shake[2] / 2, t + o.len * 0.55); shake.gain.setValueAtTime(1 - o.shake[2] * 0.15, t); shake.gain.linearRampToValueAtTime(1 - o.shake[2] / 2, t + o.len * 0.55)
    l.connect(lg).connect(shake.gain); l.start(t); l.stop(end + 0.05)
    env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(o.vol, t + (o.attack ?? 0.05)); env.gain.setValueAtTime(o.vol, t + o.len * 0.6); env.gain.exponentialRampToValueAtTime(0.0006, end)
    env.connect(shake).connect(to)
  }
  /** Air blown through loose lips. */
  private snort(to: AudioNode, k: number, vol: number, at = 0) {
    const c = this.c!, t = c.currentTime + at, len = 0.5 + Math.random() * 0.25, s = c.createBufferSource(), low = c.createBiquadFilter(), high = c.createBiquadFilter(), hg = c.createGain(), flap = c.createGain(), l = c.createOscillator(), lg = c.createGain(), env = c.createGain()
    s.buffer = this.noise; s.loop = true; low.type = 'lowpass'; low.frequency.setValueAtTime(1300 * k, t); low.frequency.linearRampToValueAtTime(520 * k, t + len); high.type = 'bandpass'; high.frequency.value = 2300 * k; high.Q.value = 0.7; hg.gain.value = 0.22
    l.type = 'triangle'; l.frequency.setValueAtTime(31 * k, t); l.frequency.linearRampToValueAtTime(17 * k, t + len); lg.gain.value = 0.46; flap.gain.value = 0.54; l.connect(lg).connect(flap.gain)
    env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(vol, t + 0.035); env.gain.exponentialRampToValueAtTime(0.0008, t + len)
    s.connect(low).connect(flap); s.connect(high).connect(hg).connect(flap); flap.connect(env).connect(to); s.start(t, Math.random()); s.stop(t + len + 0.05); l.start(t); l.stop(t + len + 0.05)
  }
  /** Whinnies when something is up, and mostly blows and nickers when it is not. */
  private horse(to: AudioNode, act: 'idle' | 'hurt' | 'die' | 'call', k: number, V: number) {
    const mood = act === 'idle' ? Math.random() : 1
    if (mood < 0.5) { this.snort(to, k, V * 1.9); if (Math.random() < 0.3) this.snort(to, k * 0.92, V * 1.2, 0.75); return }
    if (mood < 0.82) return this.throat(to, { f: [[0, 105 * k], [0.3, 135 * k], [1, 88 * k]], len: 0.75 + Math.random() * 0.3, vol: V * 3.2, shake: [15, 10, 0.92], form: [[330 * k, 260 * k, 3, 1], [820 * k, 700 * k, 5, 0.4], [1900 * k, 1700 * k, 6, 0.08]], breath: 0.25, attack: 0.03 }) // a nicker
    if (act === 'hurt') return this.throat(to, { f: [[0, 700 * k], [0.2, 1250 * k], [1, 640 * k]], len: 0.5, vol: V * 1.6, shake: [18, 14, 0.5], form: [[1150 * k, 900 * k, 2.4, 1], [2300 * k, 1900 * k, 4, 0.5], [3600 * k, 3300 * k, 5, 0.18]], breath: 0.5, attack: 0.02 })
    const long = (act === 'die' ? 1.7 : 1.35) + Math.random() * 0.35, low = act === 'die' ? 0.55 : 1
    this.throat(to, { f: [[0, 430 * k], [0.09, 940 * k], [0.3, 860 * k], [0.65, 560 * k * low], [1, 270 * k * low]], len: long, vol: V * 1.9, shake: [10, 14, 0.86], form: [[980 * k, 620 * k, 2.2, 1], [1850 * k, 1450 * k, 3.6, 0.6], [3100 * k, 2700 * k, 5, 0.25]], breath: 0.3 })
    if (act !== 'die') this.throat(to, { f: [[0, 150 * k], [1, 92 * k]], len: 0.5, vol: V * 1.6, shake: [13, 9, 0.95], form: [[420 * k, 280 * k, 3, 1], [900 * k, 760 * k, 5, 0.4]], breath: 0.35, at: long - 0.12, attack: 0.04 }) // chuckles as it runs out of breath
  }
  /** Creatures. `f` is how deep the voice is. */
  mob(v: { f: number; kind: string }, act: 'idle' | 'hurt' | 'die' | 'call', p: { x: number; y: number; z: number }, baby = false) {
    if (v.kind === 'none' && act === 'idle') return
    const to = this.at('effects', p); if (!to) return
    const c = this.c!, t0 = c.currentTime, up = (baby ? 1.7 : 1) * (0.93 + Math.random() * 0.14) * (act === 'hurt' ? 1.3 : act === 'die' ? 0.85 : 1), f = v.f * up, L = act === 'hurt' ? 0.5 : act === 'die' ? 1.3 : act === 'call' ? 1.4 : 1, V = act === 'idle' ? 0.26 : 0.42
    // A voice is a buzz through one or two throat-like filters.
    const say = (o: { wave?: OscillatorType; pitch: [number, number][]; len: number; form: [number, number]; q?: number; vol?: number; vib?: [number, number]; at?: number; breath?: number; also?: [number, number, number][]; trem?: [number, number] }) => {
      const at = t0 + (o.at ?? 0), len = o.len * L, s = c.createOscillator(), g = c.createGain(), b = c.createBiquadFilter()
      s.type = o.wave ?? 'sawtooth'; o.pitch.forEach(([k, m], i) => (i ? s.frequency.linearRampToValueAtTime(f * m, at + len * k) : s.frequency.setValueAtTime(f * m, at)))
      b.type = 'bandpass'; b.Q.value = o.q ?? 2.2; b.frequency.setValueAtTime(o.form[0], at); b.frequency.linearRampToValueAtTime(o.form[1], at + len)
      if (o.vib) { const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = o.vib[0]; lg.gain.value = f * o.vib[1]; l.connect(lg).connect(s.frequency); l.start(at); l.stop(at + len + 0.1) }
      const vol = (o.vol ?? 1) * V * 1.7
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + Math.min(0.05, len * 0.2)); g.gain.setValueAtTime(vol, at + len * 0.6); g.gain.exponentialRampToValueAtTime(0.0006, at + len)
      // More resonances make it sound like a throat and not like a horn; a tremble makes it bleat.
      let end: AudioNode = g
      if (o.trem) { const m = c.createGain(), l = c.createOscillator(), lg = c.createGain(); m.gain.value = 1 - o.trem[1] / 2; l.type = 'triangle'; l.frequency.setValueAtTime(o.trem[0] * 0.8, at); l.frequency.linearRampToValueAtTime(o.trem[0] * 1.15, at + len); lg.gain.value = o.trem[1] / 2; l.connect(lg).connect(m.gain); l.start(at); l.stop(at + len + 0.1); g.connect(m); end = m }
      s.connect(b).connect(g); end.connect(to); s.start(at); s.stop(at + len + 0.05)
      for (const [hz, q, k] of o.also ?? []) { const b2 = c.createBiquadFilter(), g2 = c.createGain(); b2.type = 'bandpass'; b2.frequency.value = hz * (0.95 + Math.random() * 0.1); b2.Q.value = q; g2.gain.value = k; s.connect(b2).connect(g2).connect(g) }
      if (o.breath) this.burst(to, 'bandpass', o.form[0] * 1.6, 0.8, len * 0.8, vol * o.breath, o.at ?? 0)
    }
    switch (v.kind) {
      case 'low': say({ pitch: [[0, 0.85], [0.25, 1.05], [0.7, 1], [1, 0.8]], len: 1.1, form: [320, 560], vol: 1.3 }); break
      case 'bleat': say({ pitch: [[0, 1], [0.3, 1.12], [1, 0.9]], len: 0.65, form: [900, 1300], vib: [9, 0.09] }); break
      case 'maa': {
        // A closed "m" that opens into a trembling "aah".
        const n = act === 'idle' && Math.random() < 0.3 ? 2 : 1, long = act === 'idle' ? 0.55 + Math.random() * 0.35 : 0.6
        for (let i = 0; i < n; i++) {
          const at = i * (long + 0.12)
          say({ wave: 'triangle', pitch: [[0, 0.82], [1, 0.95]], len: 0.11, form: [260, 420], q: 1.2, at, vol: 0.9 })
          say({ pitch: [[0, 0.92], [0.15, 1.1], [0.6, 1.02], [1, 0.8]], len: long * (i ? 0.7 : 1), form: [640, 820], q: 3.2, at: at + 0.07, vol: 1.15, vib: [10.5, 0.035], trem: [10.5, 0.75], also: [[1250, 5, 0.75], [2450, 7, 0.42], [3300, 8, 0.2]], breath: 0.16 })
        }
        break
      }
      case 'neigh':
        this.horse(to, act, up * (v.f / 420), V); break
      case 'squeal': { const n = act === 'idle' ? 2 : 1; for (let i = 0; i < n; i++) say({ pitch: [[0, 0.8], [0.4, act === 'idle' ? 1 : 2.6], [1, 0.7]], len: act === 'idle' ? 0.2 : 0.4, form: [500, act === 'idle' ? 700 : 1900], at: i * 0.27, breath: 0.4 }); break }
      case 'cluck': { const n = act === 'idle' ? 2 + Math.floor(Math.random() * 3) : 1; for (let i = 0; i < n; i++) say({ wave: 'square', pitch: [[0, 0.8], [0.4, i === n - 1 ? 1.5 : 1.1], [1, 0.8]], len: i === n - 1 ? 0.18 : 0.08, form: [1300, 1700], at: i * 0.16, vol: 0.6 }); break }
      case 'chirp': for (let i = 0; i < 3; i++) say({ wave: 'sine', pitch: [[0, 1], [0.5, 1.4], [1, 1.1]], len: 0.08, form: [2400, 3000], q: 0.6, at: i * 0.12 }); break
      case 'growl': say({ pitch: [[0, 0.8], [0.5, 1.05], [1, 0.75]], len: 0.75, form: [420, 620], vib: [27, 0.16], vol: 1.2, breath: 0.35 }); if (act === 'call') say({ wave: 'triangle', pitch: [[0, 2.2], [0.3, 3.4], [0.8, 3.2], [1, 2.4]], len: 1.2, form: [700, 900], at: 0.2, vol: 1.6 }); break
      case 'groan': say({ pitch: [[0, 0.9], [0.3, 1.15], [1, 0.7]], len: 1.15, form: [380, 260], vib: [5.5, 0.06], vol: 1.4, breath: 0.4 }); break
      case 'rattle': for (let i = 0; i < 6; i++) { this.tone(to, 'triangle', f * (1.6 + Math.random()), f, 0.035, V * 0.8, i * 0.055 * L); this.burst(to, 'bandpass', 2600, 3, 0.025, V * 0.8, i * 0.055 * L) } break
      case 'hiss': this.burst(to, 'highpass', 3400, 0.6, 0.55 * L, V * 1.1); this.burst(to, 'bandpass', 1400, 1.4, 0.4 * L, V * 0.5, 0.04); break
      case 'click': for (let i = 0; i < 5; i++) this.burst(to, 'bandpass', 3000 + i * 260, 5, 0.018, V * 1.4, i * 0.045 + (i > 2 ? 0.07 : 0)); this.burst(to, 'highpass', 4200, 0.6, 0.22, V * 0.4, 0.1); break
      case 'hum': say({ wave: 'triangle', pitch: [[0, 0.7], [0.4, 1.3], [1, 0.9]], len: 1.2, form: [500, 900], vib: [13, 0.12], vol: 1.4 }); say({ wave: 'sine', pitch: [[0, 1.5], [0.5, 1.9], [1, 1.4]], len: 1.1, form: [900, 1200], at: 0.08, vol: 0.8 }); break
      case 'murmur': { const n = 2 + Math.floor(Math.random() * 2); for (let i = 0; i < n; i++) say({ pitch: [[0, 0.95 + Math.random() * 0.2], [0.5, 1.1 + Math.random() * 0.25], [1, 0.85]], len: 0.22, form: [500 + Math.random() * 500, 700], at: i * 0.24, vol: 0.8 }); break }
      default: this.fx('tap', p)
    }
  }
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
  ambient(hour: number, wet: number, outdoors: number, snow: boolean, under = false) {
    const c = this.c; if (!c || c.state !== 'running') return
    const loop = (type: BiquadFilterType, f: number) => { const s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true; b.type = type; b.frequency.value = f; g.gain.value = 0; s.connect(b).connect(g).connect(this.bus.ambience); s.start(); return g }
    this.wind ??= loop('lowpass', 320); this.rain ??= loop('highpass', 1700)
    const t = c.currentTime
    this.wind.gain.setTargetAtTime((0.05 + 0.03 * Math.sin(t * 0.21) + (snow ? wet * 0.08 : 0)) * (0.3 + 0.7 * outdoors), t, 0.6)
    this.rain.gain.setTargetAtTime(snow ? 0 : wet * 0.13 * (0.25 + 0.75 * outdoors), t, 0.6)
    const day = hour > 5.5 && hour < 19.5
    if (this.muffle) this.muffle.frequency.setTargetAtTime(under ? 520 : 20000, t, 0.12)
    if (outdoors < 0.1 && t > this.nextDrip) { this.nextDrip = t + 6 + Math.random() * 22; const g = c.createGain(), p = c.createStereoPanner(); g.gain.value = 0.5; p.pan.value = Math.random() * 1.6 - 0.8; g.connect(p).connect(this.bus.ambience); if (Math.random() < 0.7) for (let i = 0; i < 2; i++) this.tone(g, 'sine', 900 + Math.random() * 500, 1500, 0.06, 0.14, i * 0.13); else { this.tone(g, 'sine', 70, 52, 3.4, 0.4, 0, 1.2); this.tone(g, 'triangle', 105, 98, 3, 0.08, 0.3, 1) } }
    if (t > this.nextBird && wet < 0.3 && outdoors > 0.2) {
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
  quiet() { this.settle(true); if (!this.c) return; const t = this.c.currentTime; this.wind?.gain.setTargetAtTime(0, t, 0.2); this.rain?.gain.setTargetAtTime(0, t, 0.2); this.nextNote = t + 5 }
}
export const sound = new Sound()
