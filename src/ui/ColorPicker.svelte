<script lang="ts">
  /** Any colour: a field of light and strength, a strip of hues, and the numbers for red, green and blue. */
  let { value = $bindable('#ffffff'), change, label = 'Color' }: { value: string; change?: (hex: string) => void; label?: string } = $props()
  const parse = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) || 0) as [number, number, number], hex = (c: number[]) => '#' + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')
  const toHsv = ([r, g, b]: number[]): [number, number, number] => { const m = Math.max(r, g, b), d = m - Math.min(r, g, b), h = !d ? 0 : m === r ? ((g - b) / d + 6) % 6 : m === g ? (b - r) / d + 2 : (r - g) / d + 4; return [h * 60, m ? d / m : 0, m / 255] }
  const toRgb = ([h, s, v]: number[]) => [5, 3, 1].map((n) => { const k = (n + h / 60) % 6; return (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255 })
  // Grey has no hue of its own, so the hue last chosen is remembered.
  let hsv = $state<[number, number, number]>([0, 0, 1]), box = $state<HTMLElement>(), typed = $state<string | null>(null)
  $effect(() => { if (hex(toRgb(hsv)) !== value && /^#[0-9a-f]{6}$/i.test(value)) { const n = toHsv(parse(value)); hsv = [n[1] ? n[0] : hsv[0], n[1], n[2]] } })
  const rgb = $derived(parse(value)), put = (h: string) => { value = h; change?.(h) }, turn = (n: [number, number, number]) => { hsv = n; put(hex(toRgb(n))) }
  const at = (e: PointerEvent) => { const r = box!.getBoundingClientRect(); turn([hsv[0], Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), 1 - Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))]) }
  const keys = (e: KeyboardEvent) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (!d) return; e.preventDefault(); const k = e.shiftKey ? 0.1 : 0.02; turn([hsv[0], Math.max(0, Math.min(1, hsv[1] + d[0] * k)), Math.max(0, Math.min(1, hsv[2] + d[1] * k))]) }
  const write = (s: string) => { typed = s; const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(s.trim()); if (m) put('#' + (m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1]).toLowerCase()) }
</script>
<div class="cp" role="group" aria-label={label}>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div class="field" bind:this={box} style="--h:{hsv[0]}" role="slider" tabindex="0" aria-label="Strength and lightness" aria-valuenow={Math.round(hsv[2] * 100)} aria-valuetext="{Math.round(hsv[1] * 100)}% strong, {Math.round(hsv[2] * 100)}% light" onkeydown={keys} onpointerdown={(e) => { try { box!.setPointerCapture(e.pointerId) } catch { /* a test pointer */ } at(e) }} onpointermove={(e) => { if (e.buttons & 1) at(e) }}><i style="left:{hsv[1] * 100}%;top:{(1 - hsv[2]) * 100}%;background:{value}"></i></div>
  <input class="hue" type="range" min="0" max="359" value={hsv[0]} oninput={(e) => turn([+e.currentTarget.value, hsv[1], hsv[2]])} aria-label="Hue" />
  <div class="nums">{#each ['R', 'G', 'B'] as l, i}<label>{l}<input type="number" min="0" max="255" value={rgb[i]} oninput={(e) => { const c = [...rgb]; c[i] = +e.currentTarget.value || 0; put(hex(c)) }} /></label>{/each}<label class="hex">Hex<input type="text" value={typed ?? value} maxlength="7" spellcheck="false" oninput={(e) => write(e.currentTarget.value)} onblur={() => (typed = null)} /></label></div>
</div>
<style>
  .cp { display: grid; gap: 9px; } .field { position: relative; height: 130px; border-radius: 6px; cursor: crosshair; touch-action: none; background: linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(var(--h) 100% 50%)); } .field i { position: absolute; width: 16px; height: 16px; margin: -8px 0 0 -8px; border-radius: 50%; border: 2px solid #fff; box-shadow: 0 0 0 1.5px rgba(0, 0, 0, 0.6); pointer-events: none; }
  .hue { appearance: none; width: 100%; height: 16px; margin: 0; border-radius: 6px; background: linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00) !important; cursor: pointer; } .hue::-webkit-slider-thumb { appearance: none; width: 10px !important; height: 22px !important; margin-top: -3px !important; border-radius: 4px; background: #fff !important; border: 0; box-shadow: 0 0 0 2px rgba(0, 0, 0, 0.55) !important; } .hue::-moz-range-thumb { width: 10px; height: 20px; border-radius: 4px; background: #fff; border: 0; box-shadow: 0 0 0 2px rgba(0, 0, 0, 0.55); }
  .hue::-webkit-slider-runnable-track { background: none !important; height: 16px !important; box-shadow: none !important; border: 0; } .hue::-moz-range-track, .hue::-moz-range-progress { background: none; } .nums { display: grid; grid-template-columns: repeat(3, 1fr) 1.5fr; gap: 6px; } label { display: grid; gap: 2px; font-size: 0.78rem; color: var(--soft); } .nums input { min-height: 32px !important; padding: 4px 6px !important; min-width: 0; -moz-appearance: textfield; } .nums input::-webkit-inner-spin-button { display: none; }
</style>
