/** What changed in each version, newest first. Shown on the Changelog page, where the admin can rewrite it. */
export interface Release { name: string; date: string; intro: string; parts: [string, string[]][] }
/** An entry as the page shows it. `key` is the name it has in this file, or `own:…` for one written on the site; `after` is the entry it stands above. */
export interface Entry extends Release { key: string; own: boolean; edited: boolean; after?: string }
const line = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '')
/** Whatever was stored, as a proper entry: empty points and sections are left out. */
export function tidy(v: any): Release {
  const parts = (Array.isArray(v?.parts) ? v.parts : []).filter(Array.isArray).map(([t, l]: any[]): [string, string[]] => [line(t, 120), (Array.isArray(l) ? l : []).map((x: unknown) => line(x, 2000)).filter(Boolean)])
  return { name: line(v?.name, 120), date: line(v?.date, 60), intro: line(v?.intro, 2000), parts: parts.filter(([t, l]: [string, string[]]) => t || l.length) }
}
/** The entries of this file with what the admin changed on the site put over them. */
export function entries(saved: Record<string, any> = {}, base = CHANGELOG): Entry[] {
  const out: Entry[] = base.map((r) => { const s = saved[r.name], e = s && tidy(s); return e?.name ? { ...e, key: r.name, own: false, edited: true } : { ...r, key: r.name, own: false, edited: false } })
  for (const key of Object.keys(saved).filter((k) => k.startsWith('own:')).sort()) {
    const e = tidy(saved[key]), after = line(saved[key]?.after, 80); if (!e.name) continue
    // Above the version it was written on top of, and above anything else added there before.
    let i = out.findIndex((x) => x.key === after); if (i < 0) i = 0
    while (i > 0 && out[i - 1].own && out[i - 1].after === after) i--
    out.splice(i, 0, { ...e, key, own: true, edited: true, after })
  }
  return out
}
export const VERSION = 'Alpha v0.1.1'
export const CHANGELOG: Release[] = [
  {
    name: 'Brickbound Alpha v0.1.1', date: 'December 23, 2026',
    intro: 'Blocks of every size, a second edition of the generated worlds, trading and riding, flags you draw yourself, and a much lighter engine.',
    parts: [
      ['Tiny and giant building', [
        'Two new tools shrink and grow you, from a tenth of your size to four times as tall. Speed, reach, jumps, flight, what you hold and where you fit all change with you, and everyone sees it.',
        'Place blocks at a quarter, half, double or many times their usual size with [ and ], doors, stairs and lamps included, and put different sizes right next to each other.',
        'The Chisel cuts small pieces out of blocks and fills others in, in any mix of materials.',
        'Library pieces and your own copies can be placed smaller or larger in the editor.',
      ]],
      ['Generated worlds, second edition', [
        'Lakes, larger oceans with islands, coral reefs, kelp forests, jagged peaks and mushroom isles. There are 44 biomes now.',
        'Caves are linked by winding passages, and some open into the hillside.',
        'Dungeons come in seven kinds, from flooded cisterns to forges and archives, with hidden vaults. Mines have halls, shafts and galleries that bridge caves.',
        'New places to find: igloos, swamp huts, lighthouses, windmills, graveyards, stone circles, desert wells, sunken ruins, fossils and crystal geodes. Structures as a whole are rarer.',
        'Badlands towers vary in height, width and shape, forests have rocks and leaf litter, and Ashlands are rarer.',
        'Worlds made before this version keep their old land, so nothing changes around what you built.',
      ]],
      ['Survival and creatures', [
        'Villagers trade for Mosscoins. There are eight professions, and each opens up better offers as you trade.',
        'Tame horses and ride them, and win over wolves.',
        'Villagers sleep in their beds at night, and Moss Golems defend them.',
        'Swords can block, in both combat styles. World rules can switch it off.',
        'Torches and lamps shine in your hand and off hand.',
        'Leaves wither once their tree is gone, and grass spreads to the dirt beside it.',
        'Fewer hostile creatures at night. Chickens and ducks no longer fall in one hit, rabbits hop up blocks, and horses are bigger.',
      ]],
      ['Blocks and items', [
        'Flags in three sizes, hanging or lying flat. Draw your own at the loom or stack 17 patterns, save designs and use the ones others share, in any game.',
        'Wool, carpets and beds in 16 colors, TNT, double chests, candles, pots, chains, sponges, bouncy Gel Blocks, polished stone and weathered copper.',
      ]],
      ['Looks', [
        'Texture Packs in the options, with an ultra-realistic pack that also dresses the menus. Player-made packs may follow.',
        'Pixelated is the new default look. The old default is now called Smooth.',
        'Avatars and armor have far more detail, and tools and shields sit properly in the hand.',
        'An option lets grass run down the sides of hills.',
        'Fog in caves deepens gradually.',
      ]],
      ['Playing together', [
        'Emoji in chat, signs and messages: type :joy: or :fire:.',
        'A chat log for the whole game, behind a small button in the chat.',
        'Suggest ideas or report bugs from the pause menu or this page.',
        'New commands: /tpbiome, /tpstructure, /size and /leafdecay. /give, /fly, /heal and others can be used on other players.',
        '/fly works in survival, and you can sleep in creative.',
        'Worlds save by themselves, also when the last player leaves, so "Save now" is gone.',
      ]],
      ['Faster', [
        'Land that cannot be seen is no longer drawn, which more than halves the work in most places.',
        'Worlds open sooner: the land grows while the room is being opened, and mist lifts around you as the rest arrives.',
        'When a computer struggles, the game now finds out what holds it up and eases only that.',
      ]],
      ['Fixed', [
        'You can climb out of water again, lily pads float, and both people sit inside a raft.',
        'Names no longer end up on the wrong player when someone else takes over the room.',
        'Whispers say who they are from. Signs show their text right away, and floating text can be removed.',
        'Sprinting works whichever key you press first.',
        'Old messages no longer pop up when you switch to third person.',
        'Floating grass, stone columns in canyon walls, single water blocks, shipwrecks full of water on the beach, and dungeons hanging in caves.',
        'Coarse dirt, mud and similar blocks no longer turn a moment after you place them.',
        'The campfire flame, the top of cactus, the goat, and a black picture for new games.',
        '"Back" on a game’s page no longer throws you into the game, and the Play button no longer covers the rating.',
        'No black flash when the graphics adjust themselves.',
        'Joining a friend works on slow or busy computers, and a room can no longer split in two when its host is busy.',
      ]],
    ],
  },
  {
    name: 'Brickbound Alpha v0.1', date: 'December 22, 2026',
    intro: 'Survival, generated worlds and life-size blocks.',
    parts: [['Highlights', [
      'Survival with mining, crafting, farming, armor, bows and creatures.',
      'Endless generated worlds with caves, ores, villages and a map.',
      'One-metre blocks, a new inventory, reviews, player profiles, interface styles and a two-player test mode.',
      'Before that, the first version brought games, avatars, friends and the in-game editor.',
    ]]],
  },
]
