<script lang="ts">
  // Inventory window: the item catalog, the backpack and the hotbar.
  import type { Game } from '../../game/game'
  import { hud } from '../../game/hud.svelte'
  import { CATEGORIES, itemInfo, searchItems } from '../../game/items'
  import { app, saveSettings } from '../app.svelte'
  import Icon from '../Icon.svelte'
  import Item from './Item.svelte'
  let { game }: { game: Game } = $props()
  const inv = $derived(game.inv)
  let q = $state(''), cat = $state('All'), at = $state([0, 0]), over = $state<{ slot?: number; item?: string } | null>(null), drag = $state<{ b: 0 | 2; list: number[] } | null>(null), box: HTMLElement
  let grabbed = -1, last = { i: -1, t: 0 }, sweep = false
  const list = $derived(cat === 'Saved' ? [] : searchItems(q, cat))
  const plan = $derived.by(() => { void hud.slots; return drag && drag.list.length > 1 ? inv.spread(drag.list, drag.b, false) : new Map<number, number>() })
  function down(e: PointerEvent, i: number) {
    e.preventDefault(); (document.activeElement as HTMLElement)?.blur?.()
    const now = performance.now(), twice = last.i === i && now - last.t < 280; last = { i, t: now }
    if (e.button === 1) return inv.clone(i)
    if (e.shiftKey) { sweep = true; return inv.quickMove(i) }
    if (inv.cursor) { if (twice && e.button === 0) { last.i = -1; return inv.collect() } drag = { b: e.button === 2 ? 2 : 0, list: [i] } }
    else { if (e.button === 2) inv.right(i); else inv.left(i); grabbed = i }
  }
  function enter(i: number) { over = { slot: i }; if (sweep) inv.quickMove(i); else if (drag && !drag.list.includes(i)) drag.list = [...drag.list, i] }
  function up(e: PointerEvent) {
    sweep = false
    if (drag) { const d = drag; drag = null; if (inv.spreadTargets(d.list).length > 1) inv.spread(d.list, d.b); else if (d.b === 2) inv.right(d.list[0]); else inv.left(d.list[0]) }
    // Pressing, dragging and letting go over another slot also works.
    else if (grabbed >= 0 && inv.cursor && over?.slot !== undefined && over.slot !== grabbed) { if (e.button === 2) inv.right(over.slot); else inv.left(over.slot) }
    grabbed = -1
  }
  function outside(e: PointerEvent) { if (box.contains(e.target as Node)) return; const s = inv.takeCursor(e.button !== 2); if (s) game.throwItem(s.id, s.n); else if (!hud.cursor) game.resume() }
  function key(e: KeyboardEvent) {
    if ((e.target as HTMLElement).closest('input')) { if (e.key === 'Enter') (e.target as HTMLElement).blur(); return }
    const d = /^Digit([1-9])$/.exec(e.code)
    if (d && over) { e.preventDefault(); if (over.slot !== undefined) inv.swapHotbar(over.slot, +d[1] - 1); else if (over.item) inv.catalogToHotbar(over.item, +d[1] - 1) }
    else if (e.code === app.settings.keys.drop && over?.slot !== undefined) { const s = inv.take(over.slot, e.ctrlKey); if (s) game.throwItem(s.id, s.n) }
    else if (e.key === 'Delete' && over?.slot !== undefined) { inv.slots[over.slot] = null; inv.changed() }
    else if ((e.ctrlKey && e.code === 'KeyF') || e.key === '/') { e.preventDefault(); box.querySelector('input')?.focus() }
  }
  const store = (k: number) => { app.settings.hotbars[k] = inv.slots.slice(0, 9).map((s) => s?.id ?? null); saveSettings() }
  const load = (k: number) => { app.settings.hotbars[k]?.forEach((id, i) => { inv.slots[i] = id && itemInfo(id) ? { id, n: itemInfo(id)!.max } : null }); inv.changed() }
  const tip = $derived(hud.cursor ? '' : over?.item ?? (over?.slot !== undefined ? hud.slots[over.slot]?.id : ''))
  const info = $derived(itemInfo(tip ?? ''))
</script>
<svelte:window onkeydown={key} onpointerup={up} onpointermove={(e) => (at = [e.clientX / app.settings.uiScale, e.clientY / app.settings.uiScale])} />
{#snippet slot(i: number)}{@const s = hud.slots[i]}{@const p = plan.get(i)}
  <button class="slot" class:sel={i === hud.selected && i < 9} class:plan={p !== undefined} data-slot={i} aria-label={s ? `${itemInfo(s.id)?.name}, ${s.n}` : 'Empty slot'} onpointerdown={(e) => down(e, i)} onpointerenter={() => enter(i)} onpointerleave={() => (over = null)} oncontextmenu={(e) => e.preventDefault()}>{#if p !== undefined && hud.cursor}<Item id={hud.cursor.id} n={p} />{:else if s}<Item id={s.id} n={s.n} />{/if}</button>{/snippet}
<div class="veil bag" role="presentation" onpointerdown={outside} oncontextmenu={(e) => e.preventDefault()}>
  <div class="card win" bind:this={box} role="dialog" aria-label="Inventory">
    <div class="head"><span class="find"><Icon name="search" size={17} /><input bind:value={q} placeholder="Search blocks and tools" aria-label="Search items" oninput={() => cat === 'Saved' && (cat = 'All')} /></span><button class="btn small" title="Empty the inventory" onclick={() => inv.clear()}><Icon name="trash" size={16} />Clear</button><button class="btn small" aria-label="Close" onclick={() => game.resume()}><Icon name="close" size={16} /></button></div>
    <div class="cats">{#each [...CATEGORIES, 'Saved'] as c}<button class="tag" class:on={cat === c} onclick={() => (cat = c)}>{c === 'Saved' ? 'Saved hotbars' : c}</button>{/each}</div>
    {#if cat === 'Saved'}<div class="list saved">{#each [1, 2, 3, 4, 5, 6, 7, 8, 9] as k}{@const h = app.settings.hotbars[k]}<div class="row" style="flex-wrap:nowrap"><b class="num dim">{k}</b><button class="layout" disabled={!h} onclick={() => load(k)} aria-label="Use saved hotbar {k}">{#each h ?? Array(9).fill(null) as id}<span class="mini">{#if id}<Item {id} size={30} />{/if}</span>{/each}</button><button class="btn small" onclick={() => store(k)}>{h ? 'Replace' : 'Save here'}</button></div>{/each}</div>
    {:else}<div class="list items">{#each list as i (i.id)}<button class="slot flat" data-item={i.id} aria-label={i.name} onpointerdown={(e) => { e.preventDefault(); inv.catalog(i.id, e.button, e.shiftKey); if (e.button === 0) last.i = -1 }} onpointerenter={() => (over = { item: i.id })} onpointerleave={() => (over = null)} oncontextmenu={(e) => e.preventDefault()}><Item id={i.id} /></button>{:else}<p class="dim none">Nothing is called that.</p>{/each}</div>{/if}
    <div class="slots">{#each Array(27) as _, i}{@render slot(i + 9)}{/each}</div>
    <div class="slots hot">{#each Array(9) as _, i}{@render slot(i)}{/each}</div>
    <p class="hint">Shift-click moves a stack. Drag to spread it. Right-click takes half or places one. Number keys send items to the hotbar.</p>
  </div>
</div>
{#if hud.cursor}<div class="cur" style="left:{at[0]}px;top:{at[1]}px"><Item id={hud.cursor.id} n={hud.cursor.n - [...plan].reduce((a, [i, n]) => a + n - (hud.slots[i]?.n ?? 0), 0)} size={48} /></div>{/if}
{#if info}<div class="tip" style="left:{at[0]}px;top:{at[1]}px"><b>{info.name}</b><span>{info.tool ? info.tool.hint : info.cat}</span></div>{/if}
<style>
  .bag { position: absolute; z-index: 20; user-select: none; } .win { padding: 16px; width: 560px; display: grid; gap: 11px; } .head { display: flex; gap: 9px; } .find { flex: 1; position: relative; color: var(--dim); } .find :global(svg) { position: absolute; left: 11px; top: 9px; } .find input { min-height: 34px !important; padding-left: 36px !important; color: var(--text); }
  .cats { display: flex; flex-wrap: wrap; gap: 5px; } .list { height: 262px; overflow-y: auto; background: var(--bg-2); border-radius: 8px; padding: 8px; align-content: start; } .items { display: grid; grid-template-columns: repeat(auto-fill, 52px); gap: 3px; justify-content: center; } .saved { display: grid; gap: 8px; } .none { grid-column: 1/-1; text-align: center; padding: 30px; }
  .slot { width: 54px; height: 54px; border-radius: 7px; background: var(--bg-2); display: grid; place-items: center; box-shadow: inset 0 3px 0 rgba(0, 0, 0, 0.22); touch-action: none; } .flat { width: 52px; height: 52px; background: none; box-shadow: none; } .slot:hover { background: var(--line); } .slot.sel { outline: 2px solid var(--brand); outline-offset: -2px; } .slot.plan { background: color-mix(in srgb, var(--brand) 30%, var(--bg-2)); }
  .slots { display: grid; grid-template-columns: repeat(9, 54px); gap: 4px; justify-content: center; } .hot { padding-top: 9px; border-top: 1px solid var(--line); }
  .layout { display: flex; gap: 2px; background: var(--card); padding: 3px; border-radius: 7px; } .layout:hover:not(:disabled) { background: var(--line); } .mini { width: 34px; height: 34px; display: grid; place-items: center; }
  .cur, .tip { position: absolute; z-index: 40; pointer-events: none !important; } .cur { transform: translate(-50%, -50%); } .tip { transform: translate(16px, 14px); display: grid; padding: 7px 11px; background: #0d0f15; color: #fff; border-radius: 7px; max-width: 260px; font-size: 0.9rem; } .tip span { color: #a9b2c5; font-size: 0.82rem; }
</style>
