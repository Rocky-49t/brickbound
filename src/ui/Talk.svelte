<script lang="ts">
  // One conversation: the lobby, or direct messages with a player.
  import { onMount, tick } from 'svelte'
  import { rpc, type Msg } from '../backend'
  import { censor } from '../game/words'
  import { ago, app, attempt, beat, go, onPing, ping } from './app.svelte'
  import { emoji } from '../content/emoji'
  import EmojiPicker from './EmojiPicker.svelte'
  import Face from './Face.svelte'
  import Icon from './Icon.svelte'
  let { user = null }: { user?: string | null } = $props()
  let list = $state<Msg[]>([]), text = $state(''), box: HTMLElement, line = $state<HTMLInputElement>()
  const load = async () => { const r = await rpc<Msg[]>('bb_messages', { p_user: user }).catch(() => null); if (!r) return; const near = !box || box.scrollHeight - box.scrollTop - box.clientHeight < 120; list = r; await tick(); if (near) box?.scrollTo(0, 1e9); if (user) void beat() }
  onMount(() => { void load(); const off = onPing((m) => { if (user ? m.k === 'dm' : m.k === 'lobby') void load() }), t = setInterval(load, 20000); return () => { off(); clearInterval(t) } })
  const send = (e: SubmitEvent) => { e.preventDefault(); const b = text.trim(); if (!b) return; text = ''; void attempt(async () => { try { const r = await rpc('bb_send', { p_user: user, p_body: b }); ping({ to: r.to, k: user ? 'dm' : 'lobby' }) } catch (x) { text = b; throw x } await load(); box.scrollTo(0, 1e9) }) }
  const del = (id: number) => attempt(async () => { await rpc('bb_admin_act', { p_action: 'delete_message', p: { id } }); ping({ to: null, k: 'lobby' }); await load() })
  const same = (i: number) => i > 0 && list[i - 1].from === list[i].from && +new Date(list[i].at) - +new Date(list[i - 1].at) < 300000 && !list[i].game
</script>
<div class="talk card"><div class="msgs" bind:this={box} role="log">
  {#each list as m, i (m.id)}<div class="m" class:same={same(i)}>{#if same(i)}<span class="gap"></span>{:else}<a href="#/u/{m.from}" tabindex="-1"><Face avatar={m.avatar} size={38} /></a>{/if}<div class="grow">{#if !same(i)}<div class="row" style="gap:8px"><a href="#/u/{m.from}"><b class:adm={m.admin}>{m.from}</b></a><small class="dim">{ago(m.at)}</small></div>{/if}<p>{app.settings.filter ? censor(m.body) : m.body}</p>{#if m.game}<button class="btn main small" onclick={() => go('/play/' + m.game!.id)}><Icon name="play" size={13} />Join {m.game.name}</button>{/if}</div>{#if !user && app.me!.admin}<button class="btn quiet small del" aria-label="Delete message" onclick={() => del(m.id)}><Icon name="trash" size={15} /></button>{/if}</div>
  {:else}<div class="empty"><p>{user ? `Say hello to ${user}.` : 'Nobody has said anything yet. Go first.'}</p></div>{/each}</div>
  <form onsubmit={send}><input bind:this={line} use:emoji bind:value={text} maxlength="500" placeholder={user ? `Message ${user}` : 'Message the lobby'} aria-label="Message" autocomplete="off" /><EmojiPicker into={() => line} /><button class="btn main" aria-label="Send" disabled={!text.trim()}><Icon name="send" size={18} /></button></form></div>
<style>.talk { display: grid; grid-template-rows: 1fr auto; height: min(66vh, 720px); } .msgs { overflow: auto; padding: 16px; display: flex; flex-direction: column; gap: 12px; } .m { display: flex; gap: 11px; } .m.same { margin-top: -10px; } .gap { width: 38px; flex: none; } .m p { overflow-wrap: anywhere; white-space: pre-wrap; } .adm { color: var(--brand-2); } form { display: flex; gap: 10px; padding: 12px; border-top: 1px solid var(--line); } .del { opacity: 0; } .m:hover .del, .del:focus-visible { opacity: 1; } .msgs .empty { margin: auto; }</style>
