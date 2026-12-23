<script lang="ts">
  // Ideas and bug reports. They end up in a list only the admin can open.
  import { rpc } from '../backend'
  import { VERSION } from '../content/changelog'
  import { emoji } from '../content/emoji'
  import { attempt } from './app.svelte'
  /** `info` adds what the game knows about the moment, `game` where it happened. */
  let { done, info, game = null }: { done: () => void; info?: () => Record<string, unknown>; game?: string | null } = $props()
  let kind = $state('idea'), body = $state(''), busy = $state(false)
  const ASK: Record<string, string> = { idea: 'What would you like to see in Brickbound?', bug: 'What went wrong, and what were you doing at the time?', other: 'What is on your mind?' }
  const send = async (e: SubmitEvent) => {
    e.preventDefault(); busy = true
    const extra = { version: VERSION, browser: /(Edg|OPR|Firefox|Chrome|Safari)\/(\d+)/.exec(navigator.userAgent)?.slice(1).join(' ') ?? '', ...(kind === 'bug' ? info?.() : {}) }
    if ((await attempt(() => rpc('bb_feedback', { p_kind: kind, p_body: body, p_info: extra, p_game: game }), 'Sent. Thank you!')) !== undefined) { body = ''; done() }
    busy = false
  }
</script>
<form class="stack" onsubmit={send}><h2>Ideas and bug reports</h2>
  <div class="seg">{#each [['idea', 'An idea'], ['bug', 'A bug'], ['other', 'Something else']] as [k, l]}<button type="button" class:on={kind === k} aria-pressed={kind === k} onclick={() => (kind = k)}>{l}</button>{/each}</div>
  <!-- svelte-ignore a11y_autofocus --><textarea autofocus use:emoji bind:value={body} rows="6" maxlength="2000" placeholder={ASK[kind]} aria-label="Your message"></textarea>
  <div class="spread"><small class="dim">{kind === 'bug' && info ? 'Your position, graphics settings and frame rate are sent along.' : 'Only the admin can read this.'}</small><span class="row"><button type="button" class="btn" onclick={done}>Cancel</button><button class="btn main" disabled={busy || !body.trim()}>Send</button></span></div></form>
<style>.seg { justify-self: start; } textarea { width: 100%; }</style>
