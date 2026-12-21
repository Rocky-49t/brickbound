<script lang="ts">
  import { onMount } from 'svelte'
  import { rpc, type Card, type Person } from '../../backend'
  import { app, attempt, go, myAvatar } from '../app.svelte'
  import Face from '../Face.svelte'
  import Icon from '../Icon.svelte'
  import Row from '../Row.svelte'
  let d = $state<Record<string, Card[]> | null>(null), friends = $state<Person[]>([])
  const load = async () => {
    const g = (a: object) => rpc<Card[]>('bb_games', { p_limit: 12, ...a })
    const r = await attempt(() => Promise.all([g({ p_sort: 'recent' }), g({ p_sort: 'friends' }), g({ p_only: 'featured' }), g({ p_sort: 'popular' }), g({ p_sort: 'new' }), rpc('bb_friends')]))
    if (r) { d = { recent: r[0], friends: r[1], featured: r[2], popular: r[3], fresh: r[4] }; friends = r[5].friends }
  }
  onMount(() => { void load(); const t = setInterval(load, 45000); return () => clearInterval(t) })
</script>
<div class="stack" style="gap:30px">
  <div class="hi"><Face avatar={myAvatar()} size={64} /><h1>Hey, {app.me!.username}</h1><a class="btn main" href="#/create/new"><Icon name="create" size={18} />New game</a></div>
  {#if friends.length}<section><h2>Friends</h2><div class="fr">{#each friends.slice(0, 16) as f (f.username)}<button onclick={() => go(f.playing ? '/game/' + f.playing.id : '/u/' + f.username)}><span class="pic"><Face avatar={f.avatar} size={60} /><span class="dot" class:on={f.online} class:play={f.playing}></span></span><b class="cut">{f.username}</b><small class="cut dim">{f.playing ? f.playing.name : f.online ? 'Online' : 'Offline'}</small></button>{/each}</div></section>{/if}
  {#if d}
    {#if !d.popular.length && !d.recent.length}<div class="card empty"><h2>No games yet. Make the first one.</h2><p>Start with a flat meadow and a full catalog of blocks. Your friends can join as soon as it exists.</p><a class="btn main" href="#/create/new">Create a game</a></div>{/if}
    <Row title="Continue playing" games={d.recent} /><Row title="Friends are playing" games={d.friends} /><Row title="Featured" games={d.featured} /><Row title="Popular" games={d.popular} more="#/games" /><Row title="New" games={d.fresh} more="#/games?sort=new" />
  {/if}
</div>
<style>
  .hi { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; } .hi .btn { margin-left: auto; }
  section { display: grid; gap: 12px; } .fr { display: flex; gap: 8px; overflow-x: auto; padding-bottom: 6px; } .fr button { width: 88px; display: grid; justify-items: center; gap: 1px; padding: 8px 4px; border-radius: 10px; flex: none; } .fr button:hover { background: var(--card); } .fr b, .fr small { max-width: 100%; font-size: 0.86rem; } .fr small { font-size: 0.78rem; }
  .pic { position: relative; } .pic .dot { position: absolute; right: -2px; bottom: 4px; width: 14px; height: 14px; border: 3px solid var(--bg); }
</style>
