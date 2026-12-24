<script lang="ts">
  import { rpc, type Prefab } from '../../backend'
  import { ASSETS, GROUPS, type Asset } from '../../game/editor/assets'
  import { assetShot, drawClip, packClip, unpackClip } from '../../game/editor/prefab'
  import type { Game } from '../../game/game'
  import { ed, hud } from '../../game/hud.svelte'
  import { attempt, confirmAsk } from '../app.svelte'
  import Icon from '../Icon.svelte'
  /** With `take`, whatever is chosen goes to a Blueprint Table instead of the editor. */
  let { game, take }: { game: Game; take?: (o: { name: string; id?: string; data?: string }) => void } = $props()
  let scope = $state('built'), group = $state('Trees'), q = $state(''), prefabs = $state<Prefab[] | null>(null), name = $state(''), vis = $state('private'), busy = $state(false)
  const list = $derived(q.trim() ? ASSETS.filter((a) => (a.name + ' ' + a.group + ' ' + (a.text ?? '')).toLowerCase().includes(q.trim().toLowerCase())) : ASSETS.filter((a) => a.group === group))
  $effect(() => { const s = scope; prefabs = null; if (s !== 'built') void attempt(() => rpc<Prefab[]>('bb_prefabs', { p_scope: s })).then((r) => (prefabs = r ?? [])) })
  const choose = (a: Asset) => {
    if (take) return take({ name: a.name, id: a.id })
    if (ed.library) { if (ed.assets.includes(a.id)) ed.assets = ed.assets.filter((x) => x !== a.id); else ed.assets.push(a.id); return }
    hud.screen = 'none'; game.editor.place(a.id)
  }
  const save = (e: SubmitEvent) => { e.preventDefault(); const c = game.editor.clip!; busy = true; void attempt(async () => { await rpc('bb_save_prefab', { p_name: name, p_vis: vis, p_size: [...c.size], p_thumb: drawClip(c), p_data: packClip(c) }); name = ''; if (scope === 'mine') prefabs = await rpc<Prefab[]>('bb_prefabs', { p_scope: 'mine' }); else scope = 'mine' }, 'Saved to your library').finally(() => (busy = false)) }
  const place = (p: Prefab) => attempt(async () => { const d = await rpc<string>('bb_prefab', { p_id: p.id }); if (!d) throw new Error('This prefab is gone'); if (take) return take({ name: p.name, data: d }); hud.screen = 'none'; game.editor.setClip(unpackClip(d)) })
  const del = async (p: Prefab) => { if (await confirmAsk(`Delete ${p.name}?`, 'Copies already placed in worlds stay where they are.', 'Delete prefab')) { await attempt(() => rpc('bb_delete_prefab', { p_id: p.id })); prefabs = prefabs!.filter((x) => x !== p) } }
  const shut = () => { ed.library = false; game.resume() }
</script>
<div class="veil v" role="presentation" onmousedown={(e) => { if (e.target === e.currentTarget) shut() }}><div class="card pad stack pre" role="dialog" aria-label="Library">
  <div class="spread"><h2>{take ? 'Choose a blueprint' : ed.library ? 'Choose what to scatter' : 'Library'}</h2><span class="row" style="flex-wrap:nowrap">{#if ed.library}<button class="btn small main" onclick={shut}>Done</button>{:else}{#if take}<button class="btn small" onclick={() => game.workshop.plans.start(hud.machine!.k)}>Save something built</button>{/if}<div class="seg">{#each [['built', 'Built in'], ['mine', 'Mine'], ['friends', 'Friends'], ['public', 'Everyone']] as [k, l]}<button class:on={scope === k} onclick={() => (scope = k)}>{l}</button>{/each}</div>{/if}<button class="btn small" aria-label="Close" onclick={shut}><Icon name="close" size={16} /></button></span></div>
  {#if scope === 'built'}
    <div class="row"><input class="grow" style="width:auto" bind:value={q} placeholder="Search trees, houses, roads…" aria-label="Search the library" /></div>
    {#if !q.trim()}<div class="row gs">{#each GROUPS as g}<button class="tag" class:on={group === g} aria-pressed={group === g} onclick={() => (group = g)}>{g}</button>{/each}</div>{/if}
    {#if list.some((a) => a.goes) && !ed.library && !take}<label class="check"><input type="checkbox" bind:checked={ed.ready} />Ready to go where they are placed<small class="dim">Off: they stand there as ordinary blocks, to take apart and learn from.</small></label>{/if}
    <div class="pg" class:big={list.some((a) => a.text)}>{#each list as a (a.id)}<div class="pf" class:on={ed.library && ed.assets.includes(a.id)}><button onclick={() => choose(a)} aria-pressed={ed.library ? ed.assets.includes(a.id) : undefined}>{#await assetShot(a.id, () => a.make(0))}<span class="im"></span>{:then u}<img src={u} alt="" />{/await}<b class="cut">{a.name}</b>{#if a.text}<small class="dim">{a.text}</small>{/if}</button></div>{:else}<p class="dim">Nothing matches.</p>{/each}</div>
  {:else}
    {#if take}{#if scope === 'mine'}<p class="hint">What you save at a table, at a helm or in the editor is kept here.</p>{/if}{:else if ed.clip}<form class="row" onsubmit={save}><input class="grow" style="width:auto" bind:value={name} required maxlength="40" placeholder="Name what you copied" aria-label="Prefab name" /><select bind:value={vis} style="width:auto" aria-label="Who can use it"><option value="private">Only me</option><option value="friends">Friends</option><option value="public">Everyone</option></select><button class="btn main" disabled={busy}>Save</button></form>{:else if scope === 'mine'}<p class="hint">Select and copy something in the editor to save it here.</p>{/if}
    <div class="pg">{#each prefabs ?? [] as p (p.id)}<div class="pf"><button onclick={() => place(p)} aria-label="Place {p.name}"><img src={p.thumb} alt="" /><b class="cut">{p.name}</b><small class="dim">{p.size.join(' × ')}{p.mine ? '' : ` by ${p.owner}`}</small></button>{#if p.mine}<button class="btn quiet small rm" aria-label="Delete {p.name}" onclick={() => del(p)}><Icon name="trash" size={15} /></button>{/if}</div>{:else}{#if prefabs}<p class="dim">Nothing here yet.</p>{/if}{/each}</div>
  {/if}
</div></div>
<style>
  .v { position: absolute; z-index: 20; } .pre { width: min(820px, 100%); max-height: 88vh; } .gs { gap: 7px; } .gs .tag { height: 28px; padding: 0 11px; } .gs .tag.on { background: var(--brand); color: var(--on-brand); }
  .pg { display: grid; grid-template-columns: repeat(auto-fill, minmax(132px, 1fr)); gap: 10px; min-height: 120px; max-height: 56vh; overflow: auto; align-content: start; } .pf { position: relative; background: var(--bg-2); border-radius: var(--r-s); border: 2px solid transparent; } .pf:hover { background: var(--card-2); } .pf.on { border-color: var(--brand); } .pf > button:first-child { width: 100%; padding: 8px; display: grid; gap: 2px; text-align: left; } img, .im { width: 100%; aspect-ratio: 4/3; object-fit: contain; } .rm { position: absolute; right: 4px; top: 4px; }
  .pg.big { grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); } .check small { margin-left: 8px; }
</style>
