<script lang="ts">
  import { api, rpc, type Me } from '../../backend'
  import { app, attempt, go, parts, signOut } from '../app.svelte'
  import Options from '../Options.svelte'
  const TABS = ['Profile', 'Privacy', 'Password', 'Graphics', 'Controls', 'Sound', 'Look', 'Accessibility']
  const tab = $derived(TABS.find((t) => t.toLowerCase() === parts()[1]) ?? 'Profile')
  let a = $state(''), b = $state(''), bio = $state(app.me!.bio)
  const priv = $state({ ...app.me!.privacy })
  const save = (p: object, msg: string) => attempt(async () => { app.me = await rpc<Me>('bb_save_profile', { p }) }, msg)
  const pass = (e: SubmitEvent) => { e.preventDefault(); void attempt(async () => { if (a.length < 8) throw new Error('Use at least 8 characters'); if (a !== b) throw new Error('The passwords do not match'); await api.setPassword(a); a = b = '' }, 'Password changed') }
</script>
<div class="stack" style="gap:16px;max-width:800px">
  <h1>Settings</h1>
  <div class="tabs" role="tablist">{#each TABS as t}<button role="tab" aria-selected={tab === t} class:on={tab === t} onclick={() => go('/settings/' + t.toLowerCase())}>{t}</button>{/each}</div>
  <section class="card pad">
    {#if tab === 'Profile'}<div class="stack"><div class="spread"><span>Signed in as <b>{app.me!.username}</b></span><a class="btn small" href="#/avatar">Edit avatar</a></div><label class="field">About you<textarea bind:value={bio} maxlength="500"></textarea></label><div class="spread"><button class="btn main" disabled={bio === app.me!.bio} onclick={() => save({ bio }, 'Profile saved')}>Save profile</button><button class="btn" onclick={signOut}>Log out</button></div></div>
    {:else if tab === 'Privacy'}<div class="stack">{#each [['dm', 'Who can message you'], ['invite', 'Who can invite you to games'], ['join', 'Who can see and join what you are playing']] as [k, l]}<label class="field">{l}<select bind:value={(priv as any)[k]} onchange={() => save({ privacy: { ...priv } }, 'Privacy saved')}><option value="everyone">Everyone</option><option value="friends">Friends</option><option value="nobody">Nobody</option></select></label>{/each}</div>
    {:else if tab === 'Password'}<form class="stack" onsubmit={pass}><input type="text" autocomplete="username" value={app.me!.username} hidden /><label class="field">New password<input type="password" bind:value={a} autocomplete="new-password" /></label><label class="field">New password again<input type="password" bind:value={b} autocomplete="new-password" /></label><button class="btn main" style="justify-self:start" disabled={!a}>Change password</button></form>
    {:else}<Options only={tab} />{/if}
  </section>
</div>
<style>.tabs { display: flex; gap: 4px; flex-wrap: wrap; border-bottom: 2px solid var(--line); } .tabs button { padding: 9px 13px; font-weight: 600; color: var(--soft); border-bottom: 3px solid transparent; margin-bottom: -2px; } .tabs button:hover { color: var(--text); } .tabs .on { color: var(--text); border-color: var(--brand); }</style>
