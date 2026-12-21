<script lang="ts">
  import Icon from './Icon.svelte'
  let { value = 0, size = 18, pick }: { value?: number | null; size?: number; pick?: (n: number) => void } = $props()
  let over = $state(0)
  const shown = $derived(over || value || 0)
</script>
{#if pick}
  <span class="s" role="radiogroup" aria-label="Rating" tabindex="-1" onmouseleave={() => (over = 0)}>{#each [1, 2, 3, 4, 5] as n}<button type="button" role="radio" aria-checked={value === n} aria-label="{n} star{n > 1 ? 's' : ''}" class:lit={n <= shown} onmouseenter={() => (over = n)} onclick={() => pick(n)}><Icon name="star" {size} /></button>{/each}</span>
{:else}
  <span class="s" role="img" aria-label="{(value ?? 0).toFixed(1)} out of 5">{#each [1, 2, 3, 4, 5] as n}<span class="b"><Icon name="star" {size} /><span class="o" style="width:{Math.max(0, Math.min(1, shown - n + 1)) * 100}%"><Icon name="star" {size} /></span></span>{/each}</span>
{/if}
<style>.s { display: inline-flex; gap: 2px; color: var(--line); } .lit { color: var(--gold); } .b { position: relative; } .o { position: absolute; left: 0; top: 0; overflow: hidden; color: var(--gold); } button { padding: 2px; }</style>
