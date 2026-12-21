import { blocks, byKey, type Category } from '../content/blocks'

export interface ToolDef { id: string; name: string; hint: string; icon: string }
export const TOOLS: ToolDef[] = [
  { id: 'tool:wand', name: 'Editor Wand', hint: 'Right-click to open the editor', icon: 'wand' },
  { id: 'tool:paint', name: 'Paint Roller', hint: 'Right-click paints a block with the block in the next slot; left-click samples', icon: 'paint' },
  { id: 'tool:teleport', name: 'Blink Wand', hint: 'Right-click to jump to where you are looking', icon: 'blink' },
  { id: 'tool:link', name: 'Link Tool', hint: 'Click a button or lever, then the doors and lamps it should work', icon: 'link' },
  { id: 'tool:camera', name: 'Camera', hint: 'Right-click to take the game thumbnail', icon: 'camera' },
  { id: 'tool:stamp', name: 'Prefab Stamp', hint: 'Right-click to place a saved prefab', icon: 'stamp' },
]
export interface ItemInfo { id: string; name: string; cat: Category | 'Tools'; max: number; state: number; tool?: ToolDef }
export const STACK = 64
const info = new Map<string, ItemInfo>()
for (const b of blocks) {
  if (!b.id || b.key === 'lamp_off') continue
  info.set(b.key, { id: b.key, name: b.name, cat: b.cat, max: STACK, state: b.id << 6 })
}
for (const t of TOOLS) info.set(t.id, { id: t.id, name: t.name, cat: 'Tools', max: 1, state: 0, tool: t })
export const itemInfo = (id: string) => info.get(id)
export const ALL_ITEMS = [...info.values()]
export const CATEGORIES = ['All', 'Natural', 'Wood', 'Stone', 'Building', 'Glass', 'Enamel', 'Lights', 'Working', 'Tools'] as const
export const itemForState = (s: number) => { const b = blocks[s >> 6]; return b.key === 'lamp_off' ? 'lamp' : b.key }
export const stateForItem = (id: string) => (byKey.get(id)?.id ?? 0) << 6

/** Catalog search: every word must appear in the name, category or key. */
export function searchItems(q: string, cat: string): ItemInfo[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  return ALL_ITEMS.filter((i) => (cat === 'All' || i.cat === cat) && words.every((w) => `${i.name} ${i.cat} ${i.id}`.toLowerCase().includes(w)))
}
