import { api, type Channel } from '../backend'
import { b64, unb64 } from './codec'

const ICE: RTCConfiguration = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }] }
const PART = 16000

/** One player's connection. Reliable messages arrive in order; the others may be lost. */
export abstract class Conn {
  onmsg: (d: Uint8Array) => void = () => {}
  onclose: () => void = () => {}
  closed = false
  heard = performance.now()
  abstract relayed: boolean
  private parts: Uint8Array[] = []
  constructor(public peer: string) {}
  protected abstract raw(d: Uint8Array<ArrayBuffer>, reliable: boolean): void
  protected part = PART
  send(d: Uint8Array, reliable = true) {
    if (this.closed) return
    for (let i = 0; i === 0 || i < d.length; i += this.part) {
      const s = d.subarray(i, i + this.part), f = new Uint8Array(s.length + 1)
      f[0] = i + this.part < d.length ? 1 : 0; f.set(s, 1)
      this.raw(f, reliable)
    }
  }
  protected take(f: Uint8Array) {
    this.heard = performance.now()
    if (f[0] || this.parts.length) {
      this.parts.push(f.subarray(1))
      if (f[0]) return
      const all = new Uint8Array(this.parts.reduce((n, p) => n + p.length, 0)); let o = 0
      for (const p of this.parts) { all.set(p, o); o += p.length }
      this.parts = []; this.onmsg(all)
    } else this.onmsg(f.subarray(1))
  }
  close() { if (!this.closed) { this.closed = true; this.shut(); this.onclose() } }
  protected abstract shut(): void
}

class RtcConn extends Conn {
  relayed = false
  constructor(peer: string, private pc: RTCPeerConnection, private r: RTCDataChannel, private u: RTCDataChannel) {
    super(peer)
    for (const c of [r, u]) c.binaryType = 'arraybuffer'
    r.onmessage = (e) => this.take(new Uint8Array(e.data))
    u.onmessage = (e) => { this.heard = performance.now(); this.onmsg(new Uint8Array(e.data).subarray(1)) }
    r.onclose = () => this.close()
    pc.onconnectionstatechange = () => { if (['failed', 'closed'].includes(pc.connectionState)) this.close() }
  }
  protected raw(d: Uint8Array<ArrayBuffer>, reliable: boolean) {
    const c = reliable ? this.r : this.u
    if (c.readyState === 'open' && (reliable || c.bufferedAmount < 60000)) try { c.send(d) } catch { this.close() }
  }
  protected shut() { this.pc.close() }
}
/**
 * A timeout that only counts time in which this page could have heard an answer. While shaders compile or land is
 * built, replies wait in line for seconds, and an ordinary timer would give up on someone who had long answered.
 */
export function patience(ms: number, over: () => void) {
  let left = ms, last = performance.now()
  const t = setInterval(() => { const now = performance.now(); left -= Math.min(now - last, 1100 /* hidden pages are only woken once a second */); last = now; if (left <= 0) { clearInterval(t); over() } }, 100)
  return () => clearInterval(t)
}
/** Fallback through the realtime service for networks that block direct connections. */
export class RelayConn extends Conn {
  relayed = true
  protected part = 90000
  // Broadcasts can be lost or swapped, so reliable ones are numbered, acknowledged and repeated.
  private out = new Map<number, { v: object; t: number }>()
  private next = 0
  private want = 0
  private early = new Map<number, string>()
  private owe = false
  private timer = setInterval(() => this.tick(), 400)
  constructor(peer: string, private link: Pick<Link, 'post' | 'relays'>, readonly id: string) { super(peer) }
  private post(v: object) { this.link.post(this.peer, 'data', { ...v, c: this.id }) }
  protected raw(d: Uint8Array, reliable: boolean) {
    if (!reliable) { this.post({ d: b64(d) }); return }
    const v = { n: this.next, d: b64(d) }
    this.out.set(this.next++, { v, t: performance.now() }); this.post(v)
  }
  private tick() {
    if (this.owe) { this.owe = false; this.post({ a: this.want }) }
    let k = 0
    for (const o of this.out.values()) { if (performance.now() - o.t < 1800) continue; o.t = performance.now(); this.post(o.v); if (++k >= 6) break }
  }
  push(m: { n?: number; d?: string; a?: number; c?: string }) {
    if (m.c !== this.id) return // left over from an earlier connection
    this.heard = performance.now()
    if (m.a !== undefined) { for (const n of this.out.keys()) if (n < m.a) this.out.delete(n); return }
    if (m.n === undefined) { this.onmsg(unb64(m.d!).subarray(1)); return }
    this.owe = true
    if (m.n >= this.want) this.early.set(m.n, m.d!)
    for (let d; !this.closed && (d = this.early.get(this.want)) !== undefined; ) { this.early.delete(this.want++); this.take(unb64(d)) }
  }
  protected shut() { this.end(); this.link.relays.delete(this.peer); this.link.post(this.peer, 'bye', this.id) }
  end() { clearInterval(this.timer) }
}

/** Signalling for one room. */
export class Link {
  me = crypto.randomUUID().slice(0, 13)
  relays = new Map<string, RelayConn>()
  onconn: ((c: Conn) => void) | null = null // set while hosting
  private ch!: Channel
  private pcs = new Map<string, { pc: RTCPeerConnection; ice: RTCIceCandidateInit[]; ready: boolean }>()
  async open(room: string) { this.ch = await api.channel('room:' + room, (m) => void this.recv(m)) }
  post(to: string, k: string, v: unknown) { this.ch.send({ to, from: this.me, k, v }) }

  private peer(id: string) {
    const pc = new RTCPeerConnection(ICE), e = { pc, ice: [] as RTCIceCandidateInit[], ready: false }
    this.pcs.get(id)?.pc.close()
    this.pcs.set(id, e)
    pc.onicecandidate = (c) => { if (c.candidate) this.post(id, 'ice', c.candidate.toJSON()) }
    return e
  }
  private async describe(e: { pc: RTCPeerConnection; ice: RTCIceCandidateInit[]; ready: boolean }, d: RTCSessionDescriptionInit) {
    await e.pc.setRemoteDescription(d); e.ready = true
    for (const c of e.ice) await e.pc.addIceCandidate(c).catch(() => {})
  }
  private async recv(m: { to: string; from: string; k: string; v: any }) {
    if (m.to !== this.me) return
    const e = this.pcs.get(m.from)
    try {
      if (m.k === 'offer' && this.onconn) {
        const n = this.peer(m.from), cs: Record<string, RTCDataChannel> = {}, early: [RTCDataChannel, MessageEvent][] = []
        n.pc.ondatachannel = (ev) => {
          const ch = (cs[ev.channel.label] = ev.channel)
          // The guest may speak on one channel before the other one is announced.
          ch.binaryType = 'arraybuffer'; ch.onmessage = (x) => early.push([ch, x])
          if (cs.r && cs.u) { this.onconn?.(new RtcConn(m.from, n.pc, cs.r, cs.u)); for (const [c, x] of early) c.onmessage?.(x) }
        }
        await this.describe(n, m.v); await n.pc.setLocalDescription(await n.pc.createAnswer()); this.post(m.from, 'answer', n.pc.localDescription)
      } else if (m.k === 'answer' && e) await this.describe(e, m.v)
      else if (m.k === 'ice' && e) { if (e.ready) await e.pc.addIceCandidate(m.v).catch(() => {}); else e.ice.push(m.v) }
      else if (m.k === 'relay' && this.onconn) { const old = this.relays.get(m.from); if (old) { old.end(); old.closed = true; old.onclose() } const c = new RelayConn(m.from, this, m.v); this.relays.set(m.from, c); this.post(m.from, 'relayed', 0); this.onconn(c) }
      else if (m.k === 'probe' && this.onconn) this.post(m.from, 'pong', 0)
      else if (m.k === 'pong') this.pong?.()
      else if (m.k === 'relayed') this.wake?.()
      else if (m.k === 'data') this.relays.get(m.from)?.push(m.v)
      else if (m.k === 'bye') { const r = this.relays.get(m.from); if (r && r.id === m.v) { this.relays.delete(m.from); r.end(); r.closed = true; r.onclose() } }
    } catch (err) { console.warn('signalling', err) }
  }
  private wake: (() => void) | null = null
  private pong: (() => void) | null = null
  /** Is that player still there and hosting? */
  probe(host: string) { return new Promise<boolean>((ok) => { const stop = patience(2600, () => ok(false)); this.pong = () => { stop(); ok(true) }; this.post(host, 'probe', 0) }) }

  /** Direct first; through the relay if that takes too long. */
  async connect(host: string, forceRelay = false): Promise<Conn> {
    if (!forceRelay) try {
      const e = this.peer(host), r = e.pc.createDataChannel('r'), u = e.pc.createDataChannel('u', { ordered: false, maxRetransmits: 0 })
      const c = new RtcConn(host, e.pc, r, u)
      const open = Promise.all([r, u].map((d) => new Promise<void>((ok) => (d.onopen = () => ok()))))
      await e.pc.setLocalDescription(await e.pc.createOffer()); this.post(host, 'offer', e.pc.localDescription)
      await Promise.race([open, new Promise((_, no) => { void open.then(patience(9000, () => no(new Error('timeout')))); e.pc.oniceconnectionstatechange = () => { if (e.pc.iceConnectionState === 'failed') no(new Error('blocked')) } })])
      return c
    } catch { this.pcs.get(host)?.pc.close(); this.pcs.delete(host) }
    const c = new RelayConn(host, this, crypto.randomUUID().slice(0, 8))
    this.relays.set(host, c)
    await new Promise<void>((ok, no) => {
      const stop = patience(5000, () => { this.wake = null; no(new Error('No answer from the room')) })
      this.wake = () => { this.wake = null; stop(); ok() }
      this.post(host, 'relay', c.id)
    }).catch((e) => { c.end(); this.relays.delete(host); throw e })
    return c
  }
  close() { for (const e of this.pcs.values()) e.pc.close(); this.pcs.clear(); for (const r of this.relays.values()) r.end(); this.relays.clear(); this.ch.close() }
}
