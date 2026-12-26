import { VERSION } from '../content/changelog'
import { guest, seat } from './seat'
import * as THREE from 'three'
import { rpc, type Rules } from '../backend'
import type { Avatar } from '../content/avatar'
import { B, BOXES, boxesOf, connectMask, defOf, dyedAs, FLUID, isLava, isWater, POTTED, SOLID } from '../content/blocks'
import { flagCost, flagId, flagWools, type Flag } from '../content/flags'
import { emojify } from '../content/emoji'
import { RESTING } from '../content/emotes'
import { MOB } from '../content/mobs'
import { biomes } from '../engine/gen/biomes'
import { shapeAt, fluidAt, isFluid, overlaps, type Hit } from '../engine/physics'
import { PRESETS, Renderer, type Quality } from '../engine/render/renderer'
import { dressMenus, iconSheet } from '../engine/render/studio'
import { realPack, type Pack } from '../engine/render/pack'
import { Streamer } from '../engine/stream'
import EngineWorker from '../engine/worker?worker'
import { BatchBuilder, forBatch, inYard, keyPos, posKey, type Batch, type WorldDef } from '../engine/world'
import { Carried } from '../motion/carry'
import { clamp, yawOf } from '../motion/math'
import { Motion } from '../motion/motion'
import { isBits, mainOf, readFine, readTag, tagsIn } from '../engine/fine'
import type { Meta, Person, Waypoint } from '../net/codec'
import { F, hourOf, RANK, Session, spawnOf } from '../net/session'
import { LEAF, usable } from '../net/use'
import { smelt } from '../sim/furnace'
import { paceOf, tanksAt, toil } from '../works/shop'
import { BURNS } from '../works/power'
import { sound } from './audio'
import { Cast, type Target } from './cast'
import { oldMap, runCommand } from './commands'
import { Editor } from './editor/editor'
import { History, type Also } from './editor/ops'
import { Freight } from './freight'
import { fineSprites, DropsView, outlineFor, Particles, Signs } from './fx'
import { Flags } from './flags'
import { Hand } from './hand'
import { ed, hud, resetHud, toast, type Screen } from './hud.svelte'
import { ARMOR0, BOX, Inventory, OFF, type BoxKind } from './inventory'
import { isCarved, isFlag, itemForState, itemInfo, lightOf, stateForItem } from './items'
import { EFFECTS } from './survive'
import { WorldMap, type Mark } from './map'
import { breakCells, hitsBody, placeCells, repaint, type Cell } from './placing'
import { Bilge } from './bilge'
import { ArmsView } from './arms'
import { NukeView } from './nukeview'
import { isNuke, NUKE_COST, nukeId, type Nuke } from '../weapons/nuke'
import { isShell } from '../weapons/design'
import { Shooting } from './guns'
import { Gadgets } from './gadgets'
import { Screens } from './screens'
import { Grapple } from './grapple'
import { Hearing } from './hearing'
import { Trails } from './trails'
import { Pilot } from './pilot'
import { Workshop } from './workshop'
import { Player, type Input } from './player'
import { keyName, type Action, type Settings } from './settings'
import { Survive } from './survive'
import { Tiny } from './tiny'
import { censor } from './words'

/** Steps taken, one after the other, when a computer cannot keep up. */
let tops: Float32Array | null = null
/** How much of its cell each block fills from below, for those that keep rain out; 0 for the rest. */
const shelter = () => (tops ??= Float32Array.from(SOLID, (v, s) => (v || FLUID[s] ? Math.max(...boxesOf(s).map((b) => b[4])) / 16 : 0)))
const SHARP = [1, 0.88, 0.76, 0.68, 0.6, 0.54], REACH = [1, 0.84, 0.7, 0.58, 0.5]
/** Eases the picture in two ways: `p` is about pixels, for a slow graphics card, `d` about how much there is to draw. */
const eased = (q: Quality, [p, d]: [number, number]): Quality => ({
  ...q, scale: q.scale * SHARP[p], viewDistance: d ? Math.max(Math.min(80, q.viewDistance), Math.round(q.viewDistance * REACH[d])) : q.viewDistance,
  shafts: q.shafts && p < 2, ssao: q.ssao && p < 3, bloom: q.bloom && p < 5, aa: p > 4 ? 'off' : p > 1 && q.aa === 'msaa' ? 'fxaa' : q.aa, shadows: d > 3 ? 0 : d > 1 && q.shadows > 1 ? 1 : q.shadows,
})
interface OpenBox { x: number; y: number; z: number; kind: BoxKind; m: Meta; dirty: boolean; sent: number }

/** Windows that hide the world almost entirely. */
const COVERS = new Set(['loom', 'weapons', 'bombs', 'map'])
export class Game {
  r: Renderer
  session: Session
  inv = new Inventory()
  history = new History()
  editor: Editor
  p: Player
  stream: Streamer
  parts: Particles
  cast: Cast
  survive: Survive
  map: WorldMap
  /** Vehicles, doors, elevators and whatever else moves. */
  motion: Motion
  mode: 'creative' | 'survival' = 'creative'
  keys = new Set<string>()
  view = 0 // 0 first person, 1 over the shoulder, 2 front
  time = 0
  shake = 0
  /** How much closer the view is brought, by a gun's sight or from a gunner's seat. */
  get zoom() { return this.pilot.through ? this.pilot.close : this.pilot.peers ? 3 : this.view || this.pilot.outside ? 1 : this.guns.zoom }
  guns = new Shooting(this)
  private worker = new EngineWorker()
  private signs: Signs
  private flags: Flags
  private dropsView: DropsView
  private freight: Freight
  hand: Hand
  private raf = 0
  private last = 0
  private frames: number[] = []
  private ready = false
  private dead = false
  private settling = false
  /** Whether there is anything to see yet. Drawing behind the loading screen would only hold up the land. */
  private shown = false
  private mouse = [false, false]
  /** Mouse buttons that are held down: left, right. */
  get buttons(): readonly boolean[] { return this.mouse }
  /** The seat one is in, and what is steered from there. */
  pilot = new Pilot(this)
  grapple = new Grapple(this)
  hearing = new Hearing(this)
  gadgets!: Gadgets
  /** Screens that show maps, radars and cameras. */
  screens!: Screens
  arms!: ArmsView
  nuke!: NukeView
  trails: Trails
  bilge!: Bilge
  workshop!: Workshop
  mouseDown(i: number) { return this.mouse[i] }
  private repeat = [0, 0]
  private lastSpace = 0
  private lastW = 0
  private signsT = 0
  /** Survival players may fly after /fly, until they turn it off again. */
  winged = false
  /** Whoever loses their wings in mid-air is spared the fall. */
  private gently = false
  private crouchOn = false
  tiny = new Tiny(this)
  private sprintOn = false
  hit: Hit | null = null
  private target: Target | null = null
  private outline: THREE.LineSegments | null = null
  private outlineKey = ''
  private box: OpenBox | null = null
  private bench: [number, number, number] | null = null
  ways: Waypoint[] = []
  private active = 0
  private pulseT = 0
  private slow = 0
  private uiT = 0
  private keepT = 0
  private mine = false // my own record changed
  private rowT = 0
  private mapT = 0
  private inputAt = performance.now()
  private began = 0
  private chatId = 0
  private wantLock = 0
  private off: (() => void)[] = []

  constructor(public canvas: HTMLCanvasElement, public gid: string, public me: { id: string; username: string; admin: boolean; coins: number }, private avatar: Avatar, public settings: Settings, private onLeave: (why?: string) => void) {
    this.r = new Renderer(canvas)
    this.r.scene.add(this.r.camera)
    this.session = new Session({ id: me.id, name: me.username, avatar, admin: me.admin }, gid, {
      edited: (b, by, before) => this.edited(b, by, before),
      meta: () => { this.signsT = 0.01 },
      fine: (keys) => { this.outlineKey = ''; if (this.signs.small || this.flags.small || keys.some((k) => this.session.meta.get(k)?.bits?.includes('~'))) this.signsT = 0.01; this.tiny.stale(); this.tiny.heard(keys); this.stream?.sculpt(keys.map((k) => [...keyPos(k), this.session.meta.get(k)?.bits ?? null])) },
      players: () => { this.cast.sync(); this.roster() },
      chat: (m) => this.chatLine(m),
      env: () => this.refreshRole(),
      state: (s, d) => { this.pilot?.moved(s); if (s === 'ended') { hud.ended = d ?? 'The game ended'; hud.status = ''; this.unlock() } else hud.status = s === 'moving' ? 'Switching host. You can keep playing.' : '' },
      act: (m) => this.act(m),
      saved: (ok, msg) => { hud.saved = ok ? 'saved' : 'failed'; if (!ok) toast(`Could not save: ${msg}`); else if (this.ready) void this.autoThumb() },
      ahead: (def) => this.stream.warm(def, () => {
        try { const a = JSON.parse(localStorage.getItem('bb-at-' + gid) ?? '[]'); if (a.length === 2) return a } catch { /* unreadable */ }
        const h = this.home(); return [h[0], h[2]]
      }),
      world: (def, kept) => this.arrive(def, kept),
      yard: () => this.yard(),
      tick: (dt) => { if (document.hidden) this.motion?.update(dt) },
    }, guest)
    const w = this.session.world
    w.fineAt = (x, y, z) => readFine(this.session.meta.get(posKey(x, y, z))?.bits)
    this.p = new Player(w)
    this.stream = new Streamer(w, this.worker, this.r)
    this.stream.fine = () => { const l: [number, string][] = []; for (const [k, m] of this.session.meta) if (m.bits) l.push([k, m.bits]); return l }
    this.map = new WorldMap(w, this.stream, `${gid}|${me.id}`)
    this.signs = new Signs(this.r); this.flags = new Flags(this.r); this.parts = new Particles(this.r)
    this.dropsView = new DropsView(this.r, this.r.itemMaterial(), this.r.modelMaterial()); this.freight = new Freight(this, this.r)
    this.hand = new Hand(this.r, avatar)
    this.motion = new Motion(this.session, { bodies: this.r.bodies, light: (x, y, z) => this.landLight(x, y, z), eye: () => ({ ...this.r.camera.position, far: this.r.q.viewDistance }) })
    this.p.rigs = this.session.rigs; this.p.dry = (x, y, z) => this.session.works.dry(x, y, z); this.p.onRam = (v) => this.survive.landed(3 + (v - 6) * 0.6); this.session.loose.carried = new Carried(w, this.session.rigs)
    sound.where = this.parts.where = this.session.rigs.real
    this.arms = new ArmsView(this); this.nuke = new NukeView(this); this.gadgets = new Gadgets(this, this.r); this.screens = new Screens(this, this.r); this.bilge = new Bilge(this, this.r); this.workshop = new Workshop(this); this.trails = new Trails(this)
    this.cast = new Cast(this); this.survive = new Survive(this)
    this.editor = new Editor(this)
    this.session.lightAt = (x, y, z) => this.stream.lightAt(x, y, z)
    this.session.biomeAt = (x, z) => this.stream.biomeAt(x, z)
    this.session.spawnsAt = (x, z) => this.stream.spawnsAt(x, z)
    this.stream.onColumn = (x, z, s) => { this.session.sim?.column(x, z, s); this.map.column(x, z); if (this.session.meta.size && !this.signsT) this.signsT = 0.3 }
    this.stream.onDrop = (x, z) => this.session.sim?.dropped(x, z)
    this.stream.onDone = (n) => this.cast.shown(n)
    this.inv.changed = () => this.invChanged()
    this.r.roofAt = (x, z) => { const w = this.session.world; if (!w.has(x, z)) return -1; const y = w.top(x, z, shelter()); return y + shelter()[w.get(x, y, z)] }
    this.inv.boxed = () => { if (this.box) { this.box.m.items = this.inv.boxItems(); this.box.dirty = true } }
    this.inv.crafted = () => sound.ui('pop')
    const on = this.p.on
    on.land = (m) => { if (this.gently) this.gently = false; else this.survive.landed(m) }; on.step = () => this.p.ride ? this.hoof(this.p.ride.x, this.p.ride.y, this.p.ride.z, 0.8) : this.footstep(this.p.body.x, this.p.body.y, this.p.body.z, this.p.size)
    on.splash = (v) => { const b = this.p.body; sound.fx('splash', undefined, Math.min(1, v / 14)); this.parts.emit(b.x, b.y + 0.6, b.z, [200, 226, 250], 20, 0.4, Math.min(6, v * 0.5), 0.1, 1, 3, 'drop') }
    on.bounce = () => { const b = this.p.body; sound.fx('boing', undefined, 0.7); this.parts.emit(b.x, b.y + 0.1, b.z, [150, 220, 120], 8, 0.4, 2, 0.08) }
    on.stroke = () => sound.fx('swim', undefined, 0.5); on.jumped = () => this.survive.exhaust(this.p.sprint ? 0.15 : 0.04)
    this.applySettings(settings, true)
    this.listen()
  }

  /** Where newcomers and those without a bed appear. */
  home(): [number, number, number, number] {
    const g = this.session.game
    if (g.rules.spawn || this.session.def.type !== 'standard') return spawnOf(g)
    // Finding a good place takes a while, and it is always the same one.
    const key = `bb-spawn|${VERSION}|${JSON.stringify(this.session.def)}`, old = localStorage.getItem(key)?.split(',').map(Number)
    if (old?.length === 3 && old.every(Number.isFinite)) return [old[0], old[1], old[2], 0]
    const s = this.stream.generator()!.spawn(); try { localStorage.setItem(key, s.join()) } catch { /* no room */ }
    return [...s, 0]
  }
  /** The saved changes are in; the land can be made. */
  private arrive(def: WorldDef, kept: string) {
    this.stream.start(def, kept); this.yard(); this.p.fit() // the size of a player depends on the world's scale
    this.r.u.uCloudH.value = def.type === 'standard' ? 236 : 150 * def.scale
    const was = def.type === 'standard' ? this.session.people[this.me.id]?.pos : undefined, [x, y, z, yaw] = was ?? this.home()
    this.p.put(x, y, z); this.p.yaw = yaw ?? 0
    this.settling = true; this.r.haze = 28
  }

  /** Keeps the places ready where the blocks of moving things lie. */
  private yard() { const l = new Set<number>(); for (const r of this.session.rigs) this.session.rigs.cols(r, l); this.stream?.yard(l) }

  async start() {
    this.r.warm(); if (!hud.icons || (hud.icons.pack && !this.packSize)) this.drawIcons(null)
    hud.loading = 'Opening the room…'; hud.progress = 0.02
    await this.session.start()
    if (this.dead) return
    hud.loading = this.session.def.type === 'standard' ? 'Growing the land…' : 'Building the world…'
    const rec = this.session.people[this.me.id], R = this.rules, S = this.session.world.scale
    this.mode = rec?.mode ?? (R.mode === 'survival' ? 'survival' : 'creative')
    if (rec?.pos && (this.mode === 'survival' || this.session.def.type === 'standard') && this.session.world.inside(Math.floor(rec.pos[0]), 1, Math.floor(rec.pos[2]))) { this.p.put(rec.pos[0], rec.pos[1], rec.pos[2]); this.p.yaw = rec.pos[3] || 0 }
    this.ways = rec?.ways ?? (this.rank >= 3 ? R.waypoints ?? [] : []).map((w, i) => ({ id: i + 1, name: w.name, x: w.pos[0], y: w.pos[1], z: w.pos[2], color: '#f5c04f' }))
    this.map.load(rec?.seen); void this.map.recall()
    this.loadInv(rec)
    this.survive.load(rec)
    if (rec?.size && this.mode === 'creative') this.tiny.restore(rec.size)
    this.ready = true; this.inv.changed(); this.refreshRole(); this.showMode()
    this.session.pose = { ...this.session.pose, x: this.p.body.x, y: this.p.body.y, z: this.p.body.z }
    this.last = this.began = performance.now(); this.raf = requestAnimationFrame(this.frame)
    const t0 = performance.now()
    while (!this.dead && performance.now() - t0 < 45000) {
      const here = this.p.landed()
      hud.progress = here ? Math.max(0.1, this.stream.ready) : 0.06
      // The nearest land is enough to begin with. Mist hides the rest until it is there too.
      if (here && !this.settling && (this.stream.reach >= 30 || this.stream.ready > 0.92 || (performance.now() - t0 > 6000 && this.stream.ready > 0.35))) break
      await new Promise((r) => setTimeout(r, 25))
    }
    if (this.dead) return
    this.shown = true; await new Promise((r) => requestAnimationFrame(r)); await this.r.settled()
    hud.loading = ''; hud.screen = 'none'; void S
    void this.pulse()
  }
  private loadInv(rec?: Person) {
    const old = localStorage.getItem(`bb-inv-${this.me.id}-${this.gid}`), kit = this.rules.hotbar
    if (rec?.inv) { this.inv.load(rec.inv); this.inv.load(rec.armor, ARMOR0, OFF); this.inv.load([rec.off ?? null], OFF, OFF + 1) }
    else if (old && this.mode !== 'survival') { try { this.inv.load(JSON.parse(old)) } catch { /* unreadable, start fresh */ } }
    else (kit ?? []).slice(0, 9).forEach((id, i) => { const t = itemInfo(id); if (t && !(t.only && t.only !== this.session.world.scale)) this.inv.slots[i] = { id, n: t.max } })
  }

  // ------------------------------------------------------------ short names used all over
  get body() { return this.p.body }
  get yaw() { return this.p.yaw } set yaw(v: number) { this.p.yaw = v }
  get pitch() { return this.p.pitch } set pitch(v: number) { this.p.pitch = v }
  get flying() { return this.p.flying } set flying(v: boolean) { this.p.flying = v }
  get editing() { return ed.on }
  get rank() { return this.me.admin ? 3 : RANK[this.session.role] }
  get rules(): Rules { return this.session.game?.rules ?? {} }
  get scale() { return this.session.world.scale }
  hour() { return hourOf(this.session.env) }
  forward() { return this.p.forward() }
  info(text: string) { this.chatLine({ from: '', text, kind: 'info' }) }
  /** Something small about what is carried has changed, such as the rounds in a gun. */
  touched() { this.mine = true }
  swing() { if (!this.hand.swinging) { this.hand.swing(); this.session.send({ t: 'swing' }) } }
  /** Changes world settings for good. */
  async setRules(r: Rules) { await rpc('bb_update_game', { p_game: this.gid, p: { rules: r } }); this.session.send({ t: 'refresh' }) }
  setMode(m: 'creative' | 'survival', tell = true) {
    if (this.scale === 2 && m === 'survival') return toast('Survival needs a world with one-metre blocks')
    this.mode = m; this.winged = false
    if (m === 'survival') { this.gently = this.p.flying && !this.p.body.ground; this.p.flying = false } else if (hud.screen === 'dead') this.survive.respawn()
    this.showMode(); this.survive.show(); this.keep(true)
    if (tell) toast(m === 'survival' ? 'You are now in survival' : 'You are now in creative')
  }
  private showMode() { hud.mode = this.mode; hud.hunger = this.rules.hunger !== false && (this.rules.diff ?? 2) > 0; hud.combat = this.rules.combat !== 'classic'; hud.map = this.rules.map !== false }

  // ------------------------------------------------------------ settings
  private base: Quality = { ...PRESETS.medium }
  private ease: [number, number] = [0, 0]
  /** How long our own code takes for a frame, in milliseconds. */
  private work = 0
  applySettings(s: Settings, first = false) {
    this.settings = s
    this.base = s.preset === 'custom' ? { ...s.quality } : { ...PRESETS[s.preset], brightness: s.quality.brightness, saturation: s.quality.saturation }
    if (first) {
      const was = s.dynamic ? (localStorage.getItem('bb-ease-' + s.preset) ?? '').split(',').map(Number) : []
      this.ease = [Math.min(SHARP.length - 1, was[0] || 0), Math.min(REACH.length - 1, was[1] || 0)]
      const g = this.r.gl.getContext(), x = g.getExtension('WEBGL_debug_renderer_info')
      this.gpu = String(x ? g.getParameter(x.UNMASKED_RENDERER_WEBGL) : '')
    }
    if (!s.dynamic) this.ease = [0, 0]
    this.setQuality(); this.r.greenSides(!!s.grassSides); this.usePack(s)
    sound.volumes(s); this.outlineKey = ''
  }
  /** Pixels a block of the realistic pack while that is chosen, or 0. */
  private packSize = 0
  private usePack(s: Settings) {
    const want = s.pack === 'real' ? (s.preset === 'low' ? 64 : 128) : 0
    if (want === this.packSize) return
    const was = this.packSize; this.packSize = want
    if (!want) { hud.packing = 0; void this.wearPack(null); if (was) this.drawIcons(null); return }
    hud.packing = 0.01
    realPack(want, this.r.packs, (k) => { if (this.packSize === want) hud.packing = Math.max(0.01, Math.min(0.99, k)) })
      .then(async (p) => { if (this.dead || this.packSize !== want || !(await this.wearPack(p))) return; hud.packing = 0; this.drawIcons(p) })
      .catch(() => { if (this.packSize === want) { hud.packing = 0; this.packSize = 0; toast('The realistic texture pack could not be loaded') } })
  }
  private async wearPack(p: Pack | null) { if (!(await this.r.setPack(p)) || this.dead) return false; fineSprites(p); this.dropsView?.redo(); this.freight?.redo(); this.hand?.redo(); this.cast?.redo(); this.survive?.redo(); void dressMenus(p); return true }
  private drawIcons(p: Pack | null) {
    void iconSheet(p).then((s) => {
      if (this.packSize !== (p?.full ?? 0) && !this.dead) { URL.revokeObjectURL(s.url); return }
      const old = hud.icons; hud.icons = { ...s, pack: p?.full ?? 0 }; document.documentElement.style.setProperty('--icons', `url(${s.url})`); if (old) setTimeout(() => URL.revokeObjectURL(old.url), 2000)
    })
  }
  gpu = ''
  private setQuality() { this.r.setQuality(eased(this.base, this.ease)); this.frames = [] }

  // ------------------------------------------------------------ input
  private listen() {
    const on = <K extends keyof WindowEventMap>(t: EventTarget, e: K, f: (e: WindowEventMap[K]) => void, o?: AddEventListenerOptions) => { t.addEventListener(e, f as EventListener, o); this.off.push(() => t.removeEventListener(e, f as EventListener, o)) }
    // Names and speech bubbles are pictures, so a new interface style means drawing them again once its font is there.
    const look = new MutationObserver(() => { const f = getComputedStyle(document.documentElement).getPropertyValue('--font').trim(); void document.fonts.load(`600 40px ${f}`).finally(() => { if (this.dead) return; this.cast?.restyle(); this.signs.redo(this.session.meta, this.session.world) }) })
    look.observe(document.documentElement, { attributes: true, attributeFilter: ['data-style'] }); this.off.push(() => look.disconnect())
    on(window, 'keydown', (e) => this.key(e))
    on(window, 'keyup', (e) => { this.keys.delete(e.code); if (e.code === this.settings.keys.crouch && !this.settings.toggleCrouch) this.crouchOn = false; if (e.code === this.settings.keys.roster) hud.roster = false })
    on(window, 'blur', () => { this.keys.clear(); this.mouse = [false, false]; hud.roster = false; if (seat) sound.mute(true) })
    if (seat) { sound.mute(!document.hasFocus()); on(window, 'focus', () => sound.mute(false)); on(window, 'message' as any, (e: any) => { if (e.origin === location.origin && e.data?.bb === 'leave') void this.leave() }) }
    on(this.canvas, 'mousedown', (e) => { sound.wake(); this.inputAt = performance.now(); if (ed.on) { this.editor.down(e); return } if (hud.screen !== 'none') return; if (!hud.locked) { this.lock(); return } this.press(e.button) })
    on(window, 'mouseup', (e) => { if (ed.on) this.editor.up(e); if (e.button !== 1) this.mouse[e.button ? 1 : 0] = false })
    on(window, 'mousemove', (e) => {
      if (ed.on) { this.editor.move(e); if (!this.editor.looking) return } else if (!hud.locked) return
      this.inputAt = performance.now()
      // Some browsers report a wild jump right after locking.
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return
      const k = 0.0021 * this.settings.sensitivity * (this.survive.using?.kind === 'spy' ? 0.2 : 1 / this.zoom ** 0.85)
      this.p.yaw -= e.movementX * k; this.p.pitch = Math.max(-1.55, Math.min(1.55, this.p.pitch - e.movementY * k * (this.settings.invert ? -1 : 1)))
    })
    on(this.canvas, 'wheel', (e) => { e.preventDefault(); if (ed.on) return this.editor.wheel(e); if (hud.screen === 'none' && e.altKey) return this.tiny.step(-Math.sign(e.deltaY)); if (hud.screen === 'none' && this.pilot.wheel(Math.sign(e.deltaY))) return; if (hud.screen === 'none') this.select((this.inv.selected + Math.sign(e.deltaY) + 9) % 9) }, { passive: false })
    on(this.canvas, 'contextmenu', (e) => e.preventDefault())
    on(document, 'pointerlockchange' as any, () => {
      hud.locked = document.pointerLockElement === this.canvas
      if (hud.locked) this.wantLock = 0
      else { this.mouse = [false, false]; if (hud.screen === 'none' && !ed.on && !hud.loading && !hud.ended) this.open('pause') }
    })
    on(document, 'pointerlockerror' as any, () => this.relock())
    on(document, 'visibilitychange' as any, () => this.session.visibility())
    on(window, 'pagehide' as any, () => { if (this.ready) this.keep(true); void this.map.store(); this.session.closing() })
    on(window, 'beforeunload', (e) => { if (this.session.unsaved && this.history.past.length) { void this.session.save().catch(() => {}); e.preventDefault() } })
  }
  /** Browsers refuse the mouse for about a second after Escape, so keep asking for a little while. */
  lock() { if (hud.locked) return; if (!this.wantLock) this.wantLock = performance.now(); try { const p = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined; p?.catch?.(() => this.relock()) } catch { this.relock() } }
  private relockT = 0
  private relock() { if (!this.wantLock || performance.now() - this.wantLock > 2500) { this.wantLock = 0; return } clearTimeout(this.relockT); this.relockT = window.setTimeout(() => { if (!this.dead && this.wantLock && hud.screen === 'none' && !ed.on) this.lock() }, 220) }
  unlock() { this.wantLock = 0; if (document.pointerLockElement) document.exitPointerLock() }
  /** Opens the handbook, at a page if one is given and else where it was closed. */
  read(page?: string) { if (page) hud.page = page; this.open('handbook') }
  open(s: Screen) {
    this.keys.clear(); this.mouse = [false, false]
    if (hud.screen === 'inventory' && s !== 'inventory') this.closeInv()
    if (hud.screen === 'trade' && s !== 'trade') this.session.send({ t: 'bye' })
    if (hud.screen === 'map' && s !== 'map') void this.map.store()
    if (s === 'inventory' && hud.screen !== 'inventory' && !this.box && !this.bench) this.inv.open({ grid: 2 })
    hud.screen = s
    if (s !== 'none') this.unlock()
    if (s === 'inventory' || s === 'pause' || s === 'map' || s === 'handbook') sound.ui('open')
  }
  /** Back to the game. */
  resume() {
    if (hud.screen === 'dead' && this.survive.dead) return
    if (hud.screen === 'inventory') this.closeInv()
    if (hud.screen === 'trade') this.session.send({ t: 'bye' })
    if (hud.screen !== 'chat' && hud.screen !== 'none') sound.ui('close')
    hud.screen = 'none'; hud.sign = null
    if (!ed.on) this.lock()
  }
  closeInv() {
    const b = this.box, items = b && this.inv.boxItems()
    this.box = null; this.bench = null; hud.bench = ''
    if (b) this.session.send({ t: 'shut', x: b.x, y: b.y, z: b.z, items, fire: b.m.fire, heat: b.m.heat, cook: b.m.cook })
    for (const s of this.inv.close()) this.throwItem(s.id, s.n, s.w)
  }
  private openBox(m: any) {
    if (hud.screen === 'inventory') this.closeInv(); else if (hud.screen !== 'none') { this.session.send({ t: 'shut', x: m.x, y: m.y, z: m.z, items: m.items, fire: m.fire, heat: m.heat, cook: m.cook }); return }
    this.box = { x: m.x, y: m.y, z: m.z, kind: m.kind, m: { items: m.items, fire: m.fire, heat: m.heat, cook: m.cook }, dirty: false, sent: 0 }
    hud.bench = m.kind; hud.owner = m.who ?? ''; hud.mill = m.key ?? ''; this.inv.open({ box: m.kind, items: m.items, key: m.key }); this.cookShow(); this.open('inventory')
  }
  /** Which container's window is open. */
  get boxKey() { const b = this.box; return b ? posKey(b.x, b.y, b.z) : 0 }
  openTable(x: number, y: number, z: number) { this.bench = [x, y, z]; hud.bench = 'table'; this.inv.open({ grid: 3 }); this.open('inventory') }
  private cookShow() { const b = this.box!, m = b.m; if (b.kind === 'mill') { hud.cook = { fire: this.session.works.power.share(posKey(b.x, b.y, b.z)), heat: 1, at: m.heat ? (m.cook ?? 0) / m.heat : 0 }; return } hud.cook = { fire: m.fire ?? 0, heat: m.heat ?? 0, at: (m.cook ?? 0) / 10 } }
  /** Whoever has a furnace open runs it. */
  private boxTick(dt: number) {
    const b = this.box, cell = b ? [b.x, b.y, b.z] : this.bench, at = cell && this.session.rigs.real(cell[0], cell[1], cell[2])
    if (!at) return
    const q = this.p.body
    if (Math.hypot(at[0] + 0.5 - q.x, at[1] - q.y, at[2] + 0.5 - q.z) > 8) return this.resume()
    if (!b) return
    if (b.kind === 'furnace') {
      if (smelt(b.m, dt)) { b.m.items!.forEach((s, i) => { this.inv.slots[BOX + i] = s ? { id: s[0], n: s[1], ...(s[2] ? { w: s[2] } : {}) } : null }); this.inv.changed(); b.dirty = true }
      this.cookShow()
    }
    if (b.kind === 'mill') {
      const k = posKey(b.x, b.y, b.z), W = this.session.works, v = W.val(k); b.m.items = this.inv.boxItems()
      if (toil(hud.mill, b.m, dt, v !== undefined && Math.abs(v) < 0.5 ? 0 : paceOf(W, this.session, k, hud.mill), hud.mill === 'refinery' ? tanksAt(W, this.session, k, -1, (what, n) => this.session.send({ t: 'tank', k, what, n })) : undefined)) { b.m.items!.forEach((s, i) => { this.inv.slots[BOX + i] = s ? { id: s[0], n: s[1], ...(s[2] ? { w: s[2] } : {}) } : null }); this.inv.changed(); b.dirty = true }
      this.cookShow()
    }
    const now = performance.now()
    if (b.dirty && now - b.sent > 350) { b.dirty = false; b.sent = now; this.session.send({ t: 'box', x: b.x, y: b.y, z: b.z, items: this.inv.boxItems(), fire: b.m.fire, heat: b.m.heat, cook: b.m.cook }) }
  }
  private bound(c: string): Action | undefined { return (Object.entries(this.settings.keys) as [Action, string][]).find(([, k]) => k === c)?.[0] }

  private key(e: KeyboardEvent) {
    if (hud.loading || hud.ended) return
    const typing = (e.target as HTMLElement)?.closest?.('input,textarea,select,[contenteditable]'), a = this.bound(e.code)
    this.inputAt = performance.now()
    if (e.code === 'Escape') {
      if (hud.screen === 'dead') return
      if (hud.screen === 'options' || hud.screen === 'game') { hud.screen = 'pause'; return }
      if (hud.screen !== 'none') { e.preventDefault(); this.resume(); return }
      if (this.survive.asleep) { this.survive.wake(); return }
      if (ed.on && this.editor.escape()) return
      if (ed.on) this.editor.toggle()
      return
    }
    if (typing || hud.screen === 'dead') return
    if (a === 'roster') { e.preventDefault(); if (hud.screen === 'none') hud.roster = true; return }
    if ((hud.screen === 'inventory' && a === 'inventory') || (hud.screen === 'emotes' && a === 'emotes') || (hud.screen === 'players' && a === 'players') || (hud.screen === 'map' && a === 'map') || (hud.screen === 'handbook' && a === 'handbook')) { e.preventDefault(); this.resume(); return }
    if (hud.screen !== 'none') return
    if (this.survive.asleep) { e.preventDefault(); if (['jump', 'crouch', 'forward', 'back', 'left', 'right'].includes(a ?? '')) this.survive.wake(); if (a !== 'chat' && a !== 'command') return }
    if ((e.ctrlKey || e.metaKey) && ['KeyZ', 'KeyY'].includes(e.code)) { e.preventDefault(); if (e.code === 'KeyY' || e.shiftKey) this.redo(); else this.undo(); return }
    if (a === 'editor') { e.preventDefault(); if (!e.repeat) this.toggleEditor(); return }
    if (ed.on && this.editor.key(e)) { e.preventDefault(); return }
    if (e.ctrlKey && a === 'drop') { e.preventDefault(); this.dropHeld(true); return }
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (a || e.code === 'Space' || /^F[1-3]$/.test(e.code)) e.preventDefault()
    if (!ed.on && !hud.locked && !e.repeat) this.lock()
    if (e.repeat) return
    if (this.workshop.plans.key(e.code, a)) return
    this.keys.add(e.code)
    if (this.pilot.through && (a === 'swap' || (!this.pilot.at && ['jump', 'crouch', 'camera'].includes(a ?? '')))) return this.pilot.peer(0)
    if (this.pilot.at) { // keys belong to the seat, except those that have nothing to do with moving
      if (a === 'swap') return this.pilot.leave()
      if ((a === 'jump' || a === 'crouch') && !this.pilot.rig) return this.pilot.leave()
      if (/^Digit[1-9]$/.test(e.code) || ['jump', 'crouch', 'forward', 'back', 'left', 'right', 'sprint'].includes(a ?? '')) return
      if (a === 'camera' && this.pilot.cycle()) return
    }
    if (!ed.on && /^Digit[1-9]$/.test(e.code)) return this.select(+e.code[5] - 1)
    const now = performance.now(), P = this.p
    switch (a) {
      case 'jump':
        if (ed.on) break
        if ((this.mode === 'creative' || this.winged) && now - this.lastSpace < 280) { this.toggleFly(); this.lastSpace = 0 } else this.lastSpace = now
        if (!P.body.ground && !P.flying && !P.wet && !P.climb && P.body.vy < 1 && this.inv.held?.id === 'glider') { P.chute = false; P.glide = !P.glide; if (P.glide) sound.fx('glide') } else if (!this.grapple.on) this.grapple.chute()
        break
      case 'forward': if (now - this.lastW < 260) this.sprintOn = true; this.lastW = now; break
      case 'sprint': this.sprintOn = this.settings.toggleSprint ? !this.sprintOn : true; break
      case 'crouch': if (P.ride) { this.session.send({ t: 'off' }); break } this.crouchOn = this.settings.toggleCrouch ? !this.crouchOn : true; break
      case 'inventory': if (!ed.on) this.open('inventory'); else ed.library = !ed.library; break
      case 'chat': hud.draft = ''; this.open('chat'); break
      case 'command': hud.draft = '/'; this.open('chat'); break
      case 'drop': if (!ed.on) this.dropHeld(false); break
      case 'swap': if (!ed.on) { this.inv.swapOff(); sound.ui('click') } break
      case 'emotes': if (!ed.on) this.open('emotes'); break
      case 'players': this.open('players'); break
      case 'map': if (this.rules.map === false) toast('The map is turned off in this world'); else this.open('map'); break
      case 'minimap': if (this.rules.map === false) toast('The map is turned off in this world'); else hud.toast = '', this.onMinimap(); break
      case 'camera': this.view = (this.view + 1) % 3; break
      case 'hud': hud.hidden = !hud.hidden; break
      case 'shot': this.screenshot(); break
      case 'feedback': this.open('feedback'); break
      case 'smaller': case 'larger': if (!ed.on) this.tiny.step(a === 'larger' ? 1 : -1); break
      case 'merge': if (!ed.on) this.tiny.toggleMerge(); break
      case 'handbook': this.read(); break
      case 'auto': this.pilot.auto(); break
      case 'reload': if (ed.on) break; if (hud.slung && this.pilot.busy) { this.nukeAt(hud.slung.k); break } this.guns.reload(); break
      case 'overlay': hud.overlay = !hud.overlay; if (!hud.overlay) hud.view = null; sound.ui('click'); break
      case 'debug': hud.debug = hud.debug.length ? [] : ['…']; break
    }
    if (e.code === 'Enter' && !ed.on) { hud.draft = ''; this.open('chat') }
  }
  /** Set by the page, which owns the settings. */
  onMinimap: () => void = () => {}
  toggleEditor() {
    if (!ed.on && this.mode === 'survival' && this.rank < 2) return toast('The editor is for creative mode')
    this.editor.toggle()
  }
  private dropHeld(all: boolean) { const s = this.inv.take(this.inv.selected, all); if (s) { this.throwItem(s.id, s.n, s.w); this.swing() } }
  select(i: number) { if (i === this.inv.selected) return; this.inv.selected = i; this.survive.stopDig(); if (this.survive.using?.kind !== 'guard') this.survive.using = null; this.invChanged(); hud.heldAt = Date.now(); this.survive.miss() }
  private invChanged() {
    const v = this.inv, id = v.held?.id ?? ''
    hud.slots = [...v.slots]; hud.cursor = v.cursor; hud.selected = v.selected; hud.heldName = itemInfo(id)?.name ?? ''
    if (id !== 'tool:link') this.workshop?.drop()
    if (!this.ready) return
    this.mine = true
    this.session.setHeld(id); this.session.setGear([0, 1, 2, 3, 4].map((i) => v.slots[ARMOR0 + i]?.id ?? ''))
    this.survive.show()
  }
  private refreshRole() { hud.role = this.session.role; hud.canBuild = this.session.can; this.showMode(); if (!this.session.can && ed.on) this.editor.toggle(); this.roster() }
  /** /fly: works in both modes. In survival it lends wings until it is used again. */
  flyCommand(on?: boolean, given = false) {
    if (this.mode === 'creative') { if (on === undefined || on !== this.p.flying) this.toggleFly(); return this.p.flying ? 'You are flying' : 'You stopped flying' }
    if (this.rank < 1 && !given && (on ?? !this.winged)) throw new Error('Visitors cannot fly in survival')
    this.winged = on ?? !this.winged
    this.p.flying = this.winged; this.gently = !this.winged && !this.p.body.ground; if (this.winged) this.p.body.vy = this.p.S
    return this.winged ? 'You can fly now. Double-tap jump to start and stop, or use /fly again to end it' : 'You can no longer fly'
  }
  toggleFly() {
    if (this.mode === 'survival' && !this.winged) return
    if (this.rules.fly === false && this.rank < 1) return toast('Flying is turned off here')
    this.p.flying = !this.p.flying; if (this.p.flying) this.p.body.vy = this.p.S
  }

  // ------------------------------------------------------------ what I own and know, saved with the world
  keep(force = false) {
    const now = performance.now()
    if (!this.ready || (!force && (!this.mine || now - this.keepT < 5000))) return
    this.keepT = now; this.mine = false
    try { localStorage.setItem('bb-at-' + this.gid, JSON.stringify([Math.round(this.p.body.x), Math.round(this.p.body.z)])) } catch { /* no room */ }
    const s = this.survive, b = this.p.body, r = (v: number) => Math.round(v * 100) / 100
    if (this.map.fresh) this.map.fresh = false
    this.session.saveMe({
      name: this.me.username, mode: this.mode, inv: this.inv.save(), armor: this.inv.save(ARMOR0, OFF), off: this.inv.save(OFF, OFF + 1)[0] as Person['off'],
      ...(this.tiny.goal !== 1 ? { size: this.tiny.goal } : {}), hp: r(s.hp), food: r(s.food), sat: r(s.sat), pos: s.dead ? undefined : [r(b.x), r(b.y), r(b.z), r(this.p.yaw)], spawn: s.spawn ?? undefined, ways: this.ways, seen: this.map.save(),
    })
  }

  // ------------------------------------------------------------ waypoints
  get waypoints() { return this.ways }
  /** Everything carried is in a gravestone now, and the map shows the way there. */
  private buried(x: number, y: number, z: number) {
    const old = this.ways.filter((w) => w.grave).sort((a, b) => b.grave! - a.grave!)
    this.ways = this.ways.filter((w) => !w.grave || old.indexOf(w) < 14).map((w) => (w.grave ? { ...w, name: 'Old grave', color: GRAVE[1] } : w))
    this.ways.push({ id: Math.max(0, ...this.ways.map((w) => w.id)) + 1, name: 'Latest grave', x, y, z, color: GRAVE[0], grave: Date.now() }); this.showWays()
    this.info(`Your things are in a gravestone at ${x}, ${y}, ${z}. It is marked on your map`)
  }
  /** Marks of gravestones that have been emptied go away once their place can be seen. */
  private graves() {
    const w = this.session.world, gone = this.ways.filter((q) => q.grave && Date.now() - q.grave > 4000 && w.has(q.x, q.z) && this.stream.lightAt(q.x, q.y, q.z) >= 0 && defOf(w.get(q.x, q.y, q.z)).key !== 'grave')
    if (gone.length) { this.ways = this.ways.filter((q) => !gone.includes(q)); this.showWays() }
  }
  private showWays() { hud.ways = [...this.ways]; this.mine = true; this.keep(true) }
  addWay(name: string, x: number, y: number, z: number, color = WAY[this.ways.length % WAY.length], from?: string) {
    const same = from && this.ways.find((w) => w.from === from && w.x === Math.round(x) && w.z === Math.round(z))
    if (same) return this.setWay(same.id, { name: name.slice(0, 30), color })
    if (this.ways.filter((w) => !w.grave).length >= 60) return toast('That is as many waypoints as you can have')
    this.ways.push({ id: Math.max(0, ...this.ways.map((w) => w.id)) + 1, name: name.trim().slice(0, 30) || 'Marked place', x: Math.round(x), y: Math.round(y), z: Math.round(z), color, ...(from ? { from } : {}) }); this.showWays()
  }
  setWay(id: number, o: Partial<Waypoint>) { this.ways = this.ways.map((w) => (w.id === id ? { ...w, ...o } : w)); this.showWays() }
  removeWay(id: number) { this.ways = this.ways.filter((w) => w.id !== id); this.showWays() }
  /** Sends a copy of a waypoint to some of the players here, or with `*` to all of them. */
  shareWay(w: Waypoint, to: string[]) { if (!to.length) return; this.session.send({ t: 'way', to, way: { name: w.name, x: w.x, y: w.y, z: w.z, color: w.color } }); toast(`Shared ${w.name} with ${to[0] === '*' ? 'everyone here' : to.length > 2 ? `${to.length} players` : to.join(' and ')}`) }
  /** Where a place shows on the screen, in pixels from the top left, and how many blocks away it is. Null when it is behind. */
  onScreen(x: number, y: number, z: number): [number, number, number] | null {
    const c = this.r.camera, v = this.seen.set(x, y, z), d = v.distanceTo(c.position)
    if (v.applyMatrix4(c.matrixWorldInverse).z > -0.1) return null
    v.applyMatrix4(c.projectionMatrix)
    return [((v.x + 1) / 2) * this.canvas.clientWidth, ((1 - v.y) / 2) * this.canvas.clientHeight, d]
  }
  private seen = new THREE.Vector3()
  /** May this player jump straight to places on the map? */
  get jumps() { return this.mode === 'creative' && (this.rank >= 1 || this.rules.fly !== false) }
  goTo(w: { x: number; y: number; z: number }) { if (this.jumps) this.teleport(w.x + 0.5, w.y, w.z + 0.5) }
  /** Everyone and everything worth showing on the map. */
  marks(): Mark[] {
    const newest = Math.max(0, ...this.ways.map((w) => w.grave ?? 0)), out: Mark[] = this.ways.filter((w) => !w.off).map((w) => ({ x: w.x + 0.5, z: w.z + 0.5, color: w.color, name: w.name, id: w.id, kind: w.grave ? 'grave' : 'way', ...(w.grave && w.grave < newest ? { old: true } : {}) })), s = this.survive.spawn
    if (s && this.mode === 'survival') out.push({ x: s[0] + 0.5, z: s[2] + 0.5, color: '#e0564f', name: 'Your bed', kind: 'bed' })
    if (this.rules.mapPlayers !== false) for (const p of this.session.players.values()) if (p.pid !== this.session.pid && !(p.flags & (F.hidden | F.dead))) out.push({ x: p.x, z: p.z, yaw: p.yaw, color: '#7cb8f5', name: p.name, kind: 'player' })
    out.push({ x: this.p.body.x, z: this.p.body.z, yaw: this.p.yaw, color: '#ffffff', me: true, kind: 'player' })
    return out
  }

  // ------------------------------------------------------------ building
  /** Everything a builder changes goes through here, so it is all undoable. */
  commit(b: Batch, label: string, meta: [number, Meta | null][] = [], also?: Also): boolean {
    if (!b.size && !meta.length) return false
    if (!this.session.can) { this.refused(); return false }
    const s = this.session, before = s.world.capture(b), lost: [number, Meta | null][] = []
    if (s.meta.size) forBatch(b, (x, y, z) => { const k = posKey(x, y, z), m = s.meta.get(k); if (m) lost.push([k, m]) })
    for (const [k] of meta) if (!lost.some((l) => l[0] === k)) lost.push([k, s.meta.get(k) ?? null])
    if (meta.length) s.editMeta(meta) // first, so that small blocks are known when their cell turns up
    if (b.size) s.edit(b)
    this.history.push(before, b, lost, meta, label, also); this.counts()
    return true
  }
  private refused() { toast(this.session.env.locked ? 'Building is locked right now' : 'You can look around, but not build here') }
  private counts() { ed.undo = this.history.past.length; ed.redo = this.history.future.length }
  private replay(r: { batch: Batch; meta: [number, Meta | null][]; label: string; first?: () => void; then?: () => void } | null, word: string) { if (!r) return toast(`Nothing to ${word}`); r.first?.(); this.session.editMeta(r.meta); if (r.batch.size) this.session.edit(r.batch); r.then?.(); this.counts(); sound.ui('click'); toast(`${word === 'undo' ? 'Undid' : 'Redid'}: ${r.label}`) }
  undo() { if (this.session.can && (this.mode === 'creative' || ed.on)) this.replay(this.history.undo(this.session.world), 'undo') }
  redo() { if (this.session.can && (this.mode === 'creative' || ed.on)) this.replay(this.history.redo(this.session.world), 'redo') }
  set(cells: Cell[], label: string, meta?: [number, Meta | null][]) {
    const b = new BatchBuilder(this.session.world); for (const c of cells) b.set(...c)
    if (this.mode === 'creative') return this.commit(b.build(this.session.world), label, meta)
    if (!this.session.can) { this.refused(); return false }
    if (meta) this.session.editMeta(meta)
    return this.session.edit(b.build(this.session.world))
  }

  /** How far hands get. A tiny player has short arms and a giant long ones. */
  get reach() { return this.mode === 'survival' ? 4.8 : (this.scale === 2 ? 14 : 6) * this.p.size ** 0.8 }
  private press(button: number) {
    if (this.survive.asleep || this.survive.dead) return
    if (this.workshop.choosing && button !== 1) { this.workshop.chosen(button, this.hit); return }
    if (button === 1) { this.pick(); return }
    const i = button ? 1 : 0
    this.mouse[i] = true
    if (i) this.right(true); else this.left(true)
  }
  private pick() {
    if (this.workshop.plans.pick()) return
    const t = this.target, h = this.hit, make = this.mode === 'creative'
    if (t && (!h || t.dist < h.dist)) { if (t.kind === 'mob' && itemInfo('spawn_' + t.name)) this.inv.pick('spawn_' + t.name, make); return }
    if (h && isBits(h.state)) { const id = this.tiny.pick(h); if (id) this.inv.pick(id, make); return }
    if (h) this.inv.pick(this.session.metaAt(h.x, h.y, h.z)?.flag ?? this.session.metaAt(h.x, h.y, h.z)?.shell ?? itemForState(h.state), make)
  }
  /** Left button: hit, dig or use a builder's tool. `fresh` is false for repeats while it is held. */
  private left(fresh: boolean) {
    this.repeat[0] = fresh ? 0.26 : 0.15
    if (this.pilot.busy || this.pilot.outside) return
    if (this.workshop.plans.click(0, fresh)) return
    if (this.guns.gun) return // the trigger is looked at every frame
    const h = this.hit, tool = itemInfo(this.inv.held?.id ?? '')?.tool, s = this.survive
    if (tool && this.tool(tool.id, 0, h, fresh)) { this.swing(); return }
    if (fresh && s.using) return
    if (this.banner) { if (fresh) this.lower(this.banner); return }
    if (this.target && (!h || this.target.dist <= h.dist)) { if (fresh) { this.swing(); s.strike(this.target) } return }
    if (this.mode === 'survival') { if (fresh) { this.swing(); if (!h) s.miss() } return } // digging happens every frame
    if (fresh || h) this.swing()
    if (!h) { if (fresh) s.miss(); return }
    if (this.tiny.cut(h)) return
    if (this.grave(h)) { if (fresh) toast('Someone’s things are in there. Right-click to take them out'); return }
    if (BOXES.has(defOf(h.state).key)) this.session.send({ t: 'spillbox', x: h.x, y: h.y, z: h.z })
    this.set(breakCells(this.session.world, h.x, h.y, h.z), 'break')
  }
  /** The flag that sneaking and clicking would take down. */
  private banner: ReturnType<Flags['aim']> = null
  /** Takes a flag down, from anywhere on its cloth. */
  private lower(f: NonNullable<ReturnType<Flags['aim']>>) {
    if (!this.session.can) return this.refused()
    const w = this.session.world, s = w.get(f.x, f.y, f.z), id = f.piece ? readTag(tagsIn(this.session.metaAt(f.x, f.y, f.z)?.bits).find((q) => [q.x, q.y, q.z].join() === f.piece!.join())?.p.t).flag : this.session.metaAt(f.x, f.y, f.z)?.flag
    const e = this.p.forward(), b = this.p.body, at = { x: b.x + e.x * f.dist, y: this.p.eye + e.y * f.dist, z: b.z + e.z * f.dist }
    this.banner = null; this.flags.mark(null); this.swing(); sound.block('cloth', 'break', at)
    if (f.piece) this.tiny.retag(f.x, f.y, f.z, f.piece, null)
    else { this.parts.block(f.x, f.y, f.z, s, Math.max(0.25, this.lightAt(at.x, at.y, at.z)[0])); this.set([[f.x, f.y, f.z, 0]], 'take down flag') }
    if (this.mode === 'survival' && id) this.session.send({ t: 'drop', list: [{ id, n: 1, x: at.x, y: at.y, z: at.z, vx: 0, vy: 1.5, vz: 0 }] })
  }
  /** Right button: use what is there, use what is held, or place it. */
  private right(fresh: boolean) {
    this.repeat[1] = fresh ? 0.26 : 0.16
    if (this.pilot.outside) return
    if (this.pilot.busy) { if (fresh && this.hit) this.useBlock(this.hit); return }
    const h = this.hit, held = this.inv.held, info = itemInfo(held?.id ?? ''), s = this.survive, near = !!this.target && (!h || this.target.dist <= h.dist)
    if (fresh) s.more = false
    if (s.using) return
    if (this.workshop.plans.click(2, fresh)) return
    if (fresh && this.feedMount(held?.id ?? '')) return
    if (info?.tool && this.tool(info.tool.id, 2, h, fresh)) { this.swing(); return }
    if (fresh && near && this.target!.kind === 'mob' && this.pet(this.target!, held?.id ?? '')) return
    if (h && !near && fresh && (!this.p.crouch || !held) && this.useBlock(h)) return
    if (this.guns.gun) return this.guns.sight()
    for (const slot of [this.inv.selected, OFF]) {
      const it = this.inv.slots[slot], i = itemInfo(it?.id ?? '')
      if (!it || !i || i.tool) continue
      if (s.apply(slot, near ? null : h, fresh)) return
      if ((fresh || (s.more && i.kind === 'food')) && i.kind !== 'sword' && s.begin(slot)) return // swords wait for what the other hand can do
      const at = i.id === 'lily' ? this.aim(this.reach, false) : h // lily pads go on the water, not on the ground below it
      if (at && !near && i.state && !i.kind && !isCarved(i.id) && this.tiny.put(i.id, fresh)) return
      if (at && !near && i.state && !i.kind && this.place(slot, at)) return
    }
    if (fresh && itemInfo(held?.id ?? '')?.kind === 'sword') s.begin(this.inv.selected)
  }
  /** Food a horse likes goes to the horse being ridden while it is hurt, unless its rider is hungry too and looks ahead. */
  private feedMount(item: string): boolean {
    const r = this.p.ride, s = this.survive
    if (r?.kind !== 'horse' || !MOB.get('horse')!.food.includes(item) || (r.hp >= r.full && hud.mount?.tame)) return false
    if (itemInfo(item)?.kind === 'food' && this.p.pitch > -0.6 && s.hungry) return false
    this.session.send({ t: 'touch', id: r.id, item }); this.swing()
    return true
  }
  private pet(t: Target, item: string): boolean {
    const d = MOB.get(t.name)
    if (!d) return false
    if (!(t.name === 'raft' || t.name === 'villager' || (t.name === 'horse' && (d.food.includes(item) || item === 'saddle' || !this.p.crouch || !item)) || (t.name === 'wolf' && !this.p.crouch) || d.food.includes(item) || (item === 'bucket' && (t.name === 'cow' || t.name === 'goat')) || (item === 'shears' && t.name === 'sheep') || item === 'flint_steel')) return false
    this.session.send({ t: 'touch', id: t.id, item }); this.swing()
    return true
  }
  /** A gravestone that still holds something. Nothing but emptying it takes it away. */
  grave(h: Hit) { return defOf(h.state).key === 'grave' && !!this.session.metaAt(h.x, h.y, h.z)?.items }
  /** Doors, chests, beds and the like. */
  private useBlock(h: Hit): boolean {
    if (isBits(h.state)) return this.tiny.use(h)
    const d = defOf(h.state), at = { x: h.x, y: h.y, z: h.z }
    if (usable(h.state) && d.base !== 'lamp') { this.session.send({ t: 'use', ...at }); this.swing(); return true }
    if (d.key === 'grave' && !this.grave(h)) { if (!this.session.can) return false; this.editSign(h.x, h.y, h.z, this.session.metaAt(h.x, h.y, h.z) ?? {}); return true }
    if (BOXES.has(d.key)) { this.session.send({ t: 'open', ...at }); return true }
    if (d.key === 'seat') { const dye = this.inv.held?.id, to = this.session.can && dye?.startsWith('dye_') ? dyedAs(h.state, dye.slice(4)) : null; if (to !== null && to !== h.state) return false; if (this.pilot.at !== posKey(h.x, h.y, h.z)) this.pilot.sit(h.x, h.y, h.z); return true }
    if (d.key === 'steam_engine' && BURNS[this.inv.held?.id ?? '']) { this.session.send({ t: 'stoke', k: posKey(h.x, h.y, h.z), id: this.inv.held!.id }); if (this.mode === 'survival') this.inv.use(this.inv.selected); sound.fx('fire', this.workshop.at(h), 0.6); this.swing(); return true }
    if (this.workshop.open(h)) return true
    if (d.key === 'crank') return true
    if (d.key === 'loom') { hud.loom = { x: h.x, y: h.y, z: h.z }; this.open('loom'); return true }
    if (d.key === 'weapon_bench') { this.open('weapons'); return true }
    if (d.key === 'bomb_bench') { this.open('bombs'); return true }
    if (d.key === 'pot' && this.session.can) return this.potted(h)
    if (d.key === 'flag' && this.session.can && !this.p.crouch) { const m = this.session.metaAt(h.x, h.y, h.z); if (!m?.flag) return false; this.commit(new Map(), 'turn flag', [[posKey(h.x, h.y, h.z), { ...m, turn: ((m.turn ?? 0) + 1) & 3 }]]); sound.block('cloth', 'place', at); this.swing(); return true }
    if (d.key === 'craft') { this.openTable(h.x, h.y, h.z); return true }
    if (d.shape === 'bed' || d.shape === 'bed2') { this.survive.lie(h.x, h.y, h.z); return true }
    if ((d.shape === 'sign' || d.shape === 'text') && this.session.can) { this.editSign(h.x, h.y, h.z, this.session.metaAt(h.x, h.y, h.z) ?? {}); return true }
    return false
  }
  /** Puts the plant in hand into a pot, or takes out the one that is there. */
  private potted(h: Hit): boolean {
    const v = h.state & 63, id = this.inv.held?.id ?? '', n = POTTED.indexOf(id === 'berries' ? 'berry_bush' : id), free = this.mode === 'creative'
    if (n > 0 && !v) { if (this.set([[h.x, h.y, h.z, B.pot | n]], 'plant in a pot') && !free) this.inv.use(this.inv.selected) }
    else if (v) { if (this.set([[h.x, h.y, h.z, B.pot]], 'empty a pot') && !free) { const back = POTTED[v] === 'berry_bush' ? 'berries' : POTTED[v]; if (this.inv.give(back, 1)) this.throwItem(back, 1) } }
    else return false
    sound.block('plant', 'place', { x: h.x + 0.5, y: h.y + 0.5, z: h.z + 0.5 }); this.swing()
    return true
  }
  /** Turns a design into a flag, for the dyes and wool it takes. */
  weave(f: Flag, n: number): boolean {
    const id = flagId(f)
    if (this.mode !== 'creative') {
      const cost = flagCost(f)
      if (cost.some(([i, c]) => (i === '#wool' ? this.wools() : this.inv.count(i)) < c * n)) { toast('You do not have everything this flag needs'); return false }
      for (const [i, c] of cost) if (i !== '#wool') this.inv.pay(i, c * n); else { let left = c * n; for (const w of ['wool', ...flagWools]) { const k = Math.min(left, this.inv.count(w)); if (k) this.inv.pay(w, k); left -= k } }
    }
    const left = this.inv.give(id, n)
    if (left) this.throwItem(id, left)
    sound.block('cloth', 'place', { x: this.p.body.x, y: this.p.body.y + 1, z: this.p.body.z })
    return true
  }
  /** Makes a batch of something at a workbench, for what it takes. */
  assemble(id: string, cost: [string, number][], n: number): boolean {
    if (this.mode !== 'creative') { if (cost.some(([i, c]) => this.inv.count(i) < c)) { toast('You do not have everything this needs'); return false } for (const [i, c] of cost) this.inv.pay(i, c) }
    const left = this.inv.give(id, n); if (left) this.throwItem(id, left)
    return true
  }
  /** Which fission bomb in the bag sets off a hydrogen bomb: any will do, whatever it is set to. */
  trigger() { return this.inv.slots.find((s) => s?.id.startsWith('nuke:f.'))?.id ?? 'nuke:f.g' }
  build(n: Nuke): boolean { return this.assemble(nukeId(n), NUKE_COST[n.kind].map(([q, c]) => [q.startsWith('nuke:f') ? this.trigger() : q, c]), 1) }
  /** Opens the window of a nuclear bomb, wherever it hangs or lies. */
  nukeAt(k: number) { if (!this.session.can) { toast('Only builders can change this'); return } const [x, y, z] = keyPos(k); if (hud.screen === 'inventory') this.resume(); hud.machine = { k, key: 'nuke', x, y, z }; this.open('nuke') }
  /** Wool and wool blocks carried. */
  wools() { let n = this.inv.count('wool'); for (const w of flagWools) n += this.inv.count(w); return n }
  private place(slot: number, h: Hit): boolean {
    if (isCarved(this.inv.slots[slot]!.id)) return this.tiny.putCell(this.inv.slots[slot]!.id, h)
    const w = this.session.world, it = this.inv.slots[slot]!, cells = placeCells(w, stateForItem(it.id), h, this.yawAt(h), this.p.crouch), rig = this.rigAt(h)
    if (!cells) return false
    if (rig && cells.some((c) => !this.session.rigs.room(c[0], c[1], c[2]))) { toast('It cannot get any bigger'); return true }
    if (this.inWay(cells)) return false
    const meta: [number, Meta | null][] | undefined = isFlag(it.id) ? [[posKey(cells[0][0], cells[0][1], cells[0][2]), { flag: it.id }]] : defOf(cells[0][3]).key === 'targeting' ? [[posKey(cells[0][0], cells[0][1], cells[0][2]), { cfg: { spare: this.session.me.name } }]] : isShell(it.id) || isNuke(it.id) ? [[posKey(cells[0][0], cells[0][1], cells[0][2]), { shell: it.id, text: this.session.me.name }]] : undefined
    if (!this.set(cells, 'place ' + (itemInfo(it.id)?.name ?? ''), meta)) return true
    this.swing()
    if (this.mode === 'survival') this.inv.use(slot)
    if (['sign', 'text', 'grave'].includes(defOf(cells[0][3]).shape)) this.editSign(cells[0][0], cells[0][1], cells[0][2], {})
    return true
  }
  /** The moving thing a cell belongs to. */
  rigAt(h: { x: number; z: number }) { return this.session.rigs.at(h.x, h.z) }
  /** Where the player looks, as seen from the thing a cell belongs to. */
  yawAt(h: { x: number; z: number }) { const r = this.rigAt(h); return r ? this.p.yaw - yawOf(r.O) : this.p.yaw }
  /** Would these cells be put into somebody? */
  inWay(cells: Cell[]) {
    const w = this.session.world, r = cells.length ? this.rigAt({ x: cells[0][0], z: cells[0][2] }) : undefined
    const hits = (b: { x: number; y: number; z: number; w: number; h: number }) => { if (!r) return hitsBody(w, cells, b); const q = r.local(b.x, b.y, b.z); return hitsBody(w, cells, { x: q[0], y: q[1], z: q[2], w: b.w, h: b.h }) }
    if (hits(this.p.body)) return true
    for (const m of this.cast.mobs.values()) if (m.gone < 0 && hits({ x: m.x, y: m.y, z: m.z, w: m.c.def.w, h: m.c.def.h })) return true
    return false
  }
  /** Opens the window for the words on a sign. `cell` says which small sign within a split block is meant. */
  editSign(x: number, y: number, z: number, meta: Meta, cell?: [number, number, number], floating = defOf(this.session.world.get(x, y, z)).shape === 'text') { hud.sign = { x, y, z, meta: { ...meta }, floating, cell }; this.open('sign') }
  saveSign(m: Meta) { const s = hud.sign; if (!s) return this.resume(); m = { ...m, text: emojify(m.text ?? '') }; if (s.floating && !m.text!.trim()) return this.dropSign(); if (s.cell) this.tiny.retag(s.x, s.y, s.z, [...s.cell], m.text ? { text: m.text, color: m.color, size: m.size } : {}); else this.commit(new Map(), 'edit text', [[posKey(s.x, s.y, s.z), m.text ? m : null]]); this.resume() }
  /** Closes the window without changes. Floating text that never got any words would be invisible, so it goes. */
  cancelSign() { if (hud.sign?.floating && !hud.sign.meta.text) this.dropSign(); else this.resume() }
  dropSign() { const s = hud.sign; if (s?.cell) this.tiny.retag(s.x, s.y, s.z, [...s.cell], null); else if (s) this.set([[s.x, s.y, s.z, 0]], 'remove text'); this.resume() }

  private tool(id: string, button: number, h: Hit | null, fresh: boolean): boolean {
    const w = this.session.world, S = this.p.S
    switch (id) {
      case 'tool:wand': if (fresh && button === 2) { this.toggleEditor(); return true } return false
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
        const t = this.aim(100 * S, true)
        if (!t) { toast('Nothing in range'); return true }
        const n = [[0.6, 0, 0], [-0.6, 0, 0], [0, 0.03, 0], [0, -1.85, 0], [0, 0, 0.6], [0, 0, -0.6]][t.dir], T = this.session.rigs.real(t.px + n[0] * S, t.py + n[1] * S, t.pz + n[2] * S)
        this.teleport(...T); return true
      }
      case 'tool:link': case 'tool:wrench': case 'tool:glue': return this.workshop.tool(id, button, h, fresh)
      case 'tool:grow': case 'tool:shrink': if (!fresh) return true; if (this.mode !== 'creative') toast('That only works in creative mode'); else if (this.p.crouch && this.tiny.goal !== 1) toast(this.tiny.resize(1) ?? 'Back to your usual size'); else this.tiny.nudge((id === 'tool:grow') === (button === 2) ? 1 : -1); return true
      case 'tool:chisel': {
        if (this.mode !== 'creative') { if (fresh) toast('That only works in creative mode'); return true }
        const next = this.inv.slots[(this.inv.selected + 1) % 9]
        if (button === 0) { if (h && !this.tiny.cut(h) && fresh) toast(`${defOf(h.state).name} cannot be cut`); return true }
        if (h && fresh && !this.p.crouch && this.useBlock(h)) return true
        if (!next || !itemInfo(next.id)?.state) { if (fresh) toast('Put the block to fill with in the slot to the right'); return true }
        this.tiny.put(next.id, fresh); return true
      }
      case 'tool:camera': if (fresh && button === 2) void this.thumbnail(); return true
      case 'tool:stamp': if (fresh && button === 2) this.open('prefabs'); return true
    }
    return false
  }
  /** Teleports next to a place that may be anywhere, even inside rock: out onto the ground, or into the nearest open spot. */
  visit(x: number, y: number, z: number, under: boolean) { this.teleport(x + 0.5, under ? y + 0.2 : 300, z + 0.5); this.cell = under ? [x, y, z] : null }
  private cell: [number, number, number] | null = null
  teleport(x: number, y: number, z: number) {
    this.cell = null
    const S = this.p.S, b = this.p.body
    this.parts.emit(b.x, b.y + 0.9 * S, b.z, [120, 220, 255], 24, 0.35 * S, 2 * S, 0.06 * S, 2)
    this.dismount()
    this.p.put(x, Math.max(1, y), z)
    if (!ed.on) this.settle()
    sound.ui('whoosh')
  }
  /** Lets go of a horse or raft at once, without stepping off beside it. */
  dismount() { if (this.p.ride) { this.session.send({ t: 'off' }); this.p.ride = null; hud.mount = null; this.p.fit() } }
  /** Once the land around has arrived, make sure nobody is stuck in it. */
  settle() { this.settling = true }
  teleportSafe() { const q = this.session.world.bounds, b = this.p.body; b.x = Math.max(q.x0 + 1, Math.min(q.x1 - 1, b.x)); b.z = Math.max(q.z0 + 1, Math.min(q.z1 - 1, b.z)); this.settle() }
  toSpawn() { const s = this.home(); this.teleport(s[0], s[1], s[2]); this.p.yaw = s[3] }
  emote(e: string) { this.session.send({ t: 'emote', e }) }
  throwItem(id: string, n: number, w = 0) { const f = this.p.forward(), b = this.p.body, S = this.p.S; this.session.send({ t: 'drop', id, n, w, x: b.x + f.x * 0.4 * S, y: b.y + 1.35 * S, z: b.z + f.z * 0.4 * S, vx: f.x * 5.5 * S + b.vx * 0.5, vy: (f.y * 5.5 + 1.5) * S, vz: f.z * 5.5 * S + b.vz * 0.5 }) }
  /** First block in view. `through` looks past water and lava; otherwise it stops at still fluids too. */
  aim(max: number, through: boolean) { const f = this.p.forward(), b = this.p.body; return this.motion.aim([b.x, this.p.eye, b.z], [f.x, f.y, f.z], max, through ? isFluid : (s) => isFluid(s) && !((isWater(s) || isLava(s)) && !(s & 63))) }
  /** One box around everything a block is made of, in sixteenths. */
  boxOf(x: number, y: number, z: number, s: number): number[] | null { const l = shapeAt(this.session.world, x, y, z, s, false); if (!l.length) return null; const o = [16, 16, 16, 0, 0, 0]; for (const b of l) for (let i = 0; i < 3; i++) { o[i] = Math.min(o[i], b[i]); o[i + 3] = Math.max(o[i + 3], b[i + 3]) } return o }

  // ------------------------------------------------------------ chat and news from the host
  say(text: string) { text = emojify(text.trim()); if (!text) return; if (text[0] === '/') void runCommand(this, text); else this.session.send({ t: 'chat', text }) }
  private chatLine(m: any) {
    hud.chat.push({ id: ++this.chatId, from: m.from, text: m.text, kind: m.kind, role: m.role, to: m.to, sent: m.sent, at: Date.now() }); if (hud.chat.length > 150) hud.chat.splice(0, hud.chat.length - 150)
    if (m.kind === 'whisper' ? !m.sent : m.kind === 'chat' && m.pid !== this.session.pid) sound.ui('chat')
    if (m.kind === 'announce') { toast(m.text); sound.ui('coin') }
    if (m.pid && m.kind === 'chat') this.cast.say(m.pid, this.filter(m.text).slice(0, 140))
  }
  filter(t: string) { return this.settings.filter ? censor(t) : t }
  private act(m: any) {
    if (this.nuke.act(m) || this.arms.act(m)) return
    const s = this.survive, o = this.cast.others.get(m.pid), at = { x: m.x, y: m.y, z: m.z }, name = (id: string) => itemInfo(id)?.name ?? 'something'
    switch (m.t) {
      case 'mobs': return this.cast.take(m.d)
      case 'mob': return this.cast.event(m)
      case 'shot': return this.cast.shot(m)
      case 'land': return this.cast.land(m)
      case 'fall': return this.cast.fall(m.list)
      case 'prime': return this.cast.prime(m)
      case 'say': return this.cast.speak(m.id, m.text)
      case 'hurt': if (m.dose) s.irradiate(+m.dose); s.hurt(m.n, m.kind, m); return
      case 'got': { const left = this.inv.give(m.id, m.n, m.w ?? 0); sound.ui('pop'); if (left) this.throwItem(m.id, left, m.w); return }
      case 'give': { const left = this.inv.give(m.id, m.n); if (left) this.throwItem(m.id, left); toast(`${m.from} gave you ${name(m.id)}`); return }
      case 'tp': this.teleport(+m.x, +m.y, +m.z); return
      case 'blink': { const b = this.p.body; this.parts.emit(b.x, b.y + 0.9, b.z, [150, 120, 255], 30, 0.4, 2.4, 0.08, 1.8); this.dismount(); this.p.put(m.x, m.y, m.z); this.settle(); sound.fx('blink'); this.shake = 0.5; if (this.mode === 'survival') s.hurt(2, 'fall'); return }
      case 'denied': return toast('That edit was not allowed')
      case 'avatar': case 'gear': if (m.t === 'avatar' && m.pid === this.session.pid) this.hand.dress(m.avatar); return this.cast.dress(m.pid)
      case 'swing': if (m.pid !== this.session.pid || this.view) o?.fig.swing(); return
      case 'emote': o?.fig.play(m.e); if (m.pid !== this.session.pid) return; this.p.rest = this.p.ride || !this.p.body.ground ? 0 : RESTING[m.e] ?? 0; if (this.view === 0 && !this.p.rest) { this.view = 2; setTimeout(() => { if (this.view === 2) this.view = 0 }, 2800) } return
      case 'ouch': if (o) { o.red = 1; sound.fx('hurt', o) } return
      case 'bob': if (o) o.bob = m.x === undefined ? null : [m.x, m.y, m.z]; return
      case 'boom': return this.boom(m.x, m.y, m.z, m.p, !!m.w)
      case 'crash': return this.pilot.crashed(m)
      case 'blips': { const W = this.session.works; if (!this.session.hosting) W.scopes.take(m as any); if (m.g) sound.fx('ping', { x: m.at[0], y: m.at[1], z: m.at[2] }, 0.8); return }
      case 'hiss': sound.fx('hiss', at, m.g ?? 1); this.parts.smoke(m.x, m.y, m.z, 7, 0.3, 0.9, 0.26); return
      case 'puff': if (m.k === 'clank' || m.k === 'unclank') { sound.fx(m.k === 'clank' ? 'clank' : 'snap', at); if (m.k === 'clank') this.parts.emit(m.x, m.y, m.z, [255, 200, 120], 6, 0.2, 2.2, 0.05, 1); return }
        if (m.k === 'place' || m.k === 'sow') { sound.block(defOf(m.s).sound, 'place', at); return }
        if (m.k === 'milk' || m.k === 'pour' || m.k === 'fill') { sound.fx(m.k, at, 0.7); return }
        if (m.k === 'grow') { sound.fx('grow', at, 0.6); this.parts.emit(m.x, m.y + 0.3, m.z, [140, 230, 110], 12, 0.4, 1.2, 0.07, 1.4); return }
        if (m.k === 'dig') { this.parts.block(m.x - 0.5, m.y - 0.3, m.z - 0.5, m.s, Math.max(0.3, this.lightAt(m.x, m.y + 0.5, m.z)[0])); sound.block(defOf(m.s).sound, 'break', at); return }
        sound.fx('puff', at, 0.6); if (m.k === 'ember') this.parts.emit(m.x, m.y + 0.4, m.z, [255, 150, 60], 14, 0.35, 1.6, 0.1, 2); else this.parts.smoke(m.x, m.y + 0.4, m.z, 14, 0.35, m.k === 'grave' ? 0.6 : 0.95, 0.24); return
      case 'creak': return m.k === 'button' || m.k === 'lever' ? sound.ui('click') : sound.door(m.open, at)
      case 'lid': return sound.fx(m.on ? 'chest' : 'chestshut', { x: m.x + 0.5, y: m.y + 0.5, z: m.z + 0.5 })
      case 'box': return this.openBox(m)
      case 'grave': return this.buried(m.x, m.y, m.z)
      case 'busy': return toast(`${m.by} is using that`)
      case 'boxgone': this.box = null; if (hud.screen === 'inventory') this.resume(); return
      case 'ride': if (m.id) { if (m.seats?.length) this.cast.riders.set(m.id, m.seats); else this.cast.riders.delete(m.id) } return this.ride(m)
      case 'vital': { const r = this.p.ride; if (r?.id !== m.id || !hud.mount) return; if (+m.hp < r!.hp) { hud.mount.hurt = Date.now(); this.shake = Math.max(this.shake, 0.3) } r!.hp = hud.mount.hp = +m.hp; return }
      case 'order': return this.order(m)
      case 'did': return this.did(m)
      case 'note': return toast(String(m.text).slice(0, 160))
      case 'thrown': { const b = this.p.body, a = Math.random() * 6.28; b.vx = Math.cos(a) * 4; b.vz = Math.sin(a) * 4; b.vy = 7.5; b.ground = false; this.shake = 0.5; sound.fx('hurt'); toast('It threw you off. Try again, or feed it first'); return }
      case 'trade': hud.trade = m.view; this.open('trade'); return
      case 'dealt': return this.dealt(m)
      case 'way': this.addWay(m.way.name, m.way.x, m.way.y, m.way.z, m.way.color, m.from); toast(`${m.from} shared ${m.way.name} with you`); sound.ui('chat'); return
      case 'seats': return this.pilot.heard(m.out === this.session.pid)
      case 'mode': return this.setMode(m.mode)
      case 'morning': s.wake(); toast('Good morning'); return
    }
  }
  /** Something an owner asked this player's game to do. */
  private order(m: any) {
    const s = this.survive, by = m.from && m.from !== this.session.me.name ? ` (${m.from})` : ''
    if (m.what === 'heal') { s.hp = 20; s.food = 20; s.sat = 10; s.fire = 0; s.show(); this.info(`You feel better${by}`) }
    else if (m.what === 'clear') { this.inv.clear(); this.info(`Your inventory was emptied${by}`) }
    else if (m.what === 'fly') { this.info(this.flyCommand(m.on ?? undefined, true) + by) }
    else if (m.what === 'effect' && EFFECTS[m.id as 'regen']) { s.effect(m.id, Math.max(1, Math.min(3600, +m.sec || 30))); this.info(`${EFFECTS[m.id as 'regen']}${by}`) }
    else if (m.what === 'size') { if (this.mode === 'creative') { const no = this.tiny.resize(+m.v || 1); this.info(no ?? `Your size is now ${this.tiny.goal}×${by}`) } }
    else if (m.what === 'spawn') this.toSpawn()
    else if (m.what === 'kill') s.end()
  }
  private ride(m: any) {
    const P = this.p, seat = (m.seats ?? []).indexOf(this.session.pid), key = (a: 'crouch' | 'jump') => keyName(this.settings.keys[a])
    if (seat >= 0) {
      const same = P.ride?.id === m.id ? P.ride : null
      if (!same) { P.body.vx = P.body.vz = 0; toast(m.kind !== 'horse' ? `Press ${key('crouch')} to get off` : m.drive ? `Hold ${key('jump')} and let go to jump. Press ${key('crouch')} to get off` : m.tame ? 'Without a saddle it goes where it wants' : 'Hold on!') }
      // Whoever steers knows better than anyone where they are.
      P.ride = same?.drive && m.drive ? same : { id: m.id, seat, x: m.x, y: m.y, z: m.z, yaw: m.yaw, kind: m.kind ?? 'raft', drive: !!m.drive, pace: +m.pace || 9, leap: +m.leap || 2, charge: 0, lift: 0, fell: 0, peak: m.y, hp: +m.hp || 0, full: +m.full || 0 }
      P.ride.seat = seat; if (m.hp !== undefined) P.ride.hp = +m.hp
      hud.mount = m.kind === 'horse' && m.full ? { hp: P.ride.hp, full: P.ride.full, speed: Math.max(0.05, Math.min(1, (P.ride.pace - 7) / 7)), jump: Math.max(0.05, Math.min(1, (P.ride.leap - 1.2) / 3.4)), pace: P.ride.pace, leap: P.ride.leap, tame: !!m.tame, hurt: 0 } : null
    } else if (P.ride && (m.id === P.ride.id || m.id === 0)) {
      const r = P.ride; P.ride = null; hud.mount = null; P.fit()
      // Off to the side, where there is room.
      const U = this.scale, spots = r.kind === 'horse' ? [[1.05, 0], [-1.05, 0], [0, 1.4], [0, -1.4]].map((s) => s.map((n) => n * U)).map(([a, b]) => [r.x + Math.cos(r.yaw) * a + Math.sin(r.yaw) * b, r.y + 0.05, r.z - Math.sin(r.yaw) * a + Math.cos(r.yaw) * b]) : [], q = spots.find((s) => !overlaps(this.session.world, s[0], s[1], s[2], 0.3 * U, 1.8 * U)) ?? [r.x, r.y + 0.7 * U, r.z]
      P.put(q[0], q[1], q[2]); P.free()
    }
  }
  private reading = false
  async readMap(done: () => void) {
    if (this.reading) return
    this.reading = true; sound.fx('page')
    const q = await oldMap(this).catch(() => null); this.reading = false
    if (!q) return toast('The lines on this map do not match this land')
    done(); this.addWay(`Old map: ${q.name}`.slice(0, 30), q.x, q.y, q.z, '#e0b060'); toast(`The map shows the way to: ${q.name}, ${Math.round(Math.hypot(q.x - this.p.body.x, q.z - this.p.body.z))} m from here. It is marked on your map now`)
  }
  /** Trades with the villager whose window is open. */
  deal(i: number, all: boolean) {
    const o = hud.trade?.offers[i], v = this.inv, on = this.mode === 'survival'
    if (!o || !o.left || this.dealing) return
    const n = Math.min(all ? o.left : 1, on ? Math.min(...[o.a, o.b].filter((p) => !!p).map(([id, k]) => Math.floor(v.count(id) / k))) : 99)
    if (n < 1) return
    this.dealing = { a: o.a, b: o.b, c: o.c }; setTimeout(() => (this.dealing = null), 2500)
    this.session.send({ t: 'deal', id: hud.trade!.id, i, n })
  }
  private dealing: { a: [string, number]; b?: [string, number]; c: [string, number] } | null = null
  private dealt(m: any) {
    const d = this.dealing; this.dealing = null
    if (d && m.n) {
      if (this.mode === 'survival') for (const p of [d.a, d.b]) if (p) this.inv.pay(p[0], p[1] * m.n)
      const left = this.inv.give(d.c[0], d.c[1] * m.n); if (left) this.throwItem(d.c[0], left)
      sound.ui('coin')
    }
    if (m.view && hud.trade) hud.trade = { ...m.view, tip: hud.trade.tip }
  }
  private did(m: any) {
    const v = this.inv, on = this.mode === 'survival', slot = v.held?.id === m.item ? v.selected : v.has(m.item)
    if (m.what === 'milk') { sound.fx('milk'); if (on && slot >= 0) { const r = v.turn(slot, 'milk_bucket'); if (r) this.throwItem(r.id, r.n) } }
    else if (m.what === 'shear') { sound.fx('shear'); if (on && slot >= 0 && v.wear(slot)) sound.fx('snap') }
    else if (m.what === 'light') { sound.fx('spark'); if (on && slot >= 0) v.wear(slot) }
    else if ((m.what === 'feed' || m.what === 'spend') && on && slot >= 0) v.use(slot)
  }
  private boom(x: number, y: number, z: number, p: number, wet = false) {
    const d = Math.hypot(x - this.p.body.x, y - this.p.body.y, z - this.p.body.z)
    this.session.loose.push(x, y, z, p); this.arms.flash([x, y + 0.5, z], Math.min(1.2, 0.5 + p * 0.15), 0.25)
    sound.fx(wet ? 'deep' : 'boom', { x, y, z }, Math.min(1.4, 0.5 + p * 0.2)); this.shake = Math.max(this.shake, Math.min(1.6, (p * 5) / Math.max(4, d)))
    if (wet) this.parts.emit(x, y, z, [214, 236, 246], Math.round(10 + p * 8), p * 0.35, 3, 0.35 + p * 0.06, 1, p, 'smoke'); else this.parts.blast(x, y + 0.3, z, p)
  }

  // ------------------------------------------------------------ world changes
  private edited(b: Batch, by: number, before: Batch | null) {
    if (!this.stream) return
    this.motion.touched(b); this.workshop.change(b); if (this.session.rigs.size) this.yard()
    const shown = this.cast.mask(b)
    this.cast.preview(shown, this.stream.edit(shown)); this.map.edited(b)
    if (by >= 0) hud.saved = ''
    this.outlineKey = ''; this.tiny.stale()
    if (!before || by < 0) return
    const S = this.p.S, e = this.p.body, old: number[] = []
    let n = 0, heard = 0
    forBatch(before, (_x, _y, _z, s) => old.push(s))
    forBatch(b, (x, y, z, s) => {
      const o = old[n++], p = { x: x + 0.5, y: y + 0.5, z: z + 0.5 }
      if (inYard(x)) { const q = this.session.rigs.real(p.x, p.y, p.z); if (Math.hypot(q[0] - e.x, q[1] - e.y, q[2] - e.z) > 40) return } else
      if (isFluid(s) || (isFluid(o) && !s) || Math.hypot(p.x - e.x, p.y - e.y, p.z - e.z) > 40 * Math.max(1, S) || isBits(s) || isBits(o)) return
      const d = defOf(s), was = defOf(o)
      if (o && !s && was.shape === 'fire') { this.parts.smoke(p.x, p.y, p.z, 4, 0.25, 0.4); if (by && heard++ < 1) sound.fx('hiss', p, 0.35) }
      else if (o && !s) { this.parts.block(x, y, z, o, Math.max(0.25, this.lightAt(p.x, p.y + 0.6, p.z)[0])); if (heard++ < 4) sound.block(was.sound, 'break', p) }
      else if (s && heard++ < 1) {
        if (o >> 6 === s >> 6) { if (LEAF.has(d.shape)) sound.door(!!(s & 4), p); else if (d.shape === 'button' || d.shape === 'lever') sound.ui('click') }
        else if (by || !(d.shape === 'crop' || d.key === 'grass' || d.key === 'dirt' || d.base === was.base)) sound.block(d.sound, 'place', p)
      }
    })
  }
  lightAt(x: number, y: number, z: number): [number, number] { return this.session.rigs.size && !inYard(x) ? this.motion.light(x, y, z, (a, b, c) => this.landLight(a, b, c)) : this.landLight(x, y, z) }
  private landLight(x: number, y: number, z: number): [number, number] { const v = this.stream.lightAt(Math.floor(x), Math.floor(y), Math.floor(z)); return [(v >> 4) / 15, (v & 15) / 15] }
  private roster() { const s = this.session; hud.players = [...s.players.values()].map((p) => ({ pid: p.pid, name: p.name, role: p.role, admin: p.admin, ping: p.ping, avatar: p.avatar, host: s.hosting ? p.pid === s.pid : p.pid === 1, me: p.pid === s.pid, relayed: p.pid === s.pid ? s.relayed : p.relayed })).sort((a, b) => RANK[b.role] - RANK[a.role] || a.name.localeCompare(b.name)) }
  /** What it sounds like to walk there. */
  private ground(x: number, y: number, z: number) {
    const w = this.session.world, X = Math.floor(x), Z = Math.floor(z), here = w.fineAt(X, Math.floor(y - 0.01), Z)
    if (here) return defOf(mainOf(here)).sound
    const at = w.get(X, Math.floor(y + 0.05), Z), s = at && !isFluid(at) && ['layer', 'flat', 'track', 'ladder', 'slab', 'stairs', 'bed', 'bed2'].includes(defOf(at).shape) ? at : w.get(X, Math.floor(y - 0.1), Z)
    return s && !isFluid(s) ? defOf(s).sound : null
  }
  footstep(x: number, y: number, z: number, size = 1) { const k = this.ground(x, y, z); if (k) sound.block(k, 'step', { x, y, z }, Math.max(0.6, Math.min(1.7, size ** -0.25))) }
  /** A hoof clops on stone and wood and thumps on earth. */
  hoof(x: number, y: number, z: number, vol: number) { const k = this.ground(x, y, z); if (!k) return; const hard = ['stone', 'deep', 'brick', 'ceramic', 'wood', 'metal', 'crystal', 'glass'].includes(k); sound.fx(hard ? 'clop' : 'hoof', { x, y, z }, vol); if (!hard) sound.block(k, 'step', { x, y, z }, 0.8) }

  // ------------------------------------------------------------ frame
  private drewAt = 0
  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame)
    const t0 = performance.now(), was = this.last
    this.step(now)
    if (this.last !== was) this.work += (performance.now() - t0 - this.work) * 0.06
  }
  /** Places along a ship that is longer than the land around the player reaches: all of the sea under it has to be there, or it would stop. */
  private under(e: { x: number; z: number }): { x: number; z: number }[] {
    const l: { x: number; z: number }[] = []
    for (const r of this.session.rigs) { if (r.parent || r.radius < 44) continue; const m = r.middle(); if (Math.hypot(m[0] - e.x, m[2] - e.z) > r.radius + 24) continue; const [x0, , z0, x1, , z1] = r.box, y = r.box[1]; for (const [a, b] of x1 - x0 > z1 - z0 ? [[0.1, 0.5], [0.9, 0.5]] : [[0.5, 0.1], [0.5, 0.9]]) { const p = r.real(x0 + (x1 - x0) * a, y, z0 + (z1 - z0) * b); l.push({ x: p[0] + r.v[0], z: p[2] + r.v[2] }) } }
    return l
  }
  private step(now: number) {
    const lim = seat && !document.hasFocus() ? 24 : this.settings.fpsLimit
    if (lim && now - this.last < 1000 / lim - 1.5) return
    const raw = (now - this.last) / 1000, dt = Math.min(raw, 0.1)
    if (raw <= 0) return
    this.last = now; this.time += dt
    this.frames.push(raw); if (this.frames.length > 90) this.frames.shift()
    const P = this.p, b = P.body, w = this.session.world, eye = this.r.camera.position
    this.r.resize(this.canvas.clientWidth, this.canvas.clientHeight)
    this.tiny.update(dt); this.pilot.update(dt); this.motion.update(dt); this.move(dt); this.motion.draw(dt)
    if (this.settling && P.landed()) { this.settling = false; if (!ed.on) { this.land(); P.free() } }
    this.session.pose = { x: b.x, y: b.y, z: b.z, yaw: P.yaw, pitch: P.pitch, flags: P.flags() | this.survive.flags() | (ed.on ? F.editor : 0), hp: Math.round(this.survive.hp * 2), ...P.aboard(), lyaw: P.deck ? P.yaw - yawOf(P.deck.O) : undefined }
    this.camera(dt); this.workshop.update(dt); this.bilge.update(dt); this.arms.update(dt); this.nuke.update(dt); this.freight.update(dt); this.gadgets.update(dt); this.screens.update(dt); this.trails.update(dt); this.hearing.update(dt); this.pilot.panel(dt)
    this.stream.update(eye, this.r.q.viewDistance, [...(this.session.hosting ? [...this.session.players.values()].filter((p) => p.pid !== this.session.pid) : []), ...this.under(eye)], this.pilot.going, [...(this.session.works.arms?.rounds.far() ?? []), ...(this.session.works.nukes?.far() ?? [])], this.session.hosting ? this.session.works.keepers.list : [])
    if (ed.on) this.editor.update(dt)
    else this.interact(dt)
    this.survive.tick(dt); this.boxTick(dt)
    const wind = P.ride?.charge ?? 0; if (Math.abs(wind - hud.charge) > 0.02 || (!wind && hud.charge)) hud.charge = wind
    if (hud.screen === 'trade') { const a = this.cast.mobs.get(hud.trade?.id ?? -1); if (!a || a.gone >= 0 || Math.hypot(a.x - b.x, a.z - b.z) > 7) this.resume() }
    this.cast.update(dt, now)
    this.dropsView.update(dt, this.session.loose, this.session.drops, w.scale, b, this.session.pid, (d) => !this.survive.dead && this.inv.canHold(d.id, d.w ?? 0), (d) => this.session.send({ t: 'take', d }))
    this.parts.update(dt, w)
    // Signs can only be written once the land they stand on is there.
    if (this.signsT && (this.signsT = Math.max(0, this.signsT - dt)) === 0) { this.signs.sync(this.session.meta, w); this.flags.sync(this.session.meta, w); for (const [x, z] of this.stream.dress(this.session.meta)) this.map.column(x, z) }
    this.signs.cull(eye, this.session.rigs); this.flags.update(dt, eye, (x, y, z) => this.lightAt(x, y, z), this.session.rigs)
    this.air(dt); this.embers(dt)
    this.r.setTime(this.hour(), dt); this.nuke.sky()
    sound.ear = { x: eye.x, y: eye.y, z: eye.z, yaw: P.yaw }
    if (P.ride?.seat === 0 && P.ride.drive && (this.rowT += dt) > 0.066) { this.rowT = 0; const r = P.ride; this.session.send({ t: 'row', id: r.id, x: r.x, y: r.y, z: r.z, yaw: r.yaw, ...(r.fell > 6 ? { fell: r.fell } : {}) }); r.fell = 0 }
    else if (P.ride && !(P.ride.drive && P.ride.seat === 0)) { const a = this.cast.mobs.get(P.ride.id); if (a) Object.assign(P.ride, { x: a.x, y: a.y, z: a.z, yaw: a.yaw }) }
    this.shake = Math.max(0, this.shake - dt * 2.2)
    this.glow(); this.mist(dt)
    // Behind a window that covers the screen the world is only drawn now and then, which leaves the computer to the window.
    const covered = COVERS.has(hud.screen)
    if (this.shown && (!covered || now - this.drewAt > 500)) { this.drewAt = now; this.r.render(this.time) }
    if ((this.mapT += dt) > 0.12) { this.mapT = 0; if (this.rules.map !== false && !ed.on) this.map.update(b.x, b.z, this.r.q.viewDistance); this.map.tend(hud.screen === 'map' ? 14 : 2) }
    if (now - this.uiT > 180) { this.uiT = now; this.ui(now) }
  }
  /** Lifts the mist as the land around grows, and lets it fall again after a jump to somewhere else. */
  private lost = false
  private mist(dt: number) {
    const r = this.r, far = r.q.viewDistance, to = Math.min(this.stream.reach, far)
    if (to < 0) { this.lost = true; return }
    if (this.lost) { this.lost = false; if (to < far) r.haze = Math.max(28, to) }
    if (r.haze < far) { if (this.shown && to > r.haze) r.haze = Math.min(to, r.haze + dt * (16 + (to - r.haze) * 1.8)) } else r.haze = Infinity
  }
  /** Coming into a world from above: stand on the ground rather than fall to it. */
  private land() {
    const b = this.p.body, w = this.session.world, c = this.cell
    if (c) {
      this.cell = null
      const free = (x: number, y: number, z: number) => { const s = w.get(x, y, z); return !s || (!isFluid(s) && !SOLID[s]) }
      let best: number[] | null = null
      for (let r = 0; r < 12 && !best; r++) for (let i = -r; i <= r; i++) for (let k = -r; k <= r; k++) for (let j = -4; j <= 5; j++) {
        if (Math.max(Math.abs(i), Math.abs(k)) !== r) continue
        const X = c[0] + i, Y = c[1] + j, Z = c[2] + k
        if (free(X, Y, Z) && free(X, Y + 1, Z) && SOLID[w.get(X, Y - 1, Z)] && (!best || Math.abs(j) < best[3])) best = [X, Y, Z, Math.abs(j)]
      }
      if (best) return void this.p.put(best[0] + 0.5, best[1], best[2] + 0.5)
    } if (b.y > 290 && this.session.def.type === 'standard') { let y = 383; while (y > 1 && !w.get(Math.floor(b.x), y, Math.floor(b.z))) y--; this.p.put(b.x, y + 1, b.z) } }
  /** Torches and other lights in someone's hands shine on what is around them. */
  private glow() {
    const out = this.r.lamps, b = this.p.body, eye = this.r.camera.position
    out.length = 0
    this.arms.lamps(out); if (out.length > 6) out.length = 6
    if (!this.settings.heldLight) return
    const add = (a: string | undefined, c: string | undefined, x: number, y: number, z: number, S: number) => {
      const e = Math.max(lightOf(a), lightOf(c))
      if (e > 2) { const f = 1 + Math.sin(this.time * 11 + x) * 0.004 + Math.sin(this.time * 7.3 + z) * 0.006; out.push([x, y + 1.2 * S, z, (e / 31) * f]) }
    }
    if (!this.editing && !this.survive.dead) add(this.inv.held?.id, this.inv.off?.id, b.x, b.y, b.z, this.p.S)
    for (const [pid, o] of this.cast.others) if (o.fig.root.visible && pid !== this.session.pid) add(o.held, o.off, o.x, o.y, o.z, this.scale * o.size)
    if (out.length > 6) out.sort((p, q) => Math.hypot(p[0] - eye.x, p[2] - eye.z) - Math.hypot(q[0] - eye.x, q[2] - eye.z))
  }
  /** Fires crackle and smoke. A handful of blocks around the player is looked at every now and then, so many fires cost no more than one. */
  private embers(dt: number) {
    if ((this.emberT += dt) < 0.1 || document.hidden) return
    this.emberT = 0
    const w = this.session.world, b = this.p.body, P = this.parts, r = Math.random
    for (let i = 0; i < 150; i++) {
      const R = i < 60 ? 5 : 13, x = Math.floor(b.x + (r() + r() - 1) * R), y = Math.floor(b.y + 1 + (r() + r() - 1) * R * 0.6), z = Math.floor(b.z + (r() + r() - 1) * R), s = w.get(x, y, z)
      if (!s) continue
      const d = defOf(s), sh = d.shape
      if (sh === 'fire') { P.smoke(x + 0.5, y + 0.9, z + 0.5, 1, 0.3, 0.1, 0.3, 1, 1.8); if (r() < 0.5) P.emit(x + r(), y + 0.4 + r() * 0.5, z + r(), [255, 170, 70], 1, 0.1, 2.6, 0.05, 2.6, 0.8, 'spark'); if (r() < 0.4) sound.fx('fire', { x, y, z }, 0.8) }
      else if (sh === 'campfire') { P.smoke(x + 0.5, y + 1, z + 0.5, 2, 0.12, 0.5, 0.34, 1, 2.6); if (r() < 0.6) P.emit(x + 0.5, y + 0.5, z + 0.5, [255, 180, 80], 1, 0.2, 2.4, 0.05, 2.6, 0.6, 'spark'); if (r() < 0.6) sound.fx('fire', { x, y, z }, 0.55) }
      else if (d.key === 'furnace_lit') { if (r() < 0.5) sound.fx('fire', { x, y, z }, 0.35); P.smoke(x + 0.5, y + 1.05, z + 0.5, 1, 0.2, 0.25, 0.16) }
      else if (isLava(s) && !w.get(x, y + 1, z) && r() < 0.12) P.emit(x + r(), y + 1, z + r(), [255, 140, 40], 1, 0.05, 5.5, 0.09, 2.6, 1.2, 'spark')
      else if (sh === 'torch' && r() < 0.5) P.smoke(x + 0.5, y + 0.75, z + 0.5, 1, 0.05, 0.2, 0.08, 1, 0.6)
    }
  }
  private emberT = 0
  /** What is in a place, unless a hull keeps it out. */
  private fluid(e: { x: number; y: number; z: number }) { const f = fluidAt(this.session.world, e.x, e.y, e.z); return f && this.session.rigs.size && this.session.works.dry(e.x, e.y, e.z) ? 0 : f }
  /** The hull that keeps the camera dry below the surface, for the haze behind its windows. */
  private hold(e: { x: number; y: number; z: number }) {
    if (!this.session.rigs.size || fluidAt(this.session.world, e.x, e.y, e.z) !== 1) return null; const d = this.session.works.within(e.x, e.y, e.z); if (!d || d.hull.level < e.y) return null
    const r = d.r, l = r.local(e.x, e.y, e.z), b = r.box, O = r.O; return { q: [-O[0], -O[1], -O[2], O[3]], a: [0, 1, 2].map((i) => b[i] - l[i]), b: [0, 1, 2].map((i) => b[i + 3] - l[i]), up: d.hull.level - e.y }
  }
  /** The same for a camera somewhere else: water around it, and how far it is from daylight. */
  around(p: [number, number, number]): { medium: Renderer['medium']; deep: number } {
    const L = this.lightAt(...p), c = biomes[this.stream.biomeAt(Math.floor(p[0]), Math.floor(p[2]))]?.water ?? '#2f78c4', k = 0.12 + 0.5 * Math.max(L[0] * this.day, L[1] * 0.8), n = (i: number) => (parseInt(c.slice(i, i + 2), 16) / 255) * k
    return { medium: this.fluid({ x: p[0], y: p[1], z: p[2] }) === 1 ? [n(1) * 0.7, n(3), n(5), 0.05 / this.scale] : null, deep: L[0] > 0.3 ? 0 : clamp(1 - L[0] * 3, 0, 1) * (p[1] < this.landY - 4 ? 1 : 0) }
  }
  /** What the camera is surrounded by: water, lava, or the dark of a cave. */
  private air(dt: number) {
    const e = this.r.camera.position, w = this.session.world, h = (this.r.hull = this.hold(e)), f = h ? 1 : this.fluid(e), L = this.lightAt(e.x, e.y, e.z), bi = this.stream.biomeAt(Math.floor(e.x), Math.floor(e.z)), B = biomes[bi]
    if (f === 1) {
      const c = B?.water ?? '#2f78c4', k = 0.12 + 0.5 * Math.max(L[0] * this.day, L[1] * 0.8)
      this.r.medium = [parseInt(c.slice(1, 3), 16) / 255 * k * 0.7, parseInt(c.slice(3, 5), 16) / 255 * k, parseInt(c.slice(5, 7), 16) / 255 * k, 0.05 / this.scale]
    } else this.r.medium = f === 2 ? [1.1, 0.32, 0.04, 1.6] : null
    // How far into the rock the eye is, and how little daylight still reaches it.
    if ((this.landT -= dt) < 0) { this.landT = 0.2; const g = this.stream.generator(); this.landY = g ? g.terrain.height(Math.floor(e.x), Math.floor(e.z)) : 64 }
    const want = Math.max(0, Math.min(1, (this.landY - e.y - 2) / 7)) * Math.max(0, 1 - L[0] * 1.7)
    this.r.deep += (want - this.r.deep) * Math.min(1, dt * 1.6); if (Math.abs(want - this.r.deep) < 0.004) this.r.deep = want
    const W = this.session.env.weather
    this.r.weather = W === 'rain' && B ? (B.snow ? 'snow' : B.key === 'desert' || B.key === 'badlands' || B.key === 'ashlands' || B.key === 'oasis' ? 'clear' : 'rain') : W
  }
  private landT = 0
  private landY = 64
  private get day() { const h = this.hour(); return Math.max(0.12, Math.min(1, Math.sin(((h - 5.5) / 13) * Math.PI) * 1.6)) }
  private down(a: Action) { return this.keys.has(this.settings.keys[a]) }
  private move(dt: number) {
    const P = this.p, s = this.survive, playing = hud.screen === 'none' && !hud.loading && !s.asleep && !s.dead, R = this.rules, K = this.settings
    if (s.asleep) { P.body.h = 0.4 * P.S; P.eyeY = 0.3 * P.S; P.crouch = P.sprint = P.swim = false; return }
    const held = !!this.pilot.through && !this.pilot.at
    const i: Input = { x: playing && !held ? +this.down('right') - +this.down('left') : 0, z: playing && !held ? +this.down('forward') - +this.down('back') : 0, jump: playing && !held && this.down('jump'), sneak: playing && this.crouchOn, hold: this.mouse[1] }
    if (ed.on) { const up = playing ? +(this.keys.has('KeyE') || this.down('jump')) - +(this.keys.has('KeyQ') || this.down('crouch')) : 0; P.ghost(dt, i, up, this.editor.speed * (this.sprintOn ? 2.5 : 1)); if (!i.z && !i.x) this.sprintOn = false; return }
    if (i.z <= 0 && !P.flying && !this.down('sprint')) this.sprintOn = false // with the key still down, sprinting starts as soon as you move
    if (!K.toggleSprint && !this.down('sprint') && !this.down('forward')) this.sprintOn = false
    P.sprint = this.sprintOn && i.z > 0
    const u = s.using, on = this.mode === 'survival'
    P.pace = this.guns.pace; P.slow = P.pace * (u ? (u.kind === 'spy' ? 0.3 : 0.32) : 1) * (s.effects.has('swift') ? 1.3 : 1)
    P.rule = { speed: +(R.speed ?? 1) || 1, jump: +(R.jump ?? 1) || 1, gravity: +(R.gravity ?? 1) || 1, sprint: !(on && hud.hunger && s.food <= 6), autoJump: K.autoJump, glider: this.inv.held?.id === 'glider' }
    if (P.glide && on && (this.glideT += dt) > 1) { this.glideT = 0; if (this.inv.wear(this.inv.selected)) { P.glide = false; sound.fx('snap') } }
    P.rope = null; this.grapple.update(dt, i.jump, i.sneak)
    P.move(dt, i)
    if (!P.sprint && this.sprintOn && i.z > 0 && P.slow >= 0.9 && !P.rule.sprint) this.sprintOn = false
  }
  private glideT = 0
  private camera(dt: number) {
    const cam = this.r.camera, P = this.p, b = P.body, S = P.S, K = this.settings, still = K.reducedMotion || !K.viewBob, v = P.speed / S, s = this.survive
    const amp = still || !b.ground || ed.on || P.ride ? 0 : Math.min(1, v / 4.5), bob = P.bob / S
    const near = 0.08 * Math.max(0.12, Math.min(1, P.size)); if (Math.abs(cam.near - near) > 1e-4) { cam.near = near; cam.updateProjectionMatrix() }
    if (this.pilot.camera(cam, dt)) {
      if (this.shake > 0 && !K.reducedMotion) { const k = this.shake * this.shake * 0.05; cam.rotateX(Math.sin(this.time * 61) * k); cam.rotateZ(Math.sin(this.time * 47) * k) }
      this.lens(dt); this.holding(dt, 0, 0, !this.pilot.outside && !this.pilot.busy); return
    }
    cam.position.set(b.x, P.eye + Math.abs(Math.sin(bob * 1.48)) * 0.035 * S * amp, b.z)
    cam.rotation.set(P.pitch, P.yaw, 0, 'YXZ')
    if (this.shake > 0 && !K.reducedMotion) { const k = this.shake * this.shake * 0.05; cam.rotation.x += Math.sin(this.time * 61) * k; cam.rotation.z = Math.sin(this.time * 47) * k * 1.4 }
    if (this.view && !ed.on) {
      cam.position.y += Math.max(0, 0.95 * S - P.eyeY) // whoever swims or lies down is not watched from inside the ground
      const f = P.forward().multiplyScalar(this.view === 1 ? -1 : 1), side = this.view === 1 ? new THREE.Vector3(Math.cos(P.yaw), 0, -Math.sin(P.yaw)).multiplyScalar(0.35 * S) : new THREE.Vector3(), max = 4.2 * S
      const h = this.motion.aim([cam.position.x, cam.position.y, cam.position.z], [f.x, f.y, f.z], max, (q) => !defOf(q).solid), d = Math.max(0.3 * S, (h ? h.dist : max) - 0.2 * S)
      cam.position.addScaledVector(f, d).addScaledVector(side, Math.min(1, d / (2.5 * S)))
      if (this.view === 2) cam.rotation.set(-P.pitch, P.yaw + Math.PI, 0, 'YXZ')
    }
    const spy = s.using?.kind === 'spy' && !this.view, zoom = this.zoom, wide = spy ? 11 : zoom > 1.01 ? (2 * Math.atan(Math.tan((K.fov * Math.PI) / 360) / zoom) * 180) / Math.PI : K.fov + (K.reducedMotion || ed.on ? 0 : (P.sprint && v > 5 ? (P.flying ? 9 : 7) : 0) + (P.glide ? 8 : 0) + (s.effects.has('swift') ? 4 : 0) - s.pull * 12)
    if (Math.abs(cam.fov - wide) > 0.05) { cam.fov += (wide - cam.fov) * Math.min(1, dt * (spy || cam.fov < 40 ? 16 : zoom > 1.01 ? 22 : 9)); cam.updateProjectionMatrix() }
    this.holding(dt, bob * 2, amp, !this.view && !ed.on && !spy)
  }
  /** What the hands do in front of the camera. */
  private holding(dt: number, bob: number, amp: number, show: boolean) {
    const P = this.p, b = P.body, s = this.survive, L = this.lightAt(b.x, b.y + 1.5 * P.S, b.z), u = s.using
    this.hand.update(dt, { ids: [P.glide && this.inv.held?.id === 'glider' ? '-' : this.inv.held?.id ?? '', this.inv.off?.id ?? ''], bob, amp, light: L, use: u?.kind ?? '', pull: s.pull, cool: hud.combat ? s.ready : 1, shrunk: this.tiny.look, gun: { up: this.guns.up, kick: this.guns.kicked, load: this.guns.load, run: P.sprint && P.speed > 3, scoped: this.guns.scoped }, show: show && !hud.hidden && !s.dead && !s.asleep })
  }
  /** The view gets a little wider the faster a vehicle goes. */
  private lens(dt: number) { const cam = this.r.camera, r = this.pilot.rig, v = r ? Math.hypot(...r.v) : 0, Z = this.zoom, wide = Z > 1.01 ? (2 * Math.atan(Math.tan((this.settings.fov * Math.PI) / 360) / Z) * 180) / Math.PI : this.settings.fov + (this.settings.reducedMotion ? 0 : Math.min(10, Math.max(0, v - 8) * 0.35)); if (Math.abs(cam.fov - wide) > 0.05) { cam.fov += (wide - cam.fov) * Math.min(1, dt * 4); cam.updateProjectionMatrix() } }
  private interact(dt: number) {
    const s = this.survive, on = hud.screen === 'none' && !s.dead && !s.asleep && !hud.loading && !this.pilot.outside, w = this.session.world
    this.hit = on ? this.aim(this.reach, true) : null
    this.target = on ? this.cast.target(this.mode === 'survival' ? 3.2 : 5 * this.scale * this.p.size ** 0.8) : null
    this.banner = on && hud.locked && (this.p.crouch || this.crouchOn) ? this.flags.aim({ x: this.p.body.x, y: this.p.eye, z: this.p.body.z }, this.p.forward(), this.reach) : null
    if (this.banner && ((this.hit && this.hit.dist < this.banner.dist - 0.35) || (this.target && this.target.dist < this.banner.dist))) this.banner = null
    this.flags.mark(hud.hidden ? null : this.banner?.key ?? null, this.settings.colorblind ? 0xffd000 : 0xffffff)
    const h = this.hit, t = this.target && (!h || this.target.dist <= h.dist) ? this.target : null, key = h && !t && !this.banner && hud.locked ? `${h.x},${h.y},${h.z},${h.state},${this.tiny.framing}${isBits(h.state) ? `,${Math.floor(h.px * 16)},${Math.floor(h.py * 16)},${Math.floor(h.pz * 16)}` : ''}` : ''
    if (key !== this.outlineKey) {
      this.outlineKey = key; this.clearOutline()
      if (h && key && !this.tiny.framing) { const S = this.settings; this.outline = outlineFor(h.state, connectMask(w.get, h.x, h.y, h.z, h.state), S.colorblind ? 0xffd000 : S.contrast ? 0xffffff : 0x0c0e14, S.contrast || S.colorblind); this.outline.position.set(h.x, h.y, h.z); this.r.root.add(this.outline) }
      hud.look = h ? this.tiny.name(h) : ''
    }
    hud.want = on ? this.workshop.hint || this.workshop.plans.text : ''
    if (this.banner) hud.look = 'Take down'; else if (hud.look === 'Take down') hud.look = h ? this.tiny.name(h) : ''
    this.tiny.outline(h, !!key); this.tiny.hide(hud.hidden)
    if (this.outline) { this.outline.visible = !hud.hidden; if (h) this.fix(this.outline, h.x, h.y, h.z) }
    hud.aim = !!t
    const act = on && hud.locked
    s.hold(dt, act && this.mouse[1]); this.guns.update(dt, act && !this.pilot.busy, this.mouse[0], this.mouse[1])
    if (this.mode === 'survival') { if (act && this.mouse[0] && !t && !this.banner) s.digging(dt, h); else s.stopDig() }
    for (const i of [0, 1]) if (this.mouse[i] && act) { this.repeat[i] -= dt; if (this.repeat[i] <= 0) { if (i) this.right(false); else this.left(false) } }
  }
  /** Puts a helper line or shape at a place that may be on something that moves. */
  fix(o: THREE.Object3D, x: number, y: number, z: number) { const r = this.session.rigs.at(x, z); if (r) { o.position.set(...r.real(x, y, z)); o.quaternion.set(...r.O) } else { o.position.set(x, y, z); o.quaternion.identity() } }
  private clearOutline() { if (this.outline) { this.outline.removeFromParent(); this.outline.geometry.dispose(); (this.outline.material as THREE.Material).dispose(); this.outline = null } }
  private ui(now: number) {
    const avg = this.frames.reduce((a, b) => a + b, 0) / this.frames.length, P = this.p, b = P.body, s = this.session, S = P.S
    if (ed.on && this.outline) { this.clearOutline(); this.outlineKey = '' }
    if (ed.on) this.tiny.stale(true)
    hud.fps = Math.round(1 / avg)
    hud.pos = [Math.floor(b.x), Math.floor(b.y), Math.floor(b.z)]; hud.heading = ((((-P.yaw * 180) / Math.PI) % 360) + 360) % 360
    hud.place = biomes[this.stream.biomeAt(hud.pos[0], hud.pos[2])]?.name ?? ''
    hud.unsaved = s.unsaved; if (s.unsaved && hud.saved === 'saved') hud.saved = ''
    hud.cool = this.survive.ready; hud.using = this.survive.using?.kind ?? ''
    if (this.settings.showCompass || hud.screen === 'map') hud.points = this.ways.filter((p) => !p.off).map((p) => ({ name: p.name, color: p.color, dist: Math.hypot(p.x - b.x, p.z - b.z), angle: (((Math.atan2(p.x - b.x, -(p.z - b.z)) * 180) / Math.PI - hud.heading + 540) % 360) - 180 }))
    if (hud.debug.length) {
      const i = this.r.stats, L = this.lightAt(b.x, b.y + 1, b.z)
      hud.debug = [`Brickbound · ${hud.fps} fps (${(avg * 1000).toFixed(1)} ms) · graphics ${this.r.gpuMs ? this.r.gpuMs.toFixed(1) + ' ms' : '?'} · game ${this.work.toFixed(1)} ms${this.ease[0] || this.ease[1] ? ` · eased ${this.ease.join('/')}` : ''}`, `Block ${hud.pos.join(' ')} · chunk ${hud.pos[0] >> 5} ${hud.pos[1] >> 5} ${hud.pos[2] >> 5} · facing ${['north', 'east', 'south', 'west'][Math.round(hud.heading / 90) % 4]}`, `${hud.place || 'Superflat'} · hour ${this.hour().toFixed(1)} · ${s.env.weather}`, `Chunks ${i.chunks} · draws ${i.calls} · triangles ${(i.tris / 1000).toFixed(0)}k · columns ${s.world.cols.size}`, `Light sky ${Math.round(L[0] * 15)} lamp ${Math.round(L[1] * 15)} · creatures ${this.cast.mobs.size}`, `${s.hosting ? 'Running this room' : `Connected ${s.relayed ? 'through the relay' : 'directly'} · ${s.players.get(s.pid)?.ping ?? 0} ms`} · ${s.players.size} here`, hud.look ? `Looking at ${hud.look}` : '', this.gpu.slice(0, 60)]
    }
    const e = this.r.camera.position, under = this.fluid(e) === 1
    if (hud.screen !== 'pause') sound.ambient(this.hour(), this.r.u.uRain.value * (this.r.weather === 'clear' ? 0 : 1), this.lightAt(b.x, b.y + 1.5 * S, b.z)[0], this.r.weather === 'snow', under)
    if (this.mode === 'survival' || this.map.fresh) this.mine = true
    this.keep()
    if (++this.slow % 10 === 0) { this.roster(); if (this.ways.some((w) => w.grave)) this.graves() }
    if (now - this.inputAt < 60000) this.active += 0.18
    if (now - this.pulseT > 60500) void this.pulse()
    this.tune(avg, now)
  }
  /** Trades sharpness and distance for speed when this computer falls behind, and takes it back when there is room. */
  private tuneT = 0
  private easedAt = 0
  private tune(avg: number, now: number) {
    if (++this.tuneT < 16 || document.hidden || hud.loading || COVERS.has(hud.screen) || !this.settings.dynamic || this.frames.length < 60 || now - this.began < 9000 || !document.hasFocus()) return
    this.tuneT = 0
    const fps = 1 / avg, max = this.settings.fpsLimit || 60, full = 1000 / Math.min(60, max), gpu = this.r.gpuMs, [p, d] = this.ease
    if (fps < Math.min(42, max * 0.72)) {
      // Fewer pixels help a graphics card that is too slow; a computer busy with everything else needs less to draw.
      const pixels = gpu ? gpu > avg * 600 : this.work < avg * 500 && p <= d + 1, n = fps < 24 ? 2 : 1
      if (pixels ? p < SHARP.length - 1 : d >= REACH.length - 1) this.ease = [Math.min(SHARP.length - 1, p + n), d]; else this.ease = [p, Math.min(REACH.length - 1, d + n)]
    } else if (fps > max * 0.95 && (p || d) && now - this.easedAt > (gpu ? 15000 : 45000) && gpu < full * 0.6 && this.work < full * 0.6) this.ease = d >= p ? [p, d - 1] : [p - 1, d]
    if (p !== this.ease[0] || d !== this.ease[1]) { this.easedAt = now; localStorage.setItem('bb-ease-' + this.settings.preset, this.ease.join()); this.setQuality() }
  }
  private async pulse() {
    this.pulseT = performance.now()
    if (guest) return
    const r = await rpc('bb_pulse', { p_game: this.gid, p_active: this.active > 12 }).catch(() => null)
    this.active = 0
    if (r?.earned) { hud.earned = r.earned; hud.earnedAt = Date.now(); if (r.earned > 1) sound.ui('coin') }
  }

  // ------------------------------------------------------------ pictures
  private snap(w: number, h: number) { const a = this.hand.group.visible, o = this.outline?.visible; this.hand.group.visible = false; if (this.outline) this.outline.visible = false; this.editor.helpers(false); const u = this.r.capture(w, h, this.time); this.hand.group.visible = a; if (this.outline) this.outline.visible = !!o; this.editor.helpers(true); return u }
  /** What helps to understand a bug report. */
  report() { const s = this.session, b = this.body; return { position: [b.x, b.y, b.z].map(Math.floor).join(' '), world: `${s.def.type}${s.def.type === 'standard' ? ` seed ${s.def.seed}` : ''} scale ${s.def.scale}`, mode: this.mode, fps: hud.fps, graphics: `${this.settings.preset} ${this.settings.quality.viewDistance} m`, players: s.players.size, host: s.hosting ? 'yes' : 'no', holding: this.inv.held?.id ?? '', gpu: this.gpu.slice(0, 80) } }
  screenshot() { const a = document.createElement('a'); a.href = this.snap(1920, 1080); a.download = `brickbound-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.jpg`; a.click(); sound.ui('shutter'); toast('Screenshot saved') }
  async thumbnail() { if (this.rank < 2) return toast('Only owners can set the thumbnail'); sound.ui('shutter'); try { await rpc('bb_set_thumb', { p_game: this.gid, p_data: this.snap(640, 360) }); toast('This is now the game thumbnail') } catch (e) { toast((e as Error).message) } }
  /** The first save of a game without a picture takes one. It then stays until an owner replaces it. */
  private async autoThumb() { const g = this.session.game; if (seat || this.rank < 1 || g.thumb_rev || document.hidden || this.dead || !this.shown || this.r.haze < this.r.q.viewDistance * 0.5) return; g.thumb_rev = 1; await rpc('bb_set_thumb', { p_game: this.gid, p_data: this.snap(640, 360), p_auto: true }).catch(() => {}) }

  async leave() { if (hud.screen === 'inventory') this.closeInv(); this.keep(true); this.unlock(); hud.loading = 'Saving…'; void this.map.store(); await Promise.race([this.session.leave(), new Promise((r) => setTimeout(r, 8000))]).catch(() => {}); this.onLeave() }
  dispose() {
    if (this.dead) return
    if (this.ready) { this.keep(true); void this.autoThumb() }
    this.dead = true; cancelAnimationFrame(this.raf); this.off.forEach((f) => f()); this.unlock(); void this.session.leave().catch(() => {})
    this.map.dispose(); this.arms.dispose(); this.nuke.dispose(); this.gadgets.dispose(); this.screens.dispose(); this.trails.dispose(); this.bilge.dispose(); this.workshop.dispose(); this.motion.dispose(); this.editor.dispose(); this.survive.dispose(); this.cast.dispose(); this.hand.dispose(); this.stream.stop(); this.worker.terminate(); this.r.dispose(); sound.quiet()
    if (!guest) void rpc('bb_pulse', { p_game: null }).catch(() => {})
    resetHud()
  }
}
/** Colours of the latest gravestone on the map, and of those before it. */
const GRAVE = ['#ff5a4f', '#8f98a8']
export const WAY = ['#f5c04f', '#5dc98a', '#7cb8f5', '#ee6c3f', '#c58af0', '#ff7a9a', '#55d6cf', '#ffffff']
