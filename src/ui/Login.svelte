<script lang="ts">
  import { api, rpc } from '../backend'
  import { loadMe } from './app.svelte'
  import Logo from './Logo.svelte'
  let mode = $state<'in' | 'up'>('in'), name = $state(''), pass = $state(''), again = $state(''), err = $state(''), busy = $state(false), free = $state<boolean | null>(null)
  let t = 0
  $effect(() => { const n = name; clearTimeout(t); free = null; if (mode === 'up' && /^\w{3,20}$/.test(n)) t = window.setTimeout(() => void rpc('bb_username_free', { name: n }).then((r) => { if (n === name) free = r.free }).catch(() => {}), 350) })
  async function submit(e: SubmitEvent) {
    e.preventDefault(); err = ''
    if (!/^[A-Za-z0-9_]{3,20}$/.test(name)) return void (err = 'Usernames are 3 to 20 letters, numbers or underscores')
    if (mode === 'up') { if (pass.length < 8) return void (err = 'Use at least 8 characters for your password'); if (pass !== again) return void (err = 'The passwords do not match') }
    busy = true
    try {
      if (mode === 'up') { const r = await rpc('bb_username_free', { name }); if (!r.open) throw new Error('Sign-ups are closed right now'); if (!r.free) throw new Error('That username is taken'); await api.signUp(name, pass) } else await api.signIn(name, pass)
      await loadMe()
    } catch (x) { err = (x as Error).message } finally { busy = false }
  }
</script>
<main>
  <div class="bricks" aria-hidden="true">{#each Array(84) as _, i}<i style="--d:{(i * 37) % 11};--h:{(i * 53) % 7}"></i>{/each}</div>
  <form class="card" onsubmit={submit}>
    <Logo size={40} />
    <p class="soft">Build worlds with your friends, right in the browser.</p>
    <div class="seg" role="tablist"><button type="button" role="tab" aria-selected={mode === 'in'} class:on={mode === 'in'} onclick={() => { mode = 'in'; err = '' }}>Log in</button><button type="button" role="tab" aria-selected={mode === 'up'} class:on={mode === 'up'} onclick={() => { mode = 'up'; err = '' }}>Sign up</button></div>
    <label class="field">Username<input name="username" bind:value={name} autocomplete="username" maxlength="20" spellcheck="false" autocapitalize="off" required />{#if free === false}<small class="bad">That username is taken</small>{:else if free}<small class="good">That username is free</small>{/if}</label>
    <label class="field">Password<input name="password" type="password" bind:value={pass} autocomplete={mode === 'up' ? 'new-password' : 'current-password'} required /></label>
    {#if mode === 'up'}
      <label class="field">Password again<input name="again" type="password" bind:value={again} autocomplete="new-password" required /></label>
      <p class="hint">There is no email on your account, so a forgotten password can only be reset by the admin. Keep it somewhere safe.</p>
    {/if}
    {#if err}<p class="bad" role="alert">{err}</p>{/if}
    <button class="btn main" disabled={busy}>{busy ? 'One moment…' : mode === 'up' ? 'Create account' : 'Log in'}</button>
  </form>
</main>
<style>
  main { min-height: 100%; display: grid; place-items: center; padding: 24px; position: relative; overflow: hidden; }
  form { position: relative; width: min(390px, 100%); padding: 30px; display: grid; gap: 16px; }
  .seg button { flex: 1; } .seg { display: flex; }
  .bricks { position: absolute; inset: -20px; display: grid; grid-template-columns: repeat(12, 1fr); grid-auto-rows: 1fr; gap: 6px; opacity: 0.55; }
  .bricks i { background: color-mix(in srgb, var(--brand) calc(var(--h) * 2.6%), var(--card)); border-radius: 6px; box-shadow: 0 4px 0 var(--edge); }
</style>
