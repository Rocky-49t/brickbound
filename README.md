# Brickbound

A multiplayer block world that runs in the browser. Make a game, share the link, and build or survive together. There is nothing to install.

**Play it at <https://rocky-49t.github.io/brickbound/>**

![A village on the edge of a snowfield, with lavender hills behind it](docs/images/snow-village.jpg)

| | |
|---|---|
| ![A camp under cherry trees](docs/images/cherry-camp.jpg) | ![A savanna village with a watchtower](docs/images/savanna-village.jpg) |
| ![A paddle steamer off a redwood coast, built from blocks](docs/images/steamship.jpg) | ![A plane over a maple forest](docs/images/plane.jpg) |
| ![A steam train in the savanna](docs/images/train.jpg) | ![Survival in a birch forest](docs/images/survival.jpg) |
| ![The editor, with an arch and a replace brush](docs/images/editor.jpg) | ![An exhibition of cars, lorries and trains, all of them ready to drive](docs/images/exhibition.jpg) |

## What is in it

- **Games that are always open.** Every game has a page with a picture, ratings and reviews, and a Play button that works even when its creator is away. Remixes credit the original.
- **Generated worlds.** 44 biomes with lakes, linked caves, ores, rivers, jagged peaks and 18 kinds of structures, endless or with an edge you choose. Sliders set the climate, mountains, sea level, trees, ores and how common each biome is, and a map shows the result before you start.
- **Machines and vehicles.** Put a helm on what you built and it drives, floats, flies or runs on rails: cars, trucks with trailers, trains, ships, planes and airships, block by block. Helicopters, submarines, jets and sailing ships work too, with radar, sonar and an autopilot. Signals, cables, one logic block and one sensor control doors, bridges, elevators and cranes. Windmills, water wheels, steam, fuel and sunlight give power, and belts, chutes and a mechanical arm do the work. A handbook explains every part with a small example, and 47 finished machines are ready to place and take apart.
- **Blueprints as files.** Whatever you save can be downloaded as a `.brick` file, and the library opens such files from your computer or from a link. Two large ones lie in [`blueprints`](blueprints): an Airbus A320, and an aircraft carrier with catapults, arresting cables and a lift, on which the game's planes really land.
- **Weapons you put together.** A tube of blocks with a breech is a cannon. Shells, bombs, missiles, torpedoes and mines come from one workbench, guns from seven choices of parts, and turrets aim by themselves. World rules decide what weapons can hurt, or switch them off.
- **Nuclear bombs, the long way.** Mine uranium, enrich it, run a reactor without melting it, and build one of four bombs to drop from your own plane. Craters, a mushroom cloud, fallout, sirens, and shelters that hold. A world rule makes them harmless.
- **Survival.** Mining, crafting, smelting, farming, breeding, fishing, armour, bows and shields, with 21 creatures that react to what happens around them, villagers who trade, and horses to tame and ride. Fire spreads until rain puts it out, and a gravestone keeps your things when you die. Unique finds include Emberite, whose tools smelt what they mine, plus rafts and cloth gliders.
- **Creative building.** A full editor inside the game: shapes, arches, paths, gradients, brushes for land and biomes, replace, symmetry, copy and paste, and a library of more than 200 ready-made models from trees to skyscrapers and working ships. Everything can be undone, and several people can edit at once. Blocks come in every size from a quarter to sixteen times the usual, a chisel cuts them into tiny pieces that can be joined again, and you can shrink or grow yourself to match.
- **Finding your way.** A map of what you have explored, with waypoints in any color that also show in the world and can be shared.
- **Your own touch.** Flags you draw at a loom in any color, 16 colors of wool and beds, and texture packs, including an ultra-realistic one.
- **A community around it.** Avatars with an item shop, friends, messages, a lobby, player profiles and five interface styles, each dark and light.

## Controls

| Key | | Key | |
|---|---|---|---|
| `W` `A` `S` `D` | Move | `E` | Inventory |
| `Space` | Jump, swim up; twice to fly in creative | `X` | Editor |
| `Shift` | Crouch, or fly down | `M` | Map and waypoints |
| `R` | Sprint | `Tab` | Hold to see who is here |
| Left mouse | Break or attack | `P` | Player details |
| Right mouse | Place or use | `T` or `/` | Chat or command |
| `V` | Change camera | `Q` | Drop |
| `[` `]` | Smaller or larger blocks (creative) | `H` | Handbook of machines and vehicles |
| `O` | Machine overlay: weight, power, signals | `F` | Get up from a seat |

Every key can be changed under Settings → Controls. Type `/help` in a game for the commands you can use, and `/gamerule` to change the rules of a world. Crouch and left click takes a flag down.

## How it works

Brickbound is written in TypeScript with Three.js and Svelte. The site is static and is hosted on GitHub Pages; Supabase provides accounts and storage.

- `src/engine`: the voxel world. Land is generated, lit and turned into meshes in background workers, then drawn by custom WebGL2 shaders.
- `src/sim`: everything that lives. Creatures, fluids, crops, furnaces and falling blocks.
- `src/motion`: vehicles and everything else that moves. Collisions come from [Rapier](https://rapier.rs); floating, flying, wheels and rails are our own.
- `src/works`: signals, power, movers, machines, belts, screens and blueprints.
- `src/weapons`: cannons, shells, guns, turrets and what they do to blocks.
- `src/net`: rooms. One player's browser quietly runs the room and the others connect to it directly (WebRTC), or through a relay if their network blocks that. If that player leaves, someone else takes over within seconds.
- `src/game`: controls, survival rules, inventory, commands, map and the editor.
- `src/ui`: the site and the in-game interface.
- `src/content`: blocks, creatures, items and avatars. All textures, models and sounds are made by code.
- `tools/designs`: the scripts that draw the files in `blueprints`. `node tools/designs/build.mjs` writes them anew.
- `supabase`: the database. The browser can only call checked `bb_…` functions; the tables themselves are out of reach.

The full design is in [`docs/PLAN.md`](docs/PLAN.md).

## Run it yourself

You need Node 22.

```bash
npm install
npm run dev:local
```

`dev:local` runs the whole site on your computer, with the real database code and no account anywhere.

| Command | What it does |
|---|---|
| `npm test` | Tests for the rules, engine, land, inventory, editor and database |
| `npm run e2e` | Plays the game in several real browsers at once (needs Playwright) |
| `npm run check` | Type checks |
| `npm run build` | Builds the site into `dist` |
| `npm run sql` | Rebuilds `supabase/setup.sql` after a change to the schema |

### Host your own copy

1. Create a Supabase project, open its SQL Editor and run all of [`supabase/setup.sql`](supabase/setup.sql). Running it again later updates the database and keeps its data.
2. Under Authentication → Sign In / Providers → Email, switch email confirmation off. Accounts have only a username and a password.
3. Put your project's address and publishable key into `src/backend/config.ts`. The publishable key is meant to be public. Never add a secret or `service_role` key.
4. In your fork, set Settings → Pages → Source to "GitHub Actions". Every push to `main` then publishes the site.
5. Sign up, then make yourself an admin in the SQL Editor: `select bb.make_admin('YourName');`

All names, art and sounds are original. Brickbound is a hobby project and is not connected to any other game.

Emoji names come from [Emojibase](https://emojibase.dev) (MIT license). Collisions of vehicles use [Rapier](https://rapier.rs) ([Apache 2.0 license](public/licenses/rapier.txt)).
