<script lang="ts">
  import { rpc, type Card, type Game } from '../../backend'
  import { ALL_ITEMS } from '../../game/items'
  import { ago, app, attempt, bytes, confirmAsk, go, parts } from '../app.svelte'
  import GameCard from '../GameCard.svelte'
  import Icon from '../Icon.svelte'
  import Thumb from '../Thumb.svelte'
  const SUGGEST = ['showcase', 'city', 'house', 'castle', 'pixel art', 'hangout', 'parkour', 'maze', 'roleplay', 'modern', 'fantasy', 'sci-fi', 'nature', 'sandbox', 'contest']
  const sub = $derived(parts()[1])
  let mine = $state<Card[] | null>(null), g = $state<Game | null>(null), versions = $state<{ id: number; author: string; created: string; note: string; size: number }[]>([]), who = $state(''), role = $state('builder'), busy = $state(false), kit = $state('')
  const blank = () => ({ name: '', description: '', tags: [] as string[], visibility: 'public', build: 'invited', remixable: true, fixed: false, time: 12, weather: 'clear', gravity: 1, speed: 1, jump: 1, fly: true, locked: false, hotbar: [] as string[] })
  let f = $state(blank()), tag = $state('')
  $effect(() => { const s = sub; void (async () => {
    if (!s) { mine = (await attempt(() => rpc<Card[]>('bb_games', { p_only: 'mine', p_sort: 'updated', p_limit: 60 }))) ?? []; return }
    g = null; f = blank(); if (s === 'new') return
    const r = await attempt(() => rpc<Game>('bb_game', { p_game: s })); if (!r) return go('/create')
    if (r.role !== 'owner' && r.role !== 'coowner') return go('/game/' + s)
    g = r; const R = r.rules; f = { name: r.name, description: r.description, tags: [...r.tags], visibility: r.visibility, build: r.build, remixable: r.remixable, fixed: R.time != null, time: R.time ?? 12, weather: R.weather ?? 'clear', gravity: R.gravity ?? 1, speed: R.speed ?? 1, jump: R.jump ?? 1, fly: R.fly ?? true, locked: !!R.locked, hotbar: R.hotbar ?? [] }
    versions = (await attempt(() => rpc('bb_versions', { p_game: s }))) ?? []
  })() })
  const data = () => ({ name: f.name, description: f.description, tags: [...f.tags], visibility: f.visibility, build: f.build, remixable: f.remixable, rules: { time: f.fixed ? f.time : null, weather: f.weather, gravity: f.gravity, speed: f.speed, jump: f.jump, fly: f.fly, locked: f.locked, hotbar: [...f.hotbar] } })
  async function save(e: SubmitEvent) { e.preventDefault(); busy = true; const r = await attempt(() => (g ? rpc<Game>('bb_update_game', { p_game: g.id, p: data() }) : rpc<Game>('bb_create_game', { p: data() })), g ? 'Saved' : undefined); busy = false; if (r) { if (g) g = r; else go('/play/' + r.id) } }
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
        {#if g}<div class="row"><div class="tp"><Thumb game={g} /></div><div class="stack" style="gap:8px"><label class="btn small up">Upload a thumbnail<input type="file" accept="image/*" onchange={pic} /></label><p class="hint">Or use the Camera item in the game. Otherwise a picture is taken now and then.</p></div></div>{/if}
      </section>
      <section class="card pad stack"><h2>Access</h2>
        <label class="field">Who can play<select bind:value={f.visibility} disabled={!!g && g.role !== 'owner'}><option value="public">Everyone</option><option value="friends">Your friends</option><option value="private">Only people you add below</option></select></label>
        <label class="field">Who can build<select bind:value={f.build}><option value="invited">Only builders you choose</option><option value="friends">Your friends</option><option value="everyone">Everyone who can play</option></select></label>
        <label class="check"><input type="checkbox" bind:checked={f.remixable} disabled={!!g && g.role !== 'owner'} />Let others remix a copy, with credit to this game</label>
        <label class="check"><input type="checkbox" bind:checked={f.locked} />Lock building for everyone but owners</label>
      </section>
      <section class="card pad stack"><h2>World rules</h2>
        <label class="check"><input type="checkbox" bind:checked={f.fixed} />Freeze the time of day</label>
        {#if f.fixed}<label class="field">Hour: {Math.floor(f.time)}:{String(Math.round((f.time % 1) * 60)).padStart(2, '0')}<input type="range" min="0" max="23.750" step="0.250" bind:value={f.time} /></label>{/if}
        <label class="field">Weather<select bind:value={f.weather}><option value="clear">Clear</option><option value="rain">Rain</option><option value="snow">Snow</option></select></label>
        <div class="three">{#each [['speed', 'Walking speed', 0.5, 3], ['jump', 'Jump height', 0.5, 4], ['gravity', 'Gravity', 0.2, 2]] as [k, l, a, b]}<label class="field"><span>{l}: <span class="num">{(f as any)[k as string]}×</span></span><input type="range" min={a} max={b} step="0.100" bind:value={(f as any)[k as string]} /></label>{/each}</div>
        <label class="check"><input type="checkbox" bind:checked={f.fly} />Visitors can fly</label>
        <div class="field"><span>Starting hotbar <small>leave empty for the standard set</small></span><div class="row" style="gap:7px">{#each f.hotbar as id, i}<button type="button" class="tag on" onclick={() => f.hotbar.splice(i, 1)} aria-label="Remove {id}">{ALL_ITEMS.find((x) => x.id === id)?.name ?? id} ×</button>{/each}{#if f.hotbar.length < 9}<input class="ti" list="items" placeholder="Add an item" bind:value={kit} aria-label="Add an item to the hotbar" onchange={() => { const i = ALL_ITEMS.find((x) => x.name === kit); if (i) f.hotbar.push(i.id); kit = '' }} /><datalist id="items">{#each ALL_ITEMS as i}<option value={i.name}></option>{/each}</datalist>{/if}</div></div>
      </section>
      <button class="btn main" style="justify-self:start" disabled={busy}>{g ? 'Save changes' : 'Create and play'}</button>
    </form>
    {#if g}
      <section class="card pad stack"><h2>People</h2><form class="row" onsubmit={(e) => { e.preventDefault(); void member(who, role) }}><input class="ti" bind:value={who} placeholder="Username" aria-label="Username" required /><select bind:value={role} aria-label="Role" style="width:auto">{#each Object.entries(ROLES) as [k, l]}<option value={k}>{l}</option>{/each}</select><button class="btn">Add</button></form>
        <p class="hint">Co-owners can use every command and change settings. Builders can build. Guests can enter a private game.</p>
        {#each g.members as m}<div class="spread"><a href="#/u/{m.username}"><b>{m.username}</b></a><span class="row"><span class="tag">{ROLES[m.role]}</span><button class="btn small" onclick={() => member(m.username, null)}>{m.role === 'banned' ? 'Unban' : 'Remove'}</button></span></div>{/each}</section>
      <section class="card pad stack"><h2>Versions</h2><p class="hint">The last 10 saves are kept. If people are playing right now, use /rollback in the game instead so everyone sees it.</p>{#each versions as v, i}<div class="spread"><span><b>{v.note || (i ? 'Autosave' : 'Latest')}</b><br /><span class="dim">{ago(v.created)}{v.author ? ` by ${v.author}` : ''} · {bytes(v.size)}</span></span>{#if i}<button class="btn small" onclick={() => back(v)}>Go back to this</button>{/if}</div>{:else}<p class="dim">Nothing has been saved yet.</p>{/each}</section>
      {#if g.role === 'owner'}<button class="btn danger" style="justify-self:start" onclick={del}><Icon name="trash" size={17} />Delete game</button>{/if}
    {/if}
  </div>
{/if}
<style>.ti { width: 190px !important; } .tp { width: 230px; border-radius: 8px; overflow: hidden; } .up { justify-self: start; position: relative; } .up input { position: absolute; inset: 0; opacity: 0; cursor: pointer; } .three { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 16px; }</style>
