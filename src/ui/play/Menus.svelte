<script lang="ts">
  import { rpc, type Game as Info, type Person, type Role } from '../../backend'
  import { emoji } from '../../content/emoji'
  import EmojiPicker from '../EmojiPicker.svelte'
  import { EMOTES_LIST } from '../../content/emotes'
  import { runCommand } from '../../game/commands'
  import type { Game } from '../../game/game'
  import { hud } from '../../game/hud.svelte'
  import type { Settings } from '../../game/settings'
  import { RANK } from '../../net/session'
  import { app, attempt, linkTo, notify, ping } from '../app.svelte'
  import Face from '../Face.svelte'
  import Feedback from '../Feedback.svelte'
  import Icon from '../Icon.svelte'
  import Options from '../Options.svelte'
  import WorldRules, { readRules, writeRules, type RuleForm } from '../WorldRules.svelte'
  import Library from './Library.svelte'
  let { game, info }: { game: Game; info: Info } = $props()
  const S = $derived(hud.screen), rank = $derived(game.me.admin ? 3 : RANK[hud.role])
  const run = (c: string) => void runCommand(game, c)
  const share = async () => { await navigator.clipboard.writeText(linkTo('/play/' + info.id)); notify('Link copied') }
  // invites
  let friends = $state<Person[] | null>(null), sent = $state<string[]>([])
  const invites = async () => { friends = friends ? null : ((await attempt(() => rpc('bb_friends')))?.friends ?? []) }
  const invite = (n: string) => attempt(async () => { const r = await rpc('bb_send', { p_user: n, p_body: `Come and play ${info.name}!`.slice(0, 200), p_game: info.id }); ping({ to: r.to, k: 'dm' }); sent.push(n) })
  const friend = (n: string) => attempt(async () => { await rpc('bb_friend', { p_user: n, p_action: 'add' }); const i = await rpc('bb_ping_id', { p_user: n }).catch(() => null); if (i) ping({ to: i, k: 'friend' }) }, 'Friend request sent')
  let mates = $state<string[]>([]), asked = $state<string[]>([])
  $effect(() => { if (S === 'players') void rpc('bb_friends').then((r) => (mates = r.friends.map((f: Person) => f.username))).catch(() => {}) })
  const ROLE: Record<Role, string> = { owner: 'Owner', coowner: 'Co-owner', builder: 'Builder', visitor: 'Visitor' }
  // sign
  let words = $state<HTMLTextAreaElement>(), text = $state(''), color = $state('#1b1e25'), size = $state(1)
  $effect(() => { if (S === 'sign' && hud.sign) { const m = hud.sign.meta; text = m.text ?? ''; color = m.color ?? (hud.sign.floating ? '#ffffff' : '#1b1e25'); size = m.size ?? 1 } })
  // world rules: changes apply as they are made
  let R = $state<RuleForm | null>(null), last = '', timer = 0
  $effect(() => { if (S === 'game' && !R) { R = readRules(game.rules); last = JSON.stringify(R) } else if (S !== 'game') R = null })
  $effect(() => { if (!R) return; const now = JSON.stringify(R); if (now === last) return; const was = JSON.parse(last), form = JSON.parse(now) as RuleForm; clearTimeout(timer); timer = window.setTimeout(() => { last = now; const all = writeRules(form) as Record<string, unknown>, old = writeRules(was) as Record<string, unknown>; void attempt(() => game.setRules(Object.fromEntries(Object.entries(all).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(old[k])))) ) }, 350) })
  const back = (e: MouseEvent) => { if (e.target === e.currentTarget) game.resume() }
</script>
{#if S === 'pause' || S === 'options' || S === 'game'}
  <div class="veil v" role="presentation" onmousedown={back}><div class="two" class:wide={S !== 'pause'}>
    <div class="card pad stack menu" role="dialog" aria-label="Menu"><div><h2>{info.name}</h2><p class="dim">by {info.owner}{#if info.remix}<br />Remixed from {info.remix.name} by {info.remix.owner}{/if}</p></div>
      <button class="btn main" onclick={() => game.resume()}>Keep playing</button><button class="btn" class:on={S === 'options'} onclick={() => (hud.screen = S === 'options' ? 'pause' : 'options')}><Icon name="settings" size={18} />Options</button>{#if rank >= 2}<button class="btn" class:on={S === 'game'} onclick={() => (hud.screen = S === 'game' ? 'pause' : 'game')}><Icon name="games" size={18} />World rules</button>{/if}<button class="btn" onclick={() => game.read()}><Icon name="book" size={18} />Handbook</button><button class="btn" onclick={() => (hud.screen = 'players')}><Icon name="people" size={18} />Players ({hud.players.length})</button><button class="btn" onclick={invites}><Icon name="friends" size={18} />Invite friends</button>
      {#if friends}<div class="inv">{#each friends as f}<span class="row" style="flex-wrap:nowrap"><Face avatar={f.avatar} size={28} /><span class="grow cut">{f.username}</span><button class="btn small" disabled={sent.includes(f.username)} onclick={() => invite(f.username)}>{sent.includes(f.username) ? 'Sent' : 'Invite'}</button></span>{:else}<p class="dim">You have no friends added yet.</p>{/each}</div>{/if}
      <button class="btn" onclick={share}><Icon name="share" size={18} />Copy link</button><button class="btn" onclick={() => (hud.screen = 'feedback')}><Icon name="lobby" size={18} />Suggest or report</button><button class="btn" onclick={() => game.leave()}><Icon name="out" size={18} />Leave game</button></div>
    {#if S === 'options'}<div class="card pad panel"><Options change={() => game.applySettings($state.snapshot(app.settings) as Settings)} /></div>{/if}
    {#if S === 'game' && R}<div class="panel stack rules"><div class="card pad row"><button class="btn small" onclick={() => run('/setspawn')}><Icon name="home" size={16} />Set spawn here</button><button class="btn small" onclick={() => { game.resume(); void game.thumbnail() }}><Icon name="camera" size={16} />Use this view as the picture</button><button class="btn small" onclick={() => run('/time ' + (game.hour() > 6 && game.hour() < 18 ? 'night' : 'day'))}>Switch day and night</button></div><WorldRules bind:f={R} half={game.scale === 2} wild={game.rules.world?.type === 'standard'} /></div>{/if}
  </div></div>
{:else if S === 'players'}<div class="veil v" role="presentation" onmousedown={back}><div class="card pad stack list" role="dialog" aria-label="Players"><div class="spread"><h2>Players here</h2><button class="btn small" aria-label="Close" onclick={() => game.resume()}><Icon name="close" size={16} /></button></div>
  {#each hud.players as p (p.pid)}<div class="pl"><Face avatar={p.avatar} size={104} full /><div class="grow stack" style="gap:8px"><div class="spread"><span><b class="big">{p.name}</b> <span class="dim">{p.me ? 'You' : p.admin ? 'Admin' : ROLE[p.role]}</span></span>{#if !p.host}<span class="num dim" data-tip={p.relayed ? 'Connected through the slower relay' : 'Direct connection'}>{Math.round(p.ping)} ms</span>{/if}</div>
    {#if !p.me}<span class="row acts">{#if !mates.includes(p.name)}<button class="btn small" disabled={asked.includes(p.name)} onclick={() => { friend(p.name); asked.push(p.name) }}><Icon name="friends" size={15} />{asked.includes(p.name) ? 'Request sent' : 'Add friend'}</button>{:else}<span class="tag">Friend</span>{/if}<button class="btn small" onclick={() => { hud.draft = `/msg ${p.name} `; hud.screen = 'chat' }}>Whisper</button>{#if game.rank >= 1 && game.jumps}<button class="btn small" onclick={() => { run('/tp ' + p.name); game.resume() }}>Go to</button>{/if}</span>
      {#if rank >= 2 && RANK[p.role] < rank}<span class="row acts"><select aria-label="Role of {p.name}" value={p.role} onchange={(e) => run(`/role ${p.name} ${e.currentTarget.value}`)}>{#each ['visitor', 'builder', ...(rank > 2 ? ['coowner'] : [])] as r}<option value={r}>{ROLE[r as Role]}</option>{/each}</select><select aria-label="Game mode of {p.name}" onchange={(e) => { if (e.currentTarget.value) run(`/gamemode ${e.currentTarget.value} ${p.name}`) }}><option value="">Game mode</option><option value="survival">Survival</option><option value="creative">Creative</option></select><button class="btn small" onclick={() => run('/kick ' + p.name)}>Kick</button><button class="btn small danger" onclick={() => run('/ban ' + p.name)}>Ban</button></span>{/if}{/if}</div></div>{/each}</div></div>
{:else if S === 'sign' && hud.sign}<div class="veil v"><form class="card pad stack list" style="overflow:visible" onsubmit={(e) => { e.preventDefault(); game.saveSign({ ...$state.snapshot(hud.sign!.meta), text, color, size }) }}><h2>{hud.sign.floating ? 'Floating text' : 'Sign'}</h2><!-- svelte-ignore a11y_autofocus --><textarea bind:this={words} autofocus use:emoji bind:value={text} maxlength="200" rows="4" aria-label="Text" onkeydown={(e) => { if (e.key === 'Enter' && e.ctrlKey) e.currentTarget.form!.requestSubmit() }}></textarea><div class="row"><label class="check">Color<input type="color" bind:value={color} /></label>{#if hud.sign.floating}<label class="check grow">Size<input type="range" min="0.500" max="8" step="0.250" bind:value={size} /></label>{/if}<span style="margin-left:auto"><EmojiPicker into={() => words} /></span></div><div class="row" style="justify-content:flex-end">{#if hud.sign.floating && hud.sign.meta.text}<button type="button" class="btn danger" style="margin-right:auto" onclick={() => game.dropSign()}>Remove text</button>{/if}<button type="button" class="btn" onclick={() => game.cancelSign()}>Cancel</button><button class="btn main">Done</button></div></form></div>
{:else if S === 'emotes'}<div class="veil v light" role="presentation" onmousedown={back}><div class="wheel">{#each EMOTES_LIST as e, i}{@const a = (i < 8 ? i * 45 : 30 + (i - 8) * 60) * Math.PI / 180}{@const r = i < 8 ? 190 : 96}<button class="card" style="margin:{-24 - Math.cos(a) * r}px 0 0 {-46 + Math.sin(a) * r * 1.3}px" onclick={() => { game.emote(e); game.resume() }}>{e[0].toUpperCase() + e.slice(1)}</button>{/each}<span class="dim">Emotes</span></div></div>
{:else if S === 'feedback'}<div class="veil v" role="presentation" onmousedown={back}><div class="card pad list" role="dialog" aria-label="Ideas and bug reports"><Feedback done={() => game.resume()} game={info.id} info={() => game.report()} /></div></div>
{:else if S === 'prefabs'}<Library {game} />{/if}
<style>
  .v { position: absolute; z-index: 20; } .light { background: rgba(8, 10, 15, 0.28); } .two { display: grid; gap: 16px; align-items: start; max-width: 100%; } .two.wide { grid-template-columns: 270px minmax(0, 620px); } .menu { width: 270px; gap: 10px; } .panel { max-height: 78vh; overflow: auto; } .rules { gap: 12px; } .inv { display: grid; gap: 7px; max-height: 180px; overflow: auto; }
  .list { width: min(560px, 100%); max-height: 84vh; overflow: auto; } .pl { display: flex; align-items: center; gap: 12px; padding: 8px 0; border-top: 1px solid var(--line); } .big { font-size: 1.1rem; } .acts { gap: 6px; } .acts select { width: auto; min-height: 30px; padding: 3px 8px; }
  .wheel { position: relative; width: 600px; height: 440px; display: grid; place-items: center; color: #fff; } .wheel button { position: absolute; left: 50%; top: 50%; width: 92px; height: 48px; font-weight: 650; text-transform: capitalize; color: var(--text); } .wheel button:hover { background: var(--brand); color: var(--on-brand); } .wheel .dim { color: #dfe4ee; }
</style>
