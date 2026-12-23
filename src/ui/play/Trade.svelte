<script lang="ts">
  // What a villager buys and sells. A click makes one trade, Shift and a click as many as possible.
  import { COIN, JOBS, NEED, RANKS, type TradeView } from '../../content/trades'
  import type { Game } from '../../game/game'
  import { hud } from '../../game/hud.svelte'
  import { itemInfo } from '../../game/items'
  import Item from './Item.svelte'
  let { game, t }: { game: Game; t: TradeView } = $props()
  const job = $derived(JOBS[t.job % JOBS.length]), free = $derived(hud.mode === 'creative')
  const have = $derived.by(() => { void hud.slots; return (id: string) => game.inv.count(id) })
  const next = $derived(t.rank < 5 ? Math.min(1, (t.xp - NEED[t.rank - 1]) / (NEED[t.rank] - NEED[t.rank - 1])) : 1)
  const name = (id: string) => itemInfo(id)?.name ?? id
</script>
<div class="veil" role="presentation" onpointerdown={(e) => { if (e.target === e.currentTarget) game.resume() }}>
  <div class="card win" role="dialog" aria-label="Trade with {t.name}">
    <header><span class="ic"><Item id={job.icon} size={40} /></span><div><h2>{t.name}</h2><p class="dim">{job.name}, {RANKS[t.rank - 1].toLowerCase()}</p></div>
      <span class="purse" title="Your Mosscoins"><Item id={COIN} size={30} /><b class="num">{have(COIN)}</b></span></header>
    <div class="xp" role="progressbar" aria-label="Trust" aria-valuenow={Math.round(next * 100)}><i style="width:{next * 100}%"></i></div>
    <p class="tip">“{t.tip}”</p>
    <div class="list">
      {#each t.offers as o, i (i)}
        {@const poor = !free && (have(o.a[0]) < o.a[1] || (o.b && have(o.b[0]) < o.b[1]))}
        <button class="deal" class:poor disabled={!o.left} onclick={(e) => game.deal(i, e.shiftKey)} aria-label="{o.a[1]} {name(o.a[0])} for {o.c[1]} {name(o.c[0])}">
          {#each [o.a, o.b] as p}{#if p}<span class="pay"><Item id={p[0]} n={p[1]} size={38} /><span class="l"><span>{#if p[1] > 1}<b class="num">{p[1]}</b>{/if} {name(p[0])}</span>{#if !free}<small class:short={have(p[0]) < p[1]}>you have {have(p[0])}</small>{/if}</span></span>{/if}{/each}
          <span class="arrow" aria-hidden="true"></span>
          <span class="pay"><Item id={o.c[0]} n={o.c[1]} size={38} /><span class="l"><span>{#if o.c[1] > 1}<b class="num">{o.c[1]}</b>{/if} {name(o.c[0])}</span><small>{o.left ? `${o.left} left` : 'Sold out, more tomorrow'}</small></span></span>
        </button>
      {/each}
    </div>
    <p class="dim foot">{#if t.rank < 5}Every trade earns trust. {RANKS[t.rank]}s get more offers.{' '}{/if}Hold Shift to trade as often as you can.{#if free} In creative mode trades are free.{/if}</p>
  </div>
</div>
<style>
  .veil { position: absolute; z-index: 20; } .win { width: min(500px, 94vw); padding: 16px; display: grid; gap: 11px; max-height: 92%; grid-template-rows: auto auto auto minmax(0, 1fr) auto; }
  header { display: flex; align-items: center; gap: 12px; } header div { flex: 1; } header h2 { font-size: 1.2rem; } header p { font-size: 0.9rem; } .ic { background: var(--bg-2); border-radius: var(--r-s); padding: 5px; } .purse { display: flex; align-items: center; gap: 5px; background: var(--bg-2); padding: 3px 12px 3px 6px; border-radius: var(--r-s); font-size: 1.1rem; }
  .xp { height: 7px; background: var(--bg-2); border-radius: var(--r-s); overflow: hidden; } .xp i { display: block; height: 100%; background: var(--good); transition: width 0.3s; } .tip { font-size: 0.9rem; color: var(--soft); }
  .list { display: grid; gap: 6px; overflow-y: auto; align-content: start; } .deal { display: grid; grid-auto-flow: column; grid-template-columns: 1fr; grid-auto-columns: auto 1fr; align-items: center; gap: 10px; padding: 7px 11px; background: var(--card-2); border-radius: var(--r-s); text-align: left; box-shadow: 0 2px 0 var(--edge); } .deal:hover:not(:disabled) { background: var(--line); } .deal:active:not(:disabled) { transform: translateY(2px); box-shadow: none; } .deal:disabled { opacity: 0.45; } .poor .arrow { opacity: 0.35; }
  .pay { display: flex; align-items: center; gap: 11px; min-width: 0; } .l { display: grid; font-weight: 600; font-size: 0.92rem; line-height: 1.25; } .l small { font-weight: 450; color: var(--dim); } .l .short { color: var(--bad); }
  .arrow { width: 26px; height: 19px; background: var(--good); clip-path: polygon(0 32%, 58% 32%, 58% 0, 100% 50%, 58% 100%, 58% 68%, 0 68%); } .foot { font-size: 0.82rem; }
</style>
