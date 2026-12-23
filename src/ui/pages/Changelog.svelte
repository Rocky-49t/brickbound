<script lang="ts">
  import { CHANGELOG, VERSION } from '../../content/changelog'
  import Feedback from '../Feedback.svelte'
  import Icon from '../Icon.svelte'
  let tell = $state(false)
</script>
<div class="stack" style="gap:18px;max-width:860px">
  <div class="spread"><div><h1>Changelog</h1><p class="soft">You are playing <b>Brickbound {VERSION}</b>.</p></div><button class="btn" onclick={() => (tell = !tell)} aria-expanded={tell}><Icon name="lobby" size={17} />Suggest or report something</button></div>
  {#if tell}<section class="card pad"><Feedback done={() => (tell = false)} /></section>{/if}
  {#each CHANGELOG as r, i}<details class="card pad" open={i === 0}><summary><h2>{r.name}</h2><span class="dim">{r.date}</span></summary><p class="soft">{r.intro}</p>
    {#each r.parts as [t, l]}<h3>{t}</h3><ul>{#each l as x}<li>{x}</li>{/each}</ul>{/each}</details>{/each}
</div>
<style>summary { display: flex; align-items: baseline; justify-content: space-between; gap: 14px; cursor: pointer; list-style: none; } summary::-webkit-details-marker { display: none; } details > p { margin-top: 8px; max-width: 68ch; } h3 { margin: 18px 0 6px; } ul { padding-left: 20px; display: grid; gap: 5px; max-width: 74ch; } li::marker { color: var(--brand); }</style>
