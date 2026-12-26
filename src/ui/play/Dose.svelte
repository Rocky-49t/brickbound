<script lang="ts">
  // Radiation: how much one has taken in, and what a Geiger counter reads.
  let { dose, rays }: { dose: number; rays: number } = $props()
</script>
<div class="dose num" class:bad={dose > 40} role="status" aria-label="Radiation {dose} of 100">
  <svg viewBox="-12 -12 24 24" aria-hidden="true"><g fill="currentColor">{#each [0, 120, 240] as d}<path d="M0 0 L-5 -8.66 A10 10 0 0 1 5 -8.66 Z" transform="rotate({d})" />{/each}</g></svg>
  {#if dose > 0}<i class="bar"><u style="width:{dose}%"></u></i>{#if dose > 40}<b>{dose > 95 ? 'You are dying of radiation' : 'Radiation makes you ill'}</b>{/if}{/if}
  {#if rays >= 0}<span>{rays < 2 ? 'Nothing here' : rays < 15 ? `Weak rays, ${rays}` : rays < 50 ? `Rays, ${rays}` : `Strong rays, ${rays}`}</span>{/if}
</div>
<style>
  .dose { display: flex; align-items: center; gap: 9px; padding: 3px 11px; background: var(--hud, rgba(13, 15, 21, 0.55)); border-radius: var(--r-s); color: #b8f06a; font-size: 0.84rem; font-weight: 600; pointer-events: none !important; } .bad { color: #ff9a6a; } svg { width: 17px; height: 17px; } .bar { width: 120px; height: 7px; border-radius: 3px; background: rgba(255, 255, 255, 0.2); overflow: hidden; } .bar u { display: block; height: 100%; background: currentColor; } b, span { color: #fff; }
</style>
