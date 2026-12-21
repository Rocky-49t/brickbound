<script lang="ts">
  import { onMount } from 'svelte'
  import { rpc, type Me } from '../../backend'
  import { ENAMEL } from '../../content/blocks'
  import { cleanAvatar, PART, PARTS, randomAvatar, SKINS, SLOTS_A, type Avatar, type Slot } from '../../content/avatar'
  import { EMOTES_LIST } from '../../content/emotes'
  import { app, attempt, myAvatar } from '../app.svelte'
  import Face from '../Face.svelte'
  import Icon from '../Icon.svelte'
  import type { Turntable } from '../../engine/render/studio'
  import { sound } from '../../game/audio'
  const LABEL: Record<Slot, string> = { hair: 'Hair', hat: 'Hats', face: 'Faces', shirt: 'Shirts', pants: 'Trousers', shoes: 'Shoes', back: 'Back' }
  let a = $state<Avatar>(myAvatar()), tab = $state<Slot | 'skin' | 'outfits'>('hair'), canvas: HTMLCanvasElement, tt: Turntable | null = null, name = $state('')
  const plain = () => $state.snapshot(a) as Avatar
  onMount(() => { let on = true; void import('../../engine/render/studio').then((m) => { if (on) tt = new m.Turntable(canvas, plain()) }); return () => { on = false; tt?.dispose() } })
  $effect(() => { const s = plain(); tt?.fig.dress(s) })
  const owned = (id: string) => !PART.get(id)?.price || app.me!.owned.includes(id)
  const missing = $derived(SLOTS_A.map((s) => a.parts[s]!).filter((id) => !owned(id)))
  const cost = $derived(missing.reduce((n, id) => n + PART.get(id)!.price, 0))
  const dirty = $derived(JSON.stringify(a) !== JSON.stringify(myAvatar()))
  const save = () => attempt(async () => { app.me = await rpc<Me>('bb_save_profile', { p: { avatar: plain() } }) }, 'Avatar saved')
  const buy = () => attempt(async () => { for (const id of [...missing]) app.me = await rpc<Me>('bb_buy', { p_item: id }); sound.ui('coin'); await save() })
  const outfits = (o: Me['outfits']) => attempt(async () => { app.me = await rpc<Me>('bb_save_profile', { p: { outfits: o } }) })
  const usesC2 = (s: Slot) => { const p = PART.get(a.parts[s]!); return JSON.stringify([p?.tint, p?.boxes]).includes('c2') }
  const usesC1 = (s: Slot) => { const p = PART.get(a.parts[s]!); return JSON.stringify([p?.tint, p?.boxes]).includes('c1') }
  const withPart = (s: Slot, id: string): Avatar => { const x = plain(); x.parts[s] = id; if (s === 'hair') x.parts.hat = PARTS.find((p) => p.slot === 'hat')!.id; return x }
</script>
<div class="wrap">
  <section class="card stage"><canvas bind:this={canvas} aria-label="Avatar preview. Drag to turn."></canvas>
    <div class="row em">{#each EMOTES_LIST.slice(0, 4) as e}<button class="btn small" onclick={() => tt?.fig.play(e)}>{e}</button>{/each}<button class="btn small" onclick={() => (a = cleanAvatar(randomAvatar()))}><Icon name="dice" size={16} />Shuffle</button></div>
    <div class="save">{#if missing.length}<button class="btn main" disabled={cost > app.me!.coins} onclick={buy}>Buy {missing.length === 1 ? PART.get(missing[0])!.name : `${missing.length} items`} and save<span class="coin"></span>{cost}</button>{#if cost > app.me!.coins}<p class="hint">You need {cost - app.me!.coins} more Brickcoins. You earn 1 a minute while playing, plus 25 a day.</p>{/if}{:else}<button class="btn main" disabled={!dirty} onclick={save}>{dirty ? 'Save avatar' : 'Saved'}</button>{/if}{#if dirty}<button class="btn" onclick={() => (a = myAvatar())}>Undo changes</button>{/if}</div>
  </section>
  <section class="stack"><h1>Avatar</h1>
    <div class="row" style="gap:6px">{#each [['skin', 'Skin'], ...SLOTS_A.map((s) => [s, LABEL[s]]), ['outfits', 'Outfits']] as [k, l]}<button class="tag" class:on={tab === k} onclick={() => (tab = k as Slot)}>{l}</button>{/each}</div>
    {#if tab === 'skin'}<div class="sw">{#each SKINS as c}<button class:on={a.skin === c} style="background:{c}" aria-label="Skin {c}" onclick={() => (a.skin = c)}></button>{/each}<input type="color" bind:value={a.skin} aria-label="Any skin color" /></div>
    {:else if tab === 'outfits'}<form class="row" onsubmit={(e) => { e.preventDefault(); void outfits([...app.me!.outfits, { name: name || 'Outfit', avatar: plain() }].slice(-12)); name = '' }}><input style="width:200px" bind:value={name} maxlength="24" placeholder="Outfit name" aria-label="Outfit name" /><button class="btn">Save current look</button></form>
      <div class="items">{#each app.me!.outfits as o, i}<div class="it"><button class="full" onclick={() => (a = cleanAvatar(o.avatar))}><Face avatar={o.avatar} size={84} /><b class="cut">{o.name}</b></button><button class="btn quiet small" onclick={() => outfits(app.me!.outfits.filter((_, j) => j !== i))}>Remove</button></div>{:else}<p class="dim">Save the looks you like and switch between them.</p>{/each}</div>
    {:else}{@const s = tab as Slot}
      {#each [0, 1] as i}{#if i ? usesC2(s) : usesC1(s)}<div class="sw"><span class="dim lab">{i ? 'Second color' : 'Color'}</span>{#each ENAMEL as [, n, c]}<button class:on={a.colors[s]![i] === c} style="background:{c}" aria-label={n} title={n} onclick={() => { const v = [...a.colors[s]!] as [string, string]; v[i] = c; a.colors[s] = v }}></button>{/each}<input type="color" value={a.colors[s]![i]} oninput={(e) => { const v = [...a.colors[s]!] as [string, string]; v[i] = e.currentTarget.value; a.colors[s] = v }} aria-label="Any color" /></div>{/if}{/each}
      <div class="items">{#each PARTS.filter((p) => p.slot === s) as p (p.id)}<button class="it" class:on={a.parts[s] === p.id} onclick={() => (a.parts[s] = p.id)}><Face avatar={withPart(s, p.id)} size={84} /><b class="cut">{p.name}</b><small class="dim num">{#if !p.price}Free{:else if owned(p.id)}Owned{:else}<span class="coin"></span>{p.price}{/if}</small></button>{/each}</div>{/if}
  </section>
</div>
<style>
  .wrap { display: grid; grid-template-columns: minmax(260px, 340px) 1fr; gap: 26px; align-items: start; } .stage { position: sticky; top: 0; padding: 14px; display: grid; gap: 12px; } canvas { width: 100%; height: 420px; cursor: grab; border-radius: 8px; background: radial-gradient(ellipse at 50% 88%, var(--card-2), transparent 62%); touch-action: none; }
  .em { justify-content: center; gap: 6px; } .em .btn { text-transform: capitalize; } .save { display: grid; gap: 9px; } .coin { display: inline-block; width: 14px; height: 9px; border-radius: 3px; background: var(--gold); box-shadow: 0 2px 0 color-mix(in srgb, var(--gold) 60%, #000); margin-right: 5px; } .main .coin { margin: 0; outline: 1.5px solid var(--on-brand); }
  .sw { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; } .sw button { width: 30px; height: 30px; border-radius: 7px; box-shadow: inset 0 -3px 0 rgba(0, 0, 0, 0.22); } .sw .on { outline: 3px solid var(--text); outline-offset: 1px; } .lab { width: 100%; font-size: 0.86rem; }
  .items { display: grid; grid-template-columns: repeat(auto-fill, minmax(118px, 1fr)); gap: 12px; } .it { background: var(--card); border-radius: 10px; padding: 11px 8px; display: grid; justify-items: center; gap: 3px; box-shadow: 0 3px 0 var(--edge); min-width: 0; border: 2px solid transparent; } .it:hover { background: var(--card-2); } .it.on { border-color: var(--brand); } .it b { max-width: 100%; font-size: 0.88rem; } .full { display: grid; justify-items: center; gap: 4px; max-width: 100%; }
  @media (max-width: 820px) { .wrap { grid-template-columns: 1fr; } .stage { position: static; } canvas { height: 300px; } }
</style>
