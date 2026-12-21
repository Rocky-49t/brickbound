// Writes a contact sheet of every texture: npx tsx-free, run with `node tools/sheet.ts out.ppm`
import { writeFileSync } from 'node:fs'
import { createServer } from 'vite'
const v = await createServer({ server: { middlewareMode: true }, appType: 'custom', configFile: false })
const { paintTiles } = await v.ssrLoadModule('/src/content/textures.ts')
const t = paintTiles() as Uint8ClampedArray[], cols = 16, S = 3, W = cols * 34 * S / 2, rows = Math.ceil(t.length / cols), cell = 17 * S
const w = cols * cell, h = rows * cell, o = Buffer.alloc(w * h * 3, 40); void W
t.forEach((d, i) => { for (let y = 0; y < 16 * S; y++) for (let x = 0; x < 16 * S; x++) { const k = ((Math.floor(y / S) * 16) + Math.floor(x / S)) * 4, p = ((Math.floor(i / cols) * cell + y) * w + (i % cols) * cell + x) * 3, a = d[k + 3] / 255; for (let c = 0; c < 3; c++) o[p + c] = d[k + c] * a + 40 * (1 - a) } })
writeFileSync(process.argv[2], Buffer.concat([Buffer.from(`P6 ${w} ${h} 255\n`), o]))
await v.close()
