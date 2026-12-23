<script lang="ts">
  import { app, go, myAvatar, parts, short, signOut, saveSettings } from './app.svelte'
  import Face from './Face.svelte'
  import Icon from './Icon.svelte'
  import Logo from './Logo.svelte'
  import Admin from './pages/Admin.svelte'
  import { VERSION } from '../content/changelog'
  import AvatarPage from './pages/Avatar.svelte'
  import Changelog from './pages/Changelog.svelte'
  import Create from './pages/Create.svelte'
  import Friends from './pages/Friends.svelte'
  import GamePage from './pages/Game.svelte'
  import Games from './pages/Games.svelte'
  import Home from './pages/Home.svelte'
  import Lobby from './pages/Lobby.svelte'
  import Players from './pages/Players.svelte'
  import Profile from './pages/Profile.svelte'
  import SettingsPage from './pages/Settings.svelte'
  const p = $derived(parts()), page = $derived(p[0] ?? '')
  const show = $derived(page), lit = $derived(page === 'game' ? 'games' : page === 'u' ? 'players' : page)
  let main: HTMLElement
  $effect(() => { void app.path; main?.scrollTo(0, 0) })
  const nav = $derived([['', 'home', 'Home', 0], ['games', 'games', 'Games', 0], ['create', 'create', 'Create', 0], ['avatar', 'avatar', 'Avatar', 0], ['players', 'people', 'Players', 0], ['friends', 'friends', 'Friends', app.requests + app.unread], ['lobby', 'lobby', 'Lobby', app.lobby], ['settings', 'settings', 'Settings', 0], ...(app.me!.admin ? [['admin', 'admin', 'Admin', app.feedback]] : [])] as [string, string, string, number][])
  let q = $state(''), menu = $state(false)
  const search = (e: SubmitEvent) => { e.preventDefault(); go('/games?q=' + encodeURIComponent(q)) }
</script>
<svelte:window onclick={() => (menu = false)} />
<div class="shell">
  <header>
    <a href="#/" class="brand" aria-label="Brickbound home"><Logo size={28} /></a>
    <form onsubmit={search} role="search"><Icon name="search" size={18} /><input bind:value={q} placeholder="Search games, tags or creators" aria-label="Search" /></form>
    <a href="#/avatar" class="coins num" data-tip="Brickcoins to spend on your avatar"><span class="bcoin" aria-hidden="true"></span>{short(app.me!.coins)}</a>
    <div class="me"><button class="mebtn" aria-expanded={menu} onclick={(e) => { e.stopPropagation(); menu = !menu }}><Face avatar={myAvatar()} size={34} /><span class="cut">{app.me!.username}</span></button>
      {#if menu}<div class="card drop"><a href="#/u/{app.me!.username}"><Icon name="people" size={18} />Profile</a><button onclick={() => { app.settings.theme = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'; saveSettings() }}><Icon name="layers" size={18} />Switch theme</button><button onclick={signOut}><Icon name="out" size={18} />Log out</button></div>{/if}</div>
  </header>
  <nav aria-label="Main">{#each nav as [path, icon, label, n]}<a href="#/{path}" class:on={lit === path} aria-current={lit === path ? 'page' : undefined} onclick={() => path === 'lobby' && (app.lobby = 0)}><Icon name={icon} size={22} /><span>{label}</span>{#if n}<b class="badge">{n}</b>{/if}</a>{/each}<a href="#/changelog" class="log" class:on={lit === 'changelog'} aria-current={lit === 'changelog' ? 'page' : undefined}><Icon name="book" size={22} /><span>Changelog<small>{VERSION}</small></span></a></nav>
  <main id="main" bind:this={main}><div class="page">
    {#if app.outdated && app.me!.admin}<p class="card pad up"><b>The database needs an update.</b> Open the SQL editor in Supabase and run the newest supabase/setup.sql from the repository. Nothing is lost by running it again.</p>{/if}
    {#if show === ''}<Home />{:else if show === 'games'}<Games />{:else if show === 'create'}<Create />{:else if show === 'avatar'}<AvatarPage />{:else if show === 'players'}<Players />{:else if show === 'game' && p[1]}{#key p[1]}<GamePage id={p[1]} />{/key}{:else if show === 'friends'}<Friends />{:else if show === 'lobby'}<Lobby />{:else if show === 'settings'}<SettingsPage />{:else if show === 'changelog'}<Changelog />{:else if show === 'u'}{#key p[1]}<Profile name={p[1]} />{/key}{:else if show === 'admin' && app.me!.admin}<Admin />{:else}<div class="empty"><h2>There is nothing here</h2><a class="btn main" href="#/">Go home</a></div>{/if}
  </div></main>
</div>
<style>
  .shell { height: 100%; display: grid; grid: 60px minmax(0, 1fr) / 208px minmax(0, 1fr); }
  header { grid-column: 1 / -1; display: flex; align-items: center; gap: 18px; padding: 0 20px; background: var(--bg-2); border-bottom: 1px solid var(--line); }
  .brand { width: 178px; }
  form { flex: 1; max-width: 480px; position: relative; color: var(--dim); }
  form :global(svg) { position: absolute; left: 12px; top: 11px; }
  form input { padding-left: 40px !important; background: var(--bg) !important; color: var(--text); }
  .coins { margin-left: auto; display: flex; align-items: center; gap: 8px; font-weight: 700; }
  .up { margin: 0 0 18px; }
  .me { position: relative; } .mebtn { display: flex; align-items: center; gap: 9px; font-weight: 600; max-width: 190px; }
  .drop { position: absolute; right: 0; top: 46px; width: 190px; padding: 6px; z-index: 20; display: grid; background: var(--card-2); }
  .drop > * { display: flex; align-items: center; gap: 10px; padding: 9px 11px; border-radius: 7px; font-weight: 500; text-align: left; } .drop > *:hover { background: var(--line); }
  nav { background: var(--bg-2); padding: 14px 10px; display: flex; flex-direction: column; gap: 3px; overflow: auto; }
  nav a { display: flex; align-items: center; gap: 13px; padding: 10px 12px; border-radius: var(--r-s); font-weight: 600; color: var(--soft); }
  nav a:hover { background: var(--card); color: var(--text); } nav a.on { background: var(--card-2); color: var(--text); } nav a.on :global(svg) { color: var(--brand); } nav .badge { margin-left: auto; }
  .log { margin-top: auto; } .log span { display: grid; line-height: 1.25; } .log small { font-weight: 500; font-size: 0.74rem; color: var(--dim); }
  main { overflow: auto; } .page { max-width: 1280px; margin: 0 auto; padding: 26px 28px 60px; }
  @media (max-width: 820px) {
    .shell { grid: 56px minmax(0, 1fr) 58px / minmax(0, 1fr); } .brand :global(.w), .mebtn .cut { display: none; } .brand { width: auto; } header { padding: 0 14px; gap: 12px; }
    nav { grid-row: 3; flex-direction: row; padding: 4px; border-top: 1px solid var(--line); overflow-x: auto; } nav a { flex: 1; flex-direction: column; gap: 1px; padding: 5px; font-size: 0.7rem; position: relative; } .log { margin-top: 0; } .log small { display: none; } nav .badge { position: absolute; top: 0; right: 12%; } .page { padding: 18px 14px 40px; }
  }
</style>
