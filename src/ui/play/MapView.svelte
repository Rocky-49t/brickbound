<script lang="ts">
  // The large map, with private waypoints beside it.
  import { onMount } from 'svelte'
  import { WAY, type Game } from '../../game/game'
  import { hud } from '../../game/hud.svelte'
  import type { Auto } from '../../motion/autopilot'
  import type { Waypoint } from '../../net/codec'
  import type { Mark } from '../../game/map'
  import { PACE } from '../../motion/autopilot'
  import ColorPicker from '../ColorPicker.svelte'
  import Icon from '../Icon.svelte'
  import { drawMarks, drawPeril } from './marks'
  let { game }: { game: Game } = $props()
  let el: HTMLCanvasElement, box: HTMLElement, zoom = $state(2 / game.scale), x = $state(game.body.x), z = $state(game.body.z), at = $state<[number, number] | null>(null), adding = $state<null | { id: number; x: number; y: number; z: number; name: string; color: string }>(null), mixing = $state(false), sharing = $state(-1), to = $state<string[]>([]), placed: [number, number, Mark][] = []
  let drag: null | { x: number; z: number; px: number; py: number; moved: boolean } = null
  // The route of a vehicle: places on the map that its autopilot goes to.
  const works = game.session.works, craft = game.session.rigs.get(hud.route) ?? (game.pilot.leads ? game.pilot.rig : null), kind = craft ? works.drive(craft).kind : 'none'
  let routing = $state(!!hud.route && !!craft), auto = $state.raw<Auto>((craft?.cfg.auto as Auto) ?? {}); hud.route = 0
  const told = (o: Auto) => { if (!craft) return; auto = { ...auto, ...o }; if (auto.on && !auto.to?.length) auto = { ...auto, on: false, route: false }; if ((auto.i ?? 0) >= (auto.to?.length ?? 0)) auto = { ...auto, i: 0 }; works.setAuto(craft, auto) }
  const go = (on: boolean) => { if (!craft) return; works.switchAuto(craft, on, { ...auto, route: on || auto.route, ...(on ? { i: 0 } : {}) }); auto = craft.cfg.auto as Auto }
  const spotName = (q: [number, number]) => hud.ways.find((w) => Math.hypot(w.x - q[0], w.z - q[1]) < 3)?.name ?? `${q[0]}, ${q[1]}`
  function lines(g: CanvasRenderingContext2D, W: number, H: number, s: number, k: number) {
    const l = auto.to ?? [], P = (X: number, Z: number): [number, number] => [W / 2 + (X - x) * s, H / 2 + (Z - z) * s], m = craft!.middle(), i = auto.on && auto.route ? auto.i ?? 0 : 0; if (!l.length) return
    g.save(); g.lineWidth = 2.2 * k; g.strokeStyle = '#ffd35a'; g.lineJoin = 'round'; g.setLineDash([6 * k, 5 * k]); g.beginPath(); g.moveTo(...P(m[0], m[2])); g.lineTo(...P(l[i][0] + 0.5, l[i][1] + 0.5)); g.stroke(); g.setLineDash([])
    g.beginPath(); l.forEach((q, n) => { const p = P(q[0] + 0.5, q[1] + 0.5); if (n) g.lineTo(...p); else g.moveTo(...p) }); if (auto.loop && l.length > 2) g.closePath(); g.stroke()
    l.forEach((q, n) => { const p = P(q[0] + 0.5, q[1] + 0.5); g.beginPath(); g.arc(...p, 9 * k, 0, 7); g.fillStyle = n === i && auto.on ? '#ffd35a' : '#20242f'; g.fill(); g.lineWidth = 2 * k; g.stroke(); g.fillStyle = n === i && auto.on ? '#20242f' : '#fff'; g.font = `700 ${11 * k}px ${getComputedStyle(document.body).fontFamily}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(n + 1), p[0], p[1] + 0.5 * k) }); g.restore()
  }
  const others = $derived(hud.players.filter((p) => !p.me))
  const places = $derived(hud.ways.filter((w) => !w.grave)), graves = $derived(hud.ways.filter((w) => w.grave).sort((a, b) => b.grave! - a.grave!)), far = (w: Waypoint) => Math.round(Math.hypot(w.x - hud.pos[0], w.y - hud.pos[1], w.z - hud.pos[2])).toLocaleString('en')
  onMount(() => {
    hud.ways = [...game.waypoints]
    const t = setInterval(() => {
      const d = Math.min(2, devicePixelRatio), W = Math.round(box.clientWidth * d), H = Math.round(box.clientHeight * d), g = el.getContext('2d')!
      if (el.width !== W || el.height !== H) { el.width = W; el.height = H }
      g.fillStyle = '#1a1e28'; g.fillRect(0, 0, W, H)
      game.map.draw(g, W, H, x, z, zoom * d); drawPeril(g, W, H, x, z, zoom * d, 0, game, d * 1.25, game.nuke.aim); placed = drawMarks(g, W, H, x, z, zoom * d, 0, adding ? [...game.marks().filter((m) => m.id !== adding!.id), { x: adding.x + 0.5, z: adding.z + 0.5, color: adding.color, name: adding.name || 'Here', kind: 'way', id: 0 }] : game.marks(), { names: true, k: d * 1.25 }); if (craft && (routing || auto.on)) { auto = (craft.cfg.auto as Auto) ?? auto; lines(g, W, H, zoom * d, d * 1.1) }
    }, 60)
    return () => clearInterval(t)
  })
  const spot = (e: MouseEvent): [number, number] => { const r = el.getBoundingClientRect(); return [x + ((e.clientX - r.left) / r.width - 0.5) * (box.clientWidth / zoom), z + ((e.clientY - r.top) / r.height - 0.5) * (box.clientHeight / zoom)] }
  const ground = (X: number, Z: number) => { const w = game.session.world; if (!w.has(X, Z)) { const g = game.stream.generator(); return g ? Math.max(g.terrain.sea, Math.round(g.terrain.height(X, Z))) + 1 : 64 } let y = 383; while (y > 0 && !w.get(X, y, Z)) y--; return y + 1 }
  function wheel(e: WheelEvent) { e.preventDefault(); const [a, b] = spot(e), n = Math.max(0.12, Math.min(12, zoom * (e.deltaY < 0 ? 1.25 : 0.8))); x = a + (x - a) * (zoom / n); z = b + (z - b) * (zoom / n); zoom = n }
  function down(e: PointerEvent) { if (e.button) return; el.setPointerCapture(e.pointerId); drag = { x, z, px: e.clientX, py: e.clientY, moved: false } }
  function move(e: PointerEvent) { at = spot(e); if (drag) { const r = el.getBoundingClientRect(), k = box.clientWidth / r.width; if (Math.hypot(e.clientX - drag.px, e.clientY - drag.py) > 4) drag.moved = true; x = drag.x - ((e.clientX - drag.px) * k) / zoom; z = drag.z - ((e.clientY - drag.py) * k) / zoom } }
  const fresh = (X: number, y: number, Z: number) => { mixing = false; adding = { id: 0, x: X, y, z: Z, name: '', color: WAY[places.length % WAY.length] } }
  const change = (w: Waypoint) => { mixing = false; sharing = -1; adding = { id: w.id, x: w.x, y: w.y, z: w.z, name: w.name, color: w.color } }
  /** While a waypoint is being made or changed, a click on the map puts it there. */
  const shift = (e: MouseEvent) => { const [a, b] = spot(e), X = Math.floor(a), Z = Math.floor(b); if (adding) adding = { ...adding, x: X, y: ground(X, Z), z: Z }; else fresh(X, ground(X, Z), Z) }
  function up(e: PointerEvent) {
    const d = drag; drag = null
    if (!d || d.moved || e.button) return
    if (adding) return shift(e)
    const r = el.getBoundingClientRect(), k = el.width / r.width, X = (e.clientX - r.left) * k, Y = (e.clientY - r.top) * k, hit = placed.filter((q) => q[2].id && Math.hypot(q[0] - X, q[1] - Y) < 14 * k)[0], w = hit && hud.ways.find((q) => q.id === hit[2].id)
    if (routing) { const [a, b] = spot(e), l = auto.to ?? []; if (l.length < 40) told({ to: [...l, w ? [w.x, w.z] : [Math.floor(a), Math.floor(b)]] }); return }
    if (w) change(w)
  }
  const here = () => { const b = game.body; fresh(Math.floor(b.x), Math.floor(b.y), Math.floor(b.z)) }
  const add = (e: SubmitEvent) => {
    e.preventDefault(); if (!adding) return
    const { id, name, color } = adding, [X, Y, Z] = [adding.x, adding.y, adding.z].map((v) => Math.round(+v || 0))
    if (id) game.setWay(id, { name: name.trim().slice(0, 30) || 'Marked place', x: X, y: Y, z: Z, color }); else game.addWay(name, X, Y, Z, color)
    adding = null
  }
  const send = (w: Waypoint, who: string[]) => { game.shareWay(w, who); sharing = -1; to = [] }
  const jump = (w: { x: number; y: number; z: number }) => { game.goTo(w); game.resume() }
</script>
{#snippet row(w: Waypoint)}<div class="w" class:off={w.off}><button class="ic eye" role="switch" aria-checked={!w.off} aria-label="Show {w.name}" data-tip={w.off ? 'Show' : 'Hide'} onclick={() => game.setWay(w.id, { off: w.off ? undefined : true })}><i class:grave={w.grave} style="background:{w.off ? 'transparent' : w.color};border-color:{w.color}"></i></button><button class="nm" data-tip="{far(w)} blocks away{w.from ? `, shared by ${w.from}` : ''}" onclick={() => { x = w.x; z = w.z }}><span class="cut"><b>{w.name}</b><small class="dim num">{w.x}, {w.y}, {w.z}</small></span></button>
      {#if game.jumps}<button class="ic" aria-label="Go to {w.name}" data-tip="Go there" onclick={() => jump(w)}><Icon name="blink" size={16} /></button>{/if}{#if others.length}<button class="ic" aria-label="Share {w.name}" aria-expanded={sharing === w.id} data-tip="Share" onclick={() => { to = []; sharing = sharing === w.id ? -1 : w.id }}><Icon name="share" size={16} /></button>{/if}{#if !w.grave}<button class="ic" aria-label="Change {w.name}" data-tip="Change" onclick={() => change(w)}><Icon name="edit" size={16} /></button>{/if}<button class="ic" aria-label="Delete {w.name}" data-tip="Delete" onclick={() => game.removeWay(w.id)}><Icon name="trash" size={16} /></button>
      {#if sharing === w.id}<div class="to">{#if others.length > 1}<button class="btn small" onclick={() => send(w, ['*'])}>Everyone here</button>{/if}{#each others as p}<button class="btn small" class:on={to.includes(p.name)} aria-pressed={to.includes(p.name)} onclick={() => (others.length === 1 ? send(w, [p.name]) : (to = to.includes(p.name) ? to.filter((n) => n !== p.name) : [...to, p.name]))}>{p.name}</button>{/each}{#if to.length}<button class="btn main small" onclick={() => send(w, to)}>Share with {to.length}</button>{/if}</div>{/if}</div>{/snippet}
<div class="veil v" role="presentation" onmousedown={(e) => e.target === e.currentTarget && game.resume()}><div class="card win" role="dialog" aria-label="Map">
  <div class="view" bind:this={box}><canvas bind:this={el} onwheel={wheel} onpointerdown={down} onpointermove={move} onpointerup={up} oncontextmenu={(e) => { e.preventDefault(); shift(e) }} class:aim={!!adding || routing}></canvas>
    <span class="pos num">{at ? `${Math.floor(at[0])}, ${Math.floor(at[1])}` : ''}</span><span class="tools"><button class="btn small" aria-label="Zoom in" onclick={() => (zoom = Math.min(12, zoom * 1.5))}><Icon name="plus" size={16} /></button><button class="btn small" aria-label="Zoom out" onclick={() => (zoom = Math.max(0.12, zoom / 1.5))}><Icon name="minus" size={16} /></button><button class="btn small" aria-label="Center on me" data-tip="Center on me" onclick={() => { x = game.body.x; z = game.body.z }}><Icon name="compass" size={16} /></button></span></div>
  <div class="side"><div class="spread"><h2>{routing ? `Route of ${craft?.name || 'the vehicle'}` : 'Waypoints'}</h2><button class="btn small" aria-label="Close" onclick={() => game.resume()}><Icon name="close" size={16} /></button></div>
    {#if routing}
      <p class="dim">Click the map, or one of your waypoints, for each place it should go to. {kind === 'air' ? 'At the last place it circles.' : 'At the last place it stops.'}</p>
      <div class="ways">{#each auto.to ?? [] as q, n}<div class="w stop"><b class="num">{n + 1}</b><span class="nm">{spotName(q)}</span><button class="ic" aria-label="Take place {n + 1} out" data-tip="Take it out" onclick={() => told({ to: auto.to!.filter((_, i) => i !== n) })}><Icon name="close" size={16} /></button></div>{/each}</div>
      {#if auto.to?.length}<label class="check"><input type="checkbox" checked={!!auto.loop} onchange={(e) => told({ loop: e.currentTarget.checked || undefined })} />Go round and round</label>
        <label class="f"><span>Speed</span><input class="num" type="number" min="1" max="45" value={auto.v ?? PACE[kind]} onchange={(e) => told({ v: Math.max(1, Math.min(45, Number(e.currentTarget.value) || PACE[kind])) })} /></label>
        {#if kind === 'air' || kind === 'heli' || kind === 'ship'}<label class="f"><span>Height</span><input class="num" type="number" min="1" max="380" value={auto.y ?? Math.round((craft?.middle()[1] ?? 80) + (craft?.still || works.drive(craft!).grounded ? 40 : 0))} onchange={(e) => told({ y: Math.max(1, Math.min(380, Number(e.currentTarget.value) || 100)) })} /></label>{/if}{/if}
      <div class="row">{#if auto.on}<button class="btn main small" onclick={() => go(false)}>Stop</button>{:else}<button class="btn main small" disabled={!auto.to?.length} onclick={() => go(true)}>Start</button>{/if}<button class="btn small" disabled={!auto.to?.length} onclick={() => told({ to: [], i: 0 })}>Clear</button><button class="btn small" onclick={() => (routing = false)}>Waypoints</button></div>
    {:else}
    {#if craft && !adding}<button class="btn" onclick={() => (routing = true)}><Icon name="path" size={16} />Route for {craft.name || 'the vehicle'}</button>{/if}
    {#if adding}<form class="stack add" onsubmit={add}><!-- svelte-ignore a11y_autofocus --><input autofocus bind:value={adding.name} maxlength="30" placeholder="Name this place" aria-label="Name" /><div class="cols">{#each WAY as c}<button type="button" class:on={adding.color === c} style="background:{c}" aria-label="Color {c}" onclick={() => (adding!.color = c)}></button>{/each}</div>
      <button type="button" class="btn small" class:on={mixing} aria-expanded={mixing} onclick={() => (mixing = !mixing)}><i class="sw" style="background:{adding.color}"></i>Any color</button>{#if mixing}<ColorPicker bind:value={adding.color} label="Color of the waypoint" />{/if}
      <div class="xyz">{#each ['x', 'y', 'z'] as k}<label>{k.toUpperCase()}<input type="number" bind:value={(adding as any)[k]} /></label>{/each}</div><span class="dim">Click the map to put it somewhere else.</span><div class="row"><button class="btn main small">Save</button><button type="button" class="btn small" onclick={() => (adding = null)}>Cancel</button></div></form>
    {:else}<button class="btn" onclick={here}><Icon name="pin" size={16} />Mark where I am</button><p class="dim">Right-click anywhere on the map to mark that place. Only you see your waypoints.</p>{/if}
    <div class="ways">{#each places as w (w.id)}{@render row(w)}{/each}
      {#if graves.length}<div class="spread gh"><h3>Gravestones</h3>{#if graves.length > 1}<button class="btn small" onclick={() => { const on = graves.slice(1).some((g) => !g.off); for (const g of graves.slice(1)) game.setWay(g.id, { off: on || undefined }) }}>{graves.slice(1).some((g) => !g.off) ? 'Hide old' : 'Show old'}</button>{/if}</div>{#each graves as w (w.id)}{@render row(w)}{/each}{/if}</div>{/if}</div>
</div></div>
<style>
  .v { position: absolute; z-index: 20; padding: 14px; } .win { width: min(1120px, 100%); height: min(700px, 100%); display: grid; grid-template-columns: minmax(0, 1fr) 316px; overflow: hidden; } .view { position: relative; min-width: 0; min-height: 0; } canvas { position: absolute; inset: 0; width: 100%; height: 100%; cursor: grab; touch-action: none; } canvas:active { cursor: grabbing; } canvas.aim { cursor: crosshair; } .pos { position: absolute; left: 10px; bottom: 9px; color: #fff; text-shadow: 0 1px 2px #000; pointer-events: none; font-weight: 600; font-size: 0.86rem; } .tools { position: absolute; right: 10px; bottom: 12px; display: grid; gap: 7px; }
  .side > .spread { flex-wrap: nowrap; } .side h2 { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .side { padding: 15px; display: flex; flex-direction: column; gap: 12px; min-height: 0; } .ways { overflow: auto; display: grid; gap: 4px; align-content: start; flex: 1; } .w { display: flex; align-items: center; flex-wrap: wrap; border-radius: var(--r-s); } .w:hover { background: var(--card-2); } .nm { flex: 1; min-width: 0; display: flex; align-items: center; gap: 10px; text-align: left; padding: 6px 8px; } .eye i { display: block; width: 15px; height: 15px; border-radius: 4px; border: 2px solid; } .eye .grave { border-radius: 8px 8px 2px 2px; } .off .nm { opacity: 0.55; } .gh { padding: 10px 6px 3px; } .gh h3 { font-size: 0.92rem; color: var(--soft); } .sw { width: 16px; height: 16px; border-radius: 4px; } .xyz { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; } .xyz label { display: grid; gap: 2px; font-size: 0.78rem; color: var(--soft); } .xyz input { min-height: 32px; padding: 4px 7px; min-width: 0; } p { font-size: 0.86rem; } .nm span { display: grid; } .nm b { font-weight: 600; overflow: hidden; text-overflow: ellipsis; } .ic { padding: 7px 5px; color: var(--soft); } .ic:hover { color: var(--text); } .to { width: 100%; display: flex; flex-wrap: wrap; gap: 6px; padding: 4px 8px 10px; }
  .cols { display: flex; gap: 5px; } .cols button { width: 24px; height: 24px; border-radius: 5px; } .cols .on { outline: 3px solid var(--text); outline-offset: -1px; } .add { gap: 9px; }
  @media (max-width: 760px) { .win { grid-template-columns: 1fr; grid-template-rows: 1fr 210px; } }
</style>
