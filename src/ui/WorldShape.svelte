<script lang="ts">
  // How new land is shaped, with a picture of it that follows every change.
  import { onMount, untrack } from 'svelte'
  import { GEN0 as BASE, type GenOpts } from '../engine/world'
  import { LAND, biomes } from '../engine/gen/biomes'
  import { STRUCTURES } from '../engine/gen/structures'
  import { landColor } from '../game/map'
  import { Terrain } from '../engine/gen/terrain'
  import Icon from './Icon.svelte'
  let { gen, seed = $bindable(), size = $bindable() }: { gen: GenOpts; seed: string; size: number } = $props()
  let el: HTMLCanvasElement, box: HTMLElement, scale = $state(10), cx = $state(0), cz = $state(0), here = $state(''), open = $state(''), job = 0, t: Terrain | null = null, drag: null | { x: number; y: number; cx: number; cz: number } = null
  const N = 200
  const num = $derived(seedOf(seed))
  const SL: [string, string, keyof GenOpts, number, number, number, (v: number) => string][] = [
    ['Climate', 'Temperature', 'temp', -1, 1, 0.1, (v) => (v < -0.6 ? 'Freezing' : v < -0.15 ? 'Cool' : v <= 0.15 ? 'Mild' : v <= 0.6 ? 'Warm' : 'Scorching')], ['Climate', 'Rainfall', 'humid', -1, 1, 0.1, (v) => (v < -0.6 ? 'Parched' : v < -0.15 ? 'Dry' : v <= 0.15 ? 'Mixed' : v <= 0.6 ? 'Damp' : 'Soaked')], ['Climate', 'Biome size', 'biomeSize', 0.4, 3, 0.1, (v) => v.toFixed(1) + '×'], ['Climate', 'Rare biomes', 'rarity', 0, 3, 0.1, (v) => v.toFixed(1) + '×'],
    ['Land', 'Mountain height', 'mountains', 0, 2, 0.1, (v) => v.toFixed(1) + '×'], ['Land', 'Hills', 'hills', 0, 2.5, 0.1, (v) => v.toFixed(1) + '×'], ['Land', 'Rough ground', 'rough', 0, 2.5, 0.1, (v) => (v ? v.toFixed(1) + '×' : 'Smooth')], ['Land', 'Cliffs and overhangs', 'drama', 0, 2.5, 0.1, (v) => v.toFixed(1) + '×'], ['Land', 'Oceans', 'oceans', 0, 2, 0.1, (v) => (v < 0.3 ? 'None' : v.toFixed(1) + '×')], ['Land', 'Sea level', 'sea', -24, 40, 1, (v) => (v > 0 ? '+' : '') + v], ['Land', 'Rivers', 'rivers', 0, 2, 0.1, (v) => v.toFixed(1) + '×'], ['Land', 'Lakes', 'lakes', 0, 2, 0.1, (v) => v.toFixed(1) + '×'],
    ['Life', 'Trees', 'trees', 0, 2.5, 0.1, (v) => v.toFixed(1) + '×'], ['Life', 'Caves', 'caves', 0, 2, 0.1, (v) => v.toFixed(1) + '×'], ['Life', 'Ores', 'ores', 0, 3, 0.1, (v) => v.toFixed(1) + '×'],
  ]
  const STYLES: [string, Partial<GenOpts>][] = [['Balanced', {}], ['Towering', { mountains: 1.8, drama: 2, hills: 1.5, rough: 1.4 }], ['Gentle', { mountains: 0.4, drama: 0.3, hills: 0.7, rough: 0.2 }], ['Islands', { sea: 20, oceans: 1.5, rivers: 0.4, mountains: 1.3 }], ['Continent', { oceans: 0.2, lakes: 1.5, rivers: 1.3 }], ['Frozen', { temp: -0.8 }], ['Desert', { temp: 0.8, humid: -0.8 }], ['Tropics', { temp: 0.7, humid: 0.8 }]]
  const use = (o: Partial<GenOpts>) => { for (const k of ['temp', 'humid', 'biomeSize', 'mountains', 'hills', 'drama', 'sea', 'rivers', 'caves', 'ores', 'trees', 'rarity', 'lakes', 'built', 'oceans', 'rough'] as const) (gen[k] as number) = (o[k] ?? BASE[k]) as number }
  const isOn = (o: Partial<GenOpts>) => (['temp', 'humid', 'mountains', 'hills', 'drama', 'sea', 'rivers', 'oceans', 'rough'] as const).every((k) => gen[k] === (o[k] ?? BASE[k]))
  /** Coarse at first, then finer, in small slices so the sliders never stick. */
  function draw() {
    const id = ++job, c = el.getContext('2d')!
    t = new Terrain({ type: 'standard', scale: 1, size, seed: num, gen: JSON.parse(JSON.stringify(gen)) })
    const T = t, x0 = cx - (N / 2) * scale, z0 = cz - (N / 2) * scale, half = size ? size / 2 : Infinity
    let step = 8, row = 0
    const slice = () => {
      if (id !== job) return
      const end = performance.now() + 9
      while (performance.now() < end) {
        for (let i = 0; i < N; i += step) { const x = x0 + i * scale, z = z0 + row * scale, out = Math.abs(x) > half || Math.abs(z) > half; c.fillStyle = landColor(T, x, z, Math.max(3, scale * 0.8)); c.fillRect(i, row, step, step); if (out) { c.fillStyle = 'rgba(12,16,26,0.72)'; c.fillRect(i, row, step, step) } }
        row += step
        if (row >= N) { row = 0; if (step === 1) return; step = step === 8 ? 3 : 1 }
      }
      requestAnimationFrame(slice)
    }
    slice()
  }
  $effect(() => { JSON.stringify(gen); void num; void size; void scale; void cx; void cz; const h = setTimeout(() => untrack(draw), 40); return () => clearTimeout(h) })
  onMount(() => () => { job++ })
  const at = (e: PointerEvent | WheelEvent) => { const r = el.getBoundingClientRect(); return [cx + ((e.clientX - r.left) / r.width - 0.5) * N * scale, cz + ((e.clientY - r.top) / r.height - 0.5) * N * scale] }
  function move(e: PointerEvent) { const [x, z] = at(e); if (t) here = `${t.biomeAt(Math.round(x), Math.round(z)).name} · ${Math.round(x)}, ${Math.round(z)}`; if (drag) { const k = (N * scale) / el.getBoundingClientRect().width; cx = drag.cx - (e.clientX - drag.x) * k; cz = drag.cz - (e.clientY - drag.y) * k } }
  function wheel(e: WheelEvent) { e.preventDefault(); scale = Math.max(2, Math.min(40, scale * (e.deltaY < 0 ? 0.8 : 1.25))) }
</script>
<script lang="ts" module>
  /** Any text can be a seed; numbers are used as they are. */
  export const seedOf = (s: string) => { const t = s.trim(); if (/^-?\d{1,10}$/.test(t)) return +t | 0; let h = 2166136261; for (const c of t) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h | 0 }
</script>
<div class="shape">
  <div class="view" bind:this={box}><canvas bind:this={el} width={N} height={N} aria-label="Picture of the land" onpointerdown={(e) => { drag = { x: e.clientX, y: e.clientY, cx, cz }; el.setPointerCapture(e.pointerId) }} onpointerup={() => (drag = null)} onpointermove={move} onpointerleave={() => (here = '')} onwheel={wheel}></canvas>
    {#if Math.abs(cx) < (N * scale) / 2 && Math.abs(cz) < (N * scale) / 2}<i class="me" style="left:{50 - (cx / (N * scale)) * 100}%;top:{50 - (cz / (N * scale)) * 100}%"></i>{/if}<span class="cap num">{here || 'The dot is where everyone starts'}</span>
    <span class="z"><button type="button" class="btn small" aria-label="Zoom in" onclick={() => (scale = Math.max(2, scale / 1.6))}><Icon name="plus" size={16} /></button><button type="button" class="btn small" aria-label="Zoom out" onclick={() => (scale = Math.min(40, scale * 1.6))}><Icon name="minus" size={16} /></button></span></div>
  <div class="stack" style="gap:14px">
    <div class="field">Seed<div class="row" style="flex-wrap:nowrap"><input bind:value={seed} maxlength="40" aria-label="Seed" /><button type="button" class="btn" aria-label="Random seed" data-tip="Another world" onclick={() => (seed = String(Math.floor(Math.random() * 2 ** 31)))}><Icon name="dice" size={18} /></button></div></div>
    <div class="field">Size<div class="seg" style="justify-self:start"><button type="button" class:on={!size} onclick={() => (size = 0)}>Endless</button><button type="button" class:on={!!size} onclick={() => (size ||= 2048)}>Limited</button></div>{#if size}<label class="sl"><input type="range" min="256" max="8192" step="256" bind:value={size} aria-label="World size" /><output class="num">{size} blocks</output></label>{/if}</div>
    <div class="field">Character<div class="row" style="gap:6px">{#each STYLES as [l, o]}<button type="button" class="tag" class:on={isOn(o)} onclick={() => use(o)}>{l}</button>{/each}</div></div>
  </div>
</div>
<div class="more">{#each ['Climate', 'Land', 'Life', 'Biomes', 'Structures'] as g}<div class="grp"><button type="button" class="gh" aria-expanded={open === g} onclick={() => (open = open === g ? '' : g)}><b>{g === 'Life' ? 'Trees, caves and ores' : g}</b><span class="dim">{g === 'Structures' ? `${STRUCTURES.filter(([k]) => gen.structures[k] !== false).length} of ${STRUCTURES.length}` : g === 'Biomes' ? (Object.values(gen.biomes).some((v) => v !== 1) ? 'Changed' : '') : SL.some((s) => s[0] === g && gen[s[2]] !== BASE[s[2]]) ? 'Changed' : ''}</span></button>
  {#if open === g}<div class="gb" class:two={g === 'Biomes' || g === 'Structures'}>
    {#if g === 'Structures'}<label class="sl wide"><span>How common</span><input type="range" min="0.3" max="2" step="0.1" value={gen.built ?? 1} oninput={(e) => (gen.built = +e.currentTarget.value)} /><output class="num">{(gen.built ?? 1).toFixed(1)}×</output></label>{#each STRUCTURES as [k, l]}<label class="check"><input type="checkbox" checked={gen.structures[k] !== false} onchange={(e) => (gen.structures[k] = e.currentTarget.checked)} />{l}</label>{/each}
    {:else if g === 'Biomes'}{#each LAND as k}{@const v = gen.biomes[k] ?? 1}<label class="sl"><span>{biomes.find((b) => b.key === k)!.name}</span><input type="range" min="0" max="3" step="0.25" value={v} oninput={(e) => (gen.biomes[k] = +e.currentTarget.value)} /><output class="num">{v ? v + '×' : 'None'}</output></label>{/each}
    {:else}{#each SL.filter((s) => s[0] === g) as [, l, k, a, b, st, f]}<label class="sl"><span>{l}</span><input type="range" min={a} max={b} step={st} value={gen[k] as number} oninput={(e) => ((gen[k] as number) = +e.currentTarget.value)} /><output class="num">{f(gen[k] as number)}</output></label>{/each}{/if}
  </div>{/if}</div>{/each}</div>
<style>
  .shape { display: grid; grid-template-columns: minmax(0, 340px) minmax(0, 1fr); gap: 20px; align-items: start; } .view { position: relative; aspect-ratio: 1; border-radius: var(--r-s); overflow: hidden; background: #1a1e28; } canvas { width: 100%; height: 100%; display: block; image-rendering: pixelated; cursor: grab; touch-action: none; } .me { position: absolute; width: 12px; height: 12px; margin: -6px; border-radius: 50%; background: #fff; border: 3px solid var(--brand); pointer-events: none; } .cap { position: absolute; left: 8px; bottom: 7px; color: #fff; font-size: 0.83rem; font-weight: 600; text-shadow: 0 1px 3px #000, 0 0 2px #000; pointer-events: none; } .z { position: absolute; right: 8px; top: 8px; display: grid; gap: 6px; } .z .btn { background-color: var(--solid, var(--card-2)); }
  .more { display: grid; gap: 6px; } .grp { background: var(--bg-2); border-radius: var(--r-s); } .gh { width: 100%; display: flex; justify-content: space-between; padding: 11px 14px; } .gb { display: grid; gap: 8px 24px; padding: 4px 14px 14px; } .two { grid-template-columns: repeat(auto-fit, minmax(270px, 1fr)); } .sl { display: grid; grid-template-columns: 150px minmax(80px, 1fr) 84px; gap: 12px; align-items: center; font-weight: 500; font-size: 0.93rem; } .field .sl { grid-template-columns: 1fr 100px; } output { text-align: right; color: var(--soft); }
  .wide { grid-column: 1 / -1; max-width: 520px; }
  @media (max-width: 720px) { .shape { grid-template-columns: 1fr; } }
</style>
