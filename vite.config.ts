import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vitest/config'
import { devBackend } from './tools/dev-backend.ts'

export default defineConfig(({ mode }) => ({
  base: '/brickbound/',
  resolve: { dedupe: ['three', 'svelte'] },
  plugins: [svelte({ onwarn: (w, next) => { if (!w.code.includes('deprecated')) next?.(w) } }), ...(mode === 'offline' ? [devBackend()] : [])],
  worker: { format: 'es' as const },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
  server: { port: 5173 },
  // Many tests drive vehicles for a minute of game time, which takes a few seconds on a slow computer.
  test: { include: ['tests/unit/**/*.test.ts'], testTimeout: 30000 },
}))
