<script lang="ts">
  // Waypoints as they show in the world: a coloured point with its name and distance, moved along with every picture.
  import { onMount } from 'svelte'
  import type { Game } from '../../game/game'
  import { hud } from '../../game/hud.svelte'
  let { game, zoom }: { game: Game; zoom: number } = $props()
  const list = $derived(hud.ways.filter((w) => !w.off)), newest = $derived(Math.max(0, ...list.map((w) => w.grave ?? 0)))
  const els = new Map<number, HTMLElement>(), hold = (e: HTMLElement, id: number) => { els.set(id, e); return { destroy: () => { els.delete(id) } } }
  onMount(() => {
    let raf = 0
    const said = new WeakMap<HTMLElement, string>()
    const loop = () => {
      raf = requestAnimationFrame(loop)
      const W = innerWidth, H = innerHeight, all = list.map((w) => ({ w, e: els.get(w.id), p: game.onScreen(w.x + 0.5, w.y + 1.1, w.z + 0.5) })), crowd = all.filter((a) => a.p).length > 7
      for (const { e, p } of all) {
        if (!e) continue
        if (!p || p[2] < 2.5 || p[0] < -80 || p[1] < -40 || p[0] > W + 80 || p[1] > H + 40) { if (e.style.display !== 'none') e.style.display = 'none'; continue }
        const near = Math.hypot(p[0] - W / 2, p[1] - H / 2) < 70, t = `${Math.round(p[2]).toLocaleString('en')} ${Math.round(p[2]) === 1 ? 'block' : 'blocks'}`
        e.style.display = ''; e.style.transform = `translate(${(p[0] / zoom).toFixed(1)}px, ${(p[1] / zoom).toFixed(1)}px)`; e.style.opacity = String(Math.min(1, (p[2] - 2.5) / 3) * (near ? 1 : 0.86)); e.classList.toggle('bare', crowd && !near && p[2] > 40)
        const s = e.lastElementChild!.lastElementChild as HTMLElement; if (said.get(s) !== t) { said.set(s, t); s.textContent = t }
      }
    }
    loop(); return () => cancelAnimationFrame(raf)
  })
</script>
<div class="ways" aria-hidden="true">{#each list as w (w.id)}<div class="w" use:hold={w.id} style="--c:{w.color};display:none">{#if w.grave}<svg viewBox="0 0 16 18" width={w.grave < newest ? 13 : 17}><path d="M2 17V7a6 6 0 0 1 12 0v10z" fill={w.color} stroke="#0c0e14" stroke-width="1.600" /><path d="M8 5v7M5.500 7.500h5" stroke="#0c0e14" stroke-width="1.700" /></svg>{:else}<i></i>{/if}<span><b>{w.name}</b><small class="num"></small></span></div>{/each}</div>
<style>
  .ways { position: absolute; inset: 0; overflow: hidden; pointer-events: none !important; } .w { position: absolute; left: 0; top: 0; width: 0; height: 0; will-change: transform; } i { position: absolute; width: 12px; height: 12px; margin: -6px; background: var(--c); transform: rotate(45deg); box-shadow: 0 0 0 2px rgba(12, 14, 20, 0.85); } svg { position: absolute; transform: translate(-50%, -50%); }
  span { position: absolute; top: 12px; transform: translateX(-50%); display: grid; justify-items: center; white-space: nowrap; color: #fff; line-height: 1.2; text-shadow: 0 1px 2px #000, 0 0 3px rgba(0, 0, 0, 0.8); } b { font-size: 0.82rem; font-weight: 650; } small { font-size: 0.74rem; opacity: 0.9; } .w:global(.bare) span { display: none; }
</style>
