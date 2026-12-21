<script lang="ts">
  import { onMount } from 'svelte'
  import { rpc, type Card } from '../../backend'
  import { app, attempt } from '../app.svelte'
  import GameCard from '../GameCard.svelte'
  const SORTS = [['popular', 'Popular'], ['top', 'Top rated'], ['online', 'Most players'], ['new', 'Newest'], ['updated', 'Recently updated'], ['plays', 'Most played'], ['recent', 'Played by you'], ['friends', 'Friends playing']]
  const init = new URLSearchParams(app.q)
  let q = $state(init.get('q') ?? ''), sort = $state(init.get('sort') ?? 'popular'), tag = $state(init.get('tag') ?? ''), fav = $state(false), tags = $state<string[]>([]), games = $state<Card[] | null>(null), more = $state(false), busy = $state(false)
  let run = 0, t = 0
  async function load(add = false) {
    const n = ++run; busy = true
    const r = await attempt(() => rpc<Card[]>('bb_games', { p_q: q.trim(), p_tag: tag, p_sort: sort, p_limit: 24, p_offset: add ? games!.length : 0, p_only: fav ? 'favorites' : undefined }))
    if (n !== run) return
    busy = false; if (r) { games = add ? [...games!, ...r] : r; more = r.length === 24 }
  }
  $effect(() => { app.q; const s = new URLSearchParams(app.q); if (s.has('q')) q = s.get('q')!; if (s.has('sort')) sort = s.get('sort')!; if (s.has('tag')) tag = s.get('tag')! })
  $effect(() => { q; sort; tag; fav; clearTimeout(t); t = window.setTimeout(() => void load(), 180) })
  onMount(() => void rpc<string[]>('bb_tags').then((x) => (tags = x)).catch(() => {}))
</script>
<div class="stack" style="gap:18px">
  <h1>Games</h1>
  <div class="row"><input class="s" type="search" bind:value={q} placeholder="Search by name, tag or creator" aria-label="Search games" /><select bind:value={sort} aria-label="Sort by" style="width:auto">{#each SORTS as [k, l]}<option value={k}>{l}</option>{/each}</select><button class="btn" class:on={fav} aria-pressed={fav} onclick={() => (fav = !fav)}>Favorites</button></div>
  {#if tags.length}<div class="row" style="gap:7px"><button class="tag" class:on={!tag} onclick={() => (tag = '')}>All</button>{#each tags as x}<button class="tag" class:on={tag === x} onclick={() => (tag = tag === x ? '' : x)}>{x}</button>{/each}</div>{/if}
  {#if games?.length}<div class="grid">{#each games as g (g.id)}<GameCard game={g} />{/each}</div>{#if more}<button class="btn" style="justify-self:center" disabled={busy} onclick={() => load(true)}>Show more</button>{/if}
  {:else if games}<div class="empty"><h2>{fav ? 'No favorites here yet' : 'No games match'}</h2><p>{fav ? 'Open a game and press the heart to keep it here.' : 'Try a different word, or clear the filters.'}</p><button class="btn" onclick={() => { q = ''; tag = ''; fav = false; sort = 'popular' }}>Clear filters</button></div>{/if}
</div>
<style>.s { flex: 1; min-width: 220px; width: auto !important; }</style>
