<script lang="ts">
  import { thumb } from '../backend'
  let { game }: { game: { id: string; name: string; thumb_rev: number } } = $props()
  let src = $state<string | null>(null)
  $effect(() => { let on = true; void thumb(game).then((d) => { if (on) src = d }); return () => { on = false } })
  // Until a picture exists, draw a little skyline that is always the same for the same game.
  const seed = $derived([...game.id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7))
  const hues = $derived([12, 32, 158, 206, 262, 338][seed % 6])
  const cols = $derived(Array.from({ length: 16 }, (_, i) => 1 + (((seed >>> (i % 13)) * (i + 3)) % 6)))
</script>
<div class="t">
  {#if src}<img {src} alt="" loading="lazy" />
  {:else}<svg viewBox="0 0 160 90" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="160" height="90" fill="hsl({hues} 45% 72%)" /><circle cx={30 + (seed % 100)} cy="24" r="9" fill="hsl({hues} 80% 90%)" />{#each cols as h, i}{#each Array(h) as _, j}<rect x={i * 10} y={80 - j * 10} width="9.400" height="9.400" rx="1" fill="hsl({hues + (i * 7 + j * 5) % 24} 42% {30 + ((i * 5 + j * 3) % 5) * 4}%)" />{/each}{/each}</svg>{/if}
</div>
<style>.t { aspect-ratio: 16 / 9; width: 100%; background: var(--card-2); overflow: hidden; } img, svg { width: 100%; height: 100%; object-fit: cover; display: block; }</style>
