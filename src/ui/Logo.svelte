<script lang="ts">let { size = 34, word = true }: { size?: number; word?: boolean } = $props()</script>
<span class="logo" style="--s:{size}px">
  <svg viewBox="0 0 20 24" height={size} aria-hidden="true"><g fill="var(--brand)"><rect x="0" y="0" width="9" height="4" rx="1" /><rect x="0" y="10" width="7" height="4" rx="1" /><rect x="14" y="5" width="6" height="4" rx="1" /><rect x="14" y="15" width="6" height="4" rx="1" /><rect x="0" y="20" width="9" height="4" rx="1" /></g><g fill="var(--brand-2)"><rect x="10" y="0" width="7" height="4" rx="1" /><rect x="0" y="5" width="5" height="4" rx="1" /><rect x="8" y="10" width="9" height="4" rx="1" /><rect x="0" y="15" width="5" height="4" rx="1" /><rect x="10" y="20" width="7" height="4" rx="1" /></g></svg>
  {#if word}<span class="w">Brickbound</span>{/if}
</span>
<style>
  .logo { display: inline-flex; align-items: center; gap: calc(var(--s) * 0.3); }
  .w { font-weight: 900; font-size: calc(var(--s) * 0.72); letter-spacing: -0.035em; line-height: 1; }
</style>
