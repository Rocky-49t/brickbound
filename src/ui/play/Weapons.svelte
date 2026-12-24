<script lang="ts" module>
  import { readShell, STARTERS, type Shell } from '../../weapons/design'
  // The bench keeps what was on it.
  let kept: Shell = { ...STARTERS[1] }
</script>
<script lang="ts">
  import { rpc } from '../../backend'
  import type { Game } from '../../game/game'
  import { sound } from '../../game/audio'
  import { hud } from '../../game/hud.svelte'
  import { itemInfo } from '../../game/items'
  import { BLAST, DRIVES, FILLS, FLAMES, FUSES, GUIDES, guides, HANGS, shellCost, shellId, shellName, shellText, SIZES, SMOKES, SPLINTERS, STACKS, tidy } from '../../weapons/design'
  import { pageFor } from '../../content/handbook'
  import { attempt, confirmAsk } from '../app.svelte'
  import Icon from '../Icon.svelte'
  import Item from './Item.svelte'
  interface Design { id: string; name: string; owner: string; mine: boolean; visibility: string; data: { d?: string } }
  let { game }: { game: Game } = $props()
  let s = $state.raw<Shell>(kept), tab = $state<'make' | 'saved'>('make'), scope = $state('mine'), saved = $state<Design[] | null>(null), name = $state(''), vis = $state('private'), busy = $state(false), lost = $state('')
  const id = $derived(shellId(s)), batch = $derived(shellCost(s)), free = $derived(hud.mode === 'creative'), page = pageFor('weapon_bench')
  const have = $derived.by(() => { void hud.slots; return (q: string) => game.inv.count(q) }), can = $derived(free || batch.cost.every(([q, n]) => have(q) >= n)), held = $derived.by(() => { void hud.slots; return readShell(game.inv.held?.id) })
  const put = (o: Partial<Shell>) => { s = kept = tidy({ ...s, ...o }); sound.ui('click') }
  const make = (all: boolean) => { let n = 0; for (let i = 0; i < (all ? Math.max(1, Math.floor(STACKS[s.size] / batch.n)) : 1); i++) { if (!game.assemble(id, batch.cost, batch.n)) break; n++ } if (n) sound.fx('ratchet') }
  const facts = $derived([
    s.fill === 'b' ? `Breaks what is up to ${BLAST[s.size]} blocks away` : s.fill === 'f' ? `Burns ${FLAMES[s.size]} blocks around it` : s.fill === 'r' ? `Splinters fly ${SPLINTERS[s.size]} blocks` : s.fill === 'k' ? `A cloud ${SMOKES[s.size] * 2} blocks wide, for 16 seconds` : s.fill === 'g' ? `Lights up the sky for ${11 + s.size * 5} seconds. Missiles that seek heat fall for it` : ['Goes through thin walls', 'Goes through a few blocks', 'Goes through thick walls'][s.size],
    `A hardpoint carries ${HANGS[s.size] === 1 ? 'one' : HANGS[s.size] === 2 ? 'two' : 'four'}`, `${STACKS[s.size]} to a pile`])
  $effect(() => { const q = scope; if (tab !== 'saved') return; saved = null; lost = ''; rpc<Design[]>('bb_designs', { p_kind: 'shell', p_scope: q }).then((r) => { if (q === scope) saved = (r ?? []).filter((d) => readShell(d.data?.d)) }).catch((e) => { saved = []; lost = (e as Error).message }) })
  const save = (e: SubmitEvent) => { e.preventDefault(); busy = true; void attempt(async () => { await rpc('bb_save_design', { p_kind: 'shell', p_name: name.trim(), p_vis: vis, p_data: { d: id } }); name = ''; if (scope === 'mine') saved = await rpc<Design[]>('bb_designs', { p_kind: 'shell', p_scope: 'mine' }); else scope = 'mine' }, 'Design saved').finally(() => (busy = false)) }
  const del = async (d: Design) => { if (await confirmAsk(`Delete ${d.name}?`, 'Shells already made from it stay as they are.', 'Delete design')) { await attempt(() => rpc('bb_delete_design', { p_id: d.id })); saved = saved!.filter((x) => x !== d) } }
</script>
{#snippet choice(label: string, of: [string, string, string][], on: string, pick: (k: string) => void, ok: (k: string) => boolean = () => true)}
  <div class="part"><b>{label}</b><div class="opts" role="group" aria-label={label}>{#each of as [k, t, hint]}<button class="btn small" class:on={on === k} aria-pressed={on === k} disabled={!ok(k)} data-tip={hint} onclick={() => pick(k)}>{t}</button>{/each}</div><small>{of.find(([k]) => k === on)?.[2]}</small></div>
{/snippet}
<div class="veil v" role="presentation" onpointerdown={(e) => { if (e.target === e.currentTarget) game.resume() }}>
  <div class="card win" role="dialog" aria-label="Weapon Workbench">
    <header class="spread"><h2>Weapon Workbench</h2><span class="row">{#if held}<button class="btn small" onclick={() => put(held)}>Copy the one in hand</button>{/if}{#if page}<button class="btn small" aria-label="Read about it in the handbook" data-tip="Read about it in the handbook" onclick={() => game.read(page.id)}><Icon name="book" size={16} /></button>{/if}<button class="btn small" aria-label="Close" onclick={() => game.resume()}><Icon name="close" size={16} /></button></span></header>
    <div class="body">
      <div class="parts">
        {@render choice('Size', SIZES.map((t, i) => [String(i), t, ['Half a block wide. For small tubes, quick to load', 'One block wide. For most cannons', 'Two blocks wide. For fortresses and warships'][i]]), String(s.size), (k) => put({ size: +k as 0 }))}
        {@render choice('Filling', FILLS, s.fill, (k) => put({ fill: k as 'b' }))}
        {@render choice('Goes off', FUSES, s.fuse, (k) => put({ fuse: k as 'i', at: k === 't' ? 3 : k === 'a' ? 5 : 0 }), (k) => s.fill !== 's' || k === 'i')}
        {#if s.fuse === 't' || s.fuse === 'a'}<label class="n"><span>{s.fuse === 't' ? 'After' : 'At'}</span><input type="range" min={s.fuse === 't' ? 0.5 : 1} max={s.fuse === 't' ? 30 : 40} step={s.fuse === 't' ? 0.5 : 1} value={s.at} oninput={(e) => put({ at: +e.currentTarget.value })} /><b class="num">{s.at} {s.fuse === 't' ? 'seconds' : 'blocks'}</b></label>{/if}
        {@render choice('Drive', DRIVES, s.drive, (k) => put({ drive: k as 'n', guide: 'n' }))}
        {@render choice('Guidance', GUIDES, s.guide, (k) => put({ guide: k as 'n' }), (k) => guides(s.drive).includes(k as 'n'))}
      </div>
      <div class="side">
        <div class="show"><Item {id} n={1} size={112} /><h3>{shellName(s)}</h3><p>{shellText(s)}.</p><ul>{#each facts as f}<li>{f}</li>{/each}</ul></div>
        <div class="seg tabs">{#each [['make', 'Make'], ['saved', 'Saved']] as [k, l]}<button class:on={tab === k} aria-pressed={tab === k} onclick={() => (tab = k as 'make')}>{l}</button>{/each}</div>
        {#if tab === 'make'}
          <div class="cost">{#each batch.cost as [q, n]}<span class:no={!free && have(q) < n} data-tip={itemInfo(q)?.name}><Item id={q} n={1} size={32} /><b class="num">{free ? n : `${Math.min(999, have(q))}/${n}`}</b></span>{/each}</div>
          <div class="row"><button class="btn main" disabled={!can} onclick={() => make(false)}>Make {batch.n}</button><button class="btn" disabled={!can} onclick={() => make(true)}>Make a pile</button></div>
          <p class="dim small">{free ? 'In creative mode this costs nothing.' : can ? '' : 'You are missing some of this.'}</p>
        {:else}
          <div class="seg">{#each [['mine', 'Mine'], ['friends', 'Friends'], ['public', 'Everyone']] as [k, l]}<button class:on={scope === k} aria-pressed={scope === k} onclick={() => (scope = k)}>{l}</button>{/each}</div>
          <div class="list">{#if !saved}<p class="dim">Loading…</p>{:else if lost}<p class="bad">{lost}</p>{:else if !saved.length}<p class="dim">Nothing here yet.</p>{:else}{#each saved as d (d.id)}<div class="one"><button class="pick" onclick={() => put(readShell(d.data.d)!)}><Item id={d.data.d!} n={1} size={34} /><span><b>{d.name}</b><small>{d.mine ? { private: 'Only you', friends: 'Friends', public: 'Everyone' }[d.visibility] : d.owner}</small></span></button>{#if d.mine}<button class="btn small" aria-label="Delete {d.name}" onclick={() => del(d)}><Icon name="close" size={14} /></button>{/if}</div>{/each}{/if}</div>
          <form class="save" onsubmit={save}><input bind:value={name} maxlength="40" placeholder="Name this design" required /><select bind:value={vis} aria-label="Who sees it"><option value="private">Only me</option><option value="friends">Friends</option><option value="public">Everyone</option></select><button class="btn small" disabled={busy || !name.trim()}>Save</button></form>
        {/if}
      </div>
    </div>
  </div>
</div>
<style>
  .v { position: absolute; z-index: 20; padding: 14px; } .win { width: min(900px, 100%); max-height: 100%; overflow: auto; padding: 16px 18px; display: grid; gap: 14px; } .body { display: grid; grid-template-columns: minmax(0, 1fr) 306px; gap: 22px; align-items: start; }
  .parts { display: grid; gap: 14px; } .part { display: grid; gap: 6px; } .part small { color: var(--dim); min-height: 1.25em; } .opts { display: flex; flex-wrap: wrap; gap: 6px; } .on { outline: 2px solid var(--brand); outline-offset: -2px; } .n { display: grid; grid-template-columns: 44px 1fr 96px; gap: 10px; align-items: center; }
  .side { display: grid; gap: 11px; } .show { display: grid; justify-items: center; text-align: center; gap: 6px; background: var(--bg-2); border-radius: var(--r-s); padding: 14px 12px; } .show h3 { margin: 4px 0 0; font-size: 1.05rem; } .show p { margin: 0; } .show ul { margin: 2px 0 0; padding: 0; list-style: none; display: grid; gap: 3px; color: var(--dim); font-size: 0.88rem; }
  .cost { display: flex; flex-wrap: wrap; gap: 8px; } .cost span { display: flex; align-items: center; gap: 5px; background: var(--bg-2); border-radius: var(--r-s); padding: 4px 9px 4px 5px; } .no b { color: var(--bad); } .small { font-size: 0.85rem; margin: 0; } .bad { color: var(--bad); margin: 0; } .dim { margin: 0; }
  .list { display: grid; gap: 5px; max-height: 176px; overflow-y: auto; align-content: start; } .one { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 6px; align-items: center; } .pick { display: flex; gap: 9px; align-items: center; text-align: left; padding: 4px 8px; background: var(--bg-2); border-radius: var(--r-s); } .pick span { display: grid; min-width: 0; } .pick small { color: var(--dim); } .save { display: grid; grid-template-columns: minmax(0, 1fr) 96px auto; gap: 6px; }
  @media (max-width: 760px) { .body { grid-template-columns: 1fr; } }
</style>
