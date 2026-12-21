<script lang="ts">
  import { ICON, ICON_COLS } from '../../engine/render/studio'
  import { hud } from '../../game/hud.svelte'
  import { itemInfo } from '../../game/items'
  import Icon from '../Icon.svelte'
  let { id, n = 1, size = 44 }: { id: string; n?: number; size?: number } = $props()
  const t = $derived(itemInfo(id)?.tool), k = $derived(size / ICON), i = $derived(hud.icons?.index.get(id) ?? 0)
</script>
<span class="i" style="width:{size}px;height:{size}px">{#if t}<Icon name={t.icon} size={size * 0.66} />{:else if hud.icons}<span class="p" style="background-image:url({hud.icons.url});background-size:{ICON * ICON_COLS * k}px auto;background-position:{-(i % ICON_COLS) * size}px {-Math.floor(i / ICON_COLS) * size}px"></span>{/if}{#if n > 1}<b class="num">{n}</b>{/if}</span>
<style>.i { position: relative; display: grid; place-items: center; color: var(--brand-2); pointer-events: none; flex: none; } .p { position: absolute; inset: 0; } b { position: absolute; right: 0; bottom: -3px; font-size: 13px; color: #fff; text-shadow: 0 1px 0 #000, 1px 0 0 #000, -1px 0 0 #000, 0 -1px 0 #000; }</style>
