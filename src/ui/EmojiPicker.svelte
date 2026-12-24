<script lang="ts" module>
  /** What was picked last, on every page. */
  let last: string[] = []
  try { last = JSON.parse(localStorage.getItem('bb-emoji') ?? '[]') } catch { /* no storage */ }
</script>
<script lang="ts">
  // A button that opens every emoji there is, by group, with a search and skin tones.
  import { tick } from 'svelte'
  import { GROUPS, insertEmoji, loadEmoji, myTone, searchEmoji, setTone, toned, TONES, type Face } from '../content/emoji'
  import Icon from './Icon.svelte'
  let { into, up = true, dark = false }: { /** The text box to write in. */ into: () => HTMLInputElement | HTMLTextAreaElement | undefined; up?: boolean; dark?: boolean } = $props()
  const TABS: Record<string, string> = { Recent: '🕒', Smileys: '😀', People: '👋', Nature: '🐻', Food: '🍔', Travel: '🚗', Activities: '⚽', Objects: '💡', Symbols: '💛', Flags: '🏁' }
  let open = $state(false), ready = $state(false), tab = $state('Smileys'), q = $state(''), tone = $state(myTone()), recent = $state<string[]>(last), over = $state<Face | null>(null), box = $state<HTMLElement>(), root: HTMLElement
  const show = $derived.by<Face[]>(() => { if (!ready) return []; if (q.trim()) return searchEmoji(q); if (tab === 'Recent') { const all = new Map(GROUPS.flatMap((g) => g.list).map((f) => [f.c, f])); return recent.map((c) => all.get(c)).filter((f) => !!f) } return GROUPS.find((g) => g.name === tab)?.list ?? [] })
  async function toggle() { open = !open; if (!open) return; q = ''; tab = recent.length ? 'Recent' : 'Smileys'; await loadEmoji(); ready = GROUPS.length > 0; await tick(); root.querySelector<HTMLInputElement>('.find')?.focus() }
  function pick(f: Face, more: boolean) {
    const el = into(); if (!el) return
    insertEmoji(el, toned(f.c, tone)); recent = last = [f.c, ...recent.filter((c) => c !== f.c)].slice(0, 36)
    try { localStorage.setItem('bb-emoji', JSON.stringify(last)) } catch { /* no storage */ }
    if (!more) open = false
  }
  const away = (e: PointerEvent) => { if (open && !root.contains(e.target as Node)) open = false }
  function key(e: KeyboardEvent) { if (!open) return; if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); open = false; into()?.focus() } else if (e.key === 'Enter' && (e.target as HTMLElement).classList.contains('find')) { e.preventDefault(); e.stopPropagation(); if (show[0]) pick(show[0], e.shiftKey) } }
  $effect(() => { void tab; void q; box?.scrollTo(0, 0) })
</script>
<svelte:window onpointerdown={away} />
<!-- svelte-ignore a11y_no_static_element_interactions -->
<span class="emo" class:dark bind:this={root} onkeydown={key}><button type="button" class="open" class:on={open} aria-label="Emoji" aria-expanded={open} data-tip="Emoji" onclick={toggle}><Icon name="smile" size={20} /></button>
  {#if open}<div class="pop card" class:up role="dialog" aria-label="Emoji">
    <div class="top"><input class="find" bind:value={q} placeholder="Search emoji" aria-label="Search emoji" autocomplete="off" /><span class="tones" role="radiogroup" aria-label="Skin tone">{#each TONES as _, i}<button type="button" role="radio" aria-checked={tone === i} aria-label="Skin tone {i}" class:on={tone === i} onclick={() => { tone = i; setTone(i) }}><i style="background:{['#ffcc33', '#f9d7bc', '#e0b893', '#bf8b66', '#9c643f', '#5c4636'][i]}"></i></button>{/each}</span></div>
    {#if !q.trim()}<div class="tabs" role="tablist">{#each Object.entries(TABS) as [k, c]}{#if k !== 'Recent' || recent.length}<button type="button" role="tab" aria-selected={tab === k} aria-label={k} data-tip={k} class:on={tab === k} onclick={() => (tab = k)}>{c}</button>{/if}{/each}</div>{/if}
    <div class="all" bind:this={box}>{#each show as f (f.c)}<button type="button" aria-label={f.names[0].replaceAll('_', ' ')} onpointerenter={() => (over = f)} onclick={(e) => pick(f, e.shiftKey)}>{toned(f.c, tone)}</button>{:else}<p class="dim">{ready ? 'Nothing matches.' : 'Loading…'}</p>{/each}</div>
    <div class="is">{#if over}<span>{toned(over.c, tone)}</span><b class="cut">:{over.names[0]}:</b>{:else}<span class="dim">Shift+click to add several</span>{/if}</div></div>{/if}</span>
<style>
  .emo { position: relative; display: inline-flex; flex: none; } .open { display: grid; place-items: center; width: 40px; height: 40px; border-radius: var(--r-s); color: var(--soft); } .open:hover, .open.on { color: var(--text); background: var(--card-2); }
  .pop { position: absolute; right: 0; top: calc(100% + 8px); width: 344px; max-width: 88vw; z-index: 40; padding: 10px; display: grid; gap: 8px; box-shadow: 0 12px 34px rgba(0, 0, 0, 0.42); color: var(--text); } .pop.up { top: auto; bottom: calc(100% + 8px); }
  .top { display: flex; gap: 8px; align-items: center; } .find { flex: 1; min-width: 0; } .tones { display: flex; } .tones button { padding: 4px 2px; } .tones i { display: block; width: 13px; height: 13px; border-radius: 50%; border: 2px solid transparent; background-clip: padding-box; } .tones .on i { outline: 2px solid var(--text); }
  .tabs { display: flex; justify-content: space-between; } .tabs button { font-size: 1.1rem; padding: 3px 4px 5px; border-bottom: 3px solid transparent; filter: grayscale(0.7); opacity: 0.75; } .tabs .on, .tabs button:hover { filter: none; opacity: 1; } .tabs .on { border-color: var(--brand); }
  .all { height: 236px; overflow-y: auto; display: grid; grid-template-columns: repeat(auto-fill, minmax(38px, 1fr)); align-content: start; } .all button { height: 38px; font-size: 1.5rem; line-height: 1; border-radius: var(--r-s); font-family: 'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif; } .all button:hover, .all button:focus-visible { background: var(--card-2); } .all p { grid-column: 1 / -1; padding: 10px; }
  .is { height: 24px; display: flex; gap: 8px; align-items: center; font-size: 0.86rem; } .dark .open { color: #d8deeb; } .dark .open:hover, .dark .open.on { background: rgba(255, 255, 255, 0.14); color: #fff; }
</style>
