<script lang="ts">
  // What the overlay has to say about whatever one looks at or drives.
  import type { View } from '../../game/workshop'
  let { v }: { v: View } = $props()
</script>
<div class="view num" role="status"><b>{v.title}</b>
  {#each v.lines as l}<div class="l"><span>{l.name}</span><span>{l.value}{#if l.part !== undefined}<i><u class:low={l.part < 0.6} style="width:{l.part * 100}%"></u></i>{/if}</span></div>{/each}
  {#if v.notes.length}<ul>{#each v.notes as n}<li class={n.k}>{n.t}</li>{/each}</ul>{/if}
</div>
<style>
  .view { position: absolute; left: 16px; top: 50%; transform: translateY(-50%); width: 290px; padding: 12px 14px; display: grid; gap: 6px; background: var(--hud, rgba(13, 15, 21, 0.72)); color: #fff; border-radius: var(--r); font-size: 0.9rem; pointer-events: none !important; } b { font-size: 1rem; } .l { display: grid; grid-template-columns: 84px minmax(0, 1fr); gap: 8px; } .l > span:first-child { color: #c4ccdb; }
  i { display: block; height: 6px; margin-top: 4px; background: rgba(255, 255, 255, 0.18); border-radius: 3px; overflow: hidden; } u { display: block; height: 100%; background: #6fd08a; } .low { background: #f0a05a; } ul { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 6px; } li { position: relative; padding-left: 15px; } li::before { content: ''; position: absolute; left: 0; top: 0.45em; width: 8px; height: 8px; border-radius: 50%; background: #aab4c4; } .good::before { background: #6fd08a; } .bad::before { background: #ff6a5a; }
</style>
