<script lang="ts">
  // Recipe book: what can be made here, and what it takes.
  import type { Game } from '../../game/game'
  import { hud } from '../../game/hud.svelte'
  import { itemInfo } from '../../game/items'
  import { canMake, needs, options, RECIPES, TAG_NAME, type Recipe } from '../../game/recipes'
  import Item from './Item.svelte'
  let { game, hover }: { game: Game; hover: (id: string) => void } = $props()
  let q = $state(''), group = $state('All'), only = $state(localStorage.getItem('bb-canmake') === '1'), top = $state(0), seen = $state.raw<Recipe | null>(null)
  const C = 6, S = 42
  const inv = $derived(game.inv), counts = $derived.by(() => { void hud.slots; return inv.counts() })
  // One entry for each thing that can be made, showing a way that works now if there is one.
  const all = $derived.by(() => {
    const m = new Map<string, { r: Recipe; ok: boolean }>(), g = inv.grid, w = q.toLowerCase().split(/\s+/).filter(Boolean)
    for (const r of RECIPES) {
      if (r.loose ? r.cells.length > g * g : r.w > g || r.h > g) continue
      if (group !== 'All' && r.group !== group) continue
      const n = itemInfo(r.out)?.name.toLowerCase(); if (!n || !w.every((x) => n.includes(x))) continue
      const ok = canMake(r, counts), o = m.get(r.out)
      if (!o || (ok && !o.ok)) m.set(r.out, { r, ok })
    }
    const l = [...m.values()]
    return only ? l.filter((x) => x.ok) : [...l.filter((x) => x.ok), ...l.filter((x) => !x.ok)]
  })
  const from = $derived(Math.max(0, Math.floor(top / S) - 1) * C), shown = $derived(all.slice(from, from + C * 12))
  const have = (i: string) => options(i).reduce((n, id) => n + (counts.get(id) ?? 0), 0)
  function use(r: Recipe, e: MouseEvent) { seen = r; if (canMake(r, counts)) inv.fillRecipe(r, e.shiftKey) }
</script>
<div class="card book" role="region" aria-label="Recipes">
  <input bind:value={q} placeholder="Search recipes" aria-label="Search recipes" />
  <div class="seg">{#each ['All', 'Building', 'Machines', 'Tools', 'Food', 'Other'] as g}<button class:on={group === g} onclick={() => { group = g; top = 0 }}>{g}</button>{/each}</div>
  <label class="check"><input type="checkbox" bind:checked={only} onchange={() => localStorage.setItem('bb-canmake', only ? '1' : '')} />Only what I can make</label>
  <div class="list" onscroll={(e) => (top = e.currentTarget.scrollTop)}><div style="height:{Math.max(3, Math.ceil(all.length / C)) * S}px;padding-top:{(from / C) * S}px">{#each shown as x (x.r.out)}<button class:no={!x.ok} class:on={seen === x.r} aria-label={itemInfo(x.r.out)?.name} onclick={(e) => use(x.r, e)} onpointerenter={() => hover(x.r.out)} onpointerleave={() => hover('')}><Item id={x.r.out} n={x.r.n} size={34} /></button>{:else}<p class="dim">{only ? 'Gather more materials and recipes will appear here.' : 'No recipe matches.'}</p>{/each}</div></div>
  {#if seen}<div class="need"><b>{itemInfo(seen.out)?.name}</b>{#each [...needs(seen)] as [i, n]}<span class:bad={have(i) < n}><Item id={options(i)[0]} size={24} />{n} × {i[0] === '#' ? TAG_NAME[i.slice(1)] : itemInfo(i)?.name}</span>{/each}</div>{/if}
</div>
<style>
  .book { width: 288px; padding: 11px; display: flex; flex-direction: column; gap: 8px; min-height: 0; max-height: 440px; } .book > input { min-height: 32px; padding: 4px 10px; } .seg button { padding: 4px 7px; font-size: 0.8rem; flex: 1; } .check { font-size: 0.86rem; }
  .list { flex: 1 1 120px; overflow-y: auto; background: var(--bg-2); border-radius: var(--r-s); scrollbar-gutter: stable; } .list > div { display: grid; grid-template-columns: repeat(6, 42px); grid-auto-rows: 42px; align-content: start; box-sizing: border-box; } .list button { display: grid; place-items: center; border-radius: 6px; } .list button:hover, .list .on { background: var(--line); } .no { opacity: 0.38; } p { grid-column: 1/-1; padding: 18px; text-align: center; }
  .need { display: grid; gap: 1px; font-size: 0.85rem; max-height: 128px; overflow: auto; } .need span { display: flex; align-items: center; gap: 7px; }
</style>
