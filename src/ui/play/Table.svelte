<script lang="ts">
  // The Blueprint Table: choosing what to build, and what it still takes.
  import { assetOf } from '../../game/editor/assets'
  import { assetShot, drawClip } from '../../game/editor/prefab'
  import type { Game } from '../../game/game'
  import { hud } from '../../game/hud.svelte'
  import type { Progress } from '../../game/plans'
  import type { V3 } from '../../motion/math'
  import { clipOf, type Plan } from '../../works/plans'
  import Icon from '../Icon.svelte'
  import Item from './Item.svelte'
  import Library from './Library.svelte'
  let { game }: { game: Game } = $props()
  const M = hud.machine!, P = game.workshop.plans, make = $derived(hud.mode === 'creative')
  let plan = $state.raw<Plan | undefined>(P.plan(M.k)), now = $state.raw<Progress | null>(null), choosing = $state(false), all = $state(false)
  const look = () => { plan = P.plan(M.k); now = plan ? P.progress(M.k) : null }
  look()
  $effect(() => { const t = setInterval(look, 300); return () => clearInterval(t) })
  const pic = $derived(plan ? (plan.id && !plan.seed ? assetShot(plan.id, () => assetOf(plan!.id!)!.make(0)) : Promise.resolve(drawClip(clipOf(plan)!, 176, 132))) : null)
  const take = (o: { name: string; id?: string; data?: string }) => P.hold(M.k, o), move = (d: V3, turn = 0) => { P.nudge(M.k, d, turn); look() }
  // Arrows move the outline the way one looks.
  const step = (side: number, ahead: number): V3 => { const a = Math.round(-game.p.yaw / (Math.PI / 2)) & 3, [x, z] = [[side, -ahead], [ahead, side], [-side, ahead], [-ahead, -side]][a]; return [x, 0, z] }
  const list = $derived(now ? (all ? now.need : now.need.slice(0, 8)) : []), share = $derived(now?.total ? now.done / now.total : 0)
</script>
{#if !plan || choosing}
  <Library {game} {take} />
{:else}
  <div class="wrap" role="presentation" onmousedown={(e) => { if (e.target === e.currentTarget) game.resume() }}>
    <div class="card pad stack win" role="dialog" aria-label="Blueprint Table">
      <div class="spread"><h2 class="cut">{plan.name}</h2><span class="row" style="flex-wrap:nowrap"><button class="btn small" aria-label="Read about it in the handbook" data-tip="Read about it in the handbook" onclick={() => game.read('blueprints')}><Icon name="book" size={16} /></button><button class="btn small" onclick={() => game.resume()}>Close</button></span></div>
      <div class="top">{#await pic then u}<img src={u} alt="" />{/await}<div class="stack" style="gap:6px"><b class="num">{now?.done.toLocaleString('en') ?? 0} of {now?.total.toLocaleString('en') ?? 0} in place</b><i class="bar"><u style="width:{share * 100}%"></u></i>
        {#if now?.other}<small class="dim">{now.other} {now.other === 1 ? 'spot has' : 'spots have'} something else in the way, shown in red</small>{/if}{#if now?.turned}<small class="dim">{now.turned} the wrong way round. Click {now.turned === 1 ? 'it' : 'them'} with the Wrench</small>{/if}</div></div>
      {#if now && now.done === now.total}<p><b>It is finished.</b> Take the outline away, or choose the next thing.</p>
      {:else}
        {#if make}<button class="btn main" onclick={() => { P.finish(M.k); setTimeout(look, 60) }}>Finish it at once</button>
        {:else}<p class="dim">{now?.boxes ? 'It is built by itself from what lies in the chests beside the table. You can also click the outline with the right blocks.' : 'Click the outline with the right blocks. Or put a chest beside the table and fill it: then it is built by itself.'}</p>{/if}
        {#if list.length}<div class="need"><small class="dim">Still missing</small>{#each list as q (q.item)}<div class:ok={q.have + q.box >= q.n}><Item id={q.item === '#flag' ? 'flag' : q.item} n={1} size={28} /><span class="cut">{q.name}</span><span class="num">{q.n.toLocaleString('en')}</span><small class="num dim">{q.box ? `${q.box} in chests` : ''}{q.box && q.have ? ', ' : ''}{q.have ? `${q.have} on you` : ''}</small></div>{/each}</div>
          {#if now && now.need.length > 8}<button class="btn small more" onclick={() => (all = !all)}>{all ? 'Show less' : `Show all ${now.need.length}`}</button>{/if}{/if}
      {/if}
      <div class="mv"><span>Move it</span><span class="keys"><button class="btn small" aria-label="Away from you" data-tip="Away from you" onclick={() => move(step(0, 1))}>↑</button><button class="btn small" aria-label="Towards you" data-tip="Towards you" onclick={() => move(step(0, -1))}>↓</button><button class="btn small" aria-label="Left" data-tip="Left" onclick={() => move(step(-1, 0))}>←</button><button class="btn small" aria-label="Right" data-tip="Right" onclick={() => move(step(1, 0))}>→</button><button class="btn small" onclick={() => move([0, 1, 0])}>Up</button><button class="btn small" onclick={() => move([0, -1, 0])}>Down</button><button class="btn small" onclick={() => P.hold(M.k, { name: plan!.name, id: plan!.id, seed: plan!.seed, data: plan!.data }, plan!.turns)}>By hand</button></span></div>
      <div class="row"><button class="btn small" onclick={() => (choosing = true)}><Icon name="stamp" size={15} />Another blueprint</button><button class="btn small" onclick={() => { P.forget(M.k); game.resume() }}>Take the outline away</button></div>
    </div>
  </div>
{/if}
<style>
  .wrap { position: absolute; inset: 0; z-index: 20; display: flex; justify-content: flex-end; align-items: center; padding: 24px; } .win { width: min(430px, 100%); max-height: 86vh; overflow: auto; gap: 12px; } h2 { font-size: 1.3rem; } p { margin: 0; }
  .top { display: grid; grid-template-columns: 116px minmax(0, 1fr); gap: 12px; align-items: center; } img { width: 116px; aspect-ratio: 4/3; object-fit: contain; background: var(--bg-2); border-radius: var(--r-s); } .bar { display: block; height: 9px; background: var(--line); border-radius: 4px; overflow: hidden; } .bar u { display: block; height: 100%; background: #4db36a; }
  .need { display: grid; gap: 3px; } .need > div { display: grid; grid-template-columns: 30px minmax(0, 1fr) auto; gap: 0 9px; align-items: center; } .need > div > small { grid-column: 2 / -1; margin-top: -4px; } .need > div > small:empty { display: none; } .ok .num { color: #4db36a; } .more { justify-self: start; } .mv { display: grid; grid-template-columns: 70px minmax(0, 1fr); align-items: center; font-weight: 550; } .keys { display: flex; flex-wrap: wrap; gap: 5px; }
</style>
