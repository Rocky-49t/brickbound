<script lang="ts">
  import { onMount } from 'svelte'
  import { api } from '../backend'
  import { app, loadMe, paint, parts } from './app.svelte'
  import Icon from './Icon.svelte'
  import Login from './Login.svelte'
  import Logo from './Logo.svelte'
  import Shell from './Shell.svelte'
  import { sound } from '../game/audio'
  import Tip from './Tip.svelte'
  async function boot() { app.error = ''; try { if (await api.restore()) await loadMe() } catch (e) { const m = (e as Error).message; if (/sign in|JWT/i.test(m)) await api.signOut(); else app.error = m } app.ready = true }
  onMount(() => { paint(); void boot(); const w = () => sound.wake(); addEventListener('pointerdown', w); return () => removeEventListener('pointerdown', w) })
  const p = $derived(parts())
  // Fetched while someone looks around on the site, so that pressing Play opens the world right away.
  $effect(() => { if (app.me) { const t = setTimeout(() => (window.requestIdleCallback ?? setTimeout)(() => void import('./Play.svelte').catch(() => {})), 1200); return () => clearTimeout(t) } })
</script>
{#if !app.ready}<div class="mid"><Logo size={44} /></div>
{:else if app.error}<div class="mid"><Logo size={36} /><p class="soft">{app.error}</p><div class="row"><button class="btn main" onclick={boot}>Try again</button><button class="btn" onclick={async () => { await api.signOut(); app.error = '' }}>Log out</button></div></div>
{:else if !app.me}<Login />
{:else if p[0] === 'play' && p[1]}{#key p[1]}{#await import('./Play.svelte')}<div class="mid"><Logo size={44} /></div>{:then m}<m.default id={p[1]} />{/await}{/key}
{:else if p[0] === 'test' && p[1] && app.me.admin}{#await import('./TwoPlayers.svelte') then m}<m.default id={p[1]} />{/await}
{:else}<Shell />{/if}
<Tip />
{#if app.ask}{@const a = app.ask}
  <div class="veil" style="z-index:90" role="presentation" onclick={(e) => e.target === e.currentTarget && a.done(false)}><div class="card pad stack ask" role="alertdialog" aria-labelledby="ask-t"><h2 id="ask-t">{a.title}</h2><p class="soft">{a.text}</p><div class="row" style="justify-content:flex-end"><button class="btn" onclick={() => a.done(false)}>Cancel</button><!-- svelte-ignore a11y_autofocus --><button class="btn {a.danger ? 'danger' : 'main'}" autofocus onclick={() => a.done(true)}>{a.yes}</button></div></div></div>{/if}
<div class="toasts" aria-live="polite">{#each app.toasts as t (t.id)}<div class="card toast" class:err={t.bad}><Icon name={t.bad ? 'close' : 'check'} size={16} />{t.text}</div>{/each}</div>
<style>
  .mid { height: 100%; display: grid; place-content: center; justify-items: center; gap: 20px; padding: 24px; text-align: center; }
  .ask { width: min(420px, 100%); }
  .toasts { position: fixed; right: 20px; bottom: 20px; display: grid; gap: 10px; z-index: 100; justify-items: end; pointer-events: none; }
  .toast { padding: 11px 15px; display: flex; gap: 9px; align-items: center; background: var(--card-2); font-weight: 500; max-width: 380px; color: var(--text); }
  .err :global(svg) { color: var(--bad); } .toast:not(.err) :global(svg) { color: var(--good); }
</style>
