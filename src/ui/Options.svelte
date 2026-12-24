<script lang="ts">
  import { PRESETS } from '../engine/render/quality'
  import { ACTIONS, conflicts, DEFAULTS, keyName, STYLES, type Action, type Preset, type Style } from '../game/settings'
  import { app, saveSettings } from './app.svelte'
  /** With `only`, shows that one group and leaves the tabs to the page around it. */
  let { change, only }: { change?: () => void; only?: string } = $props()
  const s = $derived(app.settings)
  let picked = $state('Graphics'), grab = $state<Action | null>(null)
  const tab = $derived(only ?? picked)
  const set = () => { saveSettings(); change?.() }
  const preset = (p: Preset) => { app.settings.preset = p; if (p in PRESETS) app.settings.quality = { ...PRESETS[p as 'low'], brightness: s.quality.brightness, saturation: s.quality.saturation, clouds: s.quality.clouds && PRESETS[p as 'low'].clouds ? s.quality.clouds : PRESETS[p as 'low'].clouds }; set() }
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
  {#if !only}<div class="tabs" role="tablist">{#each ['Graphics', 'Texture Packs', 'Controls', 'Sound', 'Look', 'Accessibility'] as t}<button role="tab" aria-selected={tab === t} class:on={tab === t} onclick={() => (picked = t)}>{t}</button>{/each}</div>{/if}
  <div class="list">
    {#if tab === 'Graphics'}
      {@render choose('Quality', () => s.preset, (v) => preset(v as Preset), [['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']])}
      {@render slide('View distance', () => s.quality.viewDistance, (v) => { app.settings.quality.viewDistance = v; custom() }, 96, 576, 32, (v) => v + ' m')}
      {@render flag('Adjust to keep it smooth', () => s.dynamic, (v) => { app.settings.dynamic = v; set() }, 'Lowers resolution and view distance a little when the game runs below 45 frames per second')}
      {@render choose('Shadows', () => s.quality.shadows, (v) => { app.settings.quality.shadows = +v as 0; custom() }, [[0, 'Off'], [1, 'Near'], [3, 'Far'], [4, 'Best']])}
      {@render choose('Clouds', () => s.quality.clouds, (v) => { app.settings.quality.clouds = +v as 0; custom() }, [[0, 'Off'], [1, 'Blocky'], [2, 'Layered'], [3, 'Soft']])}
      {@render choose('Smooth edges', () => s.quality.aa, (v) => { app.settings.quality.aa = v as 'off'; custom() }, [['off', 'Off'], ['fxaa', 'Fast'], ['msaa', 'Best']])}
      {@render flag('Glow', () => s.quality.bloom, (v) => { app.settings.quality.bloom = v; custom() }, 'Light spilling from lamps, lava and the sun')}
      {@render flag('Contact shadows', () => s.quality.ssao, (v) => { app.settings.quality.ssao = v; custom() }, 'Soft darkening in corners')}
      {@render flag('Sun rays', () => s.quality.shafts, (v) => { app.settings.quality.shafts = v; custom() })}
      {@render flag('Torches in hand give light', () => s.heldLight, (v) => { app.settings.heldLight = v; set() }, 'For you and for everyone you can see')}
      {@render flag('Grass covers the whole block', () => s.grassSides, (v) => { app.settings.grassSides = v; set() }, 'No brown edges on hills and mountains')}
      {@render flag('Moving water and leaves', () => s.quality.sway, (v) => { app.settings.quality.sway = v; custom() })}
      {@render slide('Resolution', () => s.quality.scale, (v) => { app.settings.quality.scale = v; custom() }, 0.5, 1.5, 0.05, pct)}
      {@render slide('Brightness', () => s.quality.brightness, (v) => { app.settings.quality.brightness = v; set() }, 0, 1, 0.05, pct)}
      {@render slide('Color strength', () => s.quality.saturation, (v) => { app.settings.quality.saturation = v; set() }, 0.5, 1.6, 0.05, pct)}
      {@render slide('Field of view', () => s.fov, (v) => { app.settings.fov = v; set() }, 55, 110, 1, (v) => v + '°')}
      {@render choose('Frame limit', () => s.fpsLimit, (v) => { app.settings.fpsLimit = +v; set() }, [[0, 'Screen'], [30, '30'], [60, '60'], [120, '120']])}
    {:else if tab === 'Texture Packs'}
      <div class="packs" role="radiogroup" aria-label="Texture pack">
        {#each [['default', 'Classic', 'The hand-made pixel textures Brickbound is built with.'], ['real', 'Ultra-Realistic', 'Every block, item and creature in high definition, with relief, shine and wet ground in the rain. Needs a stronger graphics card, and a few seconds to load the first time.']] as [k, l, t]}
          <button type="button" role="radio" aria-checked={s.pack === k} class="pack" class:on={s.pack === k} onclick={() => { app.settings.pack = k as 'real'; set() }}><img src="{import.meta.env.BASE_URL}packs/{k}.webp" alt="" width="132" height="88" /><span><b>{l}</b>{t}</span></button>
        {/each}
      </div>
      {#if s.pack === 'real'}{@render flag('Realistic menus while playing', () => s.packUi, (v) => { app.settings.packUi = v; set() }, 'Wood, steel and slate instead of the look you chose for the site')}{/if}
      <p class="soon">These two are built in. Packs made by players may be tried out in a future update.</p>
    {:else if tab === 'Controls'}
      {@render slide('Mouse sensitivity', () => s.sensitivity, (v) => { app.settings.sensitivity = v; set() }, 0.1, 3, 0.05, pct)}
      {@render flag('Invert vertical look', () => s.invert, (v) => { app.settings.invert = v; set() })}
      {@render flag('Sprint key toggles', () => s.toggleSprint, (v) => { app.settings.toggleSprint = v; set() }, 'You can also double-tap forward')}
      {@render flag('Jump up single blocks on your own', () => s.autoJump, (v) => { app.settings.autoJump = v; set() })}
      {@render flag('Crouch key toggles', () => s.toggleCrouch, (v) => { app.settings.toggleCrouch = v; set() })}
      <h3>Keys</h3>
      {#each Object.entries(ACTIONS) as [a, [label]]}<div class="opt"><span>{label}</span><button type="button" class="btn small kb" class:on={grab === a} class:clash={clash.has(a as Action)} onclick={() => (grab = a as Action)}>{grab === a ? 'Press a key' : keyName(s.keys[a as Action])}</button></div>{/each}
      {#if clash.size}<p class="bad">Keys marked in red are used twice.</p>{/if}
      <button type="button" class="btn small" style="justify-self:start" onclick={() => { app.settings.keys = { ...DEFAULTS.keys }; set() }}>Reset keys</button>
    {:else if tab === 'Sound'}
      {#each [['master', 'Everything'], ['effects', 'Effects'], ['ambience', 'Nature'], ['music', 'Music'], ['uiVolume', 'Interface']] as [k, l]}{@render slide(l, () => (s as any)[k], (v) => { (app.settings as any)[k] = v; set() }, 0, 1, 0.05, pct)}{/each}
    {:else if tab === 'Look'}
      <div class="styles" role="radiogroup" aria-label="Style">{#each STYLES as [k, l]}<button type="button" role="radio" aria-checked={s.style === k} class="sty {k}" class:on={s.style === k} onclick={() => { app.settings.style = k as Style; set() }}><span class="pv"><i></i><i></i><b></b></span>{l}</button>{/each}</div>
      {@render choose('Theme', () => s.theme, (v) => { app.settings.theme = v as 'dark'; set() }, [['dark', 'Dark'], ['light', 'Light'], ['system', 'System']])}
      {@render slide('In-game size', () => s.uiScale, (v) => { app.settings.uiScale = v; set() }, 0.75, 1.5, 0.05, pct)}
      <h3>On screen while playing</h3>
      {@render flag('Coordinates', () => s.showCoords, (v) => { app.settings.showCoords = v; set() })}
      {@render flag('Waypoints in the world', () => s.showWays, (v) => { app.settings.showWays = v; set() }, 'Colored points in the distance, with their name and how many blocks away they are')}
      {@render flag('Frames per second', () => s.showFps, (v) => { app.settings.showFps = v; set() })}
      {@render flag('Compass', () => s.showCompass, (v) => { app.settings.showCompass = v; set() })}
      {@render flag('Minimap', () => s.minimap, (v) => { app.settings.minimap = v; set() }, 'In worlds where the map is allowed')}
      {#if s.minimap}{@render slide('Minimap size', () => s.minimapSize, (v) => { app.settings.minimapSize = v; set() }, 0.7, 1.8, 0.1, pct)}{@render flag('Keep north at the top', () => s.minimapNorth, (v) => { app.settings.minimapNorth = v; set() })}{/if}
      {@render choose('Crosshair', () => s.crosshair, (v) => { app.settings.crosshair = v as 'dot'; set() }, [['cross', 'Cross'], ['dot', 'Dot'], ['ring', 'Ring']])}
      <h3>Chat</h3>
      {@render slide('Text size', () => s.chatSize, (v) => { app.settings.chatSize = v; set() }, 0.8, 1.6, 0.05, pct)}
      {@render slide('Background', () => s.chatOpacity, (v) => { app.settings.chatOpacity = v; set() }, 0, 0.9, 0.05, pct)}
      {@render flag('Hide swear words', () => s.filter, (v) => { app.settings.filter = v; set() }, 'Replaces them with #### on your screen only')}
    {:else}
      {@render flag('High-contrast outlines', () => s.contrast, (v) => { app.settings.contrast = v; set() })}
      {@render flag('Colorblind-safe highlights', () => s.colorblind, (v) => { app.settings.colorblind = v; set() })}
      {@render flag('Reduce motion', () => s.reducedMotion, (v) => { app.settings.reducedMotion = v; set() }, 'No camera shake, no tilting along with vehicles')}
      {@render flag('Camera bobs while walking', () => s.viewBob, (v) => { app.settings.viewBob = v; set() })}
      {@render flag('Easier-to-read font', () => s.readable, (v) => { app.settings.readable = v; set() })}
    {/if}
  </div>
</div>
<style>
  .packs { display: grid; gap: 10px; padding: 8px 0 14px; } .pack { display: flex; gap: 14px; align-items: center; text-align: left; padding: 10px; border-radius: var(--r-s); background: var(--bg-2); box-shadow: inset 0 0 0 2px transparent; } .pack:hover { background: var(--card-2); } .pack.on { box-shadow: inset 0 0 0 3px var(--brand); } .pack img { border-radius: var(--r-s); flex: none; object-fit: cover; } .pack span { display: grid; gap: 3px; color: var(--soft); font-size: 0.9rem; } .pack b { color: var(--text); font-size: 1.05rem; } .soon { color: var(--dim); padding: 6px 0; font-size: 0.9rem; }
  @media (max-width: 560px) { .pack img { width: 88px; height: 60px; } }
  .tabs { display: flex; gap: 4px; flex-wrap: wrap; margin-bottom: 8px; } .tabs button { padding: 7px 13px; border-radius: 8px; font-weight: 600; color: var(--soft); } .tabs button:hover { background: var(--card-2); } .tabs .on { background: var(--card-2); color: var(--text); }
  .list { display: grid; } .opt { display: flex; justify-content: space-between; align-items: center; gap: 18px; min-height: 48px; border-bottom: 1px solid var(--line); padding: 5px 0; font-weight: 500; flex-wrap: wrap; } .opt > span:first-child { flex: 1 1 200px; min-width: 0; } .opt small { display: block; font-weight: 400; color: var(--dim); font-size: 0.83rem; }
  .ctl { display: flex; align-items: center; gap: 12px; width: 260px; } output { width: 52px; text-align: right; color: var(--soft); flex: none; } h3 { margin: 20px 0 4px; } .kb { min-width: 92px; } .clash { color: var(--bad); }
  .styles { display: grid; grid-template-columns: repeat(auto-fit, minmax(104px, 1fr)); gap: 10px; padding: 8px 0 14px; } .sty { display: grid; gap: 7px; justify-items: center; padding: 9px; border-radius: var(--r-s); font-weight: 600; font-size: 0.9rem; border: 2px solid transparent; background: var(--bg-2); } .sty:hover { background: var(--card-2); } .sty.on { border-color: var(--brand); }
  .pv { position: relative; width: 100%; height: 54px; display: grid; grid-template-columns: 1fr 1fr; gap: 6px; padding: 8px; background: #14171e; border-radius: 6px; overflow: hidden; } .pv i { background: #2a3040; border-radius: 4px; } .pv b { position: absolute; left: 8px; right: 8px; bottom: 7px; height: 11px; border-radius: 3px; background: #ee6c3f; }
  .pixel .pv { background: #2b2b30; border-radius: 0 !important; } .pixel .pv i { border-radius: 0; background: #4a4a52; box-shadow: 0 0 0 2px #101012, inset 2px 2px 0 #77777f; } .pixel .pv b { border-radius: 0; background: #4fae3c; box-shadow: 0 0 0 2px #101012, inset 2px 2px 0 #8fd57e; } .glass .pv { background: linear-gradient(120deg, #5a4fd0, #1c7f9e 60%, #b8508c); } .glass .pv i { background: rgba(255, 255, 255, 0.2); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.35); border-radius: 7px; } .glass .pv b { background: #a6baff; border-radius: 6px; }
  .blueprint .pv { background: linear-gradient(rgba(255, 255, 255, 0.13) 1px, transparent 1px) 0 0 / 9px 9px, linear-gradient(90deg, rgba(255, 255, 255, 0.13) 1px, transparent 1px) 0 0 / 9px 9px, #14458b; border-radius: 0; } .blueprint .pv i { background: none; border: 1.5px solid #d9e9ff; border-radius: 0; } .blueprint .pv b { background: #fff; border-radius: 0; } .toybox .pv { background: #342c78; border-radius: 12px; } .toybox .pv i { background: #ff6d64; border-radius: 9px; box-shadow: 0 3px 0 #b9372f; } .toybox .pv i + i { background: #45b8ff; box-shadow: 0 3px 0 #1c7bb8; } .toybox .pv b { background: #ffc531; border-radius: 7px; box-shadow: 0 3px 0 #c98a00; }
</style>
