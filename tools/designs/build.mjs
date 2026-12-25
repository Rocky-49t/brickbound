// Turns the drawings in this folder into blueprint files: node tools/designs/build.mjs [name]
import { mkdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'vite'

const only = process.argv.slice(2), root = new URL('../../', import.meta.url).pathname
const vite = await createServer({ root, configFile: false, base: '/', server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error' })
try {
  const { DESIGNS } = await vite.ssrLoadModule('/tools/designs/index.ts'), { make } = await vite.ssrLoadModule('/tools/designs/kit.ts'), { writeBrick, countOf } = await vite.ssrLoadModule('/src/game/editor/brick.ts')
  mkdirSync(root + 'blueprints', { recursive: true })
  for (const d of DESIGNS) {
    if (only.length && !only.includes(d.file)) continue
    const clip = make(d), s = writeBrick({ name: d.name, text: d.text, clip }); writeFileSync(`${root}blueprints/${d.file}.brick`, s)
    console.log(`${d.file}.brick  ${clip.size.join(' × ')}  ${countOf(clip).toLocaleString('en')} blocks  ${(s.length / 1024).toFixed(0)} KB`)
  }
} finally { await vite.close() }
