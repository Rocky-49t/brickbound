<script lang="ts">
  import { cleanAvatar, type Avatar } from '../content/avatar'
  let { avatar, size = 40 }: { avatar: Avatar | null | undefined; size?: number } = $props()
  let src = $state('')
  $effect(() => { const a = cleanAvatar(avatar); let on = true; void import('../engine/render/studio').then((m) => { if (on) src = m.portrait(a) }); return () => { on = false } })
</script>
<span class="f" style="width:{size}px;height:{size}px">{#if src}<img {src} alt="" width={size} height={size} />{/if}</span>
<style>.f { display: inline-block; flex: none; border-radius: 24%; background: linear-gradient(160deg, var(--card-2), var(--line)); overflow: hidden; } img { display: block; }</style>
