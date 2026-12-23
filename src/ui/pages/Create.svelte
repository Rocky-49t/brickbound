<script lang="ts">
  import { rpc, type Card, type Game } from '../../backend'
  import type { WorldDef } from '../../engine/world'
  import { ago, app, attempt, bytes, confirmAsk, go, parts } from '../app.svelte'
  import GameCard from '../GameCard.svelte'
  import Icon from '../Icon.svelte'
  import Thumb from '../Thumb.svelte'
  import WorldRules, { blankRules, readRules, writeRules } from '../WorldRules.svelte'
  const SUGGEST = ['showcase', 'city', 'house', 'castle', 'pixel art', 'hangout', 'parkour', 'maze', 'roleplay', 'modern', 'fantasy', 'sci-fi', 'nature', 'sandbox', 'contest']
  const sub = $derived(parts()[1])
  let mine = $state<Card[] | null>(null), g = $state<Game | null>(null), versions = $state<{ id: number; author: string; created: string; note: string; size: number }[]>([]), who = $state(''), role = $state('builder'), busy = $state(false), changing = $state('')
  const blank = () => ({ name: '', description: '', tags: [] as string[], visibility: 'public', build: 'invited', remixable: true })
  const newGen = () => ({ v: 2, lakes: 1, built: 1, temp: 0, humid: 0, biomeSize: 1, mountains: 1, hills: 1, drama: 1, sea: 0, rivers: 1, caves: 1, ores: 1, trees: 1, rarity: 1, biomes: {} as Record<string, number>, structures: {} as Record<string, boolean> })
  let kind = $state<'standard' | 'flat' | 'half'>('standard'), seed = $state(''), size = $state(0), gen = $state(newGen()), R = $state(blankRules()), half = $derived(g ? (g.rules.world?.scale ?? 2) === 2 : kind === 'half')
  let f = $state(blank()), tag = $state('')
  $effect(() => { const s = sub; void (async () => {
    if (!s) { mine = (await attempt(() => rpc<Card[]>('bb_games', { p_only: 'mine', p_sort: 'updated', p_limit: 60 }))) ?? []; return }
    g = null; f = blank(); R = blankRules(); if (s === 'new') { kind = 'standard'; size = 0; gen = newGen(); seed = String(Math.floor(Math.random() * 2 ** 31)); return }
    const r = await attempt(() => rpc<Game>('bb_game', { p_game: s })); if (!r) return go('/create')
    if (r.role !== 'owner' && r.role !== 'coowner') return go('/game/' + s)
    g = r; R = readRules(r.rules); f = { name: r.name, description: r.description, tags: [...r.tags], visibility: r.visibility, build: r.build, remixable: r.remixable }
    versions = (await attempt(() => rpc('bb_versions', { p_game: s }))) ?? []
  })() })
  const world = async (): Promise<WorldDef> => { if (kind !== 'standard') return { type: 'flat', scale: kind === 'half' ? 2 : 1, size, seed: 0 }; const { seedOf } = await import('../WorldShape.svelte'); return { type: 'standard', scale: 1, size, seed: seedOf(seed), gen: $state.snapshot(gen) } }
  const data = async () => ({ name: f.name, description: f.description, tags: [...f.tags], visibility: f.visibility, build: f.build, remixable: f.remixable, rules: { ...writeRules($state.snapshot(R) as typeof R), ...(g ? {} : { world: await world() }) } })
  // A survival world where nobody else may break a block is no fun, so that is the starting point.
  let asked = false
  $effect(() => { const m = R.mode; if (!g && !asked) f.build = m === 'survival' ? 'everyone' : 'invited' })
  async function convertTo(how: 'shrink' | 'keep') { changing = how; await attempt(async () => { const [{ convert }, { b64, unb64 }] = await Promise.all([import('../../game/convert'), import('../../net/codec')]), d = await rpc<string | null>('bb_load_world', { p_game: g!.id }); await new Promise((r) => setTimeout(r, 30)); const c = convert(d ? unb64(d) : null, g!.rules, how), n = await rpc<Game>('bb_copy_world', { p_game: g!.id, p_name: (g!.name.slice(0, 38) + (how === 'shrink' ? ' (full size)' : ' (giant)')), p_world: c.rules, p_data: b64(c.data) }); go('/create/' + n.id) }, 'Your converted copy is ready'); changing = '' }
  async function save(e: SubmitEvent) { e.preventDefault(); busy = true; const p = await data(), r = await attempt(() => (g ? rpc<Game>('bb_update_game', { p_game: g.id, p }) : rpc<Game>('bb_create_game', { p })), g ? 'Saved' : undefined); busy = false; if (r) { if (g) g = r; else go('/play/' + r.id) } }
  const addTag = (t: string) => { t = t.trim().toLowerCase(); if (t && !f.tags.includes(t) && f.tags.length < 5) f.tags.push(t); tag = '' }
  const member = (u: string, r: string | null) => attempt(async () => { g = await rpc<Game>('bb_set_member', { p_game: g!.id, p_user: u, p_role: r }); who = '' })
  const back = async (v: { id: number; created: string }) => { if (await confirmAsk('Go back to this version?', `The world returns to how it was ${ago(v.created)}. The current version is kept in this list.`, 'Go back', false)) { await attempt(() => rpc('bb_restore', { p_game: g!.id, p_version: v.id }), 'The world was rolled back'); versions = await rpc('bb_versions', { p_game: g!.id }) } }
  const del = async () => { if (await confirmAsk(`Delete ${g!.name}?`, 'The world, its versions and its reviews are deleted for good.', 'Delete game')) { await attempt(() => rpc('bb_delete_game', { p_game: g!.id }), 'Game deleted'); go('/create') } }
  async function pic(e: Event) { const file = (e.currentTarget as HTMLInputElement).files?.[0]; if (!file) return; await attempt(async () => { const b = await createImageBitmap(file), c = document.createElement('canvas'); c.width = 640; c.height = 360; const k = Math.max(640 / b.width, 360 / b.height); c.getContext('2d')!.drawImage(b, (640 - b.width * k) / 2, (360 - b.height * k) / 2, b.width * k, b.height * k); await rpc('bb_set_thumb', { p_game: g!.id, p_data: c.toDataURL('image/jpeg', 0.85) }); g = await rpc<Game>('bb_game', { p_game: g!.id }) }, 'Thumbnail updated') }
  const ROLES: Record<string, string> = { coowner: 'Co-owner', builder: 'Builder', guest: 'Guest', banned: 'Banned' }
</script>
{#if !sub}
  <div class="stack" style="gap:18px"><div class="spread"><h1>Your games</h1><a class="btn main" href="#/create/new"><Icon name="create" size={18} />New game</a></div>
    {#if mine?.length}<div class="grid">{#each mine as x (x.id)}<div class="stack" style="gap:10px"><GameCard game={x} />{#if x.role === 'owner' || x.role === 'coowner'}<a class="btn small" href="#/create/{x.id}">Manage</a>{/if}</div>{/each}</div>{:else if mine}<div class="card empty"><h2>You have not made a game yet</h2><p>Give it a name and you will be standing in it a few seconds later.</p><a class="btn main" href="#/create/new">Create a game</a></div>{/if}</div>
{:else if sub === 'new' || g}
  <div class="stack" style="gap:20px;max-width:820px">
    <div class="spread"><h1 class="grow cut">{g ? g.name : 'New game'}</h1>{#if g}<a class="btn main" href="#/play/{g.id}"><Icon name="play" size={15} />Play</a>{/if}</div>
    <form class="stack" style="gap:20px" onsubmit={save}>
      <section class="card pad stack"><h2>Basics</h2>
        <label class="field">Name<input bind:value={f.name} minlength="3" maxlength="50" required placeholder="Harbor Town" /></label>
        <label class="field">Description<textarea bind:value={f.description} maxlength="2000" placeholder="What is this place, and what should people do here?"></textarea></label>
        <div class="field"><span>Tags <small>up to 5</small></span><div class="row" style="gap:7px">{#each f.tags as t}<button type="button" class="tag on" onclick={() => (f.tags = f.tags.filter((x) => x !== t))} aria-label="Remove tag {t}">{t} ×</button>{/each}{#if f.tags.length < 5}<input class="ti" bind:value={tag} maxlength="20" placeholder="Add a tag" aria-label="Add a tag" onkeydown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTag(tag) } }} />{/if}</div><div class="row" style="gap:6px">{#each SUGGEST.filter((t) => !f.tags.includes(t)) as t}<button type="button" class="tag" disabled={f.tags.length >= 5} onclick={() => addTag(t)}>{t}</button>{/each}</div></div>
        {#if g}<div class="row"><div class="tp"><Thumb game={g} /></div><div class="stack" style="gap:8px"><label class="btn small up">Upload a thumbnail<input type="file" accept="image/*" onchange={pic} /></label><p class="hint">You can also use the view in front of you from the menu inside the game. The picture only changes when you change it.</p></div></div>{/if}
      </section>
      {#if !g}<section class="card pad stack"><h2>Land</h2>
        <div class="kinds" role="radiogroup" aria-label="Land">{#each [['standard', 'Standard', 'Mountains, rivers, caves, villages and 44 biomes to explore'], ['flat', 'Superflat', 'An open field of grass, ready for building'], ['half', 'Half-size blocks', 'Flat land with blocks half a meter wide, for creative building']] as [k, l, d]}<button type="button" role="radio" aria-checked={kind === k} class="kind {k}" class:on={kind === k} onclick={() => { kind = k as 'flat'; if (k === 'half') R.mode = 'creative' }}><span class="art"></span><b>{l}{#if k === 'half'}<span class="tag">Experimental</span>{/if}</b><small>{d}</small></button>{/each}</div>
        {#if kind === 'standard'}{#await import('../WorldShape.svelte') then m}<m.default {gen} bind:seed bind:size />{/await}
        {:else}<div class="field">Size<div class="row"><div class="seg"><button type="button" class:on={!size} onclick={() => (size = 0)}>Endless</button><button type="button" class:on={!!size} onclick={() => (size ||= 1024)}>Limited</button></div>{#if size}<input class="grow" type="range" min="256" max="8192" step="256" bind:value={size} aria-label="World size" /><span class="num soft">{size} blocks</span>{/if}</div></div>{/if}
      </section>{/if}
      <section class="card pad stack"><h2>Access</h2>
        <label class="field">Who can play<select bind:value={f.visibility} disabled={!!g && g.role !== 'owner'}><option value="public">Everyone</option><option value="friends">Your friends</option><option value="private">Only people you add below</option></select></label>
        <label class="field">Who can build and break blocks<select bind:value={f.build} onchange={() => (asked = true)}><option value="invited">Only builders you choose</option><option value="friends">Your friends</option><option value="everyone">Everyone who can play</option></select></label>
        <label class="check"><input type="checkbox" bind:checked={f.remixable} disabled={!!g && g.role !== 'owner'} />Let others remix a copy, with credit to this game</label>
      </section>
      <WorldRules bind:f={R} {half} wild={g ? g.rules.world?.type === 'standard' : kind === 'standard'} />
      <button class="btn main" style="justify-self:start" disabled={busy}>{g ? 'Save changes' : 'Create and play'}</button>
    </form>
    {#if g}
      <section class="card pad stack"><h2>People</h2><form class="row" onsubmit={(e) => { e.preventDefault(); void member(who, role) }}><input class="ti" bind:value={who} placeholder="Username" aria-label="Username" required /><select bind:value={role} aria-label="Role" style="width:auto">{#each Object.entries(ROLES) as [k, l]}<option value={k}>{l}</option>{/each}</select><button class="btn">Add</button></form>
        <p class="hint">Co-owners can use every command and change settings. Builders can build. Guests can enter a private game.</p>
        {#each g.members as m}<div class="spread"><a href="#/u/{m.username}"><b>{m.username}</b></a><span class="row"><span class="tag">{ROLES[m.role]}</span><button class="btn small" onclick={() => member(m.username, null)}>{m.role === 'banned' ? 'Unban' : 'Remove'}</button></span></div>{/each}</section>
      <section class="card pad stack"><h2>Versions</h2><p class="hint">The last 10 saves are kept. If people are playing right now, use /rollback in the game instead so everyone sees it.</p>{#each versions as v, i}<div class="spread"><span><b>{v.note || (i ? 'Autosave' : 'Latest')}</b><br /><span class="dim">{ago(v.created)}{v.author ? ` by ${v.author}` : ''} · {bytes(v.size)}</span></span>{#if i}<button class="btn small" onclick={() => back(v)}>Go back to this</button>{/if}</div>{:else}<p class="dim">Nothing has been saved yet.</p>{/each}</section>
      {#if g.role === 'owner' && half}<section class="card pad stack"><h2>Move to full-size blocks</h2><p class="soft">This world uses the experimental half-size blocks. You can make a copy with standard one-meter blocks, which also opens up survival, creatures and every new item. This game stays exactly as it is.</p><div class="conv">{#each [['shrink', 'Same size as now', 'Every 2×2×2 group becomes one block. Half-size steps and walls turn into stairs and slabs. Very small details are lost.'], ['keep', 'Keep every block', 'Nothing is lost, but everything stands twice as big next to you.']] as [k, l, d]}<div class="stack" style="gap:8px"><b>{l}</b><span class="soft">{d}</span><button class="btn" style="justify-self:start" disabled={!!changing} onclick={() => convertTo(k as 'keep')}>{changing === k ? 'Working…' : 'Make this copy'}</button></div>{/each}</div></section>{/if}
      {#if g.role === 'owner'}<button class="btn danger" style="justify-self:start" onclick={del}><Icon name="trash" size={17} />Delete game</button>{/if}
    {/if}
  </div>
{/if}
<style>.ti { width: 190px !important; } .tp { width: 230px; border-radius: 8px; overflow: hidden; } .up { justify-self: start; position: relative; } .up input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }  .kinds { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 12px; } .kind { text-align: left; display: grid; gap: 5px; align-content: start; padding: 10px 10px 12px; border-radius: var(--r-s); background: var(--bg-2); border: 3px solid transparent; } .kind:hover { background: var(--card-2); } .kind.on { border-color: var(--brand); } .kind b { display: flex; align-items: center; gap: 8px; } .kind small { color: var(--soft); font-size: 0.87rem; line-height: 1.4; } .kind .tag { height: 20px; font-size: 0.72rem; }
  .art { height: 84px; border-radius: 6px; image-rendering: pixelated; background: linear-gradient(#7db9ee, #cfe6f7 70%); position: relative; overflow: hidden; } .art::after { content: ''; position: absolute; inset: 0; } .standard .art::after { background: linear-gradient(#e9eef4 0 0) 58% 14px / 12px 10px, linear-gradient(#8a8f98 0 0) 58% 24px / 36px 12px, linear-gradient(#7c8189 0 0) 58% 36px / 60px 12px, linear-gradient(#3f8a3a 0 0) 12% 32px / 24px 14px, linear-gradient(#6a4a2c 0 0) 13.500% 46px / 6px 12px, linear-gradient(#5b9c45 0 0) 0 100% / 62% 28px, linear-gradient(#3d86d6 0 0) 100% 100% / 40% 20px; background-repeat: no-repeat; } .flat .art::after { background: linear-gradient(#6aa84a 0 12px, #8a5f3c 12px) 0 100% / 100% 32px no-repeat; } .half .art::after { background: repeating-linear-gradient(90deg, rgba(0, 0, 0, 0.16) 0 1px, transparent 1px 8px) 0 100% / 100% 32px no-repeat, linear-gradient(#6aa84a 0 6px, #8a5f3c 6px) 0 100% / 100% 32px no-repeat, linear-gradient(#ee6c3f 0 0) 50% 28px / 24px 24px no-repeat; } .conv { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 22px; }</style>
