<script lang="ts">
  import { onMount } from 'svelte'
  import { rpc, type Card, type Person } from '../../backend'
  import { cleanAvatar } from '../../content/avatar'
  import { ago, app, attempt, confirmAsk, day, go, ping, short } from '../app.svelte'
  import Icon from '../Icon.svelte'
  import Row from '../Row.svelte'
  import type { Turntable } from '../../engine/render/studio'
  let { name }: { name: string } = $props()
  type P = Person & { bio: string; created: string; minutes: number; admin: boolean; me: boolean; friend: string; blocked: boolean; friends: number; plays: number; games: Card[]; favorites: Card[] }
  let p = $state<P | null>(null), err = $state(''), canvas = $state<HTMLCanvasElement>(), tt: Turntable | null = null
  const load = async () => { try { p = await rpc<P>('bb_profile', { p_user: name }) } catch (e) { err = (e as Error).message } }
  onMount(() => { void load(); return () => tt?.dispose() })
  $effect(() => { if (canvas && p && !tt) { const a = cleanAvatar($state.snapshot(p.avatar)), c = canvas; void import('../../engine/render/studio').then((m) => { if (!tt && c.isConnected) tt = new m.Turntable(c, a) }) } })
  const act = async (a: string) => { if (a === 'block' && !(await confirmAsk(`Block ${name}?`, 'They cannot message you or add you as a friend, and you stop being friends.', 'Block'))) return; await attempt(async () => { await rpc('bb_friend', { p_user: name, p_action: a }); if (a === 'add') { const i = await rpc('bb_ping_id', { p_user: name }).catch(() => null); if (i) ping({ to: i, k: 'friend' }) } await load() }) }
</script>
{#if err}<div class="empty"><h2>{err}</h2><a class="btn" href="#/friends">Find players</a></div>{:else if p}
  <div class="stack" style="gap:28px"><section class="card top"><canvas bind:this={canvas} aria-hidden="true"></canvas><div class="stack grow" style="gap:12px"><div><h1>{p.username}{#if p.admin}<span class="tag ad">Admin</span>{/if}</h1><p class="soft st"><span class="dot" class:on={p.online} class:play={p.playing}></span>{p.playing ? `Playing ${p.playing.name}` : p.online ? 'Online now' : `Last seen ${ago(p.last_seen)}`}</p></div>
    <p class="bio">{p.bio || (p.me ? 'Tell people about yourself in Settings.' : '')}</p>
    <div class="row">{#if p.me}<a class="btn" href="#/avatar"><Icon name="avatar" size={17} />Edit avatar</a><a class="btn" href="#/settings"><Icon name="edit" size={17} />Edit profile</a>{:else}{#if p.playing}<button class="btn main" onclick={() => go('/play/' + p!.playing!.id)}><Icon name="play" size={15} />Join</button>{/if}{#if p.friend === 'none' && !p.blocked}<button class="btn" onclick={() => act('add')}>Add friend</button>{:else if p.friend === 'received'}<button class="btn main" onclick={() => act('add')}>Accept request</button>{:else if p.friend === 'sent'}<button class="btn" onclick={() => act('remove')}>Cancel request</button>{:else if p.friend === 'friends'}<button class="btn" onclick={() => act('remove')}>Unfriend</button>{/if}<a class="btn" href="#/friends/{p.username}"><Icon name="lobby" size={17} />Message</a><button class="btn quiet danger" onclick={() => act(p!.blocked ? 'unblock' : 'block')}>{p.blocked ? 'Unblock' : 'Block'}</button>{/if}</div>
    <dl>{#each [['Friends', String(p.friends)], ['Games made', String(p.games.length)], ['Plays on their games', short(p.plays)], ['Time played', p.minutes < 60 ? `${p.minutes} min` : `${Math.round(p.minutes / 60)} h`], ['Joined', day(p.created)]] as [k, v]}<div><dt>{k}</dt><dd class="num">{v}</dd></div>{/each}</dl></div></section>
    <Row title={p.me ? 'Your games' : `Games by ${p.username}`} games={p.games} /><Row title="Favorites" games={p.favorites} />{#if !p.games.length && !p.favorites.length}<p class="dim">No games or favorites to show yet.</p>{/if}</div>
{/if}
<style>.top { display: flex; gap: 26px; padding: 20px; flex-wrap: wrap; } canvas { width: 210px; height: 270px; touch-action: none; cursor: grab; } .ad { margin-left: 10px; vertical-align: middle; color: var(--brand-2); } .st { display: flex; align-items: center; gap: 8px; } .bio { white-space: pre-wrap; max-width: 62ch; overflow-wrap: anywhere; } dl { display: flex; flex-wrap: wrap; gap: 10px 28px; margin: 6px 0 0; } dt { font-size: 0.8rem; color: var(--dim); } dd { margin: 0; font-weight: 700; }</style>
