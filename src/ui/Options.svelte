<script lang="ts">
  import { PRESETS } from '../engine/render/quality'
  import { ACTIONS, conflicts, DEFAULTS, keyName, type Action, type Preset } from '../game/settings'
  import { app, saveSettings } from './app.svelte'
  let { change }: { change?: () => void } = $props()
  const s = $derived(app.settings)
  let tab = $state('Graphics'), grab = $state<Action | null>(null)
  const set = () => { saveSettings(); change?.() }
  const preset = (p: Preset) => { app.settings.preset = p; if (p in PRESETS) app.settings.quality = { ...PRESETS[p as 'low'], brightness: s.quality.brightness }; set() }
  const custom = () => { app.settings.preset = 'custom'; set() }
  const clash = $derived(conflicts(s.keys))
  function key(e: KeyboardEvent) { if (!grab) return; e.preventDefault(); e.stopPropagation(); if (e.code !== 'Escape') { app.settings.keys[grab] = e.code; set() } grab = null }
  const pct = (v: number) => Math.round(v * 100) + '%'
</script>
<svelte:window onkeydowncapture={key} />
{#snippet slide(label: string, get: () => number, put: (v: number) => void, min: number, max: number, step: number, fmt: (v: number) => string)}
  <label class="opt"><span>{label}</span><span class="ctl"><input type="range" {min} {max} {step} value={get()} oninput={(e) => put(+e.currentTarget.value)} /><output class="num">{fmt(get())}</output></span></label>
{/snippet}
{#snippet flag(label: string, get: () => boolean, put: (v: boolean) => void, note = '')}
  <label class="opt"><span>{label}{#if note}<small>{note}</small>{/if}</span><input type="checkbox" checked={get()} onchange={(e) => put(e.currentTarget.checked)} /></label>
{/snippet}
{#snippet choose(label: string, get: () => string | number, put: (v: string) => void, list: [string | number, string][])}
  <div class="opt"><span>{label}</span><span class="seg">{#each list as [k, l]}<button type="button" class:on={String(get()) === String(k)} aria-pressed={String(get()) === String(k)} onclick={() => put(String(k))}>{l}</button>{/each}</span></div>
{/snippet}
<div class="o">
  <div class="tabs" role="tablist">{#each ['Graphics', 'Controls', 'Sound', 'Interface', 'Accessibility'] as t}<button role="tab" aria-selected={tab === t} class:on={tab === t} onclick={() => (tab = t)}>{t}</button>{/each}</div>
  <div class="list">
    {#if tab === 'Graphics'}
      {@render choose('Quality', () => s.preset, (v) => preset(v as Preset), [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']])}
      {@render slide('View distance', () => s.quality.viewDistance, (v) => { app.settings.quality.viewDistance = v; custom() }, 96, 512, 32, (v) => v / 2 + ' m')}
      {@render choose('Shadows', () => s.quality.shadows, (v) => { app.settings.quality.shadows = +v as 0; custom() }, [[0, 'Off'], [1, 'Near'], [3, 'Far'], [4, 'Best']])}
      {@render choose('Clouds', () => s.quality.clouds, (v) => { app.settings.quality.clouds = +v as 0; custom() }, [[0, 'Off'], [1, 'Flat'], [2, '3D']])}
      {@render choose('Smooth edges', () => s.quality.aa, (v) => { app.settings.quality.aa = v as 'off'; custom() }, [['off', 'Off'], ['fxaa', 'Fast'], ['msaa', 'Best']])}
      {@render flag('Glow', () => s.quality.bloom, (v) => { app.settings.quality.bloom = v; custom() }, 'Bloom around lamps and the sun')}
      {@render flag('Contact shadows', () => s.quality.ssao, (v) => { app.settings.quality.ssao = v; custom() }, 'Soft darkening in corners')}
      {@render flag('Moving water and leaves', () => s.quality.sway, (v) => { app.settings.quality.sway = v; custom() })}
      {@render slide('Resolution', () => s.quality.scale, (v) => { app.settings.quality.scale = v; custom() }, 0.5, 1.5, 0.05, pct)}
      {@render flag('Adjust resolution to keep speed', () => s.dynamic, (v) => { app.settings.dynamic = v; set() })}
      {@render slide('Brightness', () => s.quality.brightness, (v) => { app.settings.quality.brightness = v; set() }, 0, 1, 0.05, pct)}
      {@render slide('Field of view', () => s.fov, (v) => { app.settings.fov = v; set() }, 55, 110, 1, (v) => v + '°')}
      {@render choose('Frame limit', () => s.fpsLimit, (v) => { app.settings.fpsLimit = +v; set() }, [[0, 'Screen'], [30, '30'], [60, '60'], [120, '120']])}
      {@render flag('Show frames per second', () => s.showFps, (v) => { app.settings.showFps = v; set() })}
    {:else if tab === 'Controls'}
      {@render slide('Mouse sensitivity', () => s.sensitivity, (v) => { app.settings.sensitivity = v; set() }, 0.1, 3, 0.05, pct)}
      {@render flag('Invert vertical look', () => s.invert, (v) => { app.settings.invert = v; set() })}
      {@render flag('Sprint key toggles', () => s.toggleSprint, (v) => { app.settings.toggleSprint = v; set() }, 'You can also double-tap forward')}
      {@render flag('Crouch key toggles', () => s.toggleCrouch, (v) => { app.settings.toggleCrouch = v; set() })}
      <h3>Keys</h3>
      {#each Object.entries(ACTIONS) as [a, [label]]}<div class="opt"><span>{label}</span><button type="button" class="btn small kb" class:on={grab === a} class:clash={clash.has(a as Action)} onclick={() => (grab = a as Action)}>{grab === a ? 'Press a key' : keyName(s.keys[a as Action])}</button></div>{/each}
      {#if clash.size}<p class="bad">Keys marked in red are used twice.</p>{/if}
      <button type="button" class="btn small" style="justify-self:start" onclick={() => { app.settings.keys = { ...DEFAULTS.keys }; set() }}>Reset keys</button>
    {:else if tab === 'Sound'}
      {#each [['master', 'Everything'], ['effects', 'Effects'], ['ambience', 'Nature'], ['music', 'Music'], ['uiVolume', 'Interface']] as [k, l]}{@render slide(l, () => (s as any)[k], (v) => { (app.settings as any)[k] = v; set() }, 0, 1, 0.05, pct)}{/each}
    {:else if tab === 'Interface'}
      {@render choose('Theme', () => s.theme, (v) => { app.settings.theme = v as 'dark'; set() }, [['dark', 'Dark'], ['light', 'Light'], ['system', 'System']])}
      {@render slide('In-game size', () => s.uiScale, (v) => { app.settings.uiScale = v; set() }, 0.75, 1.5, 0.05, pct)}
      {@render slide('Chat text size', () => s.chatSize, (v) => { app.settings.chatSize = v; set() }, 0.8, 1.6, 0.05, pct)}
      {@render slide('Chat background', () => s.chatOpacity, (v) => { app.settings.chatOpacity = v; set() }, 0, 0.9, 0.05, pct)}
      {@render choose('Crosshair', () => s.crosshair, (v) => { app.settings.crosshair = v as 'dot'; set() }, [['cross', 'Cross'], ['dot', 'Dot'], ['ring', 'Ring']])}
      {@render flag('Hide swear words', () => s.filter, (v) => { app.settings.filter = v; set() }, 'Replaces them with #### on your screen only')}
    {:else}
      {@render flag('High-contrast outlines', () => s.contrast, (v) => { app.settings.contrast = v; set() })}
      {@render flag('Colorblind-safe highlights', () => s.colorblind, (v) => { app.settings.colorblind = v; set() })}
      {@render flag('Reduce motion', () => s.reducedMotion, (v) => { app.settings.reducedMotion = v; set() })}
      {@render flag('Camera bobs while walking', () => s.viewBob, (v) => { app.settings.viewBob = v; set() })}
      {@render flag('Easier-to-read font', () => s.readable, (v) => { app.settings.readable = v; set() })}
    {/if}
  </div>
</div>
<style>
  .tabs { display: flex; gap: 4px; flex-wrap: wrap; margin-bottom: 8px; } .tabs button { padding: 7px 13px; border-radius: 8px; font-weight: 600; color: var(--soft); } .tabs button:hover { background: var(--card-2); } .tabs .on { background: var(--card-2); color: var(--text); }
  .list { display: grid; } .opt { display: flex; justify-content: space-between; align-items: center; gap: 18px; min-height: 48px; border-bottom: 1px solid var(--line); padding: 5px 0; font-weight: 500; flex-wrap: wrap; } .opt small { display: block; font-weight: 400; color: var(--dim); font-size: 0.83rem; }
  .ctl { display: flex; align-items: center; gap: 12px; width: 260px; } output { width: 52px; text-align: right; color: var(--soft); flex: none; } h3 { margin: 20px 0 4px; } .kb { min-width: 92px; } .clash { color: var(--bad); }
</style>
