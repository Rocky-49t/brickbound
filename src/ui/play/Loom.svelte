<script lang="ts" module>
  import { blankFlag, type Flag } from '../../content/flags'
  // The cloth stays on the loom while you walk away from it.
  let kept: Flag = { size: 1, ...blankFlag() }, mixes: string[] = []
</script>
<script lang="ts">
  import { rpc } from '../../backend'
  import { CELLS, COLORS, dip, flagCost, flagId, flagPixels, height, inkAt, inkHex, MIXED, mixed, packDesign, PATTERNS, readDesign, readFlag, SIZES, SYMBOLS, width, type Ink, type Picture } from '../../content/flags'
  import { sound } from '../../game/audio'
  import type { Game } from '../../game/game'
  import { hud, toast } from '../../game/hud.svelte'
  import { isFlag, itemInfo } from '../../game/items'
  import { attempt, confirmAsk } from '../app.svelte'
  import ColorPicker from '../ColorPicker.svelte'
  import Icon from '../Icon.svelte'
  import Item from './Item.svelte'
  interface Design { id: string; name: string; owner: string; mine: boolean; visibility: string; data: { d?: string } }
  type Tool = 'pen' | 'line' | 'flood' | 'stamp' | 'pick'
  let { game }: { game: Game } = $props()
  let f = $state.raw<Flag>(kept), color = $state<Ink>(9), recent = $state.raw(mixes), tool = $state<Tool>('pen'), brush = $state(1), mirror = $state(0), mark = $state(0), tab = $state<'patterns' | 'symbols' | 'saved' | 'mix'>('patterns')
  let past = $state.raw<Flag[]>([]), next = $state.raw<Flag[]>([]), hover = $state<[number, number] | null>(null), from: [number, number] | null = null, last: [number, number] | null = null, drawing = false
  let scope = $state('mine'), saved = $state<Design[] | null>(null), name = $state(''), vis = $state('private'), busy = $state(false), lost = $state(''), cv = $state<HTMLCanvasElement>()
  // Taken apart, so that painting does not redraw everything that only depends on the shape.
  const tall = $derived(f.tall), w = $derived(tall ? 20 : 30), h = $derived(tall ? 30 : 20), cost = $derived(flagCost(f)), free = $derived(hud.mode === 'creative')
  const have = $derived.by(() => { void hud.slots; return (id: string) => (id === '#wool' ? game.wools() : game.inv.count(id)) })
  const can = $derived(free || cost.every(([i, n]) => have(i) >= n)), held = $derived.by(() => { void hud.slots; const s = game.inv.held; return s && isFlag(s.id) ? s.id : '' })
  const onCloth = $derived((f.own ?? []).filter((_, i) => f.px.includes(16 + i)).map((c) => '#' + c.toString(16).padStart(6, '0')))
  const metres = (i: number, tall: boolean) => { const a = SIZES[i].w, b = Math.round((a / 1.5) * 10) / 10; return tall ? `${b} × ${a} m` : `${a} × ${b} m` }

  const set = (n: Flag, keep = true) => { if (keep) { past = [...past.slice(-60), f]; next = [] } f = kept = n }
  const undo = () => { const p = past.at(-1); if (p) { next = [...next, f]; past = past.slice(0, -1); f = kept = p } }
  const redo = () => { const n = next.at(-1); if (n) { past = [...past, f]; next = next.slice(0, -1); f = kept = n } }
  /** Remembers a mixed colour that was painted with. */
  const keepMix = () => { if (color < 16) return; const c = inkHex(color); if (recent[0] !== c) recent = mixes = [c, ...recent.filter((x) => x !== c)].slice(0, 16) }
  /** A copy of the cloth to paint on, and the chosen colour's number in it. */
  const wet = () => { const q = dip(f, color); if (!q) toast(`A flag can have ${MIXED} mixed colors at most. Paint over some first.`); else keepMix(); return q }
  /** Paints cells, and their mirror images. */
  const paint = (px: Uint8Array, cells: [number, number][], n: number) => {
    for (const [x, y] of cells) for (const X of mirror & 1 ? [x, w - 1 - x] : [x]) for (const Y of mirror & 2 ? [y, h - 1 - y] : [y]) if (X >= 0 && Y >= 0 && X < w && Y < h) px[Y * w + X] = n
  }
  const dab = (x: number, y: number) => { const o: [number, number][] = [], a = (brush - 1) >> 1; for (let i = 0; i < brush; i++) for (let j = 0; j < brush; j++) o.push([x - a + i, y - a + j]); return o }
  const stroke = (a: [number, number], b: [number, number]) => { const n = Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), 1), o: [number, number][] = []; for (let i = 0; i <= n; i++) o.push(...dab(Math.round(a[0] + ((b[0] - a[0]) * i) / n), Math.round(a[1] + ((b[1] - a[1]) * i) / n))); return o }
  const stampAt = (x: number, y: number) => { const r = SYMBOLS[mark].rows, o: [number, number][] = [], X = x - (r[0].length >> 1), Y = y - (r.length >> 1); r.forEach((l, j) => [...l].forEach((q, i) => { if (q === '#') o.push([X + i, Y + j]) })); return o }
  const flood = (x: number, y: number) => {
    const q = wet(); if (!q) return
    const px = q.f.px, was = px[y * w + x], list = [y * w + x]
    if (was === q.n) return
    px[list[0]] = q.n
    for (let i = 0; i < list.length; i++) { const c = list[i], cx = c % w; for (const n of [cx ? c - 1 : -1, cx < w - 1 ? c + 1 : -1, c - w, c + w]) if (n >= 0 && n < CELLS && px[n] === was) { px[n] = q.n; list.push(n) } }
    set(q.f)
  }
  const at = (e: PointerEvent): [number, number] => { const r = cv!.getBoundingClientRect(); return [Math.max(0, Math.min(w - 1, Math.floor(((e.clientX - r.left) / r.width) * w))), Math.max(0, Math.min(h - 1, Math.floor(((e.clientY - r.top) / r.height) * h)))] }
  const down = (e: PointerEvent) => {
    e.preventDefault(); const p = at(e)
    if (e.button === 2 || (!e.button && (tool === 'pick' || e.altKey))) { color = inkAt(f, p[1] * w + p[0]); keepMix(); sound.ui('click'); return }
    if (e.button) return
    try { cv!.setPointerCapture(e.pointerId) } catch { /* a test pointer */ }
    if (tool === 'flood') return flood(...p)
    const q = wet(); if (!q) return
    if (tool === 'stamp') { paint(q.f.px, stampAt(...p), q.n); return set(q.f) }
    drawing = true; from = last = p
    if (tool === 'pen') { paint(q.f.px, dab(...p), q.n); set(q.f) }
  }
  const move = (e: PointerEvent) => { const p = at(e); if (hover?.[0] !== p[0] || hover?.[1] !== p[1]) hover = p; if (!drawing || !last) return; if (tool === 'pen') { const o = (e.getCoalescedEvents?.() ?? []).map(at), q = wet(); if (q) { for (const c of o.length ? o : [p]) { paint(q.f.px, stroke(last, c), q.n); last = c } set(q.f, false) } } last = p }
  const up = () => { if (drawing && tool === 'line' && from && last) { const q = wet(); if (q) { paint(q.f.px, stroke(from, last), q.n); set(q.f) } } drawing = false; from = null }
  const lay = (i: number) => { const q = wet(); if (!q) return; for (let c = 0; c < CELLS; c++) if (PATTERNS[i].f(c % w, (c / w) | 0, w, h)) q.f.px[c] = q.n; set(q.f); sound.ui('click') }
  /** Turning the cloth between wide and tall keeps the picture upright by stretching it. */
  const shape = (tall: boolean) => { if (tall === f.tall) return; const W = height(f), H = width(f), px = new Uint8Array(CELLS); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) px[y * W + x] = f.px[Math.floor(((y + 0.5) / H) * h) * w + Math.floor(((x + 0.5) / W) * w)]; set({ ...f, tall, px }) }
  const fillAll = () => { const q = dip({ ...f, own: [] }, color)!; q.f.px.fill(q.n); keepMix(); set(q.f) }

  const url = (d: Picture) => { const c = document.createElement('canvas'); c.width = width(d); c.height = height(d); c.getContext('2d')!.putImageData(new ImageData(flagPixels(d), c.width, c.height), 0, 0); return c.toDataURL() }
  const patShot = $derived(PATTERNS.map((p) => { const q = dip({ tall, px: new Uint8Array(CELLS).fill(color === 0 ? 2 : 0) } as Picture, color)!; for (let c = 0; c < CELLS; c++) if (p.f(c % w, (c / w) | 0, w, h)) q.f.px[c] = q.n; return url(q.f) }))
  const symShot = SYMBOLS.map((s) => { const c = document.createElement('canvas'); c.width = c.height = 12; const g = c.getContext('2d')!; s.rows.forEach((l, y) => [...l].forEach((q, x) => { if (q === '#') { g.fillStyle = '#fff'; g.fillRect(x + ((12 - l.length) >> 1), y + ((12 - s.rows.length) >> 1), 1, 1) } })); return c.toDataURL() })
  $effect(() => {
    const c = cv, g = c?.getContext('2d')
    if (!c || !g) return
    const p = hover, { f: q, n } = dip(f, color) ?? { f: { ...f, px: f.px.slice() }, n: 0 }
    if (p && tool === 'stamp') paint(q.px, stampAt(...p), n); else if (p && tool === 'line' && from && last) paint(q.px, stroke(from, last), n); else if (p && tool !== 'flood' && tool !== 'pick') paint(q.px, dab(...p), n)
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h }
    g.putImageData(new ImageData(flagPixels(q), w, h), 0, 0)
  })
  $effect(() => { const s = scope; if (tab !== 'saved') return; saved = null; lost = ''; rpc<Design[]>('bb_designs', { p_kind: 'flag', p_scope: s }).then((r) => { if (s === scope) saved = r ?? [] }).catch((e) => { saved = []; lost = (e as Error).message }) })
  const load = (d: Design) => { const r = readDesign(d.data?.d ?? ''); if (r) set({ size: f.size, own: undefined, ...r }) }
  const save = (e: SubmitEvent) => { e.preventDefault(); busy = true; void attempt(async () => { await rpc('bb_save_design', { p_kind: 'flag', p_name: name.trim(), p_vis: vis, p_data: { d: packDesign(f) } }); name = ''; if (scope === 'mine') saved = await rpc<Design[]>('bb_designs', { p_kind: 'flag', p_scope: 'mine' }); else scope = 'mine' }, 'Design saved').finally(() => (busy = false)) }
  const del = async (d: Design) => { if (await confirmAsk(`Delete ${d.name}?`, 'Flags already made from it keep their picture.', 'Delete design')) { await attempt(() => rpc('bb_delete_design', { p_id: d.id })); saved = saved!.filter((x) => x !== d) } }
  const KEYS: Record<string, Tool> = { b: 'pen', l: 'line', f: 'flood', i: 'pick' }
  const key = (e: KeyboardEvent) => { if ((e.target as HTMLElement).tagName === 'INPUT') return; if (!(e.ctrlKey || e.metaKey)) { if (KEYS[e.key]) tool = KEYS[e.key]; return } if (e.key === 'z') { e.preventDefault(); undo() } else if (e.key === 'y') { e.preventDefault(); redo() } }
</script>
<svelte:window onkeydown={key} />
<div class="veil v" role="presentation" onpointerdown={(e) => { if (e.target === e.currentTarget) game.resume() }}>
  <div class="card win" role="dialog" aria-label="Loom">
    <header class="spread"><h2>Loom</h2><span class="row">{#if held}<button class="btn small" onclick={() => { const q = readFlag(held); if (q) set({ ...q, px: q.px.slice() }) }}>Copy the flag in hand</button>{/if}<button class="btn small" onclick={fillAll}>Fill all</button><button class="btn small" aria-label="Close" onclick={() => game.resume()}><Icon name="close" size={16} /></button></span></header>
    <div class="body">
      <div class="left">
        <div class="stage" class:tall={f.tall}><canvas bind:this={cv} class:tall={f.tall} style="--w:{w};--h:{h}" onpointerdown={down} onpointermove={move} onpointerup={up} onpointerleave={() => (hover = null)} oncontextmenu={(e) => e.preventDefault()} aria-label="The cloth. Draw here, right-click picks up a color"></canvas></div>
        <div class="colors" role="group" aria-label="Color">{#each COLORS as c, i}<button class:on={color === i} aria-pressed={color === i} style="background:{c.hex}" aria-label={c.name} data-tip={c.name} onclick={() => (color = i)}></button>{/each}</div>
        <div class="row mixrow"><button class="btn small mixb" class:on={tab === 'mix'} aria-pressed={tab === 'mix'} onclick={() => { tab = tab === 'mix' ? 'patterns' : 'mix'; if (tool === 'stamp') tool = 'pen' }}><i style="background:{inkHex(color)}"></i>Mix a color</button>
          {#each [...new Set([...onCloth, ...recent])].slice(0, 14) as c}<button class="own" class:on={inkHex(color) === c} style="background:{c}" aria-label="Mixed color {c}" data-tip={onCloth.includes(c) ? c + ', on this cloth' : c} onclick={() => (color = mixed(c))}></button>{:else}<span class="dim note">Any color you like, up to {MIXED} on a flag.</span>{/each}</div>
        <div class="row tools">
          <div class="seg">{#each [['pen', 'edit', 'Pencil'], ['line', 'line', 'Straight line'], ['flood', 'flood', 'Fill an area'], ['pick', 'dropper', 'Pick up a color from the cloth (or right-click)'], ['stamp', 'stamp', 'Stamp a symbol']] as [k, i, l]}<button class:on={tool === k} aria-pressed={tool === k} aria-label={l} data-tip={l} onclick={() => { tool = k as Tool; if (k === 'stamp') tab = 'symbols' }}><Icon name={i} size={17} /></button>{/each}</div>
          <div class="seg" role="group" aria-label="Brush size">{#each [1, 2, 3, 4] as n}<button class:on={brush === n} aria-pressed={brush === n} data-tip="{n} wide" onclick={() => (brush = n)}><i class="dot" style="width:{n * 4}px;height:{n * 4}px"></i></button>{/each}</div>
          <div class="seg" role="group" aria-label="Mirror">{#each [[1, 'Mirror left and right'], [2, 'Mirror top and bottom']] as [b, l]}<button class:on={mirror & (b as number)} aria-pressed={!!(mirror & (b as number))} aria-label={l as string} data-tip={l as string} onclick={() => (mirror ^= b as number)}><span class:turn={b === 2} style="display:grid"><Icon name="mirror" size={17} /></span></button>{/each}</div>
          <span class="row" style="gap:5px"><button class="btn small" aria-label="Undo" data-tip="Undo (Ctrl+Z)" disabled={!past.length} onclick={undo}><Icon name="undo" size={16} /></button><button class="btn small" aria-label="Redo" data-tip="Redo (Ctrl+Y)" disabled={!next.length} onclick={redo}><Icon name="redo" size={16} /></button></span>
        </div>
      </div>
      <div class="side">
        <div class="seg tabs">{#each [['patterns', 'Patterns'], ['symbols', 'Symbols'], ['mix', 'Mixer'], ['saved', 'Saved']] as [k, l]}<button class:on={tab === k} aria-pressed={tab === k} onclick={() => { tab = k as 'patterns'; if (k === 'symbols') tool = 'stamp'; else if (tool === 'stamp') tool = 'pen' }}>{l}</button>{/each}</div>
        {#if tab === 'mix'}<p class="dim note">Mix any color. The dropper, or a right-click on the cloth, picks one up again.</p><ColorPicker value={inkHex(color)} change={(c) => (color = mixed(c))} label="Mix a color" />
        {:else if tab === 'patterns'}<p class="dim note">A click lays the pattern over your cloth in the chosen color. Mix as many as you like.</p>
          <div class="grid" class:tall={f.tall}>{#each PATTERNS as p, i}<button aria-label={p.name} data-tip={p.name} onclick={() => lay(i)}><img src={patShot[i]} alt="" /></button>{/each}</div>
        {:else if tab === 'symbols'}<p class="dim note">Pick one, then click on the cloth to stamp it.</p>
          <div class="grid sy">{#each SYMBOLS as s, i}<button class:on={mark === i && tool === 'stamp'} aria-label={s.name} data-tip={s.name} onclick={() => { mark = i; tool = 'stamp' }}><img src={symShot[i]} alt="" /></button>{/each}</div>
        {:else}<div class="seg">{#each [['mine', 'Mine'], ['friends', 'Friends'], ['public', 'Everyone']] as [k, l]}<button class:on={scope === k} onclick={() => (scope = k)}>{l}</button>{/each}</div>
          <div class="grid big">{#each saved ?? [] as d (d.id)}{@const r = readDesign(d.data?.d ?? '')}{#if r}<div class="ds"><button onclick={() => load(d)} aria-label="Load {d.name}"><img src={url(r)} alt="" /><b class="cut">{d.name}</b><small class="dim cut">{d.mine ? { private: 'Only you', friends: 'Friends', public: 'Everyone' }[d.visibility] : 'by ' + d.owner}</small></button>{#if d.mine}<button class="btn quiet small rm" aria-label="Delete {d.name}" onclick={() => del(d)}><Icon name="trash" size={14} /></button>{/if}</div>{/if}{:else}<p class="dim note all">{!saved ? 'Loading…' : lost || (scope === 'mine' ? 'Designs you save show up here in every game.' : 'Nothing here yet.')}</p>{/each}</div>
          <form class="row" onsubmit={save}><input bind:value={name} required maxlength="40" placeholder="Name this design" aria-label="Design name" /><select bind:value={vis} aria-label="Who can use it"><option value="private">Only me</option><option value="friends">Friends</option><option value="public">Everyone</option></select><button class="btn main" disabled={busy}>Save</button></form>{/if}
      </div>
    </div>
    <footer>
      <div class="opts"><div class="seg" role="group" aria-label="Size">{#each SIZES as s, i}<button class:on={f.size === i} aria-pressed={f.size === i} data-tip={metres(i, f.tall)} onclick={() => set({ ...f, size: i as 0 })}>{s.name}</button>{/each}</div>
        <div class="seg" role="group" aria-label="Shape">{#each [[false, 'Wide'], [true, 'Tall']] as [t, l]}<button class:on={f.tall === t} aria-pressed={f.tall === t} onclick={() => shape(t as boolean)}>{l}</button>{/each}</div></div>
      <div class="cost">{#if free}<span class="dim">Free in creative mode</span>{:else}{#each cost as [i, n]}<span class="c" class:bad={have(i) < n} data-tip={i === '#wool' ? 'Wool, or wool blocks' : itemInfo(i)?.name}><Item id={i === '#wool' ? 'wool' : i} size={30} /><b class="num">{Math.min(have(i), 999)}/{n}</b></span>{/each}{/if}</div>
      <button class="btn main" disabled={!can} onclick={(e) => game.weave(f, free && e.shiftKey ? 16 : 1)}>Weave {f.tall ? 'banner' : 'flag'}</button>
    </footer>
  </div>
</div>
<style>
  .v { position: absolute; z-index: 20; } .win { width: min(900px, 97vw); max-height: 94%; padding: 14px 16px; display: grid; gap: 11px; grid-template-rows: auto minmax(0, 1fr) auto; } header h2 { font-size: 1.2rem; }
  .body { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); gap: 16px; min-height: 0; } .left { display: grid; gap: 10px; align-content: start; }
  .stage { aspect-ratio: 3 / 2; display: grid; place-items: center; background: var(--bg-2); border-radius: var(--r-s); padding: 8px; } canvas { display: block; width: 100%; aspect-ratio: 3 / 2; image-rendering: pixelated; cursor: crosshair; touch-action: none; } canvas.tall { width: auto; height: 100%; aspect-ratio: 2 / 3; } .stage.tall { height: 0; min-height: 100%; min-height: min(440px, 52vh); aspect-ratio: auto; }
  .mixrow { gap: 5px; min-height: 32px; } .mixb i { width: 18px; height: 18px; border-radius: 4px; box-shadow: inset 0 0 0 1px rgba(128, 128, 128, 0.6); } .own { width: 24px; height: 24px; border-radius: 4px; box-shadow: inset 0 0 0 1px rgba(128, 128, 128, 0.5); } .own.on { outline: 3px solid var(--brand-2); }
  .colors { display: grid; grid-template-columns: repeat(16, 1fr); gap: 3px; } .colors button { aspect-ratio: 1; border-radius: 4px; box-shadow: inset 0 0 0 1px rgba(128, 128, 128, 0.5); } .colors .on { outline: 3px solid var(--brand-2); outline-offset: 0; z-index: 1; } .tools { gap: 7px; flex-wrap: wrap; } .tools .seg button { padding: 5px 9px; } .tools .btn { padding: 0 9px; } .seg button { display: grid; place-items: center; } .dot { display: block; background: currentColor; } .turn { transform: rotate(90deg); }
  .side { display: grid; gap: 9px; grid-template-rows: auto; align-content: start; min-height: 0; grid-auto-rows: auto; } .tabs { justify-self: start; } .note { font-size: 0.86rem; } .all { grid-column: 1 / -1; }
  .grid { display: grid; grid-template-columns: repeat(6, 1fr); gap: 6px; max-height: min(360px, 44vh); overflow-y: auto; align-content: start; padding: 3px; } .grid.tall { grid-template-columns: repeat(8, 1fr); } .grid.big { grid-template-columns: repeat(3, 1fr); min-height: 120px; max-height: min(290px, 34vh); } .grid img { width: 100%; display: block; image-rendering: pixelated; border-radius: 2px; } .grid > button { border-radius: 4px; padding: 3px; background: var(--bg-2); } .grid > button:hover { background: var(--card-2); } .sy > button { background: #39404f; padding: 7px; } .sy > button.on { background: var(--brand); }
  .ds { position: relative; background: var(--bg-2); border-radius: var(--r-s); min-width: 0; } .ds:hover { background: var(--card-2); } .ds > button:first-child { width: 100%; padding: 6px; display: grid; gap: 2px; text-align: left; } .ds img { height: 62px; width: 100%; object-fit: contain; } .ds b { font-size: 0.86rem; } .rm { position: absolute; right: 2px; top: 2px; padding: 0 6px; background: var(--card-2); } form input { flex: 1; width: 60px; min-width: 0; } form select { width: auto; }
  footer { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; } .opts { display: flex; gap: 9px; } .cost { flex: 1; display: flex; gap: 9px; flex-wrap: wrap; align-items: center; } .c { display: flex; align-items: center; gap: 3px; font-size: 0.9rem; } .c.bad b { color: var(--bad); }
</style>
