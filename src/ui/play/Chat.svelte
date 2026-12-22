<script lang="ts">
  import { tick } from 'svelte'
  import { complete } from '../../game/commands'
  import type { Game } from '../../game/game'
  import { ed, hud } from '../../game/hud.svelte'
  import { app, linkTo } from '../app.svelte'
  let { game }: { game: Game } = $props()
  const past: string[] = []
  let now = $state(Date.now()), input = $state<HTMLInputElement>(), box: HTMLElement, pick = $state(0), back = -1
  const open = $derived(hud.screen === 'chat')
  $effect(() => { const t = setInterval(() => (now = Date.now()), 1000); return () => clearInterval(t) })
  $effect(() => { if (open) void tick().then(() => { input?.focus(); input?.setSelectionRange(99, 99); box.scrollTo(0, 1e9) }) })
  $effect(() => { void hud.chat.length; now = Date.now(); void tick().then(() => box?.scrollTo(0, 1e9)) })
  const lines = $derived(open ? hud.chat : hud.chat.filter((l) => now - l.at < 9000).slice(-8))
  const hints = $derived(open && hud.draft.startsWith('/') ? complete(game, hud.draft).slice(0, 8) : [])
  function key(e: KeyboardEvent) {
    if (e.key === 'Tab') { e.preventDefault(); const c = hints.length ? hints : complete(game, hud.draft); if (c.length) { hud.draft = c[pick % c.length]; pick = 0 } }
    else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); const t = hud.draft.trim(); if (t) { past.push(t); game.say(t) } hud.draft = ''; back = -1; if (hud.screen === 'chat') game.resume() }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); const d = e.key === 'ArrowUp' ? 1 : -1; if (hints.length > 1) pick = (pick - d + hints.length) % hints.length; else { back = Math.max(-1, Math.min(past.length - 1, back + d)); hud.draft = back < 0 ? '' : past[past.length - 1 - back] } }
    else pick = 0
  }
  void linkTo
</script>
<div class="chat" class:open class:ed={ed.on} style="font-size:{0.95 * app.settings.chatSize}rem;--o:{app.settings.chatOpacity}">
  <div class="lines" bind:this={box} role="log" aria-live="polite">{#each lines as l (l.id)}<p class="k-{l.kind}">{#if l.from}<b class={l.role}>{l.kind === 'whisper' ? (l.to ? `To ${l.to}` : `${l.from} whispers`) : l.from}:</b>{' '}{/if}{game.filter(l.text)}</p>{/each}</div>
  {#if open}{#if hints.length}<div class="hints">{#each hints as h, i}<button class:on={i === pick} onclick={() => { hud.draft = h; input?.focus() }}>{h.trim()}</button>{/each}</div>{/if}
    <input bind:this={input} bind:value={hud.draft} maxlength="300" onkeydown={key} placeholder="Say something, or type / for commands" aria-label="Chat message" autocomplete="off" />{/if}
</div>
<style>
  .chat { position: absolute; left: 16px; bottom: 130px; width: 420px; max-width: 45vw; display: grid; gap: 6px; z-index: 8; pointer-events: none !important; } .chat.ed { left: 84px; bottom: 20px; } .chat.open { pointer-events: auto !important; z-index: 21; }
  .lines { display: flex; flex-direction: column; gap: 2px; align-items: flex-start; max-height: 40vh; overflow: hidden; } .open .lines { overflow-y: auto; align-items: stretch; } p { background: rgba(10, 12, 18, var(--o)); color: #fff; border-radius: 6px; padding: 3px 9px; overflow-wrap: anywhere; line-height: 1.38; text-shadow: 0 1px 2px rgba(0, 0, 0, 0.7); }
  .k-info { color: #c6cede; } .k-announce { color: #ffd77a; font-weight: 600; } .k-whisper { color: #e3bcff; } .owner { color: #ffb04a; } .coowner { color: #ff9672; } .builder { color: #85d8a8; } .visitor { color: #a8cdf7; }
  input { background: rgba(10, 12, 18, 0.9) !important; color: #fff; border-color: rgba(255, 255, 255, 0.18) !important; } .hints { display: grid; background: rgba(10, 12, 18, 0.93); border-radius: 8px; padding: 4px; color: #d8deeb; } .hints button { text-align: left; padding: 3px 9px; border-radius: 5px; } .hints .on, .hints button:hover { background: rgba(255, 255, 255, 0.14); color: #fff; }
</style>
