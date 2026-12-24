<script lang="ts">
  // Gives a name to something that was just taken from the world, and keeps it in the library.
  import { rpc } from '../../backend'
  import { drawClip, packClip } from '../../game/editor/prefab'
  import { rotateClip } from '../../game/editor/ops'
  import type { Game } from '../../game/game'
  import { hud } from '../../game/hud.svelte'
  import { attempt } from '../app.svelte'
  let { game }: { game: Game } = $props()
  const P = game.workshop.plans, c = P.taken!, s = hud.saving!, pic = drawClip(rotateClip(rotateClip(c)), 240, 180)
  let name = $state(''), vis = $state('private'), busy = $state(false), n = 0; for (const v of c.data) if (v && v !== 0xffff) n++
  const save = (e: SubmitEvent) => { e.preventDefault(); busy = true; void attempt(async () => { await rpc('bb_save_prefab', { p_name: name, p_vis: vis, p_size: [...c.size], p_thumb: pic, p_data: packClip(c) }); P.taken = null; game.resume() }, 'Saved. You find it under Mine in the library and at every Blueprint Table').finally(() => (busy = false)) }
</script>
<div class="veil v" role="presentation" onmousedown={(e) => { if (e.target === e.currentTarget) game.resume() }}><form class="card pad stack box" onsubmit={save} aria-label="Save a blueprint">
  <h2>Save as a blueprint</h2><img src={pic} alt="" /><p class="dim num">{n.toLocaleString('en')} blocks, {s.size.join(' × ')}</p>
  <!-- svelte-ignore a11y_autofocus --><input autofocus bind:value={name} required maxlength="40" placeholder="Name" aria-label="Name" />
  <label class="f"><span>Who can use it</span><select bind:value={vis}><option value="private">Only me</option><option value="friends">Friends</option><option value="public">Everyone</option></select></label>
  <div class="row"><button class="btn main" disabled={busy}>Save</button><button type="button" class="btn" onclick={() => game.resume()}>Cancel</button></div>
</form></div>
<style>.v { position: absolute; z-index: 20; } .box { width: min(400px, 100%); } img { width: 100%; max-height: 210px; object-fit: contain; background: var(--bg-2); border-radius: var(--r-s); } p { margin: 0; } .f { display: grid; grid-template-columns: 130px minmax(0, 1fr); align-items: center; }</style>
