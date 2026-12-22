<script lang="ts">
  import { rpc, type Person } from '../../backend'
  import { ago, app, attempt, day } from '../app.svelte'
  import Face from '../Face.svelte'
  import Icon from '../Icon.svelte'
  type P = Person & { created: string; admin: boolean; me: boolean; friend: boolean }
  let q = $state(''), sort = $state('active'), list = $state<P[] | null>(null), total = $state(0), wait = 0, run = 0
  async function load(more = false) { const n = ++run, r = await attempt(() => rpc<{ total: number; players: P[] }>('bb_players', { p_q: q.trim(), p_sort: sort, p_offset: more ? list!.length : 0 })); if (!r || n !== run) { list ??= []; return } total = r.total; list = more ? [...list!, ...r.players] : r.players }
  $effect(() => { void q; void sort; clearTimeout(wait); wait = window.setTimeout(load, list ? 220 : 0) })
</script>
<div class="stack" style="gap:18px"><div class="spread"><h1>Players</h1><span class="dim num">{list ? `${total} ${total === 1 ? 'player' : 'players'}` : ''}</span></div>
  <div class="row bar"><span class="find"><Icon name="search" size={18} /><input bind:value={q} placeholder="Search by username" aria-label="Search players" /></span><div class="seg">{#each [['active', 'Last online'], ['new', 'Newest'], ['name', 'Name']] as [k, l]}<button class:on={sort === k} aria-pressed={sort === k} onclick={() => (sort = k)}>{l}</button>{/each}</div></div>
  {#if list?.length}<div class="pg">{#each list as p (p.username)}<a class="card pl" href="#/u/{p.username}"><Face avatar={p.avatar} size={76} /><span class="t"><b class="cut">{p.username}</b><span class="row tags">{#if p.me}<span class="tag">You</span>{:else if p.friend}<span class="tag">Friend</span>{/if}{#if p.admin}<span class="tag">Admin</span>{/if}</span><small class="st cut"><span class="dot" class:on={p.online} class:play={p.playing}></span>{p.playing ? `Playing ${p.playing.name}` : p.online ? 'Online now' : `Online ${ago(p.last_seen)}`}</small><small class="dim">Joined {day(p.created)}</small></span></a>{/each}</div>
    {#if list.length < total}<button class="btn" style="justify-self:center" onclick={() => load(true)}>Show more</button>{/if}
  {:else if list}<div class="card empty"><p>{q ? 'No player has that name.' : app.outdated ? 'The database needs its update before players can be listed.' : 'Nobody has signed up yet.'}</p></div>{/if}</div>
<style>.bar { justify-content: space-between; } .find { position: relative; flex: 1; max-width: 420px; color: var(--dim); } .find :global(svg) { position: absolute; left: 12px; top: 11px; } .find input { padding-left: 40px !important; color: var(--text); } .pg { display: grid; grid-template-columns: repeat(auto-fill, minmax(262px, 1fr)); gap: 16px; } .pl { display: flex; gap: 14px; padding: 13px; align-items: center; min-width: 0; transition: transform 0.14s; } .pl:hover { transform: translateY(-3px); } .t { display: grid; min-width: 0; gap: 2px; flex: 1; } .t b { font-size: 1.06rem; } .tags { gap: 5px; } .tags .tag { height: 20px; font-size: 0.74rem; padding: 0 7px; } .st { display: flex; align-items: center; gap: 6px; color: var(--soft); }</style>
