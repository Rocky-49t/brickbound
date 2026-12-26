# Brickbound: design and roadmap

Brickbound is a browser-based voxel platform for groups of friends: a game hub wrapped around a building game, an in-browser world editor, and a survival mode with generated worlds. All names, art, sounds and code are original. This document explains how it is designed and why.

**Target hardware:** a laptop with integrated graphics and 4 GB of memory should hold at least 30 fps on Medium.

---

## 1. Decisions

| Area | Decision |
|---|---|
| Stack | TypeScript (strict), Three.js on WebGL2 with custom voxel shaders, Svelte 5, Vite |
| Backend | Supabase: Postgres, Auth and Realtime. All data access goes through checked SQL functions |
| Live play | Peer to peer (WebRTC) with an invisible, automatic host and automatic handover |
| Block size | 1 m by default. A 0.5 m "2:1" scale stays available as an experimental, creative-only option |
| World | Streamed in 32×32 columns, 384 blocks tall, infinite or limited (256 to 8,192 blocks), sea level at 128 |
| World types | Superflat, and Standard with biomes, caves, ores, rivers and structures |
| Game modes | Creative and Survival, changeable per player with `/gamemode` |
| Saves | Only the difference from the generated world is stored, plus chests, mobs and each player's progress |
| Art and sound | Original 16×16 pixel art and synthesised sound, all produced by code |
| Machines | A few general parts that make ordinary blocks move, instead of finished vehicles as items |
| Physics | Rapier (WebAssembly) for collisions, loaded only when something first moves; all other forces are our own |
| Input | Keyboard and mouse |

**Not in this version, with room left for them:** experience and levels (a different upgrade system is planned), enchanting, potions, other dimensions, scripting, player-made texture packs, voice chat, touch and gamepad.

---

## 2. Rooms that are always open

1. Every game is always listed and always has a working Play button.
2. Play asks the database for the room's **host lease**. If nobody holds it, that browser quietly takes it and loads the latest save. Otherwise it connects to whoever does.
3. Claiming is one atomic database call, so two people can never both win. The host renews the lease every few seconds.
4. Everyone in a room holds the full saved state. If the host leaves or crashes, another player claims the lease and play continues within seconds.
5. When the last player leaves, the world is saved and the room sleeps. Nothing simulates while a room is empty.

Networks that block direct connections fall back to a Supabase Realtime relay at a lower update rate. Saves are only accepted from a player who holds the lease and may build. The host's browser is in charge of the simulation, so the design assumes friends rather than strangers; version rollback covers accidents.

---

## 3. World engine

### Streaming
- The world is a set of **columns**, each 32×32 blocks and 12 chunks tall. Columns are generated in background workers, nearest first, then the saved edits are laid on top.
- Chunks made of one material share a single array, so open sky and superflat ground cost nothing.
- The host also keeps a small area loaded around every other player, so mobs, water and crops work wherever people are.
- Coordinates are drawn relative to a moving origin, so nothing jitters far from the centre.

### Light and meshes
- Sky and lamp light flood through the world with 31 levels, two levels per metre. Light is worked out per column on arrival and joined at the edges.
- Faces are merged where possible. Each chunk also records which of its sides can see each other; the renderer walks that graph from the camera, so caves under your feet are not drawn while you stand in a field.
- Faces are sorted by direction, so only those that can face the camera are sent to the graphics card, and chunks hidden behind others are found with occlusion queries and left out.
- A placed or broken block rebuilds its own chunk first and shows it at once. Chunks where only the light changed follow.
- Grass, leaves and water take their colour from a map of the local climate, so biomes blend into one another.

### Blocks of other sizes
A cell can hold a grid of small blocks, down to a sixteenth of a metre, each with its own material and shape. Whole cells stay as cheap as before; only split cells carry extra data, which travels and saves with the world. Large blocks fill many cells and look like one.

### Opening a world
One database call asks for the room and brings the save along. The land starts to grow at the same time, around where the player last stood. The game opens as soon as the nearest land is drawn, and mist covers the rest until it has arrived.

### Fluids
Water spreads 7 blocks, lava 3, both fall, and two water sources make a third. Lava touching water makes stone, cobble or obsidian. Flow is on by default and can be switched off per world or by command.

### Save size
A save is a list of changed cells, run-length encoded and compressed, plus chests, creatures near players and each player's progress. Land that nobody has touched is never stored, so exploring adds nothing except a few bytes for the map.

---

## 4. Generation: the Standard world

A world is fully determined by its seed and settings, so every player builds the same terrain on their own machine and only edits travel over the network.

**Shape.** Continents, erosion and ridges are separate low-frequency noises combined through splines, giving oceans, coasts, plains, rolling hills, plateaus, cliffs and several kinds of mountain. A 3D density field on top adds overhangs, arches and floating ledges in the wilder areas. Rivers follow the zero line of their own noise and cut valleys to the sea.

**Biomes** come from temperature, humidity, height and rarity:

| Climate | Biomes |
|---|---|
| Any | Lakes, coral reefs and kelp forests, mushroom isles, jagged peaks |
| Cold | Snowy plains, snowy pines, snowy grove, glacier, snowy peaks, frozen sea and rivers, snowy beach |
| Cool | Pine forest, redwoods, maple forest, lavender highlands, moorland, windswept hills, alpine meadow, stony peaks and shores |
| Mild | Plains, flower fields, oak forest, birch forest, walnut wood, cherry grove, rivers and beaches |
| Warm | Savanna, scrubland, jungle, swamp, palm beach, warm sea |
| Hot | Desert, oasis, badlands, wooded mesa, ashlands |

**Editions.** The generator has a version number that is stored with each world. Worlds made with an earlier edition keep using it, so their land never changes under what people built.

**Underground.** Large chambers, winding tunnels, passages that link them, flooded caves and ravines. Below y 48 stone gives way to deepslate, and the lowest levels hold lava lakes. Ores: coal, copper, iron, gold, azurite, diamond, and the original **Emberite**, which forms beside deep lava and makes tools that smelt what they mine. Sulfur, bauxite and large fields of oil shale feed the machines; in worlds made before they existed, they only lie deep under columns that nobody has changed or seen.

**Structures**, each with its own switch: villages in five regional styles, ruins and watchtowers, desert and jungle temples, mines with halls and galleries, seven kinds of dungeon, shipwrecks, camps, igloos, swamp huts, lighthouses, windmills, graveyards, stone circles, desert wells, sunken ruins, fossils and crystal geodes. Dungeons are only placed where solid rock surrounds them.

**Controls at creation:** seed, world size, temperature, humidity, biome size, a frequency slider per biome, mountain height, hilliness, drama (cliffs and overhangs), sea level, rivers, caves, ore richness, tree density and structure rarity, with a live preview map.

---

## 5. Survival

- **Numbers follow the familiar block-survival conventions**: 20 health, 20 hunger with saturation, matching mining times by tool type and tier, 10-second smelting, tool durability and armour reduction.
- **Crafting:** 2×2 by hand, 3×3 at a crafting table, furnace smelting, and a searchable recipe book that fills the grid.
- **Tools and gear:** wood, stone, copper, iron, gold, diamond and Emberite tiers for pickaxe, axe, shovel, hoe and sword; bow and arrows; shield; four armour slots; shears, buckets, fishing rod, flint and steel.
- **Living:** farming, bone meal, animal breeding, cooking, fishing, beds that skip the night and set your spawn, chests and barrels, repair by combining, and **rafts** and cloth gliders to get around.
- **Trading:** villagers of eight professions buy and sell for Mosscoins, with better offers the more you trade.
- **World settings and commands:** health, hunger, difficulty (Peaceful to Hard), keep inventory, player combat, mob spawning, day length, flowing fluids, combat style (modern cooldown or classic).
- **Progress is saved with the world, per player**: position, health, hunger, inventory, armour, spawn point, waypoints and explored map.
- **Fire** (`src/sim/blaze.ts`) burns what is flammable, spreads by chance to its neighbours, and dies out for want of fuel or in rain. How many blocks burn at once is limited, and a world rule stops the spreading.
- **Gravestones** hold what a player carried and which slot it was in. They cannot be broken, anyone can open them, and they vanish when empty.

### Creatures
Roughly twenty original blocky designs, simulated by the host.

- **Passive:** cow, sheep, pig, chicken, rabbit, horse, duck, fish, villager.
- **Neutral:** wolf, bear, goat, boar, moss golem.
- **Hostile:** Rotter (shambles, burns in daylight), Rattler (archer), Fizzler (sneaks up and bursts), Skitter (climbs walls), Mirewight (swamps and rivers), Ashling (throws embers in the ashlands and deep caves), Hollow (rare; hates being looked at).

Horses and wolves can be tamed, and horses ridden. Villagers sleep in beds, and moss golems defend them. They all path around cliffs, water and lava, flee when hurt, call for help, seek shade, react to noise and held food, fight each other, and sleep at night where that fits.

---

## 6. Building and the editor

- The editor works live with others in the room or alone, and every operation can be undone.
- **New tools:** replace several blocks with several others, paths and roads that follow the ground, curved lines and arches, biome brushes, gradient fills, and air as a material for carving.
- **Asset library:** more than 200 built-in models at 1:1 scale: trees, plants, rocks and mountains, houses, shops, roads, towers, street furniture, and vehicles and contraptions that work. They can be rotated, mirrored, recoloured by replacing blocks, and scattered with random rotation and variation.
- **Any size:** blocks from a quarter to sixteen times the usual size, a chisel for small pieces, tools that shrink or grow the player, and library models that can be scaled.
- **Flags** are drawn by players at a loom, from free drawing and stacked patterns. A design is stored in the item itself, so it works in every game.
- **Joining:** a small piece of the same material, put into a gap that was cut out of a block, becomes part of that block again. Crouching keeps it separate.
- **2:1 worlds** offer everything creative worlds do: doors and trapdoors of every wood and beds in every colour have versions made of half-metre blocks, and creatures, riding and shots are scaled to match.
- **Scale conversion:** owners can turn a 2:1 game into a 1:1 copy, either shrunk to keep its size in metres or kept block for block. The original is not touched.

---

## 7. Machines and vehicles

The full plan is in [`UPDATE-0.2.md`](UPDATE-0.2.md). In short:

- **Moving things keep their blocks in the same world.** A strip far outside the reachable land holds them, each in a place of its own, so editing, light, meshes, chests and small blocks work on a vehicle as they do anywhere else. A position and a rotation say where that place appears. Large turning parts are pieces of their own that hang on the vehicle at an exact angle.
- **Helm.** It collects what is built onto it, up to 32,000 blocks and 160 across, and leaves natural ground, roads and whatever the Glue Brush has parted. Setting it down turns everything into ordinary blocks again, lined up with the land.
- **Behaviour comes from the blocks:** weight and its center, the water a hull keeps out (every room has the lowest edge over which water could enter), wings, balloons over hot air, wheels, and blades on hubs. A steadying help in three steps makes home-made vehicles drivable.
- **The driver's computer moves the vehicle,** and the host moves what nobody drives and settles items, fuel and damage. If the driver vanishes, planes glide down, airships sink slowly and cars brake. Only who may build may drive.
- **Signals** are numbers from −100 to 100 in 20 steps a second. They run through colored cables, bundles, links and radios. One logic block and one sensor have settings in place of many separate blocks. Networks are found once and worked out again only where something changed.
- **Power** is turning (shafts and gearboxes) or current (cables and batteries). On vehicles of up to 400 blocks everything reaches everything by itself, larger ones need lines and pipes.
- **Movers** (piston, slider, hinge, hub) carry glued blocks smoothly, along with whoever stands on them, and stop when something is in the way.
- **Damage:** a hard crash breaks blocks of the vehicle, never the land. What is no longer joined falls off. The wrench remembers what is gone. Hits wear a block down by its toughness and show as cracks before it breaks.
- **Wheels** count the height of a step from the ground the vehicle stands on. Size 1.75 and up gets over two blocks, smaller ones over one, and whatever is higher is a wall.
- **Under water and in the air:** ballast tanks trim a closed hull, a hub that points up is a rotor, and jets push the way they face. An autopilot flies routes from the map.
- **Automation:** things on belts are kept as positions along a line, so hundreds of them cost little. Chutes sort, and one mechanical arm does whatever the tool in it can do. Area Keepers keep some land awake, up to a number the owner sets.
- **Every library machine is a test:** a program places it, runs it without a screen and checks that it does its job.

---

## 8. Weapons

- **General parts instead of a list of weapons.** A breech recognizes the tube of blocks before it: length, width and material give speed, spread and how much powder it can stand. A shell is five choices (size, filling, fuse, drive, guidance), which makes everything from a solid shot to a torpedo. A gun is seven choices, and its look, weight, kick and spread follow from them.
- **Designs are items.** The choices are written into the item's name, so they stack, trade and save like anything else. An account can keep designs for all its games.
- **Flight.** Shells and bullets take time to arrive and fall on the way. Everyone moves them by the same rules, and the host alone decides what they hit and what that does.
- **Turrets** are a gun mount with a targeting block. Rules of the world decide what weapons can hurt and what turrets shoot at. Players are only hurt where players can hurt each other, and blocks only break where explosions break blocks.
- **Nuclear bombs** (`nuke.ts`, `nukes.ts`, `crater.ts`) are designs as well: kind, when it goes off, and a parachute. The land is measured right before the blast, so the floor of a crater is a bowl only in the middle and follows hills, cliffs and the seabed towards its rim; what is steeper than loose earth holds slides down, and water runs in no higher than the lowest land around. Land that stands high gives shelter to what is behind it. Damage is one curve over distance, compared with how strong each block is, so materials, distance and depth decide what stands. The host sends the crater as one packed change instead of thousands of single ones, and saves the world right before. Land that nobody has loaded is made first, a few columns at a time.
- **Uranium in older worlds** follows the same rule as the ores of v0.2: only land that nobody has touched gets it. The rule for nuclear bombs is off where a world has never heard of it.
- **Fallout** is a list of zones with an age, a wind and a strength, not blocks. Everyone works out the same dose from it.

---

## 9. Map and waypoints

A full-screen map and an optional minimap show the ground you have personally explored. Waypoints are private, can be sent to another player, and appear on the map and compass. The map and player markers are world settings, also available as commands.

---

Waypoints have a colour of their own, can be hidden without being deleted, and are drawn in the world as points with a name and distance (a setting, on by default). Gravestones add one by themselves; the latest differs from older ones.

## 10. Interface

- **Five styles**, each in dark and light, applied to the site and the in-game interface alike: Pixelated (default), Smooth, Glass, Blueprint and Toybox.
- The inventory follows the familiar layout: icon tabs in one row, items above, hotbar below, delete slot at the bottom right, and a survival view with armour, avatar and crafting.
- The interface scales to the window, so nothing is cut off outside full screen.
- **Texture packs:** the built-in pixel art, and an ultra-realistic pack whose colours, relief and shine are drawn by code in the browser and kept there. It also dresses the in-game menus.
- **Suggestions and bug reports** from players go to a list that only the admin can see.
- **Players page:** everyone who has joined, with search, avatar and join date. Games, players and profiles have their own pages.

---

## 11. Rendering

Low, Medium (default), High and Ultra presets, plus individual switches: shadows, clouds (blocky, layered or soft), bloom, ambient occlusion, light shafts, water quality, saturation, view distance and automatic easing, which measures whether the graphics card or the processor is behind and relieves that one. Every effect can be turned off.

---

## 12. Two-player test mode

An admin can open any game as two players at once, side by side or stacked. The second seat is a temporary test player with its own real network connection, so each panel shows exactly what a separate person would see.

---

## 13. Data and safety

- Tables live in a private schema with row-level security. The browser can only call `bb_*` functions, and each one checks who is calling.
- Accounts are a username and a password. The publishable key in the source is meant to be public; no secret key is ever used by the site.
- Creators can review their own games. Those reviews carry a "Creator" label and do not count towards the average.

---

The changelog ships with the site. What the admin rewrites on its page is stored in `bb.changelog` and laid over it; only `bb_changelog_save`, which checks for the admin, writes there. `bb_version` tells the site when `setup.sql` has to be run again.

## 14. Quality

- **Unit tests** cover the rules, engine, physics, light, generation, recipes, inventory, editor, save format and scale conversion, and run the real SQL in an in-process Postgres.
- **Browser tests** play in several real browsers at once: joining, host handover, relay, saving, permissions, controls, survival with two players, creatures, and the site.
- Every push is type checked, tested and built; only `main` is published.

## 15. Where it could go next

An original upgrade system in place of experience levels, texture packs made by players, more creatures and structures, vehicles tuned for worlds of half-size blocks, and other dimensions.
