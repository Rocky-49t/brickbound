<script lang="ts">
  // What frames the picture of a camera one looks through: a cross, where it points, and how far away things are.
  import type { Lookout } from '../../game/pilot'
  let { l, zoom }: { l: Lookout; zoom: number } = $props()
  const way = $derived(['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(l.heading / 45) % 8])
  const ticks = $derived.by(() => { const o: { x: number; t: string }[] = []; for (let a = Math.ceil((l.heading - 40) / 10) * 10; a <= l.heading + 40; a += 10) { const d = ((a % 360) + 360) % 360; o.push({ x: 50 + ((a - l.heading) / 40) * 50, t: d % 90 ? (d % 30 ? '' : String(d)) : 'NESW'[d / 90] }) } return o })
</script>
<div class="look" aria-label="{l.name}, looking {way}">
  <i class="tl"></i><i class="tr"></i><i class="bl"></i><i class="br"></i>
  <div class="tape" aria-hidden="true">{#each ticks as t}<span style="left:{t.x}%" class:big={t.t}>{t.t}</span>{/each}</div>
  <div class="cross" aria-hidden="true"></div>
  {#if l.drop}<b class="drop" style="left:{l.drop[0] / zoom}px;top:{l.drop[1] / zoom}px" aria-hidden="true"></b>{/if}
  <div class="foot num"><span>{l.name}</span><span>{l.far ? `${Math.round(l.far)} blocks` : 'Far away'}</span><span>{l.zoom.toFixed(1)}×</span><span class="dim">{l.keys}</span></div>
</div>
<style>
  .look { position: absolute; inset: 0; pointer-events: none !important; box-shadow: inset 0 0 180px 40px rgba(4, 8, 12, 0.62); color: #eaf3ee; } .look * { pointer-events: none !important; }
  .look > i { position: absolute; width: 42px; height: 42px; border: 2px solid rgba(234, 243, 238, 0.75); } .tl { left: 7%; top: 9%; border-right: 0 !important; border-bottom: 0 !important; } .tr { right: 7%; top: 9%; border-left: 0 !important; border-bottom: 0 !important; } .bl { left: 7%; bottom: 22%; border-right: 0 !important; border-top: 0 !important; } .br { right: 7%; bottom: 22%; border-left: 0 !important; border-top: 0 !important; }
  .cross { position: absolute; left: 50%; top: 50%; width: 0; height: 0; } .cross::before, .cross::after { content: ''; position: absolute; background: rgba(234, 243, 238, 0.85); } .cross::before { width: 46px; height: 2px; left: -23px; top: -1px; mask: linear-gradient(90deg, #000 36%, transparent 36% 64%, #000 64%); } .cross::after { height: 46px; width: 2px; top: -23px; left: -1px; mask: linear-gradient(#000 36%, transparent 36% 64%, #000 64%); }
  .drop { position: absolute; width: 26px; height: 26px; margin: -13px; border: 2px solid #ff6a5c; border-radius: 50%; } .drop::after { content: ''; position: absolute; left: 10px; top: 10px; width: 2px; height: 2px; background: #ff6a5c; }
  .tape { position: absolute; left: 50%; top: 9%; width: 320px; height: 22px; margin-left: -160px; overflow: hidden; } .tape span { position: absolute; top: 0; width: 40px; margin-left: -20px; text-align: center; font-size: 0.72rem; padding-top: 7px; text-shadow: 0 1px 3px #000; } .tape span::before { content: ''; position: absolute; left: 50%; top: 0; width: 1px; height: 5px; background: currentColor; }
  .foot { position: absolute; left: 7%; right: 7%; bottom: calc(22% - 30px); display: flex; gap: 20px; font-size: 0.85rem; font-weight: 600; text-shadow: 0 1px 3px #000; } .foot .dim { margin-left: auto; color: #c4d0ca; }
</style>
