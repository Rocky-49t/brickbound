<script lang="ts">
  // Designs kept with the account: one's own, those of friends, and everyone's.
  import { rpc } from '../../backend'
  import { attempt, confirmAsk } from '../app.svelte'
  import Icon from '../Icon.svelte'
  import Item from './Item.svelte'
  interface Design { id: string; name: string; owner: string; mine: boolean; visibility: string; data: { d?: string } }
  let { kind, id, ok, pick, what }: { kind: string; id: string; ok: (d?: string) => boolean; pick: (d: string, name: string) => void; what: string } = $props()
  let scope = $state('mine'), saved = $state<Design[] | null>(null), name = $state(''), vis = $state('private'), busy = $state(false), lost = $state('')
  const load = (q: string, k: string) => rpc<Design[]>('bb_designs', { p_kind: k, p_scope: q }).then((r) => { if (q === scope && k === kind) saved = (r ?? []).filter((d) => ok(d.data?.d)) })
  $effect(() => { const q = scope, k = kind; saved = null; lost = ''; load(q, k).catch((e) => { saved = []; lost = (e as Error).message }) })
  const save = (e: SubmitEvent) => { e.preventDefault(); busy = true; void attempt(async () => { await rpc('bb_save_design', { p_kind: kind, p_name: name.trim(), p_vis: vis, p_data: { d: id } }); name = ''; if (scope === 'mine') await load('mine', kind); else scope = 'mine' }, 'Design saved').finally(() => (busy = false)) }
  const del = async (d: Design) => { if (await confirmAsk(`Delete ${d.name}?`, `${what} already made from it stay as they are.`, 'Delete design')) { await attempt(() => rpc('bb_delete_design', { p_id: d.id })); saved = saved!.filter((x) => x !== d) } }
</script>
<div class="seg">{#each [['mine', 'Mine'], ['friends', 'Friends'], ['public', 'Everyone']] as [k, l]}<button class:on={scope === k} aria-pressed={scope === k} onclick={() => (scope = k)}>{l}</button>{/each}</div>
<div class="list">{#if !saved}<p class="dim">Loading…</p>{:else if lost}<p class="bad">{lost}</p>{:else if !saved.length}<p class="dim">Nothing here yet.</p>{:else}{#each saved as d (d.id)}<div class="one"><button class="pick" onclick={() => pick(d.data.d!, d.name)}><Item id={d.data.d!} n={1} size={34} /><span><b>{d.name}</b><small>{d.mine ? { private: 'Only you', friends: 'Friends', public: 'Everyone' }[d.visibility] : d.owner}</small></span></button>{#if d.mine}<button class="btn small" aria-label="Delete {d.name}" onclick={() => del(d)}><Icon name="close" size={14} /></button>{/if}</div>{/each}{/if}</div>
<form class="save" onsubmit={save}><input bind:value={name} maxlength="40" placeholder="Name this design" required /><select bind:value={vis} aria-label="Who sees it"><option value="private">Only me</option><option value="friends">Friends</option><option value="public">Everyone</option></select><button class="btn small" disabled={busy || !name.trim()}>Save</button></form>
<style>
  .bad { color: var(--bad); margin: 0; } .dim { margin: 0; } .list { display: grid; gap: 5px; max-height: 176px; overflow-y: auto; align-content: start; } .one { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 6px; align-items: center; } .pick { display: flex; gap: 9px; align-items: center; text-align: left; padding: 4px 8px; background: var(--bg-2); border-radius: var(--r-s); } .pick span { display: grid; min-width: 0; } .pick small { color: var(--dim); } .save { display: grid; grid-template-columns: minmax(0, 1fr) 96px auto; gap: 6px; }
</style>
