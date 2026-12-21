# Brickbound: Design and Build Plan

A browser-based voxel building platform for a friend group: a game hub in the spirit of Roblox, wrapped around a fast creative building game in the spirit of Minecraft. All names, art, sounds and code are original.

**Target scale:** about 20 accounts, 10 playing at once.
**Target hardware:** integrated laptop graphics, 60 fps at Medium settings.
**Address:** `https://rocky-49t.github.io/brickbound/`

---

## 1. Decisions

| Area | Decision |
|---|---|
| Language | TypeScript, strict mode |
| 3D | Three.js (WebGL2) with custom voxel shaders |
| Menus and HUD | Svelte 5 |
| Build and deploy | Vite, GitHub Actions to GitHub Pages |
| Database, login, files | Supabase (Postgres, Auth, Storage, Realtime) |
| Live play | Peer-to-peer WebRTC, automatic host, automatic handover |
| Block size | 0.5 m; players are about 3.6 blocks tall |
| World | Bounded, flat grass; 512 × 256 × 512 blocks by default |
| Art | Original 16×16 pixel art, plus flat-colour blocks |
| Sign-up | Open; username and password only |
| Admin | One account (yours) |
| Input | Keyboard and mouse |

**Not in this build:** scripting, voice chat, combat and health, badges, swimming, ladders, signal/redstone-style logic, Discord webhook, touch and gamepad, terrain generation, mixed block sizes. Section 14 says how the design leaves room for them.

---

## 2. Rooms that are always open

The requirement: a game is joinable at any time, without its creator present and without anyone "hosting". Peer-to-peer can do this if hosting is invisible:

1. Every game is always listed and always has a working Play button.
2. Pressing Play asks the database for the room's **host lease**. If nobody holds it, your browser silently takes it and loads the latest save. Otherwise you connect to whoever does.
3. The host renews the lease every few seconds. Claiming is one atomic database call, so two people cannot both win.
4. If the host leaves, crashes or goes silent, another player claims the lease. Every player already holds the full world, so play continues after a pause of a few seconds at most.
5. When the last player leaves, the world is saved and the room goes dormant until the next Play.

**The honest limit:** nothing simulates while a room is empty. In a creative world that is invisible. The day/night clock is calculated from real time, so it still appears to advance.

### Details that make it reliable

- **Background tabs.** Browsers slow down hidden tabs. Host networking runs on a worker timer, not the render loop, and a hidden host offers the role to a visible player.
- **Strict networks.** Some connections cannot go peer-to-peer. Those players fall back to a Supabase Realtime relay at a reduced update rate. It needs no extra service, but it uses the free message quota, so it is the exception rather than the default.
- **Trust.** Database rules accept a world save only from a player who holds the lease *and* has build permission. Someone who can build is always preferred as host. If only visitors are present, nothing can change, so nothing needs saving.
- **Known trade-off.** The host's browser is in charge, so a determined friend could cheat while hosting. Version rollback is the remedy. The transport is a swappable module, so a dedicated server can replace it later.

---

## 3. Architecture

```
 Browser
 ├─ Site (Svelte)      Home, Games, Profile, Avatar, Friends, Create, Admin
 ├─ Game client
 │   ├─ Engine         chunks, meshing workers, lighting, shaders, physics
 │   ├─ Play           player, inventory, items, editor, chat, HUD
 │   └─ Session        host lease, replication, handover, saving
 ├─ Transport          WebRTC  |  Realtime relay  |  same-machine tabs (tests)
 └─ Backend            Supabase  |  Local (browser storage, for development)
```

`Transport` and `Backend` are interfaces with several implementations. The whole platform can therefore run offline for development and testing, and your Supabase project is a configuration change.

```
src/
  engine/    world, mesher, light, physics, raycast, render/, workers/
  content/   blocks, items, avatar parts, texture and sound generators
  game/      player, input, inventory, editor/, chat, commands, session
  net/       protocol, transports, host lease
  backend/   interface, supabase, local
  ui/        design system, hud/, site pages/
supabase/    migrations/, tests
tests/       unit, end-to-end
```

The website loads first and small. The game engine downloads only when you press Play.

---

## 4. Accounts and data

**Login.** A username becomes a hidden address on a domain that receives no mail, with email confirmation off. Usernames are 3–20 characters, case-insensitive and unique. The sign-up form says clearly that a lost password can only be reset by the admin.

| Table | Holds |
|---|---|
| `profiles` | username, bio, avatar, coins, last seen, role |
| `user_settings` | options, key bindings, saved hotbars |
| `games` | name, description, tags, visibility, build policy, rules, spawn, thumbnail, `remixed_from` |
| `game_members` | per-game roles: co-owner, builder, banned |
| `game_versions` | the last 10 saves, with author, time and size |
| `rooms` | host lease, players online |
| `plays` | visits, for total plays and "Continue playing" |
| `reviews` | 1–5 stars and text; one per player per game, editable |
| `favorites`, `likes` | one row each |
| `friendships`, `blocks` | requests, friends, blocked players |
| `messages` | direct messages and lobby chat |
| `invites` | game invites |
| `prefabs` | saved builds; private, friends or public |
| `catalog`, `owned_items` | avatar items, prices, ownership |
| `coin_ledger` | every Brickcoin earned or spent |

**Files:** world saves (private to people who may play that game), thumbnails and prefabs.

**Security rules**
- Row-level security on every table, because the public key is visible to anyone.
- Coins, purchases, play counts, roles and lease claims change only through database functions. The browser cannot write them directly.
- Admin powers are checked in the database, not just hidden in the UI.
- The private service key is never used by the site or stored in the repository.

**World format.** 32³-block chunks with a palette, compressed. Untouched chunks are not stored at all, so a new world takes almost no space. Saves happen every 2 minutes while there are changes, on handover, and when the last player leaves.

---

## 5. Engine

- **Chunks:** 32³ blocks, 16-bit block states (type, rotation and shape in one number).
- **Meshing:** worker threads, merged faces, per-corner ambient occlusion, separate passes for solid, cut-out and transparent blocks.
- **Lighting:** sunlight and lamp light spread block by block with 31 levels. The usual 15 would reach only half as far with half-size blocks.
- **Distance:** simplified meshes for far chunks, plus frustum culling.
- **Physics:** fixed-step, swept box collision, automatic step-up onto half-block ledges, correct shapes for slabs, stairs and slopes.
- **Large edits:** an editor operation is one command, applied in slices so the game never freezes, and sent to others as the command rather than thousands of blocks.

**Performance targets on integrated graphics, Medium:** 60 fps at 128 m view distance; a single block edit visible within 2 frames; a 20×20×20 fill in under 100 ms; a game loads in under 5 seconds on home broadband.

### Graphics

| Feature | Low | Medium | High | Ultra |
|---|---|---|---|---|
| Sky, sun, moon, stars, fog | ✓ | ✓ | ✓ | ✓ |
| Block and corner shading | ✓ | ✓ | ✓ | ✓ |
| Clouds | flat | flat | 3D | 3D |
| Sun shadows | – | 1 cascade | 3 cascades | 4 cascades |
| Water and foliage motion | – | ✓ | ✓ | ✓ |
| Bloom and tone mapping | tone only | ✓ | ✓ | ✓ |
| Screen-space ambient occlusion | – | – | ✓ | ✓ |
| Anti-aliasing | – | FXAA | SMAA | SMAA |

Every row can also be set individually. First launch runs a brief benchmark and picks a preset. Optional dynamic resolution holds the frame rate.

---

## 6. Blocks and items

**About 60 starting blocks**
- *Natural:* grass, dirt, stone, sand, gravel, clay, snow, ice, still water (decorative)
- *Wood:* three species, each with log, planks and leaves
- *Built:* bricks, cobble, stone brick, tile, concrete, plaster, metal, thatch
- *Glass:* clear, frosted, tinted
- *Enamel:* flat colour in 32 colours
- *Lights:* lantern, lamp panel, glow block, torch
- *Working:* doors, trapdoors, buttons, levers

Suitable materials also come as **slabs, stairs, slopes, panes and fences**, all rotatable. Buttons and levers operate the door, trapdoor or lamp they are linked to, using a simple link tool.

**Items:** paint tool, eyedropper, teleport wand, sign and floating text, link tool, camera for thumbnails, editor wand, prefab stamp.

**Adding a block** is one entry in a content file plus a texture recipe.

---

## 7. Playing

**Movement:** walk, sprint, crouch (no falling off edges), jump, double-tap to fly, noclip in the editor. Speed, jump and gravity are set per game.

**Camera:** first person, over the shoulder, and front view, with collision so it never clips into walls.

**Inventory**
- 9-slot hotbar, 27-slot backpack, trash slot, and a searchable catalog with categories, recents and favourites.
- Left-click picks up, places or swaps. Right-click takes half or places one.
- Drag with left to spread evenly, with right to place one each. Double-click gathers matching items.
- Shift-click moves quickly. Number keys swap with the hovered slot. Q drops one, Ctrl+Q the stack. Middle-click takes a full stack.
- Middle-click in the world picks the block. Nine saved hotbars.
- The inventory logic is separate from its UI and fully unit tested.

**Chat:** in-game chat with history, name completion, clickable mentions, speech bubbles, an emote wheel, and an optional filter that replaces words with `####` on your own screen.

**Commands** (with autocomplete; availability depends on role)

| Who | Commands |
|---|---|
| Everyone | `/help` `/spawn` `/msg` `/emote` `/who` `/fly` |
| Builders | `/tp` `/give` `/clear` `/fill` `/replace` `/undo` |
| Owner, co-owner | `/time` `/weather` `/setspawn` `/gravity` `/speed` `/announce` `/kick` `/ban` `/unban` `/role` `/lock` `/save` `/rollback` |

**Also included:** player list with quick actions, coordinates and compass, named waypoints, F1 to hide the HUD, F2 for screenshots, F3 for a debug overlay.

---

## 8. The editor

Press **Tab** in any world where you may build. The view switches to a free camera with a slim tool rail, an options bar and a live ghost preview. It works solo and in live sessions.

- **Shapes:** box, sphere, cylinder, cone, pyramid, wall, line, floor. Each is solid or hollow with adjustable thickness. Drag it out or type exact sizes, such as `20 × 20 × 20`.
- **Select:** region, connected blocks or same type; then move, copy, paste, rotate, mirror, stack, fill, replace, hollow, delete.
- **Brushes:** paint, sculpt, smooth, scatter, with size, shape and strength.
- **Patterns:** any fill can mix blocks by weight, such as 70% stone and 30% cobble.
- **Symmetry:** live mirroring on one or two axes, or 4-way rotation.
- **Prefabs:** save a selection with a thumbnail, stamp it anywhere, share it with friends.
- **Handles:** move, rotate and resize gizmos, grid, measurements, snapping.
- **Undo and redo:** each player has their own history. Undoing never reverts blocks someone else has changed since. Everyone sees the result live.

An operation is limited to 2 million blocks, with a confirmation above 250,000.

---

## 9. The website

The layout follows conventions Roblox players know: left navigation, top search bar, rows of game cards, friends along the top. The identity is Brickbound's own.

**Look:** dark and light themes. Warm clay orange as the brand colour, slate neutrals, softly rounded cards with a "brick edge" pressed shadow, and a chunky original wordmark. The logo is a letter B built from offset bricks.

| Page | Contents |
|---|---|
| **Home** | friends online, Continue playing, Friends are playing, Featured, Popular, New |
| **Games** | search, tag filters, sorting (popular, top rated, newest, players online, recently played, friends playing) |
| **Game details** | opens over the page: gallery, description, creator, created and updated dates, total plays, online now, likes, favourites, star breakdown, reviews, remix credit, who is playing |
| **Create** | your games, new game wizard, settings, collaborators, version history and rollback |
| **Avatar** | live 3D preview, parts, colours, saved outfits, shop |
| **Friends** | requests, status, join, invite, messages |
| **Profile** | avatar, bio, created games, favourites, stats |
| **Lobby** | site-wide chat |
| **Settings** | all options, shared with the in-game menu |
| **Admin** | users, password resets, bans, games, featuring, review removal, stats |

**Game cards** show the thumbnail, name, rating, players online and Play. Clicking anywhere else opens the details. Every game has a shareable link, handy for Discord.

**Game settings:** name, description, up to 5 tags, visibility (public, friends, private), who can build (everyone, friends, invited), spawn, movement rules, time of day, starting hotbar, whether remixing is allowed.

**Remixes** copy the latest save and always show "Remixed from *X* by *Y*" on the card details and in-game menu.

**Ratings** are sorted with a weighted average, so a single 5-star review does not outrank a well-loved game. You must have played a game to review it.

---

## 10. Avatars and Brickcoins

Blocky but more detailed than a plain box figure: jointed limbs, separate hair, hat, face, shirt, trousers, shoes, back and handheld slots, with free colour choice. Animations cover walking, sprinting, jumping, flying, crouching, building and 8 emotes.

- **Free:** about 30 starter parts and every colour.
- **Shop:** about 40 parts for Brickcoins, cosmetic only.
- **Earning:** 1 coin per active minute, a daily first-play bonus of 25, and a small bonus when others play your game. Idle time earns nothing, daily earnings are capped, and the database checks the timing.
- Coins never involve real money.

---

## 11. Sound and options

**Sound:** effects generated in code for placing, breaking, footsteps by material, doors, UI and chat, plus gentle generated ambient music that changes with time of day. Nothing to license.

**Options** (saved to your account)
- *Graphics:* presets, each effect, view distance, resolution scale, FPS limit and counter, field of view
- *Controls:* sensitivity, invert, toggle or hold for sprint and crouch, full key rebinding with conflict warnings
- *Audio:* master, effects, ambience, music, UI
- *Interface:* theme, UI scale, chat size and opacity, crosshair, word filter
- *Accessibility:* high-contrast outlines, colourblind-safe highlights, reduced motion, view-bob off, readable font
- *Privacy:* who can message, invite and join you

---

## 12. Build order

Each milestone ends working, tested and pushed.

| # | Milestone | Done when |
|---|---|---|
| 1 | **Engine:** world, movement, blocks, shapes, light, sky, shaders, inventory, options | You can build in a solo world at target frame rate |
| 2 | **Accounts and data:** schema, security rules, login, saves, versions | Sign up, build, leave, return, and it is all there |
| 3 | **Multiplayer:** always-open rooms, handover, chat, commands | Several players build together and the host can vanish without harm |
| 4 | **Platform:** Home, Games, details, reviews, likes, remixing, thumbnails | A friend can find, play and rate a game unaided |
| 5 | **Editor:** shapes, selection, brushes, prefabs, undo | A furnished house in a few minutes |
| 6 | **Avatars and social:** customisation, coins, friends, messages, profiles | Friends can meet, message and join each other |
| 7 | **Polish:** admin panel, sound, tuning, onboarding, full test pass | Ready to post in Discord |

## 13. Testing

- **Unit:** world storage, meshing, light, collision, inventory, editor maths, undo, network protocol.
- **Database:** the real SQL and security rules run in an in-memory Postgres, including attempts to cheat.
- **End to end:** Playwright drives two or more browsers through sign-up, building together and host loss.
- **Performance:** a repeatable benchmark scene. The build machine has no graphics card, so frame rate on real laptops needs your confirmation.
- **Automatic:** type checks, lint and tests run on every push. Only a passing `main` deploys.

## 14. Room for later

| Feature | Prepared by |
|---|---|
| Creator scripting | All game changes go through one event and command layer |
| Badges | Same event layer, plus the coin ledger pattern |
| Dedicated server | Swappable transport |
| Mixed block sizes | Shapes are already sub-block geometry |
| Signal logic | Buttons and levers already use stored links |
| Swimming, ladders | Movement is a set of modes |

## 15. Risks

| Risk | Response |
|---|---|
| Free Supabase projects pause when unused for a while | One click restores; the site explains the outage instead of failing blankly |
| Free tier limits | Small saves, 10 versions, relay only as fallback, usage shown in Admin |
| Peer-to-peer blocked on some networks | Realtime relay fallback |
| Weak laptops | Automatic preset, dynamic resolution, Low mode |
| Supabase rejects the hidden address format | Checked first in milestone 2; the format is one constant |
| Open sign-up on a public address | Sign-up switch, bans and content removal in Admin |

## 16. What you need to do

1. Send the Supabase project URL and publishable key.
2. In Supabase, turn off email confirmation.
3. Run the database setup script when milestone 2 is ready (copy, paste, Run).
4. Sign up first, then run one supplied line that makes your account the admin.
5. In GitHub, set Pages to deploy from GitHub Actions, and merge to `main` when you want to go live.

## 17. What was built differently

- **Saves, thumbnails and prefabs** live in Postgres instead of Supabase Storage. One access path is easier to secure, and compressed worlds are small.
- **Far chunks** use full meshes; there are no simplified distant ones. Fog and view distance keep the cost in check.
- **Anti-aliasing** on High and Ultra is MSAA, not SMAA.
- **Meshing** uses one worker, not several.
- **Large edits** are sent as compressed blocks, not as commands to replay.
- **First launch** picks a graphics preset from the graphics card's name and lowers it if the game runs slowly. There is no benchmark.
- **Game details** show one thumbnail, not a gallery.
- **Checks on push** are types, unit tests, database tests and the build. The browser tests run by hand with `npm run e2e`. There is no linter.
