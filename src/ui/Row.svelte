<script lang="ts">
  import type { Card } from '../backend'
  import GameCard from './GameCard.svelte'
  let { title, games, more }: { title: string; games: Card[]; more?: string } = $props()
</script>
{#if games.length}<section><div class="spread"><h2>{title}</h2>{#if more}<a class="btn quiet small" href={more}>See all</a>{/if}</div><div class="rowx">{#each games as g (g.id)}<div><GameCard game={g} /></div>{/each}</div></section>{/if}
<style>section { display: grid; gap: 12px; } .rowx { display: grid; grid-auto-flow: column; grid-auto-columns: 218px; gap: 16px; overflow-x: auto; padding: 4px 2px 12px; scroll-snap-type: x proximity; } .rowx > div { scroll-snap-align: start; min-width: 0; }</style>
