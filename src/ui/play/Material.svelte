<script lang="ts">
  import { CATEGORIES, searchItems } from '../../game/items'
  import Item from './Item.svelte'
  let { pick, close, scale }: { pick: (id: string) => void; close: () => void; scale: 1 | 2 } = $props()
  let q = $state(''), cat = $state('All'), shown = $state(120)
  const list = $derived(searchItems(q, cat, scale).filter((i) => i.state)), air = $derived(cat === 'All' && 'air empty nothing remove'.includes(q.trim().toLowerCase()))
  $effect(() => { void q; void cat; shown = 120 })
</script>
<div class="card m" role="dialog" aria-label="Choose a block"><div class="row" style="flex-wrap:nowrap"><!-- svelte-ignore a11y_autofocus --><input autofocus bind:value={q} placeholder="Search blocks" aria-label="Search blocks" onkeydown={(e) => { e.stopPropagation(); if (e.key === 'Enter' && list[0]) pick(list[0].id); if (e.key === 'Escape') close() }} /><select bind:value={cat} style="width:120px" aria-label="Category">{#each CATEGORIES.slice(0, 9) as c}<option>{c}</option>{/each}</select></div>
  <div class="g" onscroll={(e) => { const t = e.currentTarget; if (t.scrollTop + t.clientHeight > t.scrollHeight - 200) shown += 120 }}>{#if air}<button data-tip="Air (removes blocks)" aria-label="Air" onclick={() => pick('air')}><Item id="air" size={38} /></button>{/if}{#each list.slice(0, shown) as i (i.id)}<button data-tip={i.name} aria-label={i.name} onclick={() => pick(i.id)}><Item id={i.id} size={38} /></button>{/each}</div></div>
<style>.m { padding: 12px; width: 330px; display: grid; gap: 9px; background: var(--card-2); position: absolute; right: calc(100% + 10px); top: 0; } .g { display: grid; grid-template-columns: repeat(auto-fill, 44px); gap: 3px; max-height: min(330px, 50vh); overflow: auto; justify-content: center; } .g button { width: 44px; height: 44px; display: grid; place-items: center; border-radius: 7px; } .g button:hover { background: var(--line); }</style>
