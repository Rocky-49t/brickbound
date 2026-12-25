<script lang="ts">
  // What a weapon can do and how it is set, beside the window with what is in it.
  import type { Cfg } from '../../net/codec'
  import type { Game } from '../../game/game'
  import { pageFor } from '../../content/handbook'
  import { FORMS } from '../../works/forms'
  import { useOf } from '../../factory/uses'
  import { BOX } from '../../game/inventory'
  import { hud } from '../../game/hud.svelte'
  import Icon from '../Icon.svelte'
  import Item from './Item.svelte'
  let { game, of }: { game: Game; of: string } = $props()
  const W = game.workshop, k = game.boxKey, form = FORMS[of], page = pageFor(of)
  let c = $state<Cfg>({ ...W.cfg(k) }), v = $state.raw(W.about(k))
  $effect(() => { const t = setInterval(() => (v = W.about(k)), 250); return () => clearInterval(t) })
  // An arm has settings that depend on the tool in it, and places to take things from and put them.
  const use = $derived.by(() => { void hud.slots; return of === 'arm' ? useOf(game.inv.slots[BOX]?.id) : null }), f0 = $derived({ ...c, use }), arm = $derived(of === 'arm' && use), spots = $derived.by(() => { void v; return { take: W.places(k, 'take'), put: W.places(k, 'put') } })
  const choose = (what: 'take' | 'put') => { game.resume(); W.choose(k, what) }
  const set = (id: string, x: unknown) => { c = { ...c, [id]: x }; W.save(k, { [id]: x }); v = W.about(k) }
</script>
<div class="card hold" role="region" aria-label="What it can do">
  <div class="spread"><b>What it can do</b>{#if page}<button class="btn small" aria-label="Read about it in the handbook" data-tip="Read about it in the handbook" onclick={() => game.read(page.id)}><Icon name="book" size={16} /></button>{/if}</div>
  <dl class="num">{#each v.lines as l}<div class:why={!l.name}>{#if l.name}<dt>{l.name}</dt>{/if}<dd>{l.value}{#if l.part !== undefined}<i class="bar"><u class:low={l.part < 0.6} style="width:{l.part * 100}%"></u></i>{/if}</dd></div>{/each}</dl>
  {#if arm}{#each [['take', use === 'carry' ? 'Takes from' : 'Helps itself from', use === 'carry' ? 'what lies on the ground' : 'chests beside it'], ['put', 'Puts things', 'into chests beside it']] as [q, t, def]}{@const n = spots[q as 'take']}
    <div class="f"><span>{t}</span><span class="row">{n ? `${n} ${n === 1 ? 'place' : 'places'}` : def}</span><span class="row"><button class="btn small" onclick={() => choose(q as 'take')}>{n ? 'Change' : 'Choose'}</button>{#if n}<button class="btn small" onclick={() => { W.forget(k, q); v = W.about(k) }}>Clear</button>{/if}</span></div>{/each}{/if}
  {#each form?.fields ?? [] as f (f.id)}{#if !f.when || f.when(f0)}
    {#if f.type === 'num' && of !== 'breech'}<label class="f"><span>{f.name}{f.unit ? `, ${f.unit}` : ''}</span><input class="num" type="number" min={f.min} max={f.max} step={f.step ?? 1} value={Number(c[f.id] ?? f.def)} onchange={(e) => { const n = Number(e.currentTarget.value); if (Number.isFinite(n)) set(f.id, Math.max(f.min, Math.min(f.max, n))) }} /></label>
    {:else if f.type === 'items'}<div class="f"><span>{f.name}</span><span class="row">{#each (c[f.id] as string[] | undefined) ?? [] as id}<button class="tile" aria-label="Take off the list" data-tip="Take off the list" onclick={() => { const l = (c[f.id] as string[]).filter((q) => q !== id); set(f.id, l.length ? l : undefined) }}><Item {id} n={1} size={32} /></button>{/each}<button class="btn small" disabled={!game.inv.held} onclick={() => { const h = game.inv.held!.id, l = (c[f.id] as string[] | undefined) ?? []; if (!l.includes(h) && l.length < 12) set(f.id, [...l, h]) }}>Add what I hold</button></span></div>
    {:else if f.type === 'num'}{@const x = Number(c[f.id] ?? 0)}<label class="f"><span>{f.name}</span><select value={String(x)} onchange={(e) => set(f.id, +e.currentTarget.value || undefined)}><option value="0">As many as the walls stand</option>{#each Array(f.max) as _, i}<option value={String(i + 1)}>{i + 1}</option>{/each}</select></label>
    {:else if f.type === 'pick'}<label class="f"><span>{f.name}</span><select value={String(c[f.id] ?? f.def)} onchange={(e) => set(f.id, e.currentTarget.value === f.def ? undefined : e.currentTarget.value)}>{#each f.of as [q, t]}<option value={q}>{t}</option>{/each}</select></label>
    {:else if f.type === 'yes'}<label class="check"><input type="checkbox" checked={!!(c[f.id] ?? f.def)} onchange={(e) => set(f.id, e.currentTarget.checked === f.def ? undefined : e.currentTarget.checked)} />{f.name}</label>{/if}
  {/if}{/each}
</div>
<style>
  .tile { all: unset; cursor: pointer; padding: 1px; border: 1px solid var(--line); border-radius: 4px; } .tile:hover, .tile:focus-visible { border-color: var(--brand); } .f .num { width: 100%; }
  .hold { width: 248px; padding: 11px; display: grid; gap: 10px; align-content: start; max-height: 440px; overflow-y: auto; } dl { margin: 0; display: grid; gap: 7px; font-size: 0.92rem; } dl div { display: grid; grid-template-columns: 78px minmax(0, 1fr); gap: 8px; } dl .why { grid-template-columns: 1fr; } dt { color: var(--dim); } dd { margin: 0; }
  .bar { display: block; height: 7px; margin-top: 4px; background: var(--line); border-radius: 3px; overflow: hidden; } .bar u { display: block; height: 100%; background: var(--good); } .bar .low { background: #e0954f; } .f { display: grid; gap: 5px; font-size: 0.92rem; } .f span { color: var(--dim); } .f select { width: 100%; } .check { display: flex; gap: 9px; align-items: center; font-size: 0.92rem; }
</style>
