<script lang="ts">
  // One tooltip for the whole site: anything with data-tip shows its text after a moment.
  let text = $state(''), x = $state(0), y = $state(0), under = $state(false), el: Element | null = null, t = 0
  function hide() { clearTimeout(t); el = null; text = '' }
  function over(e: Event) {
    const n = (e.target as Element)?.closest?.('[data-tip]') ?? null
    if (n === el) return
    hide(); if (!n) return
    el = n; t = window.setTimeout(() => { if (!n.isConnected) return; const r = n.getBoundingClientRect(); under = r.top < 46; x = Math.max(70, Math.min(innerWidth - 70, r.left + r.width / 2)); y = under ? r.bottom + 7 : r.top - 7; text = n.getAttribute('data-tip') ?? '' }, e.type === 'focusin' ? 500 : 220)
  }
</script>
<svelte:window onpointerover={over} onfocusin={over} onpointerdown={hide} onscrollcapture={hide} onkeydown={hide} />
{#if text}<div class="t" class:under role="tooltip" style="left:{x}px;top:{y}px">{text}</div>{/if}
<style>.t { position: fixed; z-index: 200; transform: translate(-50%, -100%); background: var(--tip, #0d0f15); color: var(--tip-text, #fff); padding: 5px 10px; border-radius: var(--r-s); font-size: 0.84rem; font-weight: 550; pointer-events: none; max-width: 240px; text-align: center; box-shadow: 0 3px 10px rgba(0, 0, 0, 0.3); animation: in 0.09s ease-out; } .under { transform: translateX(-50%); } @keyframes in { from { opacity: 0; } }</style>
