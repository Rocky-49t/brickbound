<script lang="ts">
  import { onMount } from 'svelte'
  import { rpc, type Game } from '../backend'
  import { app, go } from './app.svelte'
  import Icon from './Icon.svelte'
  import Logo from './Logo.svelte'
  // The same game twice, over a real connection, so an admin can see what the other player sees.
  let { id }: { id: string } = $props()
  type Role = 'visitor' | 'builder' | 'coowner'
  let g = $state.raw<Game | null>(null), stacked = $state(innerWidth < innerHeight * 1.2), role = $state<Role>('builder'), turn = $state(0), away = $state(false), ending = $state(false), active = $state(1)
  let one = $state<HTMLIFrameElement>(), two = $state<HTMLIFrameElement>()
  const src = (seat: number) => { const q = new URLSearchParams(location.search); q.set('seat', String(seat)); if (seat === 2) q.set('as', role); return `${location.pathname}?${q}#/play/${id}` }
  const out = () => go('/game/' + id)
  function end() { if (ending) return; ending = true; two?.contentWindow?.postMessage({ bb: 'leave' }, location.origin); one?.contentWindow?.postMessage({ bb: 'leave' }, location.origin); setTimeout(out, 9000) }
  onMount(() => {
    void rpc<Game>('bb_game', { p_game: id }).then((x) => (g = x)).catch(() => {})
    const hear = (e: MessageEvent) => { if (e.origin !== location.origin || e.data?.bb !== 'left') return; if (e.data.seat === 1) out(); else if (!ending) away = true }
    addEventListener('message', hear)
    // A frame does not say when it is clicked, so look at which one has the focus.
    const t = setInterval(() => { const a = document.activeElement; if (a === one) active = 1; else if (a === two) active = 2 }, 200)
    return () => { removeEventListener('message', hear); clearInterval(t) }
  })
</script>
<div class="test">
  <header>
    <Logo size={20} /><b class="cut">{g?.name ?? ''}</b><span class="grow"></span>
    <label class="row">Test player is a <select value={role} onchange={(e) => { role = e.currentTarget.value as Role; away = false; turn++ }}><option value="visitor">Visitor</option><option value="builder">Builder</option><option value="coowner">Co-owner</option></select></label>
    <div class="seg" role="group" aria-label="Layout"><button class:on={!stacked} aria-pressed={!stacked} onclick={() => (stacked = false)}>Side by side</button><button class:on={stacked} aria-pressed={stacked} onclick={() => (stacked = true)}>Stacked</button></div>
    <button class="btn small" onclick={end} disabled={ending}>{ending ? 'Saving…' : 'End test'}</button>
  </header>
  <main class:stacked>
    <section class:active={active === 1}><h2>{app.me!.username}</h2><iframe bind:this={one} src={src(1)} title={app.me!.username} allow="fullscreen; clipboard-write; clipboard-read"></iframe></section>
    <section class:active={active === 2}><h2>TestPlayer</h2>{#if away}<div class="gone"><p class="soft">The test player left.</p><button class="btn" onclick={() => { away = false; turn++ }}><Icon name="play" size={15} />Bring them back</button></div>{:else}{#key turn}<iframe bind:this={two} src={src(2)} title="TestPlayer" allow="fullscreen; clipboard-write; clipboard-read"></iframe>{/key}{/if}</section>
  </main>
</div>
<style>
  .test { height: 100%; display: grid; grid-template-rows: auto 1fr; background: var(--bg); }
  header { display: flex; align-items: center; gap: 14px; padding: 8px 14px; min-width: 0; } header label { color: var(--soft); white-space: nowrap; } header select { width: auto; padding-block: 5px; }
  main { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; padding: 0 8px 8px; min-height: 0; } main.stacked { grid-template-columns: 1fr; grid-template-rows: 1fr 1fr; }
  section { position: relative; display: grid; min-height: 0; border-radius: var(--r, 10px); overflow: hidden; outline: 2px solid transparent; background: #000; } section.active { outline-color: var(--brand); }
  h2 { position: absolute; z-index: 1; top: 10px; left: 50%; translate: -50% 0; font-size: 12px; font-weight: 600; padding: 3px 9px; border-radius: 6px; background: rgb(0 0 0 / .5); color: #fff; pointer-events: none; opacity: .8; }
  iframe { width: 100%; height: 100%; border: 0; display: block; }
  .gone { display: grid; place-content: center; justify-items: center; gap: 14px; background: var(--card); }
</style>
