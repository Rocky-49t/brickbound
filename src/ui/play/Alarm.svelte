<script lang="ts">
  // What everybody sees while a nuclear bomb falls or counts down nearby.
  import { hud } from '../../game/hud.svelte'
  let { a }: { a: NonNullable<typeof hud.alarm> } = $props()
  const turn = $derived(((a.angle - hud.heading + 540) % 360) - 180)
</script>
<div class="alarm num" class:in={a.inside} role="alert" aria-live="assertive">
  <svg viewBox="-12 -12 24 24" aria-hidden="true"><circle r="11.5" fill="#ffd23c" /><g fill="#14161c">{#each [0, 120, 240] as d}<path d="M0 0 L-5 -8.66 A10 10 0 0 1 5 -8.66 Z" transform="rotate({d})" />{/each}</g><circle r="3.2" fill="#ffd23c" /><circle r="2" fill="#14161c" /></svg>
  <div><b>{a.name} {a.lies ? 'counts down' : 'is falling'}</b>
    <span><i style="transform:rotate({turn}deg)" aria-hidden="true">↑</i>{a.far.toLocaleString('en')} blocks away. {a.safe ? 'It does no damage in this world.' : a.inside ? 'You are in its reach: get behind rock, or underground!' : 'You are out of its reach.'}</span></div>
  <strong aria-label="{a.left} seconds left">{a.left}</strong>
</div>
<style>
  .alarm { position: absolute; top: 74px; left: 50%; transform: translateX(-50%); z-index: 27; display: flex; align-items: center; gap: 14px; padding: 9px 18px 9px 11px; color: #fff; background: rgba(28, 22, 10, 0.88); border: 2px solid #ffd23c; border-radius: var(--r); pointer-events: none !important; max-width: min(640px, 92%); } .in { background: rgba(96, 14, 10, 0.92); border-color: #ff5a46; animation: throb 1s infinite; }
  svg { width: 40px; height: 40px; flex: none; } div div { display: grid; gap: 1px; } b { font-size: 1.05rem; } span { font-size: 0.88rem; color: #ffe9c4; } i { display: inline-block; font-style: normal; font-weight: 800; margin-right: 6px; } strong { font-size: 2.1rem; line-height: 1; min-width: 2ch; text-align: right; }
  @keyframes throb { 50% { border-color: #ffd23c; } }
</style>
