<script lang="ts">
  import { api, rpc, type Me } from '../../backend'
  import { app, attempt, signOut } from '../app.svelte'
  import Options from '../Options.svelte'
  let a = $state(''), b = $state(''), bio = $state(app.me!.bio)
  const priv = $state({ ...app.me!.privacy })
  const save = (p: object, msg: string) => attempt(async () => { app.me = await rpc<Me>('bb_save_profile', { p }) }, msg)
  const pass = (e: SubmitEvent) => { e.preventDefault(); void attempt(async () => { if (a.length < 8) throw new Error('Use at least 8 characters'); if (a !== b) throw new Error('The passwords do not match'); await api.setPassword(a); a = b = '' }, 'Password changed') }
</script>
<div class="stack" style="gap:20px;max-width:760px">
  <h1>Settings</h1>
  <section class="card pad"><Options /></section>
  <section class="card pad stack"><h2>Profile</h2><label class="field">About you<textarea bind:value={bio} maxlength="500"></textarea></label><button class="btn" style="justify-self:start" disabled={bio === app.me!.bio} onclick={() => save({ bio }, 'Profile saved')}>Save profile</button></section>
  <section class="card pad stack"><h2>Privacy</h2>{#each [['dm', 'Who can message you'], ['invite', 'Who can invite you to games'], ['join', 'Who can see and join what you are playing']] as [k, l]}<label class="field">{l}<select bind:value={(priv as any)[k]} onchange={() => save({ privacy: { ...priv } }, 'Privacy saved')}><option value="everyone">Everyone</option><option value="friends">Friends</option><option value="nobody">Nobody</option></select></label>{/each}</section>
  <section class="card pad"><form class="stack" onsubmit={pass}><h2>Password</h2><input type="text" autocomplete="username" value={app.me!.username} hidden /><label class="field">New password<input type="password" bind:value={a} autocomplete="new-password" /></label><label class="field">New password again<input type="password" bind:value={b} autocomplete="new-password" /></label><button class="btn" style="justify-self:start" disabled={!a}>Change password</button></form></section>
  <button class="btn" style="justify-self:start" onclick={signOut}>Log out</button>
</div>
