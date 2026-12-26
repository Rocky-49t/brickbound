<script lang="ts" module>
  import { plainNuke, type Nuke } from '../../weapons/nuke'
  // The bench keeps what was on it.
  let kept: Nuke = plainNuke('t')
</script>
<script lang="ts">
  // Where the parts of a nuclear bomb are put together.
  import type { Game } from '../../game/game'
  import { sound } from '../../game/audio'
  import { hud } from '../../game/hud.svelte'
  import { itemInfo } from '../../game/items'
  import { nukeId, NUKE_COST, NUKE_KINDS, nukeText, tidyNuke, YIELDS } from '../../weapons/nuke'
  import { nukeRule } from '../../weapons/nukes'
  import { pageFor } from '../../content/handbook'
  import Icon from '../Icon.svelte'
  import Item from './Item.svelte'
  import NukeSet from './NukeSet.svelte'
  let { game }: { game: Game } = $props()
  let n = $state.raw<Nuke>(kept), made = $state(0)
  const free = $derived(hud.mode === 'creative'), page = pageFor('bomb_bench'), id = $derived(nukeId(n)), rule = nukeRule(game.rules), y = $derived(YIELDS[n.kind])
  const have = $derived.by(() => { void hud.slots; return (q: string) => (q.startsWith('nuke:f') ? game.inv.slots.slice(0, 41).reduce((a, s) => a + (s?.id.startsWith('nuke:f.') ? s.n : 0), 0) : game.inv.count(q)) }), can = $derived(free || NUKE_COST[n.kind].every(([q, c]) => have(q) >= c))
  const put = (o: Partial<Nuke>) => { n = kept = tidyNuke({ ...n, ...o }); sound.ui('click') }
  const make = () => { if (game.build(n)) { made = Date.now(); sound.fx('ratchet'); sound.fx('clank') } }
</script>
<div class="veil v" role="presentation" onpointerdown={(e) => { if (e.target === e.currentTarget) game.resume() }}>
  <div class="card win" role="dialog" aria-label="Bomb Assembly Bench">
    <header class="spread"><h2>Bomb Assembly Bench</h2><span class="row">{#if page}<button class="btn small" aria-label="Read about it in the handbook" data-tip="Read about it in the handbook" onclick={() => game.read(page.id)}><Icon name="book" size={16} /></button>{/if}<button class="btn small" aria-label="Close" onclick={() => game.resume()}><Icon name="close" size={16} /></button></span></header>
    {#if rule !== 'on'}<p class="rule">{rule === 'off' ? 'Nuclear bombs are switched off in this world. They can be built and dropped, but never go off.' : 'In this world they only put on a show: nothing is damaged and nobody is hurt.'} An owner can change that in the world settings, or with /gamerule nukes.</p>{/if}
    <div class="kinds" role="group" aria-label="Kind">{#each NUKE_KINDS as k}<button class="kind" class:on={n.kind === k} aria-pressed={n.kind === k} onclick={() => put({ kind: k })}><Item id={nukeId(plainNuke(k))} n={1} size={52} /><b>{YIELDS[k].name}</b><small class="num">{YIELDS[k].reach * 2} blocks wide</small></button>{/each}</div>
    <div class="body"><NukeSet {n} {put} />
      <div class="side"><div class="show"><Item {id} n={1} size={96} /><h3>{y.name}</h3><p>{nukeText(n)}.</p></div>
        <div class="cost">{#each NUKE_COST[n.kind] as [q, c]}<span class:no={!free && have(q) < c}><Item id={q} n={1} size={30} /><span>{q.startsWith('nuke:f') ? 'Any Fission Bomb' : itemInfo(q)?.name}</span><b class="num">{free ? c : `${Math.min(999, have(q))}/${c}`}</b></span>{/each}</div>
        <button class="btn main" disabled={!can} onclick={make}>Build it</button>
        <p class="dim small">{made && Date.now() - made < 1e9 ? 'Done. Hang it on a hardpoint, then arm it before you let go.' : free ? 'In creative mode this costs nothing.' : can ? 'It is built safe. It does nothing until somebody arms it.' : 'You are missing some of this.'}</p></div></div>
  </div>
</div>
<style>
  .v { position: absolute; z-index: 20; padding: 14px; } .win { width: min(880px, 100%); max-height: 100%; overflow: auto; padding: 16px 18px; display: grid; gap: 14px; } .body { display: grid; grid-template-columns: minmax(0, 1fr) 296px; gap: 22px; align-items: start; } .rule { margin: 0; padding: 8px 12px; border-radius: var(--r-s); background: color-mix(in srgb, #e9b44a 22%, var(--bg-2)); font-size: 0.9rem; }
  .kinds { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; } .kind { display: grid; justify-items: center; gap: 2px; padding: 9px 6px; background: var(--bg-2); border-radius: var(--r-s); color: inherit; } .kind:hover { background: var(--line); } .kind small { color: var(--dim); } .on { outline: 2px solid var(--brand); outline-offset: -2px; }
  .side { display: grid; gap: 10px; } .show { display: grid; justify-items: center; text-align: center; gap: 4px; background: var(--bg-2); border-radius: var(--r-s); padding: 12px; } .show h3, .show p { margin: 0; } .cost { display: grid; gap: 4px; } .cost > span { display: grid; grid-template-columns: 32px minmax(0, 1fr) auto; align-items: center; gap: 8px; background: var(--bg-2); border-radius: var(--r-s); padding: 3px 10px 3px 6px; font-size: 0.9rem; } .no b { color: var(--bad); } .small { font-size: 0.85rem; margin: 0; }
  @media (max-width: 760px) { .body { grid-template-columns: 1fr; } .kinds { grid-template-columns: 1fr 1fr; } }
</style>
