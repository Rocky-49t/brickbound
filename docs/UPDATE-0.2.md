# Brickbound: the Machine Update (Alpha v0.2 and v0.3)

Both releases are built. The [work list](#19-work-list) shows what is done. Numbers for weight, speed, damage or range are starting values; where test drives led to others, the game counts.

**The idea in one sentence:** a handful of general parts (signals, movers, power, a helm) turns anything you build out of ordinary blocks into something that opens, drives, floats, flies or fires.

## Contents

1. [Please check these first](#1-please-check-these-first)
2. [Two releases](#2-two-releases)
3. [Vehicles](#3-vehicles)
4. [Signals](#4-signals)
5. [Moving blocks](#5-moving-blocks)
6. [Power](#6-power)
7. [Machines and automation](#7-machines-and-automation)
8. [Materials and survival progress](#8-materials-and-survival-progress)
9. [Weapons](#9-weapons)
10. [Presets](#10-presets)
11. [Building help: overlay, handbook, blueprints](#11-building-help-overlay-handbook-blueprints)
12. [Playing together and world rules](#12-playing-together-and-world-rules)
13. [Look and sound](#13-look-and-sound)
14. [How it works inside](#14-how-it-works-inside)
15. [Room for new blocks](#15-room-for-new-blocks)
16. [How I will check it](#16-how-i-will-check-it)
17. [Risks and fallbacks](#17-risks-and-fallbacks)
18. [Left out on purpose](#18-left-out-on-purpose)
19. [Work list](#19-work-list)
20. [Your answers and where they went](#20-your-answers-and-where-they-went)

---

## 1. Please check these first

These are the choices I made where your answers left room. If any is wrong, say so by its letter.

| | Choice | Why |
|---|---|---|
| **A** | **Two releases:** v0.2 has signals, moving blocks, power and all the basic vehicles. v0.3 has weapons, automation and the advanced vehicles. | You prefer large stages. Weapons sit on vehicles, so the vehicles should feel right first. I don't think a third release would add quality. |
| **B** | **Rapier is in,** for collisions. | You asked me to look deeper. It held up in every wall and crash test and stayed fast ([results](#what-i-tested)). |
| **C** | **Ships flood through holes, room by room** (13B), planned for v0.2. | The calculation that decides what floats already finds the rooms, so flooding adds little. If it causes trouble, only "too heavy" remains (13A). |
| **D** | **Crashes break blocks on the vehicle** (16B), never the land, with a rule to turn it off. | Damage to vehicles is needed for weapons anyway. If it can't be made to feel fair, vehicles just stop (16A). |
| **E** | **Submarines, helicopters, radar, sonar, camera screens and autopilot come in v0.3.** Planes, ships, cars, trucks, trains and airships come in v0.2. | It keeps v0.2 finishable, and these belong with tanks, warships and torpedoes. |
| **F** | **Old worlds get the new ores only underground, in columns that nobody has changed or seen on their map.** Existing villagers and chests also offer a few of the new materials. | That is what 37C asks for. No new structures, villager jobs or enemies are added (35A, 47). |
| **G** | **The static cars and ships in the editor stay as they are.** Working ones go into new groups. | You didn't choose 47e. |
| **H** | **Two parts you didn't ask for:** a Radio block (a car opens its garage) and a Jet Engine (missiles look odd on propeller planes only). | Both are single blocks and easy to drop. |
| **I** | **A visitor without permission to build can ride along but not drive.** | 42A says anyone who may build may drive. |

One thing I need from you later: v0.3 saves gun and shell designs to your account, so `supabase/setup.sql` has to be run once more for that release. v0.2 needs no change to the database.

---

## 2. Two releases

### Alpha v0.2: things that move
Signals and logic, sensors, block-built doors and elevators, rotation and electricity, new materials, cars, trucks, trailers, trains, boats, ships, propeller planes, airships, cranes, drills, bulldozers, parachutes, blueprints, the overlay, the handbook, and 21 presets.

### Alpha v0.3: things that fire and things that run themselves
Cannons, shells, bombs, missiles, torpedoes, mines, the weapon workbench, turrets, damage, tanks, warships, submarines, helicopters, jets, radar, sonar, camera screens, autopilot, belts, the mechanical arm, area keepers, and 17 more presets.

Each release is built in steps that end in something playable (see the [work list](#19-work-list)). Everything stays on a separate branch, so the live site doesn't change until you approve a release.

---

## 3. Vehicles

### From build to vehicle
1. Build anything out of any blocks and put a **Helm** in it.
2. Use the helm. Everything connected lights up as a preview, with weight, balance and warnings. **Natural ground is never included:** the game already records which blocks players placed, so it can tell a hull from the beach it rests on.
3. If too much or too little is lit, correct it with the **Glue Brush**: one mode joins blocks, the other separates two blocks that merely touch.
4. Press **Launch**. The build leaves the block grid and becomes a real object that tilts, turns, floats and falls.

"Set down" in the helm lines a parked vehicle up with the grid and turns it back into ordinary blocks. A vehicle can also stay a vehicle forever; it is saved with the world.

**On a moving vehicle you can** walk around, open chests, craft, use doors and levers, and place or break blocks, small ones included. Passengers, creatures and dropped items are carried along. Loose things slide once a deck tilts too steeply.

**Limits:** 4,000 blocks, and 96 blocks in any direction (since then raised to 32,000 and 160). Small blocks count by the space they fill.

### Weight
Every block has a weight. It is based on its material, but a "solid" steel block counts as a hollow plate, or no steel ship could ever float. Water weighs 1,000 kg a block.

| Material | Weight | | Material | Weight |
|---|---|---|---|---|
| Balloon | 20 kg | | Glass | 900 kg |
| Wool | 50 kg | | Brass | 1,500 kg |
| Wing | 100 kg | | Steel | 1,600 kg |
| Planks | 450 kg | | Bricks and concrete | 2,000 kg |
| Aluminum | 500 kg | | Stone | 2,300 kg |

I calculated these for open hulls one block thick, with cargo and engines aboard:

| Hull (wide × high × long) | Planks | Aluminum | Steel | Stone |
|---|---|---|---|---|
| Rowboat 3×2×6 | 0.9 deep | 1.0 deep | sinks | sinks |
| Motorboat 5×3×9 | 1.1 | 1.2 | sinks | sinks |
| Fishing boat 7×5×16 | 1.3 | 1.5 | 4.2 of 5: barely | sinks |
| Cargo boat 11×8×30 | 1.6 | 1.8 | 4.7 of 8 | 6.5 of 8: barely |
| Warship 13×10×60 | 2.3 | 2.4 | 5.3 of 10 | 7.1 of 10 |

So the rule players discover is true to life: small boats are wood or aluminum, and steel needs a big hull.

### Water
- **Floating.** A hull floats on the water it pushes aside. The game works out which spaces inside water cannot reach, and up to which height, so open boats, decks, cabins and closed hulls all work without special blocks.
- **Leaking.** Every space has a lowest edge. When that edge goes under, because of a hole, an open hatch, too much cargo or a steep list, water comes in, faster through larger openings. Separate rooms flood separately, so bulkheads and closed doors save ships. A **Pump** throws water out.
- **Dry inside.** Water isn't drawn, felt or heard inside a dry hull, even below the waterline.
- **Moving.** Hubs with blades drive ships; flaps in the water steer. Long, narrow hulls are faster than wide ones.

### Land
- **Wheel.** One block with a menu: size (1 to 3 blocks), driven, steered, brake, softness of the suspension. Built in: spring, grip, skid marks, dust.
- **Block-built wheels.** A ring of blocks on a **Hub** is measured and rolls as a wheel of that size. Its grip depends on the material: rubber grips, steel slips, wool bounces.
- **Tracks.** Use the Tracks item on a row of wheels and a belt is drawn around them. Tracks grip mud and slopes and let a vehicle turn on the spot.
- **Ground matters.** Roads are fastest; sand, mud and snow slow narrow wheels; ice is ice.
- **Couplings** join trailers and wagons and release on a signal.

### Rails
- The existing rails gain curves and slopes, plus a **Switch** track set by a signal.
- A **Rail Truck** under a wagon follows the track. Two of them carry a long wagon around curves. Wagons couple into trains; any engine drives them.
- A sensor beside the track can stop a train, open doors and send it on again.

### Air
- **Wing blocks** give lift along their flat side: more with speed and with the angle to the wind, and less and less once the angle gets too steep. They are dyeable and come flat, upright and sloped.
- **Flap blocks** are the moving parts of a wing, tail or rudder. They work in water too.
- **Propellers** are hubs with blades: slabs, wings or anything thin. More blade area and more power push harder.
- **Airships.** **Balloon blocks** carry weight while a **Burner** heats them. Space fully enclosed by balloon blocks counts as well, so a hollow balloon lifts as much as a solid one and costs far less. More heat rises, less heat sinks.
- **Balance counts.** Weight too far back pitches the nose up. The overlay shows this before the first flight instead of after it.

### Quiet help
A helm steadies the vehicle in the background: it damps rolling, keeps a plane from flipping and keeps a ship from rocking itself over. The helm menu sets this to off, normal or strong. It cannot rescue a build that is far too heavy or lopsided, and the overlay says why.

### Engines and speed
| Engine | Burns | Character | Release |
|---|---|---|---|
| Hand Crank | food (hunger) | first boats and drawbridges | v0.2 |
| Steam Engine | coal, charcoal, wood | heavy, strong at low speed; ships and trains | v0.2 |
| Combustion Engine | fuel | light and quick; cars and planes | v0.2 |
| Electric Motor | battery | silent, instant; needs charging | v0.2 |
| Jet Engine | much fuel | pushes directly, no propeller; fast planes | v0.3 |

Top speeds to aim for: rowboat 5 blocks a second, truck 18, car 25 to 30, ship 12 to 18, train 30, airship 15, propeller plane 35, jet 45. A soft limit at 45 holds for everything.

**Connecting the parts:** in vehicles up to 400 blocks, touching is enough: an engine drives every wheel and propeller aboard and draws from every tank. Above that, power needs shafts or power cables, and fuel needs pipes. The overlay marks whatever isn't connected.

### Driving
Sit down and it works: the helm looks at where each wheel, flap and propeller sits and assigns it by itself. A rear upright flap becomes the rudder, wing flaps roll the plane, front wheels steer. No wiring is needed for an ordinary vehicle.

| Key | Land | Water | Air |
|---|---|---|---|
| W / S | gas, reverse | engine ahead, astern | more, less power |
| A / D | steer | steer | roll (airship: turn) |
| Mouse | look around | look around | the nose follows where you look |
| Space / Shift | brake / handbrake | – / – | climb / sink (airship) |
| Left / right mouse | fire / aim | fire / aim | fire / aim |
| 1 to 9 | free signals: lights, doors, gear, horn | the same | the same |
| V | camera: from the seat, behind, free | the same | the same |
| F | leave the seat | the same | the same |

- **Every key pressed in a seat is also a signal.** Wire "3" to the landing gear or a siren in the seat's menu, by cable or by link.
- **Seats** come in every wool color. Each can be a driver, passenger or gunner, with its own keys. A seat set to **Ejector** fires its passenger out with an open parachute.
- **The camera** pulls back to fit the vehicle and never clips into it. A small panel shows speed, height, heading, fuel, damage and water aboard.

### Other vehicle parts
- **Winch:** a rope up to 48 blocks with a hook that grabs vehicles, containers or a glued group. For cranes, towing, anchors and rescue.
- **Grappling hook** (item): pulls you to a wall, a ledge or a passing airship.
- **Parachute** (item): opens with a second jump in the air.
- **Drill Head:** breaks the blocks ahead and stores them in chests aboard. Several on a hub make a tunnel borer.
- **Plow Blade:** a bulldozer that shaves soft ground level and fills holes with it.
- **Headlight:** really lights the road ahead.
- **Upright button** in the helm for a vehicle lying on its side, and `/vehicle` commands to list, find, right or remove one.

### Advanced vehicles (v0.3)
- **Submarines:** a closed hull is dry by itself. **Ballast Tanks** fill to dive and empty to rise. Flaps steer up and down.
- **Helicopters:** a hub facing up is a rotor. Space and Shift climb and sink, looking and W A S D lean it. A single rotor slowly turns the body the other way, so it needs a tail rotor or a second main one; the overlay says so.
- **Radar, sonar, cameras:** a **Screen** block shows a map, radar, sonar, camera or gauges. Screens side by side join into a larger one. Radar sees things in the air and on the ground beyond hills only if it stands high enough; sonar hears engines under water. A camera can also be looked through directly, which makes periscopes and bomb sights.
- **Autopilot** in the helm: hold a course, height and speed, fly waypoints from the map, or patrol them in a loop.

---

## 4. Signals

A signal is **a number from −100 to 100**. A button or lever gives 100, off is 0, and a throttle gives anything between. One system therefore opens a door and also steers smoothly.

- **Cable** lies along floors, walls and ceilings and around corners, in 16 colors. Different colors don't mix, even side by side. If several signals meet on one cable, the strongest wins.
- **Cable Bundle:** all 16 colors in one block, also through walls.
- **Link Tool:** today's tool, extended. It joins any output to any input up to 32 blocks apart without a cable, or anywhere within one vehicle.
- **Radio:** sends or receives on a named channel up to 200 blocks. For garages, crossings and airfield lights.

### One logic block
Its menu decides what it does, and its face shows the symbol and the current value.

| Group | Functions |
|---|---|
| Decide | and, or, not, either-or, compare (more than, less than, equal) |
| Time | delay, pulse, timer that repeats, stay on for |
| Remember | switch on/off, hold, count up to |
| Calculate | add, subtract, scale, limit, smooth |

Inputs and outputs are chosen by side and cable color. Each block answers a twentieth of a second later, so loops are safe and never freeze the game.

### One sensor block
Its menu decides what it watches: players, creatures, vehicles, items, light, time, weather, water, speed, height, tilt, heading, distance to the next surface, the block in front, or how full a container, tank or battery is. It has a range and gives on/off or the measured value.

### Things that answer
Doors, trapdoors, lamps and TNT take cables as well as links. New: the **Gauge** (needle, bar or number) and the **Sounder** (horn, whistle, bell, siren and notes, where the signal sets the pitch, so a row of them plays music).

---

## 5. Moving blocks

**A mover moves the block on its plate and everything glued to that block.** The Glue Brush paints glue block by block or fills a dragged box, and shows it as a colored outline.

| Mover | What it does | Good for |
|---|---|---|
| **Piston** | pushes up to 8 blocks out and pulls them back | hidden doors, landing gear, presses |
| **Slider** | carries a group along a line up to 64 blocks | elevators, sliding gates, portcullises |
| **Hinge** | turns a group around an edge to a set angle | drawbridges, ramps, bomb bays, vault doors |
| **Hub** | spins a group or aims it at an angle | wheels, propellers, windmills, cranes, turrets |

- They move **smoothly**, with speed and end positions set in the menu. A signal can run them, or set an exact position.
- Players and creatures standing on them ride along. A door that meets a wall, a player or a vehicle stops and says so with a signal.
- At rest and in line with the grid, the blocks are ordinary blocks again. So doors cost nothing while they stand still.
- A group may have up to 512 blocks, and movers can stand on movers, such as a crane arm on a turning tower.
- **All of it works on vehicles too.**

---

## 6. Power

Two kinds, both in v0.2. They do different jobs, and one block changes each into the other.

| | Rotation | Electricity |
|---|---|---|
| Made by | hand crank, water wheel, windmill, steam or combustion engine | generator, solar panel |
| Carried by | shafts and gearboxes you see turning | power cables, also across hinges and hubs |
| Stored in | nothing | batteries |
| Best for | wheels, propellers, heavy machines close by | long distances, quiet vehicles, radar, turrets, night use |

- **Water wheels and windmills are builds, not blocks.** Put blades on a hub: in flowing water it is a water wheel, with wings in the open air it is a windmill. Larger means stronger.
- **Gearbox:** turns corners and changes speed, twice as fast at half the strength or the reverse.
- **Too much load slows everything down** evenly instead of stopping it. The overlay shows supply and demand in one bar.
- **Liquids:** **Pipes** join **Tanks**, **Pumps** and engines. A network shares its liquid evenly; oil, fuel and water never mix.

---

## 7. Machines and automation

### Machines (v0.2)
| Machine | Does |
|---|---|
| Crusher | ore to two dusts (twice the metal), stone to gravel to sand, plants to dye |
| Press | plates, gears, circuits; also crushes whatever stands under it |
| Saw | logs to more planks than by hand; fells whole trees when it stands on the ground |
| Mixer | brass, steel, blast powder, concrete |
| Refinery | oil to fuel and rubber |

Machines run on rotation or electricity, take from chests beside them and put the result into the next one.

### Automation (v0.3)
- **Belts** carry items you can see, up and down slopes and around corners. You can ride them. They push items into chests and machines and out of them.
- **Chutes** drop items down, collect what lies on the ground and empty chests. Each can be told which items to let through.
- **Mechanical Arm:** one machine that uses whatever tool you give it. A hoe plants and harvests, shears shear, a pickaxe mines, an axe fells, a bucket milks and fills, a bow or gun shoots, food breeds animals, and an empty hand carries items from one place to another. It reaches 4 blocks and follows the same rules as a player.
- **Area Keeper:** keeps 96×96 blocks awake while anyone is in the game, wherever they are. A world has 4 at first; a rule allows 0 to 16.

With sensors, movers and arms, an automatic farm is something you design, not a block you place.

---

## 8. Materials and survival progress

### Four new resources
| Resource | Found | Used for |
|---|---|---|
| **Sulfur** | ore, more of it near lava | blast powder, so weapons no longer depend on hunting Fizzlers |
| **Bauxite** | ore in hills and jungles | aluminum for aircraft and light boats |
| **Oil** | Oil Shale in large deposits under deserts, swamps and sea; a Pump on it extracts oil steadily | fuel, rubber |
| **Rubber** | tapped from jungle logs with shears, or refined from oil | tires, cables, seals |

Copper and azurite become signal cables and circuits, which gives azurite more to do than blue dye. Copper and gold dust make **brass**. Iron and charcoal make **steel** at a fairer price than nine iron ingots a block; the old recipe stays.

**Old worlds** keep their land. The new ores replace plain stone deep underground in columns that nobody has changed or seen on a map. Which columns those are is fixed the first time the world is opened, so everyone finds the same ore. Existing villagers trade a few of the materials, and existing chests may hold some.

### Pace
| After about | You have | You need |
|---|---|---|
| 1 hour | hand-cranked boat, cart, drawbridge, first signals | wood, some iron and copper |
| 2 hours | water wheel or windmill, crusher, brass, steamboat | brass |
| 3 hours | car, truck, train | steel, rubber |
| 4 to 5 hours | cannon, first guns, airship | blast powder |
| 6 to 8 hours | plane, helicopter, radar | aluminum, fuel, circuits |
| later | submarine, jet, missiles, warship | all of it, in quantity |

In creative, fuel, power and ammo are endless until the world rule says otherwise.

---

## 9. Weapons

All in v0.3, except damage from crashes, which comes with the first vehicles in v0.2. Nothing has a brand or model name: things are called what they are, and players name their own designs.

### Cannons are built, not placed
A cannon is **a straight tube of solid blocks with a Breech at its closed end.** The game recognizes it and shows what it can do.

- **Size** comes from the bore: light (half a block, made of small blocks, right for tanks and planes), medium (1 block), heavy (2 blocks, for ships and forts).
- **Length** makes it faster and more accurate, up to a point. **Powder** (1 to 6 charges) makes it reach further. **The wall material** decides how much powder it survives: wood bursts at the second charge, steel takes all six.
- **Loading:** put a shell and powder in by hand, by belt or arm, or from a chest touching the breech.
- **Firing** takes a signal. The recoil pushes back whatever the cannon stands on; a heavy broadside really rolls a ship.
- **Aiming** is a hinge and a hub, driven from a gunner's seat with the mouse.

First values, on flat ground: light 150 blocks, medium 250, heavy 400.

**Explosions push things.** Any blast throws vehicles, loose groups, players and items. So TNT behind a stone in a hole also works, just badly.

### One shell, many weapons
At the **Weapon Workbench** you put a shell together from up to five parts:

| Part | Choices |
|---|---|
| Size | light, medium, heavy |
| Filling | solid, blast, fire, smoke, shrapnel, flare |
| Fuse | on impact, after a time, at a height, near a target |
| Drive | none, rocket, propeller |
| Guidance | none, follows my aim, seeks heat, seeks what the radar has marked, seeks sound in water |

What you do with it decides what it is:

| It becomes | How |
|---|---|
| Cannon round | loaded into a breech |
| Bomb | no drive, dropped from a hardpoint |
| Rocket or missile | rocket drive, with or without guidance |
| Torpedo | propeller drive; runs just under the surface or at a set depth |
| Depth charge | dropped into water with a height fuse |
| Mine | placed on or in the ground, or floating, with a "near a target" fuse |
| Flare or smoke | launched to fool heat seekers or to hide |

- **Hardpoint:** holds shells under wings, in bomb bays, on trucks or in torpedo tubes: 1 heavy, 2 medium or 4 light. You see them hanging there. A signal releases one, or all in a row.
- **Missiles** lock on while the target is near the middle of your view and the tone turns steady. Flares, smoke, hills and hard turns shake them off.
- **A Coupling** can also drop anything you built out of blocks.

### Guns
Built from parts at the same workbench. Every part changes the numbers and the look, in your hand and on you.

| Part | Choices |
|---|---|
| Action | single shot, hand-worked, one shot per click, automatic, launch tube |
| Barrel | short, medium, long, wide |
| Stock | grip, folding, full |
| Magazine | internal, box, drum, belt |
| Sight | plain, dot, scope 4×, scope 8× |
| Extra | silencer, brake, front grip, two legs |
| Material | wood and iron, brass, steel, aluminum |

Templates give a finished start, and every one can be changed. A player has 20 health.

| Template | Ammo | Damage | Shots a second | Magazine |
|---|---|---|---|---|
| Pistol | light | 5 | 4 | 12 |
| Submachine Gun | light | 3 | 11 | 30 |
| Rifle | medium | 8 | 3 | 20 |
| Machine Gun | medium | 5 | 9 | 100 |
| Sniper Rifle | heavy | 18 | 0.8 | 5 |
| Shotgun | buckshot | 8 × 2 | 1.2 | 6 |
| RPG | light rocket shells | by filling | one at a time | 1 |
| Grenade | thrown light shell | by filling | – | – |

- **Ammo** comes in four sizes (light, medium, heavy, buckshot), each with standard, piercing, fire and tracer loads. The action and barrel decide which size fits; the RPG takes light shells with a rocket drive.
- **Feel:** bullets take time to fly and drop with distance. Recoil climbs, aiming down the sight steadies it, walking and jumping spread it. Reload with C. Armor and shields help, piercing less so. Heads count more.
- **Heavy material** kicks less and slows you down; aluminum does the opposite.
- Save designs, name them, share them.

### Mounted guns and turrets
- **Gun Mount:** takes any gun from the workbench and a chest of ammo. On a jeep, in a plane's nose, on a wall.
- **Targeting Block:** turns linked hubs and hinges toward a target, aims ahead of moving ones and fires when lined up. Its menu chooses creatures, players, vehicles, incoming shells, and whom to spare. A world rule limits this for everyone.

### Damage
- Hits wear blocks down by strength and hardness, with visible cracks. Piercing rounds go through thin walls. Steel is worth its weight.
- When a block goes, the vehicle's weight, balance, lift and leaks are worked out again. **Shoot off a wing and it falls off** as wreckage and the plane rolls. Hit the fuel and it burns. Hole a ship at the waterline and it lists.
- Repair by placing blocks or by using the Wrench on cracked ones.
- **Crashes** (from v0.2) break blocks depending on speed and hardness, at most 24 per crash, and hurt people aboard. The land is never damaged by ramming.

---

## 10. Presets

In the editor's library, three new groups: **Contraptions**, **Working vehicles**, **Weapons**. They are ready the moment they are placed: fueled, wired and glued. A switch places them as plain blocks instead, to take apart and learn from. Any can be saved, changed and shared like your own builds.

**What each must have:** a full interior, signs or labels at the controls, colored cables one can follow, working lights and sounds, a handbook page, and at least one clever detail worth copying. Presets come in color variations, like the present library.

### With v0.2: contraptions
| | Preset | Shows |
|---|---|---|
| 1 | **Automatic glass door** | sensor, two sliders, opens for players and closes behind them |
| 2 | **Castle gate** | drawbridge on hinges, portcullis on a slider, warning bell, one lever for the whole sequence |
| 3 | **Secret bookshelf** | pull one book: two pistons move a wall back and aside |
| 4 | **Vault** | round door on a hub and hinge, a three-lever code, alarm after three wrong tries |
| 5 | **Elevator** | four floors, call buttons, floor lights, doors that wait for the cabin |
| 6 | **Garage** | rolls up by radio when your car comes near, with a turntable inside |
| 7 | **Windmill** | sails turn into the crusher by shafts and gears; brake lever |
| 8 | **Water mill and power station** | wheel, generator, batteries, street lamps that light at dusk |
| 9 | **Harbor crane** | turning tower, moving arm, winch, driver's cab |
| 10 | **Railway loop** | station that stops the train, opens its doors, rings and sends it on; a switch and a crossing with barriers |

### With v0.2: vehicles
| | Preset | Shows |
|---|---|---|
| 11 | **Roadster** | doors, lights, indicators, brake lights, horn, trunk; small blocks for the details |
| 12 | **Off-roader** | big wheels, soft suspension, winch on the bumper |
| 13 | **Truck and trailer** | coupling, folding ramp, carries the roadster |
| 14 | **Steam locomotive** with two wagons | steam engine, tender, whistle, couplings |
| 15 | **Bulldozer** and **tunnel borer** | tracks, plow blade, drill heads on a hub, storage aboard |
| 16 | **Motorboat** | small hull, steering, anchor on a winch |
| 17 | **Steamship**, about 40 blocks long | paddle wheels, rooms with bulkheads, pumps, engine room, cabins, lifeboats on winches |
| 18 | **Propeller plane** | flaps, folding landing gear, dials, parachutes |
| 19 | **Seaplane** | floats, starts from water |
| 20 | **Cargo plane** | four engines, tail ramp, fits a car inside |
| 21 | **Airship** | balloon, burners, gondola with kitchen and bunks, mooring winch |

### With v0.3
| | Preset | Shows |
|---|---|---|
| 22 | **Tank** | tracks, turret on a hub, light cannon on a hinge, second gun, smoke, three seats |
| 23 | **Armed off-roader** | gun mount with shield, ammo box |
| 24 | **Rocket truck** | tilting rack of hardpoints, stabilizing legs |
| 25 | **Fighter** | wing guns, four missiles and two bombs on hardpoints, flares, folding gear, ejector seat |
| 26 | **Bomber** | bomb bay with doors, camera bomb sight, tail turret, crew of four |
| 27 | **Jet** | jet engines, radar, radar-guided missiles |
| 28 | **Helicopter, transport** | main and tail rotor, rescue winch, sliding doors |
| 29 | **Helicopter, attack** | two seats, chin gun that follows the gunner's view, rocket racks |
| 30 | **Warship**, 60 blocks long | three turrets with twin cannons, torpedo tubes, depth charges, radar, sonar, bridge with screens, bulkheads, pumps, a deck for the helicopter |
| 31 | **Submarine** | ballast tanks, periscope, sonar, torpedo tubes with a reloading arm, airlock |
| 32 | **Torpedo boat** | small, fast, two torpedoes, smoke |
| 33 | **Fort cannon** and **towed gun** | heavy barrel built from blocks, powder and shell store; wheels and a coupling |
| 34 | **Watchtower turret** | targeting block, gun mount, searchlight that follows |
| 35 | **Missile battery** | radar, targeting block, four launchers, siren |
| 36 | **Automatic farm** | arms plant and harvest, belts carry, chest signals when it's full; pens for sheep and chickens |
| 37 | **Ammunition works** | belts, mixer, press, arm, crates that fill themselves |
| 38 | **Tree farm and sawmill** | arm plants and fells, saw, belts, runs on its own charcoal |

**Exhibition:** one more entry in the library lays them all out in rows with labels, a pool for ships, an airstrip and a firing range, for showing friends.

---

## 11. Building help: overlay, handbook, blueprints

- **Wrench:** turns parts, opens their menus, repairs, and shows the overlay while it is in your hand.
- **Overlay** (also on key O): center of weight, center of lift, where the waterline will be, direction of thrust, power supply and demand, glue, cables with their values. Beside it a list in plain words: *"Floats 1.3 deep." "Too heavy to fly: 2.4 tons over." "Nothing steers this." "This room leaks at the hatch."* It also estimates top speed and takeoff length.
- **Handbook:** a book in the game with a page per part and per idea. Each page has one small working example. In creative you place it with one click; in survival it appears as a blueprint to fill in.
- **Blueprints:** save any vehicle, contraption or building. In survival it appears as an outline that you fill by clicking with the right blocks or from a chest on the **Blueprint Table**, which lists what is missing. Shared the way prefabs are today: only you, friends or everyone.

---

## 12. Playing together and world rules

- **Anyone who may build may also drive, change and launch vehicles.** Everyone else can ride.
- **The driver's computer moves the vehicle,** so steering is immediate. The host decides everything about items, fuel, ammo, hits and damage, and moves vehicles that nobody drives.
- **If the driver disconnects,** the host takes over: planes level out and glide down, airships and helicopters sink slowly, cars brake, ships stop. If the host leaves, the next host carries on from the same position.
- **People standing on a vehicle** are sent as "on this deck, here", so they don't jitter for others.
- **Admin's two-player test** works with vehicles too, one player driving and one riding.

New world rules, in the world settings and with `/gamerule`:

| Rule | Choices | At first |
|---|---|---|
| `vehicles` | on, off | on |
| `crashdamage` | on, off | on |
| `freefuel` | on, off | on in creative, off in survival |
| `weapons` (v0.3) | on, only against creatures, off | on |
| `turrets` (v0.3) | everything, only creatures, off | everything |
| `areakeepers` (v0.3) | 0 to 16 | 4 |

The present rules still count: `pvp` protects players and `blockdamage` protects buildings, land and vehicles from explosions. In a world with "Only owners can build", vehicles and drills change nothing.

---

## 13. Look and sound

- **Style follows progress:** early parts are wood, rope and iron, then riveted brass, then clean steel and aluminum with small lights. Only three new building materials come with it (brass, riveted steel, aluminum), each with slabs, stairs and slopes.
- **Things visibly work:** shafts and gears turn, pistons slide, needles move, wheels spring, cables glow with their signal, engines shake and smoke.
- **Effects:** exhaust, steam, dust, skid marks, wakes and spray, propeller blur, vapor at wing tips, muzzle flash, tracers, smoke trails, splinters in the color of the block that was hit.
- **Sound,** made by code like all of it: engines whose pitch follows speed and load, wheels by ground, creaking hulls, rotor beat, sonar pings, distant shots that arrive late and dull.
- **Both texture packs** get everything, the realistic one with its own metal, rubber and cloth.
- Turning with a vehicle, camera shake and recoil can be reduced in the options for people who get motion sick.

---

## 14. How it works inside

### What I tested
Rapier (Apache license), in Chromium **on this server**, once at full speed and once with the processor slowed to a quarter. **This is not your target laptop.** Its real speed has to be measured there. Times are medians.

| Test | Result |
|---|---|
| 93-block car into a one-block wall at 25, 45 and 90 blocks a second | always stopped, never went through; at 45 and more the nose dug up to half a block into the wall |
| Sliding over flat land made of separate squares | no bumping at the seams |
| Two 876-block boats head-on, at 10 and at 25 each | stopped, at most 0.3 blocks into each other |
| 12 cars driving over rough land at once | 0.6 ms a step; slowed down 2.7 ms, 3.7 ms at the 95th percentile |
| 3,314-block ship dragged over rough land | 0.1 ms a step; slowed down 0.6 ms |
| Changing one block of that ship | 0.01 ms, slowed down |
| Loading Rapier | 0.1 s slowed down; about 1.7 MB, only when something first moves |
| **Turret on a hinge of the engine's own** | **came up to 0.28 blocks loose when shaken** |
| Generating new land, at full speed | 12 to 13 ms a column on average, one at a time |

At 30 frames a second a frame has 33 ms, so collisions leave plenty for the rest. Two results change the design:

- **Turrets, doors and gear won't be separate objects on engine hinges.** They are part of the same vehicle and are moved by an exact angle or distance. They cannot come loose and need less data. Only couplings and ropes use real joints.
- **A plane at 45 blocks a second needs about 20 new columns a second at Medium view distance.** One worker on a processor four times slower than this server would only just manage that. So land ahead of a fast vehicle is made first, and a vehicle eases off when it reaches land that isn't there yet. Processors with four cores already use two workers.

### Moving bodies
- **A body** is a small world of its own: blocks, extra data, light and faces in its own grid, plus a position and a rotation. The present code for faces, light, small blocks, aiming at blocks and walking already works on a grid it is given, so bodies reuse most of it.
- **Kinds:** a *vehicle* moves freely, *wreckage* is a vehicle without a helm that fades to items, and a *moving group* (door, elevator) follows its mover.
- **Collisions:** full blocks go to Rapier as a voxel shape, slabs, slopes and small blocks as boxes. Land near a body goes in square by square and out again.
- **Forces** are ours, 60 times a second (30 when time is short): weight, floating and drag in water, lift, thrust, wheels, balloons, ropes, steadying. They are sums over groups of blocks prepared in advance, not over 4,000 blocks every time.
- **What water can reach** is found with the method used for finding lakes on a map: every inside space gets the lowest edge over which water could enter. It is worked out again only when a block or door changes.
- **Walking on deck:** the player is moved in the vehicle's own grid while standing on it, so existing movement, stairs and ladders work.
- **At rest** a body sleeps and costs only its drawing.

### Drawing
- The block shader gets a version whose directions turn with the body. Sunlight comes from the world, lamps aboard from the body's own light. Bodies cast shadows as creatures do.
- Water leaves out the inside of the nearest dry hulls.
- One camera screen is live at a time, small and at 10 pictures a second; on Low it shows stills.

### Signals, power, belts
- Networks are found once and kept until a block changes. A tick, 20 a second, touches only what changed.
- On a vehicle they run on the driver's computer, so a key press reaches the flap without a trip to the host.

### Network and saving
- The network protocol goes to 5 with v0.2 and 6 with v0.3. New messages: body positions (about 40 bytes each, 15 times a second, only near ones), block changes on a body, start and stop of moving groups, signal values.
- **Bodies are saved** with position, blocks, contents, fuel, damage and wiring, in the same packed form as prefabs. The present limit of 12 MB a world stays.
- **Items get one more field** for a design, so that guns and shells can be stacked, dropped, stored and traded. Older saves open as before.
- The present limit of 120 flying shots is too low for machine guns. Bullets get their own light list, and others see tracers rather than every bullet.
- Shells that land far from everyone load the place where they come down.

### New folders
`src/motion` (bodies, forces, floating, driving), `src/signals`, `src/power`, `src/factory`, `src/weapons`, `src/content/machines.ts`, `src/game/editor/presets/`, `src/ui/play` for the new windows. The driving and weapon code is only downloaded when it's needed.

---

## 15. Room for new blocks

The world format holds 1,024 kinds of blocks; 842 are used and 182 are free. This plan uses about 99 and leaves about 83.

| Group | Blocks | Count |
|---|---|---|
| Signals | cable in 16 colors, bundle, logic, sensor, gauge, radio, sounder | 22 |
| Movers | piston, slider, hinge, hub, coupling, winch | 6 |
| Power | shaft, gearbox, crank, steam, combustion, motor, generator, battery, solar panel, power cable, pipe, tank, pump | 13 |
| Vehicles | helm, seat, wheel, rail truck, switch, wing, flap, balloon, burner, headlight; later ballast tank, jet engine | 12 |
| Machines | crusher, press, saw, mixer, refinery, drill head, plow blade, blueprint table; later belt, chute, arm, area keeper | 12 |
| Materials | five ores, rubber, brass, riveted steel and aluminum with their shapes | 24 |
| Weapons and screens | breech, hardpoint, gun mount, targeting block, placed shell, weapon workbench, radar, sonar, camera, screen | 10 |

Colors of seats, wings and balloons are kept as variants of one block, so they take no extra room.

---

## 16. How I will check it

- **Every preset is a test.** A program places it, runs it without a screen and checks that it does its job: the car reaches its speed and turns, the ship floats upright and survives one flooded room, the plane takes off within its runway and holds level flight, the door opens and closes 20 times, the farm harvests, the missile hits.
- **Unit tests** for floating, lift, flooding, glue, logic, networks, recipes, damage and saving, next to the 169 there are.
- **Two and three real browsers at once:** a passenger walks on a moving ship, the driver vanishes in mid-air, the host leaves during a flight, two vehicles collide, a guest joins next to a running train, all also over the slow relay.
- **Speed:** a fixed scene with 12 vehicles, a 4,000-block ship, 500 belts and a battle, measured with the processor slowed down. The goal is 30 frames a second on Medium on your target laptop, and **I can't measure that from here**; I will give you a scene that shows the number.
- **By eye:** screenshots of every preset in both texture packs, by day and night.
- Existing worlds of all three generator versions are opened and compared, block by block.

---

## 17. Risks and fallbacks

| Risk | What I do about it | If it still fails |
|---|---|---|
| Two driven vehicles collide and each computer sees it a little differently | the host settles damage; positions are blended | hard hits look slightly off for a moment |
| Flying feels wrong | steady help, tuning with every preset plane | simpler flight: planes follow the mouse more directly |
| Large battles are slow | fewer particles, bullets and shadows first, then physics at 30 steps | lower limits for wreckage and awake vehicles |
| Flooding causes confusion | overlay names the leak | only weight sinks ships (13A) |
| Crash damage feels unfair | limit per crash, rule to turn it off | vehicles only stop (16A) |
| Land can't be made fast enough | made ahead first, vehicles ease off | lower top speed on slow computers |
| v0.2 grows too large | steps are ordered so the end can move | drills, plow and trains move to v0.3 |

---

## 18. Left out on purpose

Raiders and other enemies, new villager jobs, factory ruins, wrecks and other world content, protected areas, a chat word as a sensor, rockets and jetpacks for players, walking machines, drones, wind and waves, race tracks, team battles, traps, a storage network, train timetables, a tutorial world. Vehicles in worlds of half-size blocks come later; signals and machines that stay in place work there from the start.

---

## 19. Work list

`[ ]` open, `[x]` done and checked. The order is the order of building.

### Alpha v0.2

**Step 1, moving bodies**
- [x] M1 Rapier, loaded when needed; land goes in and out around bodies
- [x] M2 Bodies: own grid, faces, light, shadows, small blocks, turning shader
- [x] M3 Helm, finding connected blocks, natural ground, preview, launch, set down
- [x] M4 Glue Brush and Wrench
- [x] M5 Walking, building and using things on a body; creatures and items carried along
- [x] M6 Network, driver in charge, handover, saving, joining in the middle

**Step 2, driving and floating**
- [x] V1 Weights, wheels, tracks, ground, suspension, block-built wheels
- [x] V2 Floating, rooms, leaks, pumps, no water inside hulls
- [x] V3 Seats, keys, automatic assignment, cameras, panel
- [x] V4 First engines, fuel, tanks
- [x] V5 Upright button, `/vehicle`, driver disconnecting
- [x] V6 First test scene for speed; tuning

**Step 3, signals and movers**
- [x] S1 Cables, bundles, links, number signals
- [x] S2 Logic block, sensor, radio, gauge, sounder
- [x] S3 Piston, slider, hinge, hub, on the ground and on vehicles
- [x] S4 Couplings, winch, grappling hook
- [x] S5 Presets 1 to 6 and 9

**Step 4, power and materials**
- [x] P1 Rotation: shafts, gearbox, crank, steam, water wheel, windmill
- [x] P2 Electricity: generator, motor, battery, solar panel, cables
- [x] P3 Pipes, tanks, pumps
- [x] P4 Four resources, ores in new and old worlds, trades, chests
- [x] P5 Crusher, press, saw, mixer, refinery; recipes and pace
- [x] P6 Presets 7 and 8

**Step 5, air and rails**
- [x] A1 Wings, flaps, propellers, mouse steering
- [x] A2 Balloons and burners
- [x] A3 Rails with curves, slopes and switches; rail trucks, trains
- [x] A4 Land ahead of fast vehicles is made first; vehicles ease off where it is late
- [x] A5 Drill head, plow blade, parachute, ejector seat, headlight

**Step 6, finishing v0.2**
- [x] F1 Presets 10 to 21
- [x] F2 Overlay, handbook, blueprints
- [x] F3 Crash damage, broken-off pieces, repair
- [x] F4 World rules, commands, options
- [x] F5 Looks and sounds in both packs
- [x] F6 All checks, changelog, README, design document

### Alpha v0.3

**Step 7, damage and cannons**
- [x] W1 Damage by hits, cracks, fuel fires; explosions push
- [x] W2 Breech, recognizing tubes, powder, bursting, recoil
- [x] W3 Weapon Workbench: shells, fuses, fillings
- [x] W4 Hardpoints, bombs, mines, rockets, missiles, torpedoes, flares, smoke

**Step 8, guns and turrets**
- [x] G1 Gun parts, templates, models, looks in the hand
- [x] G2 Ammo, flight, recoil, reloading, armor
- [x] G3 Gun mount, targeting block
- [x] G4 Saving designs (needs `setup.sql`)

**Step 9, advanced vehicles**
- [x] H1 Ballast tanks, submarines
- [x] H2 Rotors, helicopters, jet engine
- [x] H3 Radar, sonar, camera, screens
- [x] H4 Autopilot

**Step 10, automation**
- [x] T1 Belts, chutes, filters
- [x] T2 Mechanical arm
- [x] T3 Area keepers

**Step 11, finishing v0.3**
- [x] Z1 Presets 22 to 38 and the exhibition (four of them: land, air, harbor, works and weapons)
- [x] Z2 Handbook pages, world rules, sounds, looks
- [x] Z3 All checks, changelog, README, design document

---

## 20. Your answers and where they went

| | Answer | In the plan |
|---|---|---|
| 1 | A, a real moving piece of world | [3](#3-vehicles) |
| 2 | B, believable with quiet help | [3](#quiet-help) |
| 3 | A, the driver's computer | [12](#12-playing-together-and-world-rules) |
| 4 | Rapier if useful after a closer look | yes, [tested](#what-i-tested) |
| 5 | C, helm and glue | [3](#from-build-to-vehicle) |
| 6 | C, cables, links, one logic block | [4](#4-signals) |
| 7 | D, both kinds included | both in v0.2, [6](#6-power) |
| 8 | large stages | two releases, [2](#2-two-releases) |
| 9 | B, larger vehicles need connections | above 400 blocks, [3](#engines-and-speed) |
| 10 | B, hub and ready-made wheel | [3](#land) |
| 11 | A, special wing blocks | [3](#air) |
| 12 | A, special balloon blocks | [3](#air) |
| 13 | B as a stretch, A is fine | B planned, A as fallback, [3](#water) |
| 14 | B, about 4,000 blocks | [3](#from-build-to-vehicle) |
| 15 | B, about 45 | [3](#engines-and-speed) |
| 16 | A, or B if done well | B planned, A as fallback, [9](#damage) |
| 17 | B, hinges, sliders, couplings | [5](#5-moving-blocks) |
| 18 | B, keys that are also signals | [3](#driving) |
| 19 | A, small blocks from the start | [3](#from-build-to-vehicle) |
| 20 | B, smooth movers with glue | [5](#5-moving-blocks) |
| 21 | A without a chat word | [4](#one-sensor-block) |
| 22 | B, belts, chutes, filters | [7](#automation-v03) |
| 23 | A, one arm | [7](#automation-v03) |
| 24 | B, limited anchors | "Area Keeper", [7](#automation-v03) |
| 25 | B, medium depth | [7](#machines-v02) |
| 26 | B, carts and trains of blocks | [3](#rails) |
| 27 | generic names, no era | [9](#guns) |
| 28 | B, tubes become cannons | [9](#cannons-are-built-not-placed) |
| 29 | B, assembled shells | [9](#one-shell-many-weapons) |
| 30 | B, guns from parts | [9](#guns) |
| 31 | B, guns take certain ammo | [9](#guns) |
| 32 | A, flight time, drop, recoil | [9](#guns) |
| 33 | A, world rules only | [12](#12-playing-together-and-world-rules) |
| 34 | C, turrets target anything, by rule | [9](#mounted-guns-and-turrets) |
| 35 | A, no new enemies | [18](#18-left-out-on-purpose) |
| 36 | B, four resources | [8](#four-new-resources) |
| 37 | C, also in old worlds | [8](#four-new-resources) |
| 38 | A, copper and azurite | [8](#four-new-resources) |
| 39 | A, endless in creative with a rule | [12](#12-playing-together-and-world-rules) |
| 40 | B, 1, 3 and 6 to 8 hours | [8](#pace) |
| 41 | B, blueprints in survival | [11](#11-building-help-overlay-handbook-blueprints) |
| 42 | A, anyone who may build | [12](#12-playing-together-and-world-rules) |
| 43 | B, glides down | [12](#12-playing-together-and-world-rules) |
| 44 | A, the laptop stays the yardstick | [16](#16-how-i-will-check-it) |
| 45 | C, style follows progress | [13](#13-look-and-sound) |
| 46 | B, overlay and handbook | [11](#11-building-help-overlay-handbook-blueprints) |
| 47 | none | [18](#18-left-out-on-purpose) |
| 48 | a, b, c, d, g, h, i, k | submarines, helicopters, parachutes and ejector seats, cranes, drills and bulldozers, radar and screens, autopilot, horns |
| 49 | plane, boat or warship, tank or car | presets 18, 16, 30, 22 and 11 are finished first in their steps |
| 50 | working presets, missiles on hardpoints, torpedoes | [10](#10-presets), [9](#one-shell-many-weapons) |
