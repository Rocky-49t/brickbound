<script lang="ts">
  // The large map, with private waypoints beside it.
  import { onMount } from 'svelte'
  import { WAY, type Game } from '../../game/game'
  import { hud } from '../../game/hud.svelte'
  import type { Mark } from '../../game/map'
  import Icon from '../Icon.svelte'
  import { drawMarks } from './marks'
  let { game }: { game: Game } = $props()
  let el: HTMLCanvasElement, box: HTMLElement, zoom = $state(2 / game.scale), x = $state(game.body.x), z = $state(game.body.z), at = $state<[number, number] | null>(null), adding = $state<null | { x: number; y: number; z: number; name: string; color: string }>(null), sharing = $state(-1), placed: [number, number, Mark][] = []
  let drag: null | { x: number; z: number; px: number; py: number; moved: boolean } = null
  const others = $derived(hud.players.filter((p) => !p.me))
  $effect(() => { hud.ways.length })
  onMount(() => {
    hud.ways = [...game.waypoints]
    const t = setInterval(() => {
      const d = Math.min(2, devicePixelRatio), W = Math.round(box.clientWidth * d), H = Math.round(box.clientHeight * d), g = el.getContext('2d')!
      if (el.width !== W || el.height !== H) { el.width = W; el.height = H }
      g.fillStyle = '#1a1e28'; g.fillRect(0, 0, W, H)
      game.map.draw(g, W, H, x, z, zoom * d); placed = drawMarks(g, W, H, x, z, zoom * d, 0, game.marks(), { names: true, k: d * 1.25 })
    }, 60)
    return () => clearInterval(t)
  })
  const spot = (e: MouseEvent): [number, number] => { const r = el.getBoundingClientRect(); return [x + ((e.clientX - r.left) / r.width - 0.5) * (box.clientWidth / zoom), z + ((e.clientY - r.top) / r.height - 0.5) * (box.clientHeight / zoom)] }
  const ground = (X: number, Z: number) => { const w = game.session.world; if (!w.has(X, Z)) { const g = game.stream.generator(); return g ? Math.max(g.terrain.sea, Math.round(g.terrain.height(X, Z))) + 1 : 64 } let y = 383; while (y > 0 && !w.get(X, y, Z)) y--; return y + 1 }
  function wheel(e: WheelEvent) { e.preventDefault(); const [a, b] = spot(e), n = Math.max(0.12, Math.min(12, zoom * (e.deltaY < 0 ? 1.25 : 0.8))); x = a + (x - a) * (zoom / n); z = b + (z - b) * (zoom / n); zoom = n }
  function down(e: PointerEvent) { if (e.button) return; el.setPointerCapture(e.pointerId); drag = { x, z, px: e.clientX, py: e.clientY, moved: false } }
  function move(e: PointerEvent) { at = spot(e); if (drag) { const r = el.getBoundingClientRect(), k = box.clientWidth / r.width; if (Math.hypot(e.clientX - drag.px, e.clientY - drag.py) > 4) drag.moved = true; x = drag.x - ((e.clientX - drag.px) * k) / zoom; z = drag.z - ((e.clientY - drag.py) * k) / zoom } }
  function mark(e: MouseEvent) { e.preventDefault(); const [a, b] = spot(e), X = Math.floor(a), Z = Math.floor(b); adding = { x: X, y: ground(X, Z), z: Z, name: '', color: WAY[hud.ways.length % WAY.length] } }
  const here = () => { const b = game.body; adding = { x: Math.floor(b.x), y: Math.floor(b.y), z: Math.floor(b.z), name: '', color: WAY[hud.ways.length % WAY.length] } }
  const add = (e: SubmitEvent) => { e.preventDefault(); if (!adding) return; game.addWay(adding.name, adding.x, adding.y, adding.z, adding.color); adding = null }
  const jump = (w: { x: number; y: number; z: number }) => { game.goTo(w); game.resume() }
</script>
<div class="veil v" role="presentation" onmousedown={(e) => e.target === e.currentTarget && game.resume()}><div class="card win" role="dialog" aria-label="Map">
  <div class="view" bind:this={box}><canvas bind:this={el} onwheel={wheel} onpointerdown={down} onpointermove={move} onpointerup={() => (drag = null)} oncontextmenu={mark}></canvas>
    <span class="pos num">{at ? `${Math.floor(at[0])}, ${Math.floor(at[1])}` : ''}</span><span class="tools"><button class="btn small" aria-label="Zoom in" onclick={() => (zoom = Math.min(12, zoom * 1.5))}><Icon name="plus" size={16} /></button><button class="btn small" aria-label="Zoom out" onclick={() => (zoom = Math.max(0.12, zoom / 1.5))}><Icon name="minus" size={16} /></button><button class="btn small" aria-label="Center on me" data-tip="Center on me" onclick={() => { x = game.body.x; z = game.body.z }}><Icon name="compass" size={16} /></button></span></div>
  <div class="side"><div class="spread"><h2>Waypoints</h2><button class="btn small" aria-label="Close" onclick={() => game.resume()}><Icon name="close" size={16} /></button></div>
    {#if adding}<form class="stack add" onsubmit={add}><!-- svelte-ignore a11y_autofocus --><input autofocus bind:value={adding.name} maxlength="30" placeholder="Name this place" aria-label="Name" /><div class="cols">{#each WAY as c}<button type="button" class:on={adding.color === c} style="background:{c}" aria-label="Color {c}" onclick={() => (adding!.color = c)}></button>{/each}</div><span class="dim num">{adding.x}, {adding.y}, {adding.z}</span><div class="row"><button class="btn main small">Save</button><button type="button" class="btn small" onclick={() => (adding = null)}>Cancel</button></div></form>
    {:else}<button class="btn" onclick={here}><Icon name="pin" size={16} />Mark where I am</button>{/if}
    <div class="ways">{#each hud.ways as w (w.id)}<div class="w"><button class="nm" onclick={() => { x = w.x; z = w.z }}><i style="background:{w.color}"></i><span class="cut"><b>{w.name}</b><small class="dim num">{w.x}, {w.y}, {w.z}{w.from ? ` · from ${w.from}` : ''}</small></span></button>
      {#if game.jumps}<button class="ic" aria-label="Go to {w.name}" data-tip="Go there" onclick={() => jump(w)}><Icon name="blink" size={16} /></button>{/if}{#if others.length}<button class="ic" aria-label="Share {w.name}" data-tip="Share" onclick={() => (sharing = sharing === w.id ? -1 : w.id)}><Icon name="share" size={16} /></button>{/if}<button class="ic" aria-label="Delete {w.name}" data-tip="Delete" onclick={() => game.removeWay(w.id)}><Icon name="trash" size={16} /></button>
      {#if sharing === w.id}<div class="to">{#each others as p}<button class="btn small" onclick={() => { game.shareWay(w, p.name); sharing = -1 }}>{p.name}</button>{/each}</div>{/if}</div>{:else}<p class="dim">Right-click the map to mark a place.</p>{/each}</div></div>
</div></div>
<style>
  .v { position: absolute; z-index: 20; padding: 14px; } .win { width: min(1120px, 100%); height: min(700px, 100%); display: grid; grid-template-columns: minmax(0, 1fr) 270px; overflow: hidden; } .view { position: relative; min-width: 0; min-height: 0; } canvas { position: absolute; inset: 0; width: 100%; height: 100%; cursor: grab; touch-action: none; } canvas:active { cursor: grabbing; } .pos { position: absolute; left: 10px; bottom: 9px; color: #fff; text-shadow: 0 1px 2px #000; pointer-events: none; font-weight: 600; font-size: 0.86rem; } .tools { position: absolute; right: 10px; bottom: 12px; display: grid; gap: 7px; }
  .side { padding: 15px; display: flex; flex-direction: column; gap: 12px; min-height: 0; } .ways { overflow: auto; display: grid; gap: 4px; align-content: start; flex: 1; } .w { display: flex; align-items: center; flex-wrap: wrap; border-radius: var(--r-s); } .w:hover { background: var(--card-2); } .nm { flex: 1; min-width: 0; display: flex; align-items: center; gap: 10px; text-align: left; padding: 6px 8px; } .nm i { width: 13px; height: 13px; border-radius: 3px; flex: none; } .nm span { display: grid; } .nm b { font-weight: 600; overflow: hidden; text-overflow: ellipsis; } .ic { padding: 7px 5px; color: var(--soft); } .ic:hover { color: var(--text); } .to { width: 100%; display: flex; flex-wrap: wrap; gap: 6px; padding: 4px 8px 10px; }
  .cols { display: flex; gap: 5px; } .cols button { width: 24px; height: 24px; border-radius: 5px; } .cols .on { outline: 3px solid var(--text); outline-offset: -1px; } .add { gap: 9px; }
  @media (max-width: 760px) { .win { grid-template-columns: 1fr; grid-template-rows: 1fr 210px; } }
</style>
