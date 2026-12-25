<script lang="ts">
  // The window of a machine: what it does, how it is set, and what it is doing right now.
  import { byKey, CLOTH } from '../../content/blocks'
  import { pageFor } from '../../content/handbook'
  import { FORMS, INS, OUTS, type Field } from '../../works/forms'
  import { LOGIC, SENSES } from '../../works/logic'
  import type { Auto } from '../../motion/autopilot'
  import type { Cfg } from '../../net/codec'
  import type { Game } from '../../game/game'
  import { hud } from '../../game/hud.svelte'
  import type { View } from '../../game/workshop'
  import type { Survey } from '../../motion/survey'
  import Icon from '../Icon.svelte'
  import Item from './Item.svelte'
  let { game }: { game: Game } = $props()
  const M = hud.machine!, W = game.workshop, form = FORMS[M.key], page = pageFor(M.key), block = byKey.get(M.key)!
  let c = $state<Cfg>({ ...(M.key === 'screen' ? game.screens.cfg(game.screens.joined(M.k).cells) : W.cfg(M.k)) }), v = $state.raw<View>(W.about(M.k)), j = $state.raw<Survey | null>(null), why = $state(''), name = $state(''), cables = $state(false)
  const rig = $derived.by(() => { void v; return W.rig(M.k) }), helm = M.key === 'helm', lost = $derived.by(() => { void v; return rig ? W.plans.lost(rig) : 0 })
  const auto = $derived.by(() => { void v; return (rig?.cfg.auto ?? {}) as Auto }), plan = () => { hud.route = rig!.id; game.resume(); game.open('map') }
  const look = () => { v = W.about(M.k); if (helm) { why = W.rig(M.k) ? '' : W.trouble(M.k); j = why ? null : W.judge(M.k) } }
  look(); name = W.rig(M.k)?.name ?? ''
  $effect(() => { const t = setInterval(() => { if (game.session.world.get(M.x, M.y, M.z) >> 6 !== block.id) return game.resume(); look() }, 250); return () => clearInterval(t) })
  const eyes = $derived.by(() => { void v; if (M.key !== 'screen') return []; const l = game.screens.joined(M.k).cells; return game.screens.mode(l) === 'cam' ? game.screens.sources('camera', l) : [] })
  const set = (id: string, x: unknown) => { c = { ...c, [id]: x }; W.save(M.k, { [id]: x }) }
  const num = (f: Field & { type: 'num' }) => Number(c[f.id] ?? (typeof f.def === 'function' ? f.def(c) : f.def))
  const typed = (f: { id: string; min: number; max: number }, t: string) => { const n = Number(t); if (t.trim() && Number.isFinite(n)) set(f.id, Math.max(f.min, Math.min(f.max, n))) }
  const fn = $derived(String(c.fn ?? 'and')), L = $derived(LOGIC[fn]), what = $derived(String(c.what ?? 'player')), G = $derived(SENSES[what]), NEEDN: Record<string, string> = { compare: 'Number', count: 'Reached at', add: 'Plus', sub: 'Less', scale: 'Percent', limit: 'At most' }
  const from = new Set(['light', 'speed', 'height', 'tilt', 'heading', 'fill']), least: Record<string, number> = { light: 50, speed: 10, height: 20, tilt: 20, heading: 50, fill: 50, ahead: 3 }, UNIT: Record<string, string> = { light: 'of 100', speed: 'blocks a second', height: 'blocks', tilt: 'degrees', heading: 'percent', fill: 'percent', ahead: 'blocks' }
  // cables: which side and color an input or output uses
  const ports = $derived([...(M.key === 'logic' ? [['a', 'First input'], ['b', 'Second input'], ['out', 'Output']] : (INS[M.key] ?? []).map(([q, t]) => [q || 'in', t[0].toUpperCase() + t.slice(1)])), ...(OUTS[M.key] ?? []).filter(([q]) => q).map(([q, t]) => [q, t[0].toUpperCase() + t.slice(1)])] as [string, string][])
  const P = $derived((c.ports ?? {}) as Record<string, [number, number]>), SIDES = ['East', 'West', 'Top', 'Bottom', 'South', 'North']
  const port = (q: string, i: 0 | 1, x: number) => { const n = { ...P }, had = n[q] ?? [-1, -1]; had[i] = x; if (had[0] < 0 && had[1] < 0) delete n[q]; else n[q] = [had[0], had[1]]; c = { ...c, ports: n }; W.save(M.k, { ports: Object.keys(n).length ? n : undefined }) }
</script>
{#snippet pick(id: string, name: string, of: [string, string][], def: string)}<label class="f"><span>{name}</span><select value={String(c[id] ?? def)} onchange={(e) => set(id, e.currentTarget.value === def ? undefined : e.currentTarget.value)}>{#each of as [q, t]}<option value={q}>{t}</option>{/each}</select></label>{/snippet}
{#snippet number(id: string, name: string, x: number, min: number, max: number, step: number, unit: string)}<div class="f"><span id="f-{id}">{name}</span><span class="n"><input type="range" aria-labelledby="f-{id}" {min} {max} {step} value={x} oninput={(e) => (c = { ...c, [id]: +e.currentTarget.value })} onchange={(e) => set(id, +e.currentTarget.value)} /><input class="num" type="number" aria-labelledby="f-{id}" {min} {max} {step} value={x} onchange={(e) => typed({ id, min, max }, e.currentTarget.value)} /><small>{unit}</small></span></div>{/snippet}
<div class="wrap" role="presentation" onmousedown={(e) => { if (e.target === e.currentTarget) game.resume() }}>
  <div class="card pad stack win" class:wide={M.key === 'logic'} role="dialog" aria-label={block.name}>
    <div class="spread"><span class="row" style="flex-wrap:nowrap"><Item id={M.key} n={1} size={40} /><h2>{helm && rig?.name ? rig.name : block.name}</h2></span><span class="row" style="flex-wrap:nowrap">{#if page}<button class="btn small" aria-label="Read about it in the handbook" data-tip="Read about it in the handbook" onclick={() => game.read(page.id)}><Icon name="book" size={16} /></button>{/if}<button class="btn small" onclick={() => game.resume()}>Close</button></span></div>
    {#if helm}
      {#if why}<p class="bad">{why}</p>
      {:else if j}
        <p class="dim num">{j.n.toLocaleString('en')} blocks, {Math.round(j.kg / 100) / 10} tons, {j.size[0]} wide, {j.size[1]} high, {j.size[2]} long</p>
        <ul class="notes">{#each j.notes as n}<li class={n.k}>{n.t}</li>{/each}</ul>
      {/if}
      <label class="f"><span>Name</span><input value={name} maxlength="40" placeholder="Give it a name" oninput={(e) => (name = e.currentTarget.value)} onchange={() => rig && W.send('name', M.k, { name })} /></label>
      {#if rig}
        <div class="f"><span>Quiet help</span><span class="seg" role="group" aria-label="Quiet help">{#each ['Off', 'Normal', 'Strong'] as t, i}<button class="btn small" class:on={(rig.cfg.steady ?? 1) === i} onclick={() => { W.send('cfg', M.k, { cfg: { steady: i } }); setTimeout(look, 120) }}>{t}</button>{/each}</span></div>
        <div class="row"><button class="btn main" onclick={() => { W.send('dock', M.k); game.resume() }}>Set down</button><button class="btn" onclick={() => { W.send('right', M.k); game.resume() }}>Set upright</button></div>
        <div class="f"><span>Autopilot</span><span class="seg" role="group" aria-label="Autopilot">{#each [['', 'Off'], ['hold', 'Course'], ['route', 'Route']] as [q, t]}<button class="btn small" class:on={(auto.on ? (auto.route ? 'route' : 'hold') : '') === q} onclick={() => { if (q === 'route' && !auto.to?.length) return plan(); game.session.works.switchAuto(rig!, !!q, { route: q === 'route' }); setTimeout(look, 120) }}>{t}</button>{/each}</span></div>
        {#if auto.on}{#each [['v', 'Speed', 0, 45, 'blocks a second'], ...(auto.route ? [] : [['yaw', 'Course', 0, 359, 'degrees from north']]), ...(auto.y !== undefined ? [['y', 'Height', 1, 380, '']] : [])] as [q, t, min, max, unit]}<label class="f"><span>{t}</span><span class="row"><input class="num" type="number" {min} {max} value={(auto as Record<string, number>)[q as string] ?? 0} onchange={(e) => { const n = Number(e.currentTarget.value); if (Number.isFinite(n)) game.session.works.setAuto(rig!, { ...auto, [q as string]: Math.max(min as number, Math.min(max as number, n)) }); setTimeout(look, 120) }} /><small>{unit}</small></span></label>{/each}{/if}
        <button class="btn small" style="justify-self:start" onclick={plan}>{auto.to?.length ? `Change the route on the map (${auto.to.length} ${auto.to.length === 1 ? 'place' : 'places'})` : 'Draw a route on the map'}</button>
        {#if lost}<div class="f"><span>Damage</span><span class="row"><span class="num">{lost} {lost === 1 ? 'block is' : 'blocks are'} gone</span><button class="btn small" onclick={() => { W.plans.repair(rig!, true, null); setTimeout(look, 200) }}>Repair</button></span></div>{/if}
        <p class="dim small">Setting it down lines it up with the land and makes it ordinary blocks again.</p>
      {:else}
        {@render pick('turn', 'Its front is', [['', 'where the helm looks'], ['1', 'to the right of that'], ['2', 'behind that'], ['3', 'to the left of that']], '')}
        <button class="btn main" disabled={!!why} onclick={() => W.launch(M.k, name.trim())}>Launch</button>
      {/if}
      {#if j}<button class="btn small more" onclick={() => W.saveRig(M.k)}>Save as a blueprint</button>{/if}
    {:else if M.key === 'logic'}
      <p class="dim">{L.text}</p>
      {#each ['Decide', 'Time', 'Remember', 'Calculate'] as g}<div class="grp"><small>{g}</small><div class="fns">{#each Object.entries(LOGIC).filter(([, q]) => q.group === g) as [id, q]}<button class="btn small" class:on={fn === id} aria-pressed={fn === id} onclick={() => { c = { ...c, fn: id, n: undefined }; W.save(M.k, { fn: id === 'and' ? undefined : id, n: undefined }) }}>{q.name}</button>{/each}</div></div>{/each}
      {#if L.set?.includes('cmp')}{@render pick('cmp', 'On while it is', [['>', 'more than'], ['<', 'less than'], ['=', 'equal to']], '>')}{/if}
      {#if L.set?.includes('n')}{@render number('n', NEEDN[fn] ?? 'Number', Number(c.n ?? (fn === 'scale' || fn === 'limit' ? 50 : fn === 'count' ? 3 : 0)), fn === 'count' ? 1 : fn === 'limit' ? 0 : fn === 'scale' ? -400 : -100, fn === 'scale' ? 400 : 100, 1, fn === 'count' ? 'times' : fn === 'scale' ? '%' : '')}{/if}
      {#if L.set?.includes('t')}{@render number('t', 'Time', Number(c.t ?? 1), 0.1, 60, 0.1, 'seconds')}{/if}
    {:else if M.key === 'sensor'}
      {@render pick('what', 'Watches', Object.entries(SENSES).map(([q, s]) => [q, s.name]), 'player')}<p class="dim">{G.text}</p>
      {#if G.range}{@render number('range', what === 'ahead' ? 'Looks as far as' : 'Range', Number(c.range ?? 6), 1, 48, 1, 'blocks')}{/if}
      {@render pick('mode', 'Gives', [['', 'on or off'], ['value', G.value]], '')}
      {#if c.mode !== 'value'}
        {#if from.has(what) || what === 'ahead'}{@render pick('cmp', 'On from', what === 'ahead' ? [['<', 'at most'], ['>', 'more than']] : [['>', 'at least'], ['<', 'less than']], what === 'ahead' ? '<' : '>')}{@render number('n', 'This much', Number(c.n ?? least[what]), what === 'height' ? -60 : 0, what === 'height' ? 300 : 100, what === 'ahead' ? 0.5 : 1, UNIT[what] ?? '')}
        {:else}<label class="check"><input type="checkbox" checked={!!c.not} onchange={(e) => set('not', e.currentTarget.checked || undefined)} />The other way round</label>{/if}
      {/if}
      {#if what === 'player'}<label class="f"><span>Only for</span><input value={String(c.who ?? '')} placeholder="Everyone, or names" onchange={(e) => set('who', e.currentTarget.value.trim() || undefined)} /></label>{/if}
      {#if what === 'item' || what === 'block'}<div class="f"><span>Only</span><span class="row"><button class="btn small" onclick={() => { const h = game.inv.held?.id; set('item', h || undefined) }}>{c.item ? 'Change to what I hold' : 'What I hold'}</button>{#if c.item}<Item id={String(c.item)} n={1} size={32} /><button class="btn small" onclick={() => set('item', undefined)}>Any</button>{/if}</span></div>{/if}
    {:else if form}
      <p class="dim">{form.text}</p>
      {#each form.fields as f (f.id)}{#if !f.when || f.when(c)}
        {#if f.type === 'pick'}{@render pick(f.id, f.name, f.of, f.def)}
        {:else if f.type === 'num'}{@render number(f.id, f.name, num(f), f.min, f.max, f.step ?? 1, f.unit ?? '')}
        {:else if f.type === 'items'}<div class="f"><span>{f.name}</span><span class="row">{#each (c[f.id] as string[] | undefined) ?? [] as id}<button class="tile" aria-label="Take off the list" data-tip="Take off the list" onclick={() => { const l = (c[f.id] as string[]).filter((q) => q !== id); set(f.id, l.length ? l : undefined) }}><Item {id} n={1} size={34} /></button>{/each}<button class="btn small" disabled={!game.inv.held} onclick={() => { const h = game.inv.held!.id, l = (c[f.id] as string[] | undefined) ?? []; if (!l.includes(h) && l.length < 12) set(f.id, [...l, h]) }}>Add what I hold</button></span></div>
        {:else if f.type === 'yes'}<label class="check"><input type="checkbox" checked={!!(c[f.id] ?? f.def)} onchange={(e) => set(f.id, e.currentTarget.checked === f.def ? undefined : e.currentTarget.checked)} />{f.name}</label>
        {:else if f.type === 'text'}<label class="f"><span>{f.name}</span><input value={String(c[f.id] ?? f.def)} maxlength={f.most ?? 40} placeholder={f.hint ?? ''} onchange={(e) => set(f.id, e.currentTarget.value.trim() || undefined)} /></label>{/if}
      {/if}{/each}
    {/if}
    {#if M.key === 'camera' || (M.key === 'screen' && eyes.length)}<button class="btn main" style="justify-self:start" onclick={() => { game.resume(); game.pilot.peer(M.key === 'camera' ? M.k : eyes[0]) }}>Look through {M.key === 'camera' ? 'it' : 'the camera'}</button>{/if}
    {#if v.lines.length && !helm}<dl class="now num">{#each v.lines as l}<div><dt>{l.name}</dt><dd>{l.value}{#if l.part !== undefined}<i class="bar"><u class:low={l.part < 0.6} style="width:{l.part * 100}%"></u></i>{/if}</dd></div>{/each}</dl>{/if}
    {#if ports.length}<button class="btn small more" aria-expanded={cables} onclick={() => (cables = !cables)}>{cables ? 'Hide cables' : 'Choose cables'}</button>
      {#if cables}<div class="ports">{#each ports as [q, t]}<div class="f"><span>{t}</span><span class="row" style="flex-wrap:nowrap"><select aria-label="Side for {t}" value={String(P[q]?.[0] ?? -1)} onchange={(e) => port(q, 0, +e.currentTarget.value)}><option value="-1">Any side</option>{#each SIDES as s, i}<option value={String(i)}>{s}</option>{/each}</select><select aria-label="Color for {t}" value={String(P[q]?.[1] ?? -1)} onchange={(e) => port(q, 1, +e.currentTarget.value)}><option value="-1">Any color</option>{#each CLOTH as [k, n], i}<option value={String(i)}>{n ?? k}</option>{/each}</select></span></div>{/each}<p class="dim small">Links made with the Link Tool work without this.</p></div>{/if}{/if}
  </div>
</div>
<style>
  .wrap { position: absolute; inset: 0; z-index: 20; display: flex; justify-content: flex-end; align-items: center; padding: 24px; } .win { width: min(430px, 100%); max-height: 86vh; overflow: auto; gap: 12px; } .wide { width: min(470px, 100%); } h2 { font-size: 1.3rem; } p { margin: 0; } .small { font-size: 0.85rem; }
  .f { display: grid; grid-template-columns: 128px minmax(0, 1fr); align-items: center; gap: 10px; } .f > span:first-child { font-weight: 550; } .n { display: grid; grid-template-columns: minmax(60px, 1fr) 74px; align-items: center; gap: 4px 8px; } .n small { grid-column: 1 / -1; color: var(--dim); } .n input[type='number'] { padding: 6px 8px; } .check { display: flex; gap: 10px; align-items: center; }
  .tile { all: unset; cursor: pointer; padding: 2px; border: 1px solid var(--line); border-radius: 4px; } .tile:hover, .tile:focus-visible { border-color: var(--brand); }
  .grp { display: grid; gap: 5px; } .grp small { color: var(--dim); font-weight: 600; } .fns { display: flex; flex-wrap: wrap; gap: 6px; } .seg { display: flex; gap: 6px; } .on { outline: 2px solid var(--brand); }
  .now { display: grid; gap: 6px; margin: 0; padding: 10px 0 0; border-top: 1px solid var(--line); } .now div { display: grid; grid-template-columns: 128px minmax(0, 1fr); gap: 10px; } dt { color: var(--dim); } dd { margin: 0; } .bar { display: block; height: 7px; margin-top: 4px; background: var(--line); border-radius: 3px; overflow: hidden; } .bar u { display: block; height: 100%; background: #4db36a; } .bar .low { background: #e0884a; }
  .notes { margin: 0; padding: 0; list-style: none; display: grid; gap: 7px; } .notes li { padding-left: 16px; position: relative; } .notes li::before { content: ''; position: absolute; left: 0; top: 0.5em; width: 8px; height: 8px; border-radius: 50%; background: var(--dim); } .notes .good::before { background: #4db36a; } .notes .bad::before { background: #e0564f; } .bad { font-weight: 550; } .more { justify-self: start; } .ports { display: grid; gap: 8px; } select { min-width: 0; }
</style>
