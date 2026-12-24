<script lang="ts">
  import { ICON_COLS } from '../../engine/render/studio'
  import { hud } from '../../game/hud.svelte'
  import { flagUrl } from '../../game/flags'
  import { carvedUrl } from '../../game/carved'
  import { isCarved, isFlag, itemInfo } from '../../game/items'
  import { isOwn, ownUrl } from '../../game/ownicons'
  import Icon from '../Icon.svelte'
  let { id, n = 1, w = 0, size = 44 }: { id: string; n?: number; w?: number; size?: number } = $props()
  const t = $derived(itemInfo(id)), i = $derived(hud.icons?.index.get(id) ?? 0), own = $derived(isOwn(id) && !hud.icons?.index.has(id)), left = $derived(w && t?.dur ? 1 - w / t.dur : 1)
</script>
<!-- The sheet itself comes from one shared style rule, so a window full of these stays light. -->
<span class="i" style="width:{size}px;height:{size}px">{#if t?.tool}<Icon name={t.tool.icon} size={size * 0.66} />{:else if id === 'air'}<span class="air"></span>{:else if isCarved(id)}<img class="cv" src={carvedUrl(id)} alt="" />{:else if isFlag(id)}<img class="fl" src={flagUrl(id)} alt="" />{:else if own}<img class="ow" class:px={!hud.icons?.pack} src={ownUrl(id, hud.icons?.pack)} alt="" />{:else}<span class="sheet" style="background-size:{ICON_COLS * size}px auto;background-position:{-(i % ICON_COLS) * size}px {-Math.floor(i / ICON_COLS) * size}px"></span>{/if}{#if left < 1}<span class="wear"><i style="width:{Math.max(6, left * 100)}%;background:hsl({left * 115} 80% 48%)"></i></span>{/if}{#if n > 1}<b class="num">{n}</b>{/if}</span>
<style>.ow { width: 94%; height: 94%; } .px { image-rendering: pixelated; } .cv { width: 100%; height: 100%; } .fl { width: 92%; height: 92%; image-rendering: pixelated; } .air { width: 62%; height: 62%; border: 2px dashed var(--dim); border-radius: 4px; } .i { position: relative; display: grid; place-items: center; color: var(--brand-2); pointer-events: none; flex: none; } b { position: absolute; right: -1px; bottom: -4px; font-size: max(11px, 0.3em); font-weight: 700; color: #fff; text-shadow: 1px 1px 0 #000, -1px 1px 0 #000, 1px -1px 0 #000, -1px -1px 0 #000; } .wear { position: absolute; left: 12%; right: 12%; bottom: 7%; height: 3px; background: #000; } .wear i { display: block; height: 2px; }</style>
