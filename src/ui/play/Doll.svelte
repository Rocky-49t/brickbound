<script lang="ts">
  // The player, turning to follow the pointer.
  import { onMount } from 'svelte'
  import { cleanAvatar, type Avatar } from '../../content/avatar'
  import { Turntable } from '../../engine/render/studio'
  let { avatar, gear = [], w = 110, h = 160, spin = false }: { avatar: Avatar; gear?: string[]; w?: number; h?: number; spin?: boolean } = $props()
  let el: HTMLCanvasElement, t: Turntable | null = $state.raw(null)
  onMount(() => { t = new Turntable(el, cleanAvatar(avatar)); return () => { t?.dispose(); t = null } })
  $effect(() => { const g = [...gear]; t?.fig.dress(cleanAvatar(avatar), g) })
  function look(e: PointerEvent) { if (!t || spin) return; const r = el.getBoundingClientRect(); t.spin = Math.atan2(e.clientX - r.left - r.width / 2, 420) * 1.1; t.pitch = Math.atan2(e.clientY - r.top - r.height * 0.25, 420) }
</script>
<svelte:window onpointermove={look} />
<canvas bind:this={el} style="width:{w}px;height:{h}px" aria-hidden="true"></canvas>
<style>canvas { display: block; }</style>
