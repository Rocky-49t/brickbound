<script lang="ts">
  // The window with the backpack in it. Above the backpack: the catalog, the player, a crafting table or a container.
  import type { Game } from '../../game/game'
  import { sound } from '../../game/audio'
  import { hud, toast } from '../../game/hud.svelte'
  import { ARMOR0, BOX, GRID, OFF, OUT } from '../../game/inventory'
  import { CAT_ICON, CATEGORIES, itemInfo, searchItems } from '../../game/items'
  import { keyName } from '../../game/settings'
  import { app, myAvatar, saveSettings } from '../app.svelte'
  import Icon from '../Icon.svelte'
  import Book from './Book.svelte'
  import Makes from './Makes.svelte'
  import Hold from './Hold.svelte'
  import Doll from './Doll.svelte'
  import { isNuke } from '../../weapons/nuke'
  import Item from './Item.svelte'
  let { game, zoom }: { game: Game; zoom: number } = $props()
  const S = 44, inv = $derived(game.inv)
  let q = $state(''), cat = $state('All'), over = $state<{ slot?: number; item?: string } | null>(null), drag = $state<{ b: 0 | 2; list: number[] } | null>(null)
  let box: HTMLElement, held = $state<HTMLElement>(), tipEl = $state<HTMLElement>(), at = [0, 0], book = $state(localStorage.getItem('bb-book') === '1'), leaf = $state(false), top = $state(0), W = $state(innerWidth), H = $state(innerHeight), tall = $state(420), wide = $state(480)
  let grabbed = -1, last = { i: -1, t: 0 }, sweep = false
  const make = $derived(hud.mode === 'creative'), view = $derived(hud.bench || (make && !hud.side ? 'catalog' : 'self'))
  /** Whether the recipes are open. In creative mode they start out closed every time, since everything can be taken from the catalog. */
  const open = $derived(make && view === 'self' ? leaf : book)
  // Whoever opens the catalog can start typing right away. The key that opened it must not end up in the search, not even while it is held down.
  let find = $state<HTMLInputElement>(), held0 = true
  $effect(() => { if (view !== 'catalog' || !find) return; held0 = true; const f = find, r = requestAnimationFrame(() => f.focus({ preventScroll: true })); return () => cancelAnimationFrame(r) })
  const list = $derived(view !== 'catalog' || cat === 'Saved' ? [] : searchItems(q, cat, game.scale)), from = $derived(Math.max(0, Math.floor(top / S) - 1) * 9), shown = $derived(list.slice(from, from + 72))
  const plan = $derived.by(() => { void hud.slots; return drag && drag.list.length > 1 ? inv.spread(drag.list, drag.b, false) : new Map<number, number>() })
  // Shrinks to fit when the browser window is small.
  const fit = $derived(Math.min(1, (H / zoom - 12) / (tall + 4), (W / zoom - 12) / (wide + 4)))
  const EMPTY = ['M5 4h14l1 9H4zM7 13v4M17 13v4', 'M6 4l4 2h4l4-2 3 5-4 2v9H7v-9L3 9z', 'M7 4h10l1 16h-4l-2-9-2 9H6z', 'M6 5h4v11H4v-4zM14 5h4l2 7v4h-6z']
  function down(e: PointerEvent, i: number) {
    e.preventDefault(); (document.activeElement as HTMLElement)?.blur?.()
    const now = performance.now(), twice = last.i === i && now - last.t < 280; last = { i, t: now }
    if (e.button === 1) { if (make) inv.clone(i); return }
    if (e.shiftKey) { sweep = true; return inv.quickMove(i) }
    if (inv.cursor && i !== OUT) { if (twice && e.button === 0) { last.i = -1; return inv.collect() } drag = { b: e.button === 2 ? 2 : 0, list: [i] } }
    else { if (e.button === 2) inv.right(i); else inv.left(i); grabbed = i === OUT ? -1 : i }
  }
  function enter(i: number) { over = { slot: i }; if (sweep && i !== OUT) inv.quickMove(i); else if (drag && !drag.list.includes(i)) drag.list = [...drag.list, i] }
  function up(e: PointerEvent) {
    sweep = false
    if (drag) { const d = drag; drag = null; if (inv.spreadTargets(d.list).length > 1) inv.spread(d.list, d.b); else if (d.b === 2) inv.right(d.list[0]); else inv.left(d.list[0]) }
    // Pressing, dragging and letting go over another slot also works.
    else if (grabbed >= 0 && inv.cursor && over?.slot !== undefined && over.slot !== grabbed) { if (e.button === 2) inv.right(over.slot); else inv.left(over.slot) }
    grabbed = -1
  }
  function outside(e: PointerEvent) { if (box.contains(e.target as Node)) return; const s = inv.takeCursor(e.button !== 2); if (s) game.throwItem(s.id, s.n, s.w); else if (!hud.cursor) game.resume() }
  function key(e: KeyboardEvent) {
    const d = /^Digit([1-9])$/.exec(e.code), K = app.settings.keys, typing = (e.target as HTMLElement).closest('input')
    if (typing) {
      if (e.repeat && held0) return e.preventDefault()
      if (e.key === 'Enter') return typing.blur()
      // Over an item, numbers still put it in the hotbar.
      if (!(d && over && !e.ctrlKey) && !(e.key === 'Delete' && over?.slot !== undefined && !q)) return
    }
    const n = d ? +d[1] - 1 : e.code === K.swap ? OFF : -1
    if (n >= 0 && over) { e.preventDefault(); if (over.slot !== undefined) inv.swapHotbar(over.slot, n); else if (over.item && n < 9) inv.catalogToHotbar(over.item, n) }
    else if (e.code === K.drop && over?.slot !== undefined) { const s = inv.take(over.slot, e.ctrlKey); if (s) game.throwItem(s.id, s.n, s.w) }
    else if (e.key === 'Delete' && make && over?.slot !== undefined) { inv.slots[over.slot] = null; inv.changed() }
    else if ((e.ctrlKey && e.code === 'KeyF') || e.key === '/') { e.preventDefault(); box.querySelector('input')?.focus() }
  }
  // The held item and the label follow the pointer without redrawing the window.
  function follow(e: PointerEvent) { at = [e.clientX / zoom, e.clientY / zoom]; place() }
  function place() {
    if (held) held.style.transform = `translate(${at[0]}px,${at[1]}px) translate(-50%,-50%)`
    if (tipEl) { const w = tipEl.offsetWidth, h = tipEl.offsetHeight; tipEl.style.transform = `translate(${Math.min(at[0] + 16, W / zoom - w - 6)}px,${Math.min(at[1] + 14, H / zoom - h - 6)}px)` }
  }
  $effect(() => { void hud.cursor; void tip; place() })
  const store = (k: number) => { app.settings.hotbars[k] = inv.slots.slice(0, 9).map((s) => s?.id ?? null); saveSettings() }
  const load = (k: number) => { app.settings.hotbars[k]?.forEach((id, i) => { inv.slots[i] = id && itemInfo(id) ? { id, n: itemInfo(id)!.max } : null }); inv.changed() }
  const bin = () => { if (inv.cursor) { inv.cursor = null; inv.changed() } else inv.clear() }
  const tip = $derived(hud.cursor ? '' : over?.item ?? (over?.slot !== undefined ? hud.slots[over.slot]?.id : '') ?? ''), info = $derived(itemInfo(tip))
  const wear = $derived(over?.slot !== undefined ? hud.slots[over.slot]?.w ?? 0 : 0)
  const facts = $derived.by(() => { const i = info; if (!i) return []; const o: string[] = []; if (i.dmg) o.push(`${i.dmg} attack damage`); if (i.rate && hud.combat) o.push(`${i.rate} attack speed`); if (i.armor) o.push(`${i.armor} armor`); if (i.food) o.push(`Restores ${i.food[0] / 2} hunger`); if (i.dur) o.push(`${i.dur - wear} of ${i.dur} uses left`); return o })
  /** Places in weapons, and what goes there. */
  const HELD: Record<string, [number, string][]> = { breech: [[1, 'Shell'], [1, 'Blast powder']], hardpoint: [[4, 'One heavy, two medium or four light, or a single nuclear bomb']], gun_mount: [[1, 'Gun'], [1, 'Ammunition']], arm: [[1, 'Tool, or nothing'], [4, 'What it carries']] }
  const TITLE: Record<string, string> = { self: 'Crafting', table: 'Crafting table', chest: 'Chest', chest2: 'Large chest', barrel: 'Barrel', furnace: 'Furnace', grave: 'Gravestone' }
  const setCat = (c: string) => { over = null; cat = c; top = 0; box.querySelector('.list')?.scrollTo(0, 0) }
</script>
<svelte:window onkeydown={key} onkeyup={() => (held0 = false)} onpointerup={up} onpointermove={follow} onpointerover={follow} bind:innerWidth={W} bind:innerHeight={H} />
{#snippet slot(i: number, kind = '')}{@const s = hud.slots[i]}{@const p = plan.get(i)}
  <button class="slot {kind}" class:sel={i === hud.selected && i < 9} class:plan={p !== undefined} data-slot={i} aria-label={s ? `${itemInfo(s.id)?.name}, ${s.n}` : 'Empty slot'} onpointerdown={(e) => down(e, i)} onpointerenter={() => enter(i)} onpointerleave={() => (over = null)} oncontextmenu={(e) => e.preventDefault()}>{#if p !== undefined && hud.cursor}<Item id={hud.cursor.id} n={p} w={hud.cursor.w} size={36} />{:else if s}<Item id={s.id} n={s.n} w={s.w} size={36} />{:else if i >= ARMOR0 && i < OFF}<svg viewBox="0 0 24 24"><path d={EMPTY[i - ARMOR0]} /></svg>{:else if i === OFF}<svg viewBox="0 0 24 24"><path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z" /></svg>{/if}</button>{/snippet}
<div class="veil bag" role="presentation" onpointerdown={outside} oncontextmenu={(e) => e.preventDefault()}>
  <div class="wrap" style="zoom:{fit}" bind:this={box} bind:offsetHeight={tall} bind:offsetWidth={wide}>
    {#if open && view !== 'catalog' && view !== 'chest' && view !== 'chest2' && view !== 'barrel' && view !== 'furnace' && view !== 'grave' && view !== 'mill' && view !== 'hold'}<Book {game} hover={(id) => (over = id ? { item: id } : null)} />{/if}
    {#if view === 'hold'}<Hold {game} of={hud.mill} />{/if}
    {#if view === 'mill'}<Makes of={hud.mill} hover={(id) => (over = id ? { item: id } : null)} />{/if}
    <div class="card win" class:loads={view === 'hold'} role="dialog" aria-label="Inventory">
      {#if view === 'catalog'}
        <div class="cats" role="tablist">{#each [...CATEGORIES, 'Saved'] as c}<button role="tab" aria-selected={cat === c} class:on={cat === c} data-tip={c === 'Saved' ? 'Saved hotbars' : c === 'All' ? 'Everything' : c} aria-label={c} onclick={() => setCat(c)}>{#if CAT_ICON[c]}<Item id={CAT_ICON[c]} size={24} />{:else}<Icon name={c === 'All' ? 'search' : 'star'} size={18} />{/if}</button>{/each}</div>
        <div class="head"><b>{cat === 'Saved' ? 'Saved hotbars' : cat === 'All' ? 'Everything' : cat}</b><input bind:this={find} bind:value={q} placeholder="Search" aria-label="Search items" oninput={() => { over = null; if (cat !== 'All') setCat('All'); top = 0; box.querySelector('.list')?.scrollTo(0, 0) }} /></div>
        {#if cat === 'Saved'}<div class="list saved">{#each [1, 2, 3, 4, 5, 6, 7, 8, 9] as k}{@const h = app.settings.hotbars[k]}<div class="keep"><button class="layout" disabled={!h} onclick={() => load(k)} aria-label="Use saved hotbar {k}">{#each h ?? Array(9).fill(null) as id}<span class="mini">{#if id}<Item {id} size={28} />{/if}</span>{/each}</button><button class="btn small" onclick={() => store(k)}>{h ? 'Replace' : 'Save'}</button></div>{/each}</div>
        {:else}<div class="list" onscroll={(e) => (top = e.currentTarget.scrollTop)}><div style="height:{Math.max(5, Math.ceil(list.length / 9)) * S}px;padding-top:{(from / 9) * S}px" class="items">{#each shown as i (i.id)}<button class="slot flat" data-item={i.id} aria-label={i.name} onpointerdown={(e) => { e.preventDefault(); inv.catalog(i.id, e.button, e.shiftKey); if (e.button === 0) last.i = -1 }} onpointerenter={() => (over = { item: i.id })} onpointerleave={() => (over = null)} oncontextmenu={(e) => e.preventDefault()}><Item id={i.id} size={36} /></button>{:else}<p class="dim none">Nothing is called that.</p>{/each}</div></div>{/if}
      {:else}
        <div class="head"><b>{view === 'grave' && hud.owner ? `Here lies ${hud.owner}` : view === 'mill' || view === 'hold' ? itemInfo(hud.mill)?.name : TITLE[view]}</b>{#if view === 'grave'}<button class="btn small" onclick={() => { inv.takeAll(); sound.ui('pop'); if (inv.boxItems().some((s) => s)) toast('There is no room for the rest') }}>Collect all</button>{/if}{#if view === 'self' || view === 'table'}<button class="btn small bk" class:on={open} data-tip="Recipes" aria-label="Recipes" aria-pressed={open} onclick={() => { if (make && view === 'self') { leaf = !leaf; return } book = !book; localStorage.setItem('bb-book', book ? '1' : '') }}><Icon name="book" size={17} /></button>{/if}</div>
        <div class="up {view}">
          {#if view === 'self'}<div class="worn">{#each [0, 1, 2, 3] as i}{@render slot(ARMOR0 + i)}{/each}</div><div class="doll"><Doll avatar={myAvatar()} gear={[0, 1, 2, 3].map((i) => hud.slots[ARMOR0 + i]?.id ?? '')} w={122} h={176} /></div><div class="offs">{@render slot(OFF)}</div>
            <div class="craft g2">{#each [0, 1, 2, 3] as i}{@render slot(GRID + i)}{/each}</div><span class="arrow"></span>{@render slot(OUT, 'out')}
          {:else if view === 'table'}<div class="craft g3">{#each Array(9) as _, i}{@render slot(GRID + i)}{/each}</div><span class="arrow"></span>{@render slot(OUT, 'out')}
          {:else if view === 'furnace'}<div class="oven">{@render slot(BOX)}<span class="flame" style="--k:{hud.cook.heat ? hud.cook.fire / hud.cook.heat : 0}"><i></i></span>{@render slot(BOX + 1)}</div><span class="arrow" style="--k:{hud.cook.at}"><i></i></span>{@render slot(BOX + 2, 'out')}
          {:else if view === 'mill'}<div class="craft g2">{#each [0, 1, 2, 3] as i}{@render slot(BOX + i)}{/each}</div><div class="going"><span class="arrow" style="--k:{hud.cook.at}"><i></i></span><span class="power" class:off={hud.cook.fire < 0.02} role="img" aria-label="Power {Math.round(hud.cook.fire * 100)} percent"><i style="width:{hud.cook.fire * 100}%"></i></span><small>{hud.mill === 'reactor' ? (hud.cook.fire < 0.02 ? 'Cold' : `At ${Math.round(hud.cook.fire * 100)}% speed`) : hud.cook.fire < 0.02 ? 'No power' : `Power ${Math.round(hud.cook.fire * 100)}%`}</small></div><div class="craft">{#each [4, 5] as i}{@render slot(BOX + i, 'out')}{/each}</div>
          {:else if view === 'hold'}<div class="held">{#each HELD[hud.mill] ?? [] as [n, t], i}<span>{#each Array(n) as _, j}{@render slot(BOX + (i ? HELD[hud.mill][0][0] : 0) + j)}{/each}<small>{t}</small></span>{/each}{#if hud.mill === 'hardpoint' && [0, 1, 2, 3].some((i) => isNuke(hud.slots[BOX + i]?.id))}<button class="btn main small" onclick={() => { const k = game.boxKey; game.resume(); setTimeout(() => game.nukeAt(k), 180) }}>Set and arm it</button>{/if}</div>
          {:else if view === 'grave'}<div><div class="slots gear">{#each [0, 1, 2, 3] as i}{@render slot(BOX + ARMOR0 + i)}{/each}<span></span>{@render slot(BOX + OFF)}</div><div class="slots">{#each Array(27) as _, i}{@render slot(BOX + i + 9)}{/each}</div><div class="slots hot">{#each Array(9) as _, i}{@render slot(BOX + i)}{/each}</div></div>
          {:else}<div class="slots">{#each Array(view === 'chest2' ? 54 : 27) as _, i}{@render slot(BOX + i)}{/each}</div>{/if}
        </div>
      {/if}
      <div class="base"><div><div class="slots">{#each Array(27) as _, i}{@render slot(i + 9)}{/each}</div><div class="slots hot">{#each Array(9) as _, i}{@render slot(i)}{/each}</div></div>
        {#if make}<div class="col"><button class="slot act x" aria-label="Delete items" data-tip={hud.cursor ? 'Delete this' : 'Empty the inventory'} onclick={bin}><Icon name="close" size={22} /></button><button class="slot act" class:on={view !== 'catalog'} aria-label="Armor and crafting" data-tip={view === 'catalog' ? 'Armor and crafting' : 'All items'} onclick={() => { if (hud.bench) return; over = null; hud.side = !hud.side; for (const s of hud.side ? [] : inv.emptyGrid()) game.throwItem(s.id, s.n, s.w); inv.changed() }}><Icon name={view === 'catalog' ? 'avatar' : 'games'} size={22} /></button></div>{/if}</div>
    </div>
  </div>
</div>
{#if hud.cursor}<div class="cur" bind:this={held}><Item id={hud.cursor.id} n={hud.cursor.n - [...plan].reduce((a, [i, n]) => a + n - (hud.slots[i]?.n ?? 0), 0)} w={hud.cursor.w} size={40} /></div>{/if}
{#if info}<div class="tip" bind:this={tipEl}><b>{info.name}</b>{#if info.tool?.hint || info.hint}<span>{info.tool?.hint ?? info.hint}</span>{/if}{#each facts as f}<span class="fact">{f}</span>{/each}</div>{/if}
<style>
  .bag { position: absolute; z-index: 20; user-select: none; padding: 0; overflow: hidden; } .wrap { display: flex; gap: 8px; align-items: stretch; } .win { padding: 12px; display: grid; gap: 9px; align-content: end; }
  .cats { display: flex; justify-content: space-between; gap: 1px; } .cats button { width: 0; min-width: 25px; height: 32px; display: grid; place-items: center; border-radius: 6px 6px 0 0; background: var(--bg-2); color: var(--soft); border-bottom: 3px solid transparent; flex: 1; } .cats button:hover { background: var(--line); } .cats .on { background: var(--card-2); border-color: var(--brand); color: var(--text); }
  .head { display: flex; justify-content: space-between; align-items: center; gap: 12px; min-height: 30px; } .head b { font-size: 0.98rem; white-space: nowrap; } .head input { width: 190px; min-height: 30px; padding: 3px 10px; } .bk { padding: 0 9px; }
  .list { height: 220px; overflow-y: auto; background: var(--bg-2); border-radius: var(--r-s); width: 100%; scrollbar-gutter: stable; } .items { display: grid; grid-template-columns: repeat(9, 1fr); column-gap: 2px; grid-auto-rows: 44px; align-content: start; justify-items: center; box-sizing: border-box; } .none { grid-column: 1/-1; text-align: center; padding: 30px; } .saved { padding: 8px; display: grid; gap: 6px; align-content: start; } .keep { display: flex; gap: 8px; align-items: center; justify-content: space-between; }
  .slot { width: 42px; height: 42px; border-radius: var(--slot-r, 6px); background: var(--slot, var(--bg-2)); display: grid; place-items: center; box-shadow: var(--slot-sh, inset 0 2px 0 rgba(0, 0, 0, 0.25)); touch-action: none; } .flat { width: 44px; height: 44px; background: none; box-shadow: none; } .slot:hover { background: var(--line); } .slot.sel { outline: 2px solid var(--brand); outline-offset: -2px; } .slot.plan { background: color-mix(in srgb, var(--brand) 30%, var(--bg-2)); } .slot svg { width: 24px; fill: none; stroke: var(--dim); stroke-width: 2; stroke-linejoin: round; opacity: 0.55; } .out { width: 54px; height: 54px; }
  .base { display: flex; gap: 9px; align-items: end; } .slots { display: grid; grid-template-columns: repeat(9, 42px); gap: 2px; } .hot { margin-top: 9px; } .col { display: grid; gap: 9px; } .act { color: var(--soft); background: var(--card-2); box-shadow: 0 3px 0 var(--edge); height: 39px; margin-bottom: 3px; } .act:active { transform: translateY(3px); box-shadow: none; } .x { color: var(--bad); } .x:hover { background: var(--bad); color: #fff; } .act.on { background: var(--brand); color: var(--on-brand); }
  .up { display: flex; align-items: center; justify-content: center; gap: 12px; min-height: 178px; width: 394px; } .up.chest, .up.chest2, .up.barrel, .up.grave { min-height: 0; } .gear { margin-bottom: 9px; } .worn { display: grid; gap: 2px; } .doll { background: var(--bg-2); border-radius: var(--r-s); } .offs { align-self: end; } .craft { display: grid; gap: 2px; } .g2 { grid-template-columns: 42px 42px; } .g3 { grid-template-columns: repeat(3, 42px); } .self { gap: 7px; } .table, .furnace { gap: 26px; }
  .arrow { width: 30px; height: 22px; flex: none; background: linear-gradient(90deg, var(--good) calc(var(--k, 0) * 100%), var(--line) 0); clip-path: polygon(0 32%, 58% 32%, 58% 0, 100% 50%, 58% 100%, 58% 68%, 0 68%); } .self .arrow { width: 20px; height: 18px; } .oven { display: grid; gap: 6px; justify-items: center; } .flame { width: 22px; height: 26px; background: linear-gradient(0deg, #ff9b2f calc(var(--k) * 100%), var(--line) 0); clip-path: polygon(50% 0, 72% 28%, 100% 62%, 80% 100%, 20% 100%, 0 62%, 24% 40%, 34% 52%); }
  .win.loads { align-content: space-between; } .up.hold { min-height: 110px; } .held { display: flex; gap: 30px; } .held span { display: flex; flex-wrap: wrap; gap: 4px; justify-content: center; align-content: center; } .held small { flex-basis: 100%; text-align: center; color: var(--dim); }
  .mill { gap: 22px; } .going { display: grid; gap: 7px; justify-items: center; width: 92px; } .going small { color: var(--dim); font-size: 0.8rem; } .power { width: 100%; height: 8px; border-radius: 4px; background: var(--line); overflow: hidden; } .power i { display: block; height: 100%; background: var(--good); } .power.off { background: color-mix(in srgb, var(--bad) 55%, var(--line)); }
  .layout { display: flex; gap: 2px; background: var(--card); padding: 3px; border-radius: 7px; } .layout:hover:not(:disabled) { background: var(--line); } .mini { width: 30px; height: 30px; display: grid; place-items: center; }
  .cur, .tip { position: absolute; left: 0; top: 0; z-index: 40; pointer-events: none !important; will-change: transform; } .tip { display: grid; padding: 7px 11px; background: rgba(13, 15, 21, 0.95); color: #fff; border-radius: 7px; max-width: 250px; font-size: 0.9rem; } .tip span { color: #a9b2c5; font-size: 0.82rem; } .tip .fact { color: #8fd6a8; }
</style>
