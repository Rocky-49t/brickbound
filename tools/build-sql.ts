// Combines the schema with the shop catalog: node tools/build-sql.ts
import { readFileSync, writeFileSync } from 'node:fs'
import { PARTS } from '../src/content/avatar.ts'
const rows = PARTS.map((p) => `  ('${p.id}', ${p.price})`).join(',\n')
writeFileSync(new URL('../supabase/setup.sql', import.meta.url), readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8') +
  `insert into bb.catalog (id, price) values\n${rows}\non conflict (id) do update set price = excluded.price;\n\nnotify pgrst, 'reload schema';\nselect 'Brickbound is ready' as status;\n`)
