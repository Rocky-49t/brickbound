<script lang="ts">
  import { hud } from '../../game/hud.svelte'
  import Item from './Item.svelte'
  let { now, zoom, keys }: { now: number; zoom: number; keys: string } = $props()
  const g = $derived(hud.gun!), hit = $derived(now - hud.struck.at < 260)
</script>
{#if hud.locked && hud.screen === 'none'}
  {#if g.scope}<div class="scope" aria-hidden="true"><i class="v"></i><i class="h"></i>{#each [1, 2, 3] as n}<i class="t" style="top:calc(50% + {n * 5.5}vh)"></i>{/each}<b class="num">{g.scope}×</b></div>
  {:else if !g.aim}<div class="cross" style="--g:{Math.max(3, g.gap / zoom)}px" aria-hidden="true"><i></i><i></i><i></i><i></i></div>{/if}
  {#if g.busy > 0}<svg class="busy" viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="15" /><circle class="on" cx="18" cy="18" r="15" stroke-dasharray="{g.busy * 94.25} 94.25" /></svg>{/if}
{/if}
{#if hit}<div class="hit" class:head={hud.struck.head} class:last={hud.struck.last} aria-hidden="true"></div>{/if}
<div class="ammo" class:none={!g.n && !g.busy}>{#if g.item}<Item id={g.item} n={1} size={34} />{/if}<span class="num"><b>{g.n}</b>{#if g.most > 1}<small>/ {g.most}</small>{/if}</span><em class="num">{g.left < 0 ? '∞' : g.left}</em>{#if !g.n && !g.busy && g.left}<kbd>{keys}</kbd>{/if}</div>
<style>
  .cross, .hit, .busy { position: absolute; left: 50%; top: 50%; pointer-events: none !important; } .cross { mix-blend-mode: difference; } .cross i { position: absolute; background: #fff; transition: transform 0.05s; }
  .cross i:nth-child(1), .cross i:nth-child(2) { width: 2px; height: 8px; left: -1px; } .cross i:nth-child(3), .cross i:nth-child(4) { width: 8px; height: 2px; top: -1px; } .cross i:nth-child(1) { top: calc(var(--g) * -1 - 8px); } .cross i:nth-child(2) { top: var(--g); } .cross i:nth-child(3) { left: calc(var(--g) * -1 - 8px); } .cross i:nth-child(4) { left: var(--g); }
  .hit { width: 26px; height: 26px; margin: -13px; transform: rotate(45deg); --c: #fff; background: linear-gradient(var(--c) 0 0) 50% 0 / 2px 8px, linear-gradient(var(--c) 0 0) 50% 100% / 2px 8px, linear-gradient(var(--c) 0 0) 0 50% / 8px 2px, linear-gradient(var(--c) 0 0) 100% 50% / 8px 2px; background-repeat: no-repeat; filter: drop-shadow(0 0 1px #000); animation: out 0.26s forwards; } .hit.head { --c: #ffd257; } .hit.last { --c: #ff5648; width: 32px; height: 32px; margin: -16px; } @keyframes out { from { scale: 1.25; } 60% { opacity: 1; scale: 1; } to { opacity: 0; } }
  .busy { width: 34px; height: 34px; margin: -17px; transform: rotate(-90deg); fill: none; stroke: rgba(0, 0, 0, 0.45); stroke-width: 4; } .busy .on { stroke: #fff; }
  .scope { position: absolute; inset: 0; pointer-events: none !important; background: radial-gradient(circle at 50% 50%, transparent 0 43vh, rgba(0, 0, 0, 0.55) 43.6vh, #050608 45vh); } .scope i { position: absolute; background: rgba(8, 10, 12, 0.9); } .scope .v { left: calc(50% - 1px); width: 2px; top: calc(50% - 44vh); height: 88vh; } .scope .h { top: calc(50% - 1px); height: 2px; left: calc(50% - 44vh); width: 88vh; } .scope .t { left: calc(50% - 9px); width: 18px; height: 2px; } .scope b { position: absolute; left: calc(50% + 30vh); top: calc(50% + 24vh); color: rgba(8, 10, 12, 0.85); font-size: 0.86rem; }
  .ammo { position: absolute; right: 16px; bottom: 16px; display: flex; align-items: center; gap: 9px; padding: 7px 14px 7px 10px; color: #fff; background: var(--hud, rgba(13, 15, 21, 0.68)); border-radius: var(--r); pointer-events: none !important; } .ammo b { font-size: 1.55rem; line-height: 1; font-weight: 750; } .ammo small { font-size: 0.86rem; opacity: 0.7; margin-left: 4px; } .ammo em { font-style: normal; font-weight: 650; opacity: 0.85; padding-left: 10px; border-left: 2px solid rgba(255, 255, 255, 0.25); } .none b { color: #ff8b80; } kbd { font: inherit; font-size: 0.8rem; font-weight: 700; border: 2px solid rgba(255, 255, 255, 0.5); border-radius: 5px; padding: 0 6px; }
</style>
