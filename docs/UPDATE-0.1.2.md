# Brickbound Alpha v0.1.2: work list

Everything asked for in this update, split into items that can be ticked off. `[x]` means done and checked, `[ ]` open.
Notes under an item say how it was done or what to know about it.

## Performance and world
- [ ] P1 More performance (target: laptop, 4 GB RAM, Intel N150 integrated graphics)
- [x] W1 Fix vertical lines of sand on cliffs (images 3 and 4: sand columns down badlands terracotta, and stone/sand stripes on a desert bank)
  - dithered biome borders plus deep fill; cliffs now show rock, also in worlds of the second edition
- [x] W2 Terrain less smooth: more jagged/rough in height, mountains and shape
  - third edition of the generator: ridges, gullies, spurs, ledges; slider "Rough ground"
- [x] W3 Dead trees out of deserts, or incredibly rare
  - about 3 % of them are left
- [x] W4 New block as a transition layer between stone and deepslate, colour in the middle, good name
  - Duskstone, with Duskstone Brick
- [x] W5 Structures very slightly more common by default
  - about a tenth more
- [x] W6 Biomes a bit larger by default, customisable in world settings
  - 1.3 times, slider "Biome size"
- [x] W7 Oceans a bit more common and larger by default
  - sea share about 32 to 38 %, slider "Oceans"
- [x] W8 Explored map saves properly across sessions and loads efficiently
  - pictures are stored while playing, gaps are found and filled, overviews for far zoom, old pictures leave memory
- [x] W9 Entities (villagers!) must not vanish when you leave an area and come back, or after the game closes and resumes
- [x] W10 Rain, snow etc. must not go through blocks visually
  - height map of roofs around the camera; visible streaks, flakes and splashes

## Creatures, trading, riding
- [x] C1 Trading: right-click on villager must not open the browser menu
- [x] C2 Trading: remove the text of image 1 ("Every trade earns trust...")
- [x] C3 Villagers can walk through doors
- [x] C4 Riding: horse health and speed/jump stats above the hotbar
- [x] C5 Feeding heals the horse
- [x] C6 Better horse sounds
- [x] C7 Lying horse model (image 2: legs detached); check all other creatures for similar faults
- [x] C8 Eat, spyglass and other interactions while riding

## Fire, plants, survival
- [x] F1 Fire: set flammable blocks alight (wood, leaves, wool...), burns properly, put out by rain eventually
  - block `fire`, simulation in `src/sim/blaze.ts`, flint and steel, lava and embers light it, rule "Fire spreads"
- [x] F2 Tall grass looks like one tall plant, not two stacked short ones (both packs)
  - one picture 32 pixels high, cut in two
- [x] F3 Hunger too fast: compare with Minecraft hunger/saturation
  - costs were those of Minecraft; sprinting and jumping now cost a quarter less
- [x] F4 Health regeneration slightly too fast at full hunger: compare with Minecraft
  - healing at full hunger is slower and paid for in food
- [x] F5 Withering leaves sometimes drop saplings of that tree
  - also in creative worlds
- [x] F6 Gravestones: game setting at creation, on by default, survival. On death an unbreakable gravestone holds everything; right-click opens an inventory-like view with "collect all", items go back to their slots when free. Texture in both packs. Off = drop everything. Automatic map waypoints that can be deleted or toggled, telling the newest death from old ones. Vanishes when empty. Others may loot it.
  - block `grave`, rule "Gravestones"

## Looks
- [x] L1 Ultra Realistic: items blurry or undetailed
  - pictures drawn anew at four times the size with a surface per material (`content/hditems.ts`), and thicker, smoother models in the hand
- [x] L2 Ultra Realistic: block-breaking overlay more detailed
  - thin cracks that fork and splinter
- [x] L3 Ultra Realistic: moss golem and other creatures more HD
  - every creature is covered with its own stuff: rock and moss, fur, short hair, wool, feathers, scales, horn (`HIDE` in `creature.ts`)
- [x] L4 Particles more detailed than one solid colour
  - `src/game/particles.ts`: bits of the real texture, flames, smoke, glints, drops, hearts
- [x] L5 Axe and hoe face backwards in third person
- [x] L6 Sword blocking in first person should look like third person
- [x] L7 Sitting emote lowers the first-person camera
- [x] L8 A few new emotes
  - point, clap, spin, salute, shrug, laugh, flex, flip, lie down
- [x] L9 No avatar part may glow (Work Vest glows in the dark)
- [x] L10 Avatar glitches when shrunk far down (overlapping, twitching colours)
  - rounding in the shaders, far from the origin

## Building
- [ ] B1 Cut a small piece out of a block: choose whether a small block placed there is a separate small block or merges back into the big one
- [ ] B2 Place tiny signs and other special blocks (flags...) at small sizes
- [ ] B3 Sign types for every wood
- [x] B4 Signs: no browser right-click menu when the sign window opens
- [x] B5 Raft types for every wood; the current one becomes Oak Raft
- [x] B6 Raft paddles: no snapping, slower
- [ ] B7 Editor "Biome look": paint grass with the colour of other biomes
- [ ] B8 Editor Replace: drag an area, and choose "All" blocks to be replaced

## Loom and flags
- [ ] G1 Loom painting is laggy
- [ ] G2 RGB picker, and a tool to pick up colours already painted
- [ ] G3 No checkerboard under flags: exactly the painted colours
- [ ] G4 Easier to remove flags (e.g. Shift + left click anywhere on the flag), above all those on the floor

## Map, commands, chat
- [ ] M1 Remove "Unsaved changes"/"Saved" from the coordinates bar
- [ ] M2 Waypoints: custom RGB colour, on/off without deleting
- [ ] M3 Setting (on by default) to show waypoints in the world with colour, name and distance
- [ ] M4 Waypoints per player; share with one, several or all players
- [ ] M5 Place waypoints anywhere on the map
- [ ] M6 /tpbiome, /tpstructure etc: scroll through all options
- [ ] M7 /gamerule groups the rule commands (`/gamerule pvp true`)
- [ ] M8 Other command improvements
- [ ] M9 More emoji, from a database or list

## Moving
- [x] V1 Swimming under water slightly slower; wading much slower
- [x] V2 Swimming animation in third person flails, mostly going up or down
- [x] V3 Looking up or down while swimming moves you up or down
- [x] V4 Climbing a block takes several tries: jumping up against a block must just work
  - jumps lost height at low frame rates; the push against the block is kept in mid-air

## Inventory
- [ ] I1 Creative inventory opens with the search field focused
- [ ] I2 Creative "Armor and crafting": recipes hidden at the start
- [ ] I3 2:1 worlds: make as many items and blocks as possible available, all door and trapdoor types included

## Site
- [ ] S1 Admin can edit the changelog on the site (edit, add/remove points, text...)
- [ ] S2 This version is "Brickbound Alpha v0.1.2"

## Around it
- [ ] X1 Connect new features to the rest of the game (recipes, creative tabs, drops, sounds, commands, docs)
- [ ] X2 Fix anything else found on the way
- [ ] X3 Unit and browser tests, type check, build
- [ ] X4 Changelog, README, design document
- [ ] X5 Merge to main; say whether `setup.sql` must be run again

## Found on the way
