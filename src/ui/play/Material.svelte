<script lang="ts">
  import { CATEGORIES, searchItems } from '../../game/items'
  import Item from './Item.svelte'
  let { pick, close }: { pick: (id: string) => void; close: () => void } = $props()
  let q = $state(''), cat = $state('All')
  const list = $derived(searchItems(q, cat).filter((i) => !i.tool))
</script>
<div class="card m" role="dialog" aria-label="Choose a block"><div class="row" style="flex-wrap:nowrap"><!-- svelte-ignore a11y_autofocus --><input autofocus bind:value={q} placeholder="Search blocks" aria-label="Search blocks" onkeydown={(e) => { if (e.key === 'Enter' && list[0]) pick(list[0].id); if (e.key === 'Escape') { e.stopPropagation(); close() } }} /><select bind:value={cat} style="width:120px" aria-label="Category">{#each CATEGORIES.slice(0, -1) as c}<option>{c}</option>{/each}</select></div>
  <div class="g">{#each list as i (i.id)}<button title={i.name} aria-label={i.name} onclick={() => pick(i.id)}><Item id={i.id} size={38} /></button>{/each}</div></div>
<style>.m { padding: 12px; width: 330px; display: grid; gap: 9px; background: var(--card-2); position: absolute; right: calc(100% + 10px); top: 0; } .g { display: grid; grid-template-columns: repeat(auto-fill, 44px); gap: 3px; max-height: 330px; overflow: auto; justify-content: center; } .g button { width: 44px; height: 44px; display: grid; place-items: center; border-radius: 7px; } .g button:hover { background: var(--line); }</style>
