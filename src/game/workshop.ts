import { BOXES, byKey, boxesOf, connectMask, defOf, DIR6, HUE, noseOf, noseState, pinOf, pinState, rotateState, SIGNAL, SOLID, stateOf, variantOf } from '../content/blocks'
import { COLORS } from '../content/flags'
import { machineOf } from '../content/machines'
import { REACH } from '../factory/arm'
import { AROUND, KEEPERS } from '../factory/keep'
import { BELT, formOf } from '../factory/belts'
import { DOES, useOf } from '../factory/uses'
import { BatchBuilder, keyPos, posKey } from '../engine/world'
import { bond, DIR, gather, loose, MOST, setBond, WIDEST } from '../motion/gather'
import { groupOf, MOVERS, moverDir } from '../motion/groups'
import { add, clamp, mul, sub, type V3 } from '../motion/math'
import type { Rig } from '../motion/rigs'
import { mock, survey, tons, type Survey } from '../motion/survey'
import type { Cfg, Meta } from '../net/codec'
import { gunName, readGun, unpack } from '../weapons/guns'
import { SWIVEL } from '../weapons/pose'
import { FORMS, HEARS, INS, OUTS, SAYS } from '../works/forms'
import { isOn, LOGIC, SENSES } from '../works/logic'
import { Cables, type Net } from '../works/nets'
import { trackOf } from '../works/movers'
import { CHARGE, TANK, type Kind } from '../works/power'
import type { Hit } from '../engine/physics'
import { sound } from './audio'
import { readNuke, YIELDS } from '../weapons/nuke'
import { noseAt } from '../weapons/arms'
import { about, barrelOf, FULL } from '../weapons/barrel'
import { SIZES } from '../weapons/design'
import { BUSY } from '../works/works'
import type { Game } from './game'
import { hud, toast } from './hud.svelte'
import { Marks } from './marks'
import { Plans } from './plans'
import { usable } from '../net/use'
import { breakCells } from './placing'
import { copyRig } from '../works/copies'
import { copyRegion, SKIP, type Clip } from './editor/ops'

/** Machines whose window only opens with an empty hand or the wrench, so that one can build on them. */
const ARM = byKey.get('arm')!.id
const QUIET = new Set(['shaft', 'pipe', 'power_cable', 'cable_bundle', 'gearbox', 'wheel', 'flap', 'battery', 'solar_panel', 'tank', 'generator', 'motor', 'rail_truck', 'burner', 'coupling', 'plow', 'steam_engine', 'combustion_engine', 'headlight', 'belt', 'chute'])
/** What a cable of each color looks like while it carries a signal. */
export const HUES = COLORS.map((c) => { const n = parseInt(c.hex.slice(1), 16), up = (v: number) => Math.round(v + (255 - v) * (c.key === 'black' || c.key === 'gray' ? 0.5 : 0.22)); return '#' + [n >> 16, (n >> 8) & 255, n & 255].map((v) => up(v).toString(16).padStart(2, '0')).join('') })
export interface View { title: string; lines: { name: string; value: string; part?: number }[]; notes: Survey['notes'] }

/** Everything one does to machines by hand: their windows, glue, links, the wrench, and the overlay that shows how a build will fare. */
export class Workshop {
  marks: Marks
  plans: Plans
  /** Where a link starts, and which output. */
  from: { k: number; out: number } | null = null
  private glue: { a: V3; b: V3; join: number } | null = null
  private view: Cables; private t = 0; private nets = new Set<Net>()
  private judged: { id: string; s: Survey; at: number } | null = null
  constructor(private g: Game) {
    this.marks = new Marks(g.r); this.plans = new Plans(g)
    this.view = new Cables(() => g.session.world)
  }
  private get w() { return this.g.session.world }
  private get s() { return this.g.session }
  private rigOf(k: number): Rig | null { const p = keyPos(k); return this.s.rigs.at(p[0], p[2]) ?? null }
  /** Blocks changed: cables lie differently now. */
  change(b: Parameters<Cables['change']>[0]) { this.view.change(b); this.judged = null; this.plans.change() }
  reset() { this.view.clear(); this.judged = null; this.plans.reset() }

  // ------------------------------------------------------------ windows
  /** Opens the window of a machine, if it has one. */
  open(h: { x: number; y: number; z: number; state: number }, sure = false): boolean {
    const d = defOf(h.state), key = d.key, k = posKey(h.x, h.y, h.z)
    if (!FORMS[key] && key !== 'logic' && key !== 'sensor' && key !== 'helm' && key !== 'rail_switch' && key !== 'blueprint_table') return false
    if (!sure && QUIET.has(key) && this.g.inv.held) return false
    if (!sure && key === 'crank') return false
    if (!sure && key === 'belt' && this.s.works.belts.loaded(k)) { this.s.send({ t: 'grab', k }); sound.ui('pop'); this.g.swing(); return true }
    if (key === 'rail_switch') { if (sure || this.g.inv.held) return false; this.s.send({ t: 'use', x: h.x, y: h.y, z: h.z }); return true }
    if (!sure && key === 'coupling') { this.s.send({ t: 'use', x: h.x, y: h.y, z: h.z }); return true }
    if (key === 'nuke') { this.g.nukeAt(k); return true }
    if (!this.s.can) { toast('Only builders can change this'); return true }
    if (key === 'headlight' && !sure) return false
    hud.machine = { k, key, x: h.x, y: h.y, z: h.z }; this.g.open('machine'); sound.ui('click'); this.outline(); return true
  }
  cfg(k: number): Cfg { const c = this.s.meta.get(this.whole(k))?.cfg ?? {}, s = this.w.get(...keyPos(k)); return s >> 6 === BELT && formOf(s) ? { ...c, form: String(formOf(s)) } : c }
  /** The breech that counts of the four that close a wide tube. */
  private whole(k: number) { const p = keyPos(k); if (defOf(this.w.get(...p)).key !== 'breech') return k; const b = barrelOf(this.w, ...p); return 'main' in b ? b.main : k }
  /** All of a belt runs at one speed; how a piece of it leans belongs to the block. */
  private saveBelt(k: number, c: Cfg) {
    if ('form' in c) { const p = keyPos(k), s = this.w.get(...p), b = new BatchBuilder(this.w); b.set(...p, (s & ~12) | (Number(c.form ?? 0) << 2)); this.g.commit(b.build(this.w), 'turn') }
    if ('speed' in c) this.g.commit(new Map(), 'settings', this.s.works.belts.whole(k).map((q) => { const { cfg, ...rest } = this.s.meta.get(q) ?? {}, n: Cfg = { ...cfg, speed: c.speed }; if (c.speed === undefined) delete n.speed; return [q, Object.keys(n).length ? { ...rest, cfg: n } : Object.keys(rest).length ? rest : null] }))
  }
  /** Screens that make up one picture have one setting. */
  private saveScreens(k: number, c: Cfg) {
    const cells = this.g.screens.joined(k).cells, n: Cfg = { ...this.g.screens.cfg(cells) }; for (const [q, v] of Object.entries(c)) if (v === undefined || v === '') delete n[q]; else n[q] = v
    this.g.commit(new Map(), 'settings', cells.map((q) => { const { cfg: _, ...rest } = this.s.meta.get(q) ?? {}; return [q, Object.keys(n).length ? { ...rest, cfg: n } : Object.keys(rest).length ? rest : null] }))
  }
  /** Writes settings down. Those that are left at their usual value are not kept. */
  save(k: number, c: Cfg) {
    k = this.whole(k); if (defOf(this.w.get(...keyPos(k))).key === 'screen') return this.saveScreens(k, c); if (this.w.get(...keyPos(k)) >> 6 === BELT) return this.saveBelt(k, c)
    const m = this.s.meta.get(k), n: Cfg = { ...m?.cfg }; for (const [q, v] of Object.entries(c)) if (v === undefined || v === '') delete n[q]; else n[q] = v
    const { cfg: _, ...rest } = m ?? {}, out: Meta | null = Object.keys(n).length ? { ...rest, cfg: n } : Object.keys(rest).length ? rest : null
    this.g.commit(new Map(), 'settings', [[k, out]]); this.judged = null; this.outline()
  }
  /** Shows what the open window is about. */
  private outline() {
    const m = hud.machine; this.marks.around('group', null); this.marks.around('ship', null); if (!m) return
    const r = this.rigOf(m.k), at = r ? () => this.rigOf(m.k) : null
    if (MOVERS.has(m.key)) { const g = this.group(m.k); if (g.length) this.marks.around('group', g, '#ffd35a', () => { const kid = this.kid(m.k); return kid ?? this.rigOf(m.k) }) }
    if (m.key === 'helm' && !r) { const f = this.found([m.x, m.y, m.z]); this.marks.around('ship', f.cells, f.over ? '#ff6a5a' : '#7dffb0') } else if (m.key === 'helm') this.marks.around('ship', null)
    this.marks.around('one', [m.k], '#ffffff', at)
  }
  private kid(k: number) { for (const r of this.s.rigs) if (r.at === k) return r; return null }
  /** What a mover would take along. */
  group(k: number): number[] { const kid = this.kid(k); if (kid) { const c = this.s.rigs.of(kid); return Array.from({ length: c.n }, (_, i) => posKey(...c.pos(i))) } const p = keyPos(k), s = this.w.get(...p), t = this.cfg(k), d = moverDir(s), key = defOf(s).key, o = Number(t.t ?? 0), plate = key === 'piston' || key === 'slider' ? add(add(p as V3, d), mul(d, Math.round(o))) : undefined; return groupOf(this.w, this.s.meta, ...(p as V3), s, plate as V3 | undefined, Number(t.n ?? 0)).cells }
  private found(at: V3) { return gather(this.w, this.s.meta, [at]) }
  /** Judges the vehicle a helm stands on, or would make. */
  judge(k: number): Survey | null {
    const r = this.rigOf(k), S = this.s, root = r && S.rigs.root(r), id = root ? `r${root.id}` : `h${k}`, now = performance.now()
    if (this.judged && this.judged.id === id && now - this.judged.at < (root ? 500 : 2500)) return this.judged.s
    let s: Survey | null = null
    if (root) { const P = S.works.power; s = survey(this.w, S.meta, S.rigs, root, S.works.drive(root), (q) => ([0, 1] as Kind[]).some((i) => (P.net(q, i)?.parts.length ?? 0) > 1)) }
    else { const f = this.found(keyPos(k) as V3); if (f.over) return null; const m = mock(this.w, S.meta, f.cells, f.box); s = survey(m.w, m.meta, m.rigs, m.r) }
    this.judged = { id, s, at: now }; return s
  }
  /** Why a helm cannot be launched here, or nothing. */
  trouble(k: number): string { const p = keyPos(k) as V3; if (this.s.game.rules.vehicles === false) return 'Vehicles are turned off in this world.'; if (this.w.scale !== 1) return 'Vehicles need full-size blocks. In this world everything is smaller.'; const f = this.found(p); return f.over === 'many' ? `More than ${MOST.toLocaleString('en')} blocks hang together here. Part it from its surroundings with the Glue Brush.` : f.over === 'wide' ? `It is more than ${WIDEST} blocks across. Part it from its surroundings with the Glue Brush.` : f.cells.length < 2 ? 'Build something around the helm first.' : '' }
  launch(k: number, name: string) { const p = keyPos(k); this.s.send({ t: 'rig', op: 'launch', x: p[0], y: p[1], z: p[2], ...(name ? { name } : {}) }); this.g.resume(); sound.ui('pop') }
  /** Takes a copy of a vehicle, launched or not, to be saved under a name. */
  saveRig(k: number) {
    const r = this.rig(k); let c: Clip | null
    if (r) c = copyRig(this.s, r); else { const f = this.found(keyPos(k) as V3); if (f.over) return; const set = new Set(f.cells), b = f.box; c = copyRegion(this.w, this.s.meta, { min: [b[0], b[1], b[2]], max: [b[3] - 1, b[4] - 1, b[5] - 1] }); let i = 0; const at = new Map(c.meta); for (let y = b[1]; y < b[4]; y++) for (let z = b[2]; z < b[5]; z++) for (let x = b[0]; x < b[3]; x++, i++) if (!set.has(posKey(x, y, z))) { c.data[i] = SKIP; at.delete(i) } c.meta = [...at] }
    if (!c) { toast('Something on it stands crooked. Let it come to rest first'); return }
    this.plans.save(c)
  }
  rig(k: number) { const r = this.rigOf(k); return r ? this.s.rigs.root(r) : null }
  send(op: string, k: number, o: Record<string, unknown> = {}) { const r = this.rig(k); if (r) this.s.send({ t: 'rig', op, id: r.id, ...o }) }

  // ------------------------------------------------------------ what a machine is doing
  about(k: number): View {
    const S = this.s, W = S.works, p = keyPos(k), s = this.w.get(...p), d = defOf(s), key = d.key, c = this.cfg(k), m = S.meta.get(k), l: View['lines'] = [], v = W.val(k), pc = (x: number) => `${Math.round(x)}%`
    if (v !== undefined && (HEARS.has(key) || SAYS.has(key))) l.push({ name: 'Signal', value: `${Math.round(v * 10) / 10}` })
    if (HUE[d.id] >= 0) { const n = this.netAt(k); if (n) l.push({ name: 'Signal', value: `${Math.round(this.level(n) * 10) / 10}` }) }
    if (key === 'logic') l.push({ name: 'Does', value: LOGIC[String(c.fn ?? 'and')]?.name ?? '' }); if (key === 'sensor') l.push({ name: 'Watches', value: SENSES[String(c.what ?? 'player')]?.name ?? '' }); if (key === 'radio') l.push({ name: c.mode === 'receive' ? 'Receives on' : 'Sends on', value: String(c.ch ?? '1') })
    if (MOVERS.has(key)) { const n = this.group(k).length, t = trackOf(key, c), kid = this.kid(k), at = kid ? kid.t : Number(c.t ?? 0); l.push({ name: 'Carries', value: n ? `${n} block${n > 1 ? 's' : ''}` : 'nothing yet' }); if (t.mode !== 'spin') l.push({ name: 'Stands at', value: `${Math.round(at * 10) / 10}${key === 'hinge' || key === 'hub' ? '°' : ''}` }) }
    for (const kind of [0, 1] as Kind[]) { const n = W.power.net(k, kind); if (!n || (!n.need && !n.give && key !== 'shaft' && key !== 'power_cable')) continue; l.push({ name: kind ? 'Current' : 'Turning', value: n.give ? `gives ${Math.round(n.give)}, wants ${Math.round(n.need)}` : n.need ? `nothing gives any, wants ${Math.round(n.need)}` : 'still', part: n.need ? clamp(n.give / n.need, 0, 1) : n.give ? 1 : 0 }) }
    if (key === 'steam_engine') l.push({ name: 'Fire', value: W.free ? 'never goes out' : (m?.fire ?? 0) > 0 ? `${Math.ceil(m!.fire!)} seconds left` : 'out. Put coal into a chest beside it' })
    if (key === 'combustion_engine') l.push({ name: 'Fuel', value: W.free ? 'never runs out' : W.power.find(k, 'fuel') !== null ? 'in the tank' : 'none. Join it to a tank' })
    if (key === 'tank') l.push({ name: 'Holds', value: m?.tank?.[1] ? `${Math.round(m.tank[1] * 10) / 10} of ${TANK} buckets of ${m.tank[0]}` : 'nothing', part: (m?.tank?.[1] ?? 0) / TANK })
    if (key === 'centrifuge') { let n = 0; for (const e of DIR6) if (defOf(this.w.get(p[0] + e[0], p[1] + e[1], p[2] + e[2])).key === 'centrifuge') n++; l.push({ name: 'Beside it', value: n ? `${n} more, ${Math.round((Math.min(1.6, 1 + n * 0.15) - 1) * 100)}% faster` : 'no other centrifuge' }) }
    if (key === 'reactor') { const T = m?.fire ?? 0; l.push({ name: 'Heat', value: `${Math.round(T)} of 100${T > 58 ? '. Too hot!' : ''}`, part: T / 100 }, { name: 'Water', value: W.free ? 'never runs out' : W.power.find(k, 'water') !== null ? 'in the tank' : 'none. Join it to a tank' }) }
    if (key === 'nuke') { const n = readNuke(m?.shell), a = n && c.armed; if (n) l.push({ name: 'Bomb', value: YIELDS[n.kind].name }, { name: 'Now', value: a ? 'armed' : 'safe' }) }
    if (key === 'battery') l.push({ name: 'Charge', value: W.free ? 'always full' : pc(((m?.tank?.[1] ?? 0) / CHARGE) * 100), part: W.free ? 1 : (m?.tank?.[1] ?? 0) / CHARGE })
    if (key === 'breech') {
      const b = barrelOf(this.w, ...p); if (!('main' in b)) l.push({ name: '', value: b.why }); else {
        const set = Number(S.meta.get(b.main)?.cfg?.n), n = set >= 1 ? Math.min(6, set) : Math.max(1, b.safe), a = about(b, n), at = W.val(b.main + BUSY), kin = SIZES[b.size]
        l.push({ name: 'Cannon', value: `${kin}, ${b.len} blocks long` }, { name: 'Walls', value: `${a.wall}. ${b.safe ? `Stand ${b.safe} of 6 charges` : 'Too weak for any powder'}` }, { name: 'Reaches', value: `${Math.round(a.range / 5) * 5} blocks on flat ground, with ${n} ${n === 1 ? 'charge' : 'charges'}` }, { name: 'Strays', value: `${Math.round(a.stray * 100 * 10) / 10} blocks over a distance of 100` })
        if (n > b.safe) l.push({ name: '', value: `This much powder bursts the tube` }); if (b.len < FULL[b.size]) l.push({ name: '', value: `A longer tube shoots farther and straighter, up to ${FULL[b.size]} blocks` })
        l.push({ name: 'Loading', value: at === undefined || at >= 100 ? 'ready to fire' : at >= 90 && !W.free ? `needs a ${kin.toLowerCase()} shell and blast powder` : 'loading', part: at === undefined ? 1 : Math.max(0, at) / 100 })
      }
    }
    if (key === 'hardpoint') { const n = noseAt(S, W, k), r = this.rigOf(k), dir = ['east', 'west', 'up', 'down', 'south', 'north'][DIR6.findIndex((q) => q[0] === n[0] && q[1] === n[1] && q[2] === n[2])], c0 = (m?.items ?? []).filter((e) => e).length; l.push({ name: 'Carries', value: c0 ? `${c0}` : 'nothing yet' }, { name: 'They point', value: r && !c.nose ? 'ahead' : dir }, { name: '', value: 'The driver or gunner lets go of one with the right mouse button. Joined to a signal, only the signal does.' }) }
    if (key === 'keeper') {
      const most = this.g.rules.areakeepers ?? KEEPERS, all = W.keepers.all().filter((q) => q === k || !W.keepers.off(q)), i = all.indexOf(k)
      l.push({ name: 'Now', value: W.keepers.off(k) ? 'asleep, because of a signal' : i < most ? 'keeps this land awake' : 'asleep' }, { name: 'At work', value: `${Math.min(most, all.filter((q) => !W.keepers.off(q)).length)} of ${most} in this world` }); if (i >= most && !W.keepers.off(k)) l.push({ name: '', value: 'The oldest ones go first. An owner can allow more in the world settings, or with /gamerule areakeepers.' })
    }
    if (key === 'arm') {
      const id = m?.items?.[0]?.[0] ?? '', u = useOf(id); l.push({ name: 'Does', value: u ? DOES[u] : 'nothing with this' }, { name: 'Now', value: v !== undefined && Math.abs(v) < 0.5 ? 'stopped by a signal' : W.power.share(k) < 0.02 ? 'waits for power' : W.val(k + BUSY) ? 'at work' : 'has nothing to do' })
      if (u === 'carry' && !this.places(k, 'take') && !this.places(k, 'put')) l.push({ name: '', value: 'Choose where it puts things. Without a place to take them from it picks up what lies on the ground.' })
    }
    if (key === 'gun_mount') { const e = m?.items?.[0], q = readGun(e?.[0]), u = unpack(e?.[2]), z = m?.items?.[1]; l.push({ name: 'Holds', value: q ? gunName(q) : 'no gun yet. Use it with one in your hand' }); if (q && q.act !== 't') l.push({ name: 'Rounds', value: W.free ? 'never runs out' : `${u.n} loaded${z ? `, ${z[1]} beside them` : ''}` }); l.push({ name: '', value: 'Whoever sits in the gunner’s seat aims and fires it, or else the driver.' }) }
    if (key === 'radar' || key === 'sonar') { const q = W.scopes.live(k), D = q ? q.l.map((b) => Math.round(Math.hypot(...sub(b.p, S.rigs.real(p[0] + 0.5, p[1] + 0.5, p[2] + 0.5) as V3)))).sort((a, b) => a - b) : []; l.push({ name: 'Finds', value: !q ? 'nothing without current' : D.length ? `${D.length}, the nearest ${D[0]} blocks away` : key === 'sonar' && !W.wet(k) ? 'nothing. It has to be under water' : 'nothing right now' }) }
    if (key === 'screen') { const j = this.g.screens.joined(k), n = this.g.screens.sources('camera', j.cells).length; if (j.cells.length > 1) l.push({ name: 'Size', value: `${j.w} × ${j.h} screens` }); if (this.g.screens.mode(j.cells) === 'cam') l.push({ name: 'Cameras', value: n ? `${n}` : 'none. Link one to it' }) }
    if (key === 'targeting') { const n = (m?.links ?? []).length, to = [c.mobs !== false && 'creatures that attack', c.animals && 'wild creatures', c.people && 'players', c.craft && 'vehicles', c.shells && 'shells'].filter(Boolean).join(', '); l.push({ name: 'Looks for', value: to || 'nothing' }, { name: 'Works', value: n ? `${n} linked ${n === 1 ? 'thing' : 'things'}` : 'a gun mount beside it' }, { name: 'Now', value: W.val(k + SWIVEL) ? 'has found something' : 'sees nothing' }); if (S.game.rules.turrets === 'off') l.push({ name: '', value: 'Turrets are off in this world' }) }
    return { title: d.name, lines: l, notes: [] }
  }
  /** What the overlay says, with whatever is looked at or driven. */
  watch(): View | null {
    const g = this.g, h = g.hit, S = this.s, seat = g.pilot.rig, r = seat ? S.rigs.root(seat) : h ? S.rigs.at(h.x, h.z) ?? null : null
    const one = h && !seat && (machineOf.has(defOf(h.state).key) || FORMS[defOf(h.state).key] || HUE[h.state >> 6] >= 0) ? this.about(posKey(h.x, h.y, h.z)) : null, root = r ? S.rigs.root(r) : null
    let j: Survey | null = null
    if (root && root.kind === 'craft') { const c = S.rigs.of(root); if (c.n) j = this.judge(posKey(...c.pos(0))) } else if (h && defOf(h.state).key === 'helm') j = this.judge(posKey(h.x, h.y, h.z))
    if (!one && !j) return null
    this.shown = j
    return { title: one?.title ?? root?.name ?? 'Vehicle', lines: [...(one?.lines ?? []), ...(j ? [{ name: 'Weight', value: `${tons(j.kg)}, ${j.n.toLocaleString('en')} blocks` }] : [])], notes: j?.notes ?? [] }
  }
  private shown: Survey | null = null
  private scheme(j: Survey) {
    const r = Math.max(0.18, Math.min(0.5, Math.max(...j.size) * 0.025)), M = this.marks; M.ball(j.com, r, '#ff5a4a'); if (j.lift) { M.ball(j.lift, r, '#5ab4ff'); M.line(j.com, [j.com[0], j.lift[1], j.com[2]], '#ff5a4a') }
    for (const t of j.thrust) M.arrow(t.at, mul(t.dir, Math.max(1.5, j.size[2] * 0.2)), '#ffd35a')
    const q = j.line; if (q) { const e = 0.4, c: V3[] = [[Math.min(q.x0, q.x1) - e, q.y, Math.min(q.z0, q.z1) - e], [Math.max(q.x0, q.x1) + e, q.y, Math.min(q.z0, q.z1) - e], [Math.max(q.x0, q.x1) + e, q.y, Math.max(q.z0, q.z1) + e], [Math.min(q.x0, q.x1) - e, q.y, Math.max(q.z0, q.z1) + e]]; for (let i = 0; i < 4; i++) M.line(c[i], c[(i + 1) & 3], '#4ad8ff') }
  }

  // ------------------------------------------------------------ cables
  private netAt(k: number): Net | null { const p = keyPos(k), s = this.w.get(...p); for (let f = 0; f < 6; f++) if (s & (1 << f)) return this.view.net(k, f) ?? null; return null }
  /** What a net carries, as far as one can tell from what leads into it. */
  level(n: Net): number {
    let v = 0
    for (const e of n.ends) {
      const s = this.w.get(...keyPos(e.k)), d = defOf(s), c = this.cfg(e.k), out = (c.ports as Record<string, [number, number]> | undefined)?.out; let x = 0
      if (d.shape === 'lever' || d.shape === 'button') x = variantOf(s) & 8 ? 100 : 0
      else if (d.key === 'logic') { if (out ? (out[0] < 0 || out[0] === e.side) && (out[1] < 0 || out[1] === n.hue) : noseOf(variantOf(s)) === e.side) x = this.s.works.val(e.k) ?? 0 }
      else if (d.key === 'sensor' || (d.key === 'radio' && c.mode === 'receive')) x = this.s.works.val(e.k) ?? 0
      if (Math.abs(x) > Math.abs(v)) v = x
    }
    return v
  }
  /** Cells of cables near the camera that carry a signal: place, face, arms and how strong. */
  glowing: { at: V3; size: V3; hue: number; r: Rig | null }[] = []
  private look() {
    const e = this.g.r.camera.position, w = this.w, out: Workshop['glowing'] = [], R = 12, seen = new Map<Net, number>()
    const scan = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r: Rig | null) => { for (let y = Math.max(0, y0); y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const s = w.get(x, y, z); if (!s || HUE[s >> 6] < 0) continue; const k = posKey(x, y, z); for (let f = 0; f < 6; f++) if (s & (1 << f)) { const n = this.view.net(k, f); if (!n) continue; let v = seen.get(n); if (v === undefined) seen.set(n, (v = this.level(n))); if (!isOn(v) || out.length > 1200) continue; for (const b of boxesOf((s & ~63) | (1 << f), connectMask(w.get, x, y, z, s))) out.push({ at: [x + (b[0] + b[3]) / 32, y + (b[1] + b[4]) / 32, z + (b[2] + b[5]) / 32], size: [(b[3] - b[0]) / 16, (b[4] - b[1]) / 16, (b[5] - b[2]) / 16], hue: HUE[s >> 6], r }) } } }
    const X = Math.floor(e.x), Y = Math.floor(e.y), Z = Math.floor(e.z); scan(X - R, Y - 8, Z - R, X + R, Y + 8, Z + R, null)
    for (const r of this.s.rigs) { this.s.rigs.of(r); const m = r.middle(); if (Math.hypot(m[0] - e.x, m[1] - e.y, m[2] - e.z) > r.radius + R) continue; const p = r.local(e.x, e.y, e.z).map(Math.floor), b = r.box; scan(Math.max(b[0], p[0] - R), Math.max(b[1], p[1] - R), Math.max(b[2], p[2] - R), Math.min(b[3] - 1, p[0] + R), Math.min(b[4] - 1, p[1] + R), Math.min(b[5] - 1, p[2] + R), r) }
    this.glowing = out
  }

  // ------------------------------------------------------------ tools
  /** Returns whether the click was used up. */
  tool(id: string, button: number, h: Hit | null, fresh: boolean): boolean {
    if (id === 'tool:glue') { if (!fresh) return true; if (!this.s.can) return true; const at = h ?? null; if (!at) return true; if (this.g.p.crouch) { this.free(at); return true } this.glue = { a: [at.x, at.y, at.z], b: [at.x, at.y, at.z], join: button === 2 ? 1 : -1 }; return true }
    if (id === 'tool:wrench') { if (!fresh || !h) return true; const at = posKey(h.x, h.y, h.z); if (this.s.can && this.s.meta.get(at)?.hurt && (button !== 2 || !this.open(h, true))) { this.s.send({ t: 'mend', k: at }); this.g.swing(); return true } if (button === 2) { if (!this.open(h, true)) this.turn(h) } else this.turn(h); return true }
    if (id === 'tool:link') { if (fresh && h) this.link(h, button); return true }
    return false
  }
  /** Turns a block a step further. */
  private turn(h: Hit) {
    const s = h.state, d = defOf(s), v = variantOf(s), m = machineOf.get(d.key); let n = s
    if (d.key === 'rail') n = stateOf(d.id, (v + 1) % (SOLID[this.w.get(h.x, h.y - 1, h.z)] ? 10 : 6))
    else if (d.key === 'rail_switch') n = stateOf(d.id, (v & 3) === 3 ? (v & ~3) ^ 8 : v + 1)
    else if (d.key === 'logic') { let i = noseOf(v); for (let j = 0; j < 6; j++) { i = (i + 1) % 6; if (i >> 1 !== (v & 7) >> 1) { const q = noseState(v, i); if (q !== v) { n = stateOf(d.id, q); break } } } }
    else if (d.key === 'hinge') { const p = pinOf(v), f = v & 7, q = pinState(f, [0, 1, 2].find((a) => a !== p && a !== f >> 1) ?? p); n = q !== v && (v & 8) === 0 ? stateOf(d.id, q) : stateOf(d.id, (f + 1) % 6) }
    else if (d.key === 'chute') n = stateOf(d.id, (v & ~7) | [1, 3, 3, 4, 5, 0][v & 7])
    else if (d.key === 'belt' && this.g.p.crouch) n = s & 8 ? s & ~12 : s + 4
    else if (m?.turns === 'dir') n = stateOf(d.id, (v & ~7) | ((v & 7) + 1) % 6)
    else if (m?.turns === 'axis') n = stateOf(d.id, (v & ~3) | ((v & 3) + 1) % 3)
    else n = rotateState(s)
    if (n === s) { toast('That looks the same from every side'); return }
    if (breakCells(this.w, h.x, h.y, h.z).length > 1) { toast('That cannot be turned in place'); return }
    const b = new BatchBuilder(this.w); b.set(h.x, h.y, h.z, n)
    if (this.g.commit(b.build(this.w), 'turn')) { sound.block(d.sound, 'place', this.at(h)); this.g.swing() }
  }
  at(h: { x: number; y: number; z: number }) { const p = this.s.rigs.real(h.x + 0.5, h.y + 0.5, h.z + 0.5); return { x: p[0], y: p[1], z: p[2] } }
  /** Takes all glue off a block. */
  private free(h: Hit) { const l = new Map<number, Meta | null>(), M = this.over(l); for (let d = 0; d < 6; d++) if (bond(M, h.x, h.y, h.z, d)) for (const [k, m] of setBond(M, h.x, h.y, h.z, d, 0)) l.set(k, m); if (l.size && this.g.commit(new Map(), 'glue', [...l])) { sound.ui('click'); toast('Glue removed'); this.seenT = 0 } }
  private over(l: Map<number, Meta | null>) { const base = this.s.meta; return { get: (k: number) => (l.has(k) ? l.get(k) ?? undefined : base.get(k)) } as unknown as typeof base }
  private spread() {
    const q = this.glue!; this.glue = null; this.marks.around('box', null)
    const lo = q.a.map((v, i) => Math.min(v, q.b[i])) as V3, hi = q.a.map((v, i) => Math.max(v, q.b[i])) as V3, size = (hi[0] - lo[0] + 1) * (hi[1] - lo[1] + 1) * (hi[2] - lo[2] + 1), l = new Map<number, Meta | null>(), M = this.over(l), w = this.w; let n = 0
    if (size > 8000) { toast('That is too large to do at once'); return }
    const inside = (x: number, y: number, z: number) => x >= lo[0] && y >= lo[1] && z >= lo[2] && x <= hi[0] && y <= hi[1] && z <= hi[2]
    for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) for (let x = lo[0]; x <= hi[0]; x++) {
      if (!loose(w.get(x, y, z))) continue
      for (let d = 0; d < 6; d++) {
        const [i, j, k] = DIR[d], X = x + i, Y = y + j, Z = z + k; if (!loose(w.get(X, Y, Z))) continue
        const both = inside(X, Y, Z), want = q.join > 0 ? (both || size === 1 ? 1 : null) : both ? null : -1; if (want === null || (both && d & 1) || bond(M, x, y, z, d) === want) continue
        for (const [e, m] of setBond(M, x, y, z, d, want as -1 | 1)) l.set(e, m); n++
      }
    }
    if (!n) { toast(q.join > 0 ? 'Already glued' : 'Already parted'); return }
    if (this.g.commit(new Map(), 'glue', [...l])) { sound.block('cloth', 'place', this.at({ x: q.b[0], y: q.b[1], z: q.b[2] })); toast(q.join > 0 ? `Glued ${n} side${n > 1 ? 's' : ''}` : `Parted ${n} side${n > 1 ? 's' : ''}`); this.seenT = 0; this.g.swing(); this.judged = null }
  }
  private outs(k: number): [string, string][] { const s = this.w.get(...keyPos(k)), d = defOf(s); return OUTS[d.key] ?? [['', d.shape === 'lever' || d.shape === 'button' ? 'on and off' : 'its value']] }
  private ins(s: number): [string, string][] { return INS[defOf(s).key] ?? [['', '']] }
  private says(s: number) { const d = defOf(s); return d.shape === 'button' || d.shape === 'lever' || SAYS.has(d.key) }
  private hears(s: number) { const d = defOf(s); return usable(s) && !BOXED.has(d.key) || d.key === 'tnt' || HEARS.has(d.key) || SIGNAL[d.id] && machineOf.has(d.key) }
  private link(h: Hit, button: number) {
    const k = posKey(h.x, h.y, h.z), s = h.state, f = this.from
    if (button === 0 && f) { this.from = null; this.told(); return }
    if (!f) { if (!this.says(s)) { toast('Start with something that gives a signal: a button, lever, sensor, seat or logic block'); return } this.from = { k, out: 0 }; sound.ui('click'); this.told(); return }
    if (f.k === k) { const n = this.outs(k).length; f.out = (f.out + 1) % (n + 1); if (f.out === n) this.from = null; sound.ui('click'); this.told(); return }
    const spot = defOf(this.w.get(...keyPos(f.k))).key === 'arm' && f.out < 2
    if (spot) { this.choosing = { k: f.k, what: f.out ? 'put' : 'take' }; this.chosen(2, h); this.choosing = null; this.told(); return }
    if (!this.hears(s)) { if (this.says(s)) { this.from = { k, out: 0 }; sound.ui('click'); this.told() } else toast('That does not listen to signals'); return }
    const a = this.rigOf(f.k), b = this.rigOf(k), same = a && b && this.s.rigs.root(a) === this.s.rigs.root(b), p = this.at(h), o = this.at(posOf(f.k))
    if (!same && Math.hypot(p.x - o.x, p.y - o.y, p.z - o.z) > 32) { toast('Too far away. Links reach 32 blocks; use a radio for more'); return }
    const m = this.s.meta.get(f.k) ?? {}, leaf = breakCells(this.w, h.x, h.y, h.z).map((c) => posKey(c[0], c[1], c[2])), out = this.outs(f.k)[f.out][0], ins = this.ins(s), links = [...(m.links ?? [])], ends = links.map((_, i) => m.ends?.[i] ?? ['', '']) as [string, string][]
    // Clicking again goes through the inputs, and then takes the link away.
    const at = links.findIndex((q, i) => leaf.includes(q) && ends[i][0] === out), now = at < 0 ? -1 : ins.findIndex((q) => q[0] === ends[at][1]), next = now + 1; let said = ''
    if (next >= ins.length) { links.splice(at, 1); ends.splice(at, 1); said = 'Unlinked' }
    else { if (at >= 0) ends[at] = [out, ins[next][0]]; else { if (links.length >= 48) { toast('That is as many links as it can have'); return } links.push(leaf[0]); ends.push([out, ins[next][0]]) } said = ins.length > 1 ? `Linked to: ${ins[next][1]}` : 'Linked' }
    const { links: _, ends: __, ...rest } = m, plain = ends.every((e) => !e[0] && !e[1]), n: Meta = { ...rest, ...(links.length ? { links, ...(plain ? {} : { ends }) } : {}) }
    this.g.commit(new Map(), 'link', [[f.k, Object.keys(n).length ? n : null]]); sound.ui('pop'); toast(said); this.g.swing(); this.told()
  }
  private told() { const f = this.from; if (!f) { hud.link = null; return } const o = this.outs(f.k), m = this.s.meta.get(f.k); hud.link = { count: m?.links?.length ?? 0, from: defOf(this.w.get(...keyPos(f.k))).name, out: o.length > 1 ? o[f.out][1] : '', more: o.length > 1 } }
  /** Somebody is choosing where an arm takes things from, or where it puts them. */
  choosing: { k: number; what: 'take' | 'put' } | null = null
  get hint() { const c = this.choosing; return c ? `Right-click ${c.what === 'take' ? 'what it takes things from' : 'where it puts things'}: chests, machines, belts or chutes. Left-click when you are done` : '' }
  choose(k: number, what: 'take' | 'put') { this.choosing = { k, what }; this.seenT = 0 }
  chosen(button: number, h: Hit | null) {
    const c = this.choosing!, p = keyPos(c.k); if (button === 0 || this.w.get(...p) >> 6 !== ARM) { this.choosing = null; sound.ui('click'); return }
    if (!h) return; const key = defOf(h.state).key
    if (key === 'grave' || (!BOXES.has(key) && key !== 'belt' && key !== 'chute') || posKey(h.x, h.y, h.z) === c.k) { toast('Choose a chest, a machine, a belt or a chute'); return }
    const a = this.at({ x: p[0], y: p[1], z: p[2] }), b = this.at(h); if (Math.hypot(a.x - b.x, a.y + 0.5 - b.y, a.z - b.z) > REACH + 1.4) { toast(`Too far away. It reaches ${REACH} blocks`); return }
    const m = this.s.meta.get(c.k) ?? {}, q = posKey(h.x, h.y, h.z), links = [...(m.links ?? [])], ends = links.map((_, i) => m.ends?.[i] ?? ['', '']) as [string, string][], at = links.findIndex((l, i) => l === q && ends[i][0] === c.what)
    if (at >= 0) { links.splice(at, 1); ends.splice(at, 1) } else { if (links.length >= 48) return; links.push(q); ends.push([c.what, '']) }
    const { links: _, ends: __, ...rest } = m; this.g.commit(new Map(), 'link', [[c.k, { ...rest, ...(links.length ? { links, ends } : {}) }]]); sound.ui('pop'); this.g.swing(); this.seenT = 0
    toast(at >= 0 ? 'Not this one any more' : c.what === 'take' ? 'It takes things from here' : 'It puts things here')
  }
  /** How many places an arm has been given. */
  places(k: number, what: string) { const m = this.s.meta.get(k); return m?.links?.filter((_, i) => m.ends?.[i]?.[0] === what).length ?? 0 }
  forget(k: number, what: string) { const m = this.s.meta.get(k); if (!m?.links) return; const i = m.links.map((_, j) => j).filter((j) => m.ends?.[j]?.[0] !== what), { links, ends, ...rest } = m; this.g.commit(new Map(), 'link', [[k, { ...rest, ...(i.length ? { links: i.map((j) => links![j]), ends: i.map((j) => ends?.[j] ?? ['', '']) as [string, string][] } : {}) }]]) }
  drop() { this.choosing = null; if (this.from) { this.from = null; hud.link = null } if (this.glue) { this.glue = null; this.marks.around('box', null) } }

  // ------------------------------------------------------------ every frame
  private seenT = 0; private bonds: { a: V3; b: V3; on: boolean; k: number }[] = []; private viewT = 0; private groupKey = ''
  update(dt: number) {
    const g = this.g, held = g.inv.held?.id ?? '', h = g.hit, M = this.marks, hide = hud.hidden || g.editing
    M.group.visible = !hide; this.plans.update(dt)
    if ((this.t -= dt) <= 0) { this.t = 0.2; if (!document.hidden) this.look() }
    if (hud.machine && hud.screen !== 'machine' && hud.screen !== 'nuke') { hud.machine = null; M.around('one', null); M.around('ship', null); M.around('group', null) }
    this.turnCrank(dt)
    // ---- glue
    if (this.glue) {
      if (h && !g.p.crouch) this.glue.b = [h.x, h.y, h.z]
      const q = this.glue, lo = q.a.map((v, i) => Math.min(v, q.b[i])), hi = q.a.map((v, i) => Math.max(v, q.b[i])), size = [0, 1, 2].map((i) => hi[i] - lo[i] + 1), id = lo.concat(hi).join()
      if (this.boxId !== id) { this.boxId = id; const cells: number[] = []; if (size[0] * size[1] * size[2] < 9000) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) for (let x = lo[0]; x <= hi[0]; x++) cells.push(posKey(x, y, z)); M.around('box', cells, q.join > 0 ? '#ffd35a' : '#ff6a5a', () => this.s.rigs.at(q.a[0], q.a[2]) ?? null) }
      if (!g.mouseDown(q.join > 0 ? 1 : 0) || held !== 'tool:glue') { this.boxId = ''; if (held === 'tool:glue') this.spread(); else { this.glue = null; M.around('box', null) } }
    }
    if (held === 'tool:glue') {
      if ((this.seenT -= dt) <= 0) { this.seenT = 0.35; this.bondsNear(); const id = h ? posKey(h.x, h.y, h.z) + '' : ''; if (id !== this.groupKey) { this.groupKey = id; const gl = h && this.s.meta.get(+id)?.g; if (h && gl && gl & 63) { const f = gather(this.w, this.s.meta, [[h.x, h.y, h.z]], { glued: true, most: 2000 }); M.around('glued', f.cells, '#ffd35a', () => this.s.rigs.at(h.x, h.z) ?? null) } else M.around('glued', null) } }
      for (const q of this.bonds) { const r = this.rigOf(q.k), a = r ? r.real(...q.a) : q.a, b = r ? r.real(...q.b) : q.b; M.line(a, b, q.on ? '#ffd35a' : '#ff5a4a') }
    } else if (this.groupKey) { this.groupKey = ''; M.around('glued', null) }
    // ---- the land an Area Keeper keeps awake
    if (h && defOf(h.state).key === 'keeper') {
      const c = this.at(h), x0 = ((Math.floor(c.x) >> 5) - AROUND) * 32, z0 = ((Math.floor(c.z) >> 5) - AROUND) * 32, n = (AROUND * 2 + 1) * 32, on = !!(h.state & 63), col = on ? '#ffd35a' : '#8a8f98', q: V3[] = [[x0, 0, z0], [x0 + n, 0, z0], [x0 + n, 0, z0 + n], [x0, 0, z0 + n]]
      for (let i = 0; i < 4; i++) { const a = q[i], b = q[(i + 1) % 4]; for (const y of [-1, 0, 1, 2, 4, 7, 11]) M.line([a[0], c.y + y, a[2]], [b[0], c.y + y, b[2]], col); for (let j = 0; j < 3; j++) { const X = a[0] + ((b[0] - a[0]) * j) / 3, Z = a[2] + ((b[2] - a[2]) * j) / 3; M.line([X, c.y - 24, Z], [X, c.y + (j ? 11 : 40), Z], col) } }
    }
    // ---- links
    if (held === 'tool:link') {
      const f = this.from, e = g.r.camera.position
      const wire = (k: number, bright: boolean) => { const m = this.s.meta.get(k); if (!m?.links) return; const a = this.at(posOf(k)); m.links.forEach((t, i) => { const b = this.at(posOf(t)), out = f && f.k === k ? this.outs(k)[f.out][0] : null; M.line([a.x, a.y, a.z], [b.x, b.y, b.z], bright ? ((m.ends?.[i]?.[0] ?? '') === out ? '#ffd35a' : '#8a7a40') : '#4a8ab0') }) }
      if (f) { if (!this.says(this.w.get(...keyPos(f.k)))) this.drop(); else { wire(f.k, true); const a = this.at(posOf(f.k)); M.ball([a.x, a.y, a.z], 0.14, '#ffd35a') } }
      for (const k of this.s.works.finds.at.keys()) { if (f?.k === k || !this.s.meta.get(k)?.links) continue; const a = this.at(posOf(k)); if (Math.hypot(a.x - e.x, a.y - e.y, a.z - e.z) < 24) wire(k, false) }
    }
    // ---- overlay
    const on = !hide && (hud.overlay || held === 'tool:wrench')
    if (on) { if ((this.viewT -= dt) <= 0) { this.viewT = 0.25; this.shown = null; hud.view = hud.screen === 'none' ? this.watch() : null } if (this.shown) this.scheme(this.shown) } else if (hud.view) { hud.view = null; this.shown = null }
    if (hud.screen === 'machine' && hud.machine?.key === 'helm') { const j = this.judge(hud.machine.k); if (j) this.scheme(j) }
    M.draw()
  }
  private boxId = ''
  private bondsNear() {
    const e = this.g.r.camera.position, out: Workshop['bonds'] = []
    for (const [k, m] of this.s.meta) { if (!m.g) continue; const p = keyPos(k), c: V3 = [p[0] + 0.5, p[1] + 0.5, p[2] + 0.5], q = this.s.rigs.real(...c); if (Math.hypot(q[0] - e.x, q[1] - e.y, q[2] - e.z) > 14) continue; for (let d = 0; d < 6; d++) { const on = !!(m.g & (1 << d)), off = !!(m.g & (64 << d)); if ((!on && !off) || (on && d & 1)) continue; const v = DIR6[d] as unknown as V3; if (on) out.push({ a: c, b: add(c, v), on, k }); else { const f = add(c, mul(v, 0.5)), u = v[1] ? ([1, 0, 0] as V3) : ([0, 1, 0] as V3), t: V3 = [v[1] * u[2] - v[2] * u[1], v[2] * u[0] - v[0] * u[2], v[0] * u[1] - v[1] * u[0]]; for (const s of [1, -1]) out.push({ a: add(f, add(mul(u, 0.25), mul(t, 0.25 * s))), b: add(f, add(mul(u, -0.25), mul(t, -0.25 * s))), on, k }) } if (out.length > 1500) { this.bonds = out; return } } }
    this.bonds = out
  }
  // ------------------------------------------------------------ cranks
  private crank = 0; private crankT = 0
  /** Held down on a crank: tells the host now and then that it is still being turned. */
  private turnCrank(dt: number) {
    const g = this.g, h = g.hit, on = !!h && defOf(h.state).key === 'crank' && g.mouseDown(1) && hud.screen === 'none' && !g.pilot.busy, k = on ? posKey(h!.x, h!.y, h!.z) : 0
    if (!on) { if (this.crank) { this.s.send({ t: 'crank', k: this.crank, on: 0 }); this.crank = 0 } return }
    if (k !== this.crank) { if (this.crank) this.s.send({ t: 'crank', k: this.crank, on: 0 }); this.crank = k; this.crankT = 0 }
    if ((this.crankT -= dt) <= 0) { this.crankT = 0.5; this.s.send({ t: 'crank', k, on: 1 }); g.survive.tire(0.05); g.swing() }
  }
  dispose() { this.plans.dispose(); this.marks.dispose() }
}
const BOXED = new Set(['chest', 'chest2', 'barrel', 'furnace', 'furnace_lit', 'craft', 'loom'])
const posOf = (k: number) => { const p = keyPos(k); return { x: p[0], y: p[1], z: p[2] } }
