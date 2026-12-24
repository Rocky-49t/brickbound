<script lang="ts">
  // What a machine can make, beside its window.
  import { itemInfo } from '../../game/items'
  import { options, TAG_NAME } from '../../game/recipes'
  import { MAKES } from '../../works/makes'
  import Item from './Item.svelte'
  let { of, hover }: { of: string; hover: (id: string) => void } = $props()
  const list = $derived(MAKES[of] ?? []), LIQUID: Record<string, string> = { oil: 'oil_bucket', fuel: 'fuel_bucket', water: 'water_bucket' }
  const name = (i: string) => (i[0] === '#' ? TAG_NAME[i.slice(1)] : itemInfo(i)?.name ?? i)
</script>
{#snippet thing(id: string, n: number, label: string)}<span class="t" role="img" aria-label="{n} {label}" onpointerenter={() => hover(id)} onpointerleave={() => hover('')}><Item {id} {n} size={30} /></span>{/snippet}
<div class="card makes" role="region" aria-label="What it makes"><b>What it makes</b>
  <div class="list">{#each list as r}<div class="row"><span>{#each r.in as [q, n]}{@render thing(options(q)[0], n, name(q))}{/each}{#if r.drink}{@render thing(LIQUID[r.drink[0]], r.drink[1], name(LIQUID[r.drink[0]]))}{/if}</span><i class="to"></i><span>{#each r.out as [q, n]}{@render thing(q, n, name(q))}{/each}{#if r.pour}{@render thing(LIQUID[r.pour[0]], r.pour[1], name(LIQUID[r.pour[0]]))}{/if}</span></div>{/each}</div>
</div>
<style>
  .makes { width: 232px; padding: 11px; display: flex; flex-direction: column; gap: 8px; min-height: 0; max-height: 440px; } .list { overflow-y: auto; display: grid; gap: 4px; align-content: start; } .row { display: grid; grid-template-columns: 1fr 16px 64px; align-items: center; gap: 6px; padding: 5px 7px; background: var(--bg-2); border-radius: var(--r-s); } .row > span { display: flex; gap: 5px; } .row > span:first-child { justify-content: end; } .t { display: grid; } .to { width: 16px; height: 12px; background: var(--dim); clip-path: polygon(0 32%, 50% 32%, 50% 0, 100% 50%, 50% 100%, 50% 68%, 0 68%); }
</style>
