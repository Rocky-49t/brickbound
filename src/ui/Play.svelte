<script lang="ts">
  import { onMount, tick } from 'svelte'
  import type { Game as Info } from '../backend'
  import { biomes } from '../engine/gen/biomes'
  import { Game } from '../game/game'
  import { DEFAULT_AVATAR } from '../content/avatar'
  import { ed, hud } from '../game/hud.svelte'
  import { guest, seat, seatLeft } from '../game/seat'
  import { keyName, type Settings } from '../game/settings'
  import { levelName, sizeName } from '../game/tiny'
  import { app, beat, go, myAvatar, saveSettings } from './app.svelte'
  import Icon from './Icon.svelte'
  import Logo from './Logo.svelte'
  import Bag from './play/Bag.svelte'
  import Trade from './play/Trade.svelte'
  import Loom from './play/Loom.svelte'
  import Weapons from './play/Weapons.svelte'
  import Bombs from './play/Bombs.svelte'
  import Nuke from './play/Nuke.svelte'
  import Alarm from './play/Alarm.svelte'
  import Slung from './play/Slung.svelte'
  import Dose from './play/Dose.svelte'
  import Chat from './play/Chat.svelte'
  import Drive from './play/Drive.svelte'
  import Lookout from './play/Lookout.svelte'
  import Gun from './play/Gun.svelte'
  import Machine from './play/Machine.svelte'
  import Handbook from './play/Handbook.svelte'
  import SaveBuild from './play/SaveBuild.svelte'
  import Table from './play/Table.svelte'
  import Overlay from './play/Overlay.svelte'
  import EditorPanel from './play/EditorPanel.svelte'
  import Item from './play/Item.svelte'
  import Menus from './play/Menus.svelte'
  import MapView from './play/MapView.svelte'
  import MiniMap from './play/MiniMap.svelte'
  import Ways from './play/Ways.svelte'
  import { pip, row } from './play/pips'
  import Face from './Face.svelte'
  import { fade } from 'svelte/transition'
  import { pictures } from '../backend'
  let { id }: { id: string } = $props()
  let round = $state(0), canvas = $state<HTMLCanvasElement>(), game = $state.raw<Game | null>(null), info = $state.raw<Info | null>(null), now = $state(Date.now()), fail = $state(''), attemptNo = 0
  const TIPS = ['Double-tap Space to fly.', 'Middle-click a block to pick it.', 'The Editor Wand opens tools that build whole shapes at once.', 'Crouch while placing to put blocks on doors and buttons.', 'Copy a building in the editor and save it as a prefab.', 'Link a lever to lamps and doors with the Link Tool.', 'Press X to switch the editor on and off.', 'Hold Tab to see who is here.', 'Press M for the map, and right-click it to mark a place.', 'Emberite hides deep down, beside lava. Its tools smelt what they mine.', 'Plank floors beat cave floors: creatures of the dark only appear where it is dark.', 'Sheep, cows and pigs follow anyone holding their favorite food.', 'A cloth glider turns a mountain into a shortcut.', 'Remixing a game keeps a credit to the original.']
  const pic = pictures.get(id), tip = TIPS[Math.floor(Math.random() * TIPS.length)]
  async function start() {
    const n = ++attemptNo
    game?.dispose(); game = null; round++; await tick(); if (n !== attemptNo) return; fail = ''; hud.ended = ''; hud.loading = 'Loading…'
    try {
      const g = new Game(canvas!, id, guest ? { ...app.me!, id: 'guest', username: 'TestPlayer', admin: false } : app.me!, guest ? DEFAULT_AVATAR : myAvatar(), $state.snapshot(app.settings) as Settings, () => { if (seat) return seatLeft(); go('/game/' + id); void beat() })
      game = g; if (import.meta.env.MODE === 'offline') { (window as any).__hud = hud; (window as any).__ed = ed; (window as any).__game = g; (window as any).__biomes = biomes.map((b) => b.key) }
      g.onMinimap = () => { app.settings.minimap = !app.settings.minimap; saveSettings() }
      await g.start(); if (n === attemptNo) info = g.session.game as Info
    } catch (e) { if (n === attemptNo) { fail = (e as Error).message; console.error(e) } }
  }
  onMount(() => { void start(); const t = setInterval(() => (now = Date.now()), 250); return () => { attemptNo++; clearInterval(t); game?.dispose() } })
  const spot = (deg: number) => 50 + (deg / 110) * 100
  const marks = $derived([['N', 0], ['E', 90], ['S', 180], ['W', 270]].map(([l, a]) => ({ l: l as string, d: ((((a as number) - hud.heading + 540) % 360) - 180) })).filter((m) => Math.abs(m.d) < 52))
  // On the compass only the place closest to straight ahead has its name, or they would cover each other.
  const ahead = $derived(hud.points.filter((p) => Math.abs(p.angle) < 52).sort((a, b) => Math.abs(a.angle) - Math.abs(b.angle)))
  const playing = $derived(!hud.loading && !hud.ended && !fail && info && game), St = $derived(app.settings), alive = $derived(hud.mode === 'survival' && !ed.on)
  // The browser's own menu only opens in text fields, and never from the click that opened a window over the pointer.
  let shownAt = 0
  $effect(() => { void hud.screen; shownAt = Date.now() })
  function menu(e: MouseEvent) { if (Date.now() - shownAt < 800 || !(e.target as HTMLElement).closest('input, textarea')) e.preventDefault() }
  let W = $state(innerWidth), H = $state(innerHeight), loose = $state(0)
  // Everything shrinks a little in small windows, so nothing is cut off.
  const zoom = $derived(St.uiScale * Math.max(0.55, Math.min(1, W / 940, H / 560)))
  $effect(() => { if (hud.locked || hud.screen !== 'none') loose = Date.now() })
  const tone = $derived(hud.burning ? 'fire' : hud.effects.includes('venom') || hud.dose > 40 ? 'sick' : '')
  const flash = $derived(Math.max(0, 1 - (now - hud.hurt) / 500))
  $effect(() => { if (hud.hurt || hud.struck.at) now = Date.now() })
</script>
<svelte:window bind:innerWidth={W} bind:innerHeight={H} />
<div class="play" role="presentation" oncontextmenu={menu}>
  {#key round}<canvas bind:this={canvas}></canvas>{/key}
  <div class="hud" style="zoom:{zoom}">
    {#if playing && game && info}
      {#if hud.glare > 0}<div class="glare" style="opacity:{hud.glare}"></div>{/if}
      {#if hud.alarm && hud.screen !== 'dead'}<Alarm a={hud.alarm} />{/if}
      {#if !hud.hidden}
        {#if alive}<div class="hurt" class:low={hud.hp <= 4 && hud.hp > 0} style="opacity:{hud.hp <= 4 ? 0.55 : flash * 0.8}"></div>{#if hud.burning}<div class="burn"></div>{/if}{/if}
        {#if St.showWays && hud.screen !== 'map' && hud.screen !== 'loom'}<Ways {game} {zoom} />{/if}
        {#if !ed.on && hud.screen !== 'inventory' && hud.screen !== 'map'}
          {#if hud.lookout}<Lookout l={hud.lookout} {zoom} />{/if}
          {#if hud.gun}<Gun {now} {zoom} keys={keyName(St.keys.reload)} />{/if}
          {#if hud.screen === 'none' && hud.locked && !hud.gun && !hud.lookout && !(hud.drive && hud.drive.view && hud.drive.kind !== 'air' && !hud.armed)}<div class="x {St.crosshair}" class:aim={hud.aim}></div>{#if alive && hud.combat && hud.cool < 1}<div class="cool"><i style="width:{hud.cool * 100}%"></i></div>{/if}{/if}
          {#if hud.nose && hud.drive?.lead}<i class="nose" style="left:{hud.nose[0] / zoom}px;top:{hud.nose[1] / zoom}px" aria-hidden="true"></i>{/if}
          {#if hud.lock && hud.screen === 'none'}{@const l = hud.lock}<i class="lock" class:full={l.full} style="left:{l.x / zoom}px;top:{l.y / zoom}px;--g:{Math.round(30 - l.f * 16)}px" aria-hidden="true"></i>{/if}
          {#if hud.view && hud.screen === 'none'}<Overlay v={hud.view} />{/if}
          <div class="low">{#if hud.charge > 0}<div class="wind"><i style="width:{hud.charge * 100}%"></i></div>{/if}<div class="under">{#if hud.level || hud.size !== 1 || hud.merge}<span class="tiny">{#if hud.size !== 1}<b>You {sizeName(hud.size)}×</b>{/if}<b>Blocks {levelName(hud.level)}</b><small>{keyName(St.keys.smaller)} {keyName(St.keys.larger)}</small>{#if hud.level > 0 || hud.merge}<b class:join={hud.merge}>{hud.merge ? 'Joining' : 'Separate'}</b><small>{keyName(St.keys.merge)}</small>{/if}</span>{/if}{#if hud.hold}<span class="pr">{#if hud.hold.corner}{hud.hold.corner === 1 ? 'Click one corner of what you want to save' : 'Now the opposite corner'}.{:else}{hud.hold.name}: click where it goes. R turns it, {keyName(St.keys.smaller)} and {keyName(St.keys.larger)} lower and raise it.{/if} Left-click to stop.</span>{:else if hud.want}<span class="pr">{hud.want}</span>{/if}{#if hud.link}<span class="pr">{hud.link.from}{hud.link.out ? `, ${hud.link.out}` : ''}: {hud.link.count} {hud.link.count === 1 ? 'link' : 'links'}. {hud.link.more ? 'Click it again for another output, or click' : 'Click'} what it should work.</span>{/if}{#if hud.heldName && now - hud.heldAt < 1800}<span class="nm">{hud.heldName}</span>{/if}</div>
            {#if hud.mount}{@const m = hud.mount}<div class="mount" class:shake={now - m.hurt < 500} role="group" aria-label="Your horse: health {m.hp} of {m.full}, speed {m.pace.toFixed(1)} meters per second, jump {m.leap.toFixed(1)} blocks"><span class="pips">{#each row(m.hp, Math.ceil(m.full / 2)) as v}<img src={pip('heart', v, 'mount', app.real)} alt="" />{/each}</span>{#if m.tame}<span class="stat"><i><b style="width:{m.speed * 100}%"></b></i>Speed {m.pace.toFixed(1)}</span><span class="stat"><i><b style="width:{m.jump * 100}%"></b></i>Jump {m.leap.toFixed(1)}</span>{/if}</div>{/if}
            {#if (alive && hud.dose > 0) || hud.rays >= 0}<Dose dose={alive ? hud.dose : 0} rays={hud.rays} />{/if}
            {#if alive}<div class="vitals"><div class:shake={hud.hp <= 4}>{#if hud.armor}<span class="pips">{#each row(hud.armor) as v}<img src={pip('armor', v, '', app.real)} alt="" />{/each}</span>{/if}<span class="pips" role="img" aria-label="Health {hud.hp} of 20">{#each row(Math.ceil(hud.hp)) as v}<img src={pip('heart', v, tone, app.real)} alt="" />{/each}</span></div>
              <div class="r">{#if hud.air < 15}<span class="pips">{#each Array(10) as _, i}<img src={pip('air', 1, '', app.real)} alt="" style="visibility:{hud.air > (9 - i) * 1.5 ? 'visible' : 'hidden'}" />{/each}</span>{/if}{#if hud.hunger}<span class="pips" role="img" aria-label="Hunger {hud.food} of 20">{#each row(Math.ceil(hud.food)).toReversed() as v}<img src={pip('food', v, '', app.real)} alt="" />{/each}</span>{/if}</div></div>{/if}
            {#if hud.slung}<Slung s={hud.slung} keys={keyName(St.keys.reload)} />{/if}{#if hud.drive}<Drive d={hud.drive} />{/if}
            {#if !hud.drive?.lead}<div class="belt">{#if hud.slots[40]}{@const s = hud.slots[40]}<div class="bar off"><span class="sl"><Item id={s.id} n={s.n} w={s.w} size={42} /></span></div>{/if}<div class="bar" role="group" aria-label="Hotbar">{#each Array(9) as _, i}{@const s = hud.slots[i]}<button class="sl" class:on={i === hud.selected} onclick={() => game!.select(i)} aria-label={s ? s.id : `Slot ${i + 1}`}>{#if s}<Item id={s.id} n={s.n} w={s.w} size={42} />{/if}</button>{/each}</div></div>{/if}</div>
        {/if}
        {#if St.showCompass && hud.screen !== 'map'}<div class="compass" aria-hidden="true">{#each marks as m}<b style="left:{spot(m.d)}%">{m.l}</b>{/each}{#each ahead as p, i}<span class:far={i > 0} style="left:{spot(p.angle)}%"><i style="background:{p.color}"></i>{#if !i}<em class="num">{p.name} {Math.round(p.dist).toLocaleString('en')}</em>{/if}</span>{/each}</div>{/if}
        {#if hud.screen !== 'map' && !ed.on}<div class="right">{#if St.minimap && hud.map}<MiniMap {game} />{/if}
          {#if hud.packing}<div class="corner num"><span>Drawing textures {Math.round(hud.packing * 100)}%</span></div>{/if}
          {#if St.showCoords || St.showFps || (hud.canBuild && hud.saved === 'failed')}<div class="corner num">{#if St.showCoords}<span>{hud.pos.join(', ')}</span>{/if}{#if St.showFps}<span>{hud.fps} fps</span>{/if}{#if hud.canBuild && hud.saved === 'failed'}<span class="bad">Not saved</span>{/if}</div>{/if}
          {#if now - hud.earnedAt < 3500}<div class="coin"><i class="bcoin"></i>+{hud.earned}</div>{/if}</div>{/if}
        <Chat {game} />
      {/if}
      {#if ed.on}<EditorPanel {game} />{/if}
      {#if hud.debug.length}<pre class="debug">{hud.debug.join('\n')}</pre>{/if}
      {#if hud.toast && now - hud.toastAt < 2600}<div class="toast" role="status">{hud.toast}</div>{/if}
      {#if hud.status}<div class="status"><span class="spin"></span>{hud.status}</div>{/if}
      {#if hud.roster}<div class="roster"><b>{hud.players.length} here</b><div class:many={hud.players.length > 8}>{#each hud.players as p (p.pid)}<span class:me={p.me}><Face avatar={p.avatar} size={26} />{p.name}</span>{/each}</div></div>{/if}
      {#if hud.sleep > 0}<div class="night" style="opacity:{hud.sleep * 0.82}"></div><div class="wakeup"><button class="btn" onclick={() => game!.survive.wake()}>Leave bed</button></div>{/if}
      {#if hud.screen === 'inventory'}<Bag {game} {zoom} />{/if}
      {#if hud.screen === 'trade' && hud.trade}<Trade {game} t={hud.trade} />{/if}
      {#if hud.screen === 'loom'}<Loom {game} />{/if}
      {#if hud.screen === 'weapons'}<Weapons {game} />{/if}
      {#if hud.screen === 'bombs'}<Bombs {game} />{/if}
      {#if hud.screen === 'nuke' && hud.machine}{#key hud.machine.k}<Nuke {game} />{/key}{/if}
      {#if hud.screen === 'machine' && hud.machine}{#key hud.machine.k}{#if hud.machine.key === 'blueprint_table'}<Table {game} />{:else}<Machine {game} />{/if}{/key}{/if}
      {#if hud.screen === 'handbook'}<Handbook {game} />{/if}
      {#if hud.screen === 'blueprint' && hud.saving}<SaveBuild {game} />{/if}
      {#if hud.screen === 'map'}<MapView {game} />{/if}
      {#if hud.screen === 'dead'}<div class="veil dead"><h1>You died</h1><p>{hud.death}</p><button class="btn main" onclick={() => game!.survive.respawn()}>Respawn</button><button class="btn" onclick={() => game!.leave()}>Leave game</button></div>{/if}
      <Menus {game} {info} />
      {#if hud.screen === 'none' && !hud.locked && !ed.on && now - loose > 900}<div class="resume">Click to play</div>{/if}
    {/if}
  </div>
  {#if fail || hud.ended}<div class="cover"><Logo size={34} /><h2>{fail || hud.ended}</h2><div class="row"><button class="btn main" onclick={start}>Try again</button><button class="btn" onclick={() => go('/game/' + id)}>Leave</button></div></div>
  {:else if hud.loading || !info}<div class="cover" class:pic={!!pic} out:fade={{ duration: 320 }}>{#if pic}<img class="back" src={pic} alt="" />{/if}<div class="stackb" aria-hidden="true">{#each Array(6) as _, i}<i style="--i:{i}"></i>{/each}</div><h2 role="status">{hud.loading || 'Loading…'}</h2><p class="dim">{tip}</p><button class="btn small" onclick={() => go('/game/' + id)}><Icon name="back" size={15} />Back</button></div>{/if}
</div>
<style>
  .play { position: fixed; inset: 0; background: #0d0f15; overflow: hidden; user-select: none; } canvas { width: 100%; height: 100%; display: block; outline: none; } .hud { position: absolute; inset: 0; pointer-events: none; } .hud > :global(*) { pointer-events: auto; }
  .x { position: absolute; left: 50%; top: 50%; pointer-events: none !important; mix-blend-mode: difference; } .cross { width: 18px; height: 18px; margin: -9px; background: linear-gradient(#fff, #fff) center / 18px 2px no-repeat, linear-gradient(#fff, #fff) center / 2px 18px no-repeat; } .dot { width: 6px; height: 6px; margin: -3px; background: #fff; border-radius: 50%; } .ring { width: 16px; height: 16px; margin: -8px; border: 2px solid #fff; border-radius: 50%; }
  .nose { position: absolute; width: 22px; height: 22px; margin: -11px; border: 2px solid #fff; border-radius: 50%; mix-blend-mode: difference; pointer-events: none !important; }
  .wind { width: 180px; height: 9px; background: rgba(0, 0, 0, 0.5); border: 2px solid rgba(255, 255, 255, 0.85); border-radius: var(--r-s); } .wind i { display: block; height: 100%; background: linear-gradient(90deg, #6fd35c, #ffd34a 70%, #ff7a3a); background-size: 176px 100%; }
  .lock { position: absolute; width: calc(var(--g) * 2); height: calc(var(--g) * 2); margin: calc(var(--g) * -1); pointer-events: none !important; filter: drop-shadow(0 0 2px rgba(0, 0, 0, 0.8)); --c: #ffd75a; background: linear-gradient(var(--c) 0 0) 0 0 / 9px 2px, linear-gradient(var(--c) 0 0) 0 0 / 2px 9px, linear-gradient(var(--c) 0 0) 100% 0 / 9px 2px, linear-gradient(var(--c) 0 0) 100% 0 / 2px 9px, linear-gradient(var(--c) 0 0) 0 100% / 9px 2px, linear-gradient(var(--c) 0 0) 0 100% / 2px 9px, linear-gradient(var(--c) 0 0) 100% 100% / 9px 2px, linear-gradient(var(--c) 0 0) 100% 100% / 2px 9px; background-repeat: no-repeat; } .lock.full { --c: #ff5648; }
  .cool { position: absolute; left: 50%; top: calc(50% + 17px); width: 26px; margin-left: -13px; height: 4px; background: rgba(0, 0, 0, 0.45); border-radius: 2px; } .cool i { display: block; height: 100%; background: #fff; border-radius: 2px; } .x.aim { filter: drop-shadow(0 0 2px #f44); }
  .tiny { display: flex; gap: 10px; align-items: center; padding: 3px 10px; background: rgb(12 14 20 / 0.55); color: #fff; font-size: 13px; border-radius: var(--r-s, 6px); } .tiny b { font-weight: 650; } .tiny small { opacity: 0.7; } .tiny .join { color: #7df29a; }
  .low { position: absolute; left: 0; right: 0; bottom: 12px; display: grid; justify-items: center; gap: 6px; pointer-events: none !important; } .under { display: grid; justify-items: center; gap: 6px; min-height: 22px; } .nm, .pr { color: #fff; font-weight: 650; text-shadow: 0 1px 3px #000, 0 0 2px #000; } .pr { background: rgba(13, 15, 21, 0.7); padding: 4px 12px; border-radius: var(--r-s); font-weight: 500; font-size: 0.92rem; text-shadow: none; }
  .belt { display: flex; position: relative; } .bar { display: flex; gap: 3px; padding: 5px; background: var(--hud, rgba(13, 15, 21, 0.68)); border-radius: var(--r); pointer-events: auto; backdrop-filter: var(--hud-blur, none); } .off { position: absolute; right: calc(100% + 8px); } .sl { width: 50px; height: 50px; border-radius: var(--r-s); display: grid; place-items: center; background: rgba(255, 255, 255, 0.07); border: 3px solid transparent; } .bar .on { border-color: var(--brand); background: rgba(255, 255, 255, 0.17); }
  .mount { display: flex; align-items: center; gap: 14px; padding: 4px 12px; background: var(--hud, rgba(13, 15, 21, 0.55)); border-radius: var(--r-s); color: #fff; font-size: 0.82rem; font-weight: 600; } .mount .pips img { width: 19px; height: 19px; } .stat { display: flex; align-items: center; gap: 7px; white-space: nowrap; font-variant-numeric: tabular-nums; } .stat i { width: 46px; height: 6px; background: rgba(255, 255, 255, 0.22); border-radius: 3px; overflow: hidden; } .stat b { display: block; height: 100%; background: #e8b04a; }
  .vitals { width: 487px; display: flex; justify-content: space-between; align-items: end; padding: 0 3px; margin-bottom: 1px; } .vitals > div { display: grid; gap: 3px; } .r { justify-items: end; } .pips { display: flex; gap: 1px; } .pips img { width: 21px; height: 21px; image-rendering: pixelated; filter: drop-shadow(0 1px 0 rgba(0, 0, 0, 0.35)); } .shake .pips img { animation: jit 0.28s infinite alternate; } .shake .pips img:nth-child(even) { animation-delay: -0.14s; } @keyframes jit { from { transform: translateY(-1px); } to { transform: translateY(2px); } }
  .glare { position: absolute; inset: 0; background: #fffaf0; pointer-events: none !important; z-index: 14; }
  .hurt, .burn, .night { position: absolute; inset: 0; pointer-events: none !important; } .hurt { background: radial-gradient(ellipse at center, transparent 52%, rgba(190, 20, 20, 0.6)); transition: opacity 0.2s; } .hurt.low { animation: beat 1.1s infinite; } @keyframes beat { 50% { filter: opacity(0.45); } } .burn { background: linear-gradient(0deg, rgba(255, 120, 20, 0.5), transparent 34%); animation: beat 0.5s infinite; } .night { background: #04060f; z-index: 12; } .wakeup { position: absolute; bottom: 130px; left: 0; right: 0; display: grid; justify-items: center; z-index: 13; pointer-events: none !important; } .wakeup button { pointer-events: auto; }
  .dead { position: absolute; z-index: 22; background: rgba(70, 8, 10, 0.62); align-content: center; gap: 14px; color: #fff; } .dead h1 { font-size: 2.6rem; } .dead p { margin-bottom: 8px; } .dead .btn { min-width: 210px; color: var(--text); } .dead .main { color: var(--on-brand); }
  .resume { position: absolute; left: 0; right: 0; top: calc(50% + 40px); text-align: center; color: #fff; font-weight: 700; font-size: 1.1rem; text-shadow: 0 1px 4px #000, 0 0 2px #000; pointer-events: none !important; }
  .roster { position: absolute; top: 14px; left: 50%; transform: translateX(-50%); z-index: 25; background: var(--hud, rgba(13, 15, 21, 0.82)); color: #fff; padding: 10px 14px; border-radius: var(--r); display: grid; gap: 7px; justify-items: center; pointer-events: none !important; } .roster b { font-size: 0.86rem; color: #c4ccdb; } .roster div { display: grid; gap: 4px; } .roster .many { grid-template-columns: 1fr 1fr; column-gap: 18px; } .roster span { display: flex; align-items: center; gap: 9px; min-width: 150px; font-weight: 600; } .roster .me { color: var(--brand-2); }
  .compass { position: absolute; top: 12px; left: 50%; width: min(460px, 40%); height: 52px; transform: translateX(-50%); color: #fff; pointer-events: none !important; text-shadow: 0 1px 3px rgba(0, 0, 0, 0.85); overflow: hidden; mask: linear-gradient(90deg, transparent, #000 14%, #000 86%, transparent); } .compass > * { position: absolute; transform: translateX(-50%); } .compass span { top: 22px; font-size: 0.82rem; font-weight: 600; } .compass span i { display: block; width: 9px; height: 9px; border-radius: 2px; box-shadow: 0 0 0 1px rgba(12, 14, 20, 0.8); } .compass .far i { width: 7px; height: 7px; margin-top: 1px; } .compass em { position: absolute; top: 11px; left: 50%; transform: translateX(-50%); font-style: normal; white-space: nowrap; }
  .right { position: absolute; right: 12px; top: 12px; display: grid; gap: 8px; justify-items: end; pointer-events: none !important; } .corner { display: flex; gap: 12px; color: #fff; font-size: 0.86rem; font-weight: 500; background: var(--hud, rgba(13, 15, 21, 0.55)); padding: 5px 11px; border-radius: var(--r-s); } .corner .bad { color: #ff9a92; }
  .coin { color: #ffd77a; font-weight: 700; display: flex; align-items: center; gap: 8px; background: var(--hud, rgba(13, 15, 21, 0.7)); padding: 6px 12px; border-radius: var(--r-s); }
  .debug { position: absolute; left: 14px; top: 10px; margin: 0; color: #fff; font: 500 13px/1.5 var(--font); background: rgba(13, 15, 21, 0.62); padding: 9px 13px; border-radius: 8px; pointer-events: none !important; font-variant-numeric: tabular-nums; }
  .toast { position: absolute; left: 50%; top: 66px; transform: translateX(-50%); background: rgba(13, 15, 21, 0.86); color: #fff; padding: 8px 16px; border-radius: 9px; font-weight: 550; z-index: 30; pointer-events: none !important; max-width: 60%; } .status { position: absolute; left: 50%; top: 110px; transform: translateX(-50%); display: flex; gap: 10px; align-items: center; background: #f5c04f; color: #231a05; padding: 8px 16px; border-radius: 9px; font-weight: 650; z-index: 30; } .spin { width: 14px; height: 14px; border: 3px solid rgba(35, 26, 5, 0.3); border-top-color: #231a05; border-radius: 50%; animation: sp 0.9s linear infinite; } @keyframes sp { to { transform: rotate(1turn); } }
  .back { position: absolute; inset: -24px; width: calc(100% + 48px); height: calc(100% + 48px); object-fit: cover; filter: blur(9px) brightness(0.42) saturate(1.1); z-index: -1; } .pic { isolation: isolate; overflow: hidden; color: #fff; background: #10131b; } .pic .dim { color: #dfe5ef; } .pic h2 { text-shadow: 0 2px 6px #0009; } .pic .btn { color: var(--text); }
  .cover { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; gap: 18px; background: var(--bg); text-align: center; z-index: 60; padding: 20px; } .stackb { display: grid; grid-template-columns: 34px 34px 34px; gap: 5px; } .stackb i { height: 18px; border-radius: 4px; background: var(--brand); box-shadow: 0 4px 0 var(--brand-deep); animation: drop 1.8s calc(var(--i) * 0.13s) infinite; } @keyframes drop { 0%, 100% { opacity: 0.25; transform: translateY(-8px); } 30%, 75% { opacity: 1; transform: none; } }
</style>
