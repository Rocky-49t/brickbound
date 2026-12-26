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
export const VERSION = 'Alpha v0.3.1'
export const CHANGELOG: Release[] = [
  {
    name: 'Brickbound Alpha v0.3.1', date: 'December 26, 2026',
    intro: 'Nuclear bombs, the long way to build one, and what they leave behind. Everything else that blows up is stronger as well.',
    parts: [
      ['Nuclear bombs', [
        'Four kinds: the Tactical Bomb destroys everything in an area 140 blocks wide, the Fission Bomb 240, and the Hydrogen Bomb 400. The Neutron Bomb kills what lives within 200 blocks and leaves most buildings standing.',
        'They leave a deep crater with glassy ground, flattened buildings, burning forests and broken windows. What stands and what falls depends on what it is made of and how far away it is. Deep bunkers can hold.',
        'Craters follow the land. Cliffs slide down, hills are cut open, and rivers and the sea run in. A hill shelters what lies behind it.',
        'A blinding flash, a fireball, a shock wave that runs over the land, and a mushroom cloud that can be seen from far away. The sound arrives as late as it should.',
        'Hang one on a Hardpoint under any plane and choose: on the ground, in the air, deep below the ground, or after a timer. With or without a parachute.',
        'In the air it also knocks out electricity around it for a while.',
      ]],
      ['From ore to bomb', [
        'Uranium is a new, rare ore far below the ground. A Geiger Counter leads you to it. Older worlds have it only where nobody has been yet.',
        'Crusher, Mixer and Centrifuges turn it into fuel for a Reactor, which makes plutonium and a lot of current. Keep it cool, or it melts down.',
        'The Bomb Assembly Bench puts the parts together, and shows how far each bomb reaches.',
        'The library has a finished Enrichment plant that does everything up to there by itself.',
      ]],
      ['Warnings and shelter', [
        'Nothing goes off by accident: a bomb must be armed first, and whoever holds that button sees how far it reaches. An unarmed one lands as a dud.',
        'Everyone in range hears a siren and sees where it comes down, how far away, and how much time is left. The map shows the area.',
        'Fallout drifts with the wind and fades after a few days. A roof, Hazmat clothes and Iodine help against radiation.',
        'Radar and Screens show falling bombs, turrets and missiles can shoot them down, and sensors can measure radiation.',
        'A world rule decides whether nuclear bombs work, only put on a show, or do nothing. New worlds have them on. In older worlds they stay off until an owner allows them, also with /gamerule nukes.',
      ]],
      ['Stronger weapons', [
        'Shells, rockets, missiles and bombs reach between a quarter and a third farther, and TNT a quarter.',
        'Solid shots, fire and splinters do more as well.',
        'Shells, rockets and bombs sit tight on their Hardpoints, on racks and rails, and no longer hang in the air below them.',
      ]],
    ],
  },
  {
    name: 'Brickbound Alpha v0.3', date: 'December 25, 2026',
    intro: 'The Machine Update, part two. Cannons, guns, helicopters, submarines, missiles, conveyor belts, and a good deal less lag.',
    parts: [
      ['Better than in v0.2', [
        'The ultra-realistic texture pack needs far less memory and work, and no longer stutters while its shaders are being built.',
        'Planes and other fast vehicles run more smoothly over new land, and large ships are lighter to steer.',
        'Cars roll over slabs and slopes without slowing down. Off-road wheels take single blocks in their stride and climb two at once. Nothing climbs a wall anymore, or ends up on its roof from trying.',
        'Crash damage fits the crash: bumps break nothing, and a nosedive tears a plane apart.',
        'The editor puts boats on the water instead of the sea floor. Blueprints of ships float as well.',
        'The Handbook\u2019s list scrolls, and blocks that only move no longer crumble.',
        'The old scenery vehicles in the library have working versions: rowboat, sailing brig, family car, lorry, farm cart, railcar, hot-air balloon, and a rocket that really flies.',
      ]],
      ['Cannons and shells', [
        'Build a tube of blocks, put a Breech at its end, and it is a cannon. Its length, its width and what it is made of decide how far it shoots and how much powder it can take before it bursts.',
        'The Weapon Workbench puts a shell together from its size, filling, fuse, drive and guidance. That one list makes shots, bombs, rockets, missiles, torpedoes, depth charges, mines, smoke and flares.',
        'Hardpoints carry them under wings and hulls, and let go at the press of a key.',
        'Hits leave cracks before a block breaks. Blasts push vehicles, items and people, and fuel tanks can burn.',
      ]],
      ['Guns and turrets', [
        'Guns come from seven choices: action, barrel, stock, magazine, sight, extra and material. Each one changes how the gun looks and how it handles. Seven finished ones are there to start from.',
        'Bullets take time to arrive and drop on the way. There are four kinds of rounds, each also as piercing, fire and tracer.',
        'A Gun Mount holds any gun, on a wall or on a vehicle. With a Targeting Block it aims by itself, at what you tell it to.',
        'Your own shells and guns can be saved and used in every game.',
      ]],
      ['New ways to travel', [
        'Submarines: Ballast Tanks let water in to dive and hold a depth.',
        'Helicopters: a hub that points up is a rotor. Something has to work against its turning, like a tail rotor.',
        'Jet Engines push the way they face, or lift when they point up.',
        'Sails pull in the wind, and whoever sits beside a crank turns it.',
        'The Autopilot follows a route you draw on the map, or holds height and heading.',
        'Radar, Sonar and Cameras show on Screens what is around you, and radar guides missiles.',
      ]],
      ['Automation', [
        'Belts carry things you can see, uphill and around corners. Chutes take them out, drop them into chests and machines, and sort them.',
        'One Mechanical Arm does many jobs: it uses whatever tool you give it, to plant, harvest, mine, load cannons or pack crates.',
        'Area Keepers keep a farm running while nobody is near. World rules limit how many there can be.',
      ]],
      ['Ready to try', [
        'The library now has 46 working machines. New ones include a tank, a rocket truck, a fighter, a bomber, a jet, two helicopters, a submarine, a warship, a missile battery, an automatic farm and a sawmill.',
        'Four Exhibitions show all of them side by side: on land, in the air, in the harbor, and the works and weapons.',
        'The Handbook has new chapters for weapons and exhibitions, and a page for everything new.',
      ]],
      ['Ships that planes land on', [
        'Vehicles can have up to 32,000 blocks and be 160 blocks long. Before, it was 4,000 and 96.',
        'A Catapult Track throws a plane off a short deck, and an Arresting Cable stops one that lands. Both work on a ship under way.',
        'Blueprints can be files: open one in the library under “From a file”, from your computer or from a link, and download your own to share.',
      ]],
      ['World rules', [
        'Weapons can hurt everything, only creatures, or nothing, and so can turrets. Players are only hurt where players can hurt each other.',
      ]],
      ['Also', [
        'Brakes are stronger than the engine, and painted metal is as tough as aluminum.',
        'A Logic Block set to Stay on counts from when its signal ends.',
        'A water sensor aboard measures the room it stands in.',
        'The outline of a blueprint goes away once the vehicle is launched.',
        'Everyone in a room needs this version. An older tab says so and asks you to refresh it.',
      ]],
    ],
  },
  {
    name: 'Brickbound Alpha v0.2', date: 'December 24, 2026',
    intro: 'The Machine Update, part one. Cars, ships, planes, trains and castle gates, all built from ordinary blocks, and all of them work.',
    parts: [
      ['Vehicles', [
        'Put a Helm on anything you built, press Launch, and it moves: cars, trucks with trailers, trains, boats, ships, planes and airships, up to 4,000 blocks each.',
        'Blocks decide how it behaves. Steel is heavy, hulls float for as long as water stays out, wings lift, and balloons rise on hot air. A quiet help keeps it steady, and it can be switched off.',
        'You can walk around on a moving vehicle, open its chests, build on it, and take friends along.',
        'Sit down, and the seat\u2019s keys are signals too: link them to horns, ramps, cranes or landing gear.',
        'Everything a vehicle has is saved with it. Set it down to turn it back into ordinary blocks.',
        'Hard crashes break blocks where they hit. The Wrench shows what is gone and puts it back.',
      ]],
      ['Signals', [
        'Levers, buttons and seats send signals through cables in 16 colors that never mix, or through links without any cable.',
        'One Logic Block does it all: and, or, not, compare, delay, count, remember, calculate and more.',
        'One Sensor watches players, creatures, vehicles, light, water, speed, height, tilt, and how full a chest or tank is.',
        'Radios, gauges, sounders and rail switches listen in.',
      ]],
      ['Moving blocks', [
        'Pistons, sliders, hinges and hubs move whole pieces of what you built, smoothly, with people and creatures riding along.',
        'The Glue Brush decides what moves together.',
        'Couplings join wagons, winches lower hooks, and a Grappling Hook pulls you up.',
      ]],
      ['Power and machines', [
        'Turning comes from hand cranks, windmills, water wheels, steam and fuel, and goes through shafts and gearboxes. Current comes from generators and solar panels, and batteries keep it.',
        'Crusher, Press, Saw, Mixer and Refinery work through what lies in the chests beside them.',
        'Drill Heads dig tunnels, Plow Blades level the ground, and saws fell whole trees.',
      ]],
      ['New materials', [
        'Sulfur, bauxite, oil shale and rubber, with brass, aluminum and riveted steel to build from.',
        'New ores also lie deep under those parts of older worlds that nobody has seen yet. Everything else there stays as it was.',
      ]],
      ['Ready to try', [
        'The editor\u2019s library has 21 finished machines that work the moment you place them: from an elevator, a vault and a harbor crane to a steam train, a steamship and a cargo plane that carries a car.',
        'The Handbook (H) explains every part in plain words. Each page has a small example you can place and take apart.',
        'The overlay (O) shows weight, lift, waterline, power and signals.',
        'Blueprints work in survival: save what you built, set down its outline, and fill it by hand or from chests.',
      ]],
      ['World rules', [
        'Vehicles, crash damage and free fuel can each be switched on or off.',
        'Whoever may not build can ride along, but not drive.',
        '/vehicle finds lost vehicles, puts them upright or removes them.',
      ]],
      ['Also', [
        'Parachutes, ejector seats, and headlights that light the road.',
        'Everyone in a room needs this version. An older tab says so and asks you to refresh it.',
      ]],
    ],
  },
  {
    name: 'Brickbound Alpha v0.1.2', date: 'December 24, 2026',
    intro: 'Fire, gravestones, rougher land, waypoints you can see in the world, and a long list of improvements to nearly everything else.',
    parts: [
      ['Fire', [
        'Wood, leaves, wool and much else can burn. Flint and steel, lava and embers set it alight, fire spreads, and rain puts it out in the end.',
        'World rules can switch the spreading off, and /douse puts out everything at once.',
      ]],
      ['Survival', [
        'When you die, a gravestone keeps everything you carried. Open it to take things out one by one or all at once, back into the places they had. Anyone can open it, and it vanishes once it is empty.',
        'Your gravestones are marked on the map, the latest one apart from older ones. World settings can switch gravestones off, and then your things drop on the ground.',
        'Hunger lasts longer, and healing on a full stomach is a little slower.',
        'Withering leaves sometimes drop a sapling of their tree.',
      ]],
      ['The land', [
        'New worlds are rougher, with ridges, gullies and ledges. Oceans are larger, biomes are a bit bigger, and structures are slightly more common. New sliders set all of this.',
        'Duskstone lies between stone and deepslate, so one no longer ends abruptly where the other begins.',
        'No more lines of sand down cliffs, and dead trees in deserts are very rare.',
        'Worlds made before this version keep their own land.',
      ]],
      ['Creatures and riding', [
        'Villagers, pets and other creatures stay where they were, however far you go and whenever you come back.',
        'Villagers walk through doors and close them behind them.',
        'On a horse you see its health, speed and jump, and you can eat, use a spyglass, shoot and more. Feeding a horse heals it, and horses sound better.',
        'Creatures that lie down no longer come apart.',
        'Rafts and signs come in every kind of wood, and raft paddles move calmly.',
      ]],
      ['Building', [
        'A small piece cut out of a block can be filled again: with the same block in hand, the new piece joins the big one. The outline turns green when it will. Crouch to keep it separate.',
        'Signs, flags and other special blocks can be placed at small sizes.',
        'In the editor, Biome look can paint the colors of any biome, and Replace works on a dragged area and can replace all blocks at once.',
        'The creative inventory opens ready to search, and recipes stay hidden until you ask for them.',
        'Worlds of half-size blocks have doors and trapdoors of every wood, beds in every color, food, tools, spawn eggs, rafts and creatures.',
      ]],
      ['Loom and flags', [
        'Painting is smooth. Mix any color, or pick up one that is already on the flag.',
        'Flags show exactly the colors you painted, without a pattern underneath.',
        'Left Shift and left click takes a flag down wherever you hit it.',
      ]],
      ['Map and waypoints', [
        'Waypoints have any color you like, can be hidden without deleting them, and can be placed anywhere on the map.',
        'They show in the world too, with their name and distance. A setting turns that off.',
        'Waypoints are your own. Share one with a player, several, or everyone.',
        'The map you explored is kept between visits and opens faster.',
      ]],
      ['Commands and chat', [
        '/gamerule holds all the rules of a world, as in /gamerule pvp true.',
        'Lists of biomes, structures, items and more can be scrolled to the end.',
        'Every common emoji is there now.',
      ]],
      ['Moving', [
        'Jumping onto a block works the first time, also from right in front of it.',
        'You swim where you look, wading is slower, and swimming looks calm from outside.',
        'Nine new emotes: point, clap, spin, salute, shrug, laugh, flex, flip and lie down. Sitting lowers your view.',
      ]],
      ['Looks', [
        'The realistic pack has new pictures for every item, finer cracks, and creatures with fur, feathers, scales and moss.',
        'Tall grass is one tall plant. Particles show bits of the real block, flames and smoke.',
        'Rain and snow stop at roofs.',
        'Blocking with a sword looks right in first person, axes and hoes face forwards, and clothes no longer glow in the dark.',
        'No more flickering when you are very small.',
      ]],
      ['Also', [
        'The glow around lights takes far less work on the lighter presets, and grass on the sides of hills no longer doubles the memory the realistic pack needs.',
        'Trading and signs no longer open the menu of the browser.',
        'This changelog can be edited on the site by its admin.',
      ]],
    ],
  },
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
