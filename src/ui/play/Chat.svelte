<script lang="ts">
  import { tick } from 'svelte'
  import { complete, usage, type Hint } from '../../game/commands'
  import { emojify, emojiHints, loadEmoji } from '../../content/emoji'
  import type { Game } from '../../game/game'
  import { ed, hud } from '../../game/hud.svelte'
  import type { Said } from '../../net/codec'
  import { app } from '../app.svelte'
  import EmojiPicker from '../EmojiPicker.svelte'
  import Icon from '../Icon.svelte'
  let { game }: { game: Game } = $props()
  const past: string[] = []
  let now = $state(Date.now()), input = $state<HTMLInputElement>(), box: HTMLElement, pick = $state(0), back = -1
  const open = $derived(hud.screen === 'chat')
  $effect(() => { const t = setInterval(() => (now = Date.now()), 1000); return () => clearInterval(t) })
  $effect(() => { if (open) void loadEmoji() })
  $effect(() => { if (open) void tick().then(() => { input?.focus(); input?.setSelectionRange(99, 99); box.scrollTo(0, 1e9) }) })
  $effect(() => { void hud.chat.length; now = Date.now(); void tick().then(() => box?.scrollTo(0, 1e9)) })
  const lines = $derived(open ? hud.chat : hud.chat.filter((l) => now - l.at < 9000).slice(-8))
  const faces = $derived(open ? emojiHints(hud.draft) : [])
  const hints = $derived<Hint[]>(faces.length ? faces.map(([n, c]) => ({ show: `${c} :${n}:`, text: hud.draft.replace(/:[a-z0-9_+-]*$/i, c + ' ') })) : open && hud.draft.startsWith('/') ? complete(game, hud.draft) : [])
  const how = $derived(open ? usage(hud.draft) : null)
  // The list may have a thousand rows, so only those in sight are there.
  const ROW = 27, SEEN = 9
  let roll = $state<HTMLElement>(), top = $state(0)
  const from = $derived(Math.max(0, Math.min(hints.length - SEEN, Math.floor(top / ROW)) - 2)), shown = $derived(hints.slice(from, from + SEEN + 5))
  $effect(() => { void hud.draft; if (roll) roll.scrollTop = 0; top = 0; pick = 0 })
  $effect(() => { const y = pick * ROW; if (!roll) return; if (y < roll.scrollTop) roll.scrollTop = y; else if (y + ROW > roll.scrollTop + roll.clientHeight) roll.scrollTop = y + ROW - roll.clientHeight })
  const swap = () => { const e = emojify(hud.draft); if (e !== hud.draft) hud.draft = e }
  let log = $state.raw<Said[] | null>(null), find = $state(''), sheet = $state<HTMLElement>()
  const showLog = () => { log = [...game.session.log]; find = ''; void tick().then(() => sheet?.scrollTo(0, 1e9)) }
  $effect(() => { if (!open) log = null })
  const found = $derived(log?.filter((l) => !find || `${l.from} ${l.text}`.toLowerCase().includes(find.toLowerCase())) ?? [])
  const day = (t: number) => new Date(t).toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }), clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  function key(e: KeyboardEvent) {
    if (e.key === 'Tab') { e.preventDefault(); const c = hints.length ? hints : complete(game, hud.draft); if (c.length) { hud.draft = c[pick % c.length].text; pick = 0 } }
    else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); const t = hud.draft.trim(); if (t) { past.push(t); game.say(t) } hud.draft = ''; back = -1; if (hud.screen === 'chat') game.resume() }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); const d = e.key === 'ArrowUp' ? 1 : -1; if (hints.length > 1 && back < 0) pick = (pick - d + hints.length) % hints.length; else { back = Math.max(-1, Math.min(past.length - 1, back + d)); hud.draft = back < 0 ? '' : past[past.length - 1 - back] } }
    else if ((e.key === 'PageDown' || e.key === 'PageUp') && hints.length > 1) { e.preventDefault(); pick = Math.max(0, Math.min(hints.length - 1, pick + (e.key === 'PageDown' ? SEEN : -SEEN))) }
    else if (e.key === 'Escape' && log) { e.preventDefault(); e.stopPropagation(); log = null }
    else if (e.key.length === 1 || e.key === 'Backspace' || e.key === 'Delete') back = -1
  }
</script>
<div class="chat" class:open class:ed={ed.on} style="font-size:{0.95 * app.settings.chatSize}rem;--o:{app.settings.chatOpacity}">
  {#if open}<div class="top"><button class="logb" onclick={showLog}><Icon name="lobby" size={14} />Chat log</button></div>{/if}
  <div class="lines" bind:this={box} role="log" aria-live="polite">{#each lines as l (l.id)}<p class="k-{l.kind}">{#if l.from}<b class={l.role}>{l.kind === 'whisper' ? (l.sent ? `To ${l.to}` : `From ${l.from}`) : l.from}:</b>{' '}{/if}{game.filter(l.text)}</p>{/each}</div>
  {#if open}{#if how}<div class="how"><b>{how[0]}</b><span>{how[1]}</span></div>{/if}{#if hints.length}<div class="hints" bind:this={roll} onscroll={(e) => (top = e.currentTarget.scrollTop)} role="listbox" aria-label="Suggestions" tabindex="-1"><div style="height:{hints.length * ROW}px;padding-top:{from * ROW}px">{#each shown as h, i (h.text)}<button role="option" aria-selected={from + i === pick} class:on={from + i === pick} onclick={() => { hud.draft = h.text; pick = 0; input?.focus() }}><span>{h.show}</span>{#if h.note}<small class="cut">{h.note}</small>{/if}</button>{/each}</div></div>{#if hints.length > SEEN}<small class="count num">{pick + 1} of {hints.length}. Scroll, or use the arrow keys</small>{/if}{/if}
    <div class="say"><input bind:this={input} bind:value={hud.draft} maxlength="300" onkeydown={key} oninput={swap} placeholder="Say something, or type / for commands" aria-label="Chat message" autocomplete="off" /><EmojiPicker into={() => input} dark /></div>{/if}
</div>
{#if log}<div class="veil"><div class="card pad log" role="dialog" aria-label="Chat log"><div class="row head"><h2>Chat log</h2><input bind:value={find} placeholder="Search" aria-label="Search the chat log" autocomplete="off" /><button class="btn small" onclick={() => (log = null)}>Close</button></div>
  <div class="said" bind:this={sheet}>{#each found as l, i}{#if !i || day(found[i - 1].at) !== day(l.at)}<h3>{day(l.at)}</h3>{/if}<p class:i={l.kind === 'info'} class:a={l.kind === 'announce'}><time class="num">{clock(l.at)}</time><span>{#if l.from}<b>{l.from}</b>{' '}{/if}{game.filter(l.text)}</span></p>{:else}<p class="dim">{find ? 'Nothing matches.' : 'Nobody has said anything in this game yet.'}</p>{/each}</div>
  <small class="dim">Whispers are never kept.</small></div></div>{/if}
<style>
  .chat { position: absolute; left: 16px; bottom: 130px; width: 420px; max-width: 45vw; display: grid; gap: 6px; z-index: 8; pointer-events: none !important; } .chat.ed { left: 84px; bottom: 20px; } .chat.open { pointer-events: auto !important; z-index: 21; }
  .lines { display: flex; flex-direction: column; gap: 2px; align-items: flex-start; max-height: 40vh; overflow: hidden; } .open .lines { overflow-y: auto; align-items: stretch; } p { background: rgba(10, 12, 18, var(--o)); color: #fff; border-radius: 6px; padding: 3px 9px; overflow-wrap: anywhere; line-height: 1.38; white-space: pre-line; text-shadow: 0 1px 2px rgba(0, 0, 0, 0.7); }
  .k-info { color: #c6cede; } .k-announce { color: #ffd77a; font-weight: 600; } .k-whisper { color: #e3bcff; } .owner { color: #ffb04a; } .coowner { color: #ff9672; } .builder { color: #85d8a8; } .visitor { color: #a8cdf7; }
  input { background: rgba(10, 12, 18, 0.9) !important; color: #fff; border-color: rgba(255, 255, 255, 0.18) !important; } .hints { max-height: 243px; overflow-y: auto; background: rgba(10, 12, 18, 0.93); border-radius: 8px; color: #d8deeb; } .hints > div { box-sizing: border-box; } .hints button { display: flex; gap: 12px; align-items: baseline; width: 100%; height: 27px; text-align: left; padding: 3px 11px; white-space: nowrap; } .hints small { color: #98a2b6; min-width: 0; } .count { color: #c6cede; text-shadow: 0 1px 2px #000; padding-left: 4px; } .how { display: grid; background: rgba(10, 12, 18, 0.93); color: #fff; border-radius: 8px; padding: 6px 11px; } .how b { font-weight: 600; overflow-wrap: anywhere; } .how span { color: #98a2b6; font-size: 0.9em; }
  .say { position: relative; } .say input { width: 100%; padding-right: 46px; } .say :global(.emo) { position: absolute; right: 3px; top: 50%; transform: translateY(-50%); } .hints .on, .hints button:hover { background: rgba(255, 255, 255, 0.14); color: #fff; }
  .top { display: flex; } .logb { display: flex; gap: 6px; align-items: center; background: rgba(10, 12, 18, 0.72); color: #d8deeb; padding: 3px 9px; border-radius: 6px; font-size: 0.86em; } .logb:hover { background: rgba(10, 12, 18, 0.95); color: #fff; }
  .veil { position: absolute; z-index: 24; } .log { width: min(640px, 92vw); height: min(74vh, 640px); display: grid; grid-template-rows: auto 1fr auto; gap: 12px; } .log .head { gap: 12px; flex-wrap: nowrap; } .log .head h2 { flex: none; } .log .head input { flex: 1; min-width: 0; background: var(--field, var(--bg)) !important; color: var(--text); border-color: var(--line) !important; } .said { overflow-y: auto; display: grid; align-content: start; gap: 5px; user-select: text; } .said p { background: none; color: var(--text); text-shadow: none; padding: 0; display: grid; grid-template-columns: auto 1fr; gap: 12px; } .said p.dim { display: block; color: var(--dim); } .said time { color: var(--dim); font-size: 0.88em; padding-top: 0.1em; } .said .i { color: var(--soft, var(--dim)); } .said .a { font-weight: 650; } .said h3 { margin-top: 10px; font-size: 0.92rem; color: var(--dim); }
</style>
