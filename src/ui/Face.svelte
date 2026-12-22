<script lang="ts">
  import { cleanAvatar, type Avatar } from '../content/avatar'
  /** `full` shows the whole figure instead of the head. */
  let { avatar, size = 40, full = false }: { avatar: Avatar | null | undefined; size?: number; full?: boolean } = $props()
  let src = $state('')
  $effect(() => { const a = cleanAvatar(avatar), f = full; let on = true; void import('../engine/render/studio').then((m) => { if (on) src = m.portrait(a, f) }); return () => { on = false } })
</script>
<span class="f" class:full style="width:{size}px;height:{size}px">{#if src}<img {src} alt="" width={size} height={size} />{/if}</span>
<style>.f { display: inline-block; flex: none; border-radius: 24%; background: linear-gradient(160deg, var(--card-2), var(--line)); overflow: hidden; } img { display: block; } .full { background: none; overflow: visible; }</style>
