<script lang="ts">
  import { onMount, tick } from 'svelte'
  import type { Game as Info } from '../backend'
  import { biomes } from '../engine/gen/biomes'
  import { Game } from '../game/game'
  import { ed, hud } from '../game/hud.svelte'
  import { keyName, type Settings } from '../game/settings'
  import { app, beat, go, myAvatar } from './app.svelte'
  import Icon from './Icon.svelte'
  import Logo from './Logo.svelte'
  import Bag from './play/Bag.svelte'
  import Chat from './play/Chat.svelte'
  import EditorPanel from './play/EditorPanel.svelte'
  import Item from './play/Item.svelte'
  import Menus from './play/Menus.svelte'
  let { id }: { id: string } = $props()
  let round = $state(0), canvas = $state<HTMLCanvasElement>(), game = $state.raw<Game | null>(null), info = $state.raw<Info | null>(null), now = $state(Date.now()), fail = $state(''), attemptNo = 0
  const K = $derived(app.settings.keys)
  const TIPS = ['Double-tap Space to fly.', 'Middle-click a block to pick it.', 'The Editor Wand opens tools that build whole shapes at once.', 'Crouch while placing to put blocks on doors and buttons.', 'Copy a building in the editor and save it as a prefab.', 'Link a lever to lamps and doors with the Link Tool.', 'Press Tab to switch the editor on and off.', 'Remixing a game keeps a credit to the original.']
  const tip = TIPS[Math.floor(Math.random() * TIPS.length)]
  async function start() {
    const n = ++attemptNo
    game?.dispose(); game = null; round++; await tick(); if (n !== attemptNo) return; fail = ''; hud.ended = ''; hud.loading = 'Loading…'
    try {
      const g = new Game(canvas!, id, app.me!, myAvatar(), $state.snapshot(app.settings) as Settings, () => { go('/game/' + id); void beat() })
      game = g; if (import.meta.env.MODE === 'offline') { (window as any).__game = g; (window as any).__biomes = biomes.map((b) => b.key) }
      await g.start(); if (n === attemptNo) info = g.session.game as Info
    } catch (e) { if (n === attemptNo) { fail = (e as Error).message; console.error(e) } }
  }
  onMount(() => { void start(); const t = setInterval(() => (now = Date.now()), 500); return () => { attemptNo++; clearInterval(t); game?.dispose() } })
  const spot = (deg: number) => 50 + (deg / 110) * 100
  const marks = $derived([['N', 0], ['E', 90], ['S', 180], ['W', 270]].map(([l, a]) => ({ l: l as string, d: ((((a as number) - hud.heading + 540) % 360) - 180) })).filter((m) => Math.abs(m.d) < 52))
  const playing = $derived(!hud.loading && !hud.ended && !fail && info && game)
</script>
<div class="play">
  {#key round}<canvas bind:this={canvas}></canvas>{/key}
  <div class="hud" style="zoom:{app.settings.uiScale}">
    {#if playing && game && info}
      {#if !hud.hidden}
        {#if !ed.on && hud.screen !== 'inventory'}
          {#if hud.screen === 'none' && hud.locked}<div class="x {app.settings.crosshair}"></div>{/if}
          <div class="under">{#if hud.link}<span class="pr">Linking {hud.link.count} {hud.link.count === 1 ? 'thing' : 'things'}. Click doors and lamps.</span>{/if}{#if hud.heldName && now - hud.heldAt < 1800}<span class="nm">{hud.heldName}</span>{/if}</div>
          <div class="bar" role="group" aria-label="Hotbar">{#each Array(9) as _, i}{@const s = hud.slots[i]}<button class:on={i === hud.selected} onclick={() => game!.select(i)} aria-label={s ? s.id : `Slot ${i + 1}`}>{#if s}<Item id={s.id} n={s.n} size={46} />{/if}</button>{/each}</div>
        {/if}
        <div class="compass" aria-hidden="true">{#each marks as m}<b style="left:{spot(m.d)}%">{m.l}</b>{/each}{#each hud.points.filter((p) => Math.abs(p.angle) < 52) as p}<span style="left:{spot(p.angle)}%"><i></i>{p.name}<small class="num">{Math.round(p.dist)} m</small></span>{/each}</div>
        <div class="corner num">{#if !ed.on}<span>{hud.pos.join(', ')}</span>{/if}{#if app.settings.showFps}<span>{hud.fps} fps</span>{/if}{#if hud.canBuild}<span class:bad={hud.saved === 'failed'}>{hud.saved === 'failed' ? 'Not saved' : hud.unsaved ? 'Unsaved changes' : 'Saved'}</span>{:else}<span>Visiting</span>{/if}</div>
        {#if now - hud.earnedAt < 3500}<div class="coin"><i></i>+{hud.earned} Brickcoin{hud.earned === 1 ? '' : 's'}</div>{/if}
        <Chat {game} />
      {/if}
      {#if ed.on}<EditorPanel {game} />{/if}
      {#if hud.debug.length}<pre class="debug">{hud.debug.join('\n')}</pre>{/if}
      {#if hud.toast && now - hud.toastAt < 2600}<div class="toast" role="status">{hud.toast}</div>{/if}
      {#if hud.status}<div class="status"><span class="spin"></span>{hud.status}</div>{/if}
      {#if hud.screen === 'inventory'}<Bag {game} />{/if}
      <Menus {game} {info} />
      {#if hud.screen === 'none' && !hud.locked && !ed.on}<button class="veil go" onclick={() => game!.lock()}><span class="card pad"><b>Click to play</b><span class="keys"><kbd>W A S D</kbd> move <kbd>{keyName(K.jump)}</kbd> jump, twice to fly <kbd>{keyName(K.inventory)}</kbd> inventory <kbd>{keyName(K.editor)}</kbd> editor <kbd>{keyName(K.chat)}</kbd> chat <kbd>Esc</kbd> menu</span></span></button>{/if}
    {/if}
  </div>
  {#if fail || hud.ended}<div class="cover"><Logo size={34} /><h2>{fail || hud.ended}</h2><div class="row"><button class="btn main" onclick={start}>Try again</button><button class="btn" onclick={() => go('/game/' + id)}>Leave</button></div></div>
  {:else if hud.loading || !info}<div class="cover"><div class="stackb" aria-hidden="true">{#each Array(6) as _, i}<i style="--i:{i}"></i>{/each}</div><h2 role="status">{hud.loading || 'Loading…'}</h2><p class="dim">{tip}</p><button class="btn small" onclick={() => go('/game/' + id)}><Icon name="back" size={15} />Back</button></div>{/if}
</div>
<style>
  .play { position: fixed; inset: 0; background: #0d0f15; overflow: hidden; user-select: none; } canvas { width: 100%; height: 100%; display: block; outline: none; } .hud { position: absolute; inset: 0; pointer-events: none; } .hud > :global(*) { pointer-events: auto; }
  .x { position: absolute; left: 50%; top: 50%; pointer-events: none !important; mix-blend-mode: difference; } .cross { width: 18px; height: 18px; margin: -9px; background: linear-gradient(#fff, #fff) center / 18px 2px no-repeat, linear-gradient(#fff, #fff) center / 2px 18px no-repeat; } .dot { width: 6px; height: 6px; margin: -3px; background: #fff; border-radius: 50%; } .ring { width: 16px; height: 16px; margin: -8px; border: 2px solid #fff; border-radius: 50%; }
  .under { position: absolute; left: 0; right: 0; bottom: 94px; display: grid; justify-items: center; gap: 7px; pointer-events: none !important; } .nm, .pr { color: #fff; font-weight: 650; text-shadow: 0 1px 3px #000, 0 0 2px #000; } .pr { background: rgba(13, 15, 21, 0.7); padding: 4px 12px; border-radius: 7px; font-weight: 500; font-size: 0.92rem; text-shadow: none; }
  .bar { position: absolute; bottom: 14px; left: 50%; transform: translateX(-50%); display: flex; gap: 4px; padding: 6px; background: rgba(13, 15, 21, 0.68); border-radius: 12px; } .bar button { width: 58px; height: 58px; border-radius: 8px; display: grid; place-items: center; background: rgba(255, 255, 255, 0.07); border: 3px solid transparent; } .bar .on { border-color: var(--brand); background: rgba(255, 255, 255, 0.17); }
  .compass { position: absolute; top: 12px; left: 50%; width: min(460px, 40%); height: 42px; transform: translateX(-50%); color: #fff; pointer-events: none !important; text-shadow: 0 1px 3px rgba(0, 0, 0, 0.85); overflow: hidden; mask: linear-gradient(90deg, transparent, #000 14%, #000 86%, transparent); } .compass > * { position: absolute; transform: translateX(-50%); } .compass span { top: 1px; display: flex; gap: 5px; align-items: center; font-size: 0.82rem; font-weight: 600; white-space: nowrap; margin-top: 20px; } .compass span i { width: 8px; height: 8px; border-radius: 2px; background: var(--brand-2); } .compass small { opacity: 0.85; }
  .corner { position: absolute; right: 14px; top: 12px; display: flex; gap: 12px; color: #fff; font-size: 0.86rem; font-weight: 500; background: rgba(13, 15, 21, 0.55); padding: 5px 11px; border-radius: 8px; pointer-events: none !important; } .corner .bad { color: #ff9a92; }
  .coin { position: absolute; right: 14px; top: 52px; color: #ffd77a; font-weight: 700; display: flex; align-items: center; gap: 8px; background: rgba(13, 15, 21, 0.7); padding: 6px 12px; border-radius: 8px; } .coin i { width: 14px; height: 10px; border-radius: 3px; background: #f5c04f; box-shadow: 0 2px 0 #9b7424; }
  .debug { position: absolute; left: 14px; top: 10px; margin: 0; color: #fff; font: 500 13px/1.5 var(--font); background: rgba(13, 15, 21, 0.62); padding: 9px 13px; border-radius: 8px; pointer-events: none !important; font-variant-numeric: tabular-nums; }
  .toast { position: absolute; left: 50%; top: 66px; transform: translateX(-50%); background: rgba(13, 15, 21, 0.86); color: #fff; padding: 8px 16px; border-radius: 9px; font-weight: 550; z-index: 30; pointer-events: none !important; max-width: 60%; } .status { position: absolute; left: 50%; top: 110px; transform: translateX(-50%); display: flex; gap: 10px; align-items: center; background: #f5c04f; color: #231a05; padding: 8px 16px; border-radius: 9px; font-weight: 650; z-index: 30; } .spin { width: 14px; height: 14px; border: 3px solid rgba(35, 26, 5, 0.3); border-top-color: #231a05; border-radius: 50%; animation: sp 0.9s linear infinite; } @keyframes sp { to { transform: rotate(1turn); } }
  .go { position: absolute; background: rgba(8, 10, 15, 0.3); width: 100%; z-index: 15; } .go .card { display: grid; gap: 10px; text-align: center; } .go b { font-size: 1.3rem; } .keys { color: var(--soft); font-size: 0.92rem; line-height: 2.1; max-width: 420px; } kbd { font: 600 0.84rem var(--font); background: var(--card-2); color: var(--text); padding: 3px 8px; border-radius: 6px; box-shadow: 0 2px 0 var(--edge); margin-left: 8px; }
  .cover { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; gap: 18px; background: var(--bg); text-align: center; z-index: 60; padding: 20px; } .stackb { display: grid; grid-template-columns: 34px 34px 34px; gap: 5px; } .stackb i { height: 18px; border-radius: 4px; background: var(--brand); box-shadow: 0 4px 0 var(--brand-deep); animation: drop 1.8s calc(var(--i) * 0.13s) infinite; } @keyframes drop { 0%, 100% { opacity: 0.25; transform: translateY(-8px); } 30%, 75% { opacity: 1; transform: none; } }
</style>
