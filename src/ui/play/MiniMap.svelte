<script lang="ts">
  import { onMount } from 'svelte'
  import type { Game } from '../../game/game'
  import { app } from '../app.svelte'
  import { drawMarks, drawPeril } from './marks'
  let { game }: { game: Game } = $props()
  let el: HTMLCanvasElement
  const size = $derived(Math.round(150 * app.settings.minimapSize))
  onMount(() => {
    const t = setInterval(() => {
      const d = Math.min(2, devicePixelRatio), W = Math.round(size * d), g = el.getContext('2d')!, b = game.body, turn = app.settings.minimapNorth ? 0 : game.yaw, z = (1.1 * d) / game.scale
      if (el.width !== W) el.width = el.height = W
      g.fillStyle = '#20242f'; g.fillRect(0, 0, W, W)
      game.map.draw(g, W, W, b.x, b.z, z, turn); drawPeril(g, W, W, b.x, b.z, z, turn, game, d, game.nuke.aim); drawMarks(g, W, W, b.x, b.z, z, turn, game.marks(), { clamp: true, k: d })
    }, 110)
    return () => clearInterval(t)
  })
</script>
<div class="mm"><canvas bind:this={el} style="width:{size}px;height:{size}px" aria-label="Minimap"></canvas>{#if app.settings.minimapNorth}<b>N</b>{/if}</div>
<style>.mm { position: relative; border-radius: var(--r-s); overflow: hidden; border: 3px solid rgba(13, 15, 21, 0.75); pointer-events: none !important; } canvas { display: block; } b { position: absolute; top: 1px; left: 50%; transform: translateX(-50%); color: #fff; font-size: 0.72rem; text-shadow: 0 1px 2px #000; }</style>
