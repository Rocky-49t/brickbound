<script lang="ts">
  // Everything about one game, on its own page.
  import { onMount } from 'svelte'
  import { rpc, type Card, type Game, type Person, type Review } from '../../backend'
  import { ago, app, attempt, confirmAsk, day, go, goBack, linkTo, notify, ping, short } from '../app.svelte'
  import { emoji } from '../../content/emoji'
  import Face from '../Face.svelte'
  import Icon from '../Icon.svelte'
  import Stars from '../Stars.svelte'
  import Thumb from '../Thumb.svelte'
  const DIFFS = ['Peaceful', 'Easy', 'Normal', 'Hard']
  let { id }: { id: string } = $props()
  let g = $state<Game | null>(null), err = $state(''), reviews = $state<Review[]>([]), stars = $state(0), body = $state(''), writing = $state(false), inviting = $state(false), friends = $state<Person[]>([]), sent = $state<string[]>([])
  const load = async () => { try { g = await rpc<Game>('bb_game', { p_game: id }); stars = g.myreview?.stars ?? 0; body = g.myreview?.body ?? ''; reviews = await rpc<Review[]>('bb_reviews', { p_game: id }) } catch (e) { err = (e as Error).message } }
  onMount(() => void load())
  const react = (k: 'like' | 'favorite', on: boolean) => attempt(async () => { const c = await rpc<Card>('bb_react', { p_game: id, p_kind: k, p_on: on }); Object.assign(g!, c) })
  const review = (n: number | null) => attempt(async () => { g = await rpc<Game>('bb_review', { p_game: id, p_stars: n, p_body: body }); if (!n) { stars = 0; body = '' } writing = false; reviews = await rpc<Review[]>('bb_reviews', { p_game: id }) }, n ? 'Review saved' : 'Review deleted')
  const share = async () => { await navigator.clipboard.writeText(linkTo('/game/' + id)); notify('Link copied') }
  const remix = () => attempt(async () => { const r = await rpc<Game>('bb_remix', { p_game: id, p_name: (g!.name + ' remix').slice(0, 50) }); notify('Your copy is ready'); go('/create/' + r.id) })
  const openInvite = async () => { inviting = !inviting; if (inviting) friends = (await attempt(() => rpc('bb_friends')))?.friends ?? [] }
  const invite = (n: string) => attempt(async () => { const r = await rpc('bb_send', { p_user: n, p_body: `Come and play ${g!.name}!`.slice(0, 200), p_game: id }); ping({ to: r.to, k: 'dm' }); sent.push(n) })
  const remove = async (r: Review) => { if (await confirmAsk('Delete this review?', `This removes the review by ${r.username}.`, 'Delete review')) { await attempt(() => rpc('bb_admin_act', { p_action: 'delete_review', p: { game: id, user: r.username } })); void load() } }
  // What sort of world this is, at a glance.
  const kinds = $derived.by(() => { if (!g) return []; const r = g.rules, w = r.world; return [r.mode === 'survival' ? 'Survival' : 'Creative', !w || w.scale === 2 ? 'Half-size blocks' : w.type === 'standard' ? 'Generated land' : 'Flat land', ...(w?.type === 'standard' ? [w.size ? `${w.size} blocks across` : 'Endless'] : []), ...(r.mode === 'survival' ? [DIFFS[r.diff ?? 2]] : [])] })
  const total = $derived(g?.breakdown.reduce((a, b) => a + b, 0) || 1)
</script>
{#if err}<div class="empty"><h2>{err}</h2><a class="btn" href="#/games">Browse games</a></div>
{:else if g}
  <div class="page2"><button class="btn quiet small bk" onclick={() => goBack('/games')}><Icon name="back" size={17} />Back</button>
      <div class="top"><div class="pic"><Thumb game={g} /></div>
        <div class="stack head">
          <div><h1>{g.name}</h1><p class="soft">by <a class="l" href="#/u/{g.owner}">{g.owner}</a></p>{#if g.remix}<p class="soft rm"><Icon name="remix" size={16} />Remixed from <a class="l" href="#/game/{g.remix.id}">{g.remix.name}</a> by {g.remix.owner}</p>{/if}</div>
          <div class="row"><Stars value={g.stars} size={19} /><span class="soft num">{g.reviews ? `${g.stars?.toFixed(1)} from ${g.reviews} review${g.reviews === 1 ? '' : 's'}` : 'No reviews yet'}</span></div>
          <div class="row" style="gap:7px">{#each kinds as k}<span class="tag">{k}</span>{/each}</div>
          <button class="btn main play" onclick={() => go('/play/' + id)}><Icon name="play" size={18} />Play</button>
          <div class="row acts"><button class="btn small" class:on={g.liked} aria-pressed={g.liked} onclick={() => react('like', !g!.liked)}><Icon name="like" size={16} /><span class="num">{g.likes}</span></button><button class="btn small" class:on={g.favorited} aria-pressed={g.favorited} onclick={() => react('favorite', !g!.favorited)}><Icon name="heart" size={16} />{g.favorited ? 'Favorited' : 'Favorite'}</button><button class="btn small" onclick={openInvite}><Icon name="friends" size={16} />Invite</button><button class="btn small" onclick={share}><Icon name="share" size={16} />Copy link</button>{#if g.remixable || g.role === 'owner'}<button class="btn small" onclick={remix}><Icon name="remix" size={16} />Remix</button>{/if}{#if g.role === 'owner' || g.role === 'coowner'}<a class="btn small" href="#/create/{id}"><Icon name="edit" size={16} />Manage</a>{/if}{#if app.me?.admin}<a class="btn small" href="#/test/{id}"><Icon name="friends" size={16} />Test as two players</a>{/if}</div>
          {#if inviting}<div class="inv">{#each friends as f}<span class="row"><Face avatar={f.avatar} size={28} /><span class="grow cut">{f.username}</span><button class="btn small" disabled={sent.includes(f.username)} onclick={() => invite(f.username)}>{sent.includes(f.username) ? 'Sent' : 'Invite'}</button></span>{:else}<p class="dim">Add some friends first, then invite them from here.</p>{/each}</div>{/if}
        </div>
      </div>
      <dl class="facts">{#each [['Playing now', String(g.online)], ['Total plays', short(g.plays)], ['Favorites', short(g.favorites)], ['Created', day(g.created)], ['Updated', ago(g.updated)], ['Building', { everyone: 'Everyone', friends: 'Friends', invited: 'Invited builders' }[g.build] ?? ''], ['Remixes', String(g.remixes)]] as [k, v]}<div><dt>{k}</dt><dd class="num">{v}</dd></div>{/each}</dl>
      {#if g.players.length}<p class="now"><span class="dot on"></span>{#each g.players as n, i}<a class="l" href="#/u/{n}">{n}</a>{i < g.players.length - 1 ? ', ' : ''}{/each}</p>{/if}
      <section><h2>About</h2><p class="desc soft">{g.description || 'The creator has not written a description yet.'}</p>{#if g.tags.length}<div class="row" style="gap:7px">{#each g.tags as t}<a class="tag" href="#/games?tag={encodeURIComponent(t)}">{t}</a>{/each}</div>{/if}</section>
      <section class="stack"><h2>Reviews</h2>
        {#if g.reviews}<div class="bars">{#each [5, 4, 3, 2, 1] as n}<span class="num dim">{n}</span><span class="bar"><i style="width:{(g.breakdown[n - 1] / total) * 100}%"></i></span><span class="num dim">{g.breakdown[n - 1]}</span>{/each}</div>{/if}
        {#if app.me}
          {#if !g.played && !g.myreview}<p class="hint">Join this game once to leave a review.</p>
          {:else if g.myreview && !writing}<button class="btn small" style="justify-self:start" onclick={() => (writing = true)}><Icon name="edit" size={15} />Edit your review</button>
          {:else}<form class="stack me" onsubmit={(e) => { e.preventDefault(); void review(stars) }}><Stars value={stars} size={26} pick={(n) => (stars = n)} /><textarea use:emoji bind:value={body} maxlength="1000" placeholder="What did you think? (optional)" aria-label="Review"></textarea><div class="row"><button class="btn main small" disabled={!stars}>{g.myreview ? 'Update review' : 'Post review'}</button>{#if g.myreview}<button type="button" class="btn small" onclick={() => (writing = false)}>Cancel</button><button type="button" class="btn small danger" onclick={() => review(null)}>Delete</button>{/if}</div></form>{/if}
        {/if}
        {#each reviews as r (r.username)}<div class="rv"><Face avatar={r.avatar} size={38} /><div class="grow"><div class="row"><a class="l" href="#/u/{r.username}"><b>{r.username}</b></a>{#if r.creator}<span class="tag cr" data-tip="Reviews by the creator do not count towards the rating">Creator</span>{/if}<Stars value={r.stars} size={14} /><span class="dim">{r.edited ? `edited ${ago(r.edited)}` : ago(r.created)}</span>{#if app.me!.admin}<button class="btn quiet small danger" onclick={() => remove(r)}>Delete</button>{/if}</div>{#if r.body}<p class="soft desc">{r.body}</p>{/if}</div></div>{/each}
      </section>
  </div>
{/if}
<style>
  .page2 { display: grid; gap: 24px; } .bk { justify-self: start; margin: -8px 0 -10px -8px; } .cr { height: 21px; font-size: 0.76rem; color: var(--brand-2); }
  .top { display: grid; grid-template-columns: minmax(0, 1.45fr) minmax(0, 1fr); gap: 28px; } .pic { border-radius: var(--r); overflow: hidden; align-self: start; } .head h1 { font-size: 2.1rem; overflow-wrap: anywhere; } .play { min-height: 50px; font-size: 1.12rem; } .acts { gap: 7px; }
  .l:hover { text-decoration: underline; } .rm { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; font-size: 0.9rem; }
  .facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(98px, 1fr)); gap: 12px; margin: 0; padding: 14px 16px; background: var(--card); border-radius: var(--r-s); } dt { font-size: 0.8rem; color: var(--dim); } dd { margin: 0; font-weight: 600; }
  .now { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; } section { display: grid; gap: 10px; } .desc { white-space: pre-wrap; overflow-wrap: anywhere; max-width: 68ch; }
  .bars { display: grid; grid-template-columns: 12px minmax(0, 260px) 30px; gap: 4px 10px; align-items: center; font-size: 0.84rem; } .bar { height: 9px; border-radius: 4px; background: var(--card-2); overflow: hidden; } .bar i { display: block; height: 100%; background: var(--gold); }
  .rv { display: flex; gap: 12px; padding: 12px 0; border-top: 1px solid var(--line); } .rv .row { gap: 8px; } .inv { display: grid; gap: 8px; max-height: 190px; overflow: auto; background: var(--bg-2); padding: 12px; border-radius: var(--r-s); } .inv .row { flex-wrap: nowrap; }
  @media (max-width: 720px) { .top { grid-template-columns: 1fr; } }
</style>
