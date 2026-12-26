<script lang="ts">
  // The window of a finished bomb, whether it hangs under a plane or lies somewhere: set it, arm it, let it go, or make it safe.
  import type { Game } from '../../game/game'
  import { sound } from '../../game/audio'
  import { hud } from '../../game/hud.svelte'
  import { burstOf, nukeId, readNuke, tidyNuke, YIELDS, type Nuke } from '../../weapons/nuke'
  import { nukeRule } from '../../weapons/nukes'
  import { pageFor } from '../../content/handbook'
  import Icon from '../Icon.svelte'
  import Item from './Item.svelte'
  import NukeSet from './NukeSet.svelte'
  let { game }: { game: Game } = $props()
  const k = hud.machine!.k, S = game.session, rule = nukeRule(game.rules), page = pageFor('nuke')
  // Holding the button for this long means it.
  const HOLD = 1400
  const look = () => { const m = S.meta.get(k), i = m?.items?.findIndex((e) => !!readNuke(e?.[0])) ?? -1, id = m?.shell ?? (i >= 0 ? m!.items![i]![0] : ''); return { id, hung: !m?.shell && i >= 0, armed: String(m?.cfg?.armed ?? ''), left: Number(m?.cfg?.left ?? 0) } }
  let at = $state.raw(look()), n = $state.raw<Nuke>(readNuke(at.id) ?? { kind: 't', mode: 'g', at: 0, chute: false }), press = $state(0), now = $state(performance.now()), what = ''
  const b = $derived(burstOf(n)), ticks = $derived(game.nuke.warned.find((a) => a.k === k)), rig = game.workshop.rig(k)
  const d = $derived.by(() => { void now; const h = hud.machine; if (!h) return 0; const q = S.rigs.real(h.x + 0.5, h.y + 0.5, h.z + 0.5); return Math.round(Math.hypot(q[0] - game.body.x, q[1] - game.body.y, q[2] - game.body.z)) })
  const send = (o: string, id?: string) => S.send({ t: 'nuke', do: o, k, ...(id ? { id } : {}) })
  $effect(() => { const t = setInterval(() => { now = performance.now(); at = look(); if (!at.id) return game.resume(); if (press && now - press >= HOLD) { press = 0; done() } }, 50); return () => clearInterval(t) })
  function put(o: Partial<Nuke>) { n = tidyNuke({ ...n, ...o }); send('set', nukeId(n)); sound.ui('click') }
  function done() { if (what === 'arm') { send('arm'); sound.fx('ratchet') } else if (what === 'start') { send('start'); game.resume() } else if (what === 'drop') { send('drop'); game.resume() } }
  const down = (w: string) => { what = w; press = performance.now(); sound.ui('click') }, share = $derived(press ? Math.min(1, (now - press) / HOLD) : 0)
</script>
<svelte:window onpointerup={() => (press = 0)} onkeyup={() => (press = 0)} />
{#snippet hold(w: string, t: string)}<button class="btn main hold" class:danger={w !== 'arm'} onpointerdown={() => down(w)} onpointerleave={() => (press = 0)} onkeydown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && !press && !e.repeat) down(w) }}><i style="width:{what === w ? share * 100 : 0}%"></i><span>{t}</span></button>{/snippet}
<div class="wrap" role="presentation" onpointerdown={(e) => { if (e.target === e.currentTarget) game.resume() }}>
  <div class="card pad stack win" role="dialog" aria-label={YIELDS[n.kind].name}>
    <div class="spread"><span class="row" style="flex-wrap:nowrap"><Item id={at.id || nukeId(n)} n={1} size={44} /><span><h2>{YIELDS[n.kind].name}</h2><b class="state" class:hot={at.armed}>{ticks ? `Goes off in ${Math.max(0, Math.ceil(ticks.left))}` : at.armed ? 'Armed' : 'Safe'}</b></span></span>
      <span class="row" style="flex-wrap:nowrap">{#if page}<button class="btn small" aria-label="Read about it in the handbook" data-tip="Read about it in the handbook" onclick={() => game.read(page.id)}><Icon name="book" size={16} /></button>{/if}<button class="btn small" onclick={() => game.resume()}>Close</button></span></div>
    {#if rule !== 'on'}<p class="rule">{rule === 'off' ? 'Nuclear bombs are switched off in this world, so it cannot be armed. An owner can change that in the world settings, or with /gamerule nukes.' : 'In this world it only puts on a show: nothing is damaged and nobody is hurt.'}</p>{/if}
    <NukeSet {n} {put} off={!!ticks} />
    {#if rule === 'on' && at.armed && !rig && d < b.reach}<p class="bad">You are {d} blocks away from it, and it destroys everything up to {Math.round(b.reach)} blocks around. Set a longer time, or use a signal from far away.</p>{/if}
    <div class="row">
      {#if at.armed}<button class="btn" onclick={() => { send('safe'); sound.ui('click') }}>Make it safe</button>{#if at.hung}{@render hold('drop', 'Hold to let it go')}{:else if !ticks}{@render hold('start', `Hold to set it off${n.mode === 't' ? ` in ${n.at} seconds` : ' in 3 seconds'}`)}{/if}
      {:else if rule !== 'off'}{@render hold('arm', 'Hold to arm it')}{#if at.hung}<button class="btn" onclick={() => { send('drop'); game.resume() }}>Let it go unarmed</button>{/if}{/if}
    </div>
    <p class="dim small">{at.armed ? (at.hung ? 'It goes off once it is let go: here, with the right mouse button in the air, or by a signal.' : 'A signal sets it off as well. Whoever gets to it before that can make it safe.') : at.hung ? 'Let go without being armed, it lands as a dud that anyone can pick up.' : 'It does nothing until somebody arms it.'} The world is saved right before it goes off.</p>
  </div>
</div>
<style>
  .wrap { position: absolute; inset: 0; z-index: 20; display: grid; place-items: center; padding: 14px; } .win { width: min(600px, 100%); max-height: 100%; overflow: auto; } h2 { margin: 0; } .state { color: #57b877; font-size: 0.92rem; } .hot { color: #e2703a; } p { margin: 0; } .bad { color: var(--bad); font-weight: 600; } .small { font-size: 0.86rem; } .rule { padding: 8px 12px; border-radius: var(--r-s); background: color-mix(in srgb, #e9b44a 22%, var(--bg-2)); font-size: 0.9rem; }
  .hold { position: relative; overflow: hidden; touch-action: none; } .hold i { position: absolute; left: 0; top: 0; bottom: 0; background: rgba(0, 0, 0, 0.32); } .hold span { position: relative; } .danger { background: #c9402f; color: #fff; }
</style>
