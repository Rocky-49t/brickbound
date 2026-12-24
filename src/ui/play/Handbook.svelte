<script lang="ts">
  // The handbook: a list of pages on the left, the page on the right, each with something small that works.
  import { tick } from 'svelte'
  import { CHAPTERS, pageOf, pages, search, type Page } from '../../content/handbook'
  import { assetOf } from '../../game/editor/assets'
  import { assetShot } from '../../game/editor/prefab'
  import type { Game } from '../../game/game'
  import { hud, toast } from '../../game/hud.svelte'
  import { itemInfo } from '../../game/items'
  import { needs, options, RECIPES, TAG_NAME } from '../../game/recipes'
  import { ACTIONS, keyName, type Action } from '../../game/settings'
  import { INS, OUTS } from '../../works/forms'
  import Icon from '../Icon.svelte'
  import Item from './Item.svelte'
  let { game }: { game: Game } = $props()
  let q = $state(''), past = $state<string[]>([]), list = $state<HTMLElement>(), body = $state<HTMLElement>()
  const id = $derived(hud.page || 'start'), page = $derived(pageOf(id) ?? pageOf('start')!), found = $derived(q.trim() ? search(q) : null), make = $derived(hud.mode === 'creative')
  const go = (to: string, back = false) => { if (to === id) return; if (!back) past.push(id); hud.page = to; body?.scrollTo(0, 0); void show() }
  const show = async () => { await tick(); list?.querySelector('.on')?.scrollIntoView({ block: 'nearest' }) }
  $effect(() => { void show() })
  /** Text with the names of keys as this player has set them. */
  const words = (t: string) => t.split(/(\{\w+\})/).map((s) => (s[0] === '{' && s.slice(1, -1) in ACTIONS ? { k: keyName(game.settings.keys[s.slice(1, -1) as Action]) } : { t: s }))
  const recipe = $derived(page.part ? RECIPES.find((r) => r.out === page.part) : page.id === 'grapple' ? RECIPES.find((r) => r.out === 'grappling_hook') : undefined)
  const ins = $derived((page.part && page.part !== 'logic' ? INS[page.part] : undefined)?.map(([k, t]) => t || k)), outs = $derived((page.part ? OUTS[page.part] : undefined)?.map(([k, t]) => t || k))
  const asset = $derived(page.ex ? assetOf(page.ex) : undefined), small = $derived(!asset || asset.id !== page.id)
  const place = () => { hud.screen = 'none'; game.editor.place(page.ex!) }
  const outline = () => { const k = game.workshop.plans.near(); if (k === null) return toast('Put down a Blueprint Table first. The outline appears beside it.'); game.workshop.plans.hold(k, { name: asset!.name, id: asset!.id }) }
</script>
{#snippet say(t: string)}{#each words(t) as w}{#if 'k' in w}<kbd>{w.k}</kbd>{:else}{w.t}{/if}{/each}{/snippet}
{#snippet row(p: Page)}<button class="pg" class:on={p.id === page.id} aria-current={p.id === page.id ? 'page' : undefined} onclick={() => go(p.id)}><Item id={p.icon} n={1} size={24} /><span class="cut">{p.title}</span></button>{/snippet}
<div class="veil v" role="presentation" onmousedown={(e) => { if (e.target === e.currentTarget) game.resume() }}><div class="card hb" role="dialog" aria-label="Handbook">
  <div class="left"><input bind:value={q} placeholder="Search the handbook" aria-label="Search the handbook" />
    <nav bind:this={list} aria-label="Pages">{#if found}{#each found as p (p.id)}{@render row(p)}{:else}<p class="dim">Nothing matches.</p>{/each}
      {:else}{#each CHAPTERS as c}<h3>{c}</h3>{#each pages().filter((p) => p.chapter === c) as p (p.id)}{@render row(p)}{/each}{/each}{/if}</nav></div>
  <div class="right"><div class="spread head"><span class="row" style="flex-wrap:nowrap;min-width:0">{#if past.length}<button class="btn small" aria-label="Back" data-tip="Back" onclick={() => go(past.pop()!, true)}><Icon name="back" size={16} /></button>{/if}<Item id={page.icon} n={1} size={36} /><h2 class="cut">{page.title}</h2></span><button class="btn small" onclick={() => game.resume()}>Close</button></div>
    <div class="body" bind:this={body}>
      {#if asset}<figure>{#await assetShot(asset.id, () => asset.make(0))}<span class="im"></span>{:then u}<img src={u} alt="" />{/await}<figcaption>{#if small}<b>{asset.name}</b><span>{asset.text}</span>{:else}<span>{@render say(page.text[0])}</span>{/if}
        <span class="row">{#if make}<button class="btn small main" onclick={place}><Icon name="stamp" size={16} />Place it</button>{/if}<button class="btn small" class:main={!make} onclick={outline}><Icon name="layers" size={16} />Take its blueprint</button></span></figcaption></figure>{/if}
      {#each small ? page.text : page.text.slice(1) as t}<p>{@render say(t)}</p>{/each}
      {#if page.tips?.length}<ul>{#each page.tips as t}<li>{@render say(t)}</li>{/each}</ul>{/if}
      {#if ins?.length || outs?.length}<div class="io">{#if ins?.length}<div><h4>Signals in</h4><p class="dim">{ins.join(', ')}</p></div>{/if}{#if outs?.length}<div><h4>Signals out</h4><p class="dim">{outs.join(', ')}</p></div>{/if}</div>{/if}
      {#if recipe}<h4>How to make {recipe.n > 1 ? recipe.n : 'it'}</h4><div class="row make"><span class="grid" style="grid-template-columns:repeat({recipe.w},38px)">{#each recipe.cells as c}<span class="cell">{#if c}<Item id={options(c)[0]} n={1} size={32} />{/if}</span>{/each}</span><Icon name="play" size={18} /><span class="cell big"><Item id={recipe.out} n={recipe.n} size={40} /></span>
        <small class="dim">{[...needs(recipe)].map(([i, n]) => `${n} × ${i[0] === '#' ? TAG_NAME[i.slice(1)] : itemInfo(i)?.name}`).join(', ')}</small></div>{/if}
      {#if page.see?.length}<h4>See also</h4><div class="row">{#each page.see as s}{@const p = pageOf(s)!}<button class="btn small" onclick={() => go(s)}>{p.title}</button>{/each}</div>{/if}
    </div></div>
</div></div>
<style>
  .v { position: absolute; z-index: 20; } .hb { width: min(960px, 100%); height: min(660px, 88vh); display: grid; grid-template: minmax(0, 1fr) / 284px minmax(0, 1fr); overflow: hidden; }
  .left { display: grid; grid-template-rows: auto minmax(0, 1fr); gap: 10px; padding: 14px 0 0 14px; background: var(--bg-2); } .left input { width: calc(100% - 14px); } nav { overflow: auto; padding: 0 8px 14px 0; display: grid; align-content: start; gap: 1px; scrollbar-gutter: stable; }
  h3 { font-size: 0.82rem; color: var(--dim); margin: 14px 0 4px 6px; } h3:first-child { margin-top: 2px; } .pg { display: flex; align-items: center; gap: 9px; padding: 4px 8px; min-height: 32px; border-radius: var(--r-s); text-align: left; min-width: 0; } .pg:hover { background: var(--card-2); } .pg.on { background: var(--brand); color: var(--on-brand); } .pg span { min-width: 0; }
  .right { display: grid; grid-template-rows: auto minmax(0, 1fr); min-width: 0; } .head { padding: 14px 18px 10px; } h2 { font-size: 1.35rem; min-width: 0; } .body { overflow: auto; padding: 0 18px 20px; } .body p { margin: 0 0 10px; line-height: 1.5; max-width: 62ch; } ul { margin: 4px 0 12px; padding-left: 20px; display: grid; gap: 6px; max-width: 62ch; line-height: 1.45; } h4 { margin: 16px 0 6px; font-size: 0.95rem; }
  figure { margin: 0 0 14px; display: grid; grid-template-columns: 220px minmax(0, 1fr); gap: 14px; align-items: center; background: var(--bg-2); border-radius: var(--r-s); padding: 10px; } figure img, .im { width: 100%; aspect-ratio: 4/3; object-fit: contain; } figcaption { display: grid; gap: 7px; } figcaption .row { gap: 8px; margin-top: 4px; }
  .io { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 0 20px; } .io h4 { margin-top: 8px; } .make { gap: 14px; } .grid { display: grid; gap: 3px; } .cell { width: 38px; height: 38px; display: grid; place-items: center; background: var(--bg-2); border-radius: 4px; } .cell.big { width: 50px; height: 50px; } .make small { flex: 1 1 180px; }
  kbd { font: inherit; font-weight: 650; padding: 0 6px; border-radius: 4px; background: var(--card-2); border: 1px solid var(--line); white-space: nowrap; }
  @media (max-width: 760px) { .hb { grid-template-columns: 170px minmax(0, 1fr); } figure { grid-template-columns: 1fr; } }
</style>
