<script lang="ts">
  // The nuclear bomb under the vehicle one sits in, and whether there is time to get away.
  import { hud } from '../../game/hud.svelte'
  import { itemInfo } from '../../game/items'
  import Item from './Item.svelte'
  let { s, keys }: { s: NonNullable<typeof hud.slung>; keys: string } = $props()
  const close = $derived(s.armed && s.far < s.reach)
</script>
<div class="slung num" class:hot={s.armed} class:close role="status">
  <Item id={s.id} n={1} size={26} /><b>{itemInfo(s.id)?.name}{s.n > 1 ? `, and ${s.n - 1} more` : ''}</b><em>{s.armed ? 'ARMED' : 'safe'}</em>
  {#if s.armed && hud.drive?.lead}<span>{close ? `Too close: goes off ${s.far} blocks away, reaches ${s.reach}` : `Goes off ${s.far} blocks away`}</span>{/if}
  <small>{keys} to {s.armed ? 'change' : 'arm it'}</small>
</div>
<style>
  .slung { display: flex; align-items: center; gap: 10px; padding: 3px 12px 3px 7px; background: var(--hud, rgba(13, 15, 21, 0.68)); color: #fff; border-radius: var(--r-s); font-size: 0.88rem; pointer-events: none !important; } em { font-style: normal; font-weight: 700; color: #9fe3b4; } .hot em { color: #ffd23c; } .close { background: rgba(110, 22, 14, 0.86); } small { color: #c4ccdb; }
</style>
