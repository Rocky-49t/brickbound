<script lang="ts" module>
  import type { Entry } from '../../content/changelog'
  type Draft = Pick<Entry, 'key' | 'own' | 'edited' | 'after' | 'name' | 'date' | 'intro'> & { parts: { t: string; l: { x: string }[] }[]; was: string }
  /** Kept here, so that looking at another page does not lose what is being written. */
  const work = $state({ d: null as Draft | null })
</script>
<script lang="ts">
  import { onMount, tick } from 'svelte'
  import { entries, tidy, VERSION } from '../../content/changelog'
  import { rpc } from '../../backend'
  import { app, attempt, confirmAsk } from '../app.svelte'
  import Feedback from '../Feedback.svelte'
  import Icon from '../Icon.svelte'
  let tell = $state(false), saved = $state<Record<string, any>>({}), busy = $state(false), form = $state<HTMLElement>()
  // Without the newest setup.sql there is nothing stored yet, and the page shows what came with the site.
  const load = () => rpc<Record<string, any>>('bb_changelog').then((r) => (saved = r ?? {})).catch(() => {})
  onMount(() => { void load() })
  const all = $derived(entries(saved)), admin = $derived(!!app.me?.admin), d = $derived(work.d), fresh = $derived(!!d?.own && !d.edited)
  const plain = (q: Draft) => tidy({ name: q.name, date: q.date, intro: q.intro, parts: q.parts.map((p) => [p.t, p.l.map((x) => x.x)]) }), changed = (q: Draft) => JSON.stringify(plain(q)) !== q.was
  const open = async (e: Pick<Entry, 'key' | 'own' | 'edited' | 'after' | 'name' | 'date' | 'intro' | 'parts'>) => {
    if (d && changed(d) && !(await confirmAsk('Leave the other entry?', `What you changed in “${d.name || 'New entry'}” is not saved yet.`, 'Leave it'))) return
    work.d = { key: e.key, own: e.own, edited: e.edited, after: e.after, name: e.name, date: e.date, intro: e.intro, parts: e.parts.map(([t, l]) => ({ t, l: l.map((x) => ({ x })) })), was: JSON.stringify(tidy(e)) }
    await tick(); form?.scrollIntoView({ block: 'nearest' }); form?.querySelector('input')?.focus()
  }
  const add = () => open({ key: 'own:' + Date.now().toString(36), own: true, edited: false, after: all.find((x) => !x.own)?.key, name: `Brickbound ${VERSION}`, date: new Date().toLocaleDateString('en-US', { dateStyle: 'long' }), intro: '', parts: [['New', ['']]] })
  const cancel = async () => { if (d && (!changed(d) || (await confirmAsk('Throw away your changes?', 'The entry stays as it was.', 'Throw away')))) work.d = null }
  const store = async (key: string, data: object | null, ok: string) => { busy = true; await attempt(async () => { await rpc('bb_changelog_save', { p_key: key, p_data: data }); await load(); if (work.d?.key === key) work.d = null }, ok); busy = false }
  const save = () => { if (d) void store(d.key, { ...plain(d), ...(d.own && { after: d.after }) }, 'Changelog saved') }
  const reset = async () => { if (!d) return; const own = d.own; if (await confirmAsk(own ? 'Delete this entry?' : 'Bring back the original?', own ? 'It disappears from the changelog for everyone.' : 'Your changes to this entry are lost.', own ? 'Delete' : 'Bring back')) await store(d.key, null, own ? 'Entry deleted' : 'The original is back') }
  const move = <T,>(l: T[], i: number, by: number) => { const j = i + by; if (j >= 0 && j < l.length) [l[i], l[j]] = [l[j], l[i]] }
  /** The boxes grow with what is in them. */
  const grow = (n: HTMLTextAreaElement, _: string) => { const f = () => { n.style.height = 'auto'; n.style.height = n.scrollHeight + 3 + 'px' }; f(); return { update: f } }
  const at = async (pi: number, li: number, end = false) => { await tick(); const n = form?.querySelector<HTMLTextAreaElement>(`[data-p="${pi}-${li}"]`); n?.focus(); if (n && end) n.setSelectionRange(n.value.length, n.value.length) }
  /** Enter begins the next point, and Backspace in an empty one takes it away. */
  const key = (e: KeyboardEvent, pi: number, li: number) => {
    const l = d!.parts[pi].l, n = e.currentTarget as HTMLTextAreaElement; if (e.isComposing) return
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); const s = n.selectionStart, rest = n.value.slice(n.selectionEnd); l[li].x = n.value.slice(0, s); l.splice(li + 1, 0, { x: rest }); void at(pi, li + 1) }
    else if (e.key === 'Backspace' && !n.value && l.length > 1) { e.preventDefault(); l.splice(li, 1); void at(pi, Math.max(0, li - 1), true) }
    else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); const by = e.key === 'ArrowUp' ? -1 : 1; move(l, li, by); void at(pi, Math.max(0, Math.min(l.length - 1, li + by)), true) }
  }
  /** Several lines pasted at once become several points, without the dashes they may have had. */
  const paste = (e: ClipboardEvent, pi: number, li: number) => {
    const t = (e.clipboardData?.getData('text/plain') ?? '').split(/\r?\n/).map((x) => x.replace(/^\s*(?:[-*•–]|\d+[.)])\s+/, '').trim()).filter(Boolean); if (t.length < 2) return
    e.preventDefault(); const l = d!.parts[pi].l, n = e.currentTarget as HTMLTextAreaElement, a = n.value.slice(0, n.selectionStart), b = n.value.slice(n.selectionEnd)
    l.splice(li, 1, ...t.map((x, i) => ({ x: (i ? '' : a) + x + (i === t.length - 1 ? b : '') }))); void at(pi, li + t.length - 1, true)
  }
</script>
<svelte:window onbeforeunload={(e) => { if (work.d && changed(work.d)) e.preventDefault() }} />
{#snippet tools(l: unknown[], i: number, what: string)}<span class="tools"><button class="btn quiet small" type="button" aria-label="Move {what} up" data-tip="Up" disabled={!i} onclick={() => move(l, i, -1)}><span class="flip"><Icon name="chevron" size={15} /></span></button><button class="btn quiet small" type="button" aria-label="Move {what} down" data-tip="Down" disabled={i === l.length - 1} onclick={() => move(l, i, 1)}><Icon name="chevron" size={15} /></button><button class="btn quiet small danger" type="button" aria-label="Remove {what}" data-tip="Remove" onclick={() => l.splice(i, 1)}><Icon name="trash" size={15} /></button></span>{/snippet}
{#snippet editor(d: Draft)}
  <form class="card pad stack ed" bind:this={form} onsubmit={(e) => { e.preventDefault(); save() }}>
    <div class="top"><label class="field"><span>Title</span><input bind:value={d.name} maxlength="120" required /></label><label class="field"><span>Date</span><input bind:value={d.date} maxlength="60" /></label></div>
    <label class="field"><span>Introduction</span><textarea rows="1" bind:value={d.intro} maxlength="2000" use:grow={d.intro}></textarea></label>
    {#each d.parts as p, pi (p)}<section class="part"><div class="line"><input class="h" bind:value={p.t} maxlength="120" aria-label="Section heading" placeholder="Section heading" />{@render tools(d.parts, pi, 'section')}</div>
      {#each p.l as x, li (x)}<div class="line pt"><textarea rows="1" data-p="{pi}-{li}" aria-label="Point" placeholder="What changed" maxlength="2000" bind:value={x.x} use:grow={x.x} onkeydown={(e) => key(e, pi, li)} onpaste={(e) => paste(e, pi, li)}></textarea>{@render tools(p.l, li, 'point')}</div>{/each}
      <button class="btn quiet small self" type="button" onclick={() => { p.l.push({ x: '' }); void at(pi, p.l.length - 1) }}><Icon name="create" size={15} />Add point</button></section>{/each}
    <button class="btn small self" type="button" onclick={async () => { d.parts.push({ t: '', l: [{ x: '' }] }); await tick(); [...form!.querySelectorAll<HTMLInputElement>('.h')].pop()?.focus() }}><Icon name="create" size={15} />Add section</button>
    <p class="hint">Enter starts the next point, and pasted lines become one point each. Alt with the up and down arrows moves a point.</p>
    <div class="spread"><span class="row"><button class="btn main" disabled={busy || !d.name.trim()}>Save</button><button class="btn" type="button" onclick={cancel}>Cancel</button></span>{#if d.edited}<button class="btn danger" type="button" disabled={busy} onclick={reset}>{d.own ? 'Delete entry' : 'Bring back the original'}</button>{/if}</div>
  </form>
{/snippet}
<div class="stack" style="gap:18px;max-width:860px">
  <div class="spread"><div><h1>Changelog</h1><p class="soft">You are playing <b>Brickbound {VERSION}</b>.</p></div><span class="row">{#if admin}<button class="btn" onclick={add} disabled={fresh}><Icon name="create" size={17} />New entry</button>{/if}<button class="btn" onclick={() => (tell = !tell)} aria-expanded={tell}><Icon name="lobby" size={17} />Suggest or report something</button></span></div>
  {#if tell}<section class="card pad"><Feedback done={() => (tell = false)} /></section>{/if}
  {#if admin && d && fresh}{@render editor(d)}{/if}
  {#each all as r, i (r.key)}{#if admin && d?.key === r.key}{@render editor(d)}{:else}<details class="card pad" open={i === 0}><summary><h2>{r.name}</h2><span class="dim">{r.date}</span></summary>{#if r.intro}<p class="soft">{r.intro}</p>{/if}
    {#each r.parts as [t, l]}{#if t}<h3>{t}</h3>{/if}<ul>{#each l as x}<li>{x}</li>{/each}</ul>{/each}
    {#if admin}<div class="row foot"><button class="btn small" onclick={() => open(r)}><Icon name="edit" size={15} />Edit</button>{#if r.edited}<span class="dim">{r.own ? 'Added on the site' : 'Changed on the site'}</span>{/if}</div>{/if}</details>{/if}{/each}
</div>
<style>summary { display: flex; align-items: baseline; justify-content: space-between; gap: 14px; cursor: pointer; list-style: none; } summary::-webkit-details-marker { display: none; } details > p { margin-top: 8px; max-width: 68ch; } h3 { margin: 18px 0 6px; } ul { padding-left: 20px; display: grid; gap: 5px; max-width: 74ch; margin-top: 6px; } li { overflow-wrap: anywhere; } li::marker { color: var(--brand); }
  .foot { margin-top: 18px; gap: 12px; align-items: center; } .ed { gap: 14px; scroll-margin: 20px; } .top { display: grid; grid-template-columns: minmax(0, 1fr) minmax(150px, 220px); gap: 12px; } textarea { min-height: 42px; resize: none; overflow: hidden; line-height: 1.45; } .part { display: grid; gap: 7px; border-top: 1.5px solid var(--line); padding-top: 14px; }
  .line { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 6px; align-items: start; } .h { font-weight: 700; } .pt { padding-left: 18px; position: relative; } .pt::before { content: ''; position: absolute; left: 3px; top: 17px; width: 7px; height: 7px; background: var(--brand); } .tools { display: flex; min-height: 40px; align-items: center; } .tools .btn { padding: 0 7px; } .tools .btn:disabled { opacity: 0.25; } .flip { display: grid; transform: scaleY(-1); } .self { justify-self: start; align-self: flex-start; }
  @media (max-width: 620px) { .top { grid-template-columns: 1fr; } .tools { flex-wrap: wrap; max-width: 66px; } .pt { padding-left: 14px; } }</style>
