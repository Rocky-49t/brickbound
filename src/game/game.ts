import * as THREE from 'three'
import { rpc } from '../backend'
import type { Avatar } from '../content/avatar'
import { connectMask, defOf } from '../content/blocks'
import { moveBody, overlaps, raycast, isFluid, type Body, type Hit } from '../engine/physics'
import { boxGeometry, Figure } from '../engine/render/figure'
import { PRESETS, Renderer, type Quality } from '../engine/render/renderer'
import { iconSheet } from '../engine/render/studio'
import EngineWorker from '../engine/worker?worker'
import { BatchBuilder, chunkIndex, forBatch, GROUND, posKey, type Batch } from '../engine/world'
import type { Meta } from '../net/codec'
import { F, RANK, Session, type Player } from '../net/session'
import { usable } from '../net/use'
import { sound } from './audio'
import { runCommand } from './commands'
import { Editor } from './editor/editor'
import { History } from './editor/ops'
import { DropsView, freeMesh, freeSprite, itemMesh, label, outlineFor, Particles, Signs } from './fx'
import { ed, hud, toast, type Screen } from './hud.svelte'
import { Inventory, STARTER } from './inventory'
import { itemForState, itemInfo, stateForItem } from './items'
import { breakCells, hitsBody, placeCells, repaint, type Cell } from './placing'
import type { Action, Settings } from './settings'
import { censor } from './words'

const EYE = 3.24, REACH = 14
interface Other { fig: Figure; tag: THREE.Sprite; bubble: THREE.Sprite | null; bubbleT: number; held: string; heldObj: THREE.Object3D | null; mat: THREE.RawShaderMaterial; item: THREE.RawShaderMaterial; x: number; y: number; z: number; step: number }

export class Game {
  r: Renderer
  session: Session
  inv = new Inventory()
  history = new History()
  editor: Editor
  body: Body = { x: 256.5, y: GROUND, z: 256.5, vx: 0, vy: 0, vz: 0, w: 1.2, h: 3.6, ground: true }
  yaw = 0
  pitch = 0
  flying = false
  keys = new Set<string>()
  private view = 0 // 0 first person, 1 over the shoulder, 2 front
  private worker = new EngineWorker()
  private light = new Map<number, Uint16Array>()
  private others = new Map<number, Other>()
  private signs: Signs
  private parts: Particles
  private dropsView: DropsView
  private raf = 0
  private last = 0
  private time = 0
  private frames: number[] = []
  private idle = false
  private ready = false
  private dead = false
  private mouse = [false, false]
  private repeat = [0, 0]
  private eyeY = EYE
  private smoothY = 0
  private bob = 0
  private stepDist = 0
  private lastSpace = 0
  private lastW = 0
  private sprint = false
  private crouch = false
  private crouchOn = false
  private hit: Hit | null = null
  private outline: THREE.LineSegments | null = null
  private outlineKey = ''
  private arm = new THREE.Group()
  private armMat: THREE.RawShaderMaterial
  private armItem: THREE.RawShaderMaterial
  private armObj: THREE.Object3D | null = null
  private armId = '-'
  private armSwing = 1
  private linkFrom: { x: number; y: number; z: number } | null = null
  private active = 0
  private pulseT = 0
  private slow = 0
  private lastThumb = 0
  private uiT = 0
  private inputAt = performance.now()
  private chatId = 0
  private off: (() => void)[] = []

  constructor(public canvas: HTMLCanvasElement, public gid: string, private me: { id: string; username: string; admin: boolean; coins: number }, private avatar: Avatar, public settings: Settings, private onLeave: (why?: string) => void) {
    this.r = new Renderer(canvas)
    this.editor = new Editor(this)
    this.signs = new Signs(this.r); this.parts = new Particles(this.r)
    this.dropsView = new DropsView(this.r, this.r.itemMaterial(), this.r.modelMaterial())
    this.armMat = this.r.modelMaterial(true); this.armItem = this.r.itemMaterial(true)
    this.r.scene.add(this.r.camera); this.r.camera.add(this.arm); this.arm.renderOrder = 25
    this.worker.onmessage = (e) => {
      const m = e.data
      if (m.t === 'mesh') for (const c of m.list) this.r.setChunk(c.ci, c.passes)
      else if (m.t === 'light') for (const l of m.list) this.light.set(l.ci, l.data)
      else if (m.t === 'idle') this.idle = true
    }
    this.session = new Session({ id: me.id, name: me.username, avatar, admin: me.admin }, gid, {
      edited: (b, by, before) => this.edited(b, by, before),
      meta: () => this.signs.sync(this.session.meta, this.session.world),
      players: () => this.syncPlayers(),
      chat: (m) => this.chatLine(m),
      env: () => { this.r.weather = this.session.env.weather; this.refreshRole() },
      state: (s, d) => { if (s === 'ended') { hud.ended = d ?? 'The game ended'; hud.status = ''; this.unlock() } else hud.status = s === 'moving' ? 'Switching host. You can keep playing.' : '' },
      act: (m) => this.act(m),
      saved: (ok, msg) => { hud.saved = ok ? 'saved' : 'failed'; if (!ok) toast(`Could not save: ${msg}`); else void this.autoThumb() },
    })
    this.inv.changed = () => { hud.slots = [...this.inv.slots]; hud.cursor = this.inv.cursor; if (hud.selected !== this.inv.selected) hud.selected = this.inv.selected; this.heldChanged(); if (this.ready) this.saveInv() }
    this.applySettings(settings, true)
    this.dressArm()
    this.listen()
  }

  async start() {
    hud.loading = 'Opening the room…'
    if (!hud.icons) hud.icons = iconSheet()
    await this.session.start()
    if (this.dead) return
    hud.loading = 'Building the world…'
    const sp = this.session.game.rules.spawn
    Object.assign(this.body, sp ? { x: sp[0], y: sp[1], z: sp[2] } : { x: 256.5, y: GROUND, z: 256.5 }); this.yaw = sp?.[3] ?? 0
    while (overlaps(this.session.world, this.body.x, this.body.y, this.body.z, 0.6, 3.6) && this.body.y < 255) this.body.y++
    this.smoothY = this.body.y; this.session.pose = { ...this.session.pose, x: this.body.x, y: this.body.y, z: this.body.z }
    this.worker.postMessage({ t: 'cam', x: this.body.x, y: this.body.y, z: this.body.z }); this.worker.postMessage({ t: 'start' })
    const saved = localStorage.getItem(`bb-inv-${this.me.id}-${this.gid}`), kit = this.session.game.rules.hotbar
    if (saved) this.inv.load(JSON.parse(saved)); else (kit?.length ? kit : STARTER).slice(0, 9).forEach((id, i) => { const t = itemInfo(id); if (t) this.inv.slots[i] = { id, n: t.max } })
    this.ready = true; this.inv.changed(); this.refreshRole()
    this.last = performance.now(); this.raf = requestAnimationFrame(this.frame)
    const t0 = performance.now()
    while (!this.idle && performance.now() - t0 < 20000 && !this.dead) await new Promise((r) => setTimeout(r, 60))
    hud.loading = ''; hud.screen = 'none'
    void this.pulse()
  }
  get rank() { return this.me.admin ? 3 : RANK[this.session.role] }
  get rules() { return this.session.game?.rules ?? {} }
  info(text: string) { this.chatLine({ from: '', text, kind: 'info' }) }
  hour() { const e = this.session.env; return e.fixed ?? (((((Date.now() / 1000 / 1200) * 24 + e.off) % 24) + 24) % 24) }

  // ------------------------------------------------------------ settings
  applySettings(s: Settings, first = false) {
    this.settings = s
    let q: Quality = s.quality
    if (s.preset === 'auto') q = this.auto(first)
    else if (s.preset !== 'custom') q = { ...PRESETS[s.preset], brightness: s.quality.brightness }
    this.r.setQuality(q); this.base = q.scale
    this.r.camera.fov = s.fov; this.r.camera.updateProjectionMatrix()
    sound.volumes(s); this.outlineKey = ''
  }
  private base = 1
  private auto(first: boolean): Quality {
    const saved = localStorage.getItem('bb-auto') as 'low' | 'medium' | 'high' | null
    let p = saved
    if (!p && first) {
      const g = this.r.gl.getContext(), x = g.getExtension('WEBGL_debug_renderer_info'), n = String(x ? g.getParameter(x.UNMASKED_RENDERER_WEBGL) : '')
      p = /swiftshader|llvmpipe|software/i.test(n) ? 'low' : /nvidia|geforce|rtx|radeon (rx|pro)|apple m\d|arc/i.test(n) ? 'high' : 'medium'
      localStorage.setItem('bb-auto', p)
    }
    return { ...PRESETS[p ?? 'medium'], brightness: this.settings.quality.brightness }
  }

  // ------------------------------------------------------------ input
  private listen() {
    const on = <K extends keyof WindowEventMap>(t: EventTarget, e: K, f: (e: WindowEventMap[K]) => void, o?: AddEventListenerOptions) => { t.addEventListener(e, f as EventListener, o); this.off.push(() => t.removeEventListener(e, f as EventListener, o)) }
    on(window, 'keydown', (e) => this.key(e)); on(window, 'keyup', (e) => { this.keys.delete(e.code); if (e.code === this.settings.keys.crouch && !this.settings.toggleCrouch) this.crouchOn = false })
    on(window, 'blur', () => { this.keys.clear(); this.mouse = [false, false] })
    on(this.canvas, 'mousedown', (e) => { sound.wake(); this.inputAt = performance.now(); if (ed.on) { this.editor.down(e); return } if (hud.screen !== 'none') return; if (!hud.locked) { this.lock(); return } this.click(e.button, true) })
    on(window, 'mouseup', (e) => { if (ed.on) this.editor.up(e); if (e.button !== 1) this.mouse[e.button ? 1 : 0] = false })
    on(window, 'mousemove', (e) => {
      if (ed.on) { this.editor.move(e); if (!this.editor.looking) return } else if (!hud.locked) return
      this.inputAt = performance.now()
      // Some browsers report a wild jump right after locking.
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return
      const k = 0.0021 * this.settings.sensitivity
      this.yaw -= e.movementX * k; this.pitch = Math.max(-1.55, Math.min(1.55, this.pitch - e.movementY * k * (this.settings.invert ? -1 : 1)))
    })
    on(this.canvas, 'wheel', (e) => { e.preventDefault(); if (ed.on) return this.editor.wheel(e); if (hud.screen === 'none') this.select((this.inv.selected + Math.sign(e.deltaY) + 9) % 9) }, { passive: false })
    on(this.canvas, 'contextmenu', (e) => e.preventDefault())
    on(document, 'pointerlockchange' as any, () => { hud.locked = document.pointerLockElement === this.canvas; if (!hud.locked && hud.screen === 'none' && !ed.on && !hud.loading && !hud.ended) this.open('pause'); if (!hud.locked) { this.mouse = [false, false] } })
    on(document, 'visibilitychange' as any, () => this.session.visibility())
    on(window, 'pagehide' as any, () => this.session.closing())
    on(window, 'beforeunload', (e) => { if (this.session.unsaved && this.session.world && this.history.past.length) { void this.session.save().catch(() => {}); e.preventDefault() } })
  }
  lock() { try { const p = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined; p?.catch?.(() => {}) } catch { /* the next click tries again */ } }
  unlock() { if (document.pointerLockElement) document.exitPointerLock() }
  open(s: Screen) { this.keys.clear(); if (hud.screen === 'inventory' && s !== 'inventory') this.closeInv(); hud.screen = s; if (s !== 'none') this.unlock(); if (s === 'inventory' || s === 'pause') sound.ui('open') }
  /** Back to the game. */
  resume() { if (hud.screen === 'inventory') this.closeInv(); if (hud.screen !== 'chat') sound.ui('close'); hud.screen = 'none'; hud.sign = null; if (!ed.on) this.lock() }
  private closeInv() { const rest = this.inv.close(); if (rest) this.throwItem(rest.id, rest.n) }
  private act_(c: string): Action | undefined { return (Object.entries(this.settings.keys) as [Action, string][]).find(([, k]) => k === c)?.[0] }

  private key(e: KeyboardEvent) {
    if (hud.loading || hud.ended) return
    const typing = (e.target as HTMLElement)?.closest?.('input,textarea,select,[contenteditable]'), a = this.act_(e.code)
    this.inputAt = performance.now()
    if (e.code === 'Escape') {
      if (hud.screen === 'options' || hud.screen === 'game') { hud.screen = 'pause'; return }
      if (hud.screen !== 'none') { e.preventDefault(); this.resume(); return }
      if (ed.on && this.editor.escape()) return
      if (ed.on) this.editor.toggle()
      return
    }
    if (typing) return
    if (hud.screen === 'inventory') { if (a === 'inventory') { e.preventDefault(); this.resume() } return }
    if (hud.screen === 'emotes' && a === 'emotes' || hud.screen === 'players' && a === 'players' || hud.screen === 'waypoints' && a === 'waypoint') { e.preventDefault(); this.resume(); return }
    if (hud.screen !== 'none') return
    if ((e.ctrlKey || e.metaKey) && ['KeyZ', 'KeyY'].includes(e.code)) { e.preventDefault(); if (e.code === 'KeyY' || e.shiftKey) this.redo(); else this.undo(); return }
    if (a === 'editor') { e.preventDefault(); this.editor.toggle(); return }
    if (ed.on && this.editor.key(e)) { e.preventDefault(); return }
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (a || e.code === 'Space' || /^F[1-3]$/.test(e.code)) e.preventDefault()
    if (e.repeat) return
    this.keys.add(e.code)
    if (!ed.on && /^Digit[1-9]$/.test(e.code)) return this.select(+e.code[5] - 1)
    const now = performance.now()
    switch (a) {
      case 'jump': if (!ed.on) { if (now - this.lastSpace < 280) { this.toggleFly(); this.lastSpace = 0 } else this.lastSpace = now } break
      case 'forward': if (now - this.lastW < 260) this.sprint = true; this.lastW = now; break
      case 'sprint': this.sprint = this.settings.toggleSprint ? !this.sprint : true; break
      case 'crouch': this.crouchOn = this.settings.toggleCrouch ? !this.crouchOn : true; break
      case 'inventory': if (!ed.on) this.open('inventory'); break
      case 'chat': hud.draft = ''; this.open('chat'); break
      case 'command': hud.draft = '/'; this.open('chat'); break
      case 'drop': if (!ed.on) { const s = this.inv.take(this.inv.selected, e.ctrlKey); if (s) this.throwItem(s.id, s.n) } break
      case 'emotes': if (!ed.on) this.open('emotes'); break
      case 'players': this.open('players'); break
      case 'waypoint': this.open('waypoints'); break
      case 'camera': this.view = (this.view + 1) % 3; break
      case 'hud': hud.hidden = !hud.hidden; break
      case 'shot': this.screenshot(); break
      case 'debug': hud.debug = hud.debug.length ? [] : ['…']; break
    }
    if (e.code === 'Enter' && !ed.on) { hud.draft = ''; this.open('chat') }
  }
  select(i: number) { if (i === this.inv.selected) return; this.inv.selected = i; hud.selected = i; this.heldChanged(); hud.heldAt = Date.now() }
  private heldChanged() { const id = this.inv.held?.id ?? ''; hud.heldName = itemInfo(id)?.name ?? ''; if (this.ready) this.session.setHeld(id); if (id !== 'tool:link') { this.linkFrom = null; hud.link = null } }
  private saveInv() { localStorage.setItem(`bb-inv-${this.me.id}-${this.gid}`, JSON.stringify(this.inv.save())) }
  private refreshRole() { hud.role = this.session.role; hud.canBuild = this.session.can; if (!this.session.can && ed.on) this.editor.toggle(); this.syncPlayers() }
  toggleFly() { if (this.rules.fly === false && this.rank < 1) return toast('Flying is turned off here'); this.flying = !this.flying; if (this.flying) this.body.vy = 2 }

  // ------------------------------------------------------------ building
  /** Everything a player changes goes through here, so it is all undoable. */
  commit(b: Batch, label: string, meta: [number, Meta | null][] = []): boolean {
    if (!b.size && !meta.length) return false
    if (!this.session.can) { toast(this.session.env.locked ? 'Building is locked right now' : 'You can look around, but not build here'); return false }
    const s = this.session, before = s.world.capture(b), lost: [number, Meta | null][] = []
    if (s.meta.size) forBatch(b, (x, y, z) => { const k = posKey(x, y, z), m = s.meta.get(k); if (m) lost.push([k, m]) })
    for (const [k] of meta) if (!lost.some((l) => l[0] === k)) lost.push([k, s.meta.get(k) ?? null])
    if (b.size) s.edit(b)
    if (meta.length) s.editMeta(meta)
    this.history.push(before, b, lost, meta, label); this.counts()
    return true
  }
  private counts() { ed.undo = this.history.past.length; ed.redo = this.history.future.length }
  private replay(r: ReturnType<History['undo']>, word: string) { if (!r) return toast(`Nothing to ${word}`); if (r.batch.size) this.session.edit(r.batch); this.session.editMeta(r.meta); this.counts(); sound.ui('click'); toast(`${word === 'undo' ? 'Undid' : 'Redid'}: ${r.label}`) }
  undo() { if (this.session.can) this.replay(this.history.undo(this.session.world), 'undo') }
  redo() { if (this.session.can) this.replay(this.history.redo(this.session.world), 'redo') }
  private set(cells: Cell[], label: string, meta?: [number, Meta | null][]) { const b = new BatchBuilder(); for (const c of cells) b.set(...c); return this.commit(b.build(this.session.world), label, meta) }

  private click(button: number, fresh: boolean) {
    if (button === 1) { if (this.hit) this.inv.pick(itemForState(this.hit.state)); return }
    const i = button ? 1 : 0
    this.mouse[i] = true; this.repeat[i] = fresh ? 0.26 : 0.13
    const h = this.hit, held = this.inv.held, tool = itemInfo(held?.id ?? '')?.tool
    this.armSwing = 0; if (fresh) this.session.send({ t: 'swing' })
    if (tool && this.tool(tool.id, button, h, fresh)) return
    if (!h) return
    if (button === 0) { this.set(breakCells(this.session.world, h.x, h.y, h.z), 'break'); return }
    const d = defOf(h.state), here = this.session.metaAt(h.x, h.y, h.z)
    if (fresh && !this.crouch) {
      if (usable(h.state) && d.base !== 'lamp') { this.session.send({ t: 'use', x: h.x, y: h.y, z: h.z }); return }
      if ((d.shape === 'sign' || d.shape === 'text') && this.session.can) { this.editSign(h.x, h.y, h.z, here ?? {}); return }
    }
    if (!held || tool) return
    const cells = placeCells(this.session.world, stateForItem(held.id), h, this.yaw, this.crouch)
    if (!cells) return
    if (hitsBody(this.session.world, cells, this.body)) { if (fresh && cells.length === 1 && h.dir === 2 && Math.floor(this.body.y) <= cells[0][1]) return; return }
    if (this.set(cells, 'place ' + (itemInfo(held.id)?.name ?? '')) && ['sign', 'text'].includes(defOf(cells[0][3]).shape)) this.editSign(cells[0][0], cells[0][1], cells[0][2], {})
  }
  private editSign(x: number, y: number, z: number, meta: Meta) { hud.sign = { x, y, z, meta: { ...meta }, floating: defOf(this.session.world.get(x, y, z)).shape === 'text' }; this.open('sign') }
  saveSign(m: Meta) { const s = hud.sign; if (s) this.commit(new Map(), 'edit text', [[posKey(s.x, s.y, s.z), m.text ? m : null]]); this.resume() }

  private tool(id: string, button: number, h: Hit | null, fresh: boolean): boolean {
    const w = this.session.world
    switch (id) {
      case 'tool:wand': if (fresh && button === 2) { this.editor.toggle(); return true } return false
      case 'tool:paint': {
        const next = this.inv.slots[(this.inv.selected + 1) % 9]
        if (!h) return true
        if (button === 0) { const j = (this.inv.selected + 1) % 9, id2 = itemForState(h.state); this.inv.slots[j] = { id: id2, n: 64 }; this.inv.changed(); toast(`Sampled ${itemInfo(id2)?.name}`); return true }
        const s = next && repaint(h.state, next.id)
        if (!s) { if (fresh) toast('Put the block to paint with in the slot to the right'); return true }
        if (s !== h.state) this.set([[h.x, h.y, h.z, s]], 'paint'); return true
      }
      case 'tool:teleport': {
        if (button !== 2 || !fresh) return true
        const t = this.aim(200)
        if (!t) { toast('Nothing in range'); return true }
        const n = [[1.2, 0, 0], [-1.2, 0, 0], [0, 0.05, 0], [0, -3.7, 0], [0, 0, 1.2], [0, 0, -1.2]][t.dir]
        this.teleport(t.px + n[0], t.py + n[1], t.pz + n[2]); return true
      }
      case 'tool:link': {
        if (!fresh || !h) return true
        const sh = defOf(h.state).shape, sw = sh === 'button' || sh === 'lever'
        if (sw) { if (this.linkFrom && this.linkFrom.x === h.x && this.linkFrom.y === h.y && this.linkFrom.z === h.z) { this.linkFrom = null; hud.link = null } else { this.linkFrom = { x: h.x, y: h.y, z: h.z }; hud.link = { count: this.session.metaAt(h.x, h.y, h.z)?.links?.length ?? 0 } } return true }
        if (!this.linkFrom) { toast('Click a button or lever first'); return true }
        if (!usable(h.state)) { toast('Only doors, trapdoors and lamp panels can be linked'); return true }
        const f = this.linkFrom, m = this.session.metaAt(f.x, f.y, f.z) ?? {}
        const leaf = breakCells(w, h.x, h.y, h.z).map((c) => posKey(c[0], c[1], c[2])), had = (m.links ?? []).some((k) => leaf.includes(k))
        const links = had ? m.links!.filter((k) => !leaf.includes(k)) : [...(m.links ?? []), leaf[0]].slice(-32)
        this.commit(new Map(), 'link', [[posKey(f.x, f.y, f.z), { ...m, links }]]); hud.link = { count: links.length }; sound.ui('pop'); toast(had ? 'Unlinked' : 'Linked'); return true
      }
      case 'tool:camera': if (fresh && button === 2) void this.thumbnail(); return true
      case 'tool:stamp': if (fresh && button === 2) this.open('prefabs'); return true
    }
    return false
  }
  teleport(x: number, y: number, z: number) {
    this.parts.emit(this.body.x, this.body.y + 1.8, this.body.z, [120, 220, 255], 24, 0.7, 4, 0.12, 2)
    Object.assign(this.body, { x, y: Math.max(1, y), z, vx: 0, vy: 0, vz: 0 })
    if (!ed.on) while (overlaps(this.session.world, this.body.x, this.body.y, this.body.z, 0.6, 3.6) && this.body.y < 300) this.body.y += 0.5
    this.smoothY = this.body.y; sound.ui('whoosh')
  }
  /** After leaving the editor inside a wall, move up to open space. */
  teleportSafe() { const b = this.body; b.x = Math.max(1, Math.min(511, b.x)); b.z = Math.max(1, Math.min(511, b.z)); while (overlaps(this.session.world, b.x, b.y, b.z, 0.6, 3.6) && b.y < 300) b.y += 0.5; this.smoothY = b.y }
  toSpawn() { const s = this.rules.spawn; this.teleport(s?.[0] ?? 256.5, s?.[1] ?? GROUND, s?.[2] ?? 256.5); if (s) this.yaw = s[3] }
  emote(e: string) { this.session.send({ t: 'emote', e }) }
  throwItem(id: string, n: number) { const f = this.forward(); this.session.send({ t: 'drop', id, n, x: this.body.x + f.x, y: this.body.y + 2.7, z: this.body.z + f.z, vx: f.x * 11 + this.body.vx * 0.5, vy: f.y * 11 + 3, vz: f.z * 11 + this.body.vz * 0.5 }) }
  forward() { const c = Math.cos(this.pitch); return new THREE.Vector3(-Math.sin(this.yaw) * c, Math.sin(this.pitch), -Math.cos(this.yaw) * c) }
  private aim(max: number) { const f = this.forward(), b = this.body; return raycast(this.session.world, b.x, b.y + this.eyeY, b.z, f.x, f.y, f.z, max, isFluid) }

  // ------------------------------------------------------------ chat
  say(text: string) { text = text.trim(); if (!text) return; if (text[0] === '/') void runCommand(this, text); else this.session.send({ t: 'chat', text }) }
  private chatLine(m: any) {
    hud.chat.push({ id: ++this.chatId, from: m.from, text: m.text, kind: m.kind, role: m.role, to: m.to, at: Date.now() }); if (hud.chat.length > 150) hud.chat.splice(0, hud.chat.length - 150)
    if (m.kind === 'whisper' || (m.kind === 'chat' && m.from !== this.me.username)) sound.ui('chat')
    if (m.kind === 'announce') { toast(m.text); sound.ui('coin') }
    const o = m.pid && m.kind === 'chat' && this.others.get(m.pid)
    if (o) { freeSprite(o.bubble); o.bubble = label(this.filter(m.text).slice(0, 140), 0.0125, { size: 40, color: '#1b1e25', bg: 'rgba(250,250,247,.94)', max: 460, bold: false }); o.bubbleT = Math.min(10, 4 + m.text.length * 0.06); this.r.scene.add(o.bubble) }
  }
  filter(t: string) { return this.settings.filter ? censor(t) : t }
  private act(m: any) {
    if (m.t === 'got') { const left = this.inv.give(m.id, m.n); sound.ui('pop'); if (left) this.throwItem(m.id, left) }
    else if (m.t === 'give') { this.inv.give(m.id, m.n); toast(`${m.from} gave you ${itemInfo(m.id)?.name ?? 'something'}`) }
    else if (m.t === 'tp') this.teleport(m.x, m.y, m.z)
    else if (m.t === 'denied') toast('That edit was not allowed')
    else if (m.t === 'avatar') { this.others.get(m.pid)?.fig.dress(m.avatar) }
    else if (m.t === 'swing') this.others.get(m.pid)?.fig.swing()
    else if (m.t === 'emote') { this.others.get(m.pid)?.fig.play(m.e); if (m.pid === this.session.pid && this.view === 0) { this.view = 2; setTimeout(() => { if (this.view === 2) this.view = 0 }, 2800) } }
  }

  // ------------------------------------------------------------ world changes
  private edited(b: Batch, by: number, before: Batch | null) {
    this.worker.postMessage({ t: 'edit', batch: b })
    if (by >= 0) hud.saved = ''
    if (!before || by < 0) return
    let n = 0
    const old: number[] = []; forBatch(before, (_x, _y, _z, s) => old.push(s))
    forBatch(b, (x, y, z, s) => {
      const o = old[n++], p = { x: x + 0.5, y: y + 0.5, z: z + 0.5 }
      if (o && !s) { this.parts.block(x, y, z, o, Math.max(0.25, this.lightAt(p.x, p.y + 0.6, p.z)[0])); if (n < 5) sound.block(defOf(o).sound, 'break', p) }
      else if (n === 1) { const d = defOf(s); if (o >> 6 === s >> 6 && (d.shape === 'door' || d.shape === 'trapdoor')) sound.door(!!(s & 4), p); else if (o >> 6 === s >> 6) sound.ui('click'); else sound.block(d.sound, 'place', p) }
    })
    this.outlineKey = ''
  }
  lightAt(x: number, y: number, z: number): [number, number] {
    x = Math.floor(x); y = Math.floor(y); z = Math.floor(z)
    if (x < 0 || z < 0 || y < 0 || x > 511 || z > 511 || y > 255) return [1, 0]
    const c = this.light.get(chunkIndex(x >> 5, y >> 5, z >> 5)); if (!c) return [y >= GROUND ? 1 : 0, 0]
    const v = c[((y & 31) << 10) | ((z & 31) << 5) | (x & 31)]; return [(v & 31) / 31, (v >> 5) / 31]
  }

  // ------------------------------------------------------------ other players
  private syncPlayers() {
    const ps = this.session.players
    for (const [pid, o] of this.others) if (!ps.has(pid)) { o.fig.dispose(); o.fig.root.removeFromParent(); freeSprite(o.tag); freeSprite(o.bubble); this.others.delete(pid) }
    for (const p of ps.values()) if (!this.others.has(p.pid)) {
      const mat = this.r.modelMaterial(), fig = new Figure(mat, p.avatar), tag = label(p.name, 0.0125, { size: 42, bg: "rgba(16,18,26,.75)", color: p.admin ? '#ffc56b' : '#fff' })
      this.r.models.add(fig.root); this.r.scene.add(tag)
      this.others.set(p.pid, { fig, tag, bubble: null, bubbleT: 0, held: '', heldObj: null, mat, item: this.r.itemMaterial(), x: p.x, y: p.y, z: p.z, step: 0 })
    }
    this.roster()
  }
  private roster() { const s = this.session; hud.players = [...s.players.values()].map((p) => ({ pid: p.pid, name: p.name, role: p.role, admin: p.admin, ping: p.ping, host: s.hosting ? p.pid === s.pid : p.pid === 1, me: p.pid === s.pid, relayed: p.pid === s.pid ? s.relayed : p.relayed })).sort((a, b) => RANK[b.role] - RANK[a.role] || a.name.localeCompare(b.name)) }
  private pose(p: Player, now: number): { x: number; y: number; z: number; yaw: number; pitch: number; flags: number } {
    const b = p.buf, t = now - (this.session.relayed || p.relayed ? 480 : 140)
    if (b.length < 2) return p
    let i = b.length - 1; while (i > 0 && b[i - 1].t > t) i--
    const c = b[i], a = b[Math.max(0, i - 1)]
    if (a === c || t >= c.t) return c.p
    const k = Math.max(0, (t - a.t) / Math.max(1, c.t - a.t)), l = (u: number, v: number) => u + (v - u) * k
    if (Math.hypot(a.p.x - c.p.x, a.p.y - c.p.y, a.p.z - c.p.z) > 12) return c.p
    return { x: l(a.p.x, c.p.x), y: l(a.p.y, c.p.y), z: l(a.p.z, c.p.z), yaw: a.p.yaw + Math.atan2(Math.sin(c.p.yaw - a.p.yaw), Math.cos(c.p.yaw - a.p.yaw)) * k, pitch: l(a.p.pitch, c.p.pitch), flags: c.p.flags }
  }
  private drawPlayers(dt: number, now: number) {
    const cam = this.r.camera.position
    for (const [pid, o] of this.others) {
      const p = this.session.players.get(pid)!, mine = pid === this.session.pid
      const q = mine ? { x: this.body.x, y: this.smoothY, z: this.body.z, yaw: this.yaw, pitch: this.pitch, flags: this.flags() } : this.pose(p, now)
      const sp = Math.hypot(q.x - o.x, q.z - o.z) / Math.max(dt, 0.001), show = mine ? this.view !== 0 && !ed.on : Math.hypot(q.x - cam.x, q.y + 1.8 - cam.y, q.z - cam.z) > 2.1 // never look out from inside someone
      o.x = q.x; o.y = q.y; o.z = q.z
      o.fig.root.visible = show; o.tag.visible = !mine && show && !hud.hidden
      if (!show) continue
      o.fig.root.position.set(q.x, q.y, q.z)
      const want = q.yaw + Math.PI, cur = o.fig.root.rotation.y; o.fig.root.rotation.y = cur + Math.atan2(Math.sin(want - cur), Math.cos(want - cur)) * Math.min(1, dt * 16)
      const L = this.lightAt(q.x, q.y + 1.8, q.z); (o.mat.uniforms.uLight.value as THREE.Vector2).set(L[0], L[1]); (o.item.uniforms.uHeldLight.value as THREE.Vector2).set(L[0], L[1])
      o.fig.update(dt, { speed: Math.min(sp, 30), pitch: q.pitch, crouch: !!(q.flags & F.crouch), fly: !!(q.flags & (F.fly | F.editor)), ground: !!(q.flags & F.ground), holding: !!p.held })
      if (p.held !== o.held) { freeMesh(o.heldObj); o.held = p.held; o.heldObj = itemMesh(p.held, o.item, o.mat); if (o.heldObj) { const t = p.held.startsWith('tool:'); o.heldObj.scale.setScalar(t ? 1 : 0.5); o.heldObj.position.set(0, -0.12, 0.22); if (t) o.heldObj.rotation.x = 1.3; o.fig.hand.add(o.heldObj) } }
      if (!mine && q.flags & F.ground && !(q.flags & F.fly)) { o.step += sp * dt; if (o.step > 4.2) { o.step = 0; this.footstep(q.x, q.y, q.z) } }
      const top = q.y + 4.5, d = cam.distanceTo(o.fig.root.position), k = Math.max(1, d / 26)
      o.tag.position.set(q.x, top, q.z); const im = (o.tag.material as THREE.SpriteMaterial).map!.image as HTMLCanvasElement; o.tag.scale.set(im.width * 0.0125 * k, im.height * 0.0125 * k, 1); if (d > 170 || q.flags & F.crouch && d > 24) o.tag.visible = false
      if (o.bubble) { o.bubbleT -= dt; if (o.bubbleT <= 0) { freeSprite(o.bubble); o.bubble = null } else { o.bubble.position.set(q.x, top + 0.45 + o.bubble.scale.y / 2, q.z); (o.bubble.material as THREE.SpriteMaterial).opacity = Math.min(1, o.bubbleT * 2) } }
    }
  }
  private footstep(x: number, y: number, z: number) { const s = this.session.world.get(Math.floor(x), Math.floor(y - 0.1), Math.floor(z)); if (s) sound.block(defOf(s).sound, 'step', { x, y, z }) }

  // ------------------------------------------------------------ frame
  private flags() { return (this.crouch ? F.crouch : 0) | (this.flying ? F.fly : 0) | (this.body.ground ? F.ground : 0) | (this.sprint ? F.sprint : 0) | (ed.on ? F.editor : 0) }
  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame)
    const lim = this.settings.fpsLimit
    if (lim && now - this.last < 1000 / lim - 1.5) return
    const raw = (now - this.last) / 1000, dt = Math.min(raw, 0.1)
    this.last = now; this.time += dt
    this.frames.push(raw); if (this.frames.length > 90) this.frames.shift()
    this.r.resize(this.canvas.clientWidth, this.canvas.clientHeight)
    this.move(dt)
    this.session.pose = { x: this.body.x, y: this.body.y, z: this.body.z, yaw: this.yaw, pitch: this.pitch, flags: this.flags() }
    this.camera(dt)
    if (ed.on) this.editor.update(dt)
    else this.interact(dt)
    this.drawPlayers(dt, now)
    this.dropsView.update(dt, this.session.drops, this.session.world, this.body, this.session.pid, (d) => this.session.send({ t: 'take', d }))
    this.parts.update(dt, this.session.world)
    this.r.setTime(this.hour(), dt)
    const c = this.r.camera.position
    this.signs.cull(c)
    this.r.underwater = isFluid(this.session.world.get(Math.floor(c.x), Math.floor(c.y), Math.floor(c.z)))
    sound.ear = { x: c.x, y: c.y, z: c.z, yaw: this.yaw }
    this.r.render(this.time)
    if (now - this.uiT > 180) { this.uiT = now; this.ui(now) }
  }
  private down(a: Action) { return this.keys.has(this.settings.keys[a]) }
  private move(dt: number) {
    const b = this.body, playing = hud.screen === 'none', R = this.rules
    const ax = playing ? +this.down('right') - +this.down('left') : 0, az = playing ? +this.down('forward') - +this.down('back') : 0, l = Math.hypot(ax, az) || 1
    if (az <= 0 && this.settings.toggleSprint) this.sprint = false
    if (!this.settings.toggleSprint && !this.down('sprint') && !this.keys.has(this.settings.keys.forward)) this.sprint = false
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw), dx = (ax * c - az * s) / l, dz = (-ax * s - az * c) / l
    if (ed.on) {
      const up = +(this.keys.has('KeyE') || this.down('jump')) - +(this.keys.has('KeyQ') || this.down('crouch')), v = this.editor.speed * (this.sprint ? 2.5 : 1), f = this.forward(), k = Math.min(1, dt * 12)
      const wx = f.x * az + c * ax, wy = f.y * az + up, wz = f.z * az - s * ax
      b.vx += (wx * v - b.vx) * k; b.vy += (wy * v - b.vy) * k; b.vz += (wz * v - b.vz) * k
      b.x = Math.max(-60, Math.min(572, b.x + b.vx * dt)); b.y = Math.max(1, Math.min(400, b.y + b.vy * dt)); b.z = Math.max(-60, Math.min(572, b.z + b.vz * dt))
      this.smoothY = b.y; this.crouch = false; return
    }
    const wet = isFluid(this.session.world.get(Math.floor(b.x), Math.floor(b.y + 0.6), Math.floor(b.z)))
    this.crouch = playing && this.crouchOn && !this.flying
    if (this.crouch) b.h = 3.1; else if (b.h < 3.6 && !overlaps(this.session.world, b.x, b.y, b.z, 0.6, 3.6)) b.h = 3.6
    const sp = (this.flying ? (this.sprint ? 48 : 22) : (this.crouch || b.h < 3.6 ? 3 : this.sprint ? 13 : 8.8) * (wet ? 0.55 : 1)) * Math.max(0.3, Math.min(4, R.speed ?? 1))
    const k = Math.min(1, dt * (this.flying ? 7 : b.ground ? 15 : 3.2)), g = 64 * Math.max(0.1, Math.min(3, R.gravity ?? 1))
    b.vx += (dx * sp * (ax || az ? 1 : 0) - b.vx) * k; b.vz += (dz * sp * (ax || az ? 1 : 0) - b.vz) * k
    if (this.flying) { const up = playing ? +this.down('jump') - +this.down('crouch') : 0; b.vy += (up * (this.sprint ? 34 : 18) - b.vy) * Math.min(1, dt * 9) }
    else {
      if (playing && this.down('jump') && (b.ground || wet)) { b.vy = wet ? 9 : 18 * Math.sqrt(Math.max(0.25, Math.min(4, R.jump ?? 1))); b.ground = false }
      b.vy = Math.max(wet ? -5 : -110, b.vy - g * (wet ? 0.25 : 1) * dt)
    }
    const y0 = b.y, was = b.ground, vy = b.vy
    // Slice long frames so nothing tunnels.
    const n = Math.max(1, Math.ceil(dt * Math.max(Math.abs(b.vx), Math.abs(b.vy), Math.abs(b.vz)) / 0.9))
    for (let i = 0; i < n; i++) moveBody(this.session.world, b, dt / n, this.flying ? 0 : 1.05, this.crouch)
    if (this.flying && b.ground && vy < -3) this.flying = false
    if (!was && b.ground && vy < -14) { this.footstep(b.x, b.y, b.z); this.smoothY -= Math.min(0.6, -vy * 0.012) }
    this.smoothY = b.ground && was && Math.abs(b.y - y0) > 0.02 || Math.abs(this.smoothY - b.y) > 0.01 && b.ground ? this.smoothY + (b.y - this.smoothY) * Math.min(1, dt * 16) : b.y
    if (Math.abs(this.smoothY - b.y) > 1.6) this.smoothY = b.y
    const v = Math.hypot(b.vx, b.vz)
    if (b.ground && v > 1) { this.stepDist += v * dt; this.bob += v * dt; if (this.stepDist > 4.2) { this.stepDist = 0; this.footstep(b.x, b.y, b.z) } }
    this.eyeY += ((this.crouch || b.h < 3.6 ? 2.75 : EYE) - this.eyeY) * Math.min(1, dt * 14)
  }
  private camera(dt: number) {
    const cam = this.r.camera, b = this.body, S = this.settings, still = S.reducedMotion || !S.viewBob, v = Math.hypot(b.vx, b.vz)
    const amp = still || !b.ground || ed.on ? 0 : Math.min(1, v / 9)
    cam.position.set(b.x, this.smoothY + this.eyeY + Math.abs(Math.sin(this.bob * 0.74)) * 0.07 * amp, b.z)
    cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ')
    if (this.view && !ed.on) {
      const f = this.forward().multiplyScalar(this.view === 1 ? -1 : 1), side = this.view === 1 ? new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw)).multiplyScalar(0.7) : new THREE.Vector3()
      const h = raycast(this.session.world, cam.position.x, cam.position.y, cam.position.z, f.x, f.y, f.z, 8.5, (s) => !defOf(s).solid), d = Math.max(0.6, (h ? h.dist : 8.5) - 0.4)
      cam.position.addScaledVector(f, d).addScaledVector(side, Math.min(1, d / 5))
      if (this.view === 2) cam.rotation.set(-this.pitch, this.yaw + Math.PI, 0, 'YXZ')
    }
    const wide = S.fov + (S.reducedMotion || ed.on ? 0 : this.sprint && v > 10 ? 7 : 0)
    if (Math.abs(cam.fov - wide) > 0.05) { cam.fov += (wide - cam.fov) * Math.min(1, dt * 9); cam.updateProjectionMatrix() }
    // First-person arm
    this.arm.visible = this.view === 0 && !ed.on && !hud.hidden
    this.armSwing = Math.min(1, this.armSwing + dt * 4.6)
    const id = this.inv.held?.id ?? ''
    if (id !== this.armId) { this.armId = id; freeMesh(this.armObj); this.armObj = itemMesh(id, this.armItem, this.armMat); this.armBase.visible = !this.armObj; if (this.armObj) { const t = id.startsWith('tool:'); this.armObj.scale.setScalar(t ? 0.5 : 0.19); this.armObj.position.set(t ? 0.5 : 0.6, t ? -0.42 : -0.4, t ? -0.86 : -0.95); this.armObj.rotation.set(t ? -0.35 : 0, t ? 0.3 : 0.72, t ? -0.12 : 0); this.arm.add(this.armObj) } this.raise = 0 }
    this.raise = Math.min(1, this.raise + dt * 6)
    const q = Math.sin(this.armSwing * Math.PI), sw = Math.sin(Math.sqrt(this.armSwing) * Math.PI)
    this.arm.position.set(-sw * 0.28 + Math.sin(this.bob * 0.37) * 0.022 * amp, -Math.abs(Math.cos(this.bob * 0.37)) * 0.022 * amp + sw * 0.1 - (1 - this.raise) * 0.5, -q * 0.22); this.arm.rotation.set(-sw * 0.5, sw * 0.22, 0)
    const L = this.lightAt(b.x, b.y + 3, b.z); (this.armMat.uniforms.uLight.value as THREE.Vector2).set(L[0], L[1]); (this.armItem.uniforms.uHeldLight.value as THREE.Vector2).set(L[0], L[1])
  }
  private raise = 1
  private armBase = new THREE.Group()
  private dressArm() {
    const f = new Figure(this.armMat, this.avatar), arm = (f as any).arms[0] as [THREE.Group, THREE.Group]
    this.armBase.add(arm[0]); arm[0].position.set(0, 0, 0); arm[0].rotation.set(0, 0, 0); arm[1].rotation.set(0, 0, 0)
    this.armBase.position.set(0.62, -0.62, -0.35); this.armBase.rotation.set(1.95, 0.25, 0.12); this.armBase.scale.setScalar(0.72); this.arm.add(this.armBase)
  }
  private interact(dt: number) {
    const on = hud.screen === 'none'
    this.hit = on ? this.aim(REACH) : null
    const w = this.session.world, h = this.hit, key = h && hud.locked ? `${h.x},${h.y},${h.z},${h.state}` : ''
    if (key !== this.outlineKey) {
      this.outlineKey = key
      if (this.outline) { this.outline.removeFromParent(); this.outline.geometry.dispose(); (this.outline.material as THREE.Material).dispose(); this.outline = null }
      if (h && key) { const S = this.settings; this.outline = outlineFor(h.state, connectMask(w.get, h.x, h.y, h.z, h.state), S.colorblind ? 0xffd000 : S.contrast ? 0xffffff : 0x0c0e14, S.contrast || S.colorblind); this.outline.position.set(h.x, h.y, h.z); this.r.scene.add(this.outline) }
      hud.look = h ? defOf(h.state).name : ''
      hud.prompt = h && usable(h.state) && defOf(h.state).base !== 'lamp' ? (defOf(h.state).shape.includes('door') ? 'Open or close' : 'Press') : h && ['sign', 'text'].includes(defOf(h.state).shape) && this.session.can ? 'Edit text' : ''
    }
    if (this.outline) this.outline.visible = !hud.hidden
    for (const i of [0, 1]) if (this.mouse[i] && on && hud.locked) { this.repeat[i] -= dt; if (this.repeat[i] <= 0) this.click(i ? 2 : 0, false) }
  }
  private ui(now: number) {
    const avg = this.frames.reduce((a, b) => a + b, 0) / this.frames.length, b = this.body, s = this.session
    hud.fps = Math.round(1 / avg)
    hud.pos = [Math.floor(b.x), Math.floor(b.y), Math.floor(b.z)]; hud.heading = ((((-this.yaw * 180) / Math.PI) % 360) + 360) % 360
    hud.unsaved = s.unsaved; if (s.unsaved && hud.saved === 'saved') hud.saved = ''
    const pts = this.rules.waypoints ?? []
    if (pts.length || hud.points.length) hud.points = pts.map((p) => ({ name: p.name, dist: Math.hypot(p.pos[0] - b.x, p.pos[2] - b.z) / 2, angle: (((Math.atan2(p.pos[0] - b.x, -(p.pos[2] - b.z)) * 180) / Math.PI - hud.heading + 540) % 360) - 180 }))
    if (hud.debug.length) { const i = this.r.stats; hud.debug = [`Brickbound · ${hud.fps} fps (${(avg * 1000).toFixed(1)} ms)`, `Block ${hud.pos.join(' ')} · facing ${['north', 'east', 'south', 'west'][Math.round(hud.heading / 90) % 4]}`, `Chunks ${i.chunks} · draws ${i.calls} · triangles ${(i.tris / 1000).toFixed(0)}k`, `Light sky ${Math.round(this.lightAt(b.x, b.y + 1, b.z)[0] * 31)} lamp ${Math.round(this.lightAt(b.x, b.y + 1, b.z)[1] * 31)} · hour ${this.hour().toFixed(1)}`, `${s.hosting ? 'Running this room' : `Connected ${s.relayed ? 'through the relay' : 'directly'} · ${s.players.get(s.pid)?.ping ?? 0} ms`} · ${s.players.size} here`, hud.look ? `Looking at ${hud.look}` : ''] }
    this.worker.postMessage({ t: 'cam', x: b.x, y: b.y, z: b.z })
    const out = this.lightAt(b.x, b.y + 3, b.z)[0]
    if (hud.screen !== 'pause') sound.ambient(this.hour(), this.r.u.uRain.value, out, this.r.weather === 'snow')
    if (++this.slow % 10 === 0) this.roster()
    if (now - this.inputAt < 60000) this.active += 0.18
    if (now - this.pulseT > 60500) void this.pulse()
    this.tune(avg)
  }
  private tuneT = 0
  private tune(avg: number) {
    if (++this.tuneT < 24 || document.hidden || !this.idle) return
    this.tuneT = 0
    const fps = 1 / avg, q = this.r.q
    if (this.settings.dynamic) { const s = fps < 48 ? Math.max(0.5, q.scale - 0.1) : fps > 57 ? Math.min(this.base, q.scale + 0.05) : q.scale; if (s !== q.scale) this.r.setQuality({ ...q, scale: s }) }
    else if (this.settings.preset === 'auto') { const p = localStorage.getItem('bb-auto'); if (fps < 38 && p !== 'low') { localStorage.setItem('bb-auto', p === 'high' ? 'medium' : 'low'); this.r.setQuality(this.auto(false)); this.frames = [] } }
  }
  private async pulse() {
    this.pulseT = performance.now()
    const r = await rpc('bb_pulse', { p_game: this.gid, p_active: this.active > 12 }).catch(() => null)
    this.active = 0
    if (r?.earned) { hud.earned = r.earned; hud.earnedAt = Date.now(); if (r.earned > 1) sound.ui('coin') }
  }

  // ------------------------------------------------------------ pictures
  private snap(w: number, h: number) { const a = this.arm.visible, o = this.outline?.visible; this.arm.visible = false; if (this.outline) this.outline.visible = false; this.editor.helpers(false); const u = this.r.capture(w, h, this.time); this.arm.visible = a; if (this.outline) this.outline.visible = !!o; this.editor.helpers(true); return u }
  screenshot() { const a = document.createElement('a'); a.href = this.snap(1920, 1080); a.download = `brickbound-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.jpg`; a.click(); sound.ui('shutter'); toast('Screenshot saved') }
  async thumbnail() { if (this.rank < 2) return toast('Only owners can set the thumbnail'); sound.ui('shutter'); try { await rpc('bb_set_thumb', { p_game: this.gid, p_data: this.snap(640, 360) }); toast('This is now the game thumbnail') } catch (e) { toast((e as Error).message) } }
  private async autoThumb() { if (this.rank < 1 || (this.lastThumb && performance.now() - this.lastThumb < 240000)) return; this.lastThumb = performance.now(); await rpc('bb_set_thumb', { p_game: this.gid, p_data: this.snap(640, 360), p_auto: true }).catch(() => {}) }

  async leave() { this.unlock(); hud.loading = 'Saving…'; await Promise.race([this.session.leave(), new Promise((r) => setTimeout(r, 8000))]).catch(() => {}); this.onLeave() }
  dispose() {
    if (this.dead) return
    this.dead = true; cancelAnimationFrame(this.raf); this.off.forEach((f) => f()); this.unlock(); void this.session.leave().catch(() => {}); this.worker.terminate(); this.editor.dispose(); this.r.dispose(); sound.quiet()
    void rpc('bb_pulse', { p_game: null }).catch(() => {})
    Object.assign(hud, { screen: 'none', loading: 'Loading…', status: '', ended: '', chat: [], players: [], debug: [], hidden: false, sign: null, link: null, points: [], look: '', prompt: '' })
  }
}
