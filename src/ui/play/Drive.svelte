<script lang="ts">
  // What the panel in front of a driver shows.
  import type { Panel } from '../../game/pilot'
  let { d }: { d: Panel } = $props()
  const way = $derived(['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(d.heading / 45) % 8]), lever = $derived(d.kind === 'air'), low = $derived(d.power < 0.35 && (Math.abs(d.gas) > 0.05 || d.kind === 'ship' || d.kind === 'heli'))
</script>
<div class="dash num" class:slim={!d.lead} role="group" aria-label="{d.name || 'Vehicle'}: {Math.round(d.speed)} blocks a second, height {Math.round(d.height)}">
  {#if d.name}<span class="name">{d.name}</span>{/if}
  <span class="speed"><b>{Math.round(d.speed)}</b><small>blocks/s</small></span>
  {#if d.lead}<span class="gas" class:lever><i style={lever ? `height:${d.gas * 100}%;bottom:0` : `height:${Math.abs(d.gas) * 50}%;${d.gas < 0 ? 'top:50%' : 'bottom:50%'}`}></i></span>{/if}
  <span class="cell"><small>Heading</small><b>{way}</b></span>
  {#if d.kind === 'air' || d.kind === 'ship' || d.kind === 'heli'}<span class="cell"><small>Height</small><b>{Math.round(d.height)}{#if Math.abs(d.climb) > 0.8}<em>{d.climb > 0 ? '▲' : '▼'}</em>{/if}</b></span>{/if}
  {#if d.deep !== null}<span class="cell"><small>Depth</small><b>{d.deep > 0.3 ? Math.round(d.deep) : 'Surface'}{#if Math.abs(d.climb) > 0.5 && d.deep > 0.3}<em>{d.climb > 0 ? '▲' : '▼'}</em>{/if}</b></span><span class="cell"><small>Ballast</small><i class="bar wet"><u style="width:{d.ballast}%"></u></i></span>{/if}
  {#if d.fuel !== null}<span class="cell"><small>Fuel</small><i class="bar" class:bad={d.fuel < 15}><u style="width:{d.fuel}%"></u></i></span>{/if}
  {#if d.wet > 2}<span class="cell"><small>Water aboard</small><i class="bar wet" class:bad={d.wet > 45}><u style="width:{d.wet}%"></u></i></span>{/if}
  {#if d.auto}<span class="cell auto"><small>Autopilot</small><b>{d.auto}</b></span>{/if}
  {#if d.worn > 0}<span class="cell"><small>Damage</small><b>{d.worn}%</b></span>{/if}
  {#if low}<span class="warn">{d.fuel !== null && d.fuel < 1 ? 'Out of fuel' : 'No power'}</span>{/if}
</div>
<style>
  .dash { display: flex; align-items: center; gap: 18px; padding: 8px 18px; background: var(--hud, rgba(13, 15, 21, 0.68)); border-radius: var(--r); color: #fff; backdrop-filter: var(--hud-blur, none); pointer-events: none !important; font-variant-numeric: tabular-nums; } .slim { padding: 4px 14px; gap: 14px; }
  .name { font-weight: 650; max-width: 160px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .speed { display: flex; align-items: baseline; gap: 6px; min-width: 96px; } .speed b { font-size: 2rem; line-height: 1; min-width: 2ch; text-align: right; } .slim .speed b { font-size: 1.2rem; } small { color: #c4ccdb; font-size: 0.74rem; font-weight: 550; }
  .gas { position: relative; width: 10px; height: 40px; background: rgba(255, 255, 255, 0.16); border-radius: 3px; overflow: hidden; } .gas:not(.lever)::after { content: ''; position: absolute; left: 0; right: 0; top: calc(50% - 1px); height: 2px; background: #fff; } .gas i { position: absolute; left: 0; right: 0; background: var(--brand); }
  .cell { display: grid; gap: 3px; justify-items: start; min-width: 40px; } .cell b { font-size: 1.02rem; line-height: 1.1; } .cell em { font-style: normal; font-size: 0.7rem; margin-left: 4px; color: #ffd77a; } .bar { width: 74px; height: 8px; background: rgba(255, 255, 255, 0.18); border-radius: 3px; overflow: hidden; margin: 4px 0; } .bar u { display: block; height: 100%; background: #e8b04a; } .wet u { background: #5aa7f0; } .bad u { background: #ff6a5a; }
  .auto b { font-size: 0.86rem; color: #9fe3b4; white-space: nowrap; }
  .warn { color: #ffb1a8; font-weight: 700; }
</style>
