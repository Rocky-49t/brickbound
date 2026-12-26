<script lang="ts">
  // How a nuclear bomb goes off, and how far it reaches. The bench and the window of a finished bomb share it.
  import { burstOf, MODES, RANGE, ringsOf, tidyNuke, type Nuke } from '../../weapons/nuke'
  let { n, put, off = false }: { n: Nuke; put: (o: Partial<Nuke>) => void; off?: boolean } = $props()
  const r = $derived(RANGE[n.mode]), b = $derived(burstOf(n)), rings = $derived(ringsOf(n)), most = $derived(Math.max(...rings.map((q) => q[1])) * 1.06), at = $derived(n.mode === 'a' ? 'blocks up' : n.mode === 'b' ? 'blocks down' : 'seconds')
  const pick = (m: Nuke['mode']) => put({ ...tidyNuke({ ...n, mode: m, at: RANGE[m][3] }) })
</script>
<div class="set">
  <div class="part"><b>Goes off</b><div class="opts" role="group" aria-label="Goes off">{#each MODES as [k, t]}<button class="btn small" class:on={n.mode === k} aria-pressed={n.mode === k} disabled={off} onclick={() => pick(k)}>{t}</button>{/each}</div><small>{MODES.find((m) => m[0] === n.mode)?.[2]}.</small></div>
  {#if n.mode !== 'g'}<label class="n"><span>{n.mode === 't' ? 'After' : 'At'}</span><input type="range" min={r[0]} max={r[1]} step={r[2]} value={n.at} disabled={off} oninput={(e) => put({ at: +e.currentTarget.value })} /><b class="num">{n.at} {at}</b></label>{/if}
  <label class="check"><input type="checkbox" checked={n.chute} disabled={off} onchange={(e) => put({ chute: e.currentTarget.checked })} /><span>Parachute<small>Falls slowly, so that whoever dropped it can get away. It is easier to shoot down.</small></span></label>
  <div class="reach"><svg viewBox="{-most} {-most} {most * 2} {most * 2}" role="img" aria-label="How far it reaches">{#each rings as [, q, c]}<circle r={q} fill={c} fill-opacity="0.17" stroke={c} stroke-width={most * 0.014} />{/each}<rect x={-most * 0.01} y={-most * 0.02} width={most * 0.02} height={most * 0.03} fill="currentColor" /></svg>
    <ul class="num">{#each rings as [t, q, c]}<li><i style="background:{c}"></i><span>{t}</span><b>{Math.round(q * 2)} wide</b></li>{/each}
      <li><i class="dust"></i><span>Fallout</span><b>{b.dust < 0.3 ? 'little' : b.dust < 0.7 ? 'some' : b.dust < 1 ? 'a lot' : 'very much'}</b></li>
      {#if b.pulse}<li><i class="pulse"></i><span>No current for {Math.round(b.dark)} seconds</span><b>{Math.round(b.pulse * 2)} wide</b></li>{/if}</ul></div>
</div>
<style>
  .set { display: grid; gap: 13px; } .part { display: grid; gap: 6px; } small { color: var(--dim); } .check small { display: block; } .opts { display: flex; flex-wrap: wrap; gap: 6px; } .on { outline: 2px solid var(--brand); outline-offset: -2px; } .n { display: grid; grid-template-columns: 44px 1fr 118px; gap: 10px; align-items: center; }
  .reach { display: grid; grid-template-columns: 150px minmax(0, 1fr); gap: 16px; align-items: center; background: var(--bg-2); border-radius: var(--r-s); padding: 10px 14px; } svg { width: 150px; height: 150px; } ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 5px; font-size: 0.89rem; } li { display: grid; grid-template-columns: 12px minmax(0, 1fr) auto; gap: 8px; align-items: center; } li i { width: 12px; height: 12px; border-radius: 3px; } .dust { background: #96e848; } .pulse { background: #6db7ff; }
  @media (max-width: 560px) { .reach { grid-template-columns: 1fr; justify-items: center; } }
</style>
