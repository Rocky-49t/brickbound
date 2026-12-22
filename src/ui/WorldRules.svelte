<script lang="ts" module>
  import type { Rules } from '../backend'
  export const blankRules = () => ({ mode: 'creative' as 'creative' | 'survival', diff: 2, hunger: true, keepInv: false, pvp: null as boolean | null, combat: 'modern' as 'modern' | 'classic', mobs: true, grief: true, falls: true, flow: true, physics: null as boolean | null, map: true, mapPlayers: true, daySpeed: 1, fixed: false, time: 12, weather: 'clear' as 'clear' | 'rain' | 'snow', gravity: 1, speed: 1, jump: 1, fly: true, locked: false, hotbar: [] as string[] })
  export type RuleForm = ReturnType<typeof blankRules>
  export const readRules = (r: Rules): RuleForm => { const b = blankRules(), o = { ...b, ...Object.fromEntries(Object.entries(r).filter(([k, v]) => k in b && v != null)) } as RuleForm; o.fixed = r.time != null; o.time = r.time ?? 12; o.hotbar = [...(r.hotbar ?? [])]; return o }
  export const writeRules = (f: RuleForm): Rules => { const { fixed, pvp, physics, ...o } = f; return { ...o, diff: f.diff as 0, hotbar: [...f.hotbar], time: fixed ? f.time : null, ...(pvp === null ? {} : { pvp }), ...(physics === null ? {} : { physics }) } }
</script>
<script lang="ts">
  import { ALL_ITEMS } from '../game/items'
  let { f = $bindable(), half = false }: { f: RuleForm; half?: boolean } = $props()
  let kit = $state('')
  const days = $derived(20 / f.daySpeed)
</script>
{#snippet sw(k: string, l: string, note = '', auto = false)}<label class="check"><input type="checkbox" checked={(f as any)[k] ?? auto} onchange={(e) => ((f as any)[k] = e.currentTarget.checked)} /><span>{l}{#if note}<small>{note}</small>{/if}</span></label>{/snippet}
{#if !half}<section class="card pad stack"><h2>How people play</h2>
  <div class="field">Newcomers start in<div class="seg">{#each [['creative', 'Creative'], ['survival', 'Survival']] as [k, l]}<button type="button" class:on={f.mode === k} aria-pressed={f.mode === k} onclick={() => (f.mode = k as 'creative')}>{l}</button>{/each}</div><small>{f.mode === 'survival' ? 'Gather, craft, eat and stay alive.' : 'Every block, no danger, and flight.'} Owners can switch anyone with /gamemode.</small></div>
  <div class="field">Difficulty<div class="seg">{#each ['Peaceful', 'Easy', 'Normal', 'Hard'] as l, i}<button type="button" class:on={f.diff === i} aria-pressed={f.diff === i} onclick={() => (f.diff = i)}>{l}</button>{/each}</div></div>
  <div class="field">Combat<div class="seg">{#each [['modern', 'Timed swings'], ['classic', 'Fast clicks']] as [k, l]}<button type="button" class:on={f.combat === k} aria-pressed={f.combat === k} onclick={() => (f.combat = k as 'modern')}>{l}</button>{/each}</div></div>
  <div class="cols">{@render sw('hunger', 'Hunger')}{@render sw('pvp', 'Players can hurt each other', '', f.mode === 'survival')}{@render sw('keepInv', 'Keep items after dying')}{@render sw('mobs', 'Creatures')}{@render sw('falls', 'Fall damage')}{@render sw('grief', 'Explosions break blocks')}</div>
</section>{/if}
<section class="card pad stack"><h2>World</h2>
  <div class="cols">{@render sw('map', 'Map and minimap')}{@render sw('mapPlayers', 'Players show on the map')}{@render sw('flow', 'Water and lava spread')}{#if !half}{@render sw('physics', 'Sand and gravel fall', '', f.mode === 'survival')}{/if}{@render sw('fly', 'Visitors can fly in creative')}{@render sw('locked', 'Only owners can build')}</div>
  <label class="check"><input type="checkbox" bind:checked={f.fixed} />Freeze the time of day</label>
  {#if f.fixed}<label class="field">Hour: {Math.floor(f.time)}:{String(Math.round((f.time % 1) * 60)).padStart(2, '0')}<input type="range" min="0" max="23.75" step="0.25" bind:value={f.time} /></label>
  {:else}<label class="field"><span>A whole day lasts <span class="num">{days >= 60 ? `${Math.round(days / 6) / 10} hours` : `${Math.round(days * 10) / 10} minutes`}</span></span><input type="range" min="-3" max="4" step="0.5" value={Math.log2(f.daySpeed)} oninput={(e) => (f.daySpeed = Math.round(2 ** +e.currentTarget.value * 1000) / 1000)} /></label>{/if}
  <div class="field">Weather<div class="seg">{#each [['clear', 'Clear'], ['rain', 'Rain'], ['snow', 'Snow']] as [k, l]}<button type="button" class:on={f.weather === k} onclick={() => (f.weather = k as 'rain')}>{l}</button>{/each}</div></div>
  <div class="three">{#each [['speed', 'Walking speed', 0.5, 3], ['jump', 'Jump height', 0.5, 4], ['gravity', 'Gravity', 0.2, 2]] as [k, l, a, b]}<label class="field"><span>{l}: <span class="num">{(f as any)[k as string]}×</span></span><input type="range" min={a} max={b} step="0.1" bind:value={(f as any)[k as string]} /></label>{/each}</div>
  <div class="field"><span>Starting items <small>{f.mode === 'survival' ? 'given once, the first time someone joins' : 'leave empty for the standard set'}</small></span><div class="row" style="gap:7px">{#each f.hotbar as id, i}<button type="button" class="tag on" onclick={() => f.hotbar.splice(i, 1)} aria-label="Remove {id}">{ALL_ITEMS.find((x) => x.id === id)?.name ?? id} ×</button>{/each}{#if f.hotbar.length < 9}<input class="ti" list="items" placeholder="Add an item" bind:value={kit} aria-label="Add a starting item" onchange={() => { const i = ALL_ITEMS.find((x) => x.name === kit); if (i) f.hotbar.push(i.id); kit = '' }} /><datalist id="items">{#each ALL_ITEMS as i}<option value={i.name}></option>{/each}</datalist>{/if}</div></div>
</section>
<style>.cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 11px 20px; } .seg { justify-self: start; } .check small { display: block; color: var(--dim); } .three { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 16px; } .ti { width: 190px !important; }</style>
