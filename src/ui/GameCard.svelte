<script lang="ts">
  import type { Card } from '../backend'
  import { go, short } from './app.svelte'
  import Icon from './Icon.svelte'
  import Thumb from './Thumb.svelte'
  let { game }: { game: Card } = $props()
</script>
<article class="c card">
  <a class="open" href="#/game/{game.id}" aria-label="About {game.name}"></a>
  <div class="pic"><Thumb {game} />
    {#if game.online}<span class="live"><span class="dot on"></span>{game.online} playing</span>{/if}
    {#if game.visibility !== 'public'}<span class="vis"><Icon name={game.visibility === 'friends' ? 'friends' : 'lock'} size={14} />{game.visibility === 'friends' ? 'Friends' : 'Private'}</span>{/if}
  </div>
  <div class="b">
    <h3 class="cut">{game.name}</h3>
    <p class="cut dim by">{game.remix ? `Remix of ${game.remix.name}` : `by ${game.owner}`}</p>
    <div class="spread foot">
      <span class="stat num">{#if game.reviews}<span class="gold"><Icon name="star" size={14} /></span>{game.stars?.toFixed(1)}{:else}<span class="dim">Unrated</span>{/if}<span class="dim plays">{short(game.plays)} play{game.plays === 1 ? '' : 's'}</span></span>
      <button class="btn main small" onclick={() => go('/play/' + game.id)}><Icon name="play" size={13} />Play</button>
    </div>
    {#if game.friends.length}<p class="fr cut"><span class="dot play"></span>{game.friends.slice(0, 2).join(', ')}{game.friends.length > 2 ? ` and ${game.friends.length - 2} more` : ''}</p>{/if}
  </div>
</article>
<style>
  .c { position: relative; overflow: hidden; transition: transform 0.14s; }
  .c:hover { transform: translateY(-3px); }
  .open { position: absolute; inset: 0; z-index: 1; border-radius: var(--r); }
  .pic { position: relative; }
  .live, .vis { position: absolute; left: 8px; bottom: 8px; display: flex; align-items: center; gap: 6px; padding: 3px 8px; border-radius: 6px; background: rgba(13, 15, 21, 0.82); color: #fff; font-size: 0.79rem; font-weight: 600; }
  .vis { left: auto; right: 8px; bottom: auto; top: 8px; }
  .b { padding: 11px 13px 14px; }
  .by { font-size: 0.86rem; }
  .foot { margin-top: 9px; flex-wrap: nowrap; }
  .foot .btn { position: relative; z-index: 2; flex: none; }
  .stat { display: flex; flex-wrap: wrap; align-items: center; gap: 0 5px; font-size: 0.87rem; line-height: 1.3; font-weight: 600; min-width: 0; }
  .plays { font-weight: 400; white-space: nowrap; }
  .gold { color: var(--gold); }
  .fr { display: flex; align-items: center; gap: 6px; margin-top: 9px; font-size: 0.83rem; color: var(--soft); }
</style>
