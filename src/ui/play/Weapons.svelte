<script lang="ts" module>
  import { readShell, STARTERS, type Shell } from '../../weapons/design'
  import { GUNS, readGun, type Cal, type Gun, type Load } from '../../weapons/guns'
  // The bench keeps what was on it.
  let kept: Shell = { ...STARTERS[1] }, held0: Gun = { ...GUNS[2][1] }, page0: 'shell' | 'gun' | 'round' = 'shell'
</script>
<script lang="ts">
  import type { Game } from '../../game/game'
  import { sound } from '../../game/audio'
  import { hud } from '../../game/hud.svelte'
  import { itemInfo } from '../../game/items'
  import { censor } from '../../game/words'
  import { BLAST, DRIVES, FILLS, FLAMES, FUSES, GUIDES, guides, HANGS, shellCost, shellId, shellName, shellText, SIZES, SMOKES, SPLINTERS, STACKS, tidy } from '../../weapons/design'
  import { ACTS, ammoCost, ammoId, CALS, EXTRAS, gunCost, gunId, gunKind, gunText, LOADS, MAGS, MATS, SIGHTS, statsOf, STOCKS, tidyGun, TUBES } from '../../weapons/guns'
  import { pageFor } from '../../content/handbook'
  import Icon from '../Icon.svelte'
  import Item from './Item.svelte'
  import Saved from './Saved.svelte'
  let { game }: { game: Game } = $props()
  let what = $state<'shell' | 'gun' | 'round'>(page0), s = $state.raw<Shell>(kept), g = $state.raw<Gun>(held0), tab = $state<'make' | 'saved'>('make')
  const free = $derived(hud.mode === 'creative'), page = $derived(pageFor(what === 'shell' ? 'weapon_bench' : 'guns') ?? pageFor('weapon_bench'))
  const id = $derived(what === 'gun' ? gunId(g) : shellId(s)), batch = $derived(what === 'gun' ? { n: 1, cost: gunCost(g) } : shellCost(s)), own = $derived(hud.slots && game.inv.held?.id)
  const have = $derived.by(() => { void hud.slots; return (q: string) => game.inv.count(q) }), afford = $derived((c: [string, number][]) => free || c.every(([q, n]) => have(q) >= n)), can = $derived(afford(batch.cost)), heldShell = $derived(readShell(own)), heldGun = $derived(readGun(own))
  const go = (k: typeof what) => { what = page0 = k; tab = 'make'; sound.ui('click') }
  const put = (o: Partial<Shell>) => { s = kept = tidy({ ...s, ...o }); sound.ui('click') }
  const set = (o: Partial<Gun>) => { g = held0 = tidyGun({ ...g, ...o, in: undefined }); sound.ui('click') }
  const make = (all: boolean) => { let n = 0; for (let i = 0; i < (all ? Math.max(1, Math.floor(STACKS[s.size] / batch.n)) : 1); i++) { if (!game.assemble(id, batch.cost, batch.n)) break; n++ } if (n) sound.fx('ratchet') }
  const rounds = (cal: Cal, load: Load) => { const b = ammoCost(cal, load); if (game.assemble(ammoId(cal, load), b.cost, b.n)) sound.fx('ratchet') }
  const facts = $derived([
    s.fill === 'b' ? `Breaks what is up to ${BLAST[s.size]} blocks away` : s.fill === 'f' ? `Burns ${FLAMES[s.size]} blocks around it` : s.fill === 'r' ? `Splinters fly ${SPLINTERS[s.size]} blocks` : s.fill === 'k' ? `A cloud ${SMOKES[s.size] * 2} blocks wide, for 16 seconds` : s.fill === 'g' ? `Lights up the sky for ${11 + s.size * 5} seconds. Missiles that seek heat fall for it` : ['Goes through thin walls', 'Goes through a few blocks', 'Goes through thick walls'][s.size],
    `A hardpoint carries ${HANGS[s.size] === 1 ? 'one' : HANGS[s.size] === 2 ? 'two' : 'four'}`, `${STACKS[s.size]} to a pile`])
  /** What a gun does, each from 0 to 1, with what it says. */
  const bars = (q: Gun): [string, number, string, string][] => { const t = statsOf(q), d = (n: number) => String(Math.round(n * 10) / 10); return [
    ...(t.cal === null ? [] : [['Damage', Math.min(1, t.dmg / 24) ** 0.7, t.shots > 1 ? `${t.shots} × ${d((t.dmg / 8) * 2)}` : d(t.dmg), 'Points for each shot. A player has 20'] as [string, number, string, string]]),
    ['Speed', Math.min(1, t.rate / 11) ** 0.6, `${d(t.rate)} a second`, 'How fast it fires'], ['Straight', 1 - Math.min(1, t.aim / 0.75) ** 0.6, `${d(t.aim)}°`, 'How far bullets stray when you aim over the sight'], ['Steady', 1 - Math.min(1, t.kick / 5), `${d(t.kick)}° up`, 'How little it kicks'], ['Easy to carry', (t.pace - 0.66) / 0.36, `${Math.round(t.pace * 100)}% pace`, 'How fast you walk with it'], ['Quiet', 1 - t.loud / 70, `${t.loud} blocks`, 'How far away creatures hear it'],
  ] }
  const mine = $derived(bars(g)), other = $derived(heldGun && gunId({ ...heldGun, in: undefined }) !== gunId(g) ? new Map(bars(heldGun).map((b) => [b[0], b[1]])) : null)
</script>
{#snippet choice(label: string, of: [string, string, string][], on: string, pick: (k: string) => void, ok: (k: string) => boolean = () => true)}
  <div class="part"><b>{label}</b><div class="opts" role="group" aria-label={label}>{#each of as [k, t, hint]}<button class="btn small" class:on={on === k} aria-pressed={on === k} disabled={!ok(k)} data-tip={hint} onclick={() => pick(k)}>{t}</button>{/each}</div><small>{of.find(([k]) => k === on)?.[2]}</small></div>
{/snippet}
{#snippet price(cost: [string, number][], size: number)}<div class="cost">{#each cost as [q, n]}<span class:no={!free && have(q) < n} data-tip={itemInfo(q)?.name}><Item id={q} n={1} {size} /><b class="num">{free ? n : `${Math.min(999, have(q))}/${n}`}</b></span>{/each}</div>{/snippet}
<div class="veil v" role="presentation" onpointerdown={(e) => { if (e.target === e.currentTarget) game.resume() }}>
  <div class="card win" role="dialog" aria-label="Weapon Workbench">
    <header class="spread"><span class="row"><h2>Weapon Workbench</h2><span class="seg">{#each [['shell', 'Shells'], ['gun', 'Guns'], ['round', 'Rounds']] as [k, l]}<button class:on={what === k} aria-pressed={what === k} onclick={() => go(k as 'gun')}>{l}</button>{/each}</span></span>
      <span class="row">{#if what === 'shell' && heldShell}<button class="btn small" onclick={() => put(heldShell)}>Copy the one in hand</button>{:else if what === 'gun' && heldGun}<button class="btn small" onclick={() => set(heldGun)}>Copy the one in hand</button>{/if}{#if page}<button class="btn small" aria-label="Read about it in the handbook" data-tip="Read about it in the handbook" onclick={() => game.read(page.id)}><Icon name="book" size={16} /></button>{/if}<button class="btn small" aria-label="Close" onclick={() => game.resume()}><Icon name="close" size={16} /></button></span></header>
    {#if what === 'round'}
      <div class="table">{#each [0, 1, 2, 3] as c}{@const cal = c as Cal}{#each LOADS as [load, , hint]}{@const b = ammoCost(cal, load)}<div class="ammo"><Item id={ammoId(cal, load)} n={1} size={42} /><span><b>{itemInfo(ammoId(cal, load))?.name}</b><small>{hint || ['For pistols, carbines and submachine guns', 'For rifles and machine guns', 'For long barrels worked by hand. Goes the farthest', 'Eight pellets, for wide barrels. Strong up close'][cal]}</small>{@render price(b.cost, 22)}</span><button class="btn small" disabled={!afford(b.cost)} onclick={() => rounds(cal, load)}>Make {b.n}</button></div>{/each}{/each}</div>
      <p class="dim small">A Press makes the standard ones by itself.{free ? ' In creative mode all this costs nothing.' : ''}</p>
    {:else}<div class="body">
      {#if what === 'gun'}<div class="parts">
        <div class="part"><b>Start from</b><div class="opts">{#each GUNS as [n, q]}<button class="btn small from" data-tip={n} aria-label={n} onclick={() => set({ ...q, name: g.name })}><Item id={gunId(q)} n={1} size={30} /></button>{/each}</div></div>
        {@render choice('Action', ACTS, g.act, (k) => set({ act: k as 'c', ...(k === 'a' && g.mag === 'i' ? { mag: 'b' } : {}) }))}
        {@render choice('Barrel', TUBES, g.tube, (k) => set({ tube: k as 'm' }))}
        {@render choice('Stock', STOCKS, g.stock, (k) => set({ stock: k as 'u' }))}
        {@render choice('Magazine', MAGS, g.mag, (k) => set({ mag: k as 'b' }), (k) => (g.act !== 's' && g.act !== 't') || k === 'i')}
        {@render choice('Sight', SIGHTS, g.sight, (k) => set({ sight: k as 'd' }))}
        {@render choice('Extra', EXTRAS, g.extra, (k) => set({ extra: k as 'n' }), (k) => g.act !== 't' || (k !== 's' && k !== 'b'))}
        {@render choice('Made of', MATS, g.mat, (k) => set({ mat: k as 's' }))}
      </div>{:else}<div class="parts">
        {@render choice('Size', SIZES.map((t, i) => [String(i), t, ['Half a block wide. For small tubes, quick to load', 'One block wide. For most cannons', 'Two blocks wide. For fortresses and warships'][i]]), String(s.size), (k) => put({ size: +k as 0 }))}
        {@render choice('Filling', FILLS, s.fill, (k) => put({ fill: k as 'b' }))}
        {@render choice('Goes off', FUSES, s.fuse, (k) => put({ fuse: k as 'i', at: k === 't' ? 3 : k === 'a' ? 5 : 0 }), (k) => s.fill !== 's' || k === 'i')}
        {#if s.fuse === 't' || s.fuse === 'a'}<label class="n"><span>{s.fuse === 't' ? 'After' : 'At'}</span><input type="range" min={s.fuse === 't' ? 0.5 : 1} max={s.fuse === 't' ? 30 : 40} step={s.fuse === 't' ? 0.5 : 1} value={s.at} oninput={(e) => put({ at: +e.currentTarget.value })} /><b class="num">{s.at} {s.fuse === 't' ? 'seconds' : 'blocks'}</b></label>{/if}
        {@render choice('Drive', DRIVES, s.drive, (k) => put({ drive: k as 'n', guide: 'n' }))}
        {@render choice('Guidance', GUIDES, s.guide, (k) => put({ guide: k as 'n' }), (k) => guides(s.drive).includes(k as 'n'))}
      </div>{/if}
      <div class="side">
        {#if what === 'gun'}<div class="show"><Item {id} n={1} size={112} /><input class="name" value={g.name ?? ''} maxlength="24" placeholder={gunKind(g)} aria-label="Name of this gun" onchange={(e) => { set({ name: censor(e.currentTarget.value) }); e.currentTarget.value = g.name ?? '' }} /><p>{gunText({ ...g, name: undefined })}.</p>
          <div class="bars">{#each mine as [l, v, t, hint] (l)}<span data-tip={hint}>{l}</span><i class="bar"><i style="width:{Math.max(3, Math.min(1, v) * 100)}%"></i>{#if other?.has(l)}<em style="left:{Math.max(0, Math.min(1, other.get(l)!)) * 100}%"></em>{/if}</i><small class="num">{t}</small>{/each}</div>{#if other}<p class="dim small">The marks show the one in your hand.</p>{/if}</div>
        {:else}<div class="show"><Item {id} n={1} size={112} /><h3>{shellName(s)}</h3><p>{shellText(s)}.</p><ul>{#each facts as f}<li>{f}</li>{/each}</ul></div>{/if}
        <div class="seg tabs">{#each [['make', 'Make'], ['saved', 'Saved']] as [k, l]}<button class:on={tab === k} aria-pressed={tab === k} onclick={() => (tab = k as 'make')}>{l}</button>{/each}</div>
        {#if tab === 'make'}
          {@render price(batch.cost, 32)}
          <div class="row"><button class="btn main" disabled={!can} onclick={() => make(false)}>{what === 'gun' ? 'Make it' : `Make ${batch.n}`}</button>{#if what === 'shell'}<button class="btn" disabled={!can} onclick={() => make(true)}>Make a pile</button>{/if}</div>
          <p class="dim small">{free ? 'In creative mode this costs nothing.' : can ? '' : 'You are missing some of this.'}</p>
        {:else if what === 'gun'}<Saved kind="gun" {id} ok={(d) => !!readGun(d)} pick={(d, n) => { const q = readGun(d)!; set({ ...q, name: q.name ?? censor(n) }) }} what="Guns" />
        {:else}<Saved kind="shell" {id} ok={(d) => !!readShell(d)} pick={(d) => put(readShell(d)!)} what="Shells" />{/if}
      </div>
    </div>{/if}
  </div>
</div>
<style>
  .v { position: absolute; z-index: 20; padding: 14px; } .win { width: min(900px, 100%); max-height: 100%; overflow: auto; padding: 16px 18px; display: grid; gap: 14px; } .body { display: grid; grid-template-columns: minmax(0, 1fr) 306px; gap: 22px; align-items: start; }
  .parts { display: grid; gap: 14px; } .part { display: grid; gap: 6px; } .part small { color: var(--dim); min-height: 1.25em; } .opts { display: flex; flex-wrap: wrap; gap: 6px; } .on { outline: 2px solid var(--brand); outline-offset: -2px; } .n { display: grid; grid-template-columns: 44px 1fr 96px; gap: 10px; align-items: center; }
  .side { display: grid; gap: 11px; } .show { display: grid; justify-items: center; text-align: center; gap: 6px; background: var(--bg-2); border-radius: var(--r-s); padding: 14px 12px; } .show h3 { margin: 4px 0 0; font-size: 1.05rem; } .show p { margin: 0; } .show ul { margin: 2px 0 0; padding: 0; list-style: none; display: grid; gap: 3px; color: var(--dim); font-size: 0.88rem; }
  .cost { display: flex; flex-wrap: wrap; gap: 8px; } .cost span { display: flex; align-items: center; gap: 5px; background: var(--bg-2); border-radius: var(--r-s); padding: 4px 9px 4px 5px; } .no b { color: var(--bad); } .small { font-size: 0.85rem; margin: 0; } .dim { margin: 0; }
  .from { padding: 3px 6px; } .name { text-align: center; font-weight: 700; } .bars { width: 100%; display: grid; grid-template-columns: auto 1fr auto; gap: 5px 9px; align-items: center; text-align: left; font-size: 0.85rem; } .bars small { color: var(--dim); text-align: right; } .bar { position: relative; display: block; height: 7px; background: var(--line, rgba(127, 127, 127, 0.3)); border-radius: 4px; } .bar i { display: block; height: 100%; border-radius: 4px; background: var(--brand); } .bar em { position: absolute; top: -3px; bottom: -3px; width: 2px; margin-left: -1px; background: var(--ink, currentColor); opacity: 0.75; }
  .table { display: grid; grid-template-columns: repeat(auto-fill, minmax(360px, 1fr)); gap: 8px; } .ammo { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 10px; align-items: center; background: var(--bg-2); border-radius: var(--r-s); padding: 8px 10px; } .ammo > span { display: grid; gap: 2px; } .ammo small { color: var(--dim); } .ammo .cost { gap: 5px; } .ammo .cost span { padding: 0; font-size: 0.82rem; gap: 2px; }
  @media (max-width: 760px) { .body { grid-template-columns: 1fr; } }
</style>
