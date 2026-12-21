<script lang="ts">
  import { onMount } from 'svelte'
  import { rpc, type Person } from '../../backend'
  import { ago, app, attempt, beat, go, onPing, parts, ping } from '../app.svelte'
  import Face from '../Face.svelte'
  import Icon from '../Icon.svelte'
  import Talk from '../Talk.svelte'
  let d = $state<{ friends: Person[]; incoming: Person[]; outgoing: Person[]; blocked: string[] } | null>(null), inbox = $state<Person[]>([]), q = $state(''), found = $state<Person[] | null>(null)
  const who = $derived(parts()[1])
  const load = async () => { const r = await attempt(() => Promise.all([rpc('bb_friends'), rpc('bb_inbox')])); if (r) { d = r[0]; inbox = r[1] } }
  onMount(() => { void load(); const off = onPing(() => void load()), t = setInterval(load, 30000); return () => { off(); clearInterval(t) } })
  const act = (u: string, a: string, msg?: string) => attempt(async () => { d = await rpc('bb_friend', { p_user: u, p_action: a }); if (a === 'add') { const p = await rpc('bb_ping_id', { p_user: u }).catch(() => null); if (p) ping({ to: p, k: 'friend' }) } void beat() }, msg)
  const search = async (e: SubmitEvent) => { e.preventDefault(); found = q.trim() ? ((await attempt(() => rpc<Person[]>('bb_people', { p_q: q.trim() }))) ?? null) : null }
  const known = (u: string) => u === app.me!.username || d?.friends.some((f) => f.username === u) || d?.outgoing.some((f) => f.username === u)
  const others = $derived(inbox.filter((i) => !d?.friends.some((f) => f.username === i.username)))
</script>
{#snippet person(p: Person, kind: string)}<div class="p" class:on={who === p.username}><a href="#/u/{p.username}" aria-label="{p.username}'s profile"><Face avatar={p.avatar} size={42} /></a><div class="grow"><b class="cut">{p.username}</b><small class="cut dim"><span class="dot" class:on={p.online} class:play={p.playing}></span>{p.playing ? p.playing.name : p.online ? 'Online' : ago(p.last_seen)}</small></div>
  {#if kind === 'in'}<button class="btn main small" onclick={() => act(p.username, 'add', `You and ${p.username} are friends`)}>Accept</button><button class="btn small" onclick={() => act(p.username, 'remove')}>Decline</button>{:else if kind === 'out'}<button class="btn small" onclick={() => act(p.username, 'remove')}>Cancel</button>{:else if kind === 'find'}{#if !known(p.username)}<button class="btn small" onclick={() => act(p.username, 'add', 'Request sent')}>Add friend</button>{/if}{:else}{#if p.playing}<button class="btn main small" onclick={() => go('/play/' + p.playing!.id)}>Join</button>{/if}<a class="btn small" href="#/friends/{p.username}" aria-label="Message {p.username}"><Icon name="lobby" size={16} />{#if p.unread}<b class="badge">{p.unread}</b>{/if}</a>{/if}</div>{/snippet}
<div class="two" class:open={who}>
  <section class="stack left"><h1>Friends</h1>
    <form class="row" onsubmit={search} style="flex-wrap:nowrap"><input bind:value={q} placeholder="Find a player" aria-label="Find a player" /><button class="btn">Find</button></form>
    {#if found}<h3>Players</h3>{#each found as p}{@render person(p, 'find')}{:else}<p class="dim">No player has that name.</p>{/each}{/if}
    {#if d?.incoming.length}<h3>Requests</h3>{#each d.incoming as p}{@render person(p, 'in')}{/each}{/if}
    {#if d}{#if d.friends.length}<h3>Your friends</h3>{#each d.friends as p (p.username)}{@render person(p, 'friend')}{/each}{:else if !found}<p class="dim">Find someone by their username to add them.</p>{/if}{/if}
    {#if others.length}<h3>Other messages</h3>{#each others as p (p.username)}{@render person(p, 'friend')}{/each}{/if}
    {#if d?.outgoing.length}<h3>Waiting for a reply</h3>{#each d.outgoing as p}{@render person(p, 'out')}{/each}{/if}
    {#if d?.blocked.length}<h3>Blocked</h3>{#each d.blocked as b}<div class="p"><b class="grow">{b}</b><button class="btn small" onclick={() => act(b, 'unblock')}>Unblock</button></div>{/each}{/if}
  </section>
  <section class="right">{#if who}{#key who}<div class="stack"><div class="row"><a class="btn small" href="#/friends"><Icon name="back" size={16} />Back</a><h2>{who}</h2></div><Talk user={who} /></div>{/key}{:else}<div class="card empty"><p>Pick a friend to read your messages.</p></div>{/if}</section>
</div>
<style>.two { display: grid; grid-template-columns: 340px 1fr; gap: 26px; align-items: start; } h3 { margin-top: 6px; color: var(--soft); } .left { gap: 9px; } .p { display: flex; align-items: center; gap: 9px; padding: 8px 10px; border-radius: 10px; background: var(--card); } .p.on { background: var(--card-2); } .p b { display: block; } .p small { display: flex; align-items: center; gap: 6px; } @media (max-width: 900px) { .two { grid-template-columns: 1fr; } .two.open .left { display: none; } .two:not(.open) .right { display: none; } }</style>
